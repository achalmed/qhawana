/**
 * Lo puro del LABORATORIO DE DESARROLLO TERRITORIAL (2026-10-31, propuesta §05): conecta la economía nacional con las
 * brechas y oportunidades de Ayacucho y de los demás departamentos. Las dimensiones por regla declarada (empleo e
 * ingresos, pobreza, productividad, inversión pública, educación, salud, servicios, seguridad), las brechas de un
 * departamento frente al Perú con su puesto entre los 25, la desigualdad entre territorios año por año (coeficiente de
 * variación, razón máximo/mínimo, Gini entre departamentos) y entre grupos (área, región, sexo, edad), y el análisis
 * espacial con la geometría oficial: la vecindad por fronteras compartidas, la I de Moran y los cuadrantes locales
 * (alto-alto, bajo-bajo, alto-bajo, bajo-alto). Sin dependencias de React; con pruebas en web/pruebas/.
 */
import { PERU, anioDe, curvaDe, indDeFila, publicada, type DatosTema, type Geometria, type Indice, type Punto, type Variable } from './datos.ts'

// ── las dimensiones: variables por regla (estudio + nombre), con su sentido ──

export interface ReglaVariable { e: string; re: RegExp; rotulo: string; mejor: 'mas' | 'menos' }
export interface Dimension { k: string; n: string; pregunta: string; reglas: ReglaVariable[] }

export const DIMENSIONES: Dimension[] = [
  { k: 'empleo', n: 'Empleo e ingresos', pregunta: '¿Hay trabajo y cuánto paga?', reglas: [
    { e: 'mercado-laboral-serie', re: /^Tasa de desempleo \(desocupados \/ PEA\)$/, rotulo: 'Desempleo', mejor: 'menos' },
    { e: 'mercado-laboral-serie', re: /^Tasa de empleo informal reconstruida/, rotulo: 'Empleo informal', mejor: 'menos' },
    { e: 'mercado-laboral-serie', re: /^Ingreso promedio mensual proveniente del trabajo$/, rotulo: 'Ingreso mensual del trabajo', mejor: 'mas' },
    { e: 'mercado-laboral-serie', re: /^Ingreso del trabajo por hora$/, rotulo: 'Ingreso por hora', mejor: 'mas' },
  ] },
  { k: 'pobreza', n: 'Pobreza y desigualdad', pregunta: '¿Cuántos quedan atrás?', reglas: [
    { e: 'pobreza-monetaria-serie', re: /^Incidencia de la pobreza monetaria total$/, rotulo: 'Pobreza monetaria', mejor: 'menos' },
    { e: 'pobreza-monetaria-serie', re: /^Incidencia de la pobreza extrema$/, rotulo: 'Pobreza extrema', mejor: 'menos' },
    { e: 'pobreza-monetaria-serie', re: /^Gasto real promedio per cápita mensual$/, rotulo: 'Gasto real per cápita', mejor: 'mas' },
    { e: 'desigualdad-gasto-ingreso-serie', re: /^Coeficiente de Gini del gasto real per cápita$/, rotulo: 'Gini del gasto', mejor: 'menos' },
    { e: 'vivienda-servicios-serie', re: /^Población en hogares con al menos una NBI .* — con al menos una NBI$/, rotulo: 'Con al menos una NBI', mejor: 'menos' },
  ] },
  { k: 'productividad', n: 'Productividad', pregunta: '¿Cuánto produce cada ocupado?', reglas: [
    { e: 'mercado-laboral-serie', re: /^Horas trabajadas a la semana/, rotulo: 'Horas trabajadas a la semana', mejor: 'menos' },
  ] },
  { k: 'inversion', n: 'Inversión pública e infraestructura', pregunta: '¿Cuánto llega y se ejecuta?', reglas: [
    { e: 'gasto-territorial-meta', re: /^Devengado por habitante$/, rotulo: 'Gasto devengado por habitante', mejor: 'mas' },
    { e: 'gasto-territorial-meta', re: /^Avance de la ejecución/, rotulo: 'Avance de la ejecución', mejor: 'mas' },
    { e: 'gasto-territorial-meta', re: /^PIM por habitante$/, rotulo: 'PIM por habitante', mejor: 'mas' },
  ] },
  { k: 'educacion', n: 'Educación', pregunta: '¿Se aprende?', reglas: [
    { e: 'educacion-logro-asistencia-serie', re: /^Tasa de analfabetismo/, rotulo: 'Analfabetismo', mejor: 'menos' },
    { e: 'educacion-logro-asistencia-serie', re: /^Promedio de años de estudio aprobados/, rotulo: 'Años de estudio', mejor: 'mas' },
    { e: 'educacion-logro-asistencia-serie', re: /^Tasa neta de asistencia escolar \(edad cumplida\)/, rotulo: 'Asistencia escolar', mejor: 'mas' },
    { e: 'oferta-educativa-departamental', re: /^Gasto público devengado en educación por habitante/, rotulo: 'Gasto en educación por habitante', mejor: 'mas' },
  ] },
  { k: 'salud', n: 'Salud y nutrición', pregunta: '¿Se crece sano?', reglas: [
    { e: 'nutricion-infantil-departamental', re: /^Anemia infantil \(6-35 meses\), RM 363/, rotulo: 'Anemia infantil', mejor: 'menos' },
    { e: 'nutricion-infantil-departamental', re: /^Desnutrición crónica infantil/, rotulo: 'Desnutrición crónica', mejor: 'menos' },
    { e: 'salud-seguro-morbilidad-serie', re: /^Población según afiliación a un seguro de salud — Con algún seguro/, rotulo: 'Con seguro de salud', mejor: 'mas' },
    { e: 'salud-materna-serie', re: /^Parto institucional/, rotulo: 'Parto institucional', mejor: 'mas' },
  ] },
  { k: 'servicios', n: 'Acceso a servicios', pregunta: '¿Llegan el agua, la luz y la red?', reglas: [
    { e: 'vivienda-servicios-enapres-serie', re: /^Hogares que tienen acceso al servicio de agua por red pública/, rotulo: 'Agua por red pública', mejor: 'mas' },
    { e: 'vivienda-servicios-enapres-serie', re: /^Hogares en viviendas con energía eléctrica/, rotulo: 'Electricidad por red pública', mejor: 'mas' },
    { e: 'vivienda-servicios-serie', re: /^Población de 6 y más años que usa internet/, rotulo: 'Usa internet', mejor: 'mas' },
  ] },
  { k: 'seguridad', n: 'Seguridad', pregunta: '¿Se vive seguro?', reglas: [
    { e: 'seguridad-ciudadana-departamental', re: /^Tasa de homicidios estimada/, rotulo: 'Homicidios por 100 000', mejor: 'menos' },
    { e: 'victimizacion-departamental-enapres', re: /^Población urbana de 15 y más años víctima/, rotulo: 'Victimización urbana', mejor: 'menos' },
  ] },
]

export const esDepartamento = (k: string) => /^\d{2}$/.test(k) && k !== PERU
export const departamentos = (v: Variable) => v.r.filter((r) => esDepartamento(r[0]))

export interface Elegida { dimension: Dimension; regla: ReglaVariable; v: Variable }

/** Las variables que cumplen cada regla, con al menos `min` departamentos; la mejor si hay varias (más departamentos). */
export function elegirDimensiones(indice: Indice, min = 15): Elegida[] {
  const salida: Elegida[] = []
  for (const dimension of DIMENSIONES) for (const regla of dimension.reglas) {
    const cand = indice.variables.filter((v) => publicada(v, regla.e, (n) => regla.re.test(n)) && departamentos(v).length >= min)
    if (cand.length) salida.push({ dimension, regla, v: cand.sort((a, b) => departamentos(b).length - departamentos(a).length)[0] })
  }
  return salida
}

/** {territorio: {año: valor}} de una variable, con los departamentos y Perú. */
export function valoresPorAnio(datos: DatosTema | undefined, v: Variable, filtro: (k: string) => boolean = (k) => esDepartamento(k) || k === PERU): Map<string, Map<number, number>> {
  const m = new Map<string, Map<number, number>>()
  if (!datos) return m
  for (const r of v.r) {
    if (!filtro(r[0])) continue
    const mm = new Map<number, number>()
    for (const [p, val] of curvaDe(indDeFila(datos, v, r))) { const a = anioDe(p); if (a !== null && Number.isFinite(val)) mm.set(a, val) }
    if (mm.size) m.set(r[0], mm)
  }
  return m
}

/** El último año con dato en al menos `min` departamentos. */
export function ultimoAnio(m: Map<string, Map<number, number>>, min = 15): number | null {
  const c = new Map<number, number>()
  m.forEach((mm, k) => { if (esDepartamento(k)) mm.forEach((_v, a) => c.set(a, (c.get(a) ?? 0) + 1)) })
  const anios = [...c.entries()].filter(([, n]) => n >= min).map(([a]) => a)
  return anios.length ? Math.max(...anios) : null
}

export interface Brecha { k: string; rotulo: string; n: string; u: string; dec: number; mejor: 'mas' | 'menos'; anio: number; valor: number; peru: number | null; brecha: number | null; puesto: number; de: number; mejorQuePeru: boolean | null; dimension: string }

/** Las brechas de un departamento: valor, Perú, diferencia (en las unidades de la variable), su puesto entre los
 *  departamentos con dato (1 = el mejor según el sentido de la variable) y si está mejor que Perú. */
export function brechas(datos: Record<string, DatosTema>, terr: string, elegidas: Elegida[]): Brecha[] {
  const salida: Brecha[] = []
  for (const { dimension, regla, v } of elegidas) {
    const m = valoresPorAnio(datos[v.t], v)
    const anio = ultimoAnio(m)
    if (anio === null) continue
    const mio = m.get(terr)?.get(anio)
    if (mio === undefined) continue
    const deps = [...m.entries()].filter(([k, mm]) => esDepartamento(k) && mm.has(anio)).map(([k, mm]) => [k, mm.get(anio)!] as const)
    const orden = [...deps].sort((a, b) => (regla.mejor === 'mas' ? b[1] - a[1] : a[1] - b[1]))
    const puesto = orden.findIndex(([k]) => k === terr) + 1
    const peru = m.get(PERU)?.get(anio) ?? null
    salida.push({ k: v.k, rotulo: regla.rotulo, n: v.n, u: v.u, dec: v.d, mejor: regla.mejor, anio, valor: mio, peru, brecha: peru === null ? null : mio - peru, puesto: puesto || deps.length, de: deps.length, mejorQuePeru: peru === null ? null : regla.mejor === 'mas' ? mio > peru : mio < peru, dimension: dimension.k })
  }
  return salida
}

// ── desigualdad entre territorios y entre grupos ────────────────────────────

export interface Dispersion { anio: number; n: number; media: number; cv: number; razon: number; gini: number; max: [string, number]; min: [string, number] }

/** El coeficiente de Gini de un conjunto de valores no negativos (0 = todos iguales). */
export function gini(xs: number[]): number {
  const v = xs.filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b)
  const n = v.length
  if (n < 2) return 0
  const suma = v.reduce((a, b) => a + b, 0)
  if (suma === 0) return 0
  let acum = 0
  v.forEach((x, i) => { acum += (i + 1) * x })
  return (2 * acum) / (n * suma) - (n + 1) / n
}

/** La dispersión entre departamentos, año por año: media, coeficiente de variación, razón máximo/mínimo, Gini y los extremos. */
export function dispersion(m: Map<string, Map<number, number>>, min = 15): Dispersion[] {
  const porAnio = new Map<number, [string, number][]>()
  m.forEach((mm, k) => { if (esDepartamento(k)) mm.forEach((v, a) => { if (!porAnio.has(a)) porAnio.set(a, []); porAnio.get(a)!.push([k, v]) }) })
  return [...porAnio.entries()].filter(([, xs]) => xs.length >= min).sort((a, b) => a[0] - b[0]).map(([anio, xs]) => {
    const vals = xs.map((x) => x[1])
    const media = vals.reduce((a, b) => a + b, 0) / vals.length
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, vals.length - 1))
    const max = xs.reduce((a, b) => (b[1] > a[1] ? b : a)), mn = xs.reduce((a, b) => (b[1] < a[1] ? b : a))
    return { anio, n: vals.length, media, cv: media ? (100 * sd) / Math.abs(media) : 0, razon: mn[1] > 0 ? max[1] / mn[1] : NaN, gini: gini(vals), max, min: mn }
  })
}

/** Los grupos poblacionales de una variable (área, región, sexo, edad…: todo lo que no es departamento ni Perú), con su
 *  último valor y el de Perú. */
export function grupos(indice: Indice, datos: DatosTema | undefined, v: Variable): { k: string; n: string; g: string; periodo: string; valor: number; peru: number | null }[] {
  const terr = new Map(indice.territorios.map((t) => [t.k, t]))
  const peru = v.r.find((r) => r[0] === PERU)
  return v.r.filter((r) => !esDepartamento(r[0]) && r[0] !== PERU && r[3] !== null && terr.has(r[0]))
    .map((r) => ({ k: r[0], n: terr.get(r[0])!.n, g: terr.get(r[0])!.g, periodo: r[2], valor: r[3] as number, peru: peru?.[3] ?? null }))
    .sort((a, b) => a.g.localeCompare(b.g) || b.valor - a.valor)
  void datos
}

// ── análisis espacial: vecinos y la I de Moran ──────────────────────────────

/** Los vecinos de cada departamento desde la geometría oficial: comparten al menos dos vértices (una frontera). */
export function vecinos(geometria: Geometria): Map<string, string[]> {
  const uso = new Map<string, Set<string>>()
  for (const d of geometria.deps) for (const poly of d.p) for (const anillo of poly) for (const [x, y] of anillo) {
    const clave = `${x},${y}`
    if (!uso.has(clave)) uso.set(clave, new Set())
    uso.get(clave)!.add(d.k)
  }
  const pares = new Map<string, number>()
  uso.forEach((deps) => { const ks = [...deps].sort(); for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) { const p = `${ks[i]}|${ks[j]}`; pares.set(p, (pares.get(p) ?? 0) + 1) } })
  const salida = new Map<string, string[]>(geometria.deps.map((d) => [d.k, []]))
  pares.forEach((n, p) => { if (n >= 2) { const [a, b] = p.split('|'); salida.get(a)!.push(b); salida.get(b)!.push(a) } })
  salida.forEach((v) => v.sort())
  return salida
}

export type Cuadrante = 'alto-alto' | 'bajo-bajo' | 'alto-bajo' | 'bajo-alto'
export interface Moran { i: number; esperado: number; z: number; n: number; locales: { k: string; z: number; rezago: number; cuadrante: Cuadrante; ii: number }[] }

/** La I de Moran con pesos de contigüidad estandarizados por fila, su valor esperado −1/(n−1), el z bajo normalidad y,
 *  por departamento, su valor estandarizado, el rezago espacial (la media de sus vecinos) y el cuadrante. */
export function moran(valores: Map<string, number>, vec: Map<string, string[]>): Moran | null {
  const ks = [...valores.keys()].filter((k) => (vec.get(k) ?? []).some((j) => valores.has(j)))
  const n = ks.length
  if (n < 4) return null
  const media = ks.reduce((a, k) => a + valores.get(k)!, 0) / n
  const sd = Math.sqrt(ks.reduce((a, k) => a + (valores.get(k)! - media) ** 2, 0) / n)
  if (!sd) return null
  const z = new Map(ks.map((k) => [k, (valores.get(k)! - media) / sd]))
  const w = new Map<string, Map<string, number>>()
  for (const k of ks) { const vs = (vec.get(k) ?? []).filter((j) => valores.has(j)); w.set(k, new Map(vs.map((j) => [j, 1 / vs.length]))) }
  let num = 0, s0 = 0, s1 = 0
  const s2parts = new Map<string, number>()
  for (const k of ks) {
    let fila = 0
    w.get(k)!.forEach((wij, j) => { num += wij * z.get(k)! * z.get(j)!; s0 += wij; fila += wij; s1 += (wij + (w.get(j)?.get(k) ?? 0)) ** 2 })
    s2parts.set(k, fila)
  }
  s1 /= 2
  const s2 = ks.reduce((a, k) => { let col = 0; ks.forEach((j) => { col += w.get(j)?.get(k) ?? 0 }); return a + (s2parts.get(k)! + col) ** 2 }, 0)
  const den = ks.reduce((a, k) => a + z.get(k)! ** 2, 0)
  const i = (n / s0) * (num / den)
  const esperado = -1 / (n - 1)
  const varI = (n * n * s1 - n * s2 + 3 * s0 * s0) / ((n * n - 1) * s0 * s0) - esperado * esperado
  const zI = varI > 0 ? (i - esperado) / Math.sqrt(varI) : 0
  const locales = ks.map((k) => {
    let rezago = 0
    w.get(k)!.forEach((wij, j) => { rezago += wij * z.get(j)! })
    const zi = z.get(k)!
    const cuadrante: Cuadrante = zi >= 0 ? (rezago >= 0 ? 'alto-alto' : 'alto-bajo') : rezago >= 0 ? 'bajo-alto' : 'bajo-bajo'
    return { k, z: zi, rezago, cuadrante, ii: zi * rezago }
  })
  return { i, esperado, z: zI, n, locales }
}

/** La lectura de la I de Moran en una frase. */
export function leerMoran(m: Moran): string {
  const fuerza = Math.abs(m.z) >= 2.58 ? 'muy clara' : Math.abs(m.z) >= 1.96 ? 'clara' : Math.abs(m.z) >= 1.64 ? 'débil' : 'no distinguible del azar'
  if (m.i > m.esperado && Math.abs(m.z) >= 1.64) return `Autocorrelación espacial positiva ${fuerza} (I = ${m.i.toFixed(2)}, z = ${m.z.toFixed(1)}): los departamentos se parecen a sus vecinos; hay conglomerados.`
  if (m.i < m.esperado && Math.abs(m.z) >= 1.64) return `Autocorrelación espacial negativa ${fuerza} (I = ${m.i.toFixed(2)}, z = ${m.z.toFixed(1)}): los vecinos tienden a ser distintos.`
  return `Sin patrón espacial distinguible del azar (I = ${m.i.toFixed(2)}, z = ${m.z.toFixed(1)}): el valor de un departamento no dice el de sus vecinos.`
}

/** La productividad laboral por departamento: PBI real sobre población ocupada, en los años en que ambas existen. */
export function productividad(pbi: Record<string, Punto[]>, ocupados: Record<string, Punto[]>, factor = 1000): Record<string, Punto[]> {
  const salida: Record<string, Punto[]> = {}
  for (const [dep, c] of Object.entries(pbi)) {
    const o = new Map((ocupados[dep] ?? []).map((p) => [p[0], p[1]]))
    const puntos = c.filter((p) => o.has(p[0]) && (o.get(p[0]) ?? 0) > 0).map((p) => [p[0], (p[1] * factor) / o.get(p[0])!] as Punto)
    if (puntos.length) salida[dep] = puntos
  }
  return salida
}
