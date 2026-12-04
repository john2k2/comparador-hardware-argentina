-- Paridad de identidad TS/SQL: catalog_exact_offer_attributes(title, category) debe devolver exactamente
-- lo que exactOfferAttributes (TS) guardó en src/lib/quality/identity-parity.fixture.json (null = sin
-- prueba). El mismo archivo lo lee src/lib/quality/identity-parity.test.ts: un cambio de identidad de un
-- solo lado rompe verify. Se corre desde la raíz del repositorio.
\set fixture `cat src/lib/quality/identity-parity.fixture.json`
select set_config('parity.fixture', :'fixture', false);
do $$
declare bad text; total int;
begin
 select count(*), string_agg(format('%s | %s | SQL %s | TS %s', c->>'category', c->>'title',
   coalesce(public.catalog_exact_offer_attributes(c->>'title', c->>'category'), 'null'::jsonb), c->'expected'), E'\n')
   filter (where coalesce(public.catalog_exact_offer_attributes(c->>'title', c->>'category'), 'null'::jsonb) is distinct from c->'expected')
 into total, bad
 from jsonb_array_elements(current_setting('parity.fixture')::jsonb->'cases') c;
 assert total >= 70, format('El fixture de paridad tiene %s casos', total);
 assert bad is null, E'Diferencias TS/SQL:\n' || bad;
end $$;
