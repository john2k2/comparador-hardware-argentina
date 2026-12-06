-- Ficha canónica estable entre duplicadas (06/12/2026).
--
-- Varias fichas agrupado-% comparten canonical_product_key (106 clases de CPU y ~750 por nombre). Los
-- lectores elegían la de updated_at más nuevo, que cambia con cada barrido: la URL «buena» iba saltando
-- y el sitemap podía publicar una ficha que la página redirige. Pedido de Scrapers (rama
-- claude/canonica-estable) y Rastreo.
--
--   1. products.canonical_rank smallint (null por defecto): 0 la ganadora de su clave, 1 las demás.
--      Los valores llegan en otra migración con lista explícita. Con todo null el orden es «la más
--      vieja gana» (created_at), que ya es estable.
--   2. read_indexable_sitemap_products y count_indexable_sitemap_products deduplican por
--      canonical_rank asc nulls last, created_at asc, id asc (antes updated_at desc, id asc), igual que
--      readCanonicalProductIdByKey en TS. El orden de las páginas del sitemap no cambia (updated_at).
-- Tiene que estar aplicada antes del deploy del TS de claude/canonica-estable, que ya pide la columna.
-- Revertir: recrear las funciones de 20260912170000 y drop column canonical_rank.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

alter table public.products add column if not exists canonical_rank smallint;
create index if not exists products_canonical_key_rank_idx
  on public.products (canonical_product_key, canonical_rank nulls last, created_at, id)
  where canonical_product_key is not null;

create or replace function public.read_indexable_sitemap_products(p_page integer, p_page_size integer)
returns table(id text, updated_at timestamp with time zone, canonical_product_key text)
language sql stable set search_path to 'pg_catalog', 'public'
as $function$
  with eligible_products as (
    select product.id, product.updated_at, product.canonical_product_key, product.canonical_rank, product.created_at
    from public.products product
    join public.product_prices price
      on price.product_id = product.id
     and price.price > 0
     and price.url is not null
     and price.stock <> 'out-of-stock'
    where product.id like 'agrupado-%'
    group by product.id, product.updated_at, product.canonical_product_key, product.canonical_rank, product.created_at
    having count(distinct price.store_id) >= 2
  ), ranked_products as (
    select
      id,
      updated_at,
      canonical_product_key,
      row_number() over (
        partition by coalesce(nullif(canonical_product_key, ''), id)
        order by canonical_rank asc nulls last, created_at asc, id asc
      ) as dedupe_rank
    from eligible_products
  )
  select id, updated_at, canonical_product_key
  from ranked_products
  where dedupe_rank = 1
  order by updated_at desc, id asc
  limit greatest(1, least(p_page_size, 1000))
  offset greatest(0, p_page) * greatest(1, least(p_page_size, 1000));
$function$;

create or replace function public.count_indexable_sitemap_products()
returns bigint
language sql stable set search_path to 'pg_catalog', 'public'
as $function$
  with eligible_products as (
    select product.id, product.canonical_product_key, product.canonical_rank, product.created_at
    from public.products product
    join public.product_prices price
      on price.product_id = product.id
     and price.price > 0
     and price.url is not null
     and price.stock <> 'out-of-stock'
    where product.id like 'agrupado-%'
    group by product.id, product.canonical_product_key, product.canonical_rank, product.created_at
    having count(distinct price.store_id) >= 2
  ), ranked_products as (
    select row_number() over (
      partition by coalesce(nullif(canonical_product_key, ''), id)
      order by canonical_rank asc nulls last, created_at asc, id asc
    ) as dedupe_rank
    from eligible_products
  )
  select count(*)::bigint
  from ranked_products
  where dedupe_rank = 1;
$function$;
commit;
