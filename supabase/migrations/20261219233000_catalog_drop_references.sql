-- Aplicar antes del lector de Ofertas. Reversión tras retirar ese lector:
-- drop function public.catalog_drop_references(jsonb);
begin;
set local lock_timeout = '5s';
create function public.catalog_drop_references(p_listings jsonb)
returns table(product_id text, typical numeric, min30 numeric, days integer)
language plpgsql stable security definer
set search_path = pg_catalog, public
set statement_timeout = '8s'
set timezone = 'America/Argentina/Buenos_Aires'
as $body$
begin
  if jsonb_typeof(p_listings) is distinct from 'array' or jsonb_array_length(p_listings) not between 1 and 1000
    or pg_column_size(p_listings) > 3000000 then
    raise exception 'DROP_REFERENCES_INVALID_REQUEST';
  end if;
  return query
  with listings as (
    -- Sólo publicaciones existentes. El lector valida variante y destino antes de agrupar.
    select distinct r.target, r.source_id, r.merchant, r.link
    from jsonb_to_recordset(p_listings) as r(target text, source_id text, merchant text, link text)
    join public.products t on t.id = r.target
    join public.products s on s.id = r.source_id and s.category = t.category
      and (s.id = t.id or s.canonical_product_key = t.canonical_product_key)
    join public.product_prices p on p.product_id = s.id and p.store_id = r.merchant and p.url = r.link
  ), observations as (
    select distinct on (l.target,l.merchant,l.link,h.recorded_at::date)
      l.target,l.merchant,l.link,h.recorded_at::date as d,h.stock,h.price
    from listings l join public.price_history h on h.product_id = l.source_id
      and h.store_id = l.merchant and h.offer_url = l.link
    where h.recorded_at >= current_date - 37 and h.recorded_at < current_date
    order by l.target,l.merchant,l.link,h.recorded_at::date,h.recorded_at desc,h.id desc
  ), spans as (
    -- Una baja de stock interrumpe el arrastre. Tras siete días sin cambios vence la referencia.
    select o.*, lead(o.d) over (partition by o.target,o.merchant,o.link order by o.d) as next_day
    from observations o
  ), daily as (
    select s.target, cal.d, min(s.price) as amount
    from spans s cross join lateral generate_series(
      greatest(s.d - current_date, -30), least(s.d - current_date + 7, s.next_day - current_date - 1, -1)
    ) cal(d)
    where s.stock in ('in-stock','low-stock') and s.price > 0
    group by s.target, cal.d
  )
  select d.target, round((percentile_cont(0.5) within group (order by d.amount))::numeric, 2),
    min(d.amount)::numeric, count(*)::integer
  from daily d group by d.target having count(*) >= 5;
end $body$;
revoke all on function public.catalog_drop_references(jsonb) from public;
grant execute on function public.catalog_drop_references(jsonb) to anon, authenticated, service_role;
commit;
