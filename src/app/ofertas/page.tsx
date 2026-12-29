import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { buildPublicPageMetadata } from '@/lib/seo/metadata';
import { readPriceDrops } from '@/lib/offers/price-drops-reader';
import { OFFERS_SLOT, renderOffers } from '@/lib/offers/offer-html';

// Abre el desplegable de la categoría al llegar por el índice (#bajas-…) o con un enlace directo.
const OPEN_CATEGORY_SCRIPT = `(()=>{const o=()=>{const s=location.hash&&document.getElementById(location.hash.slice(1));const d=s&&s.querySelector('details');if(d)d.open=true};addEventListener('hashchange',o);document.addEventListener('DOMContentLoaded',o);o()})()`;

export const metadata: Metadata = buildPublicPageMetadata({
  path: '/ofertas',
  title: 'Bajas de precio de hardware en Argentina',
  description: 'Precios observados en tiendas argentinas frente al historial de cada modelo. Compará otras tiendas y sumá el envío antes de comprar.',
});

export default async function OffersPage() {
  const nonce = (await headers()).get('x-content-security-policy-nonce') ?? '';
  const shell = process.env.OFFERS_SHELL_BUILD === '1';
  const content = shell ? OFFERS_SLOT : renderOffers(await readPriceDrops(60), nonce);
  return (
    <div className="container mx-auto px-4 py-8">
      <header className="mb-6 max-w-3xl">
        <h1 className="font-pixel text-[16px] md:text-[20px] leading-tight text-primary mb-3">Bajas de precio de hardware</h1>
        <p className="font-body text-base leading-relaxed">
          Mostramos el menor precio comparable de cada modelo cuando está al menos un 5 % por debajo de su valor típico.
        </p>
        <details className="mt-3 border-y-2 border-border">
          <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm font-bold text-secondary marker:text-secondary">Cómo calculamos el precio típico</summary>
          <p className="pb-3 font-mono text-xs leading-relaxed text-muted-foreground">
            Comparamos la misma variante entre tiendas. El valor típico es la mediana de los mínimos diarios con stock de los 30 días anteriores. Conservamos cada precio hasta 7 días si no hay novedades y exigimos al menos 5 días con datos.
            Usamos observaciones de las últimas 24 horas. Abrí «Comparar tiendas», sumá el envío y confirmá stock y forma de pago en el comercio.
          </p>
        </details>
      </header>

      {/* El Worker completa este bloque de HTML nativo antes de servir el documento. */}
      <div suppressHydrationWarning dangerouslySetInnerHTML={{ __html: content }} />
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: OPEN_CATEGORY_SCRIPT }} />
    </div>
  );
}
