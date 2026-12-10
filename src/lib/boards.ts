// Fondos del tablero: tonos lisos y neutros, para que lo importante sean las fichas y las
// imágenes. Para un mapa de verdad, el máster sube su propia imagen («custom»).
export interface Background {
  id: string
  name: string
  color: string
  /** Fondo claro: la cuadrícula va en oscuro. */
  light?: boolean
}

export const BACKGROUNDS: Background[] = [
  { id: 'neutro', name: 'Neutro', color: '#3a3835' },
  { id: 'pizarra', name: 'Pizarra', color: '#31363d' },
  { id: 'musgo', name: 'Musgo', color: '#343a32' },
  { id: 'arcilla', name: 'Arcilla', color: '#453b34' },
  { id: 'noche', name: 'Noche', color: '#1d1e22' },
  { id: 'pergamino', name: 'Pergamino', color: '#c9bc9f', light: true },
  { id: 'piedra', name: 'Piedra', color: '#8a8781', light: true },
  { id: 'nieve', name: 'Nieve', color: '#dfe2e4', light: true },
]

/** El fondo elegido; si es uno antiguo que ya no existe, el neutro. */
export const backgroundById = (id: string): Background => BACKGROUNDS.find((b) => b.id === id) ?? BACKGROUNDS[0]

export const TOKEN_COLORS = ['#c8553d', '#d4a24c', '#7fa66a', '#6b93b8', '#a46fc0', '#4fb0a5', '#8a8a8a', '#3b3b3b']
