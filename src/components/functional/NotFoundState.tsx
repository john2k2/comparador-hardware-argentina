import { Button } from '@/components/ui/Button';

export function NotFoundState({ product = false, backHref = '/' }: { product?: boolean; backHref?: string }) {
  return (
    <section className="container mx-auto px-4 py-12 md:py-20 text-center">
      <div className="bg-card border-[3px] border-primary p-5 md:p-8 max-w-2xl mx-auto pixel-shadow-primary">
        <p className="font-mono text-sm font-bold text-primary mb-4">ERROR 404</p>
        <h1 className="font-mono! text-xl md:text-2xl font-bold mb-4">{product ? 'Producto no encontrado' : 'Página no encontrada'}</h1>
        <p className="font-body text-base text-muted-foreground leading-relaxed mb-6">{product
          ? 'No pudimos encontrar esta ficha. Puede que el enlace haya cambiado o que el producto ya no esté en el catálogo. Podés volver o buscar otro producto.'
          : 'No pudimos encontrar esta página. El enlace puede haber cambiado. Podés volver o buscar otro producto.'}</p>
        <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-4">
          <Button href={backHref}>Volver {backHref === '/' ? 'al inicio' : 'al catálogo'}</Button>
          <Button href="/search" variant="outline">Buscar productos</Button>
        </div>
      </div>
    </section>
  );
}
