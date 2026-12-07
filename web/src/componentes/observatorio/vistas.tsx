/**
 * Las VISTAS del Observatorio (rediseño del 2026-10-27). Todas pesan lo mismo: las ocho categorías tienen el mismo
 * tablero; «Territorios» y «Comparar» son formas de presentar, no categorías. Lo técnico (tipos de cifra, precisión,
 * trazabilidad) va en la ficha técnica de cada variable y en «Método».
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Autocomplete, Box, Button, ButtonBase, Card, Chip,
  CircularProgress, Dialog, IconButton, Link, MenuItem, Select, Slider, Tab, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined'
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined'
import CloseIcon from '@mui/icons-material/Close'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { anioDe, buscarVariables, cifra, citaApa, citasApa, consultaApa, curvaDe, departamentosDe, estudioDe, filaDe, GRUPOS, indDe, indDeFila, leerConsulta, norm, otrasPublicaciones, PERU, ponerAlDia, publicada, puntaje, recortar, texto, traerCatalogo, traerTema, transformar, unidadTransformada, valorIndice, type DatosTema, type Indice, type Punto, type Transformacion, type Variable, type Catalogo } from './datos'
import { lecturaRelacion, nombreEn } from './comparar'
import { GraficoDispersion, GraficoLineas, Leyenda, Minigrafico, ajuste, useColores, type Serie } from './graficos'
import { BarraAcciones, avisarBreve, copiarTexto, descargarCsv, type Tabla } from './acciones'
import { quitarDeColeccion, subirEnColeccion, useColeccion } from './coleccionGuardada'
import { enlaceSimulador } from './analisis'
import { FASES } from './gestion'
import { COLUMNAS, filaDiccionario } from './catalogo'
import { partesApa, textoApa } from './apa'
import Explorador, { nombreTerr, type Ajustes, type Presentacion } from './Explorador'
import { ListaCatalogo, filtrarFacetas, type Seleccion } from '@qillqa/tiqsi'
import { VISTAS, cambiosDeSeleccion, facetasVariables, nombresTerritorio, registroDeVariable, seleccionDe, titulosDeTemas } from './facetasObservatorio'
import { BotonFiltros, LineaFiltros } from './filtros'

// ── navegación ─────────────────────────────────────────────────────────────

export type Ir = (cambios: Record<string, string | undefined>, opciones?: { reemplazar?: boolean; limpiar?: boolean }) => void

export interface Contexto {
  indice: Indice
  /** El territorio de trabajo (se recuerda). */
  terr: string
  setTerr: (t: string) => void
  ir: Ir
  par: URLSearchParams
}

/** Los datos de uno o varios temas, cargados al vuelo. */
/** catalogo.json, cuando hace falta (la trazabilidad, 2026-10-31); undefined mientras llega o si datafw no lo exportó. */
export function useCatalogo(version: string): Catalogo | undefined {
  const [c, setC] = useState<Catalogo | undefined>()
  useEffect(() => {
    let vivo = true
    traerCatalogo(version).then((x) => { if (vivo) setC(x) }).catch(() => { if (vivo) setC(undefined) })
    return () => { vivo = false }
  }, [version])
  return c
}

export function useTemas(indice: Indice, temas: string[]): { datos: Record<string, DatosTema>; error: boolean } {
  const [datos, setDatos] = useState<Record<string, DatosTema>>({})
  const [error, setError] = useState(false)
  const clave = Array.from(new Set(temas.filter(Boolean))).sort().join(',')
  useEffect(() => {
    let vivo = true
    setError(false)
    Promise.all(clave.split(',').filter(Boolean).map((t) => traerTema(t, indice.generado).then((d) => [t, d] as const)))
      .then((pares) => { if (vivo) setDatos(Object.fromEntries(pares)) })
      .catch(() => { if (vivo) setError(true) })
    return () => { vivo = false }
  }, [clave, indice.generado])
  return { datos, error }
}

/** El ancho del párrafo de introducción de cada vista: unos 75 caracteres por renglón, no 154 a todo el ancho
 *  (legibilidad; 2026-11-14, diseño medido). */
export const INTRO = '68ch'

export const Cargando = ({ texto: t = 'Cargando los datos…' }: { texto?: string }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 6, justifyContent: 'center', color: 'text.secondary' }}>
    <CircularProgress size={22} /> <Typography variant="body2">{t}</Typography>
  </Box>
)

export const Seccion = ({ titulo, sub, children, accion }: { titulo: ReactNode; sub?: ReactNode; children: ReactNode; accion?: ReactNode }) => (
  <Box component="section" sx={{ mb: 4 }}>
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: sub ? 0.25 : 1.25, flexWrap: 'wrap' }}>
      <Typography variant="h6" component="h2" sx={{ fontWeight: 600, fontSize: 16, flex: 1 }}>{titulo}</Typography>
      {accion}
    </Box>
    {sub && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{sub}</Typography>}
    {children}
  </Box>
)

export const Tarjeta = ({ children, onClick, sx }: { children: ReactNode; onClick?: () => void; sx?: object }) => (
  <Card variant="outlined" sx={{ borderRadius: 2, height: '100%', ...sx }}>
    {onClick ? (
      <ButtonBase onClick={onClick} sx={{ display: 'block', textAlign: 'left', width: '100%', height: '100%', p: 2, '&:hover': { bgcolor: 'action.hover' } }}>{children}</ButtonBase>
    ) : <Box sx={{ p: 2 }}>{children}</Box>}
  </Card>
)

export const rejilla = (min: number) => ({ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: `repeat(auto-fill, minmax(${min}px, 1fr))` } })

/** El valor de una variable en un territorio según el índice (sin cargar el tema), o el de Perú si no lo tiene. */
// ── selector de territorio ─────────────────────────────────────────────────

export function SelectorTerritorio({ indice, valor, alCambiar, solo, etiqueta = 'Territorio', ancho = 220 }: {
  indice: Indice; valor: string; alCambiar: (t: string) => void; solo?: string[]; etiqueta?: string; ancho?: number
}) {
  const opciones = indice.territorios.filter((t) => (solo ? solo.includes(t.k) : ['pais', 'departamento', 'subregion'].includes(t.g)))
  const elegido = opciones.find((t) => t.k === valor) ?? null
  return (
    <Autocomplete size="small" autoHighlight options={opciones} value={elegido} disableClearable={!!elegido}
      groupBy={(t) => GRUPOS[t.g]} getOptionLabel={(t) => t.n} isOptionEqualToValue={(a, b) => a.k === b.k}
      onChange={(_e, t) => t && alCambiar(t.k)} sx={{ width: { xs: '100%', sm: ancho } }}
      renderInput={(p) => <TextField {...p} label={etiqueta} />} />
  )
}

export function SelectorTerritorios({ indice, v, valor, alCambiar }: { indice: Indice; v: Variable; valor: string[]; alCambiar: (t: string[]) => void }) {
  const opciones = indice.territorios.filter((t) => v.r.some((r) => r[0] === t.k))
  const deps = departamentosDe(v).map((r) => r[0])
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
      <Autocomplete multiple autoHighlight size="small" options={opciones} value={opciones.filter((t) => valor.includes(t.k))}
        groupBy={(t) => GRUPOS[t.g]} getOptionLabel={(t) => t.n} isOptionEqualToValue={(a, b) => a.k === b.k}
        onChange={(_e, ts) => alCambiar(ts.map((t) => t.k))} disableCloseOnSelect limitTags={6}
        sx={{ flex: '1 1 320px', minWidth: 0 }} renderInput={(p) => <TextField {...p} label="Territorios" placeholder="Agregar…" />} />
      {deps.length > 3 && (
        <Button size="small" onClick={() => alCambiar(valor.length > 8 ? valor.slice(0, 2) : Array.from(new Set([...valor, ...deps])))}>
          {valor.length > 8 ? 'Quitar los demás' : 'Todos los departamentos'}
        </Button>
      )}
    </Box>
  )
}

// ── buscador ───────────────────────────────────────────────────────────────

export function Buscador({ indice, terr, ir, grande }: { indice: Indice; terr: string; ir: Ir; grande?: boolean }) {
  const [q, setQ] = useState('')
  const { palabras, territorio } = useMemo(() => leerConsulta(q, indice.territorios), [q, indice.territorios])
  const opciones = useMemo(() => {
    if (!palabras.length) return []
    return indice.variables.map((v) => ({ v, p: puntaje(v, palabras) })).filter((x) => x.p > 0)
      .sort((a, b) => b.p - a.p).slice(0, 14).map((x) => x.v)
  }, [palabras, indice.variables])
  const temaDe = (k: string) => indice.temas.find((t) => t.k === k)?.n ?? ''
  const abrir = (v: Variable) => {
    const t = territorio && v.r.some((r) => r[0] === territorio.k) ? territorio.k : v.r.some((r) => r[0] === terr) ? terr : v.r[0][0]
    ir({ vista: 'variable', v: v.k, t: t === PERU ? PERU : `${t},${PERU}` }, { limpiar: true })
    setQ('')
  }
  return (
    <Autocomplete freeSolo options={opciones} filterOptions={(x) => x} inputValue={q} onInputChange={(_e, s) => setQ(s)}
      getOptionLabel={(o) => (typeof o === 'string' ? o : o.n)} groupBy={(v) => temaDe(v.t)}
      onChange={(_e, o) => { if (o && typeof o !== 'string') abrir(o); else if (typeof o === 'string' && o.trim()) ir({ vista: 'explorar', q: o.trim() }, { limpiar: true }) }}
      sx={{ flex: '1 1 260px', minWidth: 0, maxWidth: grande ? 720 : 520 }}
      renderOption={(props, v) => {
        const val = valorIndice(v, territorio?.k ?? terr)
        return (
          <li {...props} key={v.k}>
            <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', width: '100%' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{v.n}</Typography>
                <Typography variant="caption" color="text.secondary">{v.i} · {v.r.length > 1 ? `${v.r.length} territorios` : nombreTerr(indice, v.r[0][0])}</Typography>
              </Box>
              {val && <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{cifra(val.v, v.d)}</Typography>}
            </Box>
          </li>
        )
      }}
      renderInput={(p) => <TextField {...p} size={grande ? 'medium' : 'small'} placeholder="¿Qué dato busca? Pobreza Ayacucho, anemia, presupuesto…"
        helperText={grande && territorio ? `Se abrirá en ${territorio.n}.` : undefined} />} />
  )
}

// ── listado de variables ───────────────────────────────────────────────────

export function ListaVariables({ indice, variables, terr, ir, max = 60 }: { indice: Indice; variables: Variable[]; terr: string; ir: Ir; max?: number }) {
  const [n, setN] = useState(max)
  useEffect(() => setN(max), [variables, max])
  if (!variables.length) return <Typography color="text.secondary" sx={{ py: 3 }}>Ninguna variable cumple estos filtros.</Typography>
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: 'background.paper' }}>
      {variables.slice(0, n).map((v) => {
        const val = valorIndice(v, terr)
        const t = val?.t ?? terr
        return (
          <ButtonBase key={v.k} onClick={() => ir({ vista: 'variable', v: v.k, t: t === PERU ? PERU : `${t},${PERU}` }, { limpiar: true })}
            sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1.5, px: 2, py: 1.25, borderBottom: '1px solid', borderColor: 'divider', alignItems: 'center', '&:hover': { bgcolor: 'action.hover' } }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>{v.n}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }} noWrap>
                {v.i} · {v.u}{v.r.length > 1 ? ` · ${v.r.length} territorios` : ''}{val && val.t !== terr ? ` · ${nombreTerr(indice, val.t)}` : ''}
              </Typography>
            </Box>
            <Box sx={{ display: { xs: 'none', sm: 'block' } }}><Minigrafico valores={val?.chispa ?? []} /></Box>
            <Box sx={{ textAlign: 'right', minWidth: 74 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{cifra(val?.v, v.d)}</Typography>
              <Typography variant="caption" color="text.secondary">{val?.p}</Typography>
            </Box>
          </ButtonBase>
        )
      })}
      {variables.length > n && (
        <Box sx={{ p: 1.5, textAlign: 'center' }}>
          <Button onClick={() => setN(n + 60)}>Mostrar más ({variables.length - n} restantes)</Button>
        </Box>
      )}
    </Box>
  )
}

// ── tarjeta de cifra ───────────────────────────────────────────────────────


// La lista, como el lector la dejó: su búsqueda, sus filtros, su orden y su presentación. Entrar a una serie y volver
// tiene que devolverlo ahí, no a la lista de fábrica (datafw §8.44). Vive en la sesión del navegador, no en la
// dirección: la dirección de una ficha es la de la ficha, para que un enlace copiado abra la ficha y nada más.
const CLAVE_LISTA = 'qhawana_observatorio_lista'

function recordarLista(consulta: string) {
  try { sessionStorage.setItem(CLAVE_LISTA, consulta) } catch { /* sin almacenamiento */ }
}

export function listaRecordada(): string {
  try { return sessionStorage.getItem(CLAVE_LISTA) || 'vista=explorar' } catch { return 'vista=explorar' }
}

// ── EXPLORAR ───────────────────────────────────────────────────────────────

export function Explorar({ indice, terr, ir, par }: Contexto) {
  const qUrl = par.get('q') ?? ''
  const [q, setQ] = useState(qUrl)
  // Solo cuando cambia la palabra de la dirección (el buscador de arriba): poner un filtro no borra lo escrito aquí.
  useEffect(() => setQ(qUrl), [qUrl])
  // Lo elegido en el panel común (`&f=`; un enlace de antes con `&tema=` abre esa categoría). Memoizada por su texto: un
  // objeto nuevo en cada dibujo rehace sin fin lo que depende de ella (la trampa de la fase 3 con React Router 7).
  const fTexto = par.get('f'), temaViejo = par.get('tema')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sel = useMemo(() => seleccionDe('explorar', par, indice, terr), [fTexto, temaViejo, indice, terr])
  // Todas las facetas, las del diccionario incluidas: era el mismo listado con cuatro filtros más (datafw §8.38).
  const facetas = useMemo(() => facetasVariables(indice, terr, true), [indice, terr])
  // Las palabras primero (el puntaje de la web); los filtros cuentan sobre lo que dejan.
  const { variables: encontradas, lugar } = useMemo(() => buscarVariables(indice, q), [indice, q])
  const registros = useMemo(() => {
    const nombres = nombresTerritorio(indice), titulos = titulosDeTemas(indice)
    return encontradas.map((v) => registroDeVariable(indice, v, terr, nombres, titulos))
  }, [encontradas, indice, terr])
  const lista = useMemo(() => {
    const ids = new Set(filtrarFacetas(registros, facetas, sel).map((r) => r.id))
    return encontradas.filter((v) => ids.has(v.k))
  }, [registros, facetas, sel, encontradas])
  const ponerSel = (s: Seleccion) => ir(cambiosDeSeleccion('explorar', s), { reemplazar: true })
  const consultaLista = par.toString()
  useEffect(() => recordarLista(consultaLista), [consultaLista])
  // Tarjetas (con su minigráfico y su última cifra) o tabla (la del diccionario: unidad, tipo, fuente, paquete,
  // periodo y territorios, con su CSV). La elección va en la dirección: un enlace copiado reabre la misma vista.
  const comoTabla = par.get('ver') === 'tabla'
  // La lista SIEMPRE va como la ordena cada institución —las secciones y categorías de BCRPData, las encuestas y
  // módulos de los microdatos del INEI— (datafw §8.45). Antes había un selector con una lista de corrido al lado;
  // una serie se busca donde su fuente la pone, no en un listado alfabético de mil seiscientas.
  const pedido = q.trim() !== '' || Object.keys(sel).length > 0
  const tabla: Tabla = { columnas: COLUMNAS, filas: lista.map((v) => filaDiccionario(indice, v)) }
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, mb: 0.5 }}>Datos del Perú, por territorio</Typography>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: '80ch' }}>
        {cifra(indice.resumen.variables, 0)} variables de fuentes oficiales con su evolución, su fuente y cómo citarlas, de {indice.resumen.fuentes} instituciones · datos al {new Date(`${indice.generado}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })} · <Link component="button" onClick={() => ir({ vista: 'fuentes' }, { limpiar: true })}>cómo se producen</Link>
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1, alignItems: 'center' }}>
        <TextField size="small" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: anemia, informalidad, presupuesto, soles, INEI…" sx={{ flex: '1 1 240px', maxWidth: 560 }} />
        <BotonFiltros facetas={facetas} registros={registros} seleccion={sel} alCambiar={ponerSel} vista={VISTAS.explorar} titulo="Filtros de las variables" />
        <ToggleButtonGroup size="small" exclusive value={comoTabla ? 'tabla' : 'tarjetas'} onChange={(_e, v) => { if (v) ir({ ver: v === 'tabla' ? 'tabla' : undefined }, { reemplazar: true }) }}>
          <ToggleButton value="tarjetas" sx={{ textTransform: 'none' }}>Tarjetas</ToggleButton>
          <ToggleButton value="tabla" sx={{ textTransform: 'none' }}>Tabla</ToggleButton>
        </ToggleButtonGroup>
        {comoTabla && <Button size="small" onClick={() => descargarCsv(tabla, 'variables-del-observatorio')}>Descargar CSV</Button>}
      </Box>
      <Box sx={{ mb: 2 }}>
        <LineaFiltros facetas={facetas} registros={registros} seleccion={sel} alCambiar={ponerSel} objeto="variables" />
      </Box>
      {/* Sin nada buscado ni filtrado, las ocho categorías como puertas: ordenan la entrada y no repiten ninguna
          cifra (§8.42). Con una búsqueda o un filtro, la lista va AGRUPADA por categoría, nunca de corrido. */}
      {!pedido && !comoTabla && (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Entra por una categoría, busca un dato arriba o abre los filtros.</Typography>
          <Categorias indice={indice} alElegir={(t) => ponerSel({ ...sel, tema: { valores: [t.n] } })} />
        </>
      )}
      {(pedido || comoTabla) && (comoTabla
        ? <TablaVariables indice={indice} variables={lista} ir={ir} />
        : <ListaPorFuente indice={indice} variables={lista} terr={lugar ?? terr} ir={ir} />)}
    </Box>
  )
}

/** Las ocho categorías como tarjetas: nombre, qué trae, cuánto y de quién. Son la puerta de Explorar; ninguna
 *  muestra cifras, que están una sola vez en la lista (datafw §8.42). */
function Categorias({ indice, alElegir }: { indice: Indice; alElegir: (t: Indice['temas'][number]) => void }) {
  return (
    <Box sx={rejilla(320)}>
      {indice.temas.map((t) => (
        <Tarjeta key={t.k} onClick={() => alElegir(t)} sx={{ transition: 'border-color .15s', '&:hover': { borderColor: 'primary.main' } }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 150 }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Typography component="h2" sx={{ fontWeight: 600, fontSize: 17, lineHeight: 1.3, flex: 1 }}>{t.n}</Typography>
              <ArrowForwardIcon fontSize="small" color="action" sx={{ mt: 0.25 }} />
            </Box>
            <Typography variant="body2" color="text.secondary"
              sx={{ mt: 0.75, mb: 2, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.d}</Typography>
            <Box sx={{ mt: 'auto', pt: 1.25, borderTop: '1px solid', borderColor: 'divider' }}>
              <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {cifra(t.nv, 0)} <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>variables</Box>
                {'  ·  '}{cifra(t.ni, 0)} <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>series</Box>
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }} noWrap>
                {t.fuentes.length === 1 ? t.fuentes[0] : `${t.fuentes.length} instituciones: ${t.fuentes.join(' · ')}`}
              </Typography>
            </Box>
          </Box>
        </Tarjeta>
      ))}
    </Box>
  )
}

/** La lista agrupada como la ordena cada institución: la casa y, dentro, su rama —«Moneda y Crédito › Tasas de
 *  interés › Tasas activas…» en BCRPData, «Microdatos › ENAHO › Módulo 34…» en el INEI— (datafw §8.36 y §8.43). El
 *  orden de las ramas es el del portal, no el alfabético: lo trae `oo` del índice. */
function ListaPorFuente({ indice, variables, terr, ir }: { indice: Indice; variables: Variable[]; terr: string; ir: Ir }) {
  const casas = useMemo(() => {
    const porCasa = new Map<string, { n: string; orden: number; ramas: Map<string, { n: string; orden: number; vs: Variable[] }> }>()
    for (const v of variables) {
      const ruta = v.ofi ?? []
      const casa = ruta[0] ?? v.ic ?? v.i
      // dos niveles, los que el portal lista en su página: sección › categoría en BCRPData, sistema › encuesta en los
      // microdatos del INEI. El tercero (el grupo de series, el módulo) haría cincuenta cabeceras de dos filas.
      const rama = ruta.length > 1 ? ruta.slice(1, 3).join(' › ') : 'Sin rama declarada en la fuente'
      const oo = v.oo ?? 10 ** 6
      const c = porCasa.get(casa) ?? { n: casa, orden: oo, ramas: new Map() }
      c.orden = Math.min(c.orden, oo)
      const r = c.ramas.get(rama) ?? { n: rama, orden: oo, vs: [] }
      r.orden = Math.min(r.orden, oo)
      r.vs.push(v)
      c.ramas.set(rama, r)
      porCasa.set(casa, c)
    }
    // las casas, de la que más aporta a la lista de ahora; dentro, las ramas en el orden de su portal (no alfabético)
    return [...porCasa.values()]
      .map((c) => ({ ...c, lista: [...c.ramas.values()].sort((a, b) => a.orden - b.orden || a.n.localeCompare(b.n, 'es')) }))
      .map((c) => ({ ...c, total: c.lista.reduce((n, r) => n + r.vs.length, 0) }))
      .sort((a, b) => b.total - a.total || a.n.localeCompare(b.n, 'es'))
  }, [variables])
  if (!variables.length) return <Typography color="text.secondary" sx={{ py: 3 }}>Ninguna variable cumple estos filtros.</Typography>
  return (
    <>
      {casas.map((c) => (
        <Box key={c.n} sx={{ mb: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, pb: 0.75, mb: 2, borderBottom: '2px solid', borderColor: 'divider' }}>
            <Typography component="h2" sx={{ fontWeight: 700, fontSize: 17, flex: 1 }}>{c.n}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {cifra(c.total, 0)} {c.total === 1 ? 'variable' : 'variables'}{c.lista.length > 1 ? ` · ${c.lista.length} ramas` : ''}
            </Typography>
          </Box>
          {c.lista.map((r) => (
            <Box key={r.n} sx={{ mb: 2.5 }}>
              {c.lista.length > 1 && (
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 0.75 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.primary' }}>{r.n}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{cifra(r.vs.length, 0)}</Typography>
                </Box>
              )}
              <ListaVariables indice={indice} variables={r.vs} terr={terr} ir={ir} max={10} />
            </Box>
          ))}
        </Box>
      ))}
    </>
  )
}

/** Las variables como tabla (la que era del diccionario): unidad, tipo, fuente, paquete, periodo y territorios. */
function TablaVariables({ indice, variables, ir }: { indice: Indice; variables: Variable[]; ir: Ir }) {
  const [todas, setTodas] = useState(false)
  const visibles = todas ? variables : variables.slice(0, 150)
  if (!variables.length) return <Alert severity="info">Ninguna variable con eso.</Alert>
  return (
    <>
      <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Table size="small" sx={{ '& th': { fontWeight: 600, whiteSpace: 'nowrap' } }}>
          <TableHead><TableRow>{COLUMNAS.map((c) => <TableCell key={c} align={c === 'Territorios' ? 'right' : 'left'}>{c}</TableCell>)}</TableRow></TableHead>
          <TableBody>
            {visibles.map((v) => {
              const f = filaDiccionario(indice, v)
              return (
                <TableRow key={v.k} hover sx={{ cursor: 'pointer' }} onClick={() => ir({ vista: 'variable', v: v.k }, { limpiar: true })}>
                  <TableCell sx={{ minWidth: 220 }}>{f[0]}{v.dup && <Chip size="small" label="duplicada" variant="outlined" sx={{ ml: 0.75, height: 18 }} />}{v.fal ? <Chip size="small" label={`${v.fal} faltantes`} variant="outlined" sx={{ ml: 0.75, height: 18 }} /> : null}</TableCell>
                  <TableCell>{f[1]}</TableCell><TableCell>{f[2]}</TableCell><TableCell>{f[3]}</TableCell><TableCell><code style={{ fontSize: 12 }}>{f[4]}</code></TableCell><TableCell sx={{ whiteSpace: 'nowrap' }}>{f[5]}</TableCell><TableCell align="right">{f[6]}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableContainer>
      {variables.length > 150 && <Button size="small" sx={{ mt: 1 }} onClick={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Mostrar las ${variables.length} variables`}</Button>}
    </>
  )
}

// ── VARIABLE (la ficha) ────────────────────────────────────────────────────

export function ajustesDe(par: URLSearchParams): Ajustes {
  const n = (k: string) => (par.get(k) ? Number(par.get(k)) : undefined)
  return {
    ver: (par.get('ver') as Presentacion) || 'evolucion', x: (par.get('x') as Transformacion) || 'valor',
    desde: n('desde'), hasta: n('hasta'), anio: n('anio'), pct: par.get('pct') === '0' ? false : undefined,
  }
}

export function aParametros(a: Partial<Ajustes>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  if ('ver' in a) out.ver = a.ver === 'evolucion' ? undefined : a.ver
  if ('x' in a) out.x = a.x === 'valor' ? undefined : a.x
  if ('desde' in a) out.desde = a.desde ? String(a.desde) : undefined
  if ('hasta' in a) out.hasta = a.hasta ? String(a.hasta) : undefined
  if ('anio' in a) out.anio = a.anio ? String(a.anio) : undefined
  if ('pct' in a) out.pct = a.pct === false ? '0' : undefined
  return out
}

export function VariableVista({ indice, terr, ir, par }: Contexto) {
  const navegar = useNavigate()
  const v = indice.variables.find((w) => w.k === par.get('v'))
  const { datos, error } = useTemas(indice, v ? [v.t] : [])
  if (!v) return <Alert severity="info">Esa variable ya no está en el observatorio. <Link component="button" onClick={() => ir({ vista: 'explorar' }, { limpiar: true })}>Buscar otra</Link></Alert>
  const d = datos[v.t]
  const pedidos = (par.get('t') ?? '').split(',').filter((t) => v.r.some((r) => r[0] === t))
  const territorios = pedidos.length ? pedidos : v.r.some((r) => r[0] === terr) ? (terr === PERU ? [PERU] : [terr, PERU].filter((t) => v.r.some((r) => r[0] === t))) : [v.r[0][0]]
  const tema = indice.temas.find((t) => t.k === v.t)
  const consulta = par.toString()
  const principal = territorios[0]
  const ind = indDe(d, v, principal)
  // «Simular» (2026-10-31): la última cifra del territorio principal abre un escenario del simulador con su cita como fuente.
  const puntos = curvaDe(ind)
  const ultimo = puntos.length ? puntos[puntos.length - 1] : null
  const simular = ultimo ? enlaceSimulador({ cantidad: ultimo[1], unidad: v.u, etiqueta: `${v.n}, ${nombreTerr(indice, principal)} ${ultimo[0]}`,
    cita: citaApa(indice, d, v, principal), url: window.location.href }) : ''
  const relacionadas = indice.variables.filter((w) => w.k !== v.k && publicada(w, v.e) && (v.fam ? w.fam === v.fam : true)).slice(0, 12)
  return (
    <Box>
      <Box sx={{ mb: 2 }}>
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', mb: 0.5, flexWrap: 'wrap' }}>
          <Link component="button" variant="body2" onClick={() => navegar({ search: `?${listaRecordada()}` })} sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
            <ChevronLeftIcon fontSize="small" />Volver a la lista
          </Link>
          <Link component="button" variant="body2" color="text.secondary" onClick={() => ir({ vista: 'explorar', tema: v.t }, { limpiar: true })}>{tema?.n}</Link>
        </Box>
        <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25 }}>{v.n}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {[v.u, v.i, v.f && v.f[0].toUpperCase() + v.f.slice(1), ind?.pe, v.r.length > 1 ? `${v.r.length} territorios` : nombreTerr(indice, v.r[0][0])].filter(Boolean).join(' · ')}
          {simular && <> · <Link component="button" variant="body2" underline="hover" onClick={() => navegar(simular)} sx={{ fontWeight: 600 }}>Simular con esta cifra</Link></>}
        </Typography>
      </Box>
      {v.r.length > 1 && (
        <Box sx={{ mb: 2 }}>
          <SelectorTerritorios indice={indice} v={v} valor={territorios} alCambiar={(ts) => ir({ t: ts.join(',') || undefined }, { reemplazar: true })} />
        </Box>
      )}
      {error && <Alert severity="warning">No se pudieron cargar las series de esta categoría.</Alert>}
      {!d && !error && <Cargando />}
      {d && (
        <>
          <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 3 }}>
            <Explorador indice={indice} v={v} datos={d} territorios={territorios} ajustes={ajustesDe(par)} consulta={consulta}
              alCambiar={(a) => ir(aParametros(a), { reemplazar: true })} />
          </Card>
          <FuenteYCita indice={indice} v={v} d={d} t={principal} />
          <FichaTecnica indice={indice} v={v} d={d} t={principal} ir={ir} />
          {relacionadas.length > 0 && (
            <Seccion titulo={v.fam ? `Otras partes de «${v.fam}»` : 'Del mismo estudio'}>
              <ListaCatalogo compacto items={relacionadas.map((w) => ({ clave: w.k, titulo: w.parte ?? w.n, meta: w.u || undefined }))}
                alElegir={(i) => ir({ vista: 'variable', v: i.clave, t: par.get('t') ?? undefined }, { limpiar: true })} />
            </Seccion>
          )}
        </>
      )}
    </Box>
  )
}

function FuenteYCita({ indice, v, d, t }: { indice: Indice; v: Variable; d: DatosTema; t: string }) {
  const ind = indDe(d, v, t)
  const fuente = texto(d, ind?.m.fuente)
  const url = texto(d, ind?.m.url)
  const e = estudioDe(v, t)
  const est = indice.estudios[e]
  const anio = indice.generado.slice(0, 4)
  // APA 7 (2026-11-14): la fuente original con su autor, año, título en cursiva y URL (`apa.ts`); y esta consulta, como
  // conjunto de datos del Observatorio.
  const original = partesApa(fuente || v.i, url, (est?.fecha || indice.generado).slice(0, 4))
  const tituloConsulta = `${v.n}, ${nombreTerr(indice, t)}${ind?.pe ? `, ${ind.pe}` : ''}`
  // Esta consulta, en APA 7 como conjunto de datos del Observatorio (2026-11-16: sin «Con datos de» ni el paquete suelto).
  const consulta = consultaApa(indice, v, tituloConsulta, ['', ''], t)
  return (
    <Seccion titulo="Fuente y cómo citar">
      <Box sx={rejilla(320)}>
        <Tarjeta>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>FUENTE ORIGINAL</Typography>
          <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
            {original.autor && `${original.autor}. (${original.anio}). `}<i>{original.titulo}</i> {original.descripcion}.
            {original.cola && ` ${original.cola}.`}{original.url && ` ${original.url}`}
          </Typography>
          {texto(d, ind?.m.publicacion) && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{texto(d, ind?.m.publicacion)}</Typography>}
          <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
            <Button size="small" onClick={() => copiarTexto(textoApa(original), 'Fuente copiada.')}>Copiar</Button>
            {url && <Button size="small" endIcon={<OpenInNewIcon fontSize="small" />} href={url} target="_blank" rel="noopener noreferrer">Ir al portal</Button>}
          </Box>
        </Tarjeta>
        <Tarjeta>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>ESTA CONSULTA (APA)</Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            Observatorio de datos. ({anio}). <i>{tituloConsulta}</i> (Versión {e}@{est?.version ?? ''}) [Conjunto de datos]. Qillqa.
          </Typography>
          <Box sx={{ mt: 1 }}><Button size="small" onClick={() => copiarTexto(consulta, 'Cita copiada.')}>Copiar</Button></Box>
        </Tarjeta>
      </Box>
    </Seccion>
  )
}

const TIPOS: Record<string, string> = {
  dato: 'Dato: lo publicó la institución tal cual; aquí se cita, no se recalcula.',
  calculo: 'Cálculo: se obtuvo aquí a partir de cifras o microdatos de la fuente, con el método que sigue.',
  estimacion: 'Estimación por encuesta: viene de una muestra y tiene un margen de error (abajo, su precisión).',
}

function FichaTecnica({ indice, v, d, t, ir }: { indice: Indice; v: Variable; d: DatosTema; t: string; ir?: Ir }) {
  const ind = indDe(d, v, t)
  const cat = useCatalogo(indice.generado)
  if (!ind) return null
  // la trazabilidad (2026-10-31): el insumo del catálogo de datafw del que sale esta cifra, con su SHA-256 y su descarga
  const e = estudioDe(v, t)
  const dataset = texto(d, ind.m.dataset_id)
  const insumo = dataset ? cat?.estudios[e]?.insumos.find((x) => x.d === dataset) : undefined
  const paquete = cat?.estudios[e]
  const fila = (n: string, val?: ReactNode) => (val ? (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '200px 1fr' }, gap: { xs: 0, sm: 2 }, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>{n}</Typography>
      <Typography variant="body2" component="div" sx={{ overflowWrap: 'anywhere' }}>{val}</Typography>
    </Box>
  ) : null)
  const est = indice.estudios[e]
  const f = filaDe(v, t)
  return (
    <Accordion variant="outlined" disableGutters sx={{ borderRadius: 2, mb: 3, '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography sx={{ fontWeight: 600 }}>Ficha técnica</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ ml: 1.5, display: { xs: 'none', sm: 'block' } }}>método, precisión, comparabilidad y trazabilidad</Typography>
      </AccordionSummary>
      <AccordionDetails>
        {fila('Qué es esta cifra', TIPOS[ind.ti] ?? ind.ti)}
        {fila('Método', texto(d, ind.m.metodo))}
        {fila('Procesamiento', texto(d, ind.m.procesamiento))}
        {fila('Universo', texto(d, ind.m.universo))}
        {fila('Notas', texto(d, ind.m.notas))}
        {fila('Año en curso', ind.co?.nota)}
        {fila('Empalme', texto(d, ind.m.empalme))}
        {fila('Comparabilidad en el tiempo', ind.cmp?.length ? <Box component="ul" sx={{ m: 0, pl: 2.5 }}>{ind.cmp.map((i) => <li key={i}>{texto(d, i)}</li>)}</Box> : undefined)}
        {fila('Precisión por periodo', ind.pr?.length ? (
          <Box sx={{ overflowX: 'auto' }}>
            <Box component="table" sx={{ borderCollapse: 'collapse', fontSize: 13, '& td, & th': { px: 1, py: 0.25, textAlign: 'right', borderBottom: '1px solid', borderColor: 'divider', whiteSpace: 'nowrap' } }}>
              <thead><tr><th style={{ textAlign: 'left' }}>Periodo</th><th>Error estándar</th><th>IC 95 %</th><th>CV (%)</th><th>n</th><th>Calidad</th></tr></thead>
              <tbody>{[...ind.pr].reverse().map((q) => (
                <tr key={q[0]}><td style={{ textAlign: 'left' }}>{q[0]}</td><td>{cifra(q[1], 3)}</td><td>{q[2] !== null ? `${cifra(q[2], 2)} a ${cifra(q[3], 2)}` : '—'}</td><td>{cifra(q[4], 1)}</td><td>{cifra(q[5], 0)}</td><td>{q[6]?.replace('_', ' ') ?? '—'}</td></tr>
              ))}</tbody>
            </Box>
          </Box>
        ) : undefined)}
        {fila('Base', texto(d, ind.m.base))}
        {fila('Conjunto de datos', dataset && <code>{dataset}</code>)}
        {fila('Insumo en el catálogo', insumo && <>{insumo.n || insumo.d}<Typography variant="body2" color="text.secondary" component="div">{[insumo.i.toUpperCase(), insumo.f, insumo.v ? `versión ${insumo.v}` : '', insumo.mb ? `${insumo.mb} MB` : '', insumo.dl ? `descargado el ${insumo.dl}` : '', insumo.sha ? `SHA-256 ${insumo.sha}…` : ''].filter(Boolean).join(' · ')}{insumo.u && <Button size="small" endIcon={<OpenInNewIcon fontSize="small" />} href={insumo.u} target="_blank" rel="noopener noreferrer" sx={{ ml: 1 }}>En la fuente</Button>}</Typography></>)}
        {fila('Paquete', <><code>{e}@{est?.version}</code>{est?.titulo ? ` · ${est.titulo}` : ''}{est?.fecha ? ` (${est.fecha})` : ''}{paquete?.firma ? <> · firma <code>{paquete.firma}</code></> : null}{ir && <Button size="small" sx={{ ml: 1 }} onClick={() => ir({ vista: 'datos', sec: 'catalogo', est: e }, { limpiar: true })}>Ver el paquete y sus insumos</Button>}</>)}
        {fila('Cadena', <>{v.i} (fuente original){insumo ? ` → descarga de datafw del ${insumo.dl}` : paquete ? ` → ${paquete.ni ?? 0} insumos descargados` : ''} → paquete {e}@{est?.version ?? ''}{est?.fecha ? ` del ${est.fecha}` : ''} → esta cifra (datos del {indice.generado})</>)}
        {fila('Cobertura', v.per && <>{v.per[0] === v.per[1] ? v.per[0] : `${v.per[0]} a ${v.per[1]}`}{v.fal ? ` · ${v.fal} periodo${v.fal === 1 ? '' : 's'} sin dato en ${v.falt} territorio${v.falt === 1 ? '' : 's'}${v.falp?.length ? ` (${v.falp.slice(0, 8).join(', ')}${(v.fal ?? 0) > 8 ? '…' : ''})` : ''}` : ' · sin faltantes detectados'}</>)}
        {fila('También publicada en', v.tambien?.length ? <Box component="ul" sx={{ m: 0, pl: 2.5 }}>{otrasPublicaciones(v).map((x) => <li key={`${x.e}-${x.n}`}>{indice.estudios[x.e]?.titulo ?? x.e}{norm(x.n) !== norm(v.n) ? `, como «${x.n}»` : ''}{x.per ? (x.per[0] === x.per[1] ? ` (${x.per[0]})` : ` (${x.per[0]} a ${x.per[1]})`) : ''}{x.mas ? ` y ${x.mas} más, una por territorio o por año` : ''}</li>)}</Box> : undefined)}
        {fila('Identificador', f && <code>{f[1]}</code>)}
      </AccordionDetails>
    </Accordion>
  )
}

// ── COMPARAR ───────────────────────────────────────────────────────────────

export function ElegirVariable({ indice, valor, alCambiar, etiqueta, filtro }: { indice: Indice; valor?: string; alCambiar: (k: string | undefined) => void; etiqueta: string; filtro?: (v: Variable) => boolean }) {
  const [q, setQ] = useState('')
  const elegida = indice.variables.find((v) => v.k === valor) ?? null
  const opciones = useMemo(() => {
    const base = filtro ? indice.variables.filter(filtro) : indice.variables
    const palabras = leerConsulta(q, []).palabras
    if (!palabras.length || (elegida && q === elegida.n)) return base.slice(0, 0)
    return base.map((v) => ({ v, p: puntaje(v, palabras) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 30).map((x) => x.v)
  }, [indice, q, filtro, elegida])
  const temaDe = (k: string) => indice.temas.find((t) => t.k === k)?.n ?? ''
  return (
    <Autocomplete size="small" autoHighlight options={elegida && !opciones.includes(elegida) ? [elegida, ...opciones] : opciones} value={elegida} filterOptions={(x) => x}
      inputValue={q} onInputChange={(_e, s) => setQ(s)} groupBy={(v) => temaDe(v.t)} getOptionLabel={(v) => v.n} isOptionEqualToValue={(a, b) => a.k === b.k}
      onChange={(_e, v) => alCambiar(v?.k)} noOptionsText="Escriba para buscar (anemia, pobreza, PIM…)"
      sx={{ flex: '1 1 320px', minWidth: 0 }} renderInput={(p) => <TextField {...p} label={etiqueta} />} />
  )
}

export function Comparar(ctx: Contexto) {
  const { indice, par, ir } = ctx
  const modo = par.get('modo') ?? 'territorios'
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700 }}>Comparar</Typography>
      <Tabs value={modo} onChange={(_e, m) => ir({ modo: m === 'territorios' ? undefined : m }, { limpiar: true, reemplazar: false })} variant="scrollable" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Tab value="territorios" label="Territorios" />
        <Tab value="variables" label="Variables" />
        <Tab value="relacion" label="Relación entre dos" />
      </Tabs>
      {modo === 'territorios' && <CompararTerritorios {...ctx} />}
      {modo === 'variables' && <CompararVariables {...ctx} />}
      {modo === 'relacion' && <Relacion {...ctx} />}
      {indice.variables.length === 0 && <Alert severity="info">Sin variables.</Alert>}
    </Box>
  )
}

function CompararTerritorios({ indice, terr, ir, par }: Contexto) {
  const v = indice.variables.find((w) => w.k === par.get('v'))
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const elegidos = (par.get('t') ?? '').split(',').filter(Boolean)
  const territorios = v ? Array.from(new Set(elegidos.length ? elegidos : [terr, PERU])).filter((t) => v.r.some((r) => r[0] === t)) : []
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Una variable en varios territorios: elija la variable y los territorios; el gráfico cambia al momento.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 2 }}>
        <ElegirVariable indice={indice} valor={v?.k} etiqueta="Variable" filtro={(w) => w.r.length > 2} alCambiar={(k) => ir({ v: k }, { reemplazar: true })} />
      </Box>
      {v && <Box sx={{ mb: 2 }}><SelectorTerritorios indice={indice} v={v} valor={territorios} alCambiar={(ts) => ir({ t: ts.join(',') || undefined }, { reemplazar: true })} /></Box>}
      {!v && <Sugerencias indice={indice} alElegir={(k) => ir({ v: k }, { reemplazar: true })} />}
      {v && !datos[v.t] && <Cargando />}
      {v && datos[v.t] && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Explorador indice={indice} v={v} datos={datos[v.t]} territorios={territorios.length ? territorios : [v.r[0][0]]} ajustes={ajustesDe(par)}
            consulta={par.toString()} alCambiar={(a) => ir(aParametros(a), { reemplazar: true })} />
        </Card>
      )}
    </>
  )
}

function Sugerencias({ indice, alElegir }: { indice: Indice; alElegir: (k: string) => void }) {
  const V = new Map(indice.variables.map((v) => [v.k, v]))
  const lista = indice.temas.flatMap((t) => t.dest.slice(0, 1)).map((k) => V.get(k)).filter((v): v is Variable => !!v && v.r.length > 2)
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Para empezar:</Typography>
      <ListaCatalogo compacto items={lista.map((v) => ({ clave: v.k, titulo: v.n, meta: v.u || undefined }))} alElegir={(i) => alElegir(i.clave)} />
    </Box>
  )
}

/** Varias variables en un territorio: un eje si la unidad coincide; si no, índice 100 o un gráfico por variable. */
function CompararVariables({ indice, terr, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const claves = (par.get('vs') ?? '').split(',').filter(Boolean).slice(0, 4)
  const vs = claves.map((k) => indice.variables.find((v) => v.k === k)).filter((v): v is Variable => !!v)
  const t = par.get('t') ?? terr
  const { datos } = useTemas(indice, vs.map((v) => v.t))
  const unidades = Array.from(new Set(vs.map((v) => v.u)))
  const x: Transformacion = (par.get('x') as Transformacion) || (unidades.length > 1 ? 'indice' : 'valor')
  const listos = vs.every((v) => datos[v.t])
  const curvaDeV = (v: Variable): { terr: string; curva: Punto[] } => {
    const k = v.r.some((r) => r[0] === t) ? t : v.r.some((r) => r[0] === PERU) ? PERU : v.r[0][0]
    return { terr: k, curva: curvaDe(indDe(datos[v.t], v, k)) }
  }
  // Con índice 100, todas desde el primer año que tienen en común: si no, cada una tendría su propia base.
  const comun = listos && x === 'indice' ? Math.max(...vs.map((v) => anioDe(curvaDeV(v).curva[0]?.[0] ?? '') ?? 0)) : undefined
  const series: Serie[] = listos ? vs.map((v, i) => {
    const { terr: k, curva } = curvaDeV(v)
    return { k: v.k, n: nombreEn(v.n, k, t, nombreTerr(indice, k)), curva: transformar(recortar(curva, comun), x), color: c.serie(i) }
  }) : []
  const separados = par.get('sep') === '1'
  const cambiar = (i: number, k?: string) => {
    const nuevas = [...claves]
    if (k) nuevas[i] = k
    else nuevas.splice(i, 1)
    ir({ vs: nuevas.filter(Boolean).join(',') || undefined }, { reemplazar: true })
  }
  const tabla: Tabla = { columnas: ['Variable', 'Periodo', 'Valor', 'Unidad'], filas: series.flatMap((s, i) => (separados ? curvaDeV(vs[i]).curva : s.curva).map(([p, val]) => [s.n, p, Number(val.toFixed(6)), separados || x === 'valor' ? vs[i].u : unidadTransformada(vs[i].u, x)])) }
  const titulo = `${vs.map((v) => v.n).join(' · ')} — ${nombreTerr(indice, t)}`
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Hasta cuatro variables en un territorio. Con unidades distintas se comparan como índice (primer periodo = 100) o en gráficos separados.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5 }}>
        <SelectorTerritorio indice={indice} valor={t} alCambiar={(k) => ir({ t: k }, { reemplazar: true })} />
      </Box>
      <Box sx={{ display: 'grid', gap: 1.5, mb: 2 }}>
        {[...claves, ...(claves.length < 4 ? [''] : [])].map((k, i) => (
          <Box key={`${i}-${k}`} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: k ? c.serie(i) : 'transparent', border: k ? 0 : '1px dashed', borderColor: 'divider', flexShrink: 0 }} />
            <ElegirVariable indice={indice} valor={k || undefined} etiqueta={k ? `Variable ${i + 1}` : 'Agregar una variable'} alCambiar={(nk) => cambiar(i, nk)} />
            {k && <IconButton size="small" onClick={() => cambiar(i)} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
          </Box>
        ))}
      </Box>
      {vs.length > 0 && !listos && <Cargando />}
      {vs.length > 0 && listos && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'space-between', mb: 1.5 }}>
            <Select size="small" value={separados ? 'separados' : x} onChange={(e) => {
              const s = e.target.value
              ir(s === 'separados' ? { sep: '1', x: undefined } : { sep: undefined, x: s === 'valor' ? 'valor' : s }, { reemplazar: true })
            }}>
              <MenuItem value="valor" disabled={unidades.length > 1}>Valor (un eje)</MenuItem>
              <MenuItem value="indice">Índice, primer año común = 100</MenuItem>
              <MenuItem value="variacion">Variación % anual</MenuItem>
              <MenuItem value="separados">Un gráfico por variable</MenuItem>
            </Select>
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuentes: ${citasApa(indice, (w) => datos[w.t], vs)}`}
              cita={`${citasApa(indice, (w) => datos[w.t], vs, '\n')}\n${consultaApa(indice, undefined, titulo)}`}
              tabla={tabla} dec={1} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} />
          </Box>
          {separados ? (
            <Box sx={rejilla(320)}>
              {vs.map((v, i) => {
                const { curva } = curvaDeV(v)
                return (
                  <Box key={v.k}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{series[i].n}</Typography>
                    <Typography variant="caption" color="text.secondary">{v.u}</Typography>
                    <GraficoLineas series={[{ k: v.k, n: series[i].n, curva, color: c.serie(i) }]} dec={v.d} unidad={v.u} alto={200} />
                  </Box>
                )
              })}
            </Box>
          ) : (
            <>
              <GraficoLineas series={series} dec={x === 'valor' ? vs[0].d : 1} unidad={x === 'valor' ? vs[0].u : 'índice'} svgRef={svgRef} />
              <Leyenda items={series.map((s) => ({ n: s.n, color: s.color as string }))} />
            </>
          )}
        </Card>
      )}
    </>
  )
}

/** Dos variables entre departamentos: si van juntas (dispersión, correlación descriptiva) en un año. */
function Relacion({ indice, terr, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const vx = indice.variables.find((v) => v.k === par.get('vx'))
  const vy = indice.variables.find((v) => v.k === par.get('vy'))
  const { datos } = useTemas(indice, [vx?.t ?? '', vy?.t ?? ''])
  const conDeps = (v: Variable) => departamentosDe(v).length >= 8
  const listos = vx && vy && datos[vx.t] && datos[vy.t]
  const valores = (v: Variable) => {
    const m = new Map<string, Map<number, number>>()
    for (const r of [...departamentosDe(v), ...(filaDe(v, PERU) ? [filaDe(v, PERU)!] : [])]) {
      const mm = new Map<number, number>()
      curvaDe(indDeFila(datos[v.t], v, r)).forEach(([p, val]) => { const a = anioDe(p); if (a !== null) mm.set(a, val) })
      m.set(r[0], mm)
    }
    return m
  }
  const mx = listos ? valores(vx) : new Map<string, Map<number, number>>()
  const my = listos ? valores(vy) : new Map<string, Map<number, number>>()
  const comunes = Array.from(new Set(Array.from(mx.values()).flatMap((m) => Array.from(m.keys()))))
    .filter((a) => Array.from(mx.keys()).filter((k) => mx.get(k)?.has(a) && my.get(k)?.has(a)).length >= 5).sort((a, b) => a - b)
  const anio = Number(par.get('anio')) || comunes[comunes.length - 1]
  const puntos = Array.from(mx.keys()).filter((k) => mx.get(k)?.has(anio) && my.get(k)?.has(anio))
    .map((k) => ({ k, n: nombreTerr(indice, k), x: mx.get(k)!.get(anio)!, y: my.get(k)!.get(anio)!, destacada: k === terr && k !== PERU, referencia: k === PERU }))
  const r = ajuste(puntos.filter((p) => !p.referencia))
  const titulo = vx && vy ? `${vy.n} frente a ${vx.n}, ${anio}` : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cada punto es un departamento. La recta y la correlación describen si las dos cifras se mueven juntas; no dicen que una cause la otra.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 2 }}>
        <ElegirVariable indice={indice} valor={vx?.k} etiqueta="Eje horizontal" filtro={conDeps} alCambiar={(k) => ir({ vx: k, anio: undefined }, { reemplazar: true })} />
        <ElegirVariable indice={indice} valor={vy?.k} etiqueta="Eje vertical" filtro={conDeps} alCambiar={(k) => ir({ vy: k, anio: undefined }, { reemplazar: true })} />
      </Box>
      {vx && vy && !listos && <Cargando />}
      {listos && comunes.length === 0 && <Alert severity="info">Estas dos variables no comparten años con datos de al menos cinco departamentos.</Alert>}
      {listos && comunes.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: '1 1 260px', maxWidth: 440 }}>
              <Typography variant="body2" color="text.secondary">Año <b>{anio}</b></Typography>
              <Slider size="small" min={comunes[0]} max={comunes[comunes.length - 1]} step={null} marks={comunes.map((a) => ({ value: a }))} value={anio}
                onChange={(_e, n) => ir({ anio: String(n) }, { reemplazar: true })} aria-label="Año" />
            </Box>
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuentes: ${citasApa(indice, (w) => datos[w.t], [vx, vy])}`}
              cita={`${citasApa(indice, (w) => datos[w.t], [vx, vy], '\n')}\n${consultaApa(indice, undefined, titulo)}`}
              tabla={{ columnas: ['Territorio', `${vx.n} (${vx.u})`, `${vy.n} (${vy.u})`], filas: puntos.map((p) => [p.n, p.x, p.y]) }}
              dec={2} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} />
          </Box>
          {r && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {lecturaRelacion(r.r, puntos.filter((p) => !p.referencia).length)}
            </Typography>
          )}
          <GraficoDispersion svgRef={svgRef} puntos={puntos} ux={vx.u} uy={vy.u} dx={vx.d} dy={vy.d} nx={vx.n} ny={vy.n} />
        </Card>
      )}
    </>
  )
}

// ── TERRITORIOS (el perfil de un territorio) ───────────────────────────────

export function Territorios({ indice, terr, ir, par }: Contexto) {
  const t = par.get('t') ?? terr
  const esDep = t.length === 2 && t !== PERU
  const filas = useMemo(() => indice.temas.map((tema) => {
    const vs = indice.variables.filter((v) => v.t === tema.k && v.r.some((r) => r[0] === t))
    const orden = [...tema.dest.map((k) => vs.find((v) => v.k === k)).filter((v): v is Variable => !!v),
      ...vs.filter((v) => !tema.dest.includes(v.k)).sort((a, b) => departamentosDe(b).length - departamentosDe(a).length || b.r.length - a.r.length)]
    return { tema, vs: orden.slice(0, 8), total: vs.length }
  }).filter((x) => x.vs.length), [indice, t])
  const puesto = (v: Variable) => {
    const f = filaDe(v, t)
    if (!f || !esDep) return undefined
    const mismos = departamentosDe(v).filter((r) => r[2] === f[2] && r[3] !== null)
    if (mismos.length < 5) return undefined
    const orden = [...mismos].sort((a, b) => (b[3] as number) - (a[3] as number))
    return { k: orden.findIndex((r) => r[0] === t) + 1, n: orden.length }
  }
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', flexWrap: 'wrap', mb: 2 }}>
        <Box sx={{ flex: '1 1 320px' }}>
          <Typography component="h2" sx={{ fontSize: { xs: 18, sm: 20 }, fontWeight: 700 }}>{nombreTerr(indice, t)} en cifras</Typography>
          <Typography color="text.secondary">Las cifras principales de cada categoría{esDep ? ', frente a Perú y con su puesto entre los departamentos (1 = el valor más alto)' : ''}. El último dato disponible de cada una.</Typography>
        </Box>
        <SelectorTerritorio indice={indice} valor={t} alCambiar={(k) => ir({ t: k }, { reemplazar: true })} />
        <Button startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ '@media print': { display: 'none' } }}>Imprimir</Button>
      </Box>
      {filas.map(({ tema, vs, total }) => (
        <Seccion key={tema.k} titulo={tema.n} accion={total > vs.length ? <Link component="button" variant="body2" onClick={() => ir({ vista: 'explorar', tema: tema.k }, { limpiar: true })}>ver las {total}</Link> : undefined}>
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: 'background.paper' }}>
            {vs.map((v) => {
              const f = filaDe(v, t)!
              const peru = t !== PERU ? filaDe(v, PERU) : undefined
              const p = puesto(v)
              return (
                <ButtonBase key={v.k} onClick={() => ir({ vista: 'variable', v: v.k, t: t === PERU ? PERU : `${t},${PERU}` }, { limpiar: true })}
                  sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0,1fr) 84px 90px 90px 120px' }, gap: 1.5, alignItems: 'center', width: '100%', textAlign: 'left', px: 2, py: 1.1, borderBottom: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: 'action.hover' } }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>{v.n}</Typography>
                    <Typography variant="caption" color="text.secondary">{v.u} · {f[2]}</Typography>
                  </Box>
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}><Minigrafico valores={f[4]} /></Box>
                  <Typography variant="body2" sx={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{cifra(f[3], v.d)}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'right', display: { xs: 'none', sm: 'block' }, fontVariantNumeric: 'tabular-nums' }}>{peru ? `Perú ${cifra(peru[3], v.d)}` : ''}</Typography>
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    {p && (
                      <Tooltip title={`Puesto ${p.k} de ${p.n} departamentos (de mayor a menor)`}>
                        <Box>
                          <Typography variant="caption" color="text.secondary">puesto {p.k} de {p.n}</Typography>
                          <Box sx={{ position: 'relative', height: 6, borderRadius: 3, bgcolor: 'action.hover' }}>
                            <Box sx={{ position: 'absolute', top: -2, width: 10, height: 10, borderRadius: '50%', bgcolor: 'primary.main', left: `calc(${((p.k - 1) / Math.max(1, p.n - 1)) * 100}% - 5px)` }} />
                          </Box>
                        </Box>
                      </Tooltip>
                    )}
                  </Box>
                </ButtonBase>
              )
            })}
          </Box>
        </Seccion>
      ))}
    </Box>
  )
}

// ── FUENTES ────────────────────────────────────────────────────────────────

export function Fuentes({ indice, ir }: Contexto) {
  const temaDe = (k: string) => indice.temas.find((t) => t.k === k)?.n ?? k
  const p = (t: ReactNode) => <Typography variant="body2" sx={{ mb: 1.25, maxWidth: '80ch', lineHeight: 1.65 }}>{t}</Typography>
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, mb: 0.5 }}>Fuentes y método</Typography>
      <Typography color="text.secondary" sx={{ mb: 2, maxWidth: '80ch' }}>Quién publica los datos del observatorio, cómo llega una cifra hasta aquí y qué no se le puede pedir. Una institución aparece UNA vez, con las líneas por las que publica (los microdatos del INEI y sus informes, el padrón de ESCALE y su biblioteca).</Typography>
      <Seccion titulo="Las instituciones" sub="Toda cifra lleva su fuente; aquí, qué aporta cada una y dónde consultarla.">
      <Box sx={rejilla(300)}>
        {indice.fuentes.map((f) => (
          <Tarjeta key={f.n}>
            <Typography sx={{ fontWeight: 600 }}>{f.n}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{cifra(f.ni, 0)} series</Typography>
            <Typography variant="caption" component="div" sx={{ mb: 1, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {f.temas.map((t) => <Link key={t} component="button" variant="caption" underline="hover" onClick={() => ir({ vista: 'explorar', tema: t }, { limpiar: true })}>{temaDe(t)}</Link>)}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              {f.estudios.slice(0, 4).map((e) => indice.estudios[e]?.titulo ?? e).join(' · ')}{f.estudios.length > 4 ? ` · y ${f.estudios.length - 4} estudios más` : ''}
            </Typography>
            {f.grafias && (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                Publica por {f.grafias.length} líneas: {f.grafias.map((g) => `${g.n} (${cifra(g.ni, 0)})`).join(' · ')}
              </Typography>
            )}
            {f.url && <Button size="small" sx={{ mt: 1 }} endIcon={<OpenInNewIcon fontSize="small" />} href={f.url} target="_blank" rel="noopener noreferrer">Portal de la fuente</Button>}
          </Tarjeta>
        ))}
      </Box>
      </Seccion>
      <Seccion titulo="De dónde sale cada cifra">
        {p('El observatorio no produce datos: reúne los que publican instituciones oficiales (INEI, BCRP, MEF, MINSA, Mininter y otras) y los que se calculan a partir de sus microdatos, con el método escrito. Cada cifra viene de un paquete de resultados con versión: si un estudio se corrige, se publica una versión nueva y la anterior no cambia, para que una cita siga diciendo lo mismo.')}
        {p(<><b>Dato</b>: la institución lo publicó tal cual. <b>Cálculo</b>: se obtuvo aquí a partir de cifras o microdatos de la fuente (una suma, un cociente, un indicador recalculado). <b>Estimación por encuesta</b>: viene de una muestra (ENAHO, ENDES, EPEN, ENAPRES) y tiene un margen de error.</>)}
      </Seccion>
      <Seccion titulo="Precisión de las encuestas">
        {p('Cada estimación de encuesta trae su error estándar de diseño, su intervalo de confianza al 95 % (la banda sombreada del gráfico de evolución) y su coeficiente de variación (CV). Con el criterio del INEI, una cifra con CV de hasta 15 % es firme; entre 15 % y 25 %, referencial; por encima, no publicable. Ninguna cifra se oculta por su calidad: se muestra con su marca en la ficha técnica.')}
      </Seccion>
      <Seccion titulo="Variables, territorios y comparabilidad">
        {p('Una variable es la misma medida en distintos territorios (la pobreza en cada departamento). Los departamentos van con su código oficial; Lima Metropolitana, Lima Provincias y Callao son territorios distintos de «Lima», y las ciudades, áreas y grupos (sexo, edad, nivel educativo) aparecen como cortes de la misma variable.')}
        {p('Comparar en el tiempo exige que la medida no haya cambiado: la ficha técnica de cada variable dice cuándo cambió el cuestionario, la muestra o la clasificación. En la ejecución presupuestal, el año en curso llega a la fecha de corte de la descarga y su tramo va punteado; los montos están en soles corrientes, sin descontar la inflación.')}
      </Seccion>
      <Seccion titulo="Términos del presupuesto">
        {p(<><b>PIA</b>: el presupuesto con que cada entidad abre el año. <b>PIM</b>: el presupuesto actualizado con las modificaciones del año. <b>Certificado</b>: lo reservado del PIM para un gasto. <b>Compromiso</b>: lo que la entidad se obligó a pagar. <b>Devengado</b>: el gasto reconocido como ejecutado. <b>Girado</b>: lo efectivamente pagado. <b>Avance</b>: devengado entre PIM, en porcentaje. Lima incluye el gasto del gobierno nacional radicado en la capital: su gasto por habitante no se compara con el de los demás departamentos.</>)}
      </Seccion>
      <Seccion titulo="Lo que no se le puede pedir">
        {p('La lectura automática y la correlación son descriptivas: dicen cuánto, dónde y si dos cifras se mueven juntas, no por qué. Una cifra departamental no habla de las provincias ni de los distritos. Las cifras de distintas fuentes pueden no ser comparables entre sí aunque midan algo parecido.')}
      </Seccion>
      <Seccion titulo="Cómo se produce" sub="Cada fase deja su resultado en una capa que la siguiente lee y que nunca se sobrescribe.">
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
          {FASES.map((f) => (
            <Box key={f.n} sx={{ px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', gap: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 48 }}>{f.n}</Typography>
              <Box><Typography variant="body2" sx={{ fontWeight: 600 }}>{f.nombre}</Typography><Typography variant="caption" color="text.secondary">{f.que}</Typography></Box>
            </Box>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Los paquetes de cada estudio, con sus insumos y su trazabilidad hasta el portal, están en <Link component="button" variant="caption" onClick={() => ir({ vista: 'gestion', sec: 'paquetes' }, { limpiar: true })}>Gestión de datos › Paquetes</Link>.</Typography>
      </Seccion>
    </Box>
  )
}

// ── MÉTODO ─────────────────────────────────────────────────────────────────

// ── MI COLECCIÓN y el modo presentación ────────────────────────────────────

/** Una vista guardada, pintada desde su consulta (la ficha o una comparación), sin sus controles de edición. */
export function VistaGuardada({ ctx, consulta }: { ctx: Contexto; consulta: string }) {
  const par = useMemo(() => { const p = new URLSearchParams(consulta); return ponerAlDia(p, ctx.indice) ?? p }, [consulta, ctx.indice])
  const ir: Ir = () => {}
  const sub = { ...ctx, par, ir }
  const vista = par.get('vista')
  if (vista === 'variable' || (vista === 'comparar' && (!par.get('modo') || par.get('modo') === 'territorios'))) {
    const v = ctx.indice.variables.find((w) => w.k === par.get('v'))
    return v ? <ExploradorFijo ctx={sub} v={v} /> : <Alert severity="info">Esta vista ya no está disponible.</Alert>
  }
  if (vista === 'comparar' && par.get('modo') === 'variables') return <CompararVariables {...sub} />
  if (vista === 'comparar' && par.get('modo') === 'relacion') return <Relacion {...sub} />
  if (vista === 'territorios' || (vista === 'territorial' && par.get('sec') === 'cifras')) return <Territorios {...sub} />
  return <Alert severity="info">Esta vista no se puede presentar.</Alert>
}

function ExploradorFijo({ ctx, v }: { ctx: Contexto; v: Variable }) {
  const { datos } = useTemas(ctx.indice, [v.t])
  const [ajustes, setAjustes] = useState(ajustesDe(ctx.par))
  const ts = (ctx.par.get('t') ?? '').split(',').filter((t) => v.r.some((r) => r[0] === t))
  if (!datos[v.t]) return <Cargando />
  return (
    <Explorador indice={ctx.indice} v={v} datos={datos[v.t]} territorios={ts.length ? ts : [v.r[0][0]]} ajustes={ajustes}
      alCambiar={(a) => setAjustes({ ...ajustes, ...a })} consulta={ctx.par.toString()} />
  )
}

export function Coleccion(ctx: Contexto) {
  // Con el anfitrión, en las consultas guardadas de la cuenta; si no, en el navegador (coleccionGuardada.ts).
  const { lista: cargada } = useColeccion()
  const lista = cargada ?? []
  const [diapositiva, setDiapositiva] = useState<number | null>(null)
  const [imprimiendo, setImprimiendo] = useState(false)
  useEffect(() => {
    if (!imprimiendo) return
    const t = setTimeout(() => { window.print(); setImprimiendo(false) }, 1500)
    return () => clearTimeout(t)
  }, [imprimiendo])
  useEffect(() => {
    if (diapositiva === null) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') setDiapositiva((d) => Math.min(lista.length - 1, (d ?? 0) + 1))
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setDiapositiva((d) => Math.max(0, (d ?? 0) - 1))
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [diapositiva, lista.length])
  const fallo = (e: unknown) => avisarBreve(e instanceof Error ? e.message : 'No se pudo.')
  const mover = (i: number) => { subirEnColeccion(lista, i).catch(fallo) }
  const quitar = (id: string) => { quitarDeColeccion(lista, id).catch(fallo) }
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
        <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, flex: 1 }}>Mi colección</Typography>
        <Button variant="contained" startIcon={<SlideshowOutlinedIcon />} disabled={!lista.length} onClick={() => setDiapositiva(0)}>Presentar</Button>
        <Button startIcon={<PrintOutlinedIcon />} disabled={!lista.length} onClick={() => setImprimiendo(true)}>Imprimir informe</Button>
      </Box>
      <Typography color="text.secondary" sx={{ mb: 2 }}>Las vistas que guardó con el botón de marcador de cada gráfico. Ordénelas, preséntelas una por una en una reunión o imprímalas juntas como informe.</Typography>
      {cargada === null && <Cargando texto="Cargando su colección…" />}
      {cargada !== null && !lista.length && <Alert severity="info">Aún no hay vistas guardadas. Abra una variable o una comparación y pulse «Guardar en Mi colección».</Alert>}
      <Box sx={{ border: lista.length ? '1px solid' : 0, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        {lista.map((g, i) => (
          <Box key={g.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography color="text.secondary" sx={{ width: 24 }}>{i + 1}</Typography>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Link component="button" onClick={() => ctx.ir(Object.fromEntries(new URLSearchParams(g.consulta)), { limpiar: true })} sx={{ textAlign: 'left', fontWeight: 600 }}>{g.titulo}</Link>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>guardada el {g.fecha}</Typography>
            </Box>
            <Tooltip title="Subir"><span><IconButton size="small" disabled={!i} onClick={() => mover(i)}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
            <Tooltip title="Quitar"><IconButton size="small" onClick={() => quitar(g.id)}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip>
          </Box>
        ))}
      </Box>
      {imprimiendo && (
        <Box sx={{ position: 'fixed', inset: 0, zIndex: 1600, overflow: 'auto', bgcolor: 'background.paper', p: 3, '@media print': { position: 'static', p: 0 } }}>
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>Informe: Mi colección</Typography>
          {lista.map((g) => (
            <Box key={g.id} sx={{ mb: 4, breakInside: 'avoid', pageBreakInside: 'avoid' }}>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>{g.titulo}</Typography>
              <VistaGuardada ctx={ctx} consulta={g.consulta} />
            </Box>
          ))}
        </Box>
      )}
      <Dialog open={diapositiva !== null} onClose={() => setDiapositiva(null)} fullScreen>
        {diapositiva !== null && lista[diapositiva] && (
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontWeight: 700, flex: 1, minWidth: 0 }} noWrap>{lista[diapositiva].titulo}</Typography>
              <Typography variant="body2" color="text.secondary">{diapositiva + 1} / {lista.length}</Typography>
              <IconButton disabled={!diapositiva} onClick={() => setDiapositiva(diapositiva - 1)} aria-label="Anterior"><ChevronLeftIcon /></IconButton>
              <IconButton disabled={diapositiva >= lista.length - 1} onClick={() => setDiapositiva(diapositiva + 1)} aria-label="Siguiente"><ChevronRightIcon /></IconButton>
              <IconButton onClick={() => setDiapositiva(null)} aria-label="Cerrar"><CloseIcon /></IconButton>
            </Box>
            <Box sx={{ flex: 1, overflow: 'auto', p: { xs: 2, sm: 4 }, maxWidth: 1400, width: '100%', mx: 'auto' }}>
              <VistaGuardada key={lista[diapositiva].id} ctx={ctx} consulta={lista[diapositiva].consulta} />
            </Box>
          </Box>
        )}
      </Dialog>
    </Box>
  )
}
