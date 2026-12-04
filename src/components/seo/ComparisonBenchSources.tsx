import type { ComparisonSource } from '@/lib/seo/comparisons-data';

export function ComparisonBenchSources({ sources }: { sources: ComparisonSource[] }) {
  return (
    // En celular (< 640 px): menos relleno y el párrafo en letra de lectura, como el resto de la comparativa.
    <section className="bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6">
      <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
        [ FUENTES DE RENDIMIENTO ]
      </h2>
      <p className="text-[12px] md:text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans mb-4">
        Las cifras de FPS y deltas salen de reviews de TechPowerUp. No copiamos tablas ni texto: resumimos
        la conclusión y linkeamos la fuente. El dato propio es precio y stock en Argentina.
      </p>
      {/* Cada fuente es el único contenido de su ítem: 44 px de alto, sin espacio extra entre ellas. */}
      <ul className="text-[12px] font-mono">
        {sources.map((source) => (
          <li key={source.url}>
            <a
              href={source.url}
              rel="noopener noreferrer"
              target="_blank"
              className="inline-flex min-h-11 items-center text-primary hover:underline break-words"
            >
              {source.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
