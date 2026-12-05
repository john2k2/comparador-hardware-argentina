// ============================================
// Panel: cajas y bloques (auditoría visual del 04/12/2026, paso 5)
// ============================================
//
// Había 36 combinaciones de borde, fondo, relleno y sombra. Quedan dos familias:
// - section: bloque de página. Fondo de tarjeta, borde de 4 px y sombra pixel. Relleno de 20 px
//   (24 px desde 768 px, 16 px en celular).
// - inset: caja dentro de un bloque. Borde de 2 px, sin sombra, relleno de 16 px.
// tone colorea el borde: neutral (por defecto), primary (destacado, con sombra roja en section) o
// secondary (aviso o información). density="compact" achica el relleno.

import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PanelVariant = 'section' | 'inset';
export type PanelTone = 'neutral' | 'primary' | 'secondary';
export type PanelDensity = 'normal' | 'compact';

const variants: Record<PanelVariant, Record<PanelDensity, string>> = {
  section: {
    normal: 'bg-card border-4 p-5 md:p-6 max-sm:p-4',
    compact: 'bg-card border-4 p-4',
  },
  inset: {
    normal: 'border-2 p-4',
    compact: 'border-2 p-3',
  },
};

const tones: Record<PanelVariant, Record<PanelTone, string>> = {
  section: {
    neutral: 'border-border pixel-shadow',
    primary: 'border-primary pixel-shadow-primary',
    secondary: 'border-secondary pixel-shadow',
  },
  inset: {
    neutral: 'border-border',
    primary: 'border-primary',
    secondary: 'border-secondary',
  },
};

export function panelClassName({ variant = 'section', tone = 'neutral', density = 'normal', className }: {
  variant?: PanelVariant; tone?: PanelTone; density?: PanelDensity; className?: string;
} = {}) {
  return cn(variants[variant][density], tones[variant][tone], className);
}

export interface PanelProps extends HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'aside' | 'article' | 'li';
  variant?: PanelVariant;
  tone?: PanelTone;
  density?: PanelDensity;
  children: ReactNode;
}

export function Panel({ as: Tag = 'section', variant, tone, density, className, children, ...rest }: PanelProps) {
  return <Tag className={panelClassName({ variant, tone, density, className })} {...rest}>{children}</Tag>;
}
