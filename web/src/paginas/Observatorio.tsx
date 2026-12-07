/**
 * OBSERVATORIO DE DATOS — una pantalla del anfitrión, no una página dentro de un marco (rediseño del 2026-10-27; Edison:
 * «el observatorio debe integrarse bien con Qillqa, visual y funcionalmente»). Antes, datafw armaba una página de 35 MB
 * con el tema del anfitrión y aquí se mostraba en un marco: se sentía otro sitio. Ahora datafw solo entrega los DATOS
 * (`tools/observatorio_datos.py`: un índice y un archivo por tema, que se piden al abrirlo) y esta pantalla los dibuja con
 * los componentes, la letra, el modo claro u oscuro y los avisos del anfitrión.
 *
 * Todo el estado vive en la dirección, así que «Atrás» recorre lo navegado y un enlace copiado abre la misma vista:
 *
 *   /observatorio                                    Inicio
 *   /observatorio?vista=explorar&tema=salud          una categoría (el filtro de Explorar)
 *   /observatorio?vista=explorar&q=anemia            todas las variables, con filtros
 *   /observatorio?vista=variable&v=…&t=05,00&ver=ranking&anio=2024   la ficha de una variable
 *   /observatorio?vista=comparar[&modo=variables|relacion]           comparar
 *   /observatorio?vista=territorial&sec=cifras&t=05  el perfil de un territorio (antes `vista=territorios`)
 *   /observatorio?vista=fuentes | metodo | coleccion
 *   /observatorio?vista=laboratorio&sec=mapa|series|distribucion|tabla|correlacion   el laboratorio de evidencia (2026-10-31)
 *   /observatorio?vista=gestion&sec=fuentes|catalogo|pipeline|paquetes|metodos|calidad|tareas   manejar datafw (2026-11-17, solo el administrador)
 *
 * Los enlaces de la página anterior siguen sirviendo: `?vista=catalogo` es Explorar, `?ir=tema-x` la categoría y
 * `?ir=ind-<estudio>--<id>` la ficha de la variable con ese territorio.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Alert, Box, CircularProgress, Snackbar, Typography } from '@mui/material'
import { BarraModulo, Marco } from '@qillqa/tiqsi'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { PERU, ponerAlDia, traerEstado, traerIndice, type Indice, type Variable } from '../componentes/observatorio/datos'
import { EVENTO_AVISO } from '../componentes/observatorio/acciones'
import {
  Buscador, Coleccion, Comparar, Explorar, Fuentes, SelectorTerritorio,
  VariableVista, type Contexto, type Ir,
} from '../componentes/observatorio/vistas'
import Laboratorio from '../componentes/observatorio/laboratorio'
import Macro from '../componentes/observatorio/macrovista'
import Fiscal from '../componentes/observatorio/fiscalvista'
import Territorial from '../componentes/observatorio/territorialvista'
import Gestion from '../componentes/observatorio/gestionvista'

const CLAVE_TERRITORIO = 'qhawana_territorio'

function territorioGuardado(): string {
  try {
    return localStorage.getItem(CLAVE_TERRITORIO) || PERU
  } catch {
    return PERU
  }
}

/** Traduce los enlaces de la página anterior (#catalogo, ?ir=ind-…) a la dirección de ahora. */
function traducir(par: URLSearchParams, indice: Indice): URLSearchParams | null {
  const ir = par.get('ir')
  if (ir?.startsWith('tema-')) return new URLSearchParams({ vista: 'explorar', tema: ir.slice(5) })
  if (ir?.startsWith('ind-')) {
    const [estudio, id] = ir.slice(4).split('--')
    const t = (w: Variable) => w.r.find((r) => r[1] === id && (r[5] || w.e) === estudio)?.[0]
      ?? w.tambien?.find((x) => x.e === estudio && x.r.some((r) => r[1] === id))?.r.find((r) => r[1] === id)?.[0]
    const v = indice.variables.find((w) => t(w) !== undefined)
    if (v) {
      return new URLSearchParams({ vista: 'variable', v: v.k, t: t(v) === PERU ? PERU : `${t(v)},${PERU}` })
    }
    return new URLSearchParams({ vista: 'explorar' })
  }
  if (par.get('vista') === 'catalogo') return new URLSearchParams({ vista: 'explorar' })
  return ponerAlDia(par, indice)
}

// Las vistas, dentro de la página (T3 del Taller, 2026-11-29): desde que el Observatorio entró al Taller, la barra de
// arriba es la del Taller y sus vistas se eligen aquí, como hacen las secciones de Yachay. «Gestión de datos» no está:
// es de administración y sigue en el menú.
const VISTAS: { v: string; t: string; titulo: string }[] = [
  { v: 'explorar', t: 'Explorar', titulo: 'Todas las variables, con buscador, categorías y filtros' },
  { v: 'macro', t: 'Macro', titulo: 'Crecimiento, inflación, empleo: tendencia, ciclo y alertas' },
  { v: 'fiscal', t: 'Fiscal', titulo: 'Ingresos, gasto, deuda y costos' },
  { v: 'territorial', t: 'Desarrollo', titulo: 'Un departamento frente al Perú: brechas, mapa, ranking y desigualdad' },
  { v: 'comparar', t: 'Comparar', titulo: 'Territorios, variables o la relación entre dos' },
  { v: 'laboratorio', t: 'Laboratorio', titulo: 'Series con marcas, distribuciones, tabla dinámica y correlaciones' },
  { v: 'coleccion', t: 'Mi colección', titulo: 'Vistas guardadas para presentar o imprimir' },
  { v: 'fuentes', t: 'Fuentes y método', titulo: 'Quién publica los datos y cómo llega una cifra' },
]

export default function Observatorio() {
  const [indice, setIndice] = useState<Indice | null | undefined>(undefined)
  const [parUrl] = useSearchParams()
  // Un enlace con claves de antes se lee ya con las de hoy (sin un paso por «ya no está»); la dirección se corrige después.
  const traducida = useMemo(() => (indice ? traducir(parUrl, indice) : null), [indice, parUrl])
  const par = traducida ?? parUrl
  // Dentro del Taller (2026-11-29) cada herramienta del camino es UNA vista (Macro, Fiscal, Desarrollo): el selector
  // de vistas no se repite aquí. Se mira al entrar; navegar dentro no lo devuelve.
  // El selector de vistas se pinta SOLO cuando nadie más lo pinta (2026-11-29, Edison: «hay duplicidad de botones»): en
  // la página entera las vistas ya están en la barra del módulo; dentro del Taller, una herramienta con su vista
  // (Macro, Fiscal…) no lo necesita, y «Datos y cifras», que abre sin vista, sí.
  const [conSelector] = useState(() => parUrl.get('taller') === '1' && !parUrl.get('vista'))
  const navegar = useNavigate()
  // La dirección del ENRUTADOR, no la del navegador: embebido en el Taller, `window.location` es la del Taller y
  // cambiar de vista sacaba de la herramienta y pintaba el tablero dentro de la ventana (2026-11-30, Edison).
  const lugar = useLocation()
  const [terr, setTerrEstado] = useState(territorioGuardado)
  const [aviso, setAviso] = useState('')
  // Lo que se desplaza es esta caja, no la ventana: al cambiar de vista vuelve arriba.
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    traerEstado()
      .then((e) => (e.datos ? traerIndice(e.generado) : Promise.reject(new Error('sin datos'))))
      .then(setIndice)
      .catch(() => setIndice(null))
  }, [])

  // El aviso breve cuando el anfitrión no tiene el suyo (Qhawana solo).
  useEffect(() => {
    const f = (e: Event) => setAviso(String((e as CustomEvent).detail))
    window.addEventListener(EVENTO_AVISO, f)
    return () => window.removeEventListener(EVENTO_AVISO, f)
  }, [])

  const ir: Ir = useCallback((cambios, opciones = {}) => {
    const actual = new URLSearchParams(lugar.search)
    const nueva = opciones.limpiar ? new URLSearchParams() : actual
    if (opciones.limpiar && !('vista' in cambios) && actual.get('vista')) nueva.set('vista', actual.get('vista') as string)
    for (const [k, v] of Object.entries(cambios)) {
      if (v === undefined || v === '') nueva.delete(k)
      else nueva.set(k, v)
    }
    const q = nueva.toString()
    navegar({ pathname: lugar.pathname, search: q ? `?${q}` : '' }, { replace: !!opciones.reemplazar })
    if (!opciones.reemplazar) caja.current?.scrollTo({ top: 0 })
  }, [navegar, lugar.pathname, lugar.search])

  const setTerr = useCallback((t: string) => {
    setTerrEstado(t)
    try {
      localStorage.setItem(CLAVE_TERRITORIO, t)
    } catch {
      /* sin almacenamiento */
    }
  }, [])

  useEffect(() => {
    if (traducida) navegar({ search: `?${traducida}` }, { replace: true })
  }, [traducida, navegar])

  const vista = par.get('vista') ?? 'inicio'
  const ctx: Contexto | null = useMemo(() => (indice ? { indice, terr, setTerr, ir, par } : null), [indice, terr, setTerr, ir, par])

  let cuerpo: React.ReactNode = null
  if (ctx) {
    cuerpo = {
      // Explorar es la pantalla de entrada: «Inicio» y la vista de una categoría eran sus mismas series con otro
      // formato, y se juntaron con ella (datafw decisiones §8.41).
      inicio: <Explorar {...ctx} />,
      explorar: <Explorar {...ctx} />,
      variable: <VariableVista {...ctx} />,
      comparar: <Comparar {...ctx} />,
      fuentes: <Fuentes {...ctx} />,
      coleccion: <Coleccion {...ctx} />,
      laboratorio: <Laboratorio {...ctx} />,
      macro: <Macro {...ctx} />,
      fiscal: <Fiscal {...ctx} />,
      territorial: <Territorial {...ctx} />,
    }[vista] ?? <Explorar {...ctx} />
  }

  return (
    <Marco modulo="observatorio">
      {indice === undefined && (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', py: 8 }}>
          <CircularProgress size={28} />
        </Box>
      )}
      {/* Manejar datafw (2026-11-17) no necesita el índice: con él se lo genera la primera vez. */}
      {vista === 'gestion' && indice !== undefined && (
        <Box sx={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          <Box sx={{ maxWidth: 1400, mx: 'auto', px: { xs: 1.5, sm: 3 }, py: { xs: 2, sm: 3 }, pb: 8 }}><Gestion ir={ir} par={par} indice={indice} /></Box>
        </Box>
      )}
      {indice === null && vista !== 'gestion' && (
        <Box sx={{ p: { xs: 2, sm: 3 }, maxWidth: 720 }}>
          <Alert severity="info">
            <Typography sx={{ fontWeight: 600, mb: 0.5 }}>El observatorio aún no tiene sus datos en este sistema.</Typography>
            Se generan desde los estudios publicados de datafw con <code>python -m qhawana.generar --aplicar</code>.
          </Alert>
        </Box>
      )}
      {ctx && vista !== 'gestion' && (
        <>
          {/* La barra va en todas las vistas: desde §8.41 la entrada es Explorar, que no trae selector de territorio. */}
          <Box sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', '@media print': { display: 'none' } }}>
            <BarraModulo mb={0}>
              {conSelector && <Segmentado valor={['inicio', 'variable'].includes(vista) ? 'explorar' : vista} opciones={VISTAS}
                alElegir={(v) => ir({ vista: v }, { limpiar: true })} etiqueta="Vistas del Observatorio" />}
              <Buscador indice={ctx.indice} terr={terr} ir={ir} />
              {/* En el celular, las vistas que eligen sus propios territorios no repiten este selector. */}
              <Box sx={{ display: { xs: ['variable', 'comparar', 'territorial'].includes(vista) ? 'none' : 'block', sm: 'block' }, width: { xs: '100%', sm: 'auto' } }}>
                <SelectorTerritorio indice={ctx.indice} valor={terr} alCambiar={setTerr} etiqueta="Mi territorio" ancho={200} />
              </Box>
            </BarraModulo>
          </Box>
          <Box ref={caja} sx={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
            <Box sx={{ maxWidth: 1400, mx: 'auto', px: { xs: 1.5, sm: 3 }, py: { xs: 2, sm: 3 }, pb: 8 }}>{cuerpo}</Box>
          </Box>
        </>
      )}
      <Snackbar open={!!aviso} autoHideDuration={3500} onClose={() => setAviso('')} message={aviso} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Marco>
  )
}
