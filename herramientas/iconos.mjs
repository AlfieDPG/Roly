// Genera src/lib/itemIcons.ts con los iconos de objetos que se pueden poner en el inventario.
// Vienen de game-icons.net (CC BY 3.0, hay que citarlo: ver créditos en la web y en LEEME.md).
// Para añadir más: busca el nombre en https://game-icons.net, añádelo a LISTA y ejecuta
//   node herramientas/iconos.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const set = JSON.parse(readFileSync(require.resolve('@iconify-json/game-icons/icons.json'), 'utf8'))

// categoría: [nombre en game-icons, «nombre en español|otras palabras para buscarlo»]
const LISTA = {
  Armas: [
    ['broadsword', 'Espada'], ['two-handed-sword', 'Mandoble'], ['katana', 'Katana'], ['plain-dagger', 'Daga'],
    ['broad-dagger', 'Puñal'], ['thrown-daggers', 'Cuchillos arrojadizos'], ['battle-axe', 'Hacha de batalla'],
    ['wood-axe', 'Hacha'], ['warhammer', 'Martillo de guerra'], ['flanged-mace', 'Maza'], ['spiked-mace', 'Lucero del alba'],
    ['spears', 'Lanza'], ['trident', 'Tridente'], ['scythe', 'Guadaña'], ['whip', 'Látigo'], ['high-shot', 'Arco'],
    ['crossbow', 'Ballesta'], ['arrow-cluster', 'Flechas'], ['quiver', 'Carcaj'], ['sling', 'Honda'],
    ['shuriken', 'Shuriken'], ['musket', 'Mosquete'], ['pistol-gun', 'Pistola'], ['fire-bomb', 'Bomba'],
    ['dynamite', 'Dinamita'], ['powder-bag', 'Bolsa de pólvora'],
  ],
  Armadura: [
    ['round-shield', 'Escudo redondo'], ['shield', 'Escudo'], ['checked-shield', 'Escudo blasonado'],
    ['visored-helm', 'Yelmo'], ['crested-helmet', 'Casco'], ['horned-helm', 'Casco con cuernos'], ['breastplate', 'Coraza'],
    ['leather-armor', 'Armadura de cuero'], ['chain-mail', 'Cota de malla'], ['gauntlet', 'Guantelete'],
    ['leather-boot', 'Botas'], ['cape', 'Capa'], ['robe', 'Túnica'], ['pointy-hat', 'Sombrero de mago'], ['hood', 'Capucha'],
  ],
  Pociones: [
    ['health-potion', 'Poción de vida|curación'], ['potion-ball', 'Poción'], ['round-bottom-flask', 'Matraz'],
    ['standing-potion', 'Frasco'], ['drink-me', 'Brebaje'], ['bubbling-flask', 'Elixir burbujeante'],
    ['poison-bottle', 'Veneno'], ['square-bottle', 'Botella'], ['heart-bottle', 'Poción de amor'],
    ['perfume-bottle', 'Perfume'], ['bandage-roll', 'Vendas'], ['herbs-bundle', 'Hierbas'], ['mushroom', 'Seta'],
  ],
  Comida: [
    ['meat', 'Carne'], ['bread', 'Pan'], ['shiny-apple', 'Manzana|fruta'], ['cheese-wedge', 'Queso'], ['carrot', 'Zanahoria'],
    ['fish-cooked', 'Pescado'], ['beer-stein', 'Jarra de cerveza'], ['wine-bottle', 'Vino'], ['wine-glass', 'Copa'],
    ['beer-horn', 'Cuerno para beber'], ['wheat', 'Trigo'],
  ],
  Tesoro: [
    ['two-coins', 'Monedas'], ['coins', 'Montón de monedas'], ['gold-bar', 'Lingote de oro'], ['ring', 'Anillo'],
    ['diamond-ring', 'Anillo con gema'], ['gem-pendant', 'Colgante'], ['necklace', 'Collar'], ['pearl-necklace', 'Collar de perlas'],
    ['crown', 'Corona'], ['emerald', 'Esmeralda|gema'], ['cut-diamond', 'Diamante'], ['crystal-growth', 'Cristales'],
    ['open-chest', 'Cofre abierto'], ['locked-chest', 'Cofre cerrado'], ['swap-bag', 'Bolsa|saco'],
  ],
  Magia: [
    ['wizard-staff', 'Bastón de mago'], ['crescent-staff', 'Bastón'], ['skull-staff', 'Bastón de calavera'],
    ['crystal-wand', 'Varita'], ['fairy-wand', 'Varita de hada'], ['spell-book', 'Libro de hechizos|grimorio'],
    ['scroll-unfurled', 'Pergamino'], ['tied-scroll', 'Pergamino atado'], ['crystal-ball', 'Bola de cristal'],
    ['magic-swirl', 'Magia'], ['rune-stone', 'Runa'], ['totem', 'Tótem'], ['holy-symbol', 'Símbolo sagrado'],
    ['ankh', 'Ankh|amuleto'], ['pentacle', 'Pentáculo'], ['frozen-orb', 'Orbe helado'], ['fire-bowl', 'Brasero|fuego'],
    ['feather', 'Pluma'], ['skull-crossed-bones', 'Calavera'], ['swirled-shell', 'Caracola'],
  ],
  Herramientas: [
    ['key', 'Llave'], ['lockpicks', 'Ganzúas'], ['padlock', 'Candado'], ['knapsack', 'Mochila'], ['rope-coil', 'Cuerda'],
    ['torch', 'Antorcha'], ['lantern-flame', 'Farol|linterna'], ['candle-light', 'Vela'], ['campfire', 'Hoguera'],
    ['camping-tent', 'Tienda de campaña'], ['treasure-map', 'Mapa'], ['compass', 'Brújula'], ['spyglass', 'Catalejo'],
    ['magnifying-glass', 'Lupa'], ['hourglass', 'Reloj de arena'], ['quill-ink', 'Pluma y tinta'], ['book-cover', 'Libro'],
    ['envelope', 'Carta|sobre'], ['hand-saw', 'Sierra'], ['anvil', 'Yunque'], ['hammer-nails', 'Martillo y clavos'],
    ['fishing-pole', 'Caña de pescar'], ['sewing-needle', 'Aguja'], ['scissors', 'Tijeras'], ['flute', 'Flauta'],
    ['ringing-bell', 'Campana'], ['mirror-mirror', 'Espejo'], ['dice-six-faces-five', 'Dados'], ['card-random', 'Baraja|cartas'],
    ['ore', 'Mineral'], ['wood-pile', 'Leña|madera'], ['saddle', 'Silla de montar'], ['horse-head', 'Caballo'], ['sailboat', 'Barco'],
  ],
}

const out = []
for (const [cat, items] of Object.entries(LISTA)) {
  for (const [id, label] of items) {
    const icon = set.icons[id]
    if (!icon) throw new Error(`No existe el icono «${id}» en game-icons`)
    // Se quita el fondo negro cuadrado que traen todos para poder colorearlos.
    const body = icon.body.replace(/<path d="M0 0h512v512H0z"\/>/, '')
    const [name, ...extra] = label.split('|')
    out.push({ id, label: name, search: [name, ...extra].join(' '), cat, body })
  }
}

writeFileSync(
  new URL('../src/lib/itemIcons.ts', import.meta.url),
  `// Generado por herramientas/iconos.mjs. No lo edites a mano.
// Iconos de https://game-icons.net (Lorc, Delapouite y otros), licencia CC BY 3.0.
export interface ItemIcon { id: string; label: string; search: string; cat: string; body: string }
export const ITEM_ICONS: ItemIcon[] = ${JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{')}
export const ICON_BY_ID: Record<string, ItemIcon> = Object.fromEntries(ITEM_ICONS.map((i) => [i.id, i]))
export const ICON_CATEGORIES = [...new Set(ITEM_ICONS.map((i) => i.cat))]
`,
)
console.log(`${out.length} iconos`)

// Iconos de la interfaz (menú, botones...). Mismo origen y licencia.
const INTERFAZ = [
  'cowled', 'two-shadows', 'treasure-map', 'cog', 'rolling-dices', 'crossed-swords', 'castle', 'compass', 'quill-ink',
  'trash-can', 'eyeball', 'padlock', 'padlock-open', 'sound-on', 'sound-off', 'knapsack', 'health-normal', 'two-coins',
  'scroll-unfurled', 'exit-door', 'pin', 'forest-camp', 'wooden-sign', 'meeple', 'magnifying-glass', 'open-book',
  'checkbox-tree', 'return-arrow', 'cancel', 'quill', 'orc-head', 'book-pile', 'sight-disabled', 'hourglass', 'paint-brush', 'talk', 'gift-of-knowledge', 'skull-crossed-bones', 'heart-beats', 'sword-brandish', 'chest-armor', 'swap-bag', 'brick-wall', 'pine-tree', 'mona-lisa', 'checked-shield', 'photo-camera',
]
const ui = {}
for (const id of INTERFAZ) {
  const icon = set.icons[id]
  if (!icon) throw new Error(`No existe el icono «${id}» en game-icons`)
  ui[id] = icon.body.replace(/<path d="M0 0h512v512H0z"\/>/, '')
}
writeFileSync(
  new URL('../src/lib/uiIcons.ts', import.meta.url),
  `// Generado por herramientas/iconos.mjs. No lo edites a mano.
// Iconos de https://game-icons.net (Lorc, Delapouite y otros), licencia CC BY 3.0.
export const UI_ICONS = ${JSON.stringify(ui, null, 0).replace(/","/g, '",\n"')} as const
export type UiIconName = keyof typeof UI_ICONS
`,
)
console.log(`${INTERFAZ.length} iconos de interfaz`)
