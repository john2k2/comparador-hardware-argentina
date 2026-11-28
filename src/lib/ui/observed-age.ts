/** "hace 25 min" para una observación; null si la fecha no sirve o está en el futuro. */
export function observedAgeLabel(timestamp: number, nowMs = Date.now()): string | null {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  const minutes = Math.floor((nowMs - timestamp) / 60_000);
  // Un reloj algo adelantado en la tienda o en el servidor no se muestra como "hace -2 min".
  if (minutes < -5) return null;
  if (minutes < 1) return 'hace menos de 1 min';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}
