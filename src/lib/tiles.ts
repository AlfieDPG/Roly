import type { TileMap } from './types'

/**
 * Banco de casillas para el creador de mapas. Se dibujan con código, píxel a píxel (16×16),
 * y se amplían sin suavizar para que tengan aspecto de videojuego clásico. No hace falta
 * descargar imágenes y cada casilla sale un poco distinta para que no se note la repetición.
 */

/** Píxeles de cada casilla en el dibujo (luego se estira al tamaño de la cuadrícula). */
export const TILE_PX = 16
export const EMPTY = '.'

type Ctx = CanvasRenderingContext2D
type Px = (x: number, y: number, w: number, h: number, c: string) => void
/** Mira la casilla vecina (dx, dy) de la capa de suelo. */
type Near = (dx: number, dy: number) => string

export interface TileDef {
  ch: string
  name: string
  layer: 'ground' | 'deco'
  group: 'Suelos' | 'Muros' | 'Naturaleza' | 'Objetos'
  /** Sin el contorno oscuro que llevan los objetos (para cosas pequeñitas como las flores). */
  noOutline?: boolean
  /** «outline» es la pasada que solo dibuja la silueta oscura; lo que no sea forma (brillos) se salta ahí. */
  draw(p: Px, r: () => number, near: Near, ctx: Ctx, ox: number, oy: number, pass: 'outline' | 'fill'): void
}

/** Ruido repetible: la misma casilla siempre se dibuja igual. */
function seeded(x: number, y: number, salt: number) {
  let s = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0
  return () => {
    s = (s ^ (s >>> 13)) * 1274126177
    s = s ^ (s >>> 16)
    return ((s >>> 0) % 10000) / 10000
  }
}
const pick = <T,>(r: () => number, list: T[]) => list[Math.floor(r() * list.length)]

/** Puntitos sueltos de varios colores sobre un fondo, para dar textura. */
function specks(p: Px, r: () => number, colors: string[], n: number) {
  for (let i = 0; i < n; i++) p(Math.floor(r() * 16), Math.floor(r() * 16), 1, 1, pick(r, colors))
}

export const TILES: TileDef[] = [
  // ---------- Suelos ----------
  {
    ch: 'p', name: 'Losas', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#6b6f78')
      p(0, 7, 16, 1, '#555960')
      p(0, 15, 16, 1, '#555960')
      p(r() < 0.5 ? 5 : 10, 0, 1, 7, '#555960')
      p(r() < 0.5 ? 3 : 12, 8, 1, 7, '#555960')
      p(1, 0, 4, 1, '#7a7f89')
      specks(p, r, ['#7c818b', '#60646c'], 6)
    },
  },
  {
    ch: 'c', name: 'Adoquines', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#6e6a5f')
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) {
          const sx = x * 4 + (y % 2 ? 2 : 0)
          const c = pick(r, ['#8f8a7c', '#9a9586', '#858072'])
          p(sx % 16, y * 4, 3, 3, c)
          if (sx + 3 > 16) p(0, y * 4, (sx + 3) % 16, 3, c)
          p(sx % 16, y * 4, 2, 1, '#a8a394')
        }
    },
  },
  {
    ch: 'm', name: 'Madera', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#9a6a3c')
      for (let y = 0; y < 4; y++) {
        p(0, y * 4, 16, 1, '#ab7a48')
        p(0, y * 4 + 3, 16, 1, '#74502d')
        p(Math.floor(r() * 14) + 1, y * 4, 1, 3, '#74502d')
      }
      specks(p, r, ['#8a5d33'], 4)
    },
  },
  {
    ch: 'h', name: 'Hierba', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#5d9b45')
      for (let i = 0; i < 5; i++) {
        const x = Math.floor(r() * 15)
        const y = Math.floor(r() * 14) + 1
        p(x, y, 1, 2, '#4a8536')
        p(x + 1, y - 1, 1, 2, '#4a8536')
      }
      specks(p, r, ['#74b257', '#69a84f'], 5)
    },
  },
  {
    ch: 't', name: 'Sendero', layer: 'ground', group: 'Suelos',
    draw(p, r, near) {
      p(0, 0, 16, 16, '#a5814f')
      specks(p, r, ['#8f6e41', '#b8955f', '#9a774a'], 14)
      // Borde de hierba donde el camino toca la hierba, para que no quede tan cuadrado.
      if (near(0, -1) === 'h') p(0, 0, 16, 2, '#6a9a44')
      if (near(0, 1) === 'h') p(0, 14, 16, 2, '#6a9a44')
      if (near(-1, 0) === 'h') p(0, 0, 2, 16, '#6a9a44')
      if (near(1, 0) === 'h') p(14, 0, 2, 16, '#6a9a44')
    },
  },
  {
    ch: 'e', name: 'Arena', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#dcc78b')
      specks(p, r, ['#c9b277', '#ecd9a0'], 12)
    },
  },
  {
    ch: 'n', name: 'Nieve', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#e8eef4')
      specks(p, r, ['#d2dce6', '#ffffff'], 10)
    },
  },
  {
    ch: 'a', name: 'Agua', layer: 'ground', group: 'Suelos',
    draw(p, r, near) {
      p(0, 0, 16, 16, '#3f7fbf')
      for (let i = 0; i < 3; i++) p(Math.floor(r() * 12), Math.floor(r() * 15), 4, 1, '#5a98d4')
      const foam = '#a9d3f2'
      if (near(0, -1) !== 'a') p(0, 0, 16, 1, foam)
      if (near(0, 1) !== 'a') p(0, 15, 16, 1, foam)
      if (near(-1, 0) !== 'a') p(0, 0, 1, 16, foam)
      if (near(1, 0) !== 'a') p(15, 0, 1, 16, foam)
    },
  },
  {
    ch: 'l', name: 'Lava', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#c8401f')
      for (let i = 0; i < 4; i++) {
        const x = Math.floor(r() * 13)
        const y = Math.floor(r() * 13)
        p(x, y, 3, 2, '#f08a24')
        p(x + 1, y, 1, 1, '#ffd35a')
      }
    },
  },
  {
    ch: 'x', name: 'Abismo', layer: 'ground', group: 'Suelos',
    draw(p, r) {
      p(0, 0, 16, 16, '#141218')
      specks(p, r, ['#1e1b24'], 5)
    },
  },

  // ---------- Muros ----------
  {
    ch: 'w', name: 'Muro de piedra', layer: 'ground', group: 'Muros',
    draw(p, r, near) {
      p(0, 0, 16, 16, '#3b3640')
      specks(p, r, ['#45404b', '#332f38'], 8)
      // Si debajo no hay muro se ve la cara de ladrillos, como en los juegos vistos desde arriba.
      if (near(0, 1) !== 'w') {
        p(0, 8, 16, 8, '#7a6f66')
        p(0, 11, 16, 1, '#5a514a')
        p(0, 15, 16, 1, '#4a423c')
        p(4, 8, 1, 3, '#5a514a')
        p(12, 8, 1, 3, '#5a514a')
        p(8, 12, 1, 3, '#5a514a')
        p(0, 8, 16, 1, '#8d8279')
      }
    },
  },
  {
    ch: 'k', name: 'Muro de madera', layer: 'ground', group: 'Muros',
    draw(p, r, near) {
      p(0, 0, 16, 16, '#4a3322')
      specks(p, r, ['#553b27'], 5)
      if (near(0, 1) !== 'k') {
        p(0, 8, 16, 8, '#8a5a30')
        for (let x = 0; x < 16; x += 4) p(x, 8, 1, 8, '#6a4424')
        p(0, 8, 16, 1, '#a06c3c')
      }
    },
  },
  {
    ch: 'v', name: 'Seto', layer: 'ground', group: 'Muros',
    draw(p, r, near) {
      p(0, 0, 16, 16, '#2f6b2c')
      specks(p, r, ['#3f8a39', '#265a24', '#4b9a44'], 22)
      if (near(0, 1) !== 'v') p(0, 13, 16, 3, '#214a1f')
    },
  },

  // ---------- Naturaleza ----------
  {
    ch: 'T', name: 'Árbol', layer: 'deco', group: 'Naturaleza',
    draw(p, r) {
      p(4, 14, 9, 2, 'rgba(0,0,0,.25)')
      p(7, 10, 3, 5, '#6b4426')
      const dark = '#2c5a23'
      const mid = pick(r, ['#3f7d32', '#448536', '#3a752e'])
      p(3, 1, 10, 10, dark)
      p(2, 3, 12, 6, dark)
      p(4, 2, 8, 8, mid)
      p(3, 4, 10, 4, mid)
      p(5, 3, 3, 2, '#5aa045')
      p(4, 5, 2, 1, '#5aa045')
    },
  },
  {
    ch: 'P', name: 'Pino', layer: 'deco', group: 'Naturaleza',
    draw(p) {
      p(4, 14, 9, 2, 'rgba(0,0,0,.25)')
      p(7, 12, 2, 3, '#5a3a20')
      const rows: [number, number][] = [[7, 2], [6, 4], [5, 6], [4, 8], [6, 4], [5, 6], [4, 8], [3, 10], [2, 12]]
      rows.forEach(([x, w], i) => p(x, i + 1 + (i > 3 ? 1 : 0), w, 1, i % 4 === 0 ? '#3d8a4a' : '#2f6b3a'))
      p(7, 1, 1, 3, '#4c9c59')
    },
  },
  {
    ch: 'B', name: 'Arbusto', layer: 'deco', group: 'Naturaleza',
    draw(p, r) {
      p(3, 13, 10, 2, 'rgba(0,0,0,.2)')
      p(3, 7, 10, 7, '#2f6b2c')
      p(2, 9, 12, 4, '#2f6b2c')
      p(4, 8, 8, 5, '#4a8d3c')
      p(5, 8, 3, 2, '#62a650')
      if (r() < 0.5) {
        p(6, 10, 1, 1, '#d8403a')
        p(10, 9, 1, 1, '#d8403a')
      }
    },
  },
  {
    ch: 'f', name: 'Flores', layer: 'deco', group: 'Naturaleza', noOutline: true,
    draw(p, r) {
      for (let i = 0; i < 6; i++) {
        const x = 1 + Math.floor(r() * 13)
        const y = 1 + Math.floor(r() * 13)
        p(x, y + 1, 1, 1, '#3f7d32')
        p(x, y, 1, 1, pick(r, ['#f2d14b', '#e8583f', '#ffffff', '#c06bd8']))
      }
    },
  },
  {
    ch: 'R', name: 'Roca', layer: 'deco', group: 'Naturaleza',
    draw(p) {
      p(3, 13, 11, 2, 'rgba(0,0,0,.25)')
      p(3, 6, 10, 8, '#66686d')
      p(2, 8, 12, 5, '#66686d')
      p(4, 6, 8, 6, '#8b8d92')
      p(3, 8, 9, 3, '#8b8d92')
      p(5, 7, 3, 2, '#a9abb0')
    },
  },
  {
    ch: 'L', name: 'Tronco', layer: 'deco', group: 'Naturaleza',
    draw(p) {
      p(2, 11, 13, 2, 'rgba(0,0,0,.25)')
      p(2, 7, 12, 5, '#6b4426')
      p(2, 8, 12, 1, '#80532f')
      p(12, 7, 3, 5, '#c8a06a')
      p(13, 9, 1, 1, '#9a7448')
    },
  },

  // ---------- Objetos ----------
  {
    ch: 'D', name: 'Puerta', layer: 'deco', group: 'Objetos',
    draw(p, _r, near) {
      // Se pone sola de lado si los muros están arriba y abajo.
      const wall = (c: string) => WALLS.has(c)
      if ((wall(near(0, -1)) || wall(near(0, 1))) && !wall(near(-1, 0)) && !wall(near(1, 0))) {
        p(0, 1, 16, 14, '#3a2a1c')
        p(0, 3, 16, 10, '#8a5a30')
        p(0, 6, 16, 1, '#6a4424')
        p(0, 9, 16, 1, '#6a4424')
        p(5, 3, 1, 10, '#5a3a20')
        p(11, 3, 1, 10, '#5a3a20')
        p(7, 11, 2, 1, '#e0c060')
        return
      }
      p(1, 0, 14, 16, '#3a2a1c')
      p(3, 2, 10, 14, '#8a5a30')
      p(6, 2, 1, 14, '#6a4424')
      p(9, 2, 1, 14, '#6a4424')
      p(3, 5, 10, 1, '#5a3a20')
      p(3, 11, 10, 1, '#5a3a20')
      p(11, 8, 1, 2, '#e0c060')
    },
  },
  {
    ch: 'C', name: 'Cofre', layer: 'deco', group: 'Objetos',
    draw(p) {
      p(3, 13, 11, 2, 'rgba(0,0,0,.25)')
      p(3, 5, 10, 9, '#6e3f22')
      p(3, 5, 10, 3, '#9c5a2e')
      p(3, 8, 10, 1, '#2e1c12')
      p(3, 5, 10, 1, '#f2c94c')
      p(3, 13, 10, 1, '#f2c94c')
      p(4, 5, 1, 9, '#f2c94c')
      p(11, 5, 1, 9, '#f2c94c')
      p(7, 8, 2, 3, '#fff1a8')
    },
  },
  {
    ch: 'K', name: 'Barril', layer: 'deco', group: 'Objetos',
    draw(p) {
      p(4, 13, 9, 2, 'rgba(0,0,0,.25)')
      p(4, 3, 8, 11, '#8a5a30')
      p(3, 5, 10, 7, '#8a5a30')
      p(3, 5, 10, 1, '#55585e')
      p(3, 10, 10, 1, '#55585e')
      p(6, 3, 1, 11, '#a06c3c')
      p(5, 2, 6, 1, '#6a4424')
    },
  },
  {
    ch: 'M', name: 'Mesa', layer: 'deco', group: 'Objetos',
    draw(p) {
      p(2, 13, 13, 2, 'rgba(0,0,0,.25)')
      p(2, 5, 12, 7, '#9a6a3c')
      p(2, 5, 12, 1, '#b8834e')
      p(2, 11, 12, 1, '#6a4424')
      p(3, 12, 1, 2, '#5a3a20')
      p(12, 12, 1, 2, '#5a3a20')
    },
  },
  {
    ch: 's', name: 'Escaleras (de lado)', layer: 'deco', group: 'Objetos',
    draw(p) {
      for (let i = 0; i < 5; i++) {
        const c = 40 + i * 14
        p(1 + i * 3, 1, 3, 14, `rgb(${c + 40},${c + 40},${c + 46})`)
        p(3 + i * 3, 1, 1, 14, `rgb(${c},${c},${c + 6})`)
      }
    },
  },
  {
    ch: 'S', name: 'Escaleras', layer: 'deco', group: 'Objetos',
    draw(p) {
      for (let i = 0; i < 5; i++) {
        const c = 40 + i * 14
        p(1, 1 + i * 3, 14, 3, `rgb(${c + 40},${c + 40},${c + 46})`)
        p(1, 3 + i * 3, 14, 1, `rgb(${c},${c},${c + 6})`)
      }
    },
  },
  {
    ch: 'F', name: 'Antorcha', layer: 'deco', group: 'Objetos',
    draw(p, _r, _n, ctx, ox, oy, pass) {
      if (pass === 'fill') {
        const g = ctx.createRadialGradient(ox + 8, oy + 6, 1, ox + 8, oy + 6, 16)
        g.addColorStop(0, 'rgba(255,190,80,.45)')
        g.addColorStop(1, 'rgba(255,190,80,0)')
        ctx.fillStyle = g
        ctx.fillRect(ox - 8, oy - 10, 32, 32)
      }
      p(7, 7, 2, 7, '#6b4426')
      p(6, 3, 4, 4, '#f08a24')
      p(7, 2, 2, 3, '#ffd35a')
    },
  },
  {
    ch: 'X', name: 'Huesos', layer: 'deco', group: 'Objetos',
    draw(p) {
      p(5, 4, 6, 5, '#e8e2d0')
      p(6, 9, 4, 2, '#e8e2d0')
      p(6, 6, 1, 1, '#2a2622')
      p(9, 6, 1, 1, '#2a2622')
      p(2, 12, 12, 1, '#d8d0bb')
      p(3, 11, 1, 3, '#e8e2d0')
      p(12, 11, 1, 3, '#e8e2d0')
    },
  },
]

const BY_CH = new Map(TILES.map((t) => [t.ch, t]))
export const tileByCh = (ch: string) => BY_CH.get(ch)
export const TILE_GROUPS = ['Suelos', 'Muros', 'Naturaleza', 'Objetos'] as const
const WALLS = new Set(['w', 'k', 'v'])

export const MAP_SIZES: { w: number; h: number; name: string }[] = [
  { w: 24, h: 16, name: 'Pequeño (24×16)' },
  { w: 40, h: 28, name: 'Mediano (40×28)' },
  { w: 64, h: 44, name: 'Grande (64×44)' },
]

export function blankMap(w = 40, h = 28): TileMap {
  return { w, h, ground: EMPTY.repeat(w * h), deco: EMPTY.repeat(w * h) }
}

/** Cambia el tamaño conservando lo pintado (desde la esquina de arriba a la izquierda). */
export function resizeMap(m: TileMap, w: number, h: number): TileMap {
  const out = blankMap(w, h)
  const g = out.ground.split('')
  const d = out.deco.split('')
  for (let y = 0; y < Math.min(h, m.h); y++)
    for (let x = 0; x < Math.min(w, m.w); x++) {
      g[y * w + x] = m.ground[y * m.w + x]
      d[y * w + x] = m.deco[y * m.w + x]
    }
  return { w, h, ground: g.join(''), deco: d.join('') }
}

/** Dibuja el mapa entero en un lienzo de (w·16)×(h·16) píxeles. */
export function drawMap(ctx: Ctx, m: TileMap) {
  ctx.clearRect(0, 0, m.w * TILE_PX, m.h * TILE_PX)
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? EMPTY : m.ground[y * m.w + x])
  // Primero los suelos, luego las sombras de los muros y por último los objetos (pueden asomar hacia arriba).
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const t = BY_CH.get(at(x, y))
      if (t) drawTile(ctx, t, x, y, (dx, dy) => at(x + dx, y + dy))
    }
  ctx.fillStyle = 'rgba(0,0,0,.28)'
  for (let y = 1; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const here = at(x, y)
      if (here !== EMPTY && !WALLS.has(here) && WALLS.has(at(x, y - 1))) ctx.fillRect(x * TILE_PX, y * TILE_PX, TILE_PX, 3)
    }
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const t = BY_CH.get(m.deco[y * m.w + x])
      if (t) drawTile(ctx, t, x, y, (dx, dy) => at(x + dx, y + dy))
    }
}

const OUTLINE = '#1a1410'

function drawTile(ctx: Ctx, t: TileDef, x: number, y: number, near: Near) {
  const ox = x * TILE_PX
  const oy = y * TILE_PX
  const seed = t.ch.charCodeAt(0)
  // Los objetos llevan un contorno oscuro de un píxel para que destaquen sobre cualquier suelo.
  if (t.layer === 'deco' && !t.noOutline) {
    ctx.fillStyle = OUTLINE
    const o: Px = (px, py, w, h, c) => {
      if (c.startsWith('rgba')) return
      ctx.fillRect(ox + px - 1, oy + py, w + 2, h)
      ctx.fillRect(ox + px, oy + py - 1, w, h + 2)
    }
    t.draw(o, seeded(x, y, seed), near, ctx, ox, oy, 'outline')
  }
  const p: Px = (px, py, w, h, c) => {
    ctx.fillStyle = c
    ctx.fillRect(ox + px, oy + py, w, h)
  }
  t.draw(p, seeded(x, y, seed), near, ctx, ox, oy, 'fill')
}

const previews = new Map<string, string>()
/** Miniatura de una casilla para la paleta (los objetos, sobre un suelo que les pegue). */
export function tilePreview(ch: string): string {
  const hit = previews.get(ch)
  if (hit) return hit
  const t = BY_CH.get(ch)
  if (!t) return ''
  const c = document.createElement('canvas')
  c.width = c.height = TILE_PX
  const ctx = c.getContext('2d')!
  const under = t.layer === 'deco' ? BY_CH.get(t.group === 'Naturaleza' ? 'h' : 'p') : undefined
  // En la miniatura, los muros enseñan su cara de ladrillos.
  const near: Near = (_dx, dy) => (dy === 1 ? EMPTY : t.ch)
  if (under) drawTile(ctx, under, 0, 0, () => under.ch)
  drawTile(ctx, t, 0, 0, near)
  const url = c.toDataURL()
  previews.set(ch, url)
  return url
}

/** Rellena la zona del mismo suelo que toca (x, y), como el bote de pintura. */
export function floodGround(m: TileMap, x: number, y: number, ch: string): TileMap {
  const from = m.ground[y * m.w + x]
  if (from === ch) return m
  const g = m.ground.split('')
  const stack = [[x, y]]
  while (stack.length) {
    const [cx, cy] = stack.pop()!
    if (cx < 0 || cy < 0 || cx >= m.w || cy >= m.h) continue
    const i = cy * m.w + cx
    if (g[i] !== from) continue
    g[i] = ch
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1])
  }
  return { ...m, ground: g.join('') }
}

/** Pone una casilla (o la borra con «.»). Devuelve el mismo mapa si no cambia nada. */
export function setCell(m: TileMap, x: number, y: number, layer: 'ground' | 'deco', ch: string): TileMap {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return m
  const i = y * m.w + x
  const s = m[layer]
  if (s[i] === ch) return m
  return { ...m, [layer]: s.slice(0, i) + ch + s.slice(i + 1) }
}

export const isEmptyMap = (m: TileMap) => !/[^.]/.test(m.ground) && !/[^.]/.test(m.deco)
