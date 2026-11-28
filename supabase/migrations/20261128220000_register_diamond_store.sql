-- Registrar Diamond en stores (28/11/2026). catalog_inventory_sources tiene FK a stores y Diamond no
-- tenía fila: las tiendas sólo se crean al guardar su primera oferta, y la primera oferta de Diamond
-- llega justamente por el inventario. El barrido de las 21:20 falló con REFRESH_INVENTORY_CLAIM_FAILED.
insert into public.stores (id, name, logo, url, color, is_active)
values ('diamond', 'Diamond', '/pixel-box.svg', 'https://www.diamondcomputacion.com.ar', '#0ea5e9', true)
on conflict (id) do nothing;
