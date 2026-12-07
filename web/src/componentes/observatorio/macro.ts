/**
 * Lo puro del OBSERVATORIO MACROECONÓMICO (2026-10-31, propuesta §02): qué series forman cada bloque (crecimiento,
 * inflación, empleo, tipo de cambio, inversión y productividad, sector externo, condiciones monetarias, fiscal), las
 * variaciones de una serie (frente al periodo anterior y frente a un año atrás), la descomposición en tendencia y ciclo
 * (filtro de Hodrick-Prescott, con λ según la frecuencia, y media móvil), la comparación de ventanas históricas, los
 * escenarios con supuestos explícitos (una tasa o una meta por escenario, nunca una predicción) y las alertas
 * estadísticas (saltos fuera de lo habitual, máximos y mínimos, cambios de signo, rachas, series desactualizadas).
 * Sin dependencias de React; con pruebas en web/pruebas/.
 */
import { anioDe, periodoNum, publicada, type Indice, type Punto, type Variable } from './datos.ts'

// ── los bloques: series por regla declarada (estudio + nombre), no por clave ─

export interface SerieDeBloque { e: string; re: RegExp; rotulo: string }
export interface Bloque { k: string; n: string; pregunta: string; series: SerieDeBloque[] }

export const BLOQUES: Bloque[] = [
  { k: 'crecimiento', n: 'Crecimiento', pregunta: '¿Cuánto crece la economía?', series: [
    { e: 'actividad-economica-peru', re: /^PBI real — variación porcentual anual$/, rotulo: 'PBI real, variación anual' },
    { e: 'actividad-economica-peru', re: /^PBI trimestral real — variación porcentual interanual/, rotulo: 'PBI trimestral, interanual' },
    { e: 'actividad-economica-peru', re: /^Producción nacional mensual — variación porcentual interanual/, rotulo: 'Producción mensual, interanual' },
    { e: 'actividad-economica-peru', re: /^PBI real por habitante — variación porcentual anual/, rotulo: 'PBI por habitante, variación anual' },
  ] },
  { k: 'inflacion', n: 'Inflación', pregunta: '¿Suben los precios?', series: [
    { e: 'precios-y-cambio-peru', re: /^Inflación: variación del IPC de Lima Metropolitana en 12 meses/, rotulo: 'Inflación 12 meses' },
    { e: 'precios-y-cambio-peru', re: /^Inflación subyacente/, rotulo: 'Inflación subyacente' },
    { e: 'precios-y-cambio-peru', re: /^Inflación de alimentos y energía/, rotulo: 'Alimentos y energía' },
    { e: 'indicadores-macro-peru', re: /^Expectativa de inflación a 12 meses$/, rotulo: 'Expectativa a 12 meses' },
  ] },
  { k: 'empleo', n: 'Empleo', pregunta: '¿Hay trabajo?', series: [
    { e: 'indicadores-macro-peru', re: /^Tasa de desempleo en Lima Metropolitana$/, rotulo: 'Desempleo, Lima' },
    { e: 'indicadores-macro-peru', re: /^PEA ocupada en Lima Metropolitana$/, rotulo: 'PEA ocupada, Lima' },
    { e: 'mercado-laboral-epen-serie', re: /^Tasa de desempleo \(desocupados \/ PEA\), EPEN — trimestre$/, rotulo: 'Desempleo nacional, EPEN' },
    { e: 'mercado-laboral-epen-serie', re: /^Tasa de empleo informal reconstruida desde las variables, EPEN — trimestre$/, rotulo: 'Empleo informal, EPEN' },
  ] },
  { k: 'cambio', n: 'Tipo de cambio', pregunta: '¿Cuánto vale el dólar?', series: [
    { e: 'precios-y-cambio-peru', re: /^Tipo de cambio interbancario, promedio del mes/, rotulo: 'Tipo de cambio, promedio del mes' },
    { e: 'precios-y-cambio-peru', re: /^Índice de tipo de cambio real multilateral/, rotulo: 'Tipo de cambio real multilateral' },
    { e: 'precios-y-cambio-peru', re: /^Índice de tipo de cambio real bilateral/, rotulo: 'Tipo de cambio real bilateral' },
  ] },
  { k: 'inversion', n: 'Inversión y productividad', pregunta: '¿Se invierte y rinde?', series: [
    { e: 'actividad-economica-peru', re: /^Inversión bruta fija trimestral/, rotulo: 'Inversión bruta fija, trimestral' },
    { e: 'actividad-economica-peru', re: /^Inversión bruta fija privada/, rotulo: 'Inversión privada, anual' },
    { e: 'actividad-economica-peru', re: /^Inversión bruta fija pública/, rotulo: 'Inversión pública, anual' },
    { e: 'actividad-economica-peru', re: /^PBI por habitante a precios constantes$/, rotulo: 'PBI por habitante' },
    { e: 'mercado-laboral-serie', re: /^Ingreso del trabajo por hora/, rotulo: 'Ingreso del trabajo por hora' },
  ] },
  { k: 'externo', n: 'Sector externo', pregunta: '¿Cómo va con el mundo?', series: [
    { e: 'sector-externo-peru', re: /^Términos de intercambio \(índice 2007 = 100\), mensual/, rotulo: 'Términos de intercambio' },
    { e: 'sector-externo-peru', re: /^Cotización del cobre/, rotulo: 'Cobre' },
    { e: 'sector-externo-peru', re: /^Balanza en cuenta corriente en % del PBI/, rotulo: 'Cuenta corriente, % del PBI' },
    { e: 'sector-externo-peru', re: /^Exportaciones de bienes/, rotulo: 'Exportaciones' },
    { e: 'monetario-financiero-peru', re: /^Reservas internacionales netas del BCRP$/, rotulo: 'Reservas internacionales' },
  ] },
  { k: 'monetario', n: 'Condiciones monetarias', pregunta: '¿Cuánto cuesta el dinero?', series: [
    { e: 'monetario-financiero-peru', re: /^Tasa de referencia de la política monetaria$/, rotulo: 'Tasa de referencia' },
    { e: 'monetario-financiero-peru', re: /^Crédito al sector privado — tasa de crecimiento anual$/, rotulo: 'Crédito al sector privado, crecimiento' },
    { e: 'monetario-financiero-peru', re: /^Riesgo país/, rotulo: 'Riesgo país (EMBIG)' },
    { e: 'monetario-financiero-peru', re: /^Morosidad de la banca/, rotulo: 'Morosidad bancaria' },
    { e: 'monetario-financiero-peru', re: /^Coeficiente de dolarización del crédito/, rotulo: 'Dolarización del crédito' },
  ] },
  { k: 'fiscal', n: 'Fiscal', pregunta: '¿Cuadran las cuentas públicas?', series: [
    { e: 'finanzas-publicas-peru', re: /^Resultado económico del Sector Público No Financiero/, rotulo: 'Resultado fiscal, % del PBI' },
    { e: 'finanzas-publicas-peru', re: /^Deuda pública bruta del Sector Público No Financiero/, rotulo: 'Deuda pública, % del PBI' },
    { e: 'finanzas-publicas-peru', re: /^Presión tributaria/, rotulo: 'Presión tributaria, % del PBI' },
  ] },
]

export interface Elegida { bloque: Bloque; serie: SerieDeBloque; v: Variable }

/** Las variables del índice que cumplen la regla de cada bloque (la primera que casa; con dato de Perú). */
export function elegir(indice: Indice): Elegida[] {
  const salida: Elegida[] = []
  for (const bloque of BLOQUES) {
    for (const serie of bloque.series) {
      const v = indice.variables.find((x) => publicada(x, serie.e, (n) => serie.re.test(n)) && x.r.some((r) => r[0] === '00'))
      if (v) salida.push({ bloque, serie, v })
    }
  }
  return salida
}

/** Una tasa se compara en puntos; un nivel, en porcentaje. */
export const esTasa = (unidad: string) => /^%|^puntos|porcentaje|% de|% del|% anual/i.test(unidad.trim())

/** Periodos por año según la frecuencia de la variable (o deducida de la curva). */
export function periodosPorAnio(f: string, curva: Punto[]): number {
  if (f === 'mensual') return 12
  if (f === 'trimestral') return 4
  if (f === 'anual') return 1
  const p = curva[curva.length - 1]?.[0] ?? ''
  return /^\d{4}-\d{2}$/.test(p) ? 12 : /^\d{4}-T\d$/.test(p) ? 4 : 1
}

export interface Variacion { periodo: string; valor: number; anterior?: { periodo: string; valor: number; cambio: number }; interanual?: { periodo: string; valor: number; cambio: number } }

/** El último valor y sus cambios: frente al periodo anterior y frente a un año atrás; en puntos si es tasa, en % si es nivel. */
export function variaciones(curva: Punto[], f: string, unidad: string): Variacion | null {
  const c = curva.filter((p) => Number.isFinite(p[1]))
  if (!c.length) return null
  const ult = c[c.length - 1]
  const ppa = periodosPorAnio(f, c)
  const cambio = (a: number, b: number) => (esTasa(unidad) ? a - b : b === 0 ? NaN : (100 * (a - b)) / Math.abs(b))
  const salida: Variacion = { periodo: ult[0], valor: ult[1] }
  if (c.length >= 2) salida.anterior = { periodo: c[c.length - 2][0], valor: c[c.length - 2][1], cambio: cambio(ult[1], c[c.length - 2][1]) }
  if (ppa > 1 && c.length > ppa) salida.interanual = { periodo: c[c.length - 1 - ppa][0], valor: c[c.length - 1 - ppa][1], cambio: cambio(ult[1], c[c.length - 1 - ppa][1]) }
  return salida
}

/** El cambio dicho en una línea: «+0,3 pp frente a 2025-07» o «−2,1 % frente a 2024-08». */
export function textoCambio(x: number, unidad: string, dec = 1): string {
  if (!Number.isFinite(x)) return ''
  const r = Math.round(x * 10 ** dec) / 10 ** dec || 0  // un −0 no es un signo
  const s = r.toLocaleString('es-PE', { minimumFractionDigits: dec, maximumFractionDigits: dec })
  return `${r > 0 ? '+' : ''}${s} ${esTasa(unidad) ? 'pp' : '%'}`
}

// ── tendencia y ciclo ───────────────────────────────────────────────────────

/** λ del filtro de Hodrick-Prescott por frecuencia: 100 anual, 1 600 trimestral, 14 400 mensual (la convención). */
export const LAMBDA: Record<number, number> = { 1: 100, 4: 1600, 12: 14400 }

/** El filtro de Hodrick-Prescott: la tendencia τ que minimiza Σ(y − τ)² + λ Σ(Δ²τ)². Resuelve (I + λK'K) τ = y por
 *  eliminación en banda (la matriz es pentadiagonal y definida positiva): O(n). Con menos de tres puntos, la serie. */
export function hp(y: number[], lambda: number): number[] {
  const n = y.length
  if (n < 3) return [...y]
  const U0 = new Array<number>(n).fill(1), U1 = new Array<number>(n).fill(0), U2 = new Array<number>(n).fill(0)
  const w = [1, -2, 1]
  for (let k = 0; k + 2 < n; k++) {
    for (let p = 0; p < 3; p++) for (let q = p; q < 3; q++) {
      const val = lambda * w[p] * w[q]
      if (q === p) U0[k + p] += val
      else if (q === p + 1) U1[k + p] += val
      else U2[k + p] += val
    }
  }
  const L1 = U1.slice(), L2 = U2.slice(), b = y.slice()
  for (let i = 0; i < n; i++) {
    if (i + 1 < n) {
      const m = L1[i] / U0[i]
      U0[i + 1] -= m * U1[i]
      if (i + 2 < n) U1[i + 1] -= m * U2[i]
      b[i + 1] -= m * b[i]
    }
    if (i + 2 < n) {
      const m2 = L2[i] / U0[i]
      L1[i + 1] -= m2 * U1[i]
      U0[i + 2] -= m2 * U2[i]
      b[i + 2] -= m2 * b[i]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    x[i] = (b[i] - (i + 1 < n ? U1[i] * x[i + 1] : 0) - (i + 2 < n ? U2[i] * x[i + 2] : 0)) / U0[i]
  }
  return x
}

/** La media móvil centrada de ventana k (impar, o se centra a la derecha); al inicio y al final, la de los puntos que hay. */
export function mediaMovil(y: number[], k: number): number[] {
  const h = Math.floor(k / 2)
  return y.map((_, i) => {
    const a = Math.max(0, i - h), b = Math.min(y.length - 1, i + (k - 1 - h))
    let s = 0
    for (let j = a; j <= b; j++) s += y[j]
    return s / (b - a + 1)
  })
}

export interface Descomposicion { periodos: string[]; serie: number[]; tendencia: number[]; ciclo: number[]; media: number[]; ventanaMedia: number; lambda: number; enPorcentaje: boolean }

/** Serie, tendencia (HP), ciclo (la brecha: en % de la tendencia si es nivel, en puntos si es tasa) y media móvil de un año. */
export function descomponer(curva: Punto[], f: string, unidad: string): Descomposicion | null {
  const c = curva.filter((p) => Number.isFinite(p[1]))
  if (c.length < 8) return null
  const ppa = periodosPorAnio(f, c)
  const lambda = LAMBDA[ppa] ?? 100
  const serie = c.map((p) => p[1])
  const tendencia = hp(serie, lambda)
  const enPorcentaje = !esTasa(unidad) && serie.every((x) => x > 0)
  const ciclo = serie.map((x, i) => (enPorcentaje ? (100 * (x - tendencia[i])) / tendencia[i] : x - tendencia[i]))
  // la media móvil cubre un año; en una serie anual, tres años (de un punto no hay media)
  const ventanaMedia = ppa === 1 ? 3 : ppa
  return { periodos: c.map((p) => p[0]), serie, tendencia, ciclo, media: mediaMovil(serie, ventanaMedia), ventanaMedia, lambda, enPorcentaje }
}

/** Las tasas de crecimiento de un nivel: frente al periodo anterior e interanual, como curvas. */
export function tasas(curva: Punto[], f: string): { anterior: Punto[]; interanual: Punto[] } {
  const c = curva.filter((p) => Number.isFinite(p[1]))
  const ppa = periodosPorAnio(f, c)
  const g = (i: number, k: number): number | null => (i - k >= 0 && c[i - k][1] !== 0 ? (100 * (c[i][1] - c[i - k][1])) / Math.abs(c[i - k][1]) : null)
  const anterior: Punto[] = [], interanual: Punto[] = []
  c.forEach((p, i) => {
    const a = g(i, 1); if (a !== null) anterior.push([p[0], a])
    const b = g(i, ppa); if (b !== null) interanual.push([p[0], b])
  })
  return { anterior, interanual }
}

// ── comparaciones históricas ────────────────────────────────────────────────

export interface Ventana { desde: number; hasta: number; n: number; media: number; desviacion: number; min: Punto; max: Punto; primero: Punto; ultimo: Punto; crecimientoMedio: number | null }

/** Lo que una serie hizo entre dos años (ambos incluidos): media, desviación, mínimo y máximo con su periodo, y el
 *  crecimiento medio anual compuesto si es un nivel positivo. */
export function ventana(curva: Punto[], desde: number, hasta: number, unidad: string, f: string): Ventana | null {
  const c = curva.filter((p) => { const a = anioDe(p[0]); return a !== null && a >= desde && a <= hasta && Number.isFinite(p[1]) })
  if (!c.length) return null
  const xs = c.map((p) => p[1])
  const media = xs.reduce((a, b) => a + b, 0) / xs.length
  const desviacion = Math.sqrt(xs.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, xs.length - 1))
  const min = c.reduce((a, b) => (b[1] < a[1] ? b : a)), max = c.reduce((a, b) => (b[1] > a[1] ? b : a))
  const primero = c[0], ultimo = c[c.length - 1]
  const anios = (periodoNum(ultimo[0]) ?? 0) - (periodoNum(primero[0]) ?? 0)
  const crecimientoMedio = !esTasa(unidad) && primero[1] > 0 && ultimo[1] > 0 && anios > 0 ? 100 * ((ultimo[1] / primero[1]) ** (1 / anios) - 1) : null
  void f
  return { desde, hasta, n: xs.length, media, desviacion, min, max, primero, ultimo, crecimientoMedio }
}

// ── escenarios con supuestos explícitos ─────────────────────────────────────

export interface Escenario { nombre: string; tasa: number; nota?: string }

/** La proyección de una serie, periodo a periodo, desde su último valor: un nivel crece a la tasa anual del escenario
 *  (compuesta por periodo); una tasa se mueve `tasa` puntos por año hasta el horizonte. Devuelve los puntos futuros. */
export function proyectar(curva: Punto[], f: string, unidad: string, esc: Escenario, anios: number): Punto[] {
  const c = curva.filter((p) => Number.isFinite(p[1]))
  if (!c.length) return []
  const ppa = periodosPorAnio(f, c)
  const [p0, v0] = c[c.length - 1]
  const m = /^(\d{4})(?:-(?:T(\d)|(\d{2})))?$/.exec(p0)
  if (!m) return []
  let anio = Number(m[1]), sub = m[2] ? Number(m[2]) : m[3] ? Number(m[3]) : 0
  const salida: Punto[] = []
  let v = v0
  for (let i = 1; i <= anios * ppa; i++) {
    if (ppa === 1) anio += 1
    else if (ppa === 4) { sub += 1; if (sub > 4) { sub = 1; anio += 1 } }
    else { sub += 1; if (sub > 12) { sub = 1; anio += 1 } }
    v = esTasa(unidad) ? v + esc.tasa / ppa : v * (1 + esc.tasa / 100) ** (1 / ppa)
    salida.push([ppa === 1 ? String(anio) : ppa === 4 ? `${anio}-T${sub}` : `${anio}-${String(sub).padStart(2, '0')}`, v])
  }
  return salida
}

/** El cambio medio reciente, por año: de un nivel, su crecimiento anual compuesto en los últimos `anios` años; de una
 *  tasa, los puntos que se mueve por año. Mide los años con las fechas de los periodos, no contando puntos. */
export function tasaReciente(curva: Punto[], f: string, unidad: string, anios = 5): number | null {
  const c = curva.filter((p) => Number.isFinite(p[1]) && periodoNum(p[0]) !== null)
  if (c.length < 2) return null
  const fin = c[c.length - 1], tFin = periodoNum(fin[0])!
  const inicio = [...c].reverse().find((p) => tFin - periodoNum(p[0])! >= anios - 1e-9) ?? c[0]
  const t = tFin - periodoNum(inicio[0])!
  if (t <= 0) return null
  void f
  if (esTasa(unidad)) return (fin[1] - inicio[1]) / t
  return inicio[1] > 0 && fin[1] > 0 ? 100 * ((fin[1] / inicio[1]) ** (1 / t) - 1) : null
}

// ── alertas estadísticas ────────────────────────────────────────────────────

export type TipoAlerta = 'salto' | 'maximo' | 'minimo' | 'signo' | 'racha' | 'desactualizada'
export interface Alerta { k: string; n: string; bloque: string; tipo: TipoAlerta; texto: string; periodo: string; valor: number; peso: number }

const NOMBRE_ALERTA: Record<TipoAlerta, string> = { salto: 'salto fuera de lo habitual', maximo: 'máximo', minimo: 'mínimo', signo: 'cambio de signo', racha: 'racha', desactualizada: 'desactualizada' }
export const nombreAlerta = (t: TipoAlerta) => NOMBRE_ALERTA[t]

/** Lo que una serie dice de sí misma al final: un cambio último a más de dos desviaciones de los cambios de los últimos
 *  diez años; el valor más alto o más bajo en cinco años; una tasa que cambia de signo; cinco cambios seguidos en la misma
 *  dirección; y una serie cuyo último periodo queda lejos de la fecha de los datos. Descriptivo, nunca un juicio. */
export function alertasDe(v: Variable, bloque: string, curva: Punto[], f: string, generado: string): Alerta[] {
  const c = curva.filter((p) => Number.isFinite(p[1]))
  if (c.length < 3) return []
  const ppa = periodosPorAnio(f, c)
  const ult = c[c.length - 1], prev = c[c.length - 2]
  const salida: Alerta[] = []
  const dec = v.d ?? 1
  const num = (x: number) => x.toLocaleString('es-PE', { maximumFractionDigits: dec })
  // salto: el último cambio frente a la distribución de los cambios de los últimos diez años
  const cambios = c.slice(Math.max(0, c.length - 10 * ppa - 1)).map((p, i, arr) => (i ? p[1] - arr[i - 1][1] : NaN)).filter((x) => Number.isFinite(x))
  if (cambios.length >= 8) {
    const hist = cambios.slice(0, -1), ultimo = cambios[cambios.length - 1]
    const media = hist.reduce((a, b) => a + b, 0) / hist.length
    const sd = Math.sqrt(hist.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, hist.length - 1))
    const z = sd > 0 ? (ultimo - media) / sd : 0
    if (Math.abs(z) >= 2) salida.push({ k: v.k, n: v.n, bloque, tipo: 'salto', periodo: ult[0], valor: ult[1], peso: Math.abs(z), texto: `${ult[0]}: ${ultimo > 0 ? 'sube' : 'baja'} ${num(Math.abs(ultimo))} ${esTasa(v.u) ? 'pp' : v.u} frente a ${prev[0]}, ${Math.abs(z).toFixed(1)} desviaciones por encima de lo habitual en diez años.` })
  }
  // máximo o mínimo de cinco años
  const cinco = c.slice(Math.max(0, c.length - 5 * ppa))
  if (cinco.length >= Math.min(c.length, 3 * ppa)) {
    if (cinco.every((p) => p[1] <= ult[1]) && cinco.some((p) => p[1] < ult[1])) salida.push({ k: v.k, n: v.n, bloque, tipo: 'maximo', periodo: ult[0], valor: ult[1], peso: 1.5, texto: `${ult[0]}: ${num(ult[1])} ${v.u}, el valor más alto desde ${cinco[0][0]}.` })
    if (cinco.every((p) => p[1] >= ult[1]) && cinco.some((p) => p[1] > ult[1])) salida.push({ k: v.k, n: v.n, bloque, tipo: 'minimo', periodo: ult[0], valor: ult[1], peso: 1.5, texto: `${ult[0]}: ${num(ult[1])} ${v.u}, el valor más bajo desde ${cinco[0][0]}.` })
  }
  // cambio de signo de una tasa
  if (esTasa(v.u) && Math.sign(ult[1]) !== Math.sign(prev[1]) && ult[1] !== 0 && prev[1] !== 0) salida.push({ k: v.k, n: v.n, bloque, tipo: 'signo', periodo: ult[0], valor: ult[1], peso: 1.2, texto: `${ult[0]}: pasa de ${num(prev[1])} a ${num(ult[1])} ${v.u}: cambia de signo.` })
  // racha: cinco cambios seguidos en la misma dirección
  const ultimos = c.slice(-6)
  if (ultimos.length === 6) {
    const dirs = ultimos.map((p, i, arr) => (i ? Math.sign(p[1] - arr[i - 1][1]) : 0)).slice(1)
    if (dirs.every((d) => d === 1) || dirs.every((d) => d === -1)) salida.push({ k: v.k, n: v.n, bloque, tipo: 'racha', periodo: ult[0], valor: ult[1], peso: 1, texto: `${dirs[0] === 1 ? 'Sube' : 'Baja'} cinco periodos seguidos, de ${num(ultimos[0][1])} (${ultimos[0][0]}) a ${num(ult[1])} (${ult[0]}).` })
  }
  // desactualizada: el último periodo queda lejos de la fecha de los datos
  const g = periodoNum(generado.slice(0, 7)), u = periodoNum(ult[0])
  if (g !== null && u !== null) {
    const meses = (g - u) * 12
    const tope = ppa === 12 ? 4 : ppa === 4 ? 7 : 24
    if (meses > tope) salida.push({ k: v.k, n: v.n, bloque, tipo: 'desactualizada', periodo: ult[0], valor: ult[1], peso: 0.5, texto: `El último dato es de ${ult[0]}, ${Math.round(meses)} meses antes de la fecha de los datos (${generado}).` })
  }
  return salida
}

/** Todas las alertas de los bloques, de mayor a menor peso. */
export function alertas(items: { v: Variable; bloque: string; curva: Punto[] }[], generado: string): Alerta[] {
  return items.flatMap((x) => alertasDe(x.v, x.bloque, x.curva, x.v.f, generado)).sort((a, b) => b.peso - a.peso || a.n.localeCompare(b.n, 'es'))
}
