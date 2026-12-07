/**
 * LOS FILTROS DEL OBSERVATORIO con el panel común de Tiqsi (2026-11-10; fase 7 del plan de los filtros que aprobó Edison).
 * Puro: cada variable, cada paquete de datafw y cada función del gasto como un registro del motor de facetas, las facetas
 * de cada pantalla y la selección en la dirección (`&f=`). Reemplaza las cuatro barras de un solo valor (Explorar, Paquetes,
 * Diccionario y el gasto por función), que filtraban a mano y contaban sin mirar los demás filtros.
 *  - O dentro de un filtro (varios temas o fuentes a la vez) e Y entre filtros; cada conteo aplica los demás filtros.
 *  - Los territorios de una variable son una LISTA: «Ayacucho O Cusco» deja las que tienen dato de alguno.
 *  - El periodo, en dos rangos (primer y último año con dato: «actualizadas desde 2024», «empiezan antes de 2005»); la
 *    cifra, en un rango sobre la que se muestra (la del territorio de trabajo o, si no la tiene, la del Perú: `valorIndice`).
 *  - Lo vacío es «(sin dato)», no 0: 86 variables no declaran frecuencia.
 * Lo que el Observatorio no tiene no se inventa: todo sale del índice que exporta datafw. Pruebas: web/pruebas/facetas.test.ts.
 */
import type { Faceta, Registro, Seleccion } from '@qillqa/tiqsi'
import { anioDe, valorIndice, type Estudio, type Indice, type Variable } from './datos.ts'

/** El nombre corto de cada pantalla para las consultas guardadas del anfitrión (servicios `consultas.*`). */
export const VISTAS = {
  explorar: 'observatorio_explorar',
  // el diccionario se juntó con Explorar el 2026-11-24 (datafw §8.38); la clave queda por las consultas que
  // alguien guardó con ella en el anfitrión
  diccionario: 'observatorio_diccionario',
  paquetes: 'observatorio_paquetes',
  gasto: 'observatorio_gasto_funcion',
} as const

export const TIPO_CIFRA: Record<string, string> = { dato: 'Dato', calculo: 'Cálculo', estimacion: 'Estimación', prensa: 'Prensa', verificar: 'Por verificar' }
const ORDEN_FRECUENCIA = ['Diaria', 'Mensual', 'Trimestral', 'Anual']
const mayuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : '')

function anios(per?: [string, string] | null): [number | null, number | null] {
  return per ? [anioDe(per[0]), anioDe(per[1])] : [null, null]
}

/** Los nombres de los territorios en el orden del índice (Perú, departamentos, Lima, áreas…); lo que no está, fuera. */
export function nombresTerritorio(indice: Indice): Map<string, string> {
  return new Map(indice.territorios.map((t) => [t.k, t.n]))
}

// ── las variables (Explorar y Diccionario) ──────────────────────────────────

/** Una variable como registro: su ficha, sus territorios (lista), su periodo y la cifra que se muestra en `terr`. */
export function registroDeVariable(indice: Indice, v: Variable, terr: string, nombres = nombresTerritorio(indice), titulos = titulosDeTemas(indice)): Registro {
  const [primer, ultimo] = anios(v.per)
  const val = valorIndice(v, terr)
  return {
    id: v.k,
    tema: titulos.get(v.t) ?? v.t,
    // la institución con su nombre canónico: «INEI», «INEI-ENAPRES» e «Instituto Nacional de Estadística e
    // Informática» eran tres fuentes distintas en el filtro (datafw §8.36)
    fuente: v.ic ?? v.i,
    // dónde la pone ella: el sistema o la sección con que publica, y la rama entera
    sistema: v.ofi && v.ofi.length > 1 ? v.ofi[1] : 'Sin orden declarado en la fuente',
    rama: v.ofi && v.ofi.length > 1 ? v.ofi.slice(1).join(' › ') : 'Sin orden declarado en la fuente',
    frecuencia: mayuscula(v.f),
    unidad: v.u,
    tipo: TIPO_CIFRA[v.tipo] ?? mayuscula(v.tipo),
    paquete: Array.from(new Set([v, ...(v.tambien ?? [])].map((x) => indice.estudios[x.e]?.titulo ?? x.e))),
    territorio: v.r.map((r) => nombres.get(r[0])).filter((n): n is string => !!n),
    primer, ultimo,
    valor: val && Number.isFinite(val.v) ? val.v : null,
    faltantes: v.fal ? 'Con periodos faltantes' : 'Sin faltantes detectados',
    duplicada: v.dup || v.tambien?.some((x) => x.e !== v.e) ? 'En más de un paquete' : 'En un solo paquete',
    cambios: v.cam ? 'Con cambios declarados' : 'Sin cambios declarados',
  }
}

export const titulosDeTemas = (indice: Indice) => new Map(indice.temas.map((t) => [t.k, t.n]))

/** Las ramas del orden de la fuente como opciones, en el orden del índice (el de cada portal), sin repetir.
 *  `hasta` recorta la ruta: 1 deja la sección o el sistema; sin él, la rama entera. */
export function ramasOrdenadas(indice: Indice, hasta?: number): string[] {
  const vistas: string[] = []
  for (const r of indice.ordenes ?? []) {
    const partes = hasta === undefined ? r.ruta.slice(1) : r.ruta.slice(1, 1 + hasta)
    const n = partes.join(' › ')
    if (n && !vistas.includes(n)) vistas.push(n)
  }
  vistas.push('Sin orden declarado en la fuente')
  return vistas
}

/** Las facetas de una lista de variables. `diccionario` suma el paquete y la calidad (lo que el laboratorio de datos mira). */
export function facetasVariables(indice: Indice, terr: string, diccionario = false): Faceta[] {
  const nombreTerr = nombresTerritorio(indice).get(terr) ?? 'Perú'
  const f: Faceta[] = [
    { clave: 'tema', etiqueta: 'Categoría', tipo: 'categoria', grupo: 'La variable', orden: indice.temas.map((t) => t.n) },
    { clave: 'fuente', etiqueta: 'Fuente', tipo: 'categoria', grupo: 'La variable' },
    // el orden de la propia institución, en SU orden (no alfabético): así se busca aquí como se busca en su portal
    { clave: 'sistema', etiqueta: 'Dónde lo publica la fuente', tipo: 'categoria', grupo: 'La variable', padre: 'fuente',
      orden: ramasOrdenadas(indice, 1), fuente: 'la sección o el sistema con que la institución publica el dato (BCRPData, Microdatos del INEI, Consulta Amigable…)' },
    { clave: 'rama', etiqueta: 'Rama de la fuente', tipo: 'categoria', grupo: 'La variable', padre: 'sistema',
      orden: ramasOrdenadas(indice), fuente: 'la ruta completa con que su institución la publica' },
    { clave: 'frecuencia', etiqueta: 'Frecuencia', tipo: 'categoria', grupo: 'La variable', orden: ORDEN_FRECUENCIA },
    { clave: 'unidad', etiqueta: 'Unidad de medida', tipo: 'categoria', grupo: 'La variable' },
    { clave: 'tipo', etiqueta: 'Clase de cifra', tipo: 'categoria', grupo: 'La variable', orden: Object.values(TIPO_CIFRA) },
  ]
  if (diccionario) f.push({ clave: 'paquete', etiqueta: 'Paquete de datafw', tipo: 'categoria', grupo: 'La variable' })
  f.push(
    { clave: 'territorio', etiqueta: 'Con datos de', tipo: 'categoria', grupo: 'Territorio', orden: indice.territorios.map((t) => t.n) },
    { clave: 'primer', etiqueta: 'Primer año con dato', tipo: 'rango', grupo: 'Periodo', formato: 'numero' },
    { clave: 'ultimo', etiqueta: 'Último año con dato', tipo: 'rango', grupo: 'Periodo', formato: 'numero' },
    { clave: 'valor', etiqueta: `Última cifra (${nombreTerr})`, tipo: 'rango', grupo: 'Cifra', formato: 'numero',
      fuente: `la que muestra la tarjeta: la de ${nombreTerr} o, si no la tiene, la del Perú; en la unidad de cada variable` },
  )
  if (diccionario) f.push(
    { clave: 'faltantes', etiqueta: 'Faltantes', tipo: 'categoria', grupo: 'Calidad (datafw)', fuente: 'lo que datafw detectó al exportar' },
    { clave: 'duplicada', etiqueta: 'Duplicados', tipo: 'categoria', grupo: 'Calidad (datafw)' },
    { clave: 'cambios', etiqueta: 'Cambios metodológicos', tipo: 'categoria', grupo: 'Calidad (datafw)' },
  )
  return f
}

// ── los paquetes (el catálogo del laboratorio de datos) ─────────────────────

/** Los territorios con dato de cada paquete, de una pasada por el índice. */
export function territoriosPorPaquete(indice: Indice): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>()
  for (const v of indice.variables) {
    for (const x of [v, ...(v.tambien ?? [])]) {
      if (!m.has(x.e)) m.set(x.e, new Set())
      for (const r of x.r) m.get(x.e)!.add(r[0])
    }
  }
  return m
}

export function registroDePaquete(indice: Indice, slug: string, e: Estudio, territorios: Set<string> | undefined,
  nombres = nombresTerritorio(indice), titulos = titulosDeTemas(indice)): Registro {
  const [primer, ultimo] = anios(e.per)
  return {
    id: slug,
    institucion: e.i ?? [],
    tema: (e.temas ?? []).map((t) => titulos.get(t) ?? t),
    territorio: [...(territorios ?? [])].map((k) => nombres.get(k)).filter((n): n is string => !!n),
    frecuencia: (e.fre ?? []).map(mayuscula),
    primer, ultimo,
    variables: e.nv ?? null,
  }
}

export function facetasPaquetes(indice: Indice): Faceta[] {
  return [
    { clave: 'institucion', etiqueta: 'Institución', tipo: 'categoria', grupo: 'El paquete' },
    { clave: 'tema', etiqueta: 'Categoría', tipo: 'categoria', grupo: 'El paquete', orden: indice.temas.map((t) => t.n) },
    { clave: 'frecuencia', etiqueta: 'Frecuencia', tipo: 'categoria', grupo: 'El paquete', orden: ORDEN_FRECUENCIA },
    { clave: 'variables', etiqueta: 'Variables que trae', tipo: 'rango', grupo: 'El paquete', formato: 'numero' },
    { clave: 'territorio', etiqueta: 'Con datos de', tipo: 'categoria', grupo: 'Territorio', orden: indice.territorios.map((t) => t.n) },
    { clave: 'primer', etiqueta: 'Primer año con dato', tipo: 'rango', grupo: 'Periodo', formato: 'numero' },
    { clave: 'ultimo', etiqueta: 'Último año con dato', tipo: 'rango', grupo: 'Periodo', formato: 'numero' },
  ]
}

// ── el gasto por función (laboratorio fiscal) ───────────────────────────────

export interface GastoFuncion { k: string; n: string; dev: number; avance: number | null }

export const registroDeFuncion = (f: GastoFuncion): Registro => ({ id: f.k, funcion: f.n, devengado: f.dev, avance: f.avance })

export const FACETAS_GASTO: Faceta[] = [
  { clave: 'funcion', etiqueta: 'Función', tipo: 'categoria', grupo: 'El gasto' },
  { clave: 'devengado', etiqueta: 'Devengado (millones de S/)', tipo: 'rango', grupo: 'El gasto', formato: 'numero', fuente: 'MEF, SIAF (por datafw)' },
  { clave: 'avance', etiqueta: 'Avance de la ejecución', tipo: 'rango', grupo: 'El gasto', formato: 'porcentaje', fuente: 'devengado sobre PIM' },
]

// ── la selección en la dirección ────────────────────────────────────────────

/** `&f=`: la selección como JSON; vacía, nada (el parámetro se quita). */
export function seleccionAUrl(sel: Seleccion): string | undefined {
  return Object.keys(sel).length ? JSON.stringify(sel) : undefined
}

export function seleccionDeUrl(texto: string | null): Seleccion | null {
  if (texto === null || texto === '') return null
  try {
    const s = JSON.parse(texto) as unknown
    return s && typeof s === 'object' && !Array.isArray(s) ? (s as Seleccion) : null
  } catch {
    return null
  }
}

/** Los parámetros de antes de los filtros comunes (`&tema=`, `&t=`, `&u=`, `&i=`, `&anio=`…), para que un enlace copiado
 *  siga abriendo lo mismo: cada uno se lee como la faceta que lo reemplaza. */
export const PARAMETROS_VIEJOS: Record<'explorar' | 'diccionario' | 'paquetes', string[]> = {
  explorar: ['tema'],
  diccionario: ['t', 'u', 'tipo', 'i'],
  paquetes: ['i', 't', 'terr', 'anio'],
}

export function seleccionDeParametros(pantalla: keyof typeof PARAMETROS_VIEJOS, par: URLSearchParams, indice: Indice, terr: string): Seleccion {
  const titulos = titulosDeTemas(indice)
  const s: Seleccion = {}
  const tema = par.get(pantalla === 'explorar' ? 'tema' : 't')
  if (tema && titulos.has(tema)) s.tema = { valores: [titulos.get(tema)!] }
  if (pantalla === 'diccionario') {
    if (par.get('u') !== null) s.unidad = { valores: [par.get('u') ?? ''] }
    const tipo = par.get('tipo')
    if (tipo && TIPO_CIFRA[tipo]) s.tipo = { valores: [TIPO_CIFRA[tipo]] }
    if (par.get('i')) s.fuente = { valores: [par.get('i')!] }
  }
  if (pantalla === 'paquetes') {
    if (par.get('i')) s.institucion = { valores: [par.get('i')!] }
    const n = nombresTerritorio(indice).get(terr)
    if (par.get('terr') === '1' && n) s.territorio = { valores: [n] }
    const anio = Number(par.get('anio'))
    // «Con datos de 2015» = empieza a más tardar en 2015 y termina desde 2015.
    if (anio) { s.primer = { max: anio }; s.ultimo = { min: anio } }
  }
  return s
}

/** La selección de una pantalla: la de `&f=` o, sin ella, la de los parámetros de antes. */
export function seleccionDe(pantalla: keyof typeof PARAMETROS_VIEJOS, par: URLSearchParams, indice: Indice, terr: string): Seleccion {
  return seleccionDeUrl(par.get('f')) ?? seleccionDeParametros(pantalla, par, indice, terr)
}

/** Los cambios de la dirección al poner una selección: `f` y, fuera, los parámetros viejos que la selección reemplaza. */
export function cambiosDeSeleccion(pantalla: keyof typeof PARAMETROS_VIEJOS, sel: Seleccion): Record<string, string | undefined> {
  return { f: seleccionAUrl(sel), ...Object.fromEntries(PARAMETROS_VIEJOS[pantalla].map((k) => [k, undefined])) }
}
