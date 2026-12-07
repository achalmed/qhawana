/**
 * El LABORATORIO DE DESARROLLO TERRITORIAL (2026-10-31, propuesta §05): conecta la economía nacional con las brechas y
 * oportunidades de Ayacucho y de los demás departamentos. Cuatro mesas (`?vista=territorial&sec=…`):
 *   brechas       un departamento frente al Perú en ocho dimensiones (empleo e ingresos, pobreza, productividad, inversión,
 *                 educación, salud, servicios, seguridad): valor, Perú, diferencia, puesto entre los departamentos y
 *                 dónde está más rezagado;
 *   mapa          una variable, un año: el mapa coroplético, el ranking y la serie del departamento frente al Perú y a
 *                 sus áreas (urbana y rural);
 *   desigualdad   la dispersión entre departamentos año por año (coeficiente de variación, razón máximo/mínimo, Gini) y
 *                 las brechas entre grupos (área, región, sexo, edad) donde la variable las trae;
 *   espacial      la I de Moran con la vecindad por fronteras compartidas y los cuadrantes locales en el mapa.
 * Lo puro está en territorio.ts (con pruebas); nada se calcula en el servidor.
 */
import { referenciaPagina } from '@qillqa/tiqsi/apa'
import { useMemo, useRef } from 'react'
import { Alert, Box, Button, Card, Chip, MenuItem, Select, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, Typography } from '@mui/material'
import { cifra, cifraCorta, citaApa, consultaApa, curvaDe, departamentosDe, indDe, PERU, type Indice, type Variable } from './datos'
import { BarraAcciones, copiarTexto, type Tabla } from './acciones'
import { Cargando, INTRO, ElegirVariable, SelectorTerritorio, Seccion, Tarjeta, Territorios, rejilla, useTemas, type Contexto } from './vistas'
import { nombreTerr } from './Explorador'
import { GraficoLineas, GraficoMapa, GraficoRanking, Leyenda, LeyendaMapa, useColores, type Serie, type Tesela } from './graficos'
import { TESELAS, cortes, fichaAnalisis } from './analisis'
import { BotonFicha, SliderAnio, aniosCon, estudioDe, fuenteDe, useGeometria } from './laboratorio'
import { DIMENSIONES, brechas, dispersion, elegirDimensiones, esDepartamento, grupos, leerMoran, moran, productividad, valoresPorAnio, vecinos, type Cuadrante } from './territorio'

type Seccion = 'brechas' | 'cifras' | 'mapa' | 'desigualdad' | 'espacial'
type Lectura = 'valor' | 'brecha' | 'variacion'
const SECCIONES: { k: Seccion; n: string; pregunta: string }[] = [
  { k: 'brechas', n: 'Brechas', pregunta: '¿Dónde está el departamento?' }, { k: 'cifras', n: 'En cifras', pregunta: 'Todas las del territorio' },
  { k: 'mapa', n: 'Mapa y ranking', pregunta: 'Una variable, un año, el país' },
  { k: 'desigualdad', n: 'Desigualdad', pregunta: 'Entre territorios y entre grupos' }, { k: 'espacial', n: 'Análisis espacial', pregunta: '¿Se parecen los vecinos?' },
]
const CAVEAT = 'Descriptivo: lo que las cifras muestran, no por qué. Un puesto o una brecha no dicen causas; la vecindad espacial señala parecidos, no contagios.'
const conDeps = (v: Variable) => departamentosDe(v).length >= 15
// el mapa no calcula estadísticos: le basta con ocho departamentos, como al que traía el Laboratorio de evidencia
const conMapa = (v: Variable) => departamentosDe(v).length >= 8
const depDe = (indice: Indice, terr: string) => (esDepartamento(terr) ? terr : indice.territorios.find((t) => t.g === 'departamento' && /^05$/.test(t.k))?.k ?? indice.territorios.find((t) => t.g === 'departamento')!.k)
const ordinal = (n: number) => `${n}.º`

// ── BRECHAS ─────────────────────────────────────────────────────────────────

function Brechas({ indice, terr: terrCtx, ir, par }: Contexto) {
  const terr = par.get('t') ?? depDe(indice, terrCtx)
  const elegidas = useMemo(() => elegirDimensiones(indice), [indice])
  const temas = useMemo(() => Array.from(new Set([...elegidas.map((x) => x.v.t), 'economia'])), [elegidas])
  const { datos } = useTemas(indice, temas)
  const listos = temas.every((t) => datos[t])
  const lista = useMemo(() => (listos ? brechas(datos, terr, elegidas) : []), [indice, datos, terr, elegidas, listos])
  // la productividad laboral: PBI real sobre ocupados, de las curvas por departamento del BCRP
  const prod = useMemo(() => {
    if (!listos) return null
    const pbi = indice.variables.find((v) => v.n === '«PBI» departamental a precios de 2007'), pea = indice.variables.find((v) => v.n === 'Población económicamente activa ocupada por departamento')
    if (!pbi || !pea) return null
    const cp = indDe(datos[pbi.t], pbi, pbi.r[0][0])?.c ?? {}, co = indDe(datos[pea.t], pea, pea.r[0][0])?.c ?? {}
    const p = productividad(cp, co)
    const nombre = nombreTerr(indice, terr)
    const mio = p[nombre]
    if (!mio?.length) return null
    const ult = mio[mio.length - 1]
    const todos = Object.entries(p).map(([n, c]) => [n, c.find((q) => q[0] === ult[0])?.[1] ?? NaN] as const).filter((x) => Number.isFinite(x[1])).sort((a, b) => b[1] - a[1])
    const media = todos.reduce((a, b) => a + b[1], 0) / todos.length
    return { periodo: ult[0], valor: ult[1], media, puesto: todos.findIndex((x) => x[0] === nombre) + 1, de: todos.length, u: 'soles de 2007 por ocupado' }
  }, [indice, datos, terr, listos])
  const peores = [...lista].filter((b) => b.mejorQuePeru === false).sort((a, b) => b.puesto / b.de - a.puesto / a.de).slice(0, 5)
  const mejores = lista.filter((b) => b.mejorQuePeru === true).length
  const ficha = lista.length ? fichaAnalisis({ titulo: `Brechas de ${nombreTerr(indice, terr)} frente al Perú`, variables: lista.map((b) => ({ n: b.n, u: b.u, fuente: indice.variables.find((v) => v.k === b.k)?.i ?? '', estudio: indice.variables.find((v) => v.k === b.k)?.e ?? '' })), territorios: [nombreTerr(indice, terr), 'Perú', 'los departamentos con dato'], periodos: 'el último año de cada variable', generado: indice.generado, url: window.location.href, nota: CAVEAT }) : ''
  if (!listos) return <Cargando />
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Un departamento frente al Perú en ocho dimensiones, con el último año de cada variable: el valor, la diferencia con el país (en las unidades de la variable) y el puesto entre los departamentos con dato, donde el primero es el mejor según el sentido de cada indicador. Tocar una tarjeta abre la ficha.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <SelectorTerritorio indice={indice} valor={terr} alCambiar={(t) => ir({ t }, { reemplazar: true })} solo={indice.territorios.filter((t) => t.g === 'departamento').map((t) => t.k)} etiqueta="Departamento" />
        {ficha && <Button size="small" onClick={() => copiarTexto(ficha, 'Ficha copiada.')}>Copiar la ficha</Button>}
      </Box>
      {lista.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ maxWidth: INTRO }}><b>{nombreTerr(indice, terr)}</b> está mejor que el Perú en <b>{mejores}</b> de {lista.filter((b) => b.mejorQuePeru !== null).length} indicadores.{peores.length ? <> Donde más rezago muestra: {peores.map((b) => `${b.rotulo} (${ordinal(b.puesto)} de ${b.de})`).join(', ')}.</> : null}</Typography>
        </Card>
      )}
      {DIMENSIONES.map((d) => {
        const mias = lista.filter((b) => b.dimension === d.k)
        const conProd = d.k === 'productividad' && prod
        if (!mias.length && !conProd) return null
        return (
          <Seccion key={d.k} titulo={d.n} sub={d.pregunta}>
            <Box sx={rejilla(230)}>
              {conProd && (
                <Tarjeta>
                  <Typography variant="body2" color="text.secondary" sx={{ minHeight: 36, lineHeight: 1.3 }}>Productividad laboral (PBI real por ocupado)</Typography>
                  <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{cifraCorta(prod.valor, 0)}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{prod.u} · {prod.periodo}</Typography>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>Media de los departamentos: {cifraCorta(prod.media, 0)} · {ordinal(prod.puesto)} de {prod.de}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>Cálculo propio: «PBI» departamental a precios de 2007 (BCRP) sobre la PEA ocupada (BCRP), último año común.</Typography>
                </Tarjeta>
              )}
              {mias.map((b) => (
                <Tarjeta key={b.k} onClick={() => ir({ vista: 'variable', v: b.k, t: `${terr},${PERU}` }, { limpiar: true })}>
                  <Typography variant="body2" color="text.secondary" sx={{ minHeight: 36, lineHeight: 1.3 }}>{b.rotulo}</Typography>
                  <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{cifraCorta(b.valor, b.dec)}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{b.u} · {b.anio}</Typography>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
                    {b.peru !== null ? `Perú ${cifraCorta(b.peru, b.dec)} · ${b.brecha! > 0 ? '+' : ''}${cifraCorta(b.brecha!, b.dec)} ${b.mejorQuePeru ? 'mejor' : 'peor'} · ` : ''}
                    <Box component="span" sx={{ fontWeight: b.puesto <= 5 ? 700 : 400 }}>{ordinal(b.puesto)} de {b.de}</Box>
                  </Typography>
                </Tarjeta>
              ))}
            </Box>
          </Seccion>
        )
      })}
      <Typography variant="caption" color="text.secondary">{CAVEAT}</Typography>
    </>
  )
}

// ── MAPA Y RANKING ──────────────────────────────────────────────────────────

function Mapa({ indice, terr: terrCtx, ir, par }: Contexto) {
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const geometria = useGeometria(indice.generado)
  const terr = par.get('t') ?? depDe(indice, terrCtx)
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? indice.variables.find((w) => /^Incidencia de la pobreza monetaria total$/.test(w.n) && conMapa(w)) ?? indice.variables.find(conMapa)
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const d = v ? datos[v.t] : undefined
  const x = (par.get('x') as Lectura) || 'valor'
  const dos = par.get('dos') === '1'
  const m = useMemo(() => (v && d ? valoresPorAnio(d, v) : new Map<string, Map<number, number>>()), [d, v])
  const anios = useMemo(() => aniosCon(m), [m])
  const anio = Number(par.get('anio')) || anios[anios.length - 1]
  const anio2 = Number(par.get('anio2')) || anios[Math.max(0, anios.length - 2)]
  // las tres lecturas del mapa (2026-11-24): el valor, su brecha con el Perú y su variación contra el año anterior
  const valorDe = (k: string, a: number): number | null => {
    const mm = m.get(k)
    if (!mm || !mm.has(a)) return null
    const val = mm.get(a) as number
    if (x === 'brecha') { const peruA = m.get(PERU)?.get(a); return peruA === undefined ? null : val - peruA }
    if (x === 'variacion') { const antes = mm.get(a - 1); return antes ? (100 * (val - antes)) / Math.abs(antes) : null }
    return val
  }
  const teselasDe = (a: number): Tesela[] => Object.entries(TESELAS).map(([k, [col, fila, abr]]) => ({ k, n: nombreTerr(indice, k), abr, col, fila, v: valorDe(k, a), destacada: k === terr }))
  const t1 = teselasDe(anio), t2 = dos ? teselasDe(anio2) : []
  const divergente = x !== 'valor'
  const escala = cortes([...t1, ...t2].map((t) => t.v).filter((q): q is number => q !== null), divergente)
  const ranking = t1.filter((t) => t.v !== null).sort((a, b) => b.v! - a.v!)
  const peruV = m.get(PERU)?.get(anio)
  const unidad = !v ? '' : x === 'brecha' ? `${v.u} sobre Perú` : x === 'variacion' ? '% de variación anual' : v.u
  const series: Serie[] = v && d ? [
    ...(m.get(PERU) ? [{ k: PERU, n: 'Perú', curva: [...m.get(PERU)!.entries()].sort((a, b) => a[0] - b[0]).map(([a, q]) => [String(a), q] as [string, number]), color: c.peru, referencia: true }] : []),
    ...(m.get(terr) ? [{ k: terr, n: nombreTerr(indice, terr), curva: [...m.get(terr)!.entries()].sort((a, b) => a[0] - b[0]).map(([a, q]) => [String(a), q] as [string, number]), color: c.serie(0), destacada: true }] : []),
    ...grupos(indice, d, v).filter((g) => ['x-urbano', 'x-urbana', 'x-rural'].includes(g.k)).map((g, i) => ({ k: g.k, n: g.n, curva: curvaDe(indDe(d, v, g.k)), color: c.serie(i + 1) })),
  ] : []
  if (!v) return <Alert severity="info">No hay variables con cobertura departamental.</Alert>
  if (!d) return <Cargando />
  const titulo = `${v.n}${x === 'brecha' ? ', brecha con Perú' : x === 'variacion' ? ', variación anual' : ''}, ${anio}${dos ? ` y ${anio2}` : ''}`
  const tabla: Tabla = { columnas: ['Territorio', `${anio} (${unidad})`, ...(dos ? [`${anio2} (${unidad})`] : [])], filas: t1.map((t, i) => [t.n, t.v ?? '', ...(dos ? [t2[i]?.v ?? ''] : [])]) }
  const ficha = fichaAnalisis({ titulo, variables: [{ n: v.n, u: v.u, fuente: fuenteDe(indice, d, v), estudio: estudioDe(indice, v) }], territorios: ['los departamentos con dato'], periodos: dos ? `${anio} y ${anio2}` : String(anio), transformacion: x === 'valor' ? undefined : unidad, generado: indice.generado, url: window.location.href, nota: geometria ? `Límites departamentales: ${geometria.fuente.n}, simplificados para la pantalla (tolerancia ${geometria.tolerancia}°).` : 'Mapa en teselas: una por departamento, en su lugar aproximado; no es una geometría oficial.' })
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Una variable, un año, el país: el mapa, el ranking y la serie del departamento frente al Perú y a sus áreas. Se puede mirar el valor, su brecha con el Perú o su variación anual, y dos años lado a lado. El año se mueve con el deslizador; tocar un departamento lo elige.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v.k} etiqueta="Variable" filtro={conMapa} alCambiar={(k) => ir({ v: k, anio: undefined, anio2: undefined }, { reemplazar: true })} />
        <SelectorTerritorio indice={indice} valor={terr} alCambiar={(t) => ir({ t }, { reemplazar: true })} solo={indice.territorios.filter((t) => t.g === 'departamento').map((t) => t.k)} etiqueta="Departamento" />
        <Select size="small" value={x} onChange={(e) => ir({ x: e.target.value === 'valor' ? undefined : e.target.value }, { reemplazar: true })}>
          <MenuItem value="valor">Valor</MenuItem><MenuItem value="brecha">Brecha con Perú</MenuItem><MenuItem value="variacion">Variación anual</MenuItem>
        </Select>
        <Chip size="small" label="Dos años lado a lado" variant={dos ? 'filled' : 'outlined'} onClick={() => ir({ dos: dos ? undefined : '1' }, { reemplazar: true })} />
      </Box>
      {anios.length === 0 && <Alert severity="info">Esta variable no tiene un año con ocho departamentos o más.</Alert>}
      {anios.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <SliderAnio anios={anios} anio={anio} alCambiar={(a) => ir({ anio: String(a) }, { reemplazar: true })} />
            {dos && <SliderAnio anios={anios} anio={anio2} alCambiar={(a) => ir({ anio2: String(a) }, { reemplazar: true })} />}
            <BarraAcciones svgRef={svgRef} titulo={titulo} pie={`Fuente: ${fuenteDe(indice, d, v)}`} cita={`${fuenteDe(indice, d, v)}\n${consultaApa(indice, v, titulo)}`}
              tabla={tabla} dec={v.d} consulta={par.toString()} colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} extra={<BotonFicha texto={ficha} />} />
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <Box>
              {dos && <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{anio}</Typography>}
              <GraficoMapa teselas={t1} geometria={geometria} cortes={escala} divergente={divergente} dec={v.d} unidad={unidad} svgRef={svgRef} alClic={(k) => ir({ t: k }, { reemplazar: true })} />
              <LeyendaMapa cortes={escala} divergente={divergente} dec={v.d} />
            </Box>
            <Box>
              {/* con dos años, el segundo mapa ocupa el sitio del ranking: son la misma comparación */}
              {dos ? (
                <>
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{anio2}</Typography>
                  <GraficoMapa teselas={t2} geometria={geometria} cortes={escala} divergente={divergente} dec={v.d} unidad={unidad} alClic={(k) => ir({ t: k }, { reemplazar: true })} />
                </>
              ) : (
                <>
                  <GraficoRanking barras={ranking.map((t) => ({ k: t.k, n: t.n, v: t.v!, destacada: t.k === terr }))} dec={v.d} unidad={unidad} />
                  {peruV !== undefined && x === 'valor' && <Typography variant="caption" color="text.secondary">Perú: {cifra(peruV, v.d)} {v.u}. {nombreTerr(indice, terr)}: {ordinal(ranking.findIndex((t) => t.k === terr) + 1)} de {ranking.length} de mayor a menor.</Typography>}
                </>
              )}
            </Box>
          </Box>
          {series.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Evolución</Typography>
              <GraficoLineas series={series} dec={v.d} unidad={v.u} alto={240} />
              <Leyenda items={series.map((s) => ({ n: s.n, color: s.color ?? c.tinta, discontinua: s.referencia }))} />
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{geometria ? <>Límites departamentales del INEI (<a href={geometria.fuente.url} target="_blank" rel="noreferrer">geoservidor del MINAM</a>, descarga del {geometria.fuente.descargado}), simplificados para la pantalla. </> : 'Teselas en el lugar aproximado de cada departamento (no es una geometría oficial). '}Fuente: {citaApa(indice, d, v)} {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── DESIGUALDAD ─────────────────────────────────────────────────────────────

function Desigualdad({ indice, ir, par }: Contexto) {
  const c = useColores()
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? indice.variables.find((w) => /^Incidencia de la pobreza monetaria total$/.test(w.n) && conDeps(w)) ?? indice.variables.find(conDeps)
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const d = v ? datos[v.t] : undefined
  const m = useMemo(() => (v && d ? valoresPorAnio(d, v) : new Map<string, Map<number, number>>()), [d, v])
  const disp = useMemo(() => dispersion(m), [m])
  const gs = v && d ? grupos(indice, d, v) : []
  const ult = disp[disp.length - 1], primero = disp[0]
  const series: Serie[] = disp.length ? [
    { k: 'cv', n: 'Coeficiente de variación (%)', curva: disp.map((x) => [String(x.anio), x.cv]), color: c.serie(0), destacada: true },
    { k: 'gini', n: 'Gini entre departamentos × 100', curva: disp.map((x) => [String(x.anio), 100 * x.gini]), color: c.serie(1) },
  ] : []
  const razon: Serie[] = disp.length && disp.every((x) => Number.isFinite(x.razon)) ? [{ k: 'razon', n: 'Razón máximo / mínimo', curva: disp.map((x) => [String(x.anio), x.razon]), color: c.serie(2) }] : []
  if (!v) return <Alert severity="info">No hay variables con cobertura departamental.</Alert>
  if (!d) return <Cargando />
  const tendencia = ult && primero && ult.anio !== primero.anio ? (ult.cv < primero.cv * 0.9 ? 'Los departamentos se han acercado (convergencia): la dispersión bajó' : ult.cv > primero.cv * 1.1 ? 'Los departamentos se han alejado: la dispersión subió' : 'La dispersión entre departamentos se mantiene') : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cuánto difieren los departamentos entre sí, año por año: el coeficiente de variación, el Gini entre departamentos (cada uno pesa igual) y la razón entre el mayor y el menor. Y, donde la variable los trae, los grupos de población (área, región, sexo, edad) frente al Perú.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v.k} etiqueta="Variable" filtro={conDeps} alCambiar={(k) => ir({ v: k }, { reemplazar: true })} />
      </Box>
      {disp.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Entre departamentos: {v.n}</Typography>
          <GraficoLineas series={series} dec={1} unidad="dispersión" alto={240} conCero />
          <Leyenda items={series.map((s) => ({ n: s.n, color: s.color ?? c.tinta }))} />
          {razon.length > 0 && <><GraficoLineas series={razon} dec={1} unidad="veces" alto={160} conCero /><Leyenda items={[{ n: 'Razón entre el departamento mayor y el menor (veces)', color: c.serie(2) }]} /></>}
          {ult && (
            <TableContainer sx={{ mt: 1.5 }}><Table size="small" sx={{ '& th': { fontWeight: 600 }, '& td': { fontVariantNumeric: 'tabular-nums' } }}>
              <TableHead><TableRow><TableCell /><TableCell align="right">{primero.anio}</TableCell><TableCell align="right">{ult.anio}</TableCell></TableRow></TableHead>
              <TableBody>
                <TableRow><TableCell>Departamentos con dato</TableCell><TableCell align="right">{primero.n}</TableCell><TableCell align="right">{ult.n}</TableCell></TableRow>
                <TableRow><TableCell>Media ({v.u})</TableCell><TableCell align="right">{cifra(primero.media, v.d)}</TableCell><TableCell align="right">{cifra(ult.media, v.d)}</TableCell></TableRow>
                <TableRow><TableCell>Coeficiente de variación</TableCell><TableCell align="right">{cifra(primero.cv, 1)} %</TableCell><TableCell align="right">{cifra(ult.cv, 1)} %</TableCell></TableRow>
                <TableRow><TableCell>Gini entre departamentos</TableCell><TableCell align="right">{cifra(primero.gini, 3)}</TableCell><TableCell align="right">{cifra(ult.gini, 3)}</TableCell></TableRow>
                <TableRow><TableCell>Mayor</TableCell><TableCell align="right">{nombreTerr(indice, primero.max[0])} ({cifra(primero.max[1], v.d)})</TableCell><TableCell align="right">{nombreTerr(indice, ult.max[0])} ({cifra(ult.max[1], v.d)})</TableCell></TableRow>
                <TableRow><TableCell>Menor</TableCell><TableCell align="right">{nombreTerr(indice, primero.min[0])} ({cifra(primero.min[1], v.d)})</TableCell><TableCell align="right">{nombreTerr(indice, ult.min[0])} ({cifra(ult.min[1], v.d)})</TableCell></TableRow>
              </TableBody>
            </Table></TableContainer>
          )}
          {tendencia && <Typography variant="body2" sx={{ mt: 1.5 }}>{tendencia} de {cifra(primero.cv, 1)} % a {cifra(ult.cv, 1) } % entre {primero.anio} y {ult.anio}.</Typography>}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Cada departamento pesa lo mismo (no por población). {CAVEAT}</Typography>
        </Card>
      )}
      {gs.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Entre grupos de población, Perú</Typography>
          <TableContainer><Table size="small" sx={{ '& th': { fontWeight: 600 }, '& td': { fontVariantNumeric: 'tabular-nums' } }}>
            <TableHead><TableRow><TableCell>Grupo</TableCell><TableCell>Tipo</TableCell><TableCell align="right">Valor</TableCell><TableCell align="right">Frente al Perú</TableCell><TableCell>Periodo</TableCell></TableRow></TableHead>
            <TableBody>
              {gs.map((g) => <TableRow key={g.k} hover sx={{ cursor: 'pointer' }} onClick={() => ir({ vista: 'variable', v: v.k, t: `${g.k},${PERU}` }, { limpiar: true })}><TableCell>{g.n}</TableCell><TableCell sx={{ color: 'text.secondary' }}>{g.g}</TableCell><TableCell align="right">{cifra(g.valor, v.d)}</TableCell><TableCell align="right">{g.peru === null ? '—' : `${g.valor - g.peru > 0 ? '+' : ''}${cifra(g.valor - g.peru, v.d)}`}</TableCell><TableCell>{g.periodo}</TableCell></TableRow>)}
            </TableBody>
          </Table></TableContainer>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Los grupos son los cortes que publica la fuente para el Perú; la diferencia va en las unidades de la variable.</Typography>
        </Card>
      )}
      {gs.length === 0 && disp.length > 0 && <Typography variant="body2" color="text.secondary">Esta variable no trae cortes por grupo de población.</Typography>}
    </>
  )
}

// ── ANÁLISIS ESPACIAL ───────────────────────────────────────────────────────

const CUADRANTES: { k: Cuadrante; n: string; v: number; texto: string }[] = [
  { k: 'alto-alto', n: 'Alto rodeado de altos', v: 4, texto: 'conglomerado alto' }, { k: 'bajo-bajo', n: 'Bajo rodeado de bajos', v: 1, texto: 'conglomerado bajo' },
  { k: 'alto-bajo', n: 'Alto rodeado de bajos', v: 3, texto: 'destaca sobre sus vecinos' }, { k: 'bajo-alto', n: 'Bajo rodeado de altos', v: 2, texto: 'rezagado frente a sus vecinos' },
]

function Espacial({ indice, terr: terrCtx, ir, par }: Contexto) {
  const c = useColores()
  const geometria = useGeometria(indice.generado)
  const terr = par.get('t') ?? depDe(indice, terrCtx)
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? indice.variables.find((w) => /^Incidencia de la pobreza monetaria total$/.test(w.n) && conDeps(w)) ?? indice.variables.find(conDeps)
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const d = v ? datos[v.t] : undefined
  const m = useMemo(() => (v && d ? valoresPorAnio(d, v) : new Map<string, Map<number, number>>()), [d, v])
  const anios = useMemo(() => aniosCon(m, 15), [m])
  const anio = Number(par.get('anio')) || anios[anios.length - 1]
  const vec = useMemo(() => (geometria ? vecinos(geometria) : null), [geometria])
  const valores = useMemo(() => { const x = new Map<string, number>(); m.forEach((mm, k) => { if (esDepartamento(k) && mm.has(anio)) x.set(k, mm.get(anio)!) }); return x }, [m, anio])
  const res = vec && valores.size ? moran(valores, vec) : null
  const porDep = new Map(res?.locales.map((l) => [l.k, l]) ?? [])
  const teselas: Tesela[] = Object.entries(TESELAS).map(([k, [col, fila, abr]]) => ({ k, n: nombreTerr(indice, k), abr, col, fila, v: porDep.has(k) ? CUADRANTES.find((q) => q.k === porDep.get(k)!.cuadrante)!.v : null, destacada: k === terr }))
  const mio = porDep.get(terr)
  const ficha = v && res ? fichaAnalisis({ titulo: `${v.n}, ${anio}: autocorrelación espacial`, variables: [{ n: v.n, u: v.u, fuente: v.i, estudio: `${v.e}@${indice.estudios[v.e]?.version ?? ''}` }], territorios: [`${res.n} departamentos con vecinos y dato`], periodos: String(anio), transformacion: 'I de Moran con pesos de contigüidad (fronteras compartidas en la geometría oficial del INEI) estandarizados por fila; z bajo el supuesto de normalidad; cuadrantes por el valor estandarizado y el rezago espacial', generado: indice.generado, url: window.location.href, nota: `${leerMoran(res)} ${CAVEAT}` }) : ''
  if (!v) return <Alert severity="info">No hay variables con cobertura departamental.</Alert>
  if (!d || !geometria) return <Cargando />
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>¿Un departamento se parece a sus vecinos? La vecindad sale de las fronteras compartidas en la geometría oficial; la I de Moran dice si los valores altos y bajos se agrupan en el espacio más de lo que haría el azar, y cada departamento queda en un cuadrante según su valor y el de sus vecinos.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v.k} etiqueta="Variable" filtro={conDeps} alCambiar={(k) => ir({ v: k, anio: undefined }, { reemplazar: true })} />
        {anios.length > 0 && <SliderAnio anios={anios} anio={anio} alCambiar={(a) => ir({ anio: String(a) }, { reemplazar: true })} />}
        {ficha && <Button size="small" onClick={() => copiarTexto(ficha, 'Ficha copiada.')}>Copiar la ficha</Button>}
      </Box>
      {!res && <Alert severity="info">No hay suficientes departamentos con dato y vecinos para este año.</Alert>}
      {res && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="body2" sx={{ mb: 1 }}><b>{leerMoran(res)}</b></Typography>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <Box>
              <GraficoMapa teselas={teselas} geometria={geometria} cortes={[0.5, 1.5, 2.5, 3.5, 4.5]} divergente={false} dec={0} unidad="cuadrante" sinCifra rotulo={(t) => (t.v === null ? 'sin dato o sin vecinos' : `${CUADRANTES.find((q) => q.v === t.v)!.n} · ${cifra(valores.get(t.k) ?? NaN, v.d)} ${v.u}`)} alClic={(k) => ir({ t: k }, { reemplazar: true })} />
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
                {[...CUADRANTES].sort((a, b) => a.v - b.v).map((q) => <Box key={q.k} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: c.mezcla(0.15 + 0.85 * (q.v / 4), c.serie(0)), border: '1px solid', borderColor: 'divider' }} /><Typography variant="caption" color="text.secondary">{q.n}</Typography></Box>)}
              </Box>
            </Box>
            <Box>
              {mio && <Typography variant="body2" sx={{ mb: 1 }}><b>{nombreTerr(indice, terr)}</b>: {CUADRANTES.find((q) => q.k === mio.cuadrante)!.texto} (valor estandarizado {cifra(mio.z, 2)}, vecinos {cifra(mio.rezago, 2)}). Vecinos: {(vec!.get(terr) ?? []).map((k) => nombreTerr(indice, k)).join(', ') || 'ninguno'}.</Typography>}
              <TableContainer sx={{ maxHeight: 420 }}><Table size="small" stickyHeader sx={{ '& th': { fontWeight: 600 }, '& td': { fontVariantNumeric: 'tabular-nums' } }}>
                <TableHead><TableRow><TableCell>Departamento</TableCell><TableCell align="right">{v.u}</TableCell><TableCell align="right">Vecinos (media)</TableCell><TableCell>Cuadrante</TableCell></TableRow></TableHead>
                <TableBody>
                  {[...res.locales].sort((a, b) => b.ii - a.ii).map((l) => {
                    const vs = (vec!.get(l.k) ?? []).filter((k) => valores.has(k))
                    const media = vs.length ? vs.reduce((a, k) => a + valores.get(k)!, 0) / vs.length : NaN
                    return <TableRow key={l.k} hover selected={l.k === terr} sx={{ cursor: 'pointer' }} onClick={() => ir({ t: l.k }, { reemplazar: true })}><TableCell>{nombreTerr(indice, l.k)}</TableCell><TableCell align="right">{cifra(valores.get(l.k)!, v.d)}</TableCell><TableCell align="right">{cifra(media, v.d)}</TableCell><TableCell sx={{ whiteSpace: 'nowrap' }}>{CUADRANTES.find((q) => q.k === l.cuadrante)!.n}</TableCell></TableRow>
                  })}
                </TableBody>
              </Table></TableContainer>
            </Box>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>I de Moran con pesos de contigüidad estandarizados por fila; z bajo el supuesto de normalidad (|z| ≥ 1,96 se lee como clara). Un cuadrante dice parecido con los vecinos, no causa. Fuentes: {citaApa(indice, datos[v.t], v)}; {referenciaPagina('Límites departamentales del Instituto Nacional de Estadística e Informática', 'MINAM', '', 'Geoservidor')}</Typography>
        </Card>
      )}
    </>
  )
}

// ── la pantalla ─────────────────────────────────────────────────────────────

export default function Territorial(ctx: Contexto) {
  const sec = (ctx.par.get('sec') as Seccion) || 'brechas'
  const Cuerpo = { brechas: Brechas, cifras: Territorios, mapa: Mapa, desigualdad: Desigualdad, espacial: Espacial }[sec] ?? Brechas
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25, mb: 0.5 }}>Laboratorio de desarrollo territorial</Typography>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Las brechas y oportunidades de Ayacucho y de los demás departamentos, con las cifras oficiales por territorio: empleo, ingresos, pobreza, productividad, inversión, educación, salud, servicios y seguridad; la desigualdad entre territorios y grupos; y el análisis espacial con la geometría oficial. Datos del {ctx.indice.generado}.</Typography>
      <Tabs value={sec} onChange={(_e, k: Seccion) => ctx.ir({ sec: k }, { reemplazar: true })} variant="scrollable" scrollButtons="auto" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        {SECCIONES.map((s) => <Tab key={s.k} value={s.k} label={<Box><Box component="span" sx={{ fontWeight: 600 }}>{s.n}</Box><Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{s.pregunta}</Typography></Box>} sx={{ textTransform: 'none', alignItems: 'flex-start', minHeight: 56 }} />)}
      </Tabs>
      <Cuerpo {...ctx} />
    </Box>
  )
}
