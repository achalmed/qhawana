/**
 * MI COLECCIÓN del Observatorio, dónde vive (2026-11-10; fase 7 del plan de los filtros): con el anfitrión, en sus consultas
 * guardadas (servicios `consultas.*`); sin él o si la cuenta no puede guardar, en el navegador, como antes. Lo puro (la
 * forma de cada vista guardada como consulta) está en coleccion.ts, con pruebas.
 */
import { useCallback, useEffect, useState } from 'react'
import { servicio, type ConsultaGuardada, type Seleccion } from '@qillqa/tiqsi'
import { VISTA_COLECCION, aSeleccion, deConsultas, faltanEnServidor, type Guardado } from './coleccion'

export type { Guardado }
export const EVENTO_COLECCION = 'qhawana:coleccion'
const CLAVE_LOCAL = 'qhawana_coleccion'
const CLAVE_SUBIDA = 'qhawana_coleccion_subida'

type Listar = (vista: string) => Promise<{ consultas: ConsultaGuardada[] }>
type Guardar = (c: { id?: number; vista: string; nombre: string; seleccion: Seleccion; compartido: boolean }) => Promise<ConsultaGuardada>
type Quitar = (id: number) => Promise<unknown>

// ── el navegador ────────────────────────────────────────────────────────────

function leerLocal(): Guardado[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function guardarLocal(lista: Guardado[]) {
  try {
    localStorage.setItem(CLAVE_LOCAL, JSON.stringify(lista))
  } catch {
    /* sin almacenamiento */
  }
}

function marca(clave: string, valor?: string): string | null {
  try {
    if (valor !== undefined) localStorage.setItem(clave, valor)
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

// ── dónde vive: el servidor si el anfitrión lo ofrece ───────────────────────

let enNavegador = false   // la cuenta no puede guardar en el servidor (invitado): se sigue como antes
let subiendo: Promise<void> | null = null

function delServidor(): { listar: Listar; guardar: Guardar; quitar: Quitar } | null {
  if (enNavegador) return null
  const listar = servicio<Listar>('consultas.listar'), guardar = servicio<Guardar>('consultas.guardar'), quitar = servicio<Quitar>('consultas.quitar')
  return listar && guardar && quitar ? { listar, guardar, quitar } : null
}

/** La fecha de hoy en la hora de quien guarda (con toISOString, a las 21 h de Lima ya era mañana). */
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const avisarCambio = () => window.dispatchEvent(new Event(EVENTO_COLECCION))

async function listarServidor(s: NonNullable<ReturnType<typeof delServidor>>): Promise<Guardado[]> {
  return deConsultas((await s.listar(VISTA_COLECCION)).consultas)
}

/** Sube una vez lo que este navegador tenía. Si la cuenta no puede guardar, la colección se queda en el navegador. */
function subirLoLocal(s: NonNullable<ReturnType<typeof delServidor>>): Promise<void> {
  if (marca(CLAVE_SUBIDA) === '1') return Promise.resolve()
  subiendo ??= (async () => {
    const locales = leerLocal()
    if (locales.length) {
      const servidor = await listarServidor(s)
      const faltan = faltanEnServidor(locales, servidor)
      let puesto = servidor.length
      for (const g of faltan) {
        await s.guardar({ vista: VISTA_COLECCION, nombre: g.titulo || 'Vista guardada', seleccion: aSeleccion(g, ++puesto), compartido: false })
      }
    }
    marca(CLAVE_SUBIDA, '1')
  })().catch(() => { enNavegador = true }).finally(() => { subiendo = null })
  return subiendo
}

export async function leerColeccion(): Promise<Guardado[]> {
  const s = delServidor()
  if (!s) return leerLocal()
  await subirLoLocal(s)
  const s2 = delServidor()
  if (!s2) return leerLocal()
  return listarServidor(s2)
}

/** Guarda una vista al final. Devuelve el texto del aviso. */
export async function agregarAColeccion(titulo: string, consulta: string): Promise<string> {
  const lista = await leerColeccion()
  if (lista.some((g) => g.consulta === consulta)) return 'Esta vista ya está en Mi colección.'
  const g: Guardado = { id: `${Date.now()}`, titulo, consulta, fecha: hoy() }
  const s = delServidor()
  if (s) await s.guardar({ vista: VISTA_COLECCION, nombre: titulo || 'Vista guardada', seleccion: aSeleccion(g, lista.length + 1), compartido: false })
  else guardarLocal([...lista, g])
  avisarCambio()
  return 'Guardado en Mi colección.'
}

export async function quitarDeColeccion(lista: Guardado[], id: string): Promise<void> {
  const s = delServidor()
  if (s) await s.quitar(Number(id))
  else guardarLocal(lista.filter((g) => g.id !== id))
  avisarCambio()
}

/** Sube la vista `i` un puesto (la cambia con la de arriba). */
export async function subirEnColeccion(lista: Guardado[], i: number): Promise<void> {
  if (i <= 0 || i >= lista.length) return
  const n = [...lista]
  ;[n[i - 1], n[i]] = [n[i], n[i - 1]]
  const s = delServidor()
  if (s) {
    // Se renumeran todas: así, dos con el mismo puesto (subidas a la vez desde dos aparatos) quedan en orden.
    for (const [k, g] of n.entries()) {
      await s.guardar({ id: Number(g.id), vista: VISTA_COLECCION, nombre: g.titulo, seleccion: aSeleccion(g, k + 1), compartido: false })
    }
  } else guardarLocal(n)
  avisarCambio()
}

/** La colección, al día con cada cambio (de esta pestaña). `null` mientras llega. */
export function useColeccion(): { lista: Guardado[] | null; recargar: () => void } {
  const [lista, setLista] = useState<Guardado[] | null>(null)
  const recargar = useCallback(() => { leerColeccion().then(setLista).catch(() => setLista(leerLocal())) }, [])
  useEffect(() => {
    recargar()
    window.addEventListener(EVENTO_COLECCION, recargar)
    return () => window.removeEventListener(EVENTO_COLECCION, recargar)
  }, [recargar])
  return { lista, recargar }
}
