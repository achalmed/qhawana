/**
 * EL LABORATORIO DE EVIDENCIA (2026-10-31, propuesta del laboratorio de Inteligencia Legislativa §D): cruzar las cifras
 * oficiales que ya entrega datafw con el territorio, el tiempo y entre sí, sin interpretar. Cuatro mesas, todas con su
 * ficha reproducible (qué variables, de qué fuentes, qué territorios y periodos, el enlace que lo reabre):
 *
 *   series        hasta cuatro variables en un territorio con MARCAS en el tiempo (la fecha de una norma) y las medias
 *                 antes y después de cada marca: la coincidencia temporal no demuestra causalidad, y se dice;
 *   distribucion  el histograma de un año entre departamentos, su resumen (media, mediana, desviación, coeficiente de
 *                 variación, mínimo y máximo con nombre) y las cajas con bigotes año por año;
 *   tabla         la tabla dinámica: territorios por años de una variable, o territorios por variables de un año, con
 *                 orden por columna, promedio y transposición; se copia y se baja;
 *   correlacion   la matriz de Pearson entre varias variables sobre los departamentos de un año, con los pares más
 *                 fuertes; cada celda abre la dispersión de ese par.
 *
 * El estado vive en la dirección (`?vista=laboratorio&sec=…`): un enlace copiado reabre el mismo análisis. Las marcas
 * llegan también desde Yachay («Evidencia» de una norma: `marcas=<fecha>:<norma>`).
 *
 * El MAPA se fue al laboratorio de desarrollo territorial el 2026-11-24: allí estaba el mismo coroplético con el ranking
 * y la serie del departamento, y se miraba lo mismo en dos sitios. Sus tres lecturas (valor, brecha con Perú, variación
 * anual) y los dos años lado a lado se llevaron con él; `?vista=laboratorio&sec=mapa` abre el de allá.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Box, Button, Card, Chip, IconButton, MenuItem, Select, Slider, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Tooltip, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import AddIcon from '@mui/icons-material/Add'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import SwapVertOutlinedIcon from '@mui/icons-material/SwapVertOutlined'
import { PERU, anioDe, citaApa, citasApa, cifra, consultaApa, curvaDe, departamentosDe, filaDe, indDe, indDeFila, traerGeometria, transformar, type DatosTema, type Geometria, type Indice, type Punto, type Transformacion, type Variable } from './datos'
import { GraficoCajas, GraficoHistograma, GraficoLineas, GraficoMatriz, Leyenda, useColores, type Serie } from './graficos'
import { BarraAcciones, copiarTexto, type Tabla } from './acciones'
import { Cargando, INTRO, ElegirVariable, SelectorTerritorio, useTemas, type Contexto } from './vistas'
import { nombreTerr } from './Explorador'
import { antesDespues, caja, dinamica, celdaDe, escribirMarcas, fichaAnalisis, fuerza, histograma, leerMarcas, matrizCorrelacion, resumen, type Marca } from './analisis'

type Seccion = 'series' | 'distribucion' | 'tabla' | 'correlacion'
const SECCIONES: { k: Seccion; n: string; pregunta: string }[] = [
  { k: 'series', n: 'Series y marcas', pregunta: '¿Antes y después?' }, { k: 'distribucion', n: 'Distribución', pregunta: '¿Cómo se reparte?' },
  { k: 'tabla', n: 'Tabla dinámica', pregunta: 'Las cifras cruzadas' }, { k: 'correlacion', n: 'Correlaciones', pregunta: '¿Qué va junto?' },
]
const conDeps = (v: Variable) => departamentosDe(v).length >= 8
const CAVEAT = 'Descriptivo: lo que las cifras muestran, no por qué. La coincidencia en el tiempo o entre territorios no demuestra que una cosa cause la otra.'

/** territorio → (año → valor) de una variable, con Perú si lo tiene. */
export function valoresPorAnio(datos: DatosTema | undefined, v: Variable, soloDeps = true): Map<string, Map<number, number>> {
  const m = new Map<string, Map<number, number>>()
  if (!datos) return m
  const filas = soloDeps ? [...departamentosDe(v), ...(filaDe(v, PERU) ? [filaDe(v, PERU)!] : [])] : v.r
  for (const r of filas) {
    const mm = new Map<number, number>()
    curvaDe(indDeFila(datos, v, r)).forEach(([p, val]) => { const a = anioDe(p); if (a !== null && Number.isFinite(val)) mm.set(a, val) })
    m.set(r[0], mm)
  }
  return m
}
/** Los años con dato en al menos `min` departamentos. */
export function aniosCon(m: Map<string, Map<number, number>>, min = 5): number[] {
  const c = new Map<number, number>()
  m.forEach((mm, k) => { if (k !== PERU) mm.forEach((_v, a) => c.set(a, (c.get(a) ?? 0) + 1)) })
  return [...c.entries()].filter(([, n]) => n >= min).map(([a]) => a).sort((a, b) => a - b)
}
// La fuente en APA 7 (2026-11-16, Edison: «estrictamente en sistema APA»): `citaApa`, la misma regla de todo el Observatorio.
export const fuenteDe = (indice: Indice, datos: DatosTema | undefined, v: Variable) => citaApa(indice, datos, v)
export const estudioDe = (indice: Indice, v: Variable) => `${v.e}@${indice.estudios[v.e]?.version ?? ''}`

export function BotonFicha({ texto: t }: { texto: string }) {
  return (
    <Tooltip title="Copiar la ficha del análisis: variables, fuentes, territorios, periodos y el enlace que lo reabre">
      <Button size="small" variant="outlined" color="inherit" startIcon={<DescriptionOutlinedIcon />} onClick={() => copiarTexto(t, 'Ficha del análisis copiada.')} sx={{ borderColor: 'divider', color: 'text.secondary' }}>Ficha</Button>
    </Tooltip>
  )
}

/** El año en un deslizador. Mientras se arrastra, el año es local (se ve en el rótulo); se navega al soltar
 *  (2026-11-13: cada paso del arrastre cambiaba la dirección y volvía a dibujar todo, y en el celular se trababa). */
export function SliderAnio({ anios, anio, alCambiar }: { anios: number[]; anio: number; alCambiar: (a: number) => void }) {
  const [arrastre, setArrastre] = useState<number | null>(null)
  useEffect(() => { setArrastre(null) }, [anio])
  if (anios.length < 2) return <Typography variant="body2" color="text.secondary">Año <b>{anio}</b></Typography>
  const visto = arrastre ?? anio
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: '1 1 240px', maxWidth: 420 }}>
      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>Año <b>{visto}</b></Typography>
      <Slider size="small" min={anios[0]} max={anios[anios.length - 1]} step={null} marks={anios.map((a) => ({ value: a }))} value={visto}
        onChange={(_e, n) => setArrastre(n as number)}
        onChangeCommitted={(_e, n) => { if ((n as number) !== anio) alCambiar(n as number); else setArrastre(null) }} aria-label="Año" />
    </Box>
  )
}

// ── MAPA ────────────────────────────────────────────────────────────────────

/** La geometría oficial, si datafw la exportó (geometria.json); mientras llega o si no está, el mapa va en teselas. */
export function useGeometria(version: string): Geometria | undefined {
  const [g, setG] = useState<Geometria | undefined>()
  useEffect(() => {
    let vivo = true
    traerGeometria(version).then((x) => { if (vivo) setG(x) }).catch(() => { if (vivo) setG(undefined) })
    return () => { vivo = false }
  }, [version])
  return g
}

// ── SERIES Y MARCAS ─────────────────────────────────────────────────────────

function Series({ indice, terr, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const claves = (par.get('vs') ?? '').split(',').filter(Boolean).slice(0, 4)
  const vs = claves.map((k) => indice.variables.find((v) => v.k === k)).filter((v): v is Variable => !!v)
  const t = par.get('t') ?? terr
  const marcas = useMemo(() => leerMarcas(par.get('marcas')), [par])
  const n = Number(par.get('n')) || 3
  const { datos } = useTemas(indice, vs.map((v) => v.t))
  const unidades = Array.from(new Set(vs.map((v) => v.u)))
  const x: Transformacion = (par.get('x') as Transformacion) || (unidades.length > 1 ? 'indice' : 'valor')
  const listos = vs.length > 0 && vs.every((v) => datos[v.t])
  const curvaDeV = (v: Variable): { terr: string; curva: Punto[] } => {
    const k = v.r.some((r) => r[0] === t) ? t : v.r.some((r) => r[0] === PERU) ? PERU : v.r[0][0]
    return { terr: k, curva: curvaDe(indDe(datos[v.t], v, k)) }
  }
  const series: Serie[] = listos ? vs.map((v, i) => { const { terr: k, curva } = curvaDeV(v); return { k: v.k, n: `${v.n}${k !== t ? ` (${nombreTerr(indice, k)})` : ''}`, curva: transformar(curva, x), color: c.serie(i) } }) : []
  const [nuevaFecha, setNuevaFecha] = useState('')
  const [nuevoTexto, setNuevoTexto] = useState('')
  const ponerMarcas = (ms: Marca[]) => ir({ marcas: escribirMarcas(ms) || undefined }, { reemplazar: true })
  const cambiar = (i: number, k?: string) => { const nuevas = [...claves]; if (k) nuevas[i] = k; else nuevas.splice(i, 1); ir({ vs: nuevas.filter(Boolean).join(',') || undefined }, { reemplazar: true }) }
  const titulo = `${vs.map((v) => v.n).join(' · ')} en ${nombreTerr(indice, t)}${marcas.length ? ` · marcas: ${marcas.map((m) => m.texto || m.cuando).join(', ')}` : ''}`
  const tabla: Tabla = { columnas: ['Variable', 'Periodo', 'Valor'], filas: series.flatMap((s) => s.curva.map(([p, val]) => [s.n, p, Number(val.toFixed(6))])) }
  const ficha = fichaAnalisis({ titulo, variables: vs.map((v) => ({ n: v.n, u: v.u, fuente: fuenteDe(indice, datos[v.t], v), estudio: estudioDe(indice, v) })), territorios: [nombreTerr(indice, t)], periodos: 'todos los disponibles', transformacion: x === 'valor' ? undefined : x, marcas, generado: indice.generado, url: window.location.href, nota: `Antes y después: medias de hasta ${n} periodos a cada lado de cada marca. ${CAVEAT}` })
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Hasta cuatro variables en un territorio, con marcas en el tiempo: la fecha de una norma, de un programa, de un hecho. Debajo, las medias antes y después de cada marca.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5 }}>
        <SelectorTerritorio indice={indice} valor={t} alCambiar={(k) => ir({ t: k }, { reemplazar: true })} />
        <Select size="small" value={x} onChange={(e) => ir({ x: e.target.value === 'valor' ? undefined : e.target.value }, { reemplazar: true })}>
          <MenuItem value="valor" disabled={unidades.length > 1}>Valor</MenuItem><MenuItem value="indice">Índice 100</MenuItem><MenuItem value="variacion">Variación % anual</MenuItem>
        </Select>
        <Select size="small" value={n} onChange={(e) => ir({ n: String(e.target.value) }, { reemplazar: true })}>
          {[2, 3, 5].map((k) => <MenuItem key={k} value={k}>{k} periodos a cada lado</MenuItem>)}
        </Select>
      </Box>
      <Box sx={{ display: 'grid', gap: 1.5, mb: 1.5 }}>
        {[...claves, ...(claves.length < 4 ? [''] : [])].map((k, i) => (
          <Box key={`${i}-${k}`} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: k ? c.serie(i) : 'transparent', border: k ? 0 : '1px dashed', borderColor: 'divider', flexShrink: 0 }} />
            <ElegirVariable indice={indice} valor={k || undefined} etiqueta={k ? `Variable ${i + 1}` : 'Agregar una variable'} alCambiar={(nk) => cambiar(i, nk)} />
            {k && <IconButton size="small" onClick={() => cambiar(i)} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Marcas</Typography>
        {marcas.map((m, i) => <Chip key={i} size="small" label={`${m.cuando}${m.texto ? ` · ${m.texto}` : ''}`} onDelete={() => ponerMarcas(marcas.filter((_, k) => k !== i))} />)}
        <TextField size="small" value={nuevaFecha} onChange={(e) => setNuevaFecha(e.target.value)} placeholder="AAAA o AAAA-MM-DD" inputProps={{ 'aria-label': 'Fecha de la marca', autoComplete: 'off' }} sx={{ width: 160 }} />
        <TextField size="small" value={nuevoTexto} onChange={(e) => setNuevoTexto(e.target.value)} placeholder="Qué pasó (Ley 31234…)" inputProps={{ 'aria-label': 'Texto de la marca', autoComplete: 'off', maxLength: 60 }} sx={{ width: 220 }} />
        <Button size="small" startIcon={<AddIcon />} disabled={!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(nuevaFecha.trim())} onClick={() => { ponerMarcas([...marcas, { cuando: nuevaFecha.trim(), texto: nuevoTexto.trim() }]); setNuevaFecha(''); setNuevoTexto('') }}>Marcar</Button>
      </Box>
      {vs.length === 0 && <Alert severity="info">Elija una variable. Desde Yachay, «Evidencia» de una norma llega aquí con su fecha ya marcada.</Alert>}
      {vs.length > 0 && !listos && <Cargando />}
      {listos && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end', mb: 1 }}>
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuentes: ${citasApa(indice, (w) => datos[w.t], vs)}`} cita={`${citasApa(indice, (w) => datos[w.t], vs, '\n')}\n${consultaApa(indice, undefined, titulo)}`}
              tabla={tabla} dec={1} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} extra={<BotonFicha texto={ficha} />} />
          </Box>
          <GraficoLineas series={series} dec={x === 'valor' ? vs[0].d : 1} unidad={x === 'valor' ? vs[0].u : 'índice'} svgRef={svgRef} marcas={marcas} />
          <Leyenda items={series.map((s) => ({ n: s.n, color: s.color as string }))} />
          {marcas.length > 0 && (
            <TableContainer sx={{ mt: 2 }}>
              <Table size="small">
                <TableHead><TableRow><TableCell>Variable</TableCell><TableCell>Marca</TableCell><TableCell align="right">Antes (media)</TableCell><TableCell align="right">Después (media)</TableCell><TableCell align="right">Cambio</TableCell><TableCell align="right">%</TableCell></TableRow></TableHead>
                <TableBody>
                  {series.flatMap((s, i) => marcas.map((mk, j) => {
                    const r = antesDespues(s.curva, mk.cuando, n)
                    return (
                      <TableRow key={`${s.k}-${j}`}>
                        <TableCell><Box component="span" sx={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', bgcolor: c.serie(i), mr: 0.75 }} />{s.n}</TableCell>
                        <TableCell>{mk.texto || mk.cuando}{mk.texto ? ` (${mk.cuando})` : ''}</TableCell>
                        <TableCell align="right">{cifra(r.antes, vs[i].d)} <Typography component="span" variant="caption" color="text.secondary">n={r.nAntes}</Typography></TableCell>
                        <TableCell align="right">{cifra(r.despues, vs[i].d)} <Typography component="span" variant="caption" color="text.secondary">n={r.nDespues}</Typography></TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{r.cambio === null ? '—' : `${r.cambio > 0 ? '+' : ''}${cifra(r.cambio, vs[i].d)}`}</TableCell>
                        <TableCell align="right">{r.pct === null ? '—' : `${r.pct > 0 ? '+' : ''}${cifra(r.pct, 1)} %`}</TableCell>
                      </TableRow>
                    )
                  }))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── DISTRIBUCIÓN ────────────────────────────────────────────────────────────

function Distribucion({ indice, terr, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? indice.variables.find(conDeps)
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const d = v ? datos[v.t] : undefined
  const m = useMemo(() => (v ? valoresPorAnio(d, v) : new Map<string, Map<number, number>>()), [d, v])
  const anios = useMemo(() => aniosCon(m), [m])
  const anio = Number(par.get('anio')) || anios[anios.length - 1]
  const valores = [...m.entries()].filter(([k]) => k !== PERU && m.get(k)?.has(anio)).map(([k, mm]) => ({ k, n: nombreTerr(indice, k), v: mm.get(anio) as number }))
  const r = resumen(valores.map((x) => x.v))
  const clases = histograma(valores)
  const cajas = anios.slice(-12).map((a) => caja(String(a), String(a), [...m.entries()].filter(([k]) => k !== PERU && m.get(k)?.has(a)).map(([k, mm]) => ({ n: nombreTerr(indice, k), v: mm.get(a) as number })))).filter((x): x is NonNullable<typeof x> => !!x)
  const titulo = v ? `${v.n}: distribución entre departamentos, ${anio}` : ''
  const max = valores.length ? valores.reduce((a, b) => (b.v > a.v ? b : a)) : null
  const min = valores.length ? valores.reduce((a, b) => (b.v < a.v ? b : a)) : null
  const mio = valores.find((x) => x.k === terr)
  const ficha = v ? fichaAnalisis({ titulo, variables: [{ n: v.n, u: v.u, fuente: fuenteDe(indice, d, v), estudio: estudioDe(indice, v) }], territorios: ['los departamentos con dato'], periodos: `${anio}; cajas de ${anios.slice(-12)[0]} a ${anios[anios.length - 1]}`, generado: indice.generado, url: window.location.href, nota: `Histograma con clases de Sturges; cajas con bigotes a 1,5 RIC. ${CAVEAT}` }) : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cómo se reparte una cifra entre los departamentos en un año (histograma y resumen) y cómo cambió esa dispersión año por año (cajas con bigotes).</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v?.k} etiqueta="Variable" filtro={conDeps} alCambiar={(k) => ir({ v: k, anio: undefined }, { reemplazar: true })} />
      </Box>
      {v && !d && <Cargando />}
      {v && d && anios.length === 0 && <Alert severity="info">Esta variable no tiene un año con cinco departamentos o más.</Alert>}
      {v && d && anios.length > 0 && r && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <SliderAnio anios={anios} anio={anio} alCambiar={(a) => ir({ anio: String(a) }, { reemplazar: true })} />
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuente: ${fuenteDe(indice, d, v)}`} cita={`${fuenteDe(indice, d, v)}\n${consultaApa(indice, v, titulo)}`}
              tabla={{ columnas: ['Territorio', `${v.n} (${v.u})`], filas: valores.map((x) => [x.n, x.v]) }} dec={v.d} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} extra={<BotonFicha texto={ficha} />} />
          </Box>
          <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 1, m: 0, mb: 1.5 }}>
            {[['Departamentos', String(r.n)], ['Media', cifra(r.media, v.d)], ['Mediana', cifra(r.mediana, v.d)], ['Desviación', cifra(r.desviacion, v.d)], ['Coef. de variación', `${cifra(r.cv, 1)} %`],
              ['Mínimo', `${cifra(r.min, v.d)} (${min?.n})`], ['Máximo', `${cifra(r.max, v.d)} (${max?.n})`], ...(mio ? [[nombreTerr(indice, terr), cifra(mio.v, v.d)]] : [])].map(([k, val]) => (
              <Box key={k} sx={{ minWidth: 0 }}>
                <Typography component="dt" variant="caption" color="text.secondary" sx={{ display: 'block' }}>{k}</Typography>
                <Typography component="dd" sx={{ m: 0, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{val}</Typography>
              </Box>
            ))}
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Histograma, {anio}</Typography>
              <GraficoHistograma clases={clases} dec={v.d} unidad={v.u} svgRef={svgRef} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Cajas por año (mediana, cuartiles, bigotes y atípicos)</Typography>
              <GraficoCajas cajas={cajas} dec={v.d} unidad={v.u} />
            </Box>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── TABLA DINÁMICA ──────────────────────────────────────────────────────────

function TablaDinamica({ indice, terr, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const columnas = (par.get('cols') as 'anios' | 'variables') || 'anios'
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? indice.variables.find(conDeps)
  const claves = (par.get('vs') ?? '').split(',').filter(Boolean).slice(0, 6)
  const vs = claves.map((k) => indice.variables.find((w) => w.k === k)).filter((w): w is Variable => !!w)
  const activas = columnas === 'anios' ? (v ? [v] : []) : vs
  const { datos } = useTemas(indice, activas.map((w) => w.t))
  const listos = activas.length > 0 && activas.every((w) => datos[w.t])
  const transponer = par.get('tr') === '1'
  const [orden, setOrden] = useState<{ col: string; asc: boolean } | null>(null)
  const anioTodos = useMemo(() => (columnas === 'variables' && listos ? aniosCon(valoresPorAnio(datos[vs[0]?.t], vs[0] ?? v!)) : []), [columnas, listos, datos, vs, v])
  const anio = Number(par.get('anio')) || anioTodos[anioTodos.length - 1]
  const tablaD = useMemo(() => {
    if (!listos) return null
    if (columnas === 'anios' && v) {
      const m = valoresPorAnio(datos[v.t], v, false)
      const anios = aniosCon(m, 1).slice(-14)
      const celdas = [...m.entries()].flatMap(([k, mm]) => anios.filter((a) => mm.has(a)).map((a) => ({ fila: nombreTerr(indice, k), columna: String(a), v: mm.get(a) as number })))
      return dinamica(celdas)
    }
    const celdas = vs.flatMap((w) => [...valoresPorAnio(datos[w.t], w).entries()].filter(([, mm]) => mm.has(anio)).map(([k, mm]) => ({ fila: nombreTerr(indice, k), columna: w.n, v: mm.get(anio) as number })))
    return dinamica(celdas)
  }, [listos, columnas, v, vs, datos, indice, anio])
  const filas = tablaD ? (transponer ? tablaD.columnas : tablaD.filas) : []
  const cols = tablaD ? (transponer ? tablaD.filas : tablaD.columnas) : []
  const celda = (f: string, col: string) => (tablaD ? (transponer ? celdaDe(tablaD, col, f) : celdaDe(tablaD, f, col)) : undefined)
  const ordenadas = useMemo(() => {
    if (!orden) return filas
    return [...filas].sort((a, b) => { const x = celda(a, orden.col) ?? -Infinity, y = celda(b, orden.col) ?? -Infinity; return orden.asc ? x - y : y - x })
  }, [filas, orden, tablaD, transponer]) // eslint-disable-line react-hooks/exhaustive-deps
  const dec = columnas === 'anios' ? v?.d ?? 1 : Math.max(...vs.map((w) => w.d), 0)
  const titulo = columnas === 'anios' ? `${v?.n ?? ''}: territorios por año` : `${vs.map((w) => w.n).join(' · ')}: territorios, ${anio}`
  const tabla: Tabla = { columnas: [transponer ? 'Columna' : 'Territorio', ...cols], filas: ordenadas.map((f) => [f, ...cols.map((col) => celda(f, col) ?? '')]) }
  const ficha = fichaAnalisis({ titulo, variables: activas.map((w) => ({ n: w.n, u: w.u, fuente: fuenteDe(indice, datos[w.t], w), estudio: estudioDe(indice, w) })), territorios: filas.slice(0, 40), periodos: columnas === 'anios' ? cols.join(', ') : String(anio), generado: indice.generado, url: window.location.href })
  const cambiar = (i: number, k?: string) => { const nuevas = [...claves]; if (k) nuevas[i] = k; else nuevas.splice(i, 1); ir({ vs: nuevas.filter(Boolean).join(',') || undefined }, { reemplazar: true }) }
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Las cifras cruzadas en una tabla que se ordena por cualquier columna, se transpone, se copia a Word o Excel y se baja en CSV.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <Select size="small" value={columnas} onChange={(e) => ir({ cols: e.target.value === 'anios' ? undefined : e.target.value }, { reemplazar: true })}>
          <MenuItem value="anios">Una variable: territorios × años</MenuItem><MenuItem value="variables">Varias variables: territorios × variables, un año</MenuItem>
        </Select>
        {columnas === 'anios' && <ElegirVariable indice={indice} valor={v?.k} etiqueta="Variable" alCambiar={(k) => ir({ v: k }, { reemplazar: true })} />}
        <Chip size="small" icon={<SwapVertOutlinedIcon />} label="Transponer" variant={transponer ? 'filled' : 'outlined'} onClick={() => ir({ tr: transponer ? undefined : '1' }, { reemplazar: true })} />
      </Box>
      {columnas === 'variables' && (
        <Box sx={{ display: 'grid', gap: 1.5, mb: 1.5 }}>
          {[...claves, ...(claves.length < 6 ? [''] : [])].map((k, i) => (
            <Box key={`${i}-${k}`} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <ElegirVariable indice={indice} valor={k || undefined} etiqueta={k ? `Variable ${i + 1}` : 'Agregar una variable'} filtro={conDeps} alCambiar={(nk) => cambiar(i, nk)} />
              {k && <IconButton size="small" onClick={() => cambiar(i)} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
            </Box>
          ))}
          {anioTodos.length > 0 && <SliderAnio anios={anioTodos} anio={anio} alCambiar={(a) => ir({ anio: String(a) }, { reemplazar: true })} />}
        </Box>
      )}
      {activas.length > 0 && !listos && <Cargando />}
      {columnas === 'variables' && vs.length === 0 && <Alert severity="info">Agregue una o más variables con cobertura por departamento.</Alert>}
      {tablaD && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
            <Typography variant="body2" color="text.secondary">{filas.length} filas × {cols.length} columnas. Toque una cabecera para ordenar.</Typography>
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuentes: ${citasApa(indice, (w) => datos[w.t], activas)}`} cita={`${citasApa(indice, (w) => datos[w.t], activas, '\n')}\n${consultaApa(indice, undefined, titulo)}`}
              tabla={tabla} dec={dec} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} extra={<BotonFicha texto={ficha} />} />
          </Box>
          <TableContainer sx={{ maxHeight: 560 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ position: 'sticky', left: 0, zIndex: 3, bgcolor: 'background.paper' }}>{transponer ? '' : 'Territorio'}</TableCell>
                  {cols.map((col) => (
                    <TableCell key={col} align="right" sx={{ cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: orden?.col === col ? 700 : 600 }} onClick={() => setOrden((o) => (o?.col === col ? { col, asc: !o.asc } : { col, asc: false }))}>
                      {col.length > 28 ? `${col.slice(0, 27)}…` : col}{orden?.col === col ? (orden.asc ? ' ↑' : ' ↓') : ''}
                    </TableCell>
                  ))}
                  <TableCell align="right" sx={{ fontWeight: 600 }}>Promedio</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {ordenadas.map((f) => {
                  const vals = cols.map((col) => celda(f, col)).filter((x): x is number => x !== undefined)
                  const prom = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined
                  const mia = !transponer && f === nombreTerr(indice, terr)
                  return (
                    <TableRow key={f} hover sx={mia ? { '& td': { fontWeight: 700 } } : undefined}>
                      <TableCell sx={{ position: 'sticky', left: 0, bgcolor: 'background.paper', zIndex: 1, whiteSpace: 'nowrap' }}>{f}</TableCell>
                      {cols.map((col) => { const x = celda(f, col); return <TableCell key={col} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{x === undefined ? <Typography component="span" variant="caption" color="text.disabled">—</Typography> : cifra(x, dec)}</TableCell> })}
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}>{prom === undefined ? '—' : cifra(prom, dec)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>El promedio es el de las celdas con dato de cada fila (sin ponderar). {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── CORRELACIONES ───────────────────────────────────────────────────────────

function Correlaciones({ indice, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const claves = (par.get('vs') ?? '').split(',').filter(Boolean).slice(0, 8)
  const vs = claves.map((k) => indice.variables.find((w) => w.k === k)).filter((w): w is Variable => !!w)
  const { datos } = useTemas(indice, vs.map((w) => w.t))
  const listos = vs.length >= 2 && vs.every((w) => datos[w.t])
  const mapas = useMemo(() => (listos ? Object.fromEntries(vs.map((w) => [w.k, valoresPorAnio(datos[w.t], w)])) : {}), [listos, vs, datos])
  const anios = useMemo(() => { const todos = new Set<number>(); Object.values(mapas).forEach((m) => aniosCon(m).forEach((a) => todos.add(a))); return [...todos].sort((a, b) => a - b) }, [mapas])
  const anio = Number(par.get('anio')) || anios[anios.length - 1]
  const valores = useMemo(() => Object.fromEntries(vs.map((w) => { const m = mapas[w.k] ?? new Map<string, Map<number, number>>(); const out = new Map<string, number>(); m.forEach((mm, k) => { if (k !== PERU && mm.has(anio)) out.set(k, mm.get(anio) as number) }); return [w.k, out] })), [vs, mapas, anio])
  const celdas = useMemo(() => (listos ? matrizCorrelacion(valores) : []), [listos, valores])
  const pares = celdas.filter((x) => x.r !== null && x.a < x.b).sort((p, q) => Math.abs(q.r as number) - Math.abs(p.r as number))
  const nombre = (k: string) => vs.find((w) => w.k === k)?.n ?? k
  const cambiar = (i: number, k?: string) => { const nuevas = [...claves]; if (k) nuevas[i] = k; else nuevas.splice(i, 1); ir({ vs: nuevas.filter(Boolean).join(',') || undefined }, { reemplazar: true }) }
  const titulo = `Correlaciones entre departamentos, ${anio}: ${vs.map((w) => w.n).join(' · ')}`
  const ficha = fichaAnalisis({ titulo, variables: vs.map((w) => ({ n: w.n, u: w.u, fuente: fuenteDe(indice, datos[w.t], w), estudio: estudioDe(indice, w) })), territorios: ['los departamentos con dato en las dos variables de cada par'], periodos: String(anio), generado: indice.generado, url: window.location.href, nota: `Coeficiente de Pearson por par, con al menos cinco departamentos. ${CAVEAT}` })
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Entre dos y ocho variables, un año: cada celda dice si van juntas entre los departamentos (Pearson). Tocarla abre la dispersión de ese par. Que vayan juntas no dice que una cause la otra.</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, mb: 1.5 }}>
        {[...claves, ...(claves.length < 8 ? [''] : [])].map((k, i) => (
          <Box key={`${i}-${k}`} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <ElegirVariable indice={indice} valor={k || undefined} etiqueta={k ? `Variable ${i + 1}` : 'Agregar una variable'} filtro={conDeps} alCambiar={(nk) => cambiar(i, nk)} />
            {k && <IconButton size="small" onClick={() => cambiar(i)} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
          </Box>
        ))}
      </Box>
      {vs.length < 2 && <Alert severity="info">Agregue al menos dos variables con cobertura por departamento.</Alert>}
      {vs.length >= 2 && !listos && <Cargando />}
      {listos && anios.length === 0 && <Alert severity="info">Estas variables no comparten un año con cinco departamentos o más.</Alert>}
      {listos && anios.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <SliderAnio anios={anios} anio={anio} alCambiar={(a) => ir({ anio: String(a) }, { reemplazar: true })} />
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuentes: ${citasApa(indice, (w) => datos[w.t], vs)}`} cita={`${citasApa(indice, (w) => datos[w.t], vs, '\n')}\n${consultaApa(indice, undefined, titulo)}`}
              tabla={{ columnas: ['Variable A', 'Variable B', 'r de Pearson', 'Departamentos'], filas: pares.map((p) => [nombre(p.a), nombre(p.b), Number((p.r as number).toFixed(4)), p.n]) }} dec={2} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} extra={<BotonFicha texto={ficha} />} />
          </Box>
          <GraficoMatriz nombres={vs.map((w) => ({ k: w.k, n: w.n }))} celdas={celdas} svgRef={svgRef} alClic={(a, b) => ir({ vista: 'comparar', modo: 'relacion', vx: a, vy: b, anio: String(anio) }, { limpiar: true })} />
          {pares.length > 0 && (
            <Box sx={{ mt: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Los pares, de más a menos fuerte</Typography>
              {pares.slice(0, 8).map((p) => (
                <Typography key={`${p.a}|${p.b}`} variant="body2" color="text.secondary">
                  {nombre(p.a)} y {nombre(p.b)}: correlación {fuerza(p.r as number)} {(p.r as number) >= 0 ? 'positiva' : 'negativa'} (r = {cifra(p.r as number, 2)}, {p.n} departamentos).
                </Typography>
              ))}
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── la pantalla ─────────────────────────────────────────────────────────────

export default function Laboratorio(ctx: Contexto) {
  const sec = (ctx.par.get('sec') as Seccion) || 'series'
  const Cuerpo = { series: Series, distribucion: Distribucion, tabla: TablaDinamica, correlacion: Correlaciones }[sec] ?? Series
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25, mb: 0.5 }}>Laboratorio de evidencia</Typography>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Las cifras oficiales cruzadas con el territorio, el tiempo y entre sí. Cada mesa deja su ficha: qué se usó, de dónde y el enlace que lo reabre.</Typography>
      <Tabs value={sec} onChange={(_e, k: Seccion) => ctx.ir({ sec: k }, { reemplazar: true })} variant="scrollable" scrollButtons="auto" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        {SECCIONES.map((s) => <Tab key={s.k} value={s.k} label={<Box><Box component="span" sx={{ fontWeight: 600 }}>{s.n}</Box><Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', textTransform: 'none' }}>{s.pregunta}</Typography></Box>} sx={{ textTransform: 'none', alignItems: 'flex-start', minHeight: 56 }} />)}
      </Tabs>
      <Cuerpo {...ctx} />
    </Box>
  )
}
