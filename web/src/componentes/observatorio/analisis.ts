/**
 * Lo puro del LABORATORIO DE EVIDENCIA (2026-10-31, propuesta del laboratorio §D): estadística descriptiva sobre lo que ya
 * entrega datafw, sin interpretar. Histogramas (clases de Sturges), resúmenes (media, mediana, cuartiles, desviación,
 * coeficiente de variación), cajas con bigotes (1,5 × RIC), correlación de Pearson y su matriz, antes y después de una
 * marca en el tiempo (medias de los periodos a cada lado: la coincidencia temporal no demuestra causalidad), la tabla
 * dinámica (filas × columnas con una medida), las marcas de la dirección y la ficha reproducible de un análisis. Sin
 * dependencias; con pruebas en web/pruebas/analisis.test.ts.
 */
import { anioDe, periodoNum, type Punto } from './datos.ts'

// ── resúmenes ───────────────────────────────────────────────────────────────

export interface Resumen { n: number; media: number; mediana: number; desviacion: number; cv: number; min: number; max: number; q1: number; q3: number }

const ordenados = (xs: number[]) => xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)

/** El cuantil `p` (0 a 1) por interpolación lineal, sobre valores ya ordenados. */
export function cuantil(ord: number[], p: number): number {
  if (!ord.length) return NaN
  const pos = (ord.length - 1) * p
  const i = Math.floor(pos)
  const f = pos - i
  return i + 1 < ord.length ? ord[i] + f * (ord[i + 1] - ord[i]) : ord[i]
}

export function resumen(valores: number[]): Resumen | null {
  const ord = ordenados(valores)
  if (!ord.length) return null
  const n = ord.length
  const media = ord.reduce((a, b) => a + b, 0) / n
  const desviacion = n > 1 ? Math.sqrt(ord.reduce((a, b) => a + (b - media) ** 2, 0) / (n - 1)) : 0
  return { n, media, mediana: cuantil(ord, 0.5), desviacion, cv: media ? (100 * desviacion) / Math.abs(media) : NaN, min: ord[0], max: ord[n - 1], q1: cuantil(ord, 0.25), q3: cuantil(ord, 0.75) }
}

// ── histograma ──────────────────────────────────────────────────────────────

export interface Clase { desde: number; hasta: number; n: number; nombres: string[] }

/** Las clases de un histograma (Sturges: 1 + log2 n, al menos 4) con quiénes caen en cada una. */
export function histograma(valores: { n: string; v: number }[], clases?: number): Clase[] {
  const ok = valores.filter((x) => Number.isFinite(x.v))
  if (!ok.length) return []
  const k = Math.max(4, clases ?? Math.ceil(1 + Math.log2(ok.length)))
  const min = Math.min(...ok.map((x) => x.v)), max = Math.max(...ok.map((x) => x.v))
  if (min === max) return [{ desde: min, hasta: max, n: ok.length, nombres: ok.map((x) => x.n) }]
  const ancho = (max - min) / k
  const out: Clase[] = Array.from({ length: k }, (_, i) => ({ desde: min + i * ancho, hasta: min + (i + 1) * ancho, n: 0, nombres: [] }))
  for (const x of ok) {
    const i = Math.min(k - 1, Math.floor((x.v - min) / ancho))
    out[i].n++
    out[i].nombres.push(x.n)
  }
  return out
}

// ── cajas ───────────────────────────────────────────────────────────────────

export interface Caja { k: string; n: string; min: number; q1: number; mediana: number; q3: number; max: number; bigoteInf: number; bigoteSup: number; atipicos: { n: string; v: number }[]; cuenta: number }

/** La caja de un grupo: cuartiles, bigotes a 1,5 RIC y los atípicos con su nombre. */
export function caja(k: string, n: string, valores: { n: string; v: number }[]): Caja | null {
  const ok = valores.filter((x) => Number.isFinite(x.v))
  const ord = ordenados(ok.map((x) => x.v))
  if (!ord.length) return null
  const q1 = cuantil(ord, 0.25), q3 = cuantil(ord, 0.75), ric = q3 - q1
  const lo = q1 - 1.5 * ric, hi = q3 + 1.5 * ric
  const dentro = ord.filter((v) => v >= lo && v <= hi)
  return { k, n, min: ord[0], q1, mediana: cuantil(ord, 0.5), q3, max: ord[ord.length - 1], bigoteInf: dentro[0] ?? ord[0], bigoteSup: dentro[dentro.length - 1] ?? ord[ord.length - 1],
    atipicos: ok.filter((x) => x.v < lo || x.v > hi), cuenta: ord.length }
}

// ── correlación ─────────────────────────────────────────────────────────────

/** Pearson entre dos listas emparejadas; null con menos de cinco pares o sin varianza. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < 5) return null
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n, my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  if (!sxx || !syy) return null
  return sxy / Math.sqrt(sxx * syy)
}

export interface CeldaCorrelacion { a: string; b: string; r: number | null; n: number }

/** La matriz de correlación entre variables, cada par sobre los territorios que tienen las dos. `valores`: clave de la
 *  variable → (territorio → valor). */
export function matrizCorrelacion(valores: Record<string, Map<string, number>>): CeldaCorrelacion[] {
  const claves = Object.keys(valores)
  const out: CeldaCorrelacion[] = []
  for (const a of claves) for (const b of claves) {
    const comunes = [...valores[a].keys()].filter((t) => valores[b].has(t))
    const r = a === b ? 1 : pearson(comunes.map((t) => valores[a].get(t) as number), comunes.map((t) => valores[b].get(t) as number))
    out.push({ a, b, r, n: comunes.length })
  }
  return out
}

export const fuerza = (r: number) => (Math.abs(r) >= 0.7 ? 'fuerte' : Math.abs(r) >= 0.4 ? 'moderada' : Math.abs(r) >= 0.2 ? 'débil' : 'casi nula')

// ── antes y después de una marca ───────────────────────────────────────────

export interface Marca { cuando: string; texto: string }
export interface AntesDespues { antes: number | null; despues: number | null; nAntes: number; nDespues: number; cambio: number | null; pct: number | null }

/** Las medias de los periodos anteriores y posteriores a una marca (el periodo de la marca cuenta como «después»),
 *  como mucho `n` a cada lado. */
export function antesDespues(curva: Punto[], marca: string, n = 3): AntesDespues {
  const m = periodoNum(marca)
  if (m === null) return { antes: null, despues: null, nAntes: 0, nDespues: 0, cambio: null, pct: null }
  const con = curva.map(([p, v]) => ({ t: periodoNum(p), v })).filter((x): x is { t: number; v: number } => x.t !== null && Number.isFinite(x.v)).sort((a, b) => a.t - b.t)
  const antes = con.filter((x) => x.t < m).slice(-n), despues = con.filter((x) => x.t >= m).slice(0, n)
  const media = (xs: { v: number }[]) => (xs.length ? xs.reduce((a, b) => a + b.v, 0) / xs.length : null)
  const a = media(antes), d = media(despues)
  return { antes: a, despues: d, nAntes: antes.length, nDespues: despues.length, cambio: a !== null && d !== null ? d - a : null, pct: a ? (100 * ((d as number) - a)) / Math.abs(a) : null }
}

/** «2021-05-01:Ley 31234|2023:DS 010» ↔ marcas. */
export function leerMarcas(texto: string | null | undefined): Marca[] {
  return (texto ?? '').split('|').map((x) => x.trim()).filter(Boolean).map((x) => {
    const i = x.indexOf(':')
    const cuando = (i < 0 ? x : x.slice(0, i)).trim()
    return { cuando, texto: (i < 0 ? '' : x.slice(i + 1)).trim() }
  }).filter((m) => periodoNum(m.cuando) !== null)
}
export const escribirMarcas = (marcas: Marca[]) => marcas.map((m) => (m.texto ? `${m.cuando}:${m.texto.replace(/[|:]/g, ' ')}` : m.cuando)).join('|')

// ── tabla dinámica ──────────────────────────────────────────────────────────

export interface Celda { fila: string; columna: string; v: number }
export interface Dinamica { filas: string[]; columnas: string[]; celdas: Map<string, number>; totalFila: Map<string, number>; totalColumna: Map<string, number> }

/** Filas × columnas con una medida: la tabla; `medida` resume cuando varias celdas caen en el mismo cruce. */
export function dinamica(celdas: Celda[], medida: 'ultimo' | 'media' | 'suma' = 'ultimo'): Dinamica {
  const filas = Array.from(new Set(celdas.map((c) => c.fila)))
  const columnas = Array.from(new Set(celdas.map((c) => c.columna)))
  const grupos = new Map<string, number[]>()
  for (const c of celdas) { if (!Number.isFinite(c.v)) continue; const k = `${c.fila}\u0000${c.columna}`; (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(c.v) }
  const red = (xs: number[]) => (medida === 'suma' ? xs.reduce((a, b) => a + b, 0) : medida === 'media' ? xs.reduce((a, b) => a + b, 0) / xs.length : xs[xs.length - 1])
  const out = new Map<string, number>()
  grupos.forEach((xs, k) => out.set(k, red(xs)))
  const totalFila = new Map<string, number>(), totalColumna = new Map<string, number>()
  for (const f of filas) { const xs = columnas.map((c) => out.get(`${f}\u0000${c}`)).filter((x): x is number => x !== undefined); if (xs.length) totalFila.set(f, xs.reduce((a, b) => a + b, 0) / xs.length) }
  for (const c of columnas) { const xs = filas.map((f) => out.get(`${f}\u0000${c}`)).filter((x): x is number => x !== undefined); if (xs.length) totalColumna.set(c, xs.reduce((a, b) => a + b, 0) / xs.length) }
  return { filas, columnas, celdas: out, totalFila, totalColumna }
}
export const celdaDe = (d: Dinamica, fila: string, columna: string) => d.celdas.get(`${fila}\u0000${columna}`)

// ── escalas de color ────────────────────────────────────────────────────────

/** Cortes de una escala secuencial (cuantiles, 5 clases) o divergente alrededor de cero. */
export function cortes(valores: number[], divergente: boolean, clases = 5): number[] {
  const ord = ordenados(valores)
  if (!ord.length) return []
  if (divergente) { const m = Math.max(Math.abs(ord[0]), Math.abs(ord[ord.length - 1])) || 1; return Array.from({ length: clases + 1 }, (_, i) => -m + (2 * m * i) / clases) }
  return Array.from({ length: clases + 1 }, (_, i) => cuantil(ord, i / clases))
}
/** La intensidad (0 a 1) de un valor en su escala: por clase, para que cinco tonos distingan cinco grupos. */
export function intensidad(v: number, c: number[]): number {
  if (c.length < 2) return 0.5
  const n = c.length - 1
  let i = 0
  while (i < n - 1 && v > c[i + 1]) i++
  return (i + 1) / n
}

// ── la ficha reproducible ───────────────────────────────────────────────────

export interface FichaAnalisis { titulo: string; variables: { n: string; u: string; fuente: string; estudio: string }[]; territorios: string[]; periodos: string; transformacion?: string; marcas?: Marca[]; generado: string; url: string; nota?: string }

/** El texto que deja un análisis reproducible: qué se usó, de dónde, cuándo y el enlace que lo reabre. */
export function fichaAnalisis(f: FichaAnalisis): string {
  const lineas = [f.titulo, '', 'Variables:', ...f.variables.map((v) => `- ${v.n} (${v.u}). Fuente: ${v.fuente || 'no indicada'}. Estudio: ${v.estudio}.`)]
  lineas.push('', `Territorios: ${f.territorios.join(', ') || 'todos los disponibles'}.`, `Periodos: ${f.periodos || 'todos'}.`)
  if (f.transformacion) lineas.push(`Transformación: ${f.transformacion}.`)
  if (f.marcas?.length) lineas.push(`Marcas: ${f.marcas.map((m) => `${m.cuando}${m.texto ? ` (${m.texto})` : ''}`).join('; ')}.`)
  lineas.push(`Datos del Observatorio generados el ${f.generado}.`, `Reabrir: ${f.url}`)
  if (f.nota) lineas.push('', f.nota)
  return lineas.join('\n')
}

// ── las teselas del Perú ────────────────────────────────────────────────────

/** [columna, fila, abreviatura] de cada departamento por su código: la forma del país en una cuadrícula de 6 × 8, legible
 *  en el celular. Es el respaldo del mapa cuando datafw no exportó la geometría oficial, y la fuente de las abreviaturas. */
export const TESELAS: Record<string, [number, number, string]> = {
  '24': [0, 0, 'TUM'], '16': [3, 0, 'LOR'], '20': [0, 1, 'PIU'], '06': [1, 1, 'CAJ'], '01': [2, 1, 'AMA'], '22': [3, 1, 'SMA'],
  '14': [0, 2, 'LAM'], '13': [1, 2, 'LIB'], '10': [2, 2, 'HUC'], '25': [3, 2, 'UCA'], '02': [1, 3, 'ANC'], '19': [2, 3, 'PAS'], '12': [3, 3, 'JUN'],
  '07': [0, 4, 'CAL'], '15': [1, 4, 'LIM'], '09': [2, 4, 'HUV'], '05': [3, 4, 'AYA'], '08': [4, 4, 'CUS'], '17': [5, 4, 'MDD'],
  '11': [2, 5, 'ICA'], '03': [3, 5, 'APU'], '21': [5, 5, 'PUN'], '04': [3, 6, 'ARE'], '18': [4, 6, 'MOQ'], '23': [4, 7, 'TAC'],
}

export const anioDeMarca = (m: Marca) => anioDe(m.cuando)

// ── la proyección del mapa coroplético ──────────────────────────────────────

export interface Proyeccion { k: number; x: (lon: number) => number; y: (lat: number) => number }

/** Proyección equirrectangular con la latitud media corregida, ajustada y centrada en una caja de ancho × alto. Para el Perú
 *  (12,7° de ancho por 18,3° de alto) basta: es un coroplético, no un mapa de precisión. `k` son píxeles por grado. */
export function proyector(bbox: [number, number, number, number], ancho: number, alto: number, margen = 6): Proyeccion {
  const [x0, y0, x1, y1] = bbox
  const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const dx = (x1 - x0) * kx || 1, dy = y1 - y0 || 1
  const k = Math.max(0, Math.min((ancho - 2 * margen) / dx, (alto - 2 * margen) / dy))
  const ox = (ancho - dx * k) / 2, oy = (alto - dy * k) / 2
  return { k, x: (lon) => ox + (lon - x0) * kx * k, y: (lat) => oy + (y1 - lat) * k }
}

/** El alto del mapa para un ancho dado: la proporción del país (más alto que ancho), acotada para el celular y la pantalla ancha. */
export const altoMapa = (bbox: [number, number, number, number], ancho: number): number => {
  const [x0, y0, x1, y1] = bbox
  const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const proporcion = (y1 - y0) / ((x1 - x0) * kx || 1)
  return Math.round(Math.min(640, Math.max(300, ancho * proporcion)))
}

/** El `d` de un path SVG con todos los anillos de un departamento (exteriores y huecos: se pinta con evenodd). */
export const caminoDe = (poligonos: number[][][][], p: Proyeccion, dec = 1): string =>
  poligonos.map((poly) => poly.map((anillo) => 'M' + anillo.map(([lon, lat]) => `${p.x(lon).toFixed(dec)},${p.y(lat).toFixed(dec)}`).join('L') + 'Z').join('')).join('')

/** La caja [lon0, lat0, lon1, lat1] de los anillos de un departamento. */
export function cajaDe(poligonos: number[][][][]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const poly of poligonos) for (const anillo of poly) for (const [lon, lat] of anillo) {
    if (lon < x0) x0 = lon; if (lon > x1) x1 = lon; if (lat < y0) y0 = lat; if (lat > y1) y1 = lat
  }
  return [x0, y0, x1, y1]
}

// ── el puente al simulador de Yachay ───────────────────────────────────────

/** El enlace que abre un escenario nuevo del simulador con una cifra del Observatorio como primer concepto: la cantidad,
 *  su unidad, la etiqueta y la cita (texto y dirección) como fuente, para que el escenario la trate como dato. */
export function enlaceSimulador(d: { cantidad: number; unidad: string; etiqueta: string; cita: string; url: string }): string {
  const q = new URLSearchParams({ cantidad: String(d.cantidad), unidad_cantidad: d.unidad.slice(0, 60), etiqueta: d.etiqueta.slice(0, 160), fuente_texto: d.cita.slice(0, 1200), fuente_url: d.url.slice(0, 300) })
  return `/inteligencia/escenario/nuevo?${q}`
}
