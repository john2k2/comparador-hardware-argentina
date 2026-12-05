// ============================================
// SectionTitle: el «[ TÍTULO ]» de cada bloque (auditoría visual del 04/12/2026, paso 5)
// ============================================
//
// Había títulos en rojo (text-primary) y en verde (text-secondary, 27 usos), de 9, 12 y 14 px y con
// uppercase a veces explícito. Queda uno solo, el de la portada: rojo, negrita, mayúsculas, 12 px
// en celular y 14 px desde 768 px, entre corchetes. Los corchetes son decorativos: el lector de
// pantalla lee sólo el título.
// El texto conviene escribirlo con mayúscula inicial («Preguntas frecuentes»): `uppercase` lo
// transforma. La portada sigue con su propio encabezado de sección (components/home/SectionTitle).

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const sectionTitleClassName = 'text-[12px] md:text-[14px] font-bold uppercase text-primary tracking-wide break-words';

export function SectionTitle({ as: Tag = 'h2', id, className, children }: {
  as?: 'h2' | 'h3';
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag id={id} className={cn(sectionTitleClassName, className)}>
      <span aria-hidden="true">[ </span>{children}<span aria-hidden="true"> ]</span>
    </Tag>
  );
}
