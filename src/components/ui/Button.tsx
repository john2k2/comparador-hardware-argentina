// ============================================
// Button: botones y enlaces con forma de botón (auditoría visual del 04/12/2026, paso 5)
// ============================================
//
// Reemplaza las ~30 combinaciones de clases que había (pixel-button con letra de 10 a 16 px, con y
// sin min-h-11, bordes de 2 o 4 px). Una sola jerarquía:
// - primary: la acción principal de un bloque (fondo rojo y sombra pixel). Una por bloque.
// - secondary: una segunda acción importante (borde rojo, se rellena al pasar el mouse).
// - outline: acciones de navegación o alternativas (borde neutro).
// - link: acción de texto subrayada que igual mide 44 px de alto.
// Tamaños: md (44 px, el mínimo táctil del sitio) y lg (48 px, para CTA destacados).
// Con `href` se dibuja un enlace (Link de Next para rutas internas, <a> para externas); sin `href`,
// un <button type="button">. Nunca anidar uno dentro de otro.

import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'link';
export type ButtonSize = 'md' | 'lg';

const base = 'inline-flex items-center justify-center gap-2 text-center font-mono font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondary disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

// pixel-button ya trae fondo, sombra, min-h-11, px-4 y el desplazamiento al presionar (sin
// movimiento con prefers-reduced-motion, en globals.css).
const variants: Record<ButtonVariant, string> = {
  primary: 'pixel-button',
  secondary: 'border-2 border-primary bg-card px-4 text-primary hover:bg-primary hover:text-primary-foreground',
  outline: 'border-2 border-border bg-card px-4 text-foreground hover:border-primary hover:text-primary',
  link: 'px-1 text-secondary underline underline-offset-4 hover:text-primary',
};

const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 text-sm',
  lg: 'min-h-12 py-3 text-base',
};

export function buttonClassName({ variant = 'primary', size = 'md', fullWidth = false, className }: {
  variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string;
} = {}) {
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
  children: ReactNode;
}

type ButtonAsLink = CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'> & {
  href: string;
  /** Sólo para rutas internas: igual que en Link de Next (el sitio usa prefetch={false} casi siempre). */
  prefetch?: boolean;
};
type ButtonAsButton = CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { href?: undefined };

export type ButtonProps = ButtonAsLink | ButtonAsButton;

export function Button(props: ButtonProps) {
  const { variant, size, fullWidth, className, children, ...rest } = props;
  const classes = buttonClassName({ variant, size, fullWidth, className });
  if (rest.href !== undefined) {
    const { href, prefetch = false, ...anchor } = rest as Omit<ButtonAsLink, keyof CommonProps>;
    if (href.startsWith('/') && !href.startsWith('//')) {
      return <Link href={href} prefetch={prefetch} className={classes} {...anchor}>{children}</Link>;
    }
    return <a href={href} className={classes} {...anchor}>{children}</a>;
  }
  const { type = 'button', ...button } = rest as Omit<ButtonAsButton, keyof CommonProps>;
  return <button type={type} className={classes} {...button}>{children}</button>;
}
