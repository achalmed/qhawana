/**
 * Lo puro del LABORATORIO FISCAL Y PRESUPUESTARIO (2026-10-31, propuesta §04): cómo recauda, asigna y ejecuta recursos
 * el Estado, con las series del SIAF (MEF), el BCRP y la SUNAT que datafw ya entrega. La cadena del gasto (PIA, PIM,
 * certificado, comprometido, devengado, girado: no son intercambiables, y aquí cada etapa tiene su definición), el
 * gasto por función, nivel de gobierno y territorio, los ingresos, la deuda con su dinámica (la aritmética de la
 * sostenibilidad: r, g y el saldo primario) y el peso de un costo frente al presupuesto, el PBI o la población.
 * Sin dependencias de React; con pruebas en web/pruebas/.
 */
import { anioDe, curvaDe, indDe, publicada, type DatosTema, type Indice, type Punto, type Variable } from './datos.ts'

export const ESTUDIO_EJECUCION = 'ejecucion-presupuestal-departamental'

/** Las etapas del gasto público en el orden del SIAF, con lo que cada una significa (el glosario que la mesa muestra). */
export const ETAPAS = [
  { k: 'pia', n: 'PIA', largo: 'Presupuesto institucional de apertura', prefijo: 'Presupuesto institucional de apertura (PIA), ', def: 'Lo aprobado por la Ley de Presupuesto para el año: el punto de partida.' },
  { k: 'pim', n: 'PIM', largo: 'Presupuesto institucional modificado', prefijo: 'Presupuesto institucional modificado (PIM), ', def: 'El PIA más las modificaciones del año (créditos suplementarios, transferencias de partidas): el presupuesto vigente, contra el que se mide la ejecución.' },
  { k: 'cert', n: 'Certificado', largo: 'Certificación del crédito presupuestario', prefijo: 'Monto certificado, ', def: 'La reserva del crédito para un gasto que se va a contratar: garantiza que hay presupuesto, no que se gastó.' },
  { k: 'comp', n: 'Comprometido', largo: 'Compromiso anual', prefijo: 'Compromiso anual, ', def: 'La obligación asumida con un tercero (un contrato, una orden de compra): ya está comprometido, todavía no recibido.' },
  { k: 'dev', n: 'Devengado', largo: 'Gasto devengado', prefijo: 'Gasto devengado, ', def: 'La obligación de pago reconocida porque el bien o servicio ya se recibió: es lo que se llama «ejecutado» (el avance es devengado sobre PIM).' },
  { k: 'gir', n: 'Girado', largo: 'Monto girado', prefijo: 'Monto girado, ', def: 'La orden de pago emitida contra el devengado: el dinero que sale (lo que en la práctica se llama pagado).' },
] as const
export type Etapa = (typeof ETAPAS)[number]['k']

export const NIVELES = [
  { k: 'todos', n: 'Todos los niveles', sufijo: 'todos los niveles de gobierno' },
  { k: 'nacional', n: 'Gobierno nacional', sufijo: 'gobierno nacional' },
  { k: 'regional', n: 'Gobiernos regionales', sufijo: 'gobiernos regionales' },
  { k: 'local', n: 'Gobiernos locales', sufijo: 'gobiernos locales' },
] as const
export type Nivel = (typeof NIVELES)[number]['k']

export const variableEtapa = (indice: Indice, etapa: Etapa, nivel: Nivel): Variable | undefined => {
  const e = ETAPAS.find((x) => x.k === etapa)!, n = NIVELES.find((x) => x.k === nivel)!
  return indice.variables.find((v) => publicada(v, ESTUDIO_EJECUCION, (x) => x === `${e.prefijo}${n.sufijo}`))
}
export const variableAvance = (indice: Indice, nivel: Nivel): Variable | undefined =>
  indice.variables.find((v) => publicada(v, ESTUDIO_EJECUCION, (n) => n === `Avance de la ejecución del gasto, ${NIVELES.find((x) => x.k === nivel)!.sufijo}`))

/** El valor de una variable en un territorio y un año (la curva del territorio, por el año del periodo). */
export function valorEn(datos: Record<string, DatosTema>, v: Variable | undefined, terr: string, anio: number): number | null {
  if (!v) return null
  const p = curvaDe(indDe(datos[v.t], v, terr)).find((q) => anioDe(q[0]) === anio)
  return p && Number.isFinite(p[1]) ? p[1] : null
}

/** Los años con PIM de todos los niveles en un territorio, de menor a mayor. */
export function aniosCadena(indice: Indice, datos: Record<string, DatosTema>, terr: string): number[] {
  const v = variableEtapa(indice, 'pim', 'todos')
  if (!v) return []
  return Array.from(new Set(curvaDe(indDe(datos[v.t], v, terr)).map((p) => anioDe(p[0])).filter((a): a is number => a !== null))).sort((a, b) => a - b)
}

export interface Cadena { anio: number; nivel: Nivel; etapas: { k: Etapa; n: string; largo: string; def: string; v: number | null; pctPim: number | null }[]; avance: number | null; modificacion: number | null }

/** La cadena del gasto de un territorio, un año y un nivel: cada etapa con su monto y su porcentaje del PIM; el
 *  avance (devengado / PIM) y la modificación neta (PIM − PIA). */
export function cadena(indice: Indice, datos: Record<string, DatosTema>, terr: string, anio: number, nivel: Nivel): Cadena {
  const etapas = ETAPAS.map((e) => ({ k: e.k, n: e.n, largo: e.largo, def: e.def, v: valorEn(datos, variableEtapa(indice, e.k, nivel), terr, anio), pctPim: null as number | null }))
  const pim = etapas.find((e) => e.k === 'pim')!.v
  for (const e of etapas) e.pctPim = pim && e.v !== null ? (100 * e.v) / pim : null
  const pia = etapas.find((e) => e.k === 'pia')!.v, dev = etapas.find((e) => e.k === 'dev')!.v
  return { anio, nivel, etapas, avance: pim && dev !== null ? (100 * dev) / pim : null, modificacion: pim !== null && pia !== null ? pim - pia : null }
}

/** El gasto devengado y el avance por función, en un territorio y un año, de mayor a menor devengado. */
export function funciones(indice: Indice, datos: Record<string, DatosTema>, terr: string, anio: number): { n: string; dev: number; avance: number | null; k: string }[] {
  const salida: { n: string; dev: number; avance: number | null; k: string }[] = []
  for (const v of indice.variables) {
    if (v.e !== ESTUDIO_EJECUCION) continue
    const m = /^Gasto devengado por función: (.+)$/.exec(v.n)
    if (!m) continue
    const dev = valorEn(datos, v, terr, anio)
    if (dev === null) continue
    const av = indice.variables.find((w) => w.e === ESTUDIO_EJECUCION && w.n === `Avance de la ejecución por función: ${m[1]}`)
    salida.push({ n: m[1], dev, avance: valorEn(datos, av, terr, anio), k: v.k })
  }
  return salida.sort((a, b) => b.dev - a.dev)
}

/** Las curvas por componente de una variable (una serie por departamento) en un año: [{n, v}] de mayor a menor. */
export function porComponente(datos: Record<string, DatosTema>, v: Variable | undefined, anio: number): { n: string; v: number }[] {
  if (!v) return []
  const ind = indDe(datos[v.t], v, v.r[0]?.[0])
  if (!ind) return []
  return Object.entries(ind.c)
    .map(([n, c]) => ({ n, v: c.find((p) => anioDe(p[0]) === anio)?.[1] ?? NaN }))
    .filter((x) => Number.isFinite(x.v))
    .sort((a, b) => b.v - a.v)
}

// ── la dinámica de la deuda ─────────────────────────────────────────────────

/** d_{t+1} = d_t · (1 + r) / (1 + g) − pb: la deuda como % del PBI el año siguiente, con la tasa de interés implícita
 *  r, el crecimiento nominal g (ambos en %) y el saldo primario pb (% del PBI; positivo es superávit). */
export function proyectarDeuda(d0: number, r: number, g: number, pb: number, anios: number, desde: number): Punto[] {
  const salida: Punto[] = []
  let d = d0
  for (let i = 1; i <= anios; i++) {
    d = (d * (1 + r / 100)) / (1 + g / 100) - pb
    salida.push([String(desde + i), Math.round(d * 1000) / 1000])
  }
  return salida
}

/** El saldo primario (% del PBI) que deja la deuda donde está: d · (r − g) / (1 + g). */
export const saldoEstabilizador = (d: number, r: number, g: number): number => (d * (r - g) / 100) / (1 + g / 100)

/** La tasa de interés implícita del último año: intereses pagados sobre la deuda del año anterior (ambos en % del PBI, se
 *  corrige por el crecimiento nominal para que sea una tasa sobre el saldo inicial). */
export function tasaImplicita(intereses: Punto[], deuda: Punto[], g: number): { anio: number; r: number } | null {
  const d = new Map(deuda.map((p) => [anioDe(p[0]), p[1]]))
  for (const [p, i] of [...intereses].reverse()) {
    const a = anioDe(p)
    if (a === null) continue
    const prev = d.get(a - 1)
    if (prev && prev > 0) return { anio: a, r: (100 * i * (1 + g / 100)) / prev }
  }
  return null
}

/** El crecimiento nominal medio anual compuesto de los últimos `anios` años de una serie anual de nivel. */
export function crecimientoMedio(curva: Punto[], anios = 5): number | null {
  const c = curva.filter((p) => anioDe(p[0]) !== null && Number.isFinite(p[1]) && p[1] > 0)
  if (c.length < 2) return null
  const fin = c[c.length - 1], ini = [...c].reverse().find((p) => (anioDe(fin[0]) ?? 0) - (anioDe(p[0]) ?? 0) >= anios) ?? c[0]
  const t = (anioDe(fin[0]) ?? 0) - (anioDe(ini[0]) ?? 0)
  return t > 0 ? 100 * ((fin[1] / ini[1]) ** (1 / t) - 1) : null
}

// ── el peso de un costo ─────────────────────────────────────────────────────

export interface Referencias { pim?: number | null; dev?: number | null; pbi?: number | null; poblacionMiles?: number | null; funcion?: { n: string; dev: number } | null }
export interface Peso { pctPim: number | null; pctDev: number | null; pctPbi: number | null; porHabitante: number | null; pctFuncion: number | null }

/** Cuánto es un costo (en soles) frente al PIM y el devengado del año (millones), el PBI nominal (millones), la población
 *  (miles) y el devengado de una función (millones). */
export function peso(costoSoles: number, r: Referencias): Peso {
  const pct = (x: number | null | undefined) => (x ? (100 * costoSoles) / (x * 1e6) : null)
  return { pctPim: pct(r.pim), pctDev: pct(r.dev), pctPbi: pct(r.pbi), porHabitante: r.poblacionMiles ? costoSoles / (r.poblacionMiles * 1e3) : null, pctFuncion: r.funcion ? pct(r.funcion.dev) : null }
}

/** Las series de ingresos y de deuda, por regla declarada sobre finanzas-publicas-peru. */
export const SERIES_FISCALES = {
  presion: /^Presión tributaria/, igv: /^Impuesto General a las Ventas/, renta: /^Impuesto a los ingresos/, corrientes: /^Ingresos corrientes del Gobierno Central/,
  gasto: /^Gasto no financiero del Gobierno General/, primario: /^Resultado primario/, economico: /^Resultado económico/, intereses: /^Intereses de la deuda/,
  deuda: /^Deuda pública bruta del Sector Público No Financiero \(saldo/, externa: /^Deuda pública externa/, interna: /^Deuda pública interna/, neta: /^Deuda neta/,
} as const
export const serieFiscal = (indice: Indice, k: keyof typeof SERIES_FISCALES): Variable | undefined => indice.variables.find((v) => publicada(v, 'finanzas-publicas-peru', (n) => SERIES_FISCALES[k].test(n)))
