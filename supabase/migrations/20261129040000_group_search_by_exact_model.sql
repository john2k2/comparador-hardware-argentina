-- Búsqueda agrupada por modelo exacto (29/11/2026).
--
-- search_catalog_page agrupaba por catalog_identity, que es casi el nombre completo de cada
-- publicación: el Intel Core i3 12100F tenía 34 identidades y la búsqueda "i3 12100f" devolvía 38
-- tarjetas, casi todas con una sola oferta (cada tarjeta mostraba sólo las de su propia fila).
--
-- Ahora el grupo es el modelo exacto cuando catalog_exact_offer_attributes lo prueba (procesadores:
-- familia, modelo, sufijos, empaque, cooler y condición; placas de video: chip, marca, serie, VRAM,
-- edición, color y clock). Sin esa prueba el grupo sigue siendo catalog_identity, como antes.
-- En las fichas con ofertas de 24 h: procesadores 758 → 300 grupos, placas de video 315 → 218.
--
-- La tarjeta lleva la ganadora de siempre (agrupada primero, luego la más reciente), con precio
-- mínimo/máximo, disponibilidad y ofertas de TODO el grupo, sin repetir una publicación. La rama sin
-- texto con rango de precio (catálogo actual) conserva una ficha por identidad.
--
-- El grupo se calcula una vez por producto (las regex cuestan ~0,6 ms) y vive en
-- catalog_product_groups, sincronizada por trigger como products_search_lookup: no reescribe
-- products ni su updated_at.
-- Revertir: restaurar search_catalog_page de 20261010222700 (md5 de prosrc 03f6433c…) y borrar
-- catalog_product_groups, sus triggers y catalog_group_key.
begin;
set local lock_timeout='5s';
set local statement_timeout='300s';
do $guard$
declare routine record;
begin
  select * into routine from pg_proc where oid=to_regprocedure('public.search_catalog_page(text,text,text[],numeric,numeric,text,integer,integer)');
  if routine.oid is null or md5(routine.prosrc) is distinct from '03f6433c26a74575f1f224d23918d3d4'
    or routine.prosecdef is distinct from false or routine.provolatile is distinct from 's'
    or routine.proconfig is distinct from array['search_path=pg_catalog, public','jit=off','statement_timeout=8s']::text[] then
    raise exception 'search_catalog_page cambió: revisar antes de agrupar por modelo';
  end if;
  if to_regclass('public.catalog_product_groups') is not null then raise exception 'catalog_product_groups ya existe'; end if;
end $guard$;

-- En placas de video, catalog_exact_offer_attributes no distingue algunas líneas que son otro SKU
-- ("Eagle OC" y "Eagle Max OC" quedaban juntas: 32 ofertas en una tarjeta). Esas palabras se suman
-- a la clave: separar de más deja el comportamiento anterior; unir de más mezcla productos.
-- Con ellas, las placas de video con ofertas de 24 h quedan en 218 grupos (eran 315 identidades).
create function public.catalog_group_key(p_name text, p_category text)
returns text language plpgsql immutable parallel safe set search_path=pg_catalog,public as $$
declare attrs jsonb; extra text := '';
begin
  if p_category in ('procesadores','tarjetas-graficas') then
    attrs := public.catalog_exact_offer_attributes(p_name, p_category);
    if attrs is not null then
      if p_category = 'tarjetas-graficas' then
        select coalesce(string_agg(v,'-' order by v),'') into extra from (select distinct x[1] v from regexp_matches(public.catalog_identity_text(p_name),
          '\m(max|sff|lp|low profile|v2|v3|plus|pro|elite|master|xtreme|vision|mini|itx|twin|triple|ice|white|blanca|blanco|snow|oc|ultra|extreme|duo|x2|x3|lhr|rev\s*\d(\.\d)?)\M','g') x) a;
      end if;
      return 'x:'||md5(attrs::text||extra);
    end if;
  end if;
  return 'i:'||public.catalog_identity_text(p_name);
end $$;

-- Serializa el backfill con los writers del catálogo.
lock table public.products in share row exclusive mode;
create table public.catalog_product_groups (
  id text primary key references public.products(id) on update cascade on delete cascade,
  category text not null,
  catalog_group text not null
);
alter table public.catalog_product_groups enable row level security;
create policy catalog_product_groups_read on public.catalog_product_groups for select to anon,authenticated,service_role using(true);
revoke all on public.catalog_product_groups from public,anon,authenticated,service_role;
grant select on public.catalog_product_groups to anon,authenticated,service_role;

create function public.sync_catalog_product_groups()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if tg_op='DELETE' then
    delete from public.catalog_product_groups where id=old.id;
  else
    if tg_op='UPDATE' and (old.id is distinct from new.id or not new.catalog_component) then
      delete from public.catalog_product_groups where id=old.id;
    end if;
    if new.catalog_component then
      insert into public.catalog_product_groups(id,category,catalog_group)
      values(new.id,new.category,public.catalog_group_key(new.name,new.category))
      on conflict(id) do update set category=excluded.category,catalog_group=excluded.catalog_group;
    elsif tg_op='UPDATE' then
      delete from public.catalog_product_groups where id=new.id;
    end if;
  end if;
  return null;
end $$;
revoke all on function public.sync_catalog_product_groups() from public,anon,authenticated;
grant execute on function public.sync_catalog_product_groups() to service_role;
create trigger catalog_product_groups_insert after insert on public.products
for each row when(new.catalog_component) execute function public.sync_catalog_product_groups();
create trigger catalog_product_groups_update after update on public.products
for each row when((old.id,old.name,old.category,old.catalog_component) is distinct from (new.id,new.name,new.category,new.catalog_component))
execute function public.sync_catalog_product_groups();
create trigger catalog_product_groups_delete after delete on public.products
for each row when(old.catalog_component) execute function public.sync_catalog_product_groups();

insert into public.catalog_product_groups(id,category,catalog_group)
select id,category,public.catalog_group_key(name,category) from public.products where catalog_component;
create index catalog_product_groups_group_idx on public.catalog_product_groups(category,catalog_group);
analyze public.catalog_product_groups;
do $$ begin
  if (select count(*) from public.catalog_product_groups) <> (select count(*) from public.products where catalog_component) then
    raise exception 'Backfill de grupos inconsistente';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.search_catalog_page(p_query text DEFAULT ''::text, p_category text DEFAULT NULL::text, p_stores text[] DEFAULT '{}'::text[], p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_sort text DEFAULT 'relevance'::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
 SET jit TO 'off'
 SET statement_timeout TO '8s'
AS $function$
declare normalized_query text := public.catalog_search_text(p_query); candidate text; result jsonb; words text[]; query_chip text[]; kind text := 'gpu'; candidate_sql text; ram_query boolean;
begin
  if p_page is null or p_page<1 or p_page_size is null or p_page_size not between 1 and 48
    or p_sort is null or p_sort not in ('relevance','price-asc','price-desc','name','newest')
    or length(coalesce(p_query,''))>240 or cardinality(p_stores)>80
    or p_min_price<0 or p_max_price<0 then raise exception 'Invalid catalog page parameters'; end if;
  query_chip := public.catalog_chip(p_query,'gpu');
  if query_chip is null then kind := 'cpu'; query_chip := public.catalog_chip(p_query,'cpu'); end if;
  ram_query := p_category='memoria-ram' or (p_category is null and query_chip is null
    and normalized_query ~ '\m(ddr[345]|ram|memoria)\M');
  if ram_query then
    normalized_query := public.catalog_ram_search_text(normalized_query);
  end if;
  -- La columna almacenada conserva el formato anterior. El prefiltro indexado
  -- usa una parte estable de unidades/kits, luego el matcher exige firma exacta.
  select word into candidate from (
    select case when ram_query then
      case when token ~ '^[0-9]+(gb|mhz)$' then regexp_replace(token,'(gb|mhz)$','')
        when token ~ '^[1-8]x[0-9]+gb$' then substring(token from 'x([0-9]+)')
        else token end
      else token end as word from unnest(string_to_array(normalized_query,' ')) token
  ) stable_tokens
    where length(word)>1 order by (word~'[0-9]') desc,length(word) desc,word limit 1;

  words := array(select word from unnest(string_to_array(normalized_query,' ')) word where length(word)>1);
  if ram_query then
    kind := 'ram'; query_chip := null;
  end if;
  -- Un número solo no identifica una familia: 7600 puede ser Ryzen o Radeon.
  -- La categoría CPU explícita conserva su firma; el resto conserva el token
  -- obligatorio y los filtros sin imponerle un procesador a una placa de video.
  if normalized_query ~ '^[0-9]{3,5}$' and p_category is distinct from 'procesadores' then
    query_chip := null;
  end if;

  -- El piso (incluido cero) solicita sólo ofertas comparables actuales.
  -- El resto conserva el contrato histórico y las reglas de texto/tienda.
  if normalized_query='' and coalesce(cardinality(p_stores),0)=0
    and (p_min_price is not null or p_max_price is not null) then
    candidate_sql := $current_catalog$
  with recent_summaries as materialized (
    select product_id,comparable_stats,comparable_valid_until,null::jsonb as comparable_offers from public.catalog_price_summaries
    where comparable_latest_observed_at >= now() - interval '24 hours'
      and comparable_stats is not null and now()<comparable_valid_until
      and ($4 is null or (comparable_stats->>'lowest')::numeric>=$4)
      and ($5 is null or (comparable_stats->>'lowest')::numeric<=$5)
    union all
    select product_id,comparable_stats,comparable_valid_until,comparable_offers from public.catalog_price_summaries
    where comparable_latest_observed_at >= now() - interval '24 hours'
      and (comparable_stats is null or now()>=comparable_valid_until)
  ), candidates as (
    select p.id,
      case when $6 in ('newest','relevance') then metadata.updated_at end as updated_at,
      null::timestamptz as last_scraped_at,
      case when $6='name' then p.catalog_name end as catalog_name,
      current.lowest,current.highest,current.average,current.available,current.offer_ids,
      current.available as comparable_available,current.observed_at,1 as identity_rank,
      current.lowest as g_current_lowest,current.lowest as g_any_lowest,current.highest as g_current_highest,current.highest as g_any_highest,
      current.average as g_current_average,current.average as g_any_average,current.available as g_available,
      current.available as g_comparable_available,current.observed_at as g_observed_at,array[p.id] as member_ids
    from recent_summaries summary
    join public.products_search_lookup p on p.id=summary.product_id
    left join public.products metadata on metadata.id=p.id and $6 in ('newest','relevance')
    cross join lateral (
      select (summary.comparable_stats->>'lowest')::numeric as lowest,
        (summary.comparable_stats->>'highest')::numeric as highest,
        (summary.comparable_stats->>'average')::numeric as average,
        (summary.comparable_stats->>'available')::bigint as available,
        summary.comparable_stats->>'urls' as urls,
        array(select value::uuid from jsonb_array_elements_text(summary.comparable_stats->'offer_ids')) as offer_ids,
        (summary.comparable_stats->>'observed_at')::timestamptz as observed_at
      where summary.comparable_stats is not null and now()<summary.comparable_valid_until
      union all
      select recalculated.*,null::timestamptz as observed_at
      from public.catalog_current_price_stats(summary.comparable_offers,'{}') recalculated
      where summary.comparable_stats is null or now()>=summary.comparable_valid_until
    ) current
    where ($2 is null or p.category=$2)
      -- Elegir la misma identidad ANTES del rango/frescura: una publicación
      -- inferior no reemplaza silenciosamente a la ficha canónica vencida.
      and p.id=(
        select preferred.id from public.products preferred
        where preferred.catalog_component and preferred.category=p.category
          and preferred.catalog_identity=p.catalog_identity
          and exists(select 1 from public.catalog_price_summaries s where s.product_id=preferred.id)
        order by (preferred.id like 'agrupado-%') desc,
          preferred.last_scraped_at desc nulls last,preferred.updated_at desc,preferred.id
        limit 1
      )
  )
    $current_catalog$;
  else
    candidate_sql := $reference_catalog$
  with matched_candidates as materialized (
    select p.id,
      case when $6='newest' or $6='relevance' then p.updated_at end as updated_at,
      case when $6='relevance' and $9<>'' then p.last_scraped_at end as last_scraped_at,
      case when $6='name' or ($6='relevance' and $9<>'') then p.catalog_name end as catalog_name,
      stats.lowest,stats.highest,stats.average,stats.available,stats.offer_ids,coalesce(current.available,0) as comparable_available,current.observed_at,
      p.category,p.catalog_identity,(p.id like 'agrupado-%') as grouped_identity,
      p.last_scraped_at as preference_scraped_at,p.updated_at as preference_updated_at,
      coalesce((select g.catalog_group from public.catalog_product_groups g where g.id=p.id),'i:'||p.catalog_identity) as catalog_group
    from public.products p join public.catalog_price_summaries summary on summary.product_id=p.id
    left join lateral (
      select (summary.comparable_stats->>'lowest')::numeric as lowest,(summary.comparable_stats->>'highest')::numeric as highest,
        (summary.comparable_stats->>'average')::numeric as average,(summary.comparable_stats->>'available')::bigint as available,
        summary.comparable_stats->>'urls' as urls,array(select value::uuid from jsonb_array_elements_text(summary.comparable_stats->'offer_ids')) as offer_ids,
        (summary.comparable_stats->>'observed_at')::timestamptz as observed_at
      where coalesce(cardinality($3),0)=0 and summary.comparable_stats is not null and now()<summary.comparable_valid_until
      union all
      select recalculated.*,(select max((offer->>'last_updated')::timestamptz) from jsonb_array_elements(summary.comparable_offers) offer
         where $6='relevance' and $9<>'' and (offer->>'id')::uuid=any(recalculated.offer_ids)) as observed_at
      from public.catalog_current_price_stats(summary.comparable_offers,$3) recalculated
      where summary.comparable_latest_observed_at>=now()-interval '24 hours'
        and (coalesce(cardinality($3),0)>0 or summary.comparable_stats is null or now()>=summary.comparable_valid_until)
    ) current on true
    cross join lateral (
      select current.lowest,current.highest,current.average,current.available,current.urls,current.offer_ids,
        public.catalog_identity_text(current.urls) ~ '\m(sodimm|so\s*dimm|notebook|laptop)\M' as portable_listing
        where current.lowest is not null
      union all
      select summary.lowest,summary.highest,summary.average,summary.available,summary.urls,summary.offer_ids,summary.portable_listing
        where current.lowest is null and coalesce(cardinality($3),0)=0
      union all
      select filtered.*,public.catalog_identity_text(filtered.urls) ~ '\m(sodimm|so\s*dimm|notebook|laptop)\M'
        from public.catalog_price_stats((select coalesce(jsonb_agg(offer),'[]') from jsonb_array_elements(summary.best_offers) offer where offer->>'store_id'=any($3))) filtered
        where current.lowest is null and coalesce(cardinality($3),0)>0
    ) stats
    where ($2 is null or p.category=$2) and p.catalog_component
      and ($10 is null or p.catalog_document like '%'||$10||'%')
      and ($13='ram' or cardinality($11)>2 or not exists(
        select 1 from unnest($11) word
        where position(' '||word||' ' in ' '||p.catalog_name||' ')=0))
      and (coalesce(cardinality($3),0)=0 or summary.store_ids && $3)
      and ($9='' or public.catalog_matches_prepared(p.name,p.catalog_name,p.catalog_document,$9,$11,$12,$13,stats.urls,stats.portable_listing))
  ), candidates as (
    -- Materializar después de verificar texto y oferta evita ordenar los JSON
    -- completos de cada tienda. La preferencia de identidad conserva su orden.
    select m.*,
      min(lowest) filter (where comparable_available>0) over grp as g_current_lowest,min(lowest) over grp as g_any_lowest,
      max(highest) filter (where comparable_available>0) over grp as g_current_highest,max(highest) over grp as g_any_highest,
      avg(average) filter (where comparable_available>0) over grp as g_current_average,avg(average) over grp as g_any_average,
      sum(available) over grp as g_available,sum(comparable_available) over grp as g_comparable_available,
      max(observed_at) over grp as g_observed_at,array_agg(id) over grp as member_ids,
      row_number() over(partition by category,catalog_group
      order by grouped_identity desc,preference_scraped_at desc nulls last,preference_updated_at desc,id) as identity_rank
         from matched_candidates m
     window grp as (partition by category,catalog_group)

  )
    $reference_catalog$;
    if p_min_price is not null or p_max_price is not null then
      -- Cada ganador elegible tiene una oferta actual. Sembrar su identidad
      -- y expandir TODAS las copias conserva la preferencia canónica vencida.
      -- El matcher completo posterior conserva las señales de la oferta.
      candidate_sql := replace(candidate_sql,'  with matched_candidates as materialized (',$current_seed$
  with possible_current_product_ids as materialized (
    -- Primer brazo: índice observed existente, incluye recálculos necesarios.
    select product_id from public.catalog_price_summaries
    where comparable_latest_observed_at>=now()-interval '24 hours'
    union all
    -- Segundo brazo disjunto: cache válida con latest anterior/ausente.
    -- Índice parcial cubre producto y latest sin cargar el JSON de precios.
    select product_id from public.catalog_price_summaries
    where comparable_stats is not null and now()<comparable_valid_until
      and (comparable_latest_observed_at<now()-interval '24 hours'
        or comparable_latest_observed_at is null)
  ), seeded_identities as materialized (
    select distinct seed.category,coalesce(sg.catalog_group,'i:'||seed.catalog_identity) as catalog_group
     from possible_current_product_ids current_ids
     join public.products_search_lookup seed on seed.id=current_ids.product_id
     left join public.catalog_product_groups sg on sg.id=seed.id

    where ($2 is null or seed.category=$2)
      and ($10 is null or seed.catalog_document like '%'||$10||'%')
      and ($13='ram' or cardinality($11)>2 or not exists(
        select 1 from unnest($11) word
        where position(' '||word||' ' in ' '||seed.catalog_name||' ')=0))
  ), matched_candidates as materialized (
$current_seed$);
      candidate_sql := replace(candidate_sql,
        'from public.products p join public.catalog_price_summaries summary on summary.product_id=p.id',
        'from seeded_identities seeded join public.catalog_product_groups eg on eg.category=seeded.category and eg.catalog_group=seeded.catalog_group join public.products p on p.id=eg.id join public.catalog_price_summaries summary on summary.product_id=p.id');
    end if;
  end if;

  execute candidate_sql || $catalog$
, eligible as materialized (
        select * from (
      select id,updated_at,last_scraped_at,catalog_name,coalesce(g_current_lowest,g_any_lowest) as lowest,
        coalesce(g_current_highest,g_any_highest) as highest,coalesce(g_current_average,g_any_average) as average,
        g_available as available,g_comparable_available as comparable_available,g_observed_at as observed_at,member_ids
      from candidates where identity_rank=1
    ) grouped
    where (($4 is null and $5 is null) or comparable_available>0)
      and ($4 is null or lowest>=$4) and ($5 is null or lowest<=$5)
  ), scored as (
    select e.*,case when $9='' or $6<>'relevance' then 0 else
      25*(select count(*) from unnest(string_to_array($9,' ')) word where length(word)>1 and position(' '||word||' ' in ' '||e.catalog_name||' ')>0)
      + case when not exists(select 1 from unnest(string_to_array($9,' ')) word where length(word)>1 and position(' '||word||' ' in ' '||e.catalog_name||' ')=0) then 120 else 0 end
      + case when position(' '||$9||' ' in ' '||e.catalog_name||' ')>0 then 120 else 0 end
      + greatest(0,20-floor(e.lowest/200000))+least(15,greatest(0,e.comparable_available-1)*5)
      + case when e.observed_at>=now()-interval '4 hours' then 18
        when e.observed_at>=now()-interval '24 hours' then 12 else -12 end end as score
    from eligible e
  ), totals as (
    select count(*) as total,ceil(count(*)::numeric/$8)::int as pages from eligible
  ), bounds as (
    select *,greatest(1,least($7,greatest(pages,1))) as page from totals
  ), page_items as materialized (
    select * from scored order by
      case when $6 in ('price-asc','price-desc') then (comparable_available>0)::int end desc,
      case when $6='price-asc' then lowest end asc,
      case when $6='price-desc' then lowest end desc,
      case when $6='name' then catalog_name end asc,
      case when $6='newest' or ($6='relevance' and $9='') then updated_at end desc,
      case when $6='relevance' then
        case when comparable_available=0 then 0
          when observed_at between now()-interval '24 hours' and now()+interval '1 minute' then 2 else 1 end
        end desc,
      case when $6='relevance' then score end desc,
      case when $6='relevance' then lowest end asc,id asc
    limit $8 offset (select (page::bigint-1)*$8 from bounds)
  ), page_rows as (
    select *,row_number() over(order by
      case when $6 in ('price-asc','price-desc') then (comparable_available>0)::int end desc,
      case when $6='price-asc' then lowest end asc,
      case when $6='price-desc' then lowest end desc,
      case when $6='name' then catalog_name end asc,
      case when $6='newest' or ($6='relevance' and $9='') then updated_at end desc,
      case when $6='relevance' then
        case when comparable_available=0 then 0
          when observed_at between now()-interval '24 hours' and now()+interval '1 minute' then 2 else 1 end
        end desc,
      case when $6='relevance' then score end desc,
      case when $6='relevance' then lowest end asc,id asc) as position from page_items
  )
  select jsonb_build_object('total',b.total,'totalPages',b.pages,'page',b.page,'pageSize',$8,
    'products',coalesce((select jsonb_agg(
      (to_jsonb(p)-'catalog_name'-'catalog_document'-'catalog_identity'-'catalog_component')||jsonb_build_object(
        'lowest_price',r.lowest,'highest_price',r.highest,'average_price',r.average,
        'product_prices',(select jsonb_agg(to_jsonb(o) order by o.price,o.store_id,o.url)
          from (select distinct on (x.store_id,x.url) x.* from public.product_prices x
            where x.product_id=any(r.member_ids) and (coalesce(cardinality($3),0)=0 or lower(x.store_id)=any($3))
            order by x.store_id,x.url,x.last_updated desc nulls last) o)
      ) order by r.position) from page_rows r join public.products p on p.id=r.id),'[]'::jsonb))
  from bounds b
  $catalog$ into result using p_query,p_category,p_stores,p_min_price,p_max_price,p_sort,p_page,p_page_size,normalized_query,candidate,words,query_chip,kind;
  return result;
end $function$;

commit;
