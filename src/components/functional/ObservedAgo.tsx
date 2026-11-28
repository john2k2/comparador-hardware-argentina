'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { observedAgeLabel } from '@/lib/ui/observed-age';

const subscribeNever = () => () => {};

/**
 * " · hace X" junto a una fecha de observación. Se calcula en el navegador (después de hidratar)
 * porque la página puede venir de la caché: el servidor no sabe cuándo la mira cada persona.
 */
export function ObservedAgo({ observedAt }: { observedAt: string | number | Date }) {
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const label = hydrated ? observedAgeLabel(new Date(observedAt).getTime(), now) : null;
  return label ? <span className="whitespace-nowrap"> · {label}</span> : null;
}
