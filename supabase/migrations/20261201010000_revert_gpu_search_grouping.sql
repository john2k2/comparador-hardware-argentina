-- Revierte la agrupación de placas de video en la búsqueda (01/12/2026).
--
-- Aplicada 20261130010000 en el VPS a las 11:42 UTC, /search?q=rtx 5060 quedó en "Global Error"
-- (React #441) y el renderer de Chrome se colgaba, también con la imagen web anterior: la causa era
-- el dato agrupado, no el código. Se revirtió en el VPS a las 11:53 UTC con esta misma definición;
-- la búsqueda volvió sin errores. Los procesadores siguen agrupados (funcionan desde el 30/11).
-- Las claves canónicas alineadas de 20261130010000 se conservan: la ficha las usa y no causan el error.
-- Volver a agrupar placas sólo después de reproducir y corregir el error del cliente.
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
from public.products p where p.id=g.id and p.category='tarjetas-graficas';
commit;
