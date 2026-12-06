-- Ficha canónica estable entre duplicadas (06/12/2026).
--
-- Varias fichas agrupado-% comparten canonical_product_key (106 clases de CPU y ~750 por nombre). Los
-- lectores elegían la de updated_at más nuevo, que cambia con cada barrido: la URL «buena» iba saltando
-- y el sitemap podía publicar una ficha que la página redirige. Pedido de Scrapers (rama
-- claude/canonica-estable) y Rastreo.
--
--   1. products.canonical_redirect_id (text, references products(id), null): en cada ficha perdedora,
--      el id de la ganadora; la página responde 308 si el destino existe, es de la misma categoría y la
--      variante es compatible. No cambia ninguna clave guardada (muchas son viejas: copiarlas extendía
--      claves débiles). Los valores llegan en otra migración con lista explícita y guarda de cantidad.
--   2. read_indexable_sitemap_products y count_indexable_sitemap_products excluyen las fichas con
--      canonical_redirect_id y deduplican por created_at asc, id asc (antes updated_at desc, id asc,
--      que cambiaba con cada barrido), igual que la elección por clave en TS. El orden de las páginas
--      del sitemap no cambia (updated_at).
-- Tiene que estar aplicada antes del deploy del TS de claude/canonica-estable, que ya pide la columna.
-- Revertir: recrear las funciones de 20260912170000 y drop column canonical_redirect_id.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

alter table public.products add column if not exists canonical_redirect_id text
  references public.products(id) on delete set null;
create index if not exists products_canonical_redirect_idx on public.products (canonical_redirect_id)
  where canonical_redirect_id is not null;
create index if not exists products_canonical_key_created_idx
  on public.products (canonical_product_key, created_at, id)
  where canonical_product_key is not null and canonical_redirect_id is null;

create or replace function public.read_indexable_sitemap_products(p_page integer, p_page_size integer)
returns table(id text, updated_at timestamp with time zone, canonical_product_key text)
language sql stable set search_path to 'pg_catalog', 'public'
as $function$
  with eligible_products as (
    select product.id, product.updated_at, product.canonical_product_key, product.created_at
    from public.products product
    join public.product_prices price
      on price.product_id = product.id
     and price.price > 0
     and price.url is not null
     and price.stock <> 'out-of-stock'
    where product.id like 'agrupado-%' and product.canonical_redirect_id is null
    group by product.id, product.updated_at, product.canonical_product_key, product.created_at
    having count(distinct price.store_id) >= 2
  ), ranked_products as (
    select
      id,
      updated_at,
      canonical_product_key,
      row_number() over (
        partition by coalesce(nullif(canonical_product_key, ''), id)
        order by created_at asc, id asc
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
    select product.id, product.canonical_product_key, product.created_at
    from public.products product
    join public.product_prices price
      on price.product_id = product.id
     and price.price > 0
     and price.url is not null
     and price.stock <> 'out-of-stock'
    where product.id like 'agrupado-%' and product.canonical_redirect_id is null
    group by product.id, product.canonical_product_key, product.created_at
    having count(distinct price.store_id) >= 2
  ), ranked_products as (
    select row_number() over (
      partition by coalesce(nullif(canonical_product_key, ''), id)
      order by created_at asc, id asc
    ) as dedupe_rank
    from eligible_products
  )
  select count(*)::bigint
  from ranked_products
  where dedupe_rank = 1;
$function$;
commit;
