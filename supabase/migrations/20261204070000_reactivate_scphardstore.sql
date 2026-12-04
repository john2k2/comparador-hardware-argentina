-- SCP Hardstore vuelve a leerse (04/12/2026).
--
-- Se pausó el 27/11 (20261127200000) por un 403 al runner, cuando todavía usaba un User-Agent de
-- navegador. El 04/12 a las 04:22 UTC, desde el VPS y con el User-Agent identificado del comparador,
-- la portada respondió 200. La sesión de scrapers probó el scraper de main contra la tienda (búsqueda
-- WooCommerce /?s=…&post_type=product): "rtx 5060" 24 resultados, "ryzen 5 7600" 13, "memoria ddr4
-- 16gb" 24, y la ficha lee precio y stock. HardGamers muestra 153 ofertas suyas en la muestra; nosotros 2.
--
-- No volver a correr 20261127200000 después de esto. Revertir: is_active=false.
begin;
set local lock_timeout='5s';
update public.stores set is_active = true, updated_at = now() where id = 'scphardstore';
commit;
