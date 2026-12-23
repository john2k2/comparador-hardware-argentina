import type { HardwareCategory } from '@/lib/types';

export const COMPARABLE_CATEGORIES: Array<{ id: HardwareCategory; label: string }> = [
  { id: 'procesadores', label: 'Procesadores' },
  { id: 'tarjetas-graficas', label: 'Placas de video' },
  { id: 'motherboards', label: 'Motherboards' },
  { id: 'memoria-ram', label: 'Memoria RAM' },
  { id: 'almacenamiento', label: 'Almacenamiento' },
  { id: 'fuentes-alimentacion', label: 'Fuentes' },
  { id: 'gabinetes', label: 'Gabinetes' },
  { id: 'refrigeracion', label: 'Refrigeración' },
  { id: 'computadoras', label: 'Computadoras armadas' },
  { id: 'perifericos', label: 'Periféricos' },
];
