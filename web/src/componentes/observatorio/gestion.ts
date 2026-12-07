/**
 * MANEJAR DATAFW (2026-11-17, `docs/manejar-datafw.md`): lo PURO de la pantalla de gestión (sin React ni la API, para que
 * `node --test` lo cargue): los tipos que entrega `qhawana/api_datafw.py`, cómo se nombra cada estado y cada fecha, qué receta
 * de adquisición tiene cada conector y en qué paso está una orden (simular → leer → aplicar).
 */

export type Seccion = 'fuentes' | 'catalogo' | 'pipeline' | 'paquetes' | 'definiciones' | 'metodos' | 'calidad' | 'tareas'
export const SECCIONES: { k: Seccion; n: string; ayuda: string }[] = [
  { k: 'fuentes', n: 'Fuentes', ayuda: 'Los conectores, su estado y su última adquisición' },
  { k: 'catalogo', n: 'Catálogo', ayuda: 'Las series y variables descargadas, con su procedencia' },
  { k: 'pipeline', n: 'Fases', ayuda: 'El pipeline por fases: estado, lanzar una fase y su registro' },
  { k: 'paquetes', n: 'Paquetes', ayuda: 'Los paquetes de resultados: sus filtros, versionar, verificar y llevarlos a un escrito' },
  // la sección «Datos» se juntó aquí el 2026-11-24 (datafw decisiones §8.46): repetía lo que esta pantalla ya hacía
  { k: 'definiciones', n: 'Definiciones', ayuda: 'Hasta cuatro variables lado a lado: unidad, método, universo y su cobertura año por año' },
  { k: 'metodos', n: 'Métodos', ayuda: 'Los métodos de datafw con su fundamento y su límite' },
  { k: 'calidad', n: 'Calidad', ayuda: 'Del acervo: revisiones, corte y huecos de cada serie. De lo publicado: faltantes, duplicados y cambios' },
  { k: 'tareas', n: 'Tareas', ayuda: 'Lo que se lanzó desde aquí, con su registro' },
]
export const seccionDe = (v: string | null): Seccion => (SECCIONES.some((s) => s.k === v) ? (v as Seccion) : 'fuentes')

export interface FichaFuente { id: string; name?: string; short_name?: string; url?: string; estado_fuente?: string; verificado_el?: string; topics?: string[]; ambito: string; update_frequency?: string }
export interface Conector {
  conector: string; familia: 'bcrp' | 'inei' | 'sdmx' | 'masivo' | 'propio'; fuentes: FichaFuente[]; nombre: string; estado: string
  verificado_el: string | null; datasets: number; errores: number; ultima: string | null; registro: string | null
}
export interface FilaCatalogo { dataset_id: string; institution: string; dataset_name: string; frequency: string | null; period: string | null; original_format: string | null; n_obs: number | null; version: number | null; last_download: string | null; status: string | null; file_size: number | null }
export interface Cuenta { valor: string; n: number }
export interface Catalogo { total: number; filas: FilaCatalogo[]; instituciones: Cuenta[]; frecuencias: Cuenta[] }
export interface Fase { fase: string; nombre: string; carpeta: string; hecha: boolean; fecha: string | null; avisos?: number; tablas?: number; variables?: number; etiquetadas?: number; al_dia?: boolean }
export interface Revision { de_version: number; a_version: number; de_bajado: string; a_bajado: string; n_comunes: number; ampliado: number; alterado: number; completado: number; eliminado: number; veredicto: string; registrado_el: string }
export interface Dataset {
  dataset: FilaCatalogo & { api_url?: string; file_path?: string; sha256?: string; first_download?: string }
  alias: string[]; descargas: { fecha: string; resultado: string; n_obs: number | null; bytes: number | null; url: string | null; detalle: string | null }[]
  almacen: { nombre: string; version: number; cubre_desde: string | null; cubre_hasta: string | null; bajado: string | null }[]
  revisiones: Revision[]; fases: Fase[]; procedencia: { url: string; fecha: string; version: string; sha256: string; licencia: string } | null
  variables: { tabla: string; variable: string; etiqueta: string }[]; ruta: string
}
export interface Variable { dataset_id: string; tabla: string; variable: string; etiqueta: string }
export interface Paquete {
  estudio: string; versiones: string[]; ultima: string | null; titulo: string; fecha: string | null; firma: string | null; autor: string | null
  contiene: Record<'indicadores' | 'figuras' | 'tablas' | 'mapas' | 'modelos', number>; avisos: number; insumos: string[]; n_insumos: number; paquete: string | null
}
export interface Metodo { area: string; modulo: string; nombre: string; descripcion: string; secciones: Partial<Record<'Objetivo' | 'Método' | 'Fundamento' | 'Alternativa' | 'Límite', string>> }
export interface FilaCalidad extends FilaCatalogo { revisiones: number; alteradas: number; ampliadas: number; ultima_revision: string | null; veredicto: string | null; cubre_desde: string | null; cubre_hasta: string | null; version_almacen: number | null }
export interface Calidad { filas: FilaCalidad[]; resumen: { con_revisiones: number; alteradas: number; ultima: string | null; con_error: number } }
export interface Resumen { datafw: string; disco: { montado: boolean; enlace: boolean; destino: string }; python: string; error_python: string; corriendo: Tarea[]; registros: boolean }
export interface Tarea {
  id: string; tipo: string; titulo: string; orden: string[]; escribe: boolean; simula: boolean; estado: 'corriendo' | 'listo' | 'error' | 'interrumpida'
  inicio: string; fin?: string; codigo?: number | null; por?: string; salida?: string; error?: string; accion?: string; parametros?: Record<string, unknown>
}
export type Respuesta = (Tarea & { modo: 'simulacion' | 'real' | 'lectura' }) | { modo: 'plan'; titulo: string; plan: string; orden: string[]; autoriza: string; estado: 'listo'; simula: true }
export interface Escrito { ref: string; titulo: string; tipo: string; tipo_nombre: string; creado: string; visibilidad: string; edita: boolean; ruta: string }

/** El estado de una ficha de fuente, para leer. */
export const ESTADO_FUENTE: Record<string, string> = {
  verificado: 'Verificada', por_verificar: 'Por verificar', roto: 'Rota', bloqueado: 'Bloqueada', sin_ficha: 'Sin ficha',
}
/** Cómo se adquiere con cada familia de conector (la receta de la pantalla). */
export const RECETA: Record<Conector['familia'], string> = {
  bcrp: 'Series del BCRP por su código', sdmx: 'Un flujo de datos SDMX con su clave', masivo: 'Sus datasets, todos o los elegidos',
  inei: 'Con la actualización general', propio: 'Con la actualización general',
}
export const conReceta = (f: Conector['familia']) => f === 'bcrp' || f === 'sdmx' || f === 'masivo'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
/** «2026-10-26T22:31:38» → «26 oct 2026, 22:31»; «2026-10-26» → «26 oct 2026». */
export function fecha(iso: string | null | undefined): string {
  if (!iso) return 'nunca'
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/)
  if (!m) return iso
  const dia = `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}`
  return m[4] ? `${dia}, ${m[4]}:${m[5]}` : dia
}

/** Cuánto hace, en días enteros, desde una fecha (para «hace 21 días»); null sin fecha. */
export function diasDesde(iso: string | null | undefined, hoy: Date = new Date()): number | null {
  if (!iso) return null
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((hoy.getTime() - t) / 86_400_000))
}
export function hace(iso: string | null | undefined, hoy?: Date): string {
  const d = diasDesde(iso, hoy)
  return d === null ? 'nunca' : d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`
}

/** Un número entero como se lee en español (espacio fino de millar). */
export const entero = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('en-US').replace(/,/g, ' '))

/** «1 indicador», «3 indicadores» (el plural en -es o -s lo da quien llama). */
export const cuantos = (n: number, uno: string, varios: string) => `${entero(n)} ${n === 1 ? uno : varios}`

/** Bytes legibles. */
export function peso(b: number | null | undefined): string {
  if (b == null) return '—'
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0, v = b
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++ }
  return `${i ? v.toFixed(v < 10 ? 1 : 0).replace('.', ',') : v} ${u[i]}`
}

/** El veredicto de una revisión, para leer. */
export const VEREDICTO: Record<string, string> = {
  AMPLIADO: 'Ampliada (periodos nuevos)', ALTERADO: 'Alterada (cambió un valor ya publicado)', COMPLETADO: 'Completada',
  IGUAL: 'Sin cambios', RECORTADO: 'Recortada',
}

/** El paso de una orden en el diálogo: qué toca mostrar y qué botón. */
export type Paso = 'simulando' | 'leer' | 'fallo_simulacion' | 'aplicando' | 'hecho' | 'fallo' | 'leyendo' | 'leido'
export function pasoDe(sim: Respuesta | null, real: Tarea | null, soloLee: boolean): Paso {
  if (soloLee) return !sim ? 'leyendo' : sim.estado === 'corriendo' ? 'leyendo' : 'leido'
  if (real) return real.estado === 'corriendo' ? 'aplicando' : real.estado === 'listo' ? 'hecho' : 'fallo'
  if (!sim || sim.estado === 'corriendo') return 'simulando'
  return sim.estado === 'listo' ? 'leer' : 'fallo_simulacion'
}

/** La línea de la orden como se vería en una terminal (sin la ruta del intérprete). */
export function lineaOrden(orden: string[]): string {
  const [primero, ...resto] = orden
  const corto = /python[\d.]*$/.test(primero ?? '') ? 'python3' : primero
  return [corto, ...resto].map((a) => (/[\s,;'"]/.test(a) ? `'${a}'` : a)).join(' ')
}

/** Los códigos de serie del BCRP escritos por la persona (separados por coma o espacio), sin repetir y en mayúscula. */
export function seriesDe(texto: string): string[] {
  return [...new Set(texto.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))]
}
export const serieValida = (s: string) => /^[A-Z]{2}\d{5}[A-Z]{2}$/.test(s)

/** Las líneas del registro de datafw que dicen un error o un aviso (para resaltarlas). */
export function lineasDestacadas(salida: string): { error: number; aviso: number } {
  let error = 0, aviso = 0
  for (const l of salida.split('\n')) {
    if (/\[(ERROR|FALLO)\s*\]|Traceback|Error:/i.test(l)) error++
    // Solo la etiqueta de datafw: «con avisos: 0» o «0 aviso(s)» no son avisos.
    else if (/\[(AVISO|ATENCION|ATENCIÓN)\s*\]/i.test(l)) aviso++
  }
  return { error, aviso }
}

/** Las once fases del pipeline de datafw, con lo que hace cada una. Se explican en «Fuentes y método» (la pantalla
 *  pública) y se operan en «Gestión de datos › Fases»: una sola lista para los dos (datafw decisiones §8.41). */
export const FASES: { n: string; nombre: string; que: string; estado?: string }[] = [
  { n: '01', nombre: 'Adquisición', que: 'Bajar el original a data/raw/ y registrarlo en el catálogo (en Fuentes).' },
  { n: '02', nombre: 'Auditoría', que: 'Leer el original: tablas, avisos, diseño muestral. No lo cambia.', estado: 'audit' },
  { n: '03', nombre: 'Metadatos', que: 'El diccionario de variables y sus etiquetas, y el índice de búsqueda.' },
  { n: '04', nombre: 'Limpieza', que: 'Una capa limpia según su spec (specs/clean/), decidida por una persona.', estado: 'clean' },
  { n: '05', nombre: 'Territorio', que: 'Armonizar el ubigeo y el código de departamento.', estado: 'harmonize' },
  { n: '06', nombre: 'Transformación', que: 'Las variables derivadas de su spec (specs/transform/).', estado: 'transform' },
  { n: '07–08', nombre: 'Exploración y diagnóstico', que: 'Describir, correlacionar, probar supuestos (con su peso).' },
  { n: '09', nombre: 'Integración', que: 'Apilar, unir y agregar con su justificación.', estado: 'integrate' },
  { n: '10–11', nombre: 'Modelamiento y robustez', que: 'Estimar con su especificación y probarla.', estado: 'modelo' },
]
