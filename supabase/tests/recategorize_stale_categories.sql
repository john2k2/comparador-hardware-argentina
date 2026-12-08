-- Categorías viejas (migración 20261208150000): mueve sólo filas de la lista que siguen en su
-- categoría de origen y corrige el prefijo de las claves. La migración confirma su transacción,
-- así que los datos de prueba se insertan confirmados y se borran al final.
insert into public.products(id,name,model,category,canonical_product_key,variant_key) values
 ('agrupado-almacenamiento-combo-1000ng4-12gb-512gb-b6-bmax-core-i3-mini-pc-61vj6h',
  'Mini PC Bmax B6 Plus Intel Core i3-1000NG4 12GB 512GB','B6','almacenamiento',
  'almacenamiento::bundle:mini-pc-bmax-b6','almacenamiento::bundle:mini-pc-bmax-b6'),
 ('agrupado-memoria-ram-am4-atx-b450mhp-biostar-ddr4-mb-1be26fm','MB Asus placa madre DDR5','MB','perifericos','perifericos::generic:asus','perifericos::generic:asus'),
 ('recat-fuera-de-lista','Mini Pc fuera de la lista','X','almacenamiento','almacenamiento::x','almacenamiento::x');

\ir ../migrations/20261208150000_recategorize_stale_categories.sql

do $$
begin
 assert (select category='computadoras' and canonical_product_key='computadoras::bundle:mini-pc-bmax-b6'
   and variant_key='computadoras::bundle:mini-pc-bmax-b6'
  from public.products where id='agrupado-almacenamiento-combo-1000ng4-12gb-512gb-b6-bmax-core-i3-mini-pc-61vj6h'),
  'No movió la mini PC ni su clave';
 -- Ya no estaba en la categoría de origen (memoria-ram): queda como está.
 assert (select category from public.products where id='agrupado-memoria-ram-am4-atx-b450mhp-biostar-ddr4-mb-1be26fm') = 'perifericos', 'Movió una fila que cambió de categoría';
 assert (select category from public.products where id='recat-fuera-de-lista') = 'almacenamiento', 'Movió una fila fuera de la lista';
end $$;

delete from public.products where id in ('agrupado-almacenamiento-combo-1000ng4-12gb-512gb-b6-bmax-core-i3-mini-pc-61vj6h',
 'agrupado-memoria-ram-am4-atx-b450mhp-biostar-ddr4-mb-1be26fm','recat-fuera-de-lista');
