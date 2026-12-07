/**
 * Los DATOS del Observatorio (rediseño del 2026-10-27): los entrega datafw (`tools/observatorio_datos.py`) y los sirve la
 * API de Qhawana (`/api/observatorio/datos/…`) por partes: un índice liviano con las variables, sus territorios, su último
 * valor y su minigráfico, y un archivo por tema con las series completas, que se pide al abrir el tema. Aquí: los tipos,
 * la carga con caché, los periodos, el formato de las cifras y las transformaciones (índice 100, variación, brecha).
 */

import { autorInstitucional, partesApa, textoApa } from '@qillqa/tiqsi/apa'

export const BASE = '/api/observatorio'

/** [territorio, indicador, último periodo, último valor, minigráfico, estudio si no es el de la variable] */
export type Fila = [string, string, string, number | null, number[], string?]

/** Otra publicación de la misma serie, unida a la variable (datafw §8.33): su clave, su paquete, su nombre y sus filas. */
export interface Publicacion { k: string; e: string; n: string; u: string; t: string; i: string; per?: [string, string] | null; r: [string, string][]; /** su periodo, si es una sola cifra */ p?: string }

export interface Variable {
  k: string
  n: string
  u: string
  t: string
  e: string
  i: string
  d: number
  nat: string
  tipo: string
  f: string
  r: Fila[]
  fam?: string
  parte?: string
  comp?: string[]
  /** El laboratorio de datos (2026-10-31): [primer, último periodo], faltantes (total, territorios con huecos, muestra),
   *  cambios declarados [comparabilidad, empalme, revisiones, corte, estado] y el grupo de duplicados. */
  per?: [string, string]
  fal?: number
  falt?: number
  falp?: string[]
  cam?: [number, number, number, number, number]
  dup?: string
  /** Las otras publicaciones de la misma serie: datafw une por medida (2026-11-23) y cada fila cita su paquete. */
  tambien?: Publicacion[]
  /** El orden de la fuente (2026-11-24, datafw §8.36): dónde la pone la institución que la publica
   *  —[institución, sección, categoría, grupo] en BCRPData; [institución, Microdatos, encuesta, módulo] en los
   *  microdatos del INEI—, el lugar de esa rama en el árbol (`oo`) y el nombre canónico de la institución (`ic`),
   *  que el campo libre `i` escribe de varias formas. */
  ofi?: string[]
  oo?: number
  ic?: string
}

export interface Territorio {
  k: string
  n: string
  g: 'pais' | 'departamento' | 'subregion' | 'area' | 'region' | 'ciudad' | 'grupo'
  /** Las claves y los nombres que tuvo («x-urbana», «Urbana»): un territorio, una clave. */
  alias?: { k: string; n: string }[]
}

export interface Tema {
  k: string
  n: string
  d: string
  nv: number
  ni: number
  fuentes: string[]
  dest: string[]
  /** Los nombres que tuvo el tema. */
  antes?: string[]
}

export interface Fuente {
  n: string
  ni: number
  url: string
  temas: string[]
  estudios: string[]
  /** Sus líneas de publicación, cuando la misma casa se escribe de más de un modo (datafw §8.39): los microdatos del
   *  INEI y sus informes, el padrón de ESCALE y su biblioteca. Solo viene cuando hay más de una. */
  grafias?: { n: string; ni: number; url: string }[]
}

export interface Estudio {
  titulo: string
  resumen: string
  fecha: string
  version: string
  /** instituciones, temas, variables, territorios, frecuencias, periodo, insumos y firma del paquete (2026-10-31) */
  i?: string[]
  temas?: string[]
  nv?: number
  nt?: number
  fre?: string[]
  per?: [string, string] | null
  ni?: number
  firma?: string
}

/** Un grupo de variables con el mismo nombre en más de un estudio: duplicado (misma unidad) o definición distinta. */
export interface GrupoDuplicado { g: string; n: string; misma_unidad: boolean; vs: string[]; estudios: string[] }

/** catalogo.json: cada paquete con sus insumos cruzados con el catálogo de datafw (la trazabilidad). */
export interface Insumo { d: string; r: string; i: string; n: string; u: string; f: string; v: number | null; mb: number | null; dl: string; sha: string; p: string; en_catalogo: boolean }
export interface Catalogo {
  generado: string
  estudios: Record<string, Estudio & { insumos: Insumo[]; avisos: number }>
  resumen: { estudios: number; insumos: number; en_catalogo: number; registros: number }
}

/** Una rama del árbol con que las instituciones publican sus datos, con cuántas variables caen en ella. */
export interface Rama { ruta: string[]; nv: number }

export interface Indice {
  generado: string
  temas: Tema[]
  /** El orden de la fuente: las ramas ya ordenadas como las ordena cada portal (datafw §8.36). */
  ordenes?: Rama[]
  territorios: Territorio[]
  fuentes: Fuente[]
  estudios: Record<string, Estudio>
  variables: Variable[]
  duplicados?: GrupoDuplicado[]
  resumen: { variables: number; indicadores: number; estudios: number; fuentes: number; faltantes?: number; duplicados?: number; cambios?: number; sin_orden?: number }
}

export type Punto = [string, number]

/** Un indicador del archivo de un tema: sus curvas, metadatos (posiciones en `textos`) y precisión. */
export interface Ind {
  c: Record<string, Punto[]>
  m: Partial<Record<'fuente' | 'publicacion' | 'url' | 'metodo' | 'procesamiento' | 'notas' | 'universo' | 'dataset_id' | 'base' | 'empalme', number>>
  ti: string
  pe: string
  am: string
  fre?: string
  nat?: string
  est?: string
  rev?: unknown[][]
  co?: { periodo: string; fecha: string; nota: string }
  cmp?: number[]
  /** [periodo, ee, ic inferior, ic superior, cv, n, calidad] */
  pr?: [string, number | null, number | null, number | null, number | null, number | null, string | null][]
}

export interface DatosTema {
  tema: string
  textos: string[]
  ind: Record<string, Record<string, Ind>>
}

export interface Estado {
  generado: string
  variables?: number
  indicadores?: number
  estudios?: number
  datos?: boolean
}

// ── carga ───────────────────────────────────────────────────────────────────

const cache = new Map<string, Promise<unknown>>()

function traer<T>(ruta: string, version: string): Promise<T> {
  const clave = `${ruta}?${version}`
  if (!cache.has(clave)) {
    const p = fetch(`${BASE}/${ruta}?v=${encodeURIComponent(version)}`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(r.status === 404 ? 'sin datos' : `HTTP ${r.status}`)
      return r.json() as Promise<T>
    })
    p.catch(() => cache.delete(clave))
    cache.set(clave, p)
  }
  return cache.get(clave) as Promise<T>
}

export const traerEstado = (): Promise<Estado> =>
  fetch(`${BASE}/estado`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin datos'))))
export const traerIndice = (version: string) => traer<Indice>('datos/indice.json', version)
export const traerTema = (tema: string, version: string) => traer<DatosTema>(`datos/tema-${tema}.json`, version)

/** La geometría oficial de los departamentos (datafw/tools/geometria.py: los límites del INEI por el geoservidor del
 *  MINAM, simplificados sin rendijas): los anillos de cada uno en WGS84 ([[exterior, hueco…], …]), el punto de su rótulo
 *  y la cita. Si datafw no la exportó, el mapa se dibuja en teselas. */
export interface Geometria {
  generado: string
  fuente: { n: string; url: string; dataset: string; version: number | null; descargado: string }
  tolerancia: number
  bbox: [number, number, number, number]
  deps: { k: string; n: string; c: [number, number]; p: number[][][][] }[]
}
export const traerGeometria = (version: string) => traer<Geometria>('datos/geometria.json', version)
export const traerCatalogo = (version: string) => traer<Catalogo>('datos/catalogo.json', version)

// ── periodos ────────────────────────────────────────────────────────────────

const MESES: Record<string, number> = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 }

/** El periodo como número para el eje del tiempo (año con su fracción); null si no es un tiempo («Ayacucho»). */
export function periodoNum(p: string): number | null {
  const s = String(p).trim()
  let m = s.match(/^(\d{4})$/)
  if (m) return +m[1]
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return +m[1] + (+m[2] - 1) / 12 + (+m[3] - 1) / 365
  m = s.match(/^(\d{4})-(\d{2})$/)
  if (m) return +m[1] + (+m[2] - 1) / 12
  m = s.match(/^(\d{4})-?[TQ](\d)$/i)
  if (m) return +m[1] + (+m[2] - 1) / 4
  m = s.match(/^\d{4}-\d{2}\/(\d{4})-(\d{2})$/) // año móvil: se ubica en su final
  if (m) return +m[1] + (+m[2] - 1) / 12
  m = s.match(/^(\d{4})-(\d{4})$/)
  if (m) return +m[2]
  m = s.match(/([a-z]{3})\S*\s+(\d{4})/i)
  if (m && MESES[m[1].toLowerCase()]) return +m[2] + (MESES[m[1].toLowerCase()] - 1) / 12
  m = s.match(/(19|20)\d{2}/)
  return m ? +m[0] : null
}

/** Ordena periodos en el tiempo (los que no son tiempo, al final y en orden alfabético). */
export function ordenarPeriodos(ps: Iterable<string>): string[] {
  return Array.from(new Set(ps)).sort((a, b) => {
    const x = periodoNum(a)
    const y = periodoNum(b)
    if (x !== null && y !== null) return x - y || a.localeCompare(b)
    if (x !== null) return -1
    if (y !== null) return 1
    return a.localeCompare(b, 'es', { numeric: true })
  })
}

/** El año de un periodo (para los deslizadores de año). */
export const anioDe = (p: string): number | null => {
  const n = periodoNum(p)
  return n === null ? null : Math.floor(n)
}

// ── cifras ──────────────────────────────────────────────────────────────────

const formatos = new Map<number, Intl.NumberFormat>()
export function cifra(v: number | null | undefined, dec = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const d = Math.max(0, Math.min(4, Math.abs(v) >= 1000 ? Math.min(dec, 1) : dec))
  if (!formatos.has(d)) formatos.set(d, new Intl.NumberFormat('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }))
  return formatos.get(d)!.format(v)
}

/** Cifra compacta para ejes y tarjetas (12,3 mil; 4,5 M). */
export function cifraCorta(v: number, dec = 1): string {
  const a = Math.abs(v)
  if (a >= 1e9) return `${cifra(v / 1e9, 1)} mil M`
  if (a >= 1e6) return `${cifra(v / 1e6, 1)} M`
  if (a >= 1e4) return `${cifra(v / 1e3, 1)} mil`
  return cifra(v, a >= 100 ? 0 : dec)
}

export const esPorcentaje = (unidad: string) => /^%|porcentaje|% de|puntos porcentuales/i.test(unidad)

// ── territorios y variables ─────────────────────────────────────────────────

export const PERU = '00'
export const GRUPOS: Record<Territorio['g'], string> = {
  pais: 'País',
  departamento: 'Departamentos',
  subregion: 'Lima',
  area: 'Áreas',
  region: 'Regiones naturales',
  ciudad: 'Ciudades',
  grupo: 'Grupos',
}

export const filaDe = (v: Variable, t: string): Fila | undefined => v.r.find((r) => r[0] === t)
/** El paquete de una fila: el de la variable, salvo en una unida, donde cada territorio trae el suyo. */
export const estudioDe = (v: Variable, t: string): string => filaDe(v, t)?.[5] || v.e
/** Si la variable es, o reúne, la que un paquete publica con un nombre que cumple la condición (las reglas de macro.ts,
 *  fiscal.ts y territorio.ts eligen por estudio y nombre, y la unida puede llevar el de otro paquete). */
export const publicada = (v: Variable, e: string, cumple: (n: string) => boolean = () => true): boolean =>
  (v.e === e && cumple(v.n)) || !!v.tambien?.some((x) => x.e === e && cumple(x.n))
/** Las otras publicaciones de una variable para mostrarlas: si un paquete publicó muchas cifras sueltas de ella (una por
 *  ciudad o por año), la primera y cuántas más. */
export function otrasPublicaciones(v: Variable): (Publicacion & { mas: number })[] {
  const salida: (Publicacion & { mas: number })[] = []
  for (const x of v.tambien ?? []) {
    const misma = x.p ? salida.find((y) => y.e === x.e && y.p) : undefined
    if (misma) misma.mas += 1
    else salida.push({ ...x, mas: 0 })
  }
  return salida
}
export const departamentosDe = (v: Variable) => v.r.filter((r) => r[0].length === 2 && r[0] !== PERU)

/** La cifra que se muestra de una variable en un territorio: la suya; si no la tiene, la del Perú; sin dato nacional, el corte
 *  nacional más cercano (la victimización es de «Perú urbano») o su única fila. La misma regla en `qhawana/contrato.py`
 *  (`fila_de`). */
export function valorIndice(v: Variable, t: string) {
  const f = filaDe(v, t) ?? filaDe(v, PERU) ?? v.r.find((r) => ['x-peru-urbano', 'x-urbano', 'x-urbana'].includes(r[0])) ?? (v.r.length === 1 ? v.r[0] : undefined)
  return f ? { t: f[0], p: f[2], v: f[3], chispa: f[4] } : undefined
}

/** El indicador de una fila dentro de los datos de su tema. */
export function indDe(datos: DatosTema | undefined, v: Variable, t: string): Ind | undefined {
  return indDeFila(datos, v, filaDe(v, t))
}

export function indDeFila(datos: DatosTema | undefined, v: Variable, f: Fila | undefined): Ind | undefined {
  return f && datos ? datos.ind[f[5] || v.e]?.[f[1]] : undefined
}

/** La curva principal (la más larga) de un indicador, o la que se pide si tiene varias. */
export function curvaDe(ind: Ind | undefined, componente?: string): Punto[] {
  if (!ind) return []
  if (componente !== undefined && ind.c[componente]) return ind.c[componente]
  return Object.values(ind.c).reduce<Punto[]>((m, c) => (c.length > m.length ? c : m), [])
}

export const texto = (datos: DatosTema | undefined, i: number | undefined): string =>
  datos && i !== undefined ? datos.textos[i] ?? '' : ''

// ── transformaciones ────────────────────────────────────────────────────────

export type Transformacion = 'valor' | 'indice' | 'variacion' | 'brecha'
export const TRANSFORMACIONES: { k: Transformacion; n: string; ayuda: string }[] = [
  { k: 'valor', n: 'Valor', ayuda: 'La cifra tal como la publica la fuente.' },
  { k: 'indice', n: 'Índice 100', ayuda: 'Cada serie vale 100 en el primer periodo visible: compara trayectorias de distinta escala.' },
  { k: 'variacion', n: 'Variación %', ayuda: 'Cambio porcentual frente al periodo anterior.' },
  { k: 'brecha', n: 'Brecha con Perú', ayuda: 'Diferencia con el valor de Perú en el mismo periodo (en la unidad de la variable).' },
]

export function transformar(curva: Punto[], x: Transformacion, peru?: Punto[]): Punto[] {
  if (x === 'valor' || !curva.length) return curva
  if (x === 'indice') {
    const base = curva.find(([, v]) => v !== 0)?.[1]
    return base ? curva.map(([p, v]) => [p, (100 * v) / base]) : []
  }
  if (x === 'variacion') {
    const out: Punto[] = []
    for (let k = 1; k < curva.length; k++) if (curva[k - 1][1]) out.push([curva[k][0], (100 * (curva[k][1] - curva[k - 1][1])) / Math.abs(curva[k - 1][1])])
    return out
  }
  const ref = new Map(peru ?? [])
  return curva.filter(([p]) => ref.has(p)).map(([p, v]) => [p, v - (ref.get(p) as number)])
}

export function unidadTransformada(unidad: string, x: Transformacion): string {
  if (x === 'indice') return 'índice, primer periodo = 100'
  if (x === 'variacion') return '% de variación frente al periodo anterior'
  if (x === 'brecha') return `${esPorcentaje(unidad) ? 'puntos' : unidad} sobre Perú`
  return unidad
}

/** Recorta una curva al rango de años [desde, hasta]. */
export function recortar(curva: Punto[], desde?: number, hasta?: number): Punto[] {
  if (desde === undefined && hasta === undefined) return curva
  return curva.filter(([p]) => {
    const a = anioDe(p)
    return a === null || ((desde === undefined || a >= desde) && (hasta === undefined || a <= hasta))
  })
}

// ── búsqueda ────────────────────────────────────────────────────────────────

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Sinónimos de lo que la gente escribe → lo que dicen los nombres de las variables. */
const SINONIMOS: Record<string, string[]> = {
  presupuesto: ['pim', 'pia', 'gasto', 'devengado', 'ejecucion'],
  gasto: ['devengado', 'gasto'],
  ejecucion: ['avance', 'devengado'],
  anemia: ['anemia'],
  desnutricion: ['desnutricion'],
  empleo: ['empleo', 'ocupad', 'pea'],
  desempleo: ['desempleo', 'desocupad'],
  informalidad: ['informal'],
  sueldo: ['ingreso'],
  salario: ['ingreso'],
  delito: ['victima', 'denuncia', 'delictivo'],
  inseguridad: ['inseguridad', 'victima'],
  crimen: ['victima', 'denuncia'],
  colegio: ['escolar', 'matricula', 'asistencia'],
  escuela: ['escolar', 'matricula', 'asistencia'],
  agua: ['agua'],
  luz: ['alumbrado', 'electric'],
  internet: ['internet'],
  inflacion: ['inflacion', 'ipc'],
  pbi: ['pbi', 'producto'],
  pobres: ['pobreza'],
}

/** Puntaje de una variable para una consulta (0 = no coincide). */
export function puntaje(v: Variable, palabras: string[]): number {
  const casa = (nombre: string) => {
    const n = norm(nombre)
    let p = 0
    for (const w of palabras) {
      const hit = [w, ...(SINONIMOS[w] ?? [])].find((a) => n.includes(a))
      if (!hit) return 0
      p += n.startsWith(hit) ? 3 : 1
    }
    return p
  }
  // su nombre o, a mitad de puntaje, el que tiene una publicación unida a ella
  const p = casa(v.n) || Math.max(0, ...(v.tambien ?? []).map((x) => casa(x.n) / 2))
  return p || !palabras.length ? p + Math.min(v.r.length, 30) / 30 : 0
}

/** Separa en una consulta el territorio que nombra («anemia ayacucho») de las palabras que buscan la variable. */
export function leerConsulta(q: string, territorios: Territorio[]): { palabras: string[]; territorio?: Territorio } {
  let t = norm(q)
  let territorio: Territorio | undefined
  const orden = [...territorios].sort((a, b) => b.n.length - a.n.length)
  const ciudades = orden.filter((x) => x.g === 'ciudad')
  const buscar = (lista: Territorio[], antes = '') => {
    for (const x of lista) {
      const nombre = antes + norm(x.n).replace(' (ciudad)', '')
      if (nombre.length >= 3 && new RegExp(`(^|\\s)${nombre}(\\s|$)`).test(t)) {
        territorio = x
        t = t.replace(nombre, ' ')
        return
      }
    }
  }
  buscar(ciudades, 'ciudad de ')                    // «ciudad de Ayacucho» es la ciudad; «Ayacucho», el departamento
  if (!territorio) buscar(orden.filter((x) => x.g === 'departamento' || x.g === 'pais' || x.g === 'subregion'))
  if (!territorio) buscar(ciudades)
  const palabras = t.split(/[^a-z0-9ñ%]+/).filter((w) => w.length >= 2 && !['de', 'la', 'el', 'en', 'los', 'las', 'del', 'por', 'y'].includes(w))
  return { palabras, territorio }
}

/** Explorar: las variables que llevan todas las palabras, de mejor a peor. Si ninguna las lleva, la palabra que es un lugar
 *  («desempleo abancay») se lee como territorio: las que lo tienen, y `lugar`, para mostrar su cifra. */
export function buscarVariables(indice: Indice, q: string): { variables: Variable[]; lugar?: string } {
  const con = (palabras: string[], t?: string) => indice.variables
    .filter((v) => !t || filaDe(v, t))
    .map((v) => ({ v, p: palabras.length ? puntaje(v, palabras) : 1 }))
    .filter(({ p }) => p > 0)
    .sort((a, b) => b.p - a.p || b.v.r.length - a.v.r.length || a.v.n.localeCompare(b.v.n, 'es'))
    .map((x) => x.v)
  const todas = con(leerConsulta(q, []).palabras)
  const { palabras, territorio } = leerConsulta(q, indice.territorios)
  const porNombre = todas.length || !territorio ? { variables: todas } : { variables: con(palabras, territorio.k), lugar: territorio.k }
  if (porNombre.variables.length || !q.trim()) return porNombre
  // Nada en los nombres: se busca también por unidad, institución y paquete («soles», «INEI», «enaho»). Lo hacía el
  // diccionario, que se juntó con Explorar el 2026-11-24 (datafw decisiones §8.38); va como último recurso para no
  // mover el orden de lo que sí casa por nombre.
  const t = norm(q).trim()
  return { variables: indice.variables
    .filter((v) => [v, ...(v.tambien ?? [])].some((x) => norm(`${x.n} ${x.u} ${x.i} ${x.e}`).includes(t)))
    .sort((a, b) => a.n.localeCompare(b.n, 'es') || a.e.localeCompare(b.e)) }
}

/** La fuente original de una variable como referencia APA 7 (2026-11-16, Edison: «las fuentes, estrictamente en sistema
 *  APA, en todo»): la `fuente` del paquete (o la institución), su URL y el año de su estudio, por `@qillqa/tiqsi/apa`.
 *  Una sola regla para la pantalla, el pie de las imágenes, lo que se copia, el CSV y el simulador. */
export function citaApa(indice: Indice, datos: DatosTema | undefined, v: Variable, t: string = PERU): string {
  const ind = indDe(datos, v, t) ?? indDe(datos, v, PERU) ?? indDe(datos, v, v.r[0]?.[0] ?? PERU)
  const anio = (indice.estudios[estudioDe(v, t)]?.fecha || indice.generado).slice(0, 4)
  const p = partesApa(texto(datos, ind?.m.fuente) || v.i, texto(datos, ind?.m.url), anio)
  if (!p.autor && v.i) p.autor = autorInstitucional(v.i)   // la cita sin autor: la institución de la variable lo es
  return textoApa(p)
}

/** Las referencias de varias variables, sin repetir, separadas por punto y coma (para un pie con varias fuentes). */
export const citasApa = (indice: Indice, datosDe: (v: Variable) => DatosTema | undefined, vs: Variable[], separador = '; '): string =>
  Array.from(new Set(vs.map((v) => citaApa(indice, datosDe(v), v)))).join(separador)

/** Esta consulta del Observatorio como conjunto de datos en APA 7: «Observatorio de datos. (2026). *Título* (Versión …)
 *  [Conjunto de datos]. Qillqa.» Con `cursiva`, el título marcado. */
export function consultaApa(indice: Indice, v: Variable | undefined, titulo: string, cursiva: [string, string] = ['', ''], t: string = PERU): string {
  const e = v ? estudioDe(v, t) : ''
  const version = v ? `${e}@${indice.estudios[e]?.version ?? ''}` : ''
  return `Observatorio de datos. (${indice.generado.slice(0, 4)}). ${cursiva[0]}${titulo}${cursiva[1]}${version ? ` (Versión ${version})` : ''} [Conjunto de datos]. Qillqa.`
}

// ── lo guardado antes ───────────────────────────────────────────────────────

/** Una consulta con claves que ya no encabezan (un enlace, una vista de Mi colección, un filtro guardado) en las de hoy: la
 *  variable que reúne a la suya, la clave única del territorio y el nombre de hoy del tema. null si no hay nada que cambiar. */
export function ponerAlDia(par: URLSearchParams, indice: Indice): URLSearchParams | null {
  const variables = new Map<string, string>()
  const suyo = new Map<string, string>()   // la clave unida que tenía un solo territorio → ese territorio
  for (const v of indice.variables) for (const x of v.tambien ?? []) if (x.k !== v.k) {
    variables.set(x.k, v.k)
    if (x.r.length === 1 && v.r.length > 1) suyo.set(x.k, x.r[0][0])
  }
  const territorios = new Map<string, string>(), nombres = new Map<string, string>(), temas = new Map<string, string>()
  const hoy = new Set(indice.territorios.map((t) => t.n))
  for (const t of indice.territorios) for (const a of t.alias ?? []) {
    if (a.k !== t.k) territorios.set(a.k, t.k)
    if (!hoy.has(a.n)) nombres.set(a.n, t.n)
  }
  for (const t of indice.temas) for (const n of t.antes ?? []) temas.set(n, t.n)
  const nueva = new URLSearchParams(par)
  for (const [clave, m] of [['v', variables], ['vs', variables], ['vx', variables], ['vy', variables], ['t', territorios]] as const) {
    const crudo = par.get(clave)
    if (!crudo) continue
    const puesto = Array.from(new Set(crudo.split(',').map((k) => m.get(k) ?? k))).join(',')
    if (puesto !== Array.from(new Set(crudo.split(','))).join(',')) nueva.set(clave, puesto)
  }
  // Las vistas que se juntaron el 2026-11-24 (una pregunta, un solo sitio): «Territorios» es ahora «En cifras» del
  // laboratorio de desarrollo territorial, y el mapa del laboratorio de evidencia es el de allá. Lo guardado y lo
  // enlazado antes sigue abriendo donde ahora vive.
  const vistaVieja = par.get('vista')
  if (vistaVieja === 'territorios') { nueva.set('vista', 'territorial'); nueva.set('sec', 'cifras') }
  if (vistaVieja === 'laboratorio' && par.get('sec') === 'mapa') nueva.set('vista', 'territorial')
  if (vistaVieja === 'datos' && par.get('sec') === 'diccionario') { nueva.set('vista', 'explorar'); nueva.delete('sec') }
  // Inicio y la vista de una categoría eran Explorar con otro formato; «Método» vive dentro de «Fuentes y método».
  if (vistaVieja === 'tema') { nueva.set('vista', 'explorar') }
  if (vistaVieja === 'metodo') { nueva.set('vista', 'fuentes') }
  // la sección «Datos» se juntó con «Gestión de datos» (§8.46): su catálogo son los paquetes, y sus otras dos mesas
  // están ahí con su nombre
  if (vistaVieja === 'datos' && par.get('sec') !== 'diccionario') {   // el diccionario ya se fue a Explorar, arriba
    const mesa = par.get('sec')
    nueva.set('vista', 'gestion')
    nueva.set('sec', mesa === 'definiciones' ? 'definiciones' : mesa === 'calidad' ? 'calidad' : 'paquetes')
    if (mesa === 'calidad') nueva.set('de', 'publicado')
  }
  // «…, 2025 — ciudad de Abancay» abre la variable en Abancay, no en el Perú
  const t = suyo.get(par.get('v') ?? '')
  if (t && !par.get('t')) nueva.set('t', t)
  const f = par.get('f')
  if (f) {
    try {
      const s = JSON.parse(f) as Record<string, { valores?: string[] }>
      const al = (c: string, m: Map<string, string>) => {
        const vs = s[c]?.valores
        if (Array.isArray(vs) && vs.some((x) => m.has(x))) s[c] = { ...s[c], valores: Array.from(new Set(vs.map((x) => m.get(x) ?? x))) }
      }
      al('territorio', nombres)
      al('tema', temas)
      if (JSON.stringify(s) !== JSON.stringify(JSON.parse(f))) nueva.set('f', JSON.stringify(s))
    } catch { /* una selección ilegible se deja como está */ }
  }
  return nueva.toString() === par.toString() ? null : nueva
}
