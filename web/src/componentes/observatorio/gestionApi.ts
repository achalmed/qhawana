/** Las llamadas de la pantalla de gestión a `qhawana/api_datafw.py` (2026-11-17; solo el administrador). */
import { api } from '@qillqa/tiqsi'
import { BASE } from './datos'
import type { Calidad, Catalogo, Conector, Dataset, Escrito, Metodo, Paquete, Respuesta, Resumen, Tarea, Variable } from './gestion'

const G = `${BASE}/gestion`
const consulta = (p: Record<string, string | number | boolean | undefined>) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== '' && v !== false) q.set(k, String(v))
  const t = q.toString()
  return t ? `?${t}` : ''
}

export const resumen = () => api<Resumen>(`${G}/resumen`)
export const conectores = () => api<{ conectores: Conector[] }>(`${G}/conectores`).then((r) => r.conectores)
export const registroConector = (nombre: string) => api<{ texto: string }>(`${G}/registro/${encodeURIComponent(nombre)}`).then((r) => r.texto)
export const catalogo = (p: { q?: string; institucion?: string; frecuencia?: string; desde?: number }) => api<Catalogo>(`${G}/catalogo${consulta({ ...p, limite: 50 })}`)
export const dataset = (id: string) => api<Dataset>(`${G}/dataset${consulta({ id })}`)
export const variables = (q: string) => api<{ variables: Variable[] }>(`${G}/variables${consulta({ q })}`).then((r) => r.variables)
export const paquetes = () => api<{ paquetes: Paquete[] }>(`${G}/paquetes`).then((r) => r.paquetes)
export const metodos = () => api<{ metodos: Metodo[] }>(`${G}/metodos`).then((r) => r.metodos)
export const calidad = (p: { q?: string; institucion?: string; alteradas?: boolean }) => api<Calidad>(`${G}/calidad${consulta(p)}`)
export const tareas = () => api<{ tareas: Tarea[] }>(`${G}/tareas`).then((r) => r.tareas)
export const tarea = (id: string) => api<Tarea>(`${G}/tareas/${encodeURIComponent(id)}`)
export const orden = (accion: string, parametros: Record<string, unknown>, simular: boolean) =>
  api<Respuesta>(`${G}/ordenes`, { method: 'POST', body: JSON.stringify({ accion, parametros, simular }) })
export const escritos = (paquete: string) => api<{ hay: boolean; escritos: Escrito[] }>(`${G}/escritos${consulta({ paquete })}`)
