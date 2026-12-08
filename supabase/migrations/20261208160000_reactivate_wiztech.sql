-- WizTech vuelve a leerse (08/12/2026).
--
-- Se pausó el 27/11 (20261127200000) por casi cero observaciones (2 de 51). La sonda de solo lectura
-- desde GitHub Actions (scripts/ops/probe-paused-stores.mjs) mostró el 08/12 que la tienda responde y la
-- búsqueda funciona ("rtx 5060" 12 productos, "ryzen 5 7600" 2): el problema era el stock. De 1.570
-- productos habilitados, 1.042 no informan Cantidad en su API y el refresco descarta el stock desconocido.
--
-- Decisión de John (08/12/2026): sólo cuenta como disponible lo que informa cantidad (151 con
-- Cantidad > 0 ese día). El resto queda 'unknown' y no se publica como comparable. El mismo PR hace que
-- el scraper lea el catálogo completo (~1,5 MB) una vez cada 5 minutos en vez de una vez por oferta.
--
-- No volver a correr 20261127200000 después de esto. Revertir: is_active=false.
begin;
set local lock_timeout='5s';
update public.stores set is_active = true, updated_at = now() where id = 'wiztech';
commit;
