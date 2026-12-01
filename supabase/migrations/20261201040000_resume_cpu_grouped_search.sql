-- Reactiva la búsqueda agrupada por modelo para procesadores (01/12/2026).
--
-- Pausada por 20261201020000 tras el incidente del 30/11 (tarjetas cuyo precio no coincidía con sus
-- ofertas comparables hacían fallar la página). La corrección de identity-page-guard (#54) ya está
-- publicada en el VPS: una tarjeta así se recalcula o sale de la página en lugar de romperla.
-- Reactivada en el VPS a las 15:06 UTC: 20 búsquedas populares sin errores en la página real y el
-- chequeo con Chrome OK; "ryzen 7 5700x" reúne 43 ofertas en una tarjeta, "i3 12100f" 16.
-- Placas de video siguen por identidad (20261201010000).
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
create or replace function public.catalog_group_key(p_name text, p_category text)
returns text language plpgsql immutable parallel safe set search_path=pg_catalog,public as $$
declare attrs jsonb;
begin
  if p_category = 'procesadores' then
    attrs := public.catalog_exact_offer_attributes(p_name, p_category);
    if attrs is not null then return 'x:'||md5(attrs::text); end if;
  end if;
  return 'i:'||public.catalog_identity_text(p_name);
end $$;
update public.catalog_product_groups g set catalog_group=public.catalog_group_key(p.name,p.category)
from public.products p where p.id=g.id and p.category='procesadores';
commit;
