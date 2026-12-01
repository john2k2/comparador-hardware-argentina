-- Bajas de precio reales para /ofertas (01/12/2026).
--
-- Compara el mejor precio comparable actual de cada producto (catalog_price_summaries, observado en
-- 24 h) con su precio típico de los 30 días anteriores: la mediana de los mínimos diarios con stock en
-- price_history, sin contar las últimas 24 h. La mediana ignora un precio mal leído y un descuento
-- inflado (subir el precio para "bajarlo") no mueve la referencia. Exige días con historia suficientes.
-- Un mismo modelo con dos filas (misma clave canónica) aparece una vez, con su mayor baja.
-- Medido el 01/12 en el VPS: 15 bajas ≥ 7 % con ≥ 7 días, 1,4 s; la página se regenera cada 30 min.
-- price_history tiene RLS sin políticas: security definer expone sólo precios agregados y públicos.
-- Revertir: drop function public.catalog_price_drops(numeric,integer,integer);
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create or replace function public.catalog_price_drops(p_min_drop numeric default 0.05, p_min_days integer default 5, p_limit integer default 120)
returns table(product_id text, lowest numeric, typical numeric, min30 numeric, days integer, drop_pct numeric)
language plpgsql stable security definer set search_path=pg_catalog,public set statement_timeout='8s' as $body$
begin
  if p_min_drop is null or p_min_drop <= 0 or p_min_drop >= 0.9 or p_min_days is null or p_min_days not between 3 and 30
    or p_limit is null or p_limit not between 1 and 300 then
    raise exception 'PRICE_DROPS_INVALID_REQUEST';
  end if;
  return query
  with cur as (
    select s.product_id, (s.comparable_stats->>'lowest')::numeric as lowest
    from public.catalog_price_summaries s
    where s.comparable_latest_observed_at >= now() - interval '24 hours'
      and s.comparable_stats is not null and now() < s.comparable_valid_until
  ), daily as (
    select h.product_id, date_trunc('day', h.recorded_at) as d, min(h.price) as p
    from public.price_history h join cur c on c.product_id = h.product_id
    where h.recorded_at >= now() - interval '30 days' and h.recorded_at < now() - interval '1 day'
      and h.stock in ('in-stock','low-stock') and h.price > 0
    group by 1, 2
  ), ref as (
    select daily.product_id, (percentile_cont(0.5) within group (order by daily.p))::numeric as median,
      min(daily.p) as min30, count(*)::integer as days
    from daily group by daily.product_id having count(*) >= p_min_days
  ), drops as (
    select c.product_id, c.lowest, round(r.median) as typical, r.min30, r.days,
      round(1 - c.lowest / r.median, 4) as drop_pct,
      coalesce(p.canonical_product_key, p.id) as identity
    from cur c join ref r on r.product_id = c.product_id join public.products p on p.id = c.product_id
    where p.catalog_component and c.lowest > 0 and c.lowest <= r.median * (1 - p_min_drop)
  ), ranked as (
    select d.*, row_number() over (partition by d.identity order by d.drop_pct desc, d.product_id) as rank
    from drops d
  )
  select ranked.product_id, ranked.lowest, ranked.typical, ranked.min30, ranked.days, ranked.drop_pct
  from ranked where ranked.rank = 1
  order by ranked.drop_pct desc, ranked.product_id
  limit p_limit;
end $body$;

revoke all on function public.catalog_price_drops(numeric,integer,integer) from public;
grant execute on function public.catalog_price_drops(numeric,integer,integer) to anon,authenticated,service_role;
commit;
