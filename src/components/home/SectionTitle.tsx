export function SectionTitle({
  title,
  subtitle,
  actionHref,
  actionLabel,
}: {
  title: string;
  subtitle: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  // En celular (< 640 px) el enlace va a la derecha del título y el subtítulo debajo, a todo el
  // ancho: antes el enlace sumaba una fila de 44 px debajo del subtítulo (03/12/2026). El div
  // pasa a `contents` para que título y subtítulo se ubiquen en la grilla. Desde 640 px no cambia.
  return (
    <header className="mt-10 mb-4 border-b-2 border-border pb-3 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 sm:flex sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="min-w-0 max-sm:contents">
        <h2 className="text-[12px] md:text-[14px] font-bold uppercase text-primary tracking-wide break-words max-sm:col-start-1 max-sm:row-start-1">
          {`[ ${title} ]`}
        </h2>
        <p className="font-mono text-sm text-foreground/80 mt-2 break-words max-sm:col-span-2 max-sm:row-start-2">{subtitle}</p>
      </div>

      {actionHref && actionLabel && (
        <a
          href={actionHref}
          className="inline-flex min-h-11 items-center justify-center text-secondary text-[12px] font-bold uppercase px-3 py-2 hover:text-primary underline underline-offset-4 transition-colors min-w-[110px] max-sm:col-start-2 max-sm:row-start-1 max-sm:min-w-0 max-sm:px-0"
        >
          {actionLabel}
        </a>
      )}
    </header>
  );
}
