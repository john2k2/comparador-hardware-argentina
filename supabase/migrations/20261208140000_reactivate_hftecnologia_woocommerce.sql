-- HF Tecnología vuelve a leerse, ahora como WooCommerce (08/12/2026).
--
-- Se pausó el 27/11 (20261127200000) por 404 en todas sus URLs: dejó Foxtienda por WordPress y
-- WooCommerce. La sonda de solo lectura desde GitHub Actions (scripts/ops/probe-paused-stores.mjs)
-- confirmó el 08/12: Store API pública (/wp-json/wc/store/v1/products) con precio ARS y stock, búsqueda
-- /?s=…&post_type=product con tarjetas estándar, y un robots.txt que sólo excluye filtros y orden.
-- El código la pasa a WOOCOMMERCE_STORES en el mismo PR.
--
-- Sus ofertas viejas tienen URLs de Foxtienda: darán 404 y, desde el mismo PR, un 404 cuenta como
-- publicación ausente, así que la regla de "no publicadas" las retira sola. No se borra historial.
-- No suma la tienda al inventario completo (claim_catalog_inventory): queda para otro paso.
--
-- No volver a correr 20261127200000 después de esto. Revertir: is_active=false.
begin;
set local lock_timeout='5s';
update public.stores set is_active = true, url = 'https://hftecnologia.com.ar', updated_at = now() where id = 'hftecnologia';
commit;
