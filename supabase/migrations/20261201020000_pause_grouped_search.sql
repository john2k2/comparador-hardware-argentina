-- Pausa la búsqueda agrupada por modelo (01/12/2026).
--
-- Con procesadores agrupados (20261129040000, aplicada el 30/11 a las 17:10 UTC), muchas búsquedas
-- ("ryzen 7 5700x", "i5 12400f", "ryzen 7 7800x3d"…) daban error en la página: la tarjeta reunía
-- ofertas de otras filas del grupo cuya revisión de identidad está atada al nombre de su propia fila;
-- contra el nombre de la ganadora TypeScript las trata como pendientes y no las cuenta, SQL sí. El
-- mínimo no coincidía, hasCurrentSearchPagePrices fallaba y readInitialSearchPage lanzaba error.
-- Se pausó en el VPS a las 13:57 UTC con esta definición; las 14 búsquedas probadas volvieron.
-- La tabla, el trigger y la función quedan: volver a agrupar cambia sólo catalog_group_key, después de
-- publicar la corrección de identity-page-guard y probar búsquedas populares en la página real.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
create or replace function public.catalog_group_key(p_name text, p_category text)
returns text language plpgsql immutable parallel safe set search_path=pg_catalog,public as $$
begin
  return 'i:'||public.catalog_identity_text(p_name);
end $$;
update public.catalog_product_groups g set catalog_group=public.catalog_group_key(p.name,p.category)
from public.products p where p.id=g.id and g.catalog_group like 'x:%';
commit;
