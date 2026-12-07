/**
 * Lo puro del LABORATORIO DE DATOS (2026-10-31, propuesta §01): el catálogo de paquetes por institución, tema,
 * territorio y periodo; el diccionario de variables; la cobertura temporal y la calidad (faltantes, duplicados y
 * cambios metodológicos) que datafw ya calculó y exportó. Sin dependencias de React; con pruebas en web/pruebas/.
 */
import { anioDe, type Estudio, type GrupoDuplicado, type Indice, type Variable } from './datos.ts'

export interface FiltroCatalogo { q?: string; i?: string; t?: string; terr?: string; anio?: number | null }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** [primer año, último año] de un periodo de cobertura, o null. */
export function aniosDe(per?: [string, string] | null): [number, number] | null {
  if (!per) return null
  const a = anioDe(per[0]), b = anioDe(per[1])
  return a !== null && b !== null ? [a, b] : null
}

export const cubreAnio = (per: [string, string] | null | undefined, anio: number): boolean => {
  const r = aniosDe(per)
  return !!r && r[0] <= anio && anio >= r[0] && anio <= r[1]
}

/** Los territorios con dato en un paquete, desde las variables del índice. */
export function territoriosDe(indice: Indice, slug: string): Set<string> {
  const s = new Set<string>()
  for (const v of indice.variables) {
    if (v.e === slug) for (const r of v.r) s.add(r[0])
    for (const x of v.tambien ?? []) if (x.e === slug) for (const r of x.r) s.add(r[0])
  }
  return s
}

/** Los paquetes que pasan el filtro, ordenados por título. */
export function filtrarEstudios(indice: Indice, f: FiltroCatalogo): [string, Estudio][] {
  const q = norm(f.q ?? '').trim()
  return Object.entries(indice.estudios)
    .filter(([slug, e]) => {
      if (q && !norm(`${e.titulo} ${e.resumen} ${slug}`).includes(q)) return false
      if (f.i && !(e.i ?? []).includes(f.i)) return false
      if (f.t && !(e.temas ?? []).includes(f.t)) return false
      if (f.anio && !cubreAnio(e.per, f.anio)) return false
      if (f.terr && !territoriosDe(indice, slug).has(f.terr)) return false
      return true
    })
    .sort((a, b) => a[1].titulo.localeCompare(b[1].titulo, 'es'))
}

/** Las instituciones de todos los paquetes, con cuántos paquetes aporta cada una. */
export function instituciones(indice: Indice): [string, number][] {
  const c = new Map<string, number>()
  for (const e of Object.values(indice.estudios)) for (const i of e.i ?? []) c.set(i, (c.get(i) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
}

/** Los años que cubren todos los paquetes: [mínimo, máximo]. */
export function rangoAnios(indice: Indice): [number, number] | null {
  let a = Infinity, b = -Infinity
  for (const e of Object.values(indice.estudios)) { const r = aniosDe(e.per); if (r) { a = Math.min(a, r[0]); b = Math.max(b, r[1]) } }
  return Number.isFinite(a) ? [a, b] : null
}

export const TIPO_CORTO: Record<string, string> = { dato: 'dato', calculo: 'cálculo', estimacion: 'estimación', prensa: 'prensa', verificar: 'por verificar' }

/** Las columnas de la tabla de variables (la del diccionario, hoy en Explorar). */
export const COLUMNAS = ['Variable', 'Unidad', 'Tipo', 'Fuente', 'Paquete', 'Periodo', 'Territorios']

/** Una fila del diccionario: variable, unidad, tipo, fuente, paquete, periodo, territorios. */
export function filaDiccionario(indice: Indice, v: Variable): (string | number)[] {
  return [v.n, v.u, TIPO_CORTO[v.tipo] ?? v.tipo, v.i, `${v.e}@${indice.estudios[v.e]?.version ?? ''}`, v.per ? `${v.per[0]} a ${v.per[1]}` : '', v.r.length]
}

/** El diccionario filtrado por texto, tema, unidad y tipo. */
export function filtrarDiccionario(indice: Indice, f: { q?: string; t?: string; u?: string; tipo?: string; i?: string }): Variable[] {
  const q = norm(f.q ?? '').trim()
  return indice.variables
    .filter((v) => (!q || norm([v, ...(v.tambien ?? [])].map((x) => `${x.n} ${x.u} ${x.i} ${x.e}`).join(' ')).includes(q)) && (!f.t || v.t === f.t) && (!f.u || v.u === f.u) && (!f.tipo || v.tipo === f.tipo) && (!f.i || v.i === f.i))
    .sort((a, b) => a.n.localeCompare(b.n, 'es') || a.e.localeCompare(b.e))
}

/** Las unidades de medida con cuántas variables usa cada una. */
export function unidades(indice: Indice): [string, number][] {
  const c = new Map<string, number>()
  for (const v of indice.variables) c.set(v.u, (c.get(v.u) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
}

/** Lo declarado sobre cambios, dicho en una línea. */
export function textoCambios(cam?: [number, number, number, number, number]): string {
  if (!cam) return ''
  const partes = []
  if (cam[0]) partes.push(`${cam[0]} nota${cam[0] > 1 ? 's' : ''} de comparabilidad`)
  if (cam[1]) partes.push('empalme de series')
  if (cam[2]) partes.push('revisiones de la fuente')
  if (cam[3]) partes.push('año en curso al corte')
  if (cam[4]) partes.push('estado de la serie declarado')
  return partes.join(' · ')
}

/** Las variables con faltantes, de más a menos huecos. */
export const conFaltantes = (indice: Indice, tema?: string): Variable[] =>
  indice.variables.filter((v) => v.fal && (!tema || v.t === tema)).sort((a, b) => (b.fal ?? 0) - (a.fal ?? 0) || a.n.localeCompare(b.n, 'es'))

/** Las variables con cambios declarados, primero las que más declaran. */
export const conCambios = (indice: Indice, tema?: string): Variable[] =>
  indice.variables.filter((v) => v.cam && (!tema || v.t === tema)).sort((a, b) => (b.cam ?? []).reduce((x, y) => x + y, 0) - (a.cam ?? []).reduce((x, y) => x + y, 0) || a.n.localeCompare(b.n, 'es'))

/** Los grupos de duplicados con sus variables resueltas (las del tema, si se filtra). */
export function gruposDuplicados(indice: Indice, tema?: string): (GrupoDuplicado & { variables: Variable[] })[] {
  const por = new Map(indice.variables.map((v) => [v.k, v]))
  return (indice.duplicados ?? [])
    .map((g) => ({ ...g, variables: g.vs.map((k) => por.get(k)).filter((v): v is Variable => !!v) }))
    .filter((g) => g.variables.length >= 2 && (!tema || g.variables.some((v) => v.t === tema)))
    .sort((a, b) => Number(b.misma_unidad) - Number(a.misma_unidad) || a.n.localeCompare(b.n, 'es'))
}

/** La cobertura por año de una curva: el conjunto de años con dato. */
export function aniosConDato(periodos: string[]): Set<number> {
  const s = new Set<number>()
  for (const p of periodos) { const a = anioDe(p); if (a !== null) s.add(a) }
  return s
}
