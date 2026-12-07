/**
 * GESTIÓN DE DATOS (2026-11-17; Edison: «todo datafw debemos manejarlo desde el Observatorio»; `docs/manejar-datafw.md`):
 * datafw entero desde el Observatorio, sin reescribirlo: se lee su catálogo y se LLAMAN sus órdenes. Solo el administrador.
 * Siete secciones, cada una en la dirección (`?vista=gestion&sec=…&sel=…`):
 *   fuentes    los conectores con sus fichas, su estado y su última adquisición; adquirir (simular → aplicar);
 *   catalogo   el catálogo SQLite: series y archivos con su procedencia, o variables del índice;
 *   pipeline   las fases 02 a 11: su estado, lanzar la 02 o la 03 sobre un archivo, su registro;
 *   paquetes   los paquetes de resultados: publicar una versión nueva, verificar, llevarlo a un escrito o al Observatorio;
 *   metodos    los métodos con su fundamento y su límite;
 *   calidad    revisiones (valores alterados), fecha de corte y la auditoría de una serie del BCRP;
 *   tareas     lo que se lanzó desde aquí, con su registro.
 * En el celular, la lista y el detalle se alternan (el detalle tiene su «Volver»); desde 900 px van lado a lado.
 */
import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, Switch, Tab, Table,
  TableBody, TableCell, TableHead, TableRow, Tabs, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { ListaCatalogo, type ItemCatalogo } from '@qillqa/tiqsi'
import { PERU, type Indice } from './datos'
import { Cargando, INTRO, type Contexto, type Ir } from './vistas'
import DialogoOrden, { Registro, useTarea, type PedidoOrden } from './DialogoOrden'
import { CalidadPublicada, Definiciones } from './datoslab'
import { VISTAS, cambiosDeSeleccion, facetasPaquetes, registroDePaquete, seleccionDe, territoriosPorPaquete } from './facetasObservatorio'
import { BotonFiltros, LineaFiltros } from './filtros'
import { filtrarFacetas, type Seleccion } from '@qillqa/tiqsi'
import { FASES,
  ESTADO_FUENTE, RECETA, SECCIONES, VEREDICTO, conReceta, cuantos, entero, fecha, hace, lineaOrden, peso, seccionDe, serieValida, seriesDe,
  type Calidad as TCalidad, type Catalogo as TCatalogo, type Conector, type Dataset, type Escrito, type Metodo, type Paquete, type Resumen, type Tarea, type Variable,
} from './gestion'
import * as G from './gestionApi'

interface Props { ir: Ir; par: URLSearchParams; indice: Indice | null; pedir?: Pedir; vuelta?: number }
type Pedir = (p: PedidoOrden) => void
const ANCHO_LISTA = 380
const nada: Pedir = () => undefined

// ── piezas comunes ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Lista y detalle: lado a lado desde 900 px; en el celular, el detalle reemplaza a la lista. */
function Panel({ lista, detalle, abierto, alVolver }: { lista: ReactNode; detalle: ReactNode; abierto: boolean; alVolver: () => void }) {
  const ancha = useMediaQuery('(min-width:900px)')
  if (!ancha) {
    return abierto ? (
      <Box sx={{ minWidth: 0 }}>
        <Button startIcon={<ArrowBackIcon />} onClick={alVolver} sx={{ mb: 1, minHeight: 44, ml: -1 }}>Volver a la lista</Button>
        {detalle}
      </Box>
    ) : <Box sx={{ minWidth: 0 }}>{lista}</Box>
  }
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: `${ANCHO_LISTA}px minmax(0, 1fr)`, gap: 3, alignItems: 'start' }}>
      <Box sx={{ minWidth: 0, position: 'sticky', top: 0 }}>{lista}</Box>
      <Box sx={{ minWidth: 0 }}>{detalle ?? <Typography color="text.secondary" sx={{ py: 6, textAlign: 'center' }}>Elija uno de la lista.</Typography>}</Box>
    </Box>
  )
}

const Titulo = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <Box sx={{ mb: 1.5 }}>
    <Typography component="h2" sx={{ fontSize: { xs: 16, sm: 20 }, fontWeight: 700, lineHeight: 1.25, wordBreak: 'break-word' }}>{children}</Typography>
    {sub && <Typography variant="body2" color="text.secondary" component="div" sx={{ mt: 0.5, wordBreak: 'break-word' }}>{sub}</Typography>}
  </Box>
)

const Bloque = ({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) => (
  <Box component="section" sx={{ mt: 2.5 }}>
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 0.75 }}>
      <Typography sx={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{titulo}</Typography>
      {accion}
    </Box>
    {children}
  </Box>
)

/** Una fila «etiqueta: valor» para una ficha. */
const Dato = ({ k, children }: { k: string; children: ReactNode }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '160px minmax(0, 1fr)' }, gap: { xs: 0, sm: 1.5 }, py: 0.5, borderBottom: '1px solid', borderColor: 'divider' }}>
    <Typography variant="body2" color="text.secondary">{k}</Typography>
    <Typography variant="body2" component="div" sx={{ minWidth: 0, wordBreak: 'break-word' }}>{children}</Typography>
  </Box>
)

/** Una tabla corta que en el celular se desplaza de lado dentro de su caja, no la página. */
function Tabla({ cabeza, filas }: { cabeza: string[]; filas: ReactNode[][] }) {
  return (
    <Box sx={{ overflowX: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: '8px' }}>
      <Table size="small" sx={{ '& td, & th': { fontSize: 13, whiteSpace: 'nowrap' } }}>
        <TableHead><TableRow>{cabeza.map((c) => <TableCell key={c} sx={{ fontWeight: 600 }}>{c}</TableCell>)}</TableRow></TableHead>
        <TableBody>{filas.map((f, i) => <TableRow key={i}>{f.map((c, j) => <TableCell key={j}>{c}</TableCell>)}</TableRow>)}</TableBody>
      </Table>
    </Box>
  )
}

const Acciones = ({ children }: { children: ReactNode }) => (
  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5, '& .MuiButton-root': { minHeight: { xs: 44, sm: 36 } } }}>{children}</Box>
)

function useCarga<T>(cargar: () => Promise<T>, deps: unknown[]): { datos: T | undefined; error: string; recargar: () => void } {
  const [datos, setDatos] = useState<T>()
  const [error, setError] = useState('')
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    setError('')
    cargar().then((d) => { if (vivo) setDatos(d) }).catch((e) => { if (vivo) setError((e as Error).message) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vuelta])
  return { datos, error, recargar: useCallback(() => setVuelta((v) => v + 1), []) }
}

function TextoDialogo({ titulo, texto, alCerrar }: { titulo: string; texto: string | null; alCerrar: () => void }) {
  const angosta = useMediaQuery('(max-width:600px)')
  return (
    <Dialog open={texto !== null} onClose={alCerrar} fullWidth maxWidth="md" fullScreen={angosta}>
      <DialogTitle sx={{ fontSize: 16, fontWeight: 600 }}>{titulo}</DialogTitle>
      <DialogContent><Registro texto={texto ?? ''} alto="70vh" /></DialogContent>
      <DialogActions><Button onClick={alCerrar} sx={{ minHeight: { xs: 44, sm: 36 } }}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}

// ── fuentes ────────────────────────────────────────────────────────────────────────────────────────────────────────

function Fuentes({ ir, par, pedir = nada, vuelta }: Props) {
  const { datos, error } = useCarga(G.conectores, [vuelta])
  const sel = par.get('sel') ?? ''
  const c = datos?.find((x) => x.conector === sel)
  const items: ItemCatalogo[] = (datos ?? []).map((x) => ({
    clave: x.conector, titulo: x.nombre, activo: x.conector === sel,
    descripcion: `${ESTADO_FUENTE[x.estado] ?? x.estado} · ${cuantos(x.datasets, 'dataset', 'datasets')}${x.errores ? ` · ${x.errores} con error` : ''}`,
    meta: hace(x.ultima), grupo: conReceta(x.familia) ? 'Se adquieren desde aquí' : 'Con la actualización general',
  }))
  const lista = (
    <>
      <Acciones>
        <Button variant="outlined" onClick={() => pedir({ accion: 'actualizar_todo', parametros: {}, titulo: 'Actualizar todas las fuentes (Fase 01)', aplicar: 'Descargar' })}>Actualizar todas las fuentes</Button>
      </Acciones>
      <Box sx={{ mt: 1.5 }}>
        {error ? <Alert severity="error">{error}</Alert> : !datos ? <Cargando texto="Leyendo los conectores…" /> :
          <ListaCatalogo items={items} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })} placeholder="Buscar un conector o una fuente" />}
      </Box>
    </>
  )
  return <Panel lista={lista} abierto={Boolean(c)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })} detalle={c ? <DetalleConector c={c} pedir={pedir} /> : null} />
}

function DetalleConector({ c, pedir }: { c: Conector; pedir: Pedir }) {
  const [registro, setRegistro] = useState<string | null>(null)
  const [series, setSeries] = useState('')
  const [desde, setDesde] = useState('')
  const [flujo, setFlujo] = useState('')
  const [clave, setClave] = useState('')
  const [ids, setIds] = useState('')
  useEffect(() => { setSeries(''); setDesde(''); setFlujo(''); setClave(''); setIds('') }, [c.conector])
  const lasSeries = seriesDe(series)
  const malas = lasSeries.filter((s) => !serieValida(s))
  return (
    <Box>
      <Titulo sub={`connectors/${c.conector}/ · ${RECETA[c.familia]}`}>{c.nombre}</Titulo>
      <Dato k="Estado de la fuente">{ESTADO_FUENTE[c.estado] ?? c.estado}{c.verificado_el ? `, verificada el ${fecha(c.verificado_el)}` : ''}</Dato>
      <Dato k="Última adquisición">{c.ultima ? `${fecha(c.ultima)} (${hace(c.ultima)})` : 'nunca'}</Dato>
      <Dato k="En el catálogo">{entero(c.datasets)} datasets{c.errores ? `, ${c.errores} con error` : ''}</Dato>
      <Dato k="Su registro">{c.registro ? <Link component="button" variant="body2" onClick={() => G.registroConector(c.registro as string).then(setRegistro).catch((e) => setRegistro(String(e)))}>{c.registro}</Link> : 'sin registro todavía'}</Dato>
      <Bloque titulo={c.fuentes.length > 1 ? 'Sus fuentes' : 'Su ficha'}>
        {c.fuentes.length === 0 && <Typography variant="body2" color="text.secondary">Sin ficha en sources/: datafw la pide para todo conector (regla 4).</Typography>}
        {c.fuentes.map((f) => (
          <Typography key={f.id} variant="body2" component="div" sx={{ py: 0.5 }}>
            <b>{f.name ?? f.id}</b>{f.short_name ? ` (${f.short_name})` : ''}
            <Typography variant="caption" color="text.secondary" component="div">
              sources/{f.ambito}/{f.id}.yaml · {ESTADO_FUENTE[f.estado_fuente ?? ''] ?? f.estado_fuente ?? 'sin estado'}{f.update_frequency ? ` · ${f.update_frequency}` : ''}
              {f.url && <> · <Link href={f.url} target="_blank" rel="noopener noreferrer">portal <OpenInNewIcon sx={{ fontSize: 12, verticalAlign: 'middle' }} /></Link></>}
            </Typography>
          </Typography>
        ))}
      </Bloque>
      <Bloque titulo="Adquirir o actualizar">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1, maxWidth: INTRO }}>
          Primero se simula: datafw dice qué bajaría sin escribir nada. Después, si es lo que quiere, se aplica. Poco a poco, dataset a dataset (regla 0).
        </Typography>
        {c.familia === 'bcrp' && (
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 140px' }, maxWidth: 560 }}>
            <TextField size="small" label="Códigos de serie" placeholder="PN01207PM, PD04638PD" value={series} onChange={(e) => setSeries(e.target.value)}
              error={malas.length > 0} helperText={malas.length ? `No es un código del BCRP: ${malas.join(', ')}` : 'Hasta 20, separados por coma'} />
            <TextField size="small" label="Desde (opcional)" placeholder="2015 o 2015-1" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </Box>
        )}
        {c.familia === 'sdmx' && (
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, maxWidth: 640 }}>
            <TextField size="small" label="Flujo de datos" placeholder="NAMA_10_GDP" value={flujo} onChange={(e) => setFlujo(e.target.value)} />
            <TextField size="small" label="Clave (opcional)" placeholder="A.CP_MEUR.B1GQ.PE" value={clave} onChange={(e) => setClave(e.target.value)} />
            <TextField size="small" label="Desde (opcional)" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </Box>
        )}
        {c.familia === 'masivo' && (
          <TextField size="small" label="Datasets (opcional)" placeholder="vacío = los activos" value={ids} onChange={(e) => setIds(e.target.value)} sx={{ maxWidth: 420, width: '100%' }} />
        )}
        {!conReceta(c.familia) && (
          <Typography variant="body2" color="text.secondary">Este conector no tiene receta en esta pantalla: se pone al día con «Actualizar todas las fuentes», que también simula primero.</Typography>
        )}
        {conReceta(c.familia) && (
          <Acciones>
            <Button variant="contained" disabled={(c.familia === 'bcrp' && (!lasSeries.length || malas.length > 0)) || (c.familia === 'sdmx' && !flujo.trim())}
              onClick={() => pedir(c.familia === 'bcrp'
                ? { accion: 'bcrp_descargar', parametros: { series: lasSeries.join(','), desde: desde.trim() || undefined }, titulo: `BCRP: adquirir ${lasSeries.join(', ')}`, aplicar: 'Descargar' }
                : c.familia === 'sdmx'
                  ? { accion: 'sdmx_descargar', parametros: { conector: c.conector, dataflow: flujo.trim(), clave: clave.trim() || undefined, desde: desde.trim() || undefined }, titulo: `${c.nombre}: adquirir ${flujo.trim()}`, aplicar: 'Descargar' }
                  : { accion: 'masivo_descargar', parametros: { conector: c.conector, datasets: ids.trim() || undefined }, titulo: `${c.nombre}: actualizar sus datasets`, aplicar: 'Descargar' })}>
              Simular la adquisición
            </Button>
          </Acciones>
        )}
      </Bloque>
      <TextoDialogo titulo={`Registro de ${c.conector}`} texto={registro} alCerrar={() => setRegistro(null)} />
    </Box>
  )
}

// ── catálogo ───────────────────────────────────────────────────────────────────────────────────────────────────────

function useDemorado(v: string, ms = 300) {
  const [d, setD] = useState(v)
  useEffect(() => { const t = window.setTimeout(() => setD(v), ms); return () => window.clearTimeout(t) }, [v, ms])
  return d
}

/** Las cuentas de un filtro como una línea de enlaces; lo puesto, como pastilla que se quita de un toque. */
function LineaCuentas({ cuentas, puesto, alPoner, nombre }: { cuentas: { valor: string; n: number }[]; puesto: string; alPoner: (v: string) => void; nombre: string }) {
  if (puesto) return <Chip size="small" label={`${nombre}: ${puesto}`} onDelete={() => alPoner('')} sx={{ mr: 1, mb: 0.5 }} />
  const visibles = cuentas.filter((c) => c.valor).slice(0, 8)
  if (visibles.length < 2) return null
  return (
    <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
      {nombre}: {visibles.map((c, i) => <span key={c.valor}>{i ? ' · ' : ''}<Link component="button" variant="caption" underline="hover" onClick={() => alPoner(c.valor)}>{c.valor}</Link> {entero(c.n)}</span>)}
    </Typography>
  )
}

function CatalogoVista({ ir, par, pedir = nada, vuelta }: Props) {
  const [q, setQ] = useState(par.get('q') ?? '')
  const qd = useDemorado(q)
  const modo = par.get('modo') === 'variables' ? 'variables' : 'series'
  const inst = par.get('inst') ?? '', frec = par.get('frec') ?? ''
  const [mas, setMas] = useState(0)
  const [filas, setFilas] = useState<TCatalogo | null>(null)
  const [vars, setVars] = useState<Variable[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { setMas(0) }, [qd, inst, frec])
  useEffect(() => {
    setError('')
    if (modo === 'variables') {
      if (qd.trim().length < 2) { setVars([]); return }
      G.variables(qd).then(setVars).catch((e) => setError((e as Error).message))
      return
    }
    G.catalogo({ q: qd, institucion: inst, frecuencia: frec, desde: mas })
      .then((r) => setFilas((ant) => (mas && ant ? { ...r, filas: [...ant.filas, ...r.filas] } : r)))
      .catch((e) => setError((e as Error).message))
  }, [qd, inst, frec, mas, modo])
  const sel = par.get('sel') ?? ''
  const items: ItemCatalogo[] = modo === 'variables'
    ? (vars ?? []).map((v) => ({ clave: `${v.dataset_id}`, titulo: `${v.variable}${v.etiqueta ? `: ${v.etiqueta}` : ''}`, descripcion: `${v.dataset_id}${v.tabla ? ` · ${v.tabla}` : ''}`, activo: v.dataset_id === sel }))
    : (filas?.filas ?? []).map((f) => ({
      clave: f.dataset_id, titulo: f.dataset_name || f.dataset_id, activo: f.dataset_id === sel,
      descripcion: [f.dataset_id, f.frequency, f.period].filter(Boolean).join(' · '), meta: hace(f.last_download),
    }))
  const lista = (
    <>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
        <TextField size="small" value={q} onChange={(e) => setQ(e.target.value)} placeholder={modo === 'variables' ? 'Buscar una variable: ingreso, anemia…' : 'Buscar una serie o un archivo: PBI, ENAHO…'} sx={{ flex: '1 1 220px' }} />
        <ToggleButtonGroup size="small" exclusive value={modo} onChange={(_e, v) => v && ir({ modo: v === 'series' ? undefined : v, sel: undefined }, { reemplazar: true })}>
          <ToggleButton value="series" sx={{ textTransform: 'none', px: 1.5 }}>Series</ToggleButton>
          <ToggleButton value="variables" sx={{ textTransform: 'none', px: 1.5 }}>Variables</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      {modo === 'series' && filas && (
        <>
          <LineaCuentas nombre="Institución" cuentas={filas.instituciones} puesto={inst} alPoner={(v) => ir({ inst: v || undefined, sel: undefined }, { reemplazar: true })} />
          <LineaCuentas nombre="Frecuencia" cuentas={filas.frecuencias} puesto={frec} alPoner={(v) => ir({ frec: v || undefined, sel: undefined }, { reemplazar: true })} />
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>{entero(filas.total)} en el catálogo{filas.filas.length < filas.total ? `, se ven ${entero(filas.filas.length)}` : ''}</Typography>
        </>
      )}
      {error ? <Alert severity="error">{error}</Alert> : (modo === 'series' ? !filas : vars === null) ? <Cargando texto="Leyendo el catálogo…" /> :
        <ListaCatalogo items={items} buscar={false} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })}
          vacio={modo === 'variables' && qd.trim().length < 2 ? 'Escriba al menos dos letras.' : 'Nada coincide.'} />}
      {modo === 'series' && filas && filas.filas.length < filas.total && <Button onClick={() => setMas(filas.filas.length)} sx={{ mt: 1, minHeight: 44 }}>Ver más</Button>}
    </>
  )
  return <Panel lista={lista} abierto={Boolean(sel)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })} detalle={sel ? <DetalleDataset id={sel} pedir={pedir} vuelta={vuelta} /> : null} />
}

function DetalleDataset({ id, pedir, vuelta }: { id: string; pedir: Pedir; vuelta?: number }) {
  const { datos: d, error, recargar } = useCarga<Dataset>(() => G.dataset(id), [id, vuelta])
  const [todas, setTodas] = useState(false)
  if (error) return <Alert severity="error">{error}</Alert>
  if (!d || (d.dataset.dataset_id !== id && !d.alias.includes(id))) return <Cargando texto="Leyendo el dataset…" />
  const f = d.dataset
  const codigo = f.institution === 'bcrp' ? f.dataset_id.split('/').pop() ?? '' : ''
  const fase = (accion: 'fase_auditar' | 'fase_metadatos', nombre: string, rehacer: boolean) =>
    pedir({ accion, parametros: { ruta: d.ruta, rehacer }, titulo: `${nombre}: ${d.ruta.split('/').pop()}`, aplicar: 'Correr la fase' })
  const cob = d.almacen[0]
  return (
    <Box>
      <Titulo sub={<>{f.dataset_id}{d.alias.length ? <> · también {d.alias.slice(0, 2).join(', ')}{d.alias.length > 2 ? ` y ${d.alias.length - 2} más` : ''}</> : null}</>}>{f.dataset_name || f.dataset_id}</Titulo>
      <Dato k="Institución">{f.institution}</Dato>
      <Dato k="Frecuencia y periodo">{[f.frequency, f.period].filter(Boolean).join(' · ') || '—'}</Dato>
      <Dato k="Cobertura">{cob ? `${cob.cubre_desde ?? '?'} a ${cob.cubre_hasta ?? '?'} · versión ${cob.version} · bajada el ${fecha(cob.bajado)}` : 'sin registro en el almacén'}</Dato>
      <Dato k="Observaciones">{entero(f.n_obs)} · {f.original_format ?? '—'} · {peso(f.file_size)}</Dato>
      <Dato k="Archivo">{f.file_path ?? '—'}</Dato>
      <Dato k="Procedencia">{d.procedencia ? <>{d.procedencia.url ? <Link href={d.procedencia.url} target="_blank" rel="noopener noreferrer" sx={{ wordBreak: 'break-all' }}>{d.procedencia.url}</Link> : null} · {fecha(d.procedencia.fecha)} · versión {d.procedencia.version} · sha256 {d.procedencia.sha256.slice(0, 12)}…{d.procedencia.licencia ? <Typography variant="caption" color="text.secondary" component="div">{d.procedencia.licencia}</Typography> : null}</> : 'sin fila en su _procedencia.csv'}</Dato>
      <Bloque titulo="Fases">
        <Tabla cabeza={['Fase', 'Estado', '']} filas={d.fases.map((x) => [
          `${x.fase} · ${x.nombre}`,
          x.hecha ? `hecha el ${fecha(x.fecha)}${x.al_dia === false ? ' (el archivo cambió después)' : ''}${x.avisos ? `, ${x.avisos} avisos` : ''}${x.variables != null ? `, ${entero(x.variables)} variables` : ''}` : 'pendiente',
          x.fase === '02' || x.fase === '03'
            ? <Button size="small" disabled={!d.ruta} onClick={() => fase(x.fase === '02' ? 'fase_auditar' : 'fase_metadatos', x.fase === '02' ? 'Fase 02, auditoría' : 'Fase 03, metadatos', x.hecha && x.al_dia === false)}>{x.hecha ? (x.al_dia === false ? 'Rehacer' : 'Ver plan') : 'Correr'}</Button>
            : <Typography variant="caption" color="text.secondary">con su spec en datafw</Typography>,
        ])} />
      </Bloque>
      <Bloque titulo={`Descargas (${d.descargas.length})`}>
        {d.descargas.length ? <Tabla cabeza={['Fecha', 'Resultado', 'Obs.', 'Peso']} filas={d.descargas.slice(0, todas ? 20 : 5).map((x) => [fecha(x.fecha), x.resultado, entero(x.n_obs), peso(x.bytes)])} />
          : <Typography variant="body2" color="text.secondary">Sin descargas registradas.</Typography>}
        {d.descargas.length > 5 && !todas && <Button size="small" onClick={() => setTodas(true)}>Ver las {d.descargas.length}</Button>}
      </Bloque>
      <Bloque titulo={`Revisiones (${d.revisiones.length})`}>
        {d.revisiones.length ? <Tabla cabeza={['Versión', 'Veredicto', 'Comunes', 'Alterados', 'Registrada']} filas={d.revisiones.slice(0, 8).map((r) => [`${r.de_version} → ${r.a_version}`, VEREDICTO[r.veredicto] ?? r.veredicto, entero(r.n_comunes), entero(r.alterado), fecha(r.registrado_el)])} />
          : <Typography variant="body2" color="text.secondary">Ninguna versión nueva cambió valores ya publicados.</Typography>}
      </Bloque>
      {d.variables.length > 0 && (
        <Bloque titulo={`Variables (${d.variables.length}${d.variables.length === 200 ? '+' : ''})`}>
          <Tabla cabeza={['Variable', 'Etiqueta', 'Tabla']} filas={d.variables.slice(0, 40).map((v) => [v.variable, v.etiqueta, v.tabla])} />
        </Bloque>
      )}
      <Acciones>
        {codigo && serieValida(codigo) && <Button variant="outlined" onClick={() => pedir({ accion: 'bcrp_auditar', parametros: { serie: codigo }, titulo: `Calidad de la serie ${codigo}`, soloLee: true })}>Huecos y revisiones de la serie</Button>}
        {codigo && serieValida(codigo) && <Button variant="outlined" onClick={() => pedir({ accion: 'bcrp_descargar', parametros: { series: codigo }, titulo: `BCRP: actualizar ${codigo}`, aplicar: 'Descargar' })}>Actualizar la serie</Button>}
        <Button onClick={recargar}>Volver a leer</Button>
      </Acciones>
    </Box>
  )
}

// ── fases ──────────────────────────────────────────────────────────────────────────────────────────────────────────


function Fases({ pedir = nada, ir, vuelta }: Props) {
  const [ruta, setRuta] = useState('')
  const { datos: tareas } = useCarga(G.tareas, [vuelta])
  const deFases = (tareas ?? []).filter((t) => t.tipo.startsWith('fase_')).slice(0, 8)
  return (
    <Box sx={{ maxWidth: 980 }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>
        Las fases 02 y 03 se lanzan desde aquí sobre un archivo; de la 04 en adelante, cada una corre con la decisión de una
        persona escrita en su spec de datafw, y aquí se ve su estado. Qué hace cada fase se explica una sola vez, en «Fuentes
        y método» (datafw decisiones §8.41).
      </Typography>
      <Tabla cabeza={['Fase', 'Qué hace', '']} filas={FASES.map((f) => [
        <span key="n"><b>{f.n}</b> {f.nombre}</span>,
        <Typography key="q" variant="body2" sx={{ whiteSpace: 'normal', minWidth: 220 }}>{f.que}</Typography>,
        f.estado ? <Button key="e" size="small" onClick={() => pedir({ accion: 'fase_estado', parametros: { fase: f.estado }, titulo: `Fase ${f.n}: su estado`, soloLee: true })}>Ver su estado</Button> : '',
      ])} />
      <Bloque titulo="Lanzar la 02 o la 03 sobre un archivo">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>La ruta va relativa a data/raw/. También se lanza desde la ficha de cada serie, en el Catálogo.</Typography>
        <TextField size="small" fullWidth value={ruta} onChange={(e) => setRuta(e.target.value)} placeholder="bcrp/pbi-gasto/PM04860AA_pbi-millones-2007_anual.json" sx={{ maxWidth: 640 }} />
        <Acciones>
          <Button variant="outlined" disabled={!ruta.trim()} onClick={() => pedir({ accion: 'fase_auditar', parametros: { ruta: ruta.trim() }, titulo: 'Fase 02, auditoría', aplicar: 'Correr la fase' })}>Auditar (02)</Button>
          <Button variant="outlined" disabled={!ruta.trim()} onClick={() => pedir({ accion: 'fase_metadatos', parametros: { ruta: ruta.trim() }, titulo: 'Fase 03, metadatos', aplicar: 'Correr la fase' })}>Metadatos (03)</Button>
        </Acciones>
      </Bloque>
      <Bloque titulo="Lo último que corrió" accion={<Link component="button" variant="body2" onClick={() => ir({ sec: 'tareas', sel: undefined })}>Todas las tareas</Link>}>
        {deFases.length ? <ListaCatalogo items={deFases.map(itemTarea)} buscar={false} alElegir={(i) => ir({ sec: 'tareas', sel: i.clave })} />
          : <Typography variant="body2" color="text.secondary">Ninguna fase se lanzó todavía desde aquí.</Typography>}
      </Bloque>
    </Box>
  )
}

// ── paquetes ───────────────────────────────────────────────────────────────────────────────────────────────────────

function Paquetes({ ir, par, pedir = nada, indice, vuelta }: Props) {
  const { datos, error, recargar } = useCarga(G.paquetes, [vuelta])
  const sel = par.get('sel') ?? ''
  const p = datos?.find((x) => x.estudio === sel)
  // Los filtros que traía el catálogo de la sección «Datos» (institución, categoría, territorio, frecuencia, periodo):
  // son los mismos paquetes, así que viven donde se operan (§8.46).
  const filtros = useMemo(() => (indice ? facetasPaquetes(indice) : []), [indice])
  const eleccion = useMemo(() => (indice ? seleccionDe('paquetes', par, indice, PERU) : {}), [indice, par])
  const registros = useMemo(() => {
    if (!indice) return []
    const terrs = territoriosPorPaquete(indice)
    return Object.entries(indice.estudios).map(([slug, e]) => registroDePaquete(indice, slug, e, terrs.get(slug)))
  }, [indice])
  const pasan = useMemo(() => new Set(filtrarFacetas(registros, filtros, eleccion).map((r) => String(r.id))), [registros, filtros, eleccion])
  const hayFiltro = Object.keys(eleccion).length > 0
  const ponerSel = (x: Seleccion) => ir(cambiosDeSeleccion('paquetes', x), { reemplazar: true })
  const items: ItemCatalogo[] = (datos ?? []).filter((x) => !hayFiltro || pasan.has(x.estudio)).map((x) => ({
    clave: x.estudio, titulo: x.titulo, activo: x.estudio === sel,
    descripcion: [x.estudio, cuantos(x.contiene.indicadores, 'indicador', 'indicadores'), x.contiene.figuras ? cuantos(x.contiene.figuras, 'figura', 'figuras') : '',
      x.contiene.tablas ? cuantos(x.contiene.tablas, 'tabla', 'tablas') : ''].filter(Boolean).join(' · '),
    meta: x.ultima ?? 'sin publicar',
  }))
  const lista = error ? <Alert severity="error">{error}</Alert> : !datos ? <Cargando texto="Leyendo los paquetes…" /> : (
    <Box>
      {indice && (
        <Box sx={{ mb: 1 }}>
          <BotonFiltros facetas={filtros} registros={registros} seleccion={eleccion} alCambiar={ponerSel} vista={VISTAS.paquetes} titulo="Filtros de los paquetes" />
          <Box sx={{ mt: 0.5 }}><LineaFiltros facetas={filtros} registros={registros} seleccion={eleccion} alCambiar={ponerSel} objeto="paquetes" /></Box>
        </Box>
      )}
      <ListaCatalogo items={items} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })} placeholder="Buscar un paquete" />
    </Box>
  )
  return <Panel lista={lista} abierto={Boolean(p)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })}
    detalle={p ? <DetallePaquete p={p} pedir={pedir} ir={ir} indice={indice} alCambiar={recargar} /> : null} />
}

const SINGULAR = { indicadores: 'indicador', figuras: 'figura', tablas: 'tabla', mapas: 'mapa', modelos: 'modelo' } as const

function DetallePaquete({ p, pedir, ir, indice, alCambiar }: { p: Paquete; pedir: Pedir; ir: Ir; indice: Indice | null; alCambiar: () => void }) {
  const [escritos, setEscritos] = useState(false)
  const enObservatorio = indice?.estudios[p.estudio]
  const alDia = enObservatorio?.version === p.ultima
  return (
    <Box>
      <Titulo sub={`${p.paquete ?? p.estudio}${p.fecha ? ` · ${fecha(p.fecha)}` : ''}${p.firma ? ` · firma ${p.firma.slice(0, 12)}` : ''}`}>{p.titulo}</Titulo>
      <Dato k="Versiones">{p.versiones.join(', ') || 'ninguna publicada'}</Dato>
      <Dato k="Trae">{(Object.entries(p.contiene) as [keyof typeof SINGULAR, number][]).filter(([, n]) => n).map(([k, n]) => cuantos(n, SINGULAR[k], k)).join(' · ') || '—'}{p.avisos ? ` · ${cuantos(p.avisos, 'aviso', 'avisos')}` : ''}</Dato>
      <Dato k="En el Observatorio">{enObservatorio ? (alDia ? `al día (${enObservatorio.version})` : `muestra ${enObservatorio.version}; datafw ya publicó ${p.ultima}`) : 'todavía no'}</Dato>
      {p.n_insumos > 0 && (
        <Dato k={`Insumos (${p.n_insumos})`}>
          {p.insumos.slice(0, 12).map((i, k) => <span key={i}>{k ? ' · ' : ''}<Link component="button" variant="body2" onClick={() => ir({ sec: 'catalogo', sel: i, modo: undefined, q: undefined })}>{i}</Link></span>)}
          {p.n_insumos > 12 ? ` y ${p.n_insumos - 12} más` : ''}
        </Dato>
      )}
      <Bloque titulo="Llevarlo a donde se usa">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5, maxWidth: INTRO }}>
          A un escrito de Yachay: se abre su «Cifras y tablas» con este paquete elegido; allí se ve qué cambia antes de importarlo y se citan sus figuras, tablas y cifras con su fuente.
        </Typography>
        <Acciones>
          <Button variant="contained" disabled={!p.paquete} onClick={() => setEscritos(true)}>Llevar a un escrito</Button>
          {enObservatorio && alDia
            ? <Button variant="outlined" onClick={() => ir({ vista: 'datos', sec: 'catalogo', est: p.estudio, sel: undefined }, { limpiar: true })}>Verlo en el Observatorio</Button>
            : <Button variant="outlined" onClick={() => pedir({ accion: 'observatorio_generar', parametros: {}, titulo: 'Poner al día los datos del Observatorio', aplicar: 'Poner al día' })}>Ponerlo en el Observatorio</Button>}
        </Acciones>
      </Bloque>
      <Bloque titulo="Versionar y verificar">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5, maxWidth: INTRO }}>
          Un paquete publicado no se sobrescribe: si los datos cambiaron, su estudio publica la versión siguiente. Primero se simula (el estudio corre sin publicar); un estudio nuevo se escribe en datafw.
        </Typography>
        <Acciones>
          <Button variant="outlined" onClick={() => pedir({ accion: 'estudio_publicar', parametros: { estudio: p.estudio }, titulo: `Publicar una versión nueva de ${p.estudio}`, aplicar: 'Publicar' })}>Publicar una versión nueva</Button>
          <Button onClick={() => pedir({ accion: 'paquete_verificar', parametros: { estudio: p.estudio }, titulo: `Verificar ${p.paquete}`, soloLee: true })}>Verificar su firma</Button>
          <Button onClick={() => pedir({ accion: 'paquete_auditar', parametros: { estudio: p.estudio }, titulo: `Auditar los insumos de ${p.estudio}`, soloLee: true })}>¿Sus insumos cambiaron?</Button>
          <Button onClick={alCambiar}>Volver a leer</Button>
        </Acciones>
      </Bloque>
      <ElegirEscrito paquete={escritos ? p.paquete : null} alCerrar={() => setEscritos(false)} />
    </Box>
  )
}

function ElegirEscrito({ paquete, alCerrar }: { paquete: string | null; alCerrar: () => void }) {
  const angosta = useMediaQuery('(max-width:600px)')
  const navegar = useNavigate()
  const [r, setR] = useState<{ hay: boolean; escritos: Escrito[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setR(null); setError('')
    if (paquete) G.escritos(paquete).then(setR).catch((e) => setError((e as Error).message))
  }, [paquete])
  const items: ItemCatalogo[] = (r?.escritos ?? []).map((e) => ({
    clave: e.ruta, titulo: e.titulo, grupo: e.tipo_nombre, meta: fecha(e.creado), deshabilitado: !e.edita,
    descripcion: `${e.visibilidad === 'equipo' ? 'del equipo' : 'personal'}${e.edita ? '' : ' · solo lectura para su cuenta'}`,
  }))
  return (
    <Dialog open={Boolean(paquete)} onClose={alCerrar} fullWidth maxWidth="sm" fullScreen={angosta}>
      <DialogTitle sx={{ fontSize: 16, fontWeight: 600 }}>Llevar {paquete} a un escrito</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error">{error}</Alert>}
        {!r && !error && <Cargando texto="Leyendo los escritos…" />}
        {r && !r.hay && <Alert severity="info">Este anfitrión no tiene Yachay: los escritos viven allí.</Alert>}
        {r?.hay && <ListaCatalogo items={items} alElegir={(i) => { alCerrar(); navegar(i.clave) }} placeholder="Buscar un escrito" vacio="No hay escritos que pueda abrir." />}
      </DialogContent>
      <DialogActions><Button onClick={alCerrar} sx={{ minHeight: { xs: 44, sm: 36 } }}>Cancelar</Button></DialogActions>
    </Dialog>
  )
}

// ── métodos ────────────────────────────────────────────────────────────────────────────────────────────────────────

const AREA: Record<string, string> = {
  distribucion: 'Distribución', econometria: 'Econometría', encuestas: 'Encuestas', estadistica: 'Estadística', geo: 'Geografía',
  indicadores: 'Indicadores', series: 'Series de tiempo',
}

function Metodos({ ir, par }: Props) {
  const { datos, error } = useCarga(G.metodos, [])
  const sel = par.get('sel') ?? ''
  const m = datos?.find((x) => x.modulo === sel)
  const items: ItemCatalogo[] = (datos ?? []).map((x) => ({ clave: x.modulo, titulo: x.nombre.replace(/_/g, ' '), descripcion: x.descripcion, grupo: AREA[x.area] ?? x.area, activo: x.modulo === sel }))
  const lista = error ? <Alert severity="error">{error}</Alert> : !datos ? <Cargando texto="Leyendo los métodos…" /> :
    <ListaCatalogo items={items} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })} placeholder="Buscar un método" />
  return <Panel lista={lista} abierto={Boolean(m)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })} detalle={m ? <DetalleMetodo m={m} /> : null} />
}

function DetalleMetodo({ m }: { m: Metodo }) {
  return (
    <Box>
      <Titulo sub={m.modulo}>{m.descripcion || m.nombre}</Titulo>
      {(['Objetivo', 'Método', 'Fundamento', 'Alternativa', 'Límite'] as const).map((k) => <Dato key={k} k={k}>{m.secciones[k] ?? <Typography variant="body2" color="text.secondary" component="span">sin declarar</Typography>}</Dato>)}
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5, maxWidth: INTRO }}>
        La cabecera la exige datafw a todo módulo de método (Objetivo, Método, Fundamento con su calibre_id, Alternativa y Límite). Un paquete que usa un cálculo propio declara su método en su manifiesto.
      </Typography>
    </Box>
  )
}

// ── calidad ────────────────────────────────────────────────────────────────────────────────────────────────────────

function CalidadVista(props: Props) {
  // dos objetos distintos con el mismo nombre: la calidad de lo DESCARGADO y la de lo PUBLICADO. Una sola mesa, y se
  // elige cuál se mira; antes eran dos secciones en dos sitios (§8.46).
  const de = props.par.get('de') === 'publicado' ? 'publicado' : 'acervo'
  const ctx = comoContexto(props)
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        {([['acervo', 'Del acervo', 'Lo descargado: revisiones, corte y huecos de cada serie'],
           ['publicado', 'De lo publicado', 'Las variables del Observatorio: faltantes, duplicados y cambios']] as const).map(([k, n, ayuda]) => (
          <Chip key={k} label={n} title={ayuda} color={de === k ? 'primary' : 'default'} variant={de === k ? 'filled' : 'outlined'}
            onClick={() => props.ir({ de: k === 'acervo' ? undefined : k, sel: undefined, sub: undefined }, { reemplazar: true })} />
        ))}
      </Box>
      {de === 'acervo' ? <CalidadDelAcervo {...props} /> : ctx ? <CalidadPublicada {...ctx} /> : <Cargando texto="Leyendo el Observatorio…" />}
    </Box>
  )
}

function CalidadDelAcervo({ ir, par, pedir = nada, vuelta }: Props) {
  const [q, setQ] = useState(par.get('q') ?? '')
  const qd = useDemorado(q)
  const soloAlteradas = par.get('alteradas') === '1'
  const { datos, error } = useCarga<TCalidad>(() => G.calidad({ q: qd, alteradas: soloAlteradas }), [qd, soloAlteradas, vuelta])
  const sel = par.get('sel') ?? ''
  const items: ItemCatalogo[] = (datos?.filas ?? []).map((f) => ({
    clave: f.dataset_id, titulo: f.dataset_name || f.dataset_id, activo: f.dataset_id === sel,
    descripcion: [f.veredicto ? (VEREDICTO[f.veredicto] ?? f.veredicto) : 'sin revisiones', f.revisiones ? `${cuantos(f.revisiones, 'versión comparada', 'versiones comparadas')}` : '', f.cubre_hasta ? `corte ${f.cubre_hasta}` : ''].filter(Boolean).join(' · '),
    meta: hace(f.last_download), grupo: f.alteradas ? 'Con valores alterados' : f.revisiones ? 'Revisadas' : 'Sin revisiones registradas',
  }))
  const r = datos?.resumen
  const lista = (
    <>
      {r && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {entero(r.con_revisiones)} series con revisiones, {entero(r.alteradas)} con un valor ya publicado que cambió; la última revisión, {fecha(r.ultima)}.{r.con_error ? ` ${r.con_error} datasets con error.` : ''}
        </Typography>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 1 }}>
        <TextField size="small" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una serie" sx={{ flex: '1 1 200px' }} />
        <FormControlLabel control={<Switch size="small" checked={soloAlteradas} onChange={(e) => ir({ alteradas: e.target.checked ? '1' : undefined, sel: undefined }, { reemplazar: true })} />} label={<Typography variant="body2">Solo las alteradas</Typography>} />
      </Box>
      <Acciones>
        <Button variant="outlined" onClick={() => pedir({ accion: 'revisiones_registrar', parametros: {}, titulo: 'Registrar las revisiones de las series', aplicar: 'Registrar' })}>Registrar revisiones</Button>
        <Button onClick={() => pedir({ accion: 'bcrp_auditar', parametros: {}, titulo: 'Auditar el acervo del BCRP', soloLee: true })}>Auditar el acervo del BCRP</Button>
      </Acciones>
      <Box sx={{ mt: 1.5 }}>
        {error ? <Alert severity="error">{error}</Alert> : !datos ? <Cargando texto="Leyendo la calidad…" /> :
          <ListaCatalogo items={items} buscar={false} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })} vacio="Ninguna serie coincide." />}
      </Box>
    </>
  )
  return <Panel lista={lista} abierto={Boolean(sel)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })} detalle={sel ? <DetalleDataset id={sel} pedir={pedir} vuelta={vuelta} /> : null} />
}

// ── tareas ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const ESTADO_TAREA: Record<Tarea['estado'], string> = { corriendo: 'Corriendo', listo: 'Lista', error: 'Con error', interrumpida: 'Interrumpida' }
function itemTarea(t: Tarea): ItemCatalogo {
  return { clave: t.id, titulo: t.titulo, descripcion: `${t.simula ? 'Simulación' : t.escribe ? 'Orden real' : 'Lectura'} · ${ESTADO_TAREA[t.estado]}${t.por ? ` · ${t.por}` : ''}`, meta: fecha(t.inicio) }
}

function Tareas({ ir, par, vuelta }: Props) {
  const { datos, error, recargar } = useCarga(G.tareas, [vuelta])
  const corriendo = datos?.some((t) => t.estado === 'corriendo')
  useEffect(() => {
    if (!corriendo) return
    const i = window.setInterval(recargar, 3000)
    return () => window.clearInterval(i)
  }, [corriendo, recargar])
  const sel = par.get('sel') ?? ''
  const items = (datos ?? []).map((t) => ({ ...itemTarea(t), activo: t.id === sel, grupo: t.estado === 'corriendo' ? 'Corriendo' : 'Terminadas' }))
  const lista = error ? <Alert severity="error">{error}</Alert> : !datos ? <Cargando texto="Leyendo las tareas…" /> :
    <ListaCatalogo items={items} alElegir={(i) => ir({ sel: i.clave }, { reemplazar: true })} vacio="Nada se lanzó todavía desde aquí." placeholder="Buscar una tarea" />
  return <Panel lista={lista} abierto={Boolean(sel)} alVolver={() => ir({ sel: undefined }, { reemplazar: true })} detalle={sel ? <DetalleTarea id={sel} /> : null} />
}

function DetalleTarea({ id }: { id: string }) {
  const t = useTarea(id)
  if (!t) return <Cargando texto="Leyendo la tarea…" />
  return (
    <Box>
      <Titulo sub={`${ESTADO_TAREA[t.estado]}${t.codigo != null ? ` (código ${t.codigo})` : ''} · ${fecha(t.inicio)}${t.fin ? ` a ${fecha(t.fin).split(', ')[1] ?? fecha(t.fin)}` : ''}${t.por ? ` · ${t.por}` : ''}`}>{t.titulo}</Titulo>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ fontFamily: 'ui-monospace, monospace', mb: 1, wordBreak: 'break-all' }}>{lineaOrden(t.orden)}</Typography>
      {t.error && <Alert severity="error" sx={{ mb: 1 }}>{t.error}</Alert>}
      <Registro texto={t.salida ?? ''} alto="60vh" />
    </Box>
  )
}

// ── la vista ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Las mesas que llegaron de la sección «Datos» (§8.46) hablan el `Contexto` de la web pública; aquí se les arma uno
 *  con lo que esta pantalla tiene. El territorio no lo usan para decidir nada: leen el índice entero. */
function comoContexto(p: Props): Contexto | null {
  return p.indice ? { indice: p.indice, terr: PERU, setTerr: () => undefined, ir: p.ir, par: p.par } : null
}

function DefinicionesVista(p: Props) {
  const ctx = comoContexto(p)
  return ctx ? <Definiciones {...ctx} /> : <Cargando texto="Leyendo el Observatorio…" />
}

export default function Gestion(props: Props) {
  const { ir, par } = props
  const sec = seccionDe(par.get('sec'))
  const [pedido, setPedido] = useState<PedidoOrden | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [recargar, setRecargar] = useState(false)
  const { datos: r, error } = useCarga<Resumen>(G.resumen, [vuelta])
  const alTerminar = useCallback((t: Tarea) => {
    setVuelta((v) => v + 1)
    if (t.accion === 'observatorio_generar' && t.estado === 'listo' && !t.simula) setRecargar(true)
  }, [])
  const Cuerpo: ComponentType<Props> = useMemo(() => ({ fuentes: Fuentes, catalogo: CatalogoVista, pipeline: Fases, paquetes: Paquetes, definiciones: DefinicionesVista, metodos: Metodos, calidad: CalidadVista, tareas: Tareas })[sec], [sec])
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25, mb: 0.5 }}>Gestión de datos</Typography>
      <Typography color="text.secondary" sx={{ mb: 1, maxWidth: INTRO, fontSize: { xs: 14, sm: 16 } }}>
        datafw entero desde aquí. Lo que escribe o baja de la red se simula primero.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {recargar && (
        <Alert severity="success" sx={{ mb: 1.5 }} action={<Button color="inherit" size="small" onClick={() => window.location.reload()}>Recargar</Button>}>
          Los datos del Observatorio cambiaron: recargue para verlos.
        </Alert>
      )}
      {r && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5, wordBreak: 'break-all', display: { xs: 'none', sm: 'block' } }}>
          {r.datafw} · {r.disco.montado ? 'disco de datos montado' : 'el disco de datos NO está montado'} · {r.python ? `python ${r.python}` : r.error_python}
        </Typography>
      )}
      {r && !r.disco.montado && <Alert severity="warning" sx={{ mb: 1.5 }}>El disco de datos de datafw no está montado: se lee el catálogo, pero ninguna orden encuentra los archivos.</Alert>}
      {r && r.corriendo.length > 0 && sec !== 'tareas' && (
        <Alert severity="info" sx={{ mb: 1.5 }} action={<Button color="inherit" size="small" onClick={() => ir({ sec: 'tareas', sel: r.corriendo[0].id })}>Ver</Button>}>
          Corre ahora: {r.corriendo.map((t) => t.titulo).join(' · ')}
        </Alert>
      )}
      <Tabs value={sec} onChange={(_e, k: string) => ir({ sec: k, sel: undefined, q: undefined, modo: undefined, inst: undefined, frec: undefined, alteradas: undefined }, { reemplazar: true })}
        variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider', minHeight: 44 }}>
        {SECCIONES.map((s) => <Tab key={s.k} value={s.k} label={s.n} title={s.ayuda} sx={{ textTransform: 'none', minHeight: 44, minWidth: 0, px: 1.5, fontWeight: 600 }} />)}
      </Tabs>
      <Cuerpo {...props} pedir={setPedido} vuelta={vuelta} />
      <DialogoOrden pedido={pedido} alCerrar={() => setPedido(null)} alTerminar={alTerminar} />
    </Box>
  )
}
