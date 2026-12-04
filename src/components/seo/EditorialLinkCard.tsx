import Link from 'next/link';
import { cn } from '@/lib/utils';

type EditorialLinkCardProps = {
  href: string;
  title: string;
  description: string;
  actionLabel: string;
  headingLevel?: 2 | 3;
  /**
   * row: en celular (< 640 px) es una fila de una lista (la lista pone los bordes) con una flecha
   * en lugar del texto de acción. Desde 640 px es la tarjeta de siempre.
   */
  layout?: 'card' | 'row';
};

/** Una misma estructura para los accesos a guías y comparativas. */
export function EditorialLinkCard({
  href,
  title,
  description,
  actionLabel,
  headingLevel = 3,
  layout = 'card',
}: EditorialLinkCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const row = layout === 'row';

  return (
    <Link
      href={href}
      prefetch={false}
      className={cn('group block h-full min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondary',
        row && 'max-sm:focus-visible:outline-offset-[-4px]')}
    >
      {/* En la fila, la pixel-shadow (8 px desde 640 px) va como sombra arbitraria sólo desde 640 px. */}
      <article className={cn('flex h-full min-w-0 flex-col gap-2 bg-card p-4 transition-transform group-hover:border-primary',
        row
          // En la fila el desplazamiento al pasar el mouse rige desde 640 px: en la lista lo sacaba 4 px.
          ? 'sm:group-hover:-translate-y-1 sm:group-hover:translate-x-1 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_20px] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:p-3 sm:border-4 sm:border-border sm:shadow-[8px_8px_0px_0px_rgba(0,0,0,0.8)]'
          : 'border-4 border-border pixel-shadow group-hover:-translate-y-1 group-hover:translate-x-1')}>
        <Heading title={title} className={cn('line-clamp-2 min-h-10 text-[12px] font-bold uppercase leading-5 text-primary', row && 'max-sm:min-h-0')}>
          {title}
        </Heading>
        <p className={cn('line-clamp-2 min-h-10 font-mono! text-xs leading-5 text-muted-foreground', row && 'max-sm:min-h-0')}>
          {description}
        </p>
        <span className={cn('mt-auto font-mono! text-xs font-bold uppercase leading-5 text-secondary', row && 'max-sm:hidden')}>
          {actionLabel} →
        </span>
        {row && <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}
          className="size-5 text-foreground sm:hidden max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1"><path d="m9 6 6 6-6 6" /></svg>}
      </article>
    </Link>
  );
}
