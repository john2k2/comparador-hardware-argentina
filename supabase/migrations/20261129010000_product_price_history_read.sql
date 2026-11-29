-- Historial de precio visible en la ficha (29/11/2026).
--
-- price_history tiene RLS sin políticas: el rol público no la lee. En lugar de abrir la tabla, esta
-- función devuelve sólo lo que la ficha necesita para "precio más bajo en 30/90 días": precios con
-- stock de los últimos 90 días de las publicaciones que la ficha ya acepta como comparables
-- (p_offer_urls). Incluye las filas de los productos de la misma clave canónica y categoría, como
-- hace la ficha al unir ofertas. Son precios públicos de tiendas; no expone otra cosa.
--
-- Usa los índices price_history_offer_idx y price_history_product_recorded_idx.
-- Revertir: drop function public.product_price_history(text,text[]);
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create or replace function public.product_price_history(p_product_id text, p_offer_urls text[])
returns table(store_id text, offer_url text, price numeric, recorded_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public as $body$
declare
 ids text[];
begin
 if p_product_id is null or length(p_product_id) not between 1 and 300
   or p_offer_urls is null or cardinality(p_offer_urls) not between 1 and 60
   or exists(select 1 from unnest(p_offer_urls) u where u is null or length(u) > 2000) then
  raise exception 'PRICE_HISTORY_INVALID_REQUEST';
 end if;
 select array_agg(p.id) into ids from (
  select x.id from public.products base
  join public.products x on x.canonical_product_key = base.canonical_product_key and x.category = base.category
  where base.id = p_product_id and base.canonical_product_key is not null
  order by x.id limit 201
 ) p;
 ids := array_append(coalesce(ids, '{}'), p_product_id);
 return query
 select h.store_id, h.offer_url, h.price, h.recorded_at
 from public.price_history h
 where h.product_id = any(ids) and h.offer_url = any(p_offer_urls)
  and h.recorded_at > now() - interval '90 days'
  and h.stock in ('in-stock','low-stock') and h.price > 0
 order by h.recorded_at desc
 limit 5000;
end $body$;

revoke all on function public.product_price_history(text,text[]) from public;
grant execute on function public.product_price_history(text,text[]) to anon,authenticated,service_role;
commit;
