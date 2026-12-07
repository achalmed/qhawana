/**
 * MI COLECCIÓN del Observatorio, lo puro (2026-11-10; fase 7 del plan de los filtros): las vistas guardadas con el marcador de cada
 * gráfico, para ordenarlas, presentarlas o imprimirlas juntas. Antes vivían solo en el navegador (`localStorage`); ahora,
 * con el anfitrión, son CONSULTAS GUARDADAS de la cuenta (servicios `consultas.*`, vista `observatorio_coleccion`, solo
 * para quien las guarda), así que se ven en el celular y en la laptop.
 *
 * Una consulta guardada lleva una selección de facetas, no una dirección; cada vista se guarda así (lo acepta
 * `limpiar_seleccion` del anfitrión): `{consulta: {valores: [«vista=variable&v=…»]}, puesto: {min: 3}, fecha: {desde: «2026-11-10»}}`.
 *
 * La primera vez que se abre el Observatorio con el anfitrión en un navegador, lo que este tenía se sube a la cuenta que lo
 * abre (sin repetir lo que ya está) y se marca como subido; lo del navegador no se borra. Sin el anfitrión (Qhawana solo) o si la cuenta no
 * puede guardar (invitado), todo sigue en el navegador, como antes.
 */
import type { ConsultaGuardada, Seleccion } from '@qillqa/tiqsi'

export interface Guardado {
  id: string
  titulo: string
  consulta: string
  fecha: string
}

export const VISTA_COLECCION = 'observatorio_coleccion'

// ── lo puro: una vista guardada ⇄ una consulta del anfitrión ───────────────

export function aSeleccion(g: Pick<Guardado, 'consulta' | 'fecha'>, puesto: number): Seleccion {
  return { consulta: { valores: [g.consulta] }, puesto: { min: puesto }, fecha: { desde: g.fecha } }
}

/** Las consultas del anfitrión como vistas de la colección, en su orden (por puesto y, a igualdad, por id). */
export function deConsultas(lista: ConsultaGuardada[]): Guardado[] {
  return lista
    .map((c) => ({ c, consulta: c.seleccion?.consulta?.valores?.[0] ?? '', puesto: Number(c.seleccion?.puesto?.min ?? 0) }))
    .filter((x) => x.consulta)
    .sort((a, b) => a.puesto - b.puesto || a.c.id - b.c.id)
    .map(({ c, consulta }) => ({ id: String(c.id), titulo: c.nombre, consulta, fecha: c.seleccion?.fecha?.desde ?? '' }))
}

/** Lo del navegador que aún no está en el servidor (por su consulta), para subirlo una sola vez. */
export function faltanEnServidor(locales: Guardado[], servidor: Guardado[]): Guardado[] {
  const hay = new Set(servidor.map((g) => g.consulta))
  const vistos = new Set<string>()
  return locales.filter((g) => g.consulta && !hay.has(g.consulta) && !vistos.has(g.consulta) && vistos.add(g.consulta))
}
