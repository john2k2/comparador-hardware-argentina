import { SITE_NAME } from '@/lib/site-config';
import type { EditorialMethodology as Methodology } from '@/lib/seo/editorial-methodology';

/**
 * collapsible: cada sección es un desplegable con su título (comparativas, 03/12/2026). El texto
 * sigue en el HTML; las fuentes y la nota de redacción quedan a la vista. Las guías no lo usan.
 */
export function EditorialMethodology({ content, collapsible = false }: { content: Methodology; collapsible?: boolean }) {
  return (
    <section aria-labelledby="editorial-methodology" className={collapsible
      ? 'bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6'
      : 'bg-card border-4 border-border p-5 md:p-6 pixel-shadow mb-8'}>
      <h2 id="editorial-methodology" className={collapsible ? 'text-sm font-bold text-primary mb-4' : 'text-sm font-bold text-primary mb-6'}>Cómo decidir y qué comprobar</h2>
      <div className="max-w-3xl space-y-6 font-body text-sm leading-relaxed normal-case tracking-normal">
        {collapsible
          ? <div className="divide-y-2 divide-border border-y-2 border-border">
            {content.sections.map((section) => <details key={section.title}>
              <summary className="min-h-11 cursor-pointer py-3 marker:text-secondary">
                <h3 className="inline font-bold normal-case tracking-normal text-foreground">{section.title}</h3>
              </summary>
              <p className="pb-4">{section.text}</p>
            </details>)}
          </div>
          : content.sections.map((section) => <div key={section.title}>
            <h3 className="font-bold mb-2">{section.title}</h3>
            <p>{section.text}</p>
          </div>)}
        <div>
          <h3 className="font-bold mb-2">Fuentes técnicas</h3>
          {/* Cada fuente es el único contenido de su ítem: 44 px de alto (WCAG 2.5.8 no la exceptúa como enlace en línea). */}
          <ul>
            {content.sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">{source.name}</a></li>)}
          </ul>
        </div>
        <p className="text-muted-foreground">Equipo {SITE_NAME}. Redacción asistida y análisis del catálogo, sin ensayos propios de hardware. Fuentes técnicas consultadas el {content.updatedAt}; esta fecha no es la fecha de cada oferta. Informanos errores desde Contacto.</p>
      </div>
    </section>
  );
}
