/**
 * El LABORATORIO FISCAL Y PRESUPUESTARIO (2026-10-31, propuesta §04): cómo recauda, asigna y ejecuta recursos el Estado,
 * con las series del SIAF, el BCRP y la SUNAT que datafw ya entrega. Cinco mesas (`?vista=fiscal&sec=…`):
 *   ingresos     presión tributaria, IGV, renta e ingresos corrientes del Gobierno Central (% del PBI); lo no tributario
 *                como diferencia; la recaudación de SUNAT por departamento;
 *   presupuesto  la cadena del gasto de un territorio, un año y un nivel de gobierno: PIA → PIM → certificado →
 *                comprometido → devengado → girado, cada etapa con su definición (no son intercambiables), el avance y la
 *                modificación neta a lo largo de los años;
 *   gasto        por función (devengado y avance), por nivel de gobierno y por territorio (devengado por habitante en
 *                el mapa); por programa presupuestal no hay serie en el acervo y se dice;
 *   deuda        déficit, intereses, deuda bruta, neta, externa e interna, y la aritmética de la sostenibilidad: con r, g y
 *                el saldo primario a la vista, la deuda a diez años y el saldo que la estabiliza;
 *   costos       cuánto pesa un costo frente al PIM, el devengado, una función, el PBI y la población, y el salto al
 *                simulador de Yachay con esa referencia.
 * Lo puro está en fiscal.ts (con pruebas); nada se calcula en el servidor.
 */
import { useMemo, useState } from 'react'
import { Box, Button, Card, MenuItem, Select, Slider, Tab, Table, TableBody, TableCell, TableContainer, TableRow, Tabs, TextField, Typography } from '@mui/material'
import { anioDe, cifra, cifraCorta, citaApa, curvaDe, indDe, PERU, publicada, type DatosTema, type Indice, type Variable } from './datos'
import { copiarTexto } from './acciones'
import { Cargando, INTRO, SelectorTerritorio, Tarjeta, rejilla, useTemas, type Contexto } from './vistas'
import { nombreTerr } from './Explorador'
import { filtrarFacetas, type Seleccion } from '@qillqa/tiqsi'
import { FACETAS_GASTO, VISTAS, registroDeFuncion, seleccionAUrl, seleccionDeUrl } from './facetasObservatorio'
import { BotonFiltros, LineaFiltros } from './filtros'
import { GraficoLineas, GraficoMapa, GraficoRanking, Leyenda, LeyendaMapa, useColores, type Serie, type Tesela } from './graficos'
import { TESELAS, cortes, fichaAnalisis } from './analisis'
import { useGeometria } from './laboratorio'
import { ETAPAS, NIVELES, aniosCadena, cadena, crecimientoMedio, funciones, peso, porComponente, proyectarDeuda, saldoEstabilizador, serieFiscal, tasaImplicita, valorEn, variableAvance, variableEtapa, type Nivel } from './fiscal'

type Seccion = 'ingresos' | 'presupuesto' | 'gasto' | 'deuda' | 'costos'
const SECCIONES: { k: Seccion; n: string; pregunta: string }[] = [
  { k: 'ingresos', n: 'Ingresos', pregunta: '¿Cuánto y de dónde recauda?' }, { k: 'presupuesto', n: 'Presupuesto', pregunta: 'De lo aprobado a lo pagado' },
  { k: 'gasto', n: 'Gasto', pregunta: 'Por función, nivel y territorio' }, { k: 'deuda', n: 'Deuda y sostenibilidad', pregunta: '¿Cuánto debe y cuánto puede?' },
  { k: 'costos', n: 'Costos y escenarios', pregunta: '¿Cuánto pesa una propuesta?' },
]
const CAVEAT = 'Descriptivo: lo que las series muestran. El año en curso llega a la fecha de corte de la descarga; la aritmética de la deuda es la de sus supuestos, no una predicción.'
const soles = (m: number | null, dec = 0) => (m === null ? '—' : `S/ ${cifra(m, dec)} millones`)

function usePiezas(indice: Indice) {
  const { datos } = useTemas(indice, ['fiscal', 'economia'])
  const listos = !!datos.fiscal && !!datos.economia
  const pbi = indice.variables.find((v) => publicada(v, 'actividad-economica-peru', (n) => n === 'PBI a precios corrientes'))
  const poblacion = indice.variables.find((v) => publicada(v, 'actividad-economica-peru', (n) => n.startsWith('Población (la que usa el BCRP')))
  return { datos, listos, pbi, poblacion }
}
/** Perú y los departamentos: los territorios con cadena del gasto. */
const territoriosFiscales = (indice: Indice) => [PERU, ...indice.territorios.filter((t) => t.g === 'departamento').map((t) => t.k)]
const curvaPeru = (datos: Record<string, DatosTema>, v: Variable | undefined) => (v ? curvaDe(indDe(datos[v.t], v, PERU)) : [])
// La fuente en APA 7 (2026-11-16): `citaApa`, la misma regla de todo el Observatorio.
const fuente = (indice: Indice, datos: Record<string, DatosTema>, v: Variable | undefined) => (v ? citaApa(indice, datos[v.t], v) : '')
/** El último año cerrado de una cadena: el anterior al que lleva «al <día> <mes>». */
function anioCerrado(indice: Indice, datos: Record<string, DatosTema>, terr: string): number {
  const v = variableEtapa(indice, 'pim', 'todos')
  const fila = v?.r.find((r) => r[0] === terr)
  const anios = aniosCadena(indice, datos, terr)
  const ult = anios[anios.length - 1] ?? new Date().getFullYear()
  return fila && /, al /.test(fila[2]) ? ult - 1 : ult
}

// ── INGRESOS ────────────────────────────────────────────────────────────────

function Ingresos({ indice, ir, par }: Contexto) {
  const c = useColores()
  const { datos, listos } = usePiezas(indice)
  const anio = Number(par.get('anio')) || 0
  if (!listos) return <Cargando />
  const claves = ['presion', 'igv', 'renta', 'corrientes'] as const
  const vs = claves.map((k) => serieFiscal(indice, k))
  const series: Serie[] = vs.flatMap((v, i) => (v ? [{ k: v.k, n: v.n, curva: curvaPeru(datos, v).filter((p) => (anioDe(p[0]) ?? 0) >= 1990), color: c.serie(i) }] : []))
  const corr = curvaPeru(datos, vs[3]), trib = curvaPeru(datos, vs[0])
  const noTrib = corr.map((p) => { const t = trib.find((q) => q[0] === p[0]); return t ? [p[0], p[1] - t[1]] as [string, number] : null }).filter((x): x is [string, number] => !!x)
  const recaud = indice.variables.find((v) => publicada(v, 'economia-departamental-bcrp', (n) => n.startsWith('Tributos internos recaudados por SUNAT')))
  const aniosRec = recaud ? Array.from(new Set(Object.values(indDe(datos.fiscal, recaud, recaud.r[0][0])?.c ?? {}).flatMap((cu) => cu.map((p) => anioDe(p[0]))).filter((a): a is number => a !== null))).sort((a, b) => a - b) : []
  const anioRec = anio || aniosRec[aniosRec.length - 1]
  const ranking = recaud ? porComponente(datos, recaud, anioRec) : []
  const total = ranking.reduce((a, b) => a + b.v, 0)
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Lo que el Gobierno Central recauda, en % del PBI: los ingresos tributarios (la presión tributaria), sus dos impuestos mayores y los ingresos corrientes totales. Lo no tributario (regalías, canon, tasas, contribuciones) se muestra como la diferencia entre corrientes y tributarios. Abajo, la recaudación de la SUNAT por departamento.</Typography>
      {series.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Ingresos del Gobierno Central, % del PBI</Typography>
          <GraficoLineas series={[...series, ...(noTrib.length ? [{ k: 'nt', n: 'No tributarios (corrientes − tributarios)', curva: noTrib, color: c.serie(4), referencia: true }] : [])]} dec={1} unidad="% del PBI" alto={300} conCero />
          <Leyenda items={[...series.map((s) => ({ n: s.n, color: s.color ?? c.tinta })), ...(noTrib.length ? [{ n: 'No tributarios (corrientes − tributarios), aproximación', color: c.serie(4), discontinua: true }] : [])]} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Fuente: {fuente(indice, datos, vs[0])}. Lo no tributario es una diferencia, no una serie publicada: úsese como orden de magnitud. {CAVEAT}</Typography>
        </Card>
      )}
      {recaud && ranking.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>Tributos internos recaudados por SUNAT por departamento, {anioRec}</Typography>
            <Select size="small" value={anioRec} onChange={(e) => ir({ anio: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 100 }}>{aniosRec.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}</Select>
            <Typography variant="body2" color="text.secondary">{recaud.u} · total {cifraCorta(total, 0)}</Typography>
          </Box>
          <GraficoRanking barras={ranking.map((x) => ({ k: x.n, n: x.n, v: x.v, destacada: x.n === nombreTerr(indice, par.get('t') ?? '') }))} dec={0} unidad={recaud.u} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Lima concentra la recaudación por el domicilio fiscal de las empresas, no por dónde se genera la actividad. Fuente: {fuente(indice, datos, recaud)}.</Typography>
        </Card>
      )}
    </>
  )
}

// ── PRESUPUESTO: la cadena del gasto ────────────────────────────────────────

function Presupuesto({ indice, terr: terrCtx, ir, par }: Contexto) {
  const c = useColores()
  const { datos, listos } = usePiezas(indice)
  const terr = par.get('t') ?? (variableEtapa(indice, 'pim', 'todos')?.r.some((r) => r[0] === terrCtx) ? terrCtx : PERU)
  const nivel = (par.get('nivel') as Nivel) || 'todos'
  const anios = listos ? aniosCadena(indice, datos, terr) : []
  const anio = Number(par.get('anio')) || (listos ? anioCerrado(indice, datos, terr) : 0)
  const cad = listos && anio ? cadena(indice, datos, terr, anio, nivel) : null
  const max = cad ? Math.max(...cad.etapas.map((e) => e.v ?? 0), 1) : 1
  const avances: Serie[] = listos ? NIVELES.map((n, i) => { const va = variableAvance(indice, n.k); return { k: n.k, n: n.n, curva: va ? curvaDe(indDe(datos.fiscal, va, terr)) : [], color: c.serie(i), destacada: n.k === nivel } }).filter((s) => s.curva.length) : []
  const modif: Serie[] = listos ? [{ k: 'mod', n: 'Modificación neta (PIM − PIA), % del PIA', curva: anios.map((a) => { const p = valorEn(datos, variableEtapa(indice, 'pia', nivel), terr, a), m = valorEn(datos, variableEtapa(indice, 'pim', nivel), terr, a); return p && m !== null ? [String(a), (100 * (m - p)) / p] as [string, number] : null }).filter((x): x is [string, number] => !!x), color: c.serie(3) }] : []
  const ficha = cad ? fichaAnalisis({ titulo: `Cadena del gasto, ${nombreTerr(indice, terr)}, ${anio}, ${NIVELES.find((n) => n.k === nivel)!.n}`, variables: ETAPAS.map((e) => ({ n: `${e.largo} (${e.n})`, u: 'millones de S/ corrientes', fuente: fuente(indice, datos, variableEtapa(indice, e.k, nivel)), estudio: `${variableEtapa(indice, e.k, nivel)?.e ?? ''}@${indice.estudios[variableEtapa(indice, e.k, nivel)?.e ?? '']?.version ?? ''}` })), territorios: [nombreTerr(indice, terr)], periodos: String(anio), generado: indice.generado, url: window.location.href, nota: CAVEAT }) : ''
  if (!listos) return <Cargando />
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>De lo aprobado a lo pagado, en un territorio, un año y un nivel de gobierno. Las seis etapas no son intercambiables: cada una dice una cosa distinta, y «ejecutado» quiere decir devengado sobre PIM.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <SelectorTerritorio indice={indice} valor={terr} alCambiar={(t) => ir({ t, anio: undefined }, { reemplazar: true })} solo={territoriosFiscales(indice)} />
        <Select size="small" value={anio} onChange={(e) => ir({ anio: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 100 }}>{anios.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}</Select>
        <Select size="small" value={nivel} onChange={(e) => ir({ nivel: e.target.value }, { reemplazar: true })} sx={{ minWidth: 190 }}>{NIVELES.map((n) => <MenuItem key={n.k} value={n.k}>{n.n}</MenuItem>)}</Select>
        {ficha && <Button size="small" onClick={() => copiarTexto(ficha, 'Ficha copiada.')}>Copiar la ficha</Button>}
      </Box>
      {cad && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>La cadena del gasto, {nombreTerr(indice, terr)} {anio}, {NIVELES.find((n) => n.k === nivel)!.n.toLowerCase()}</Typography>
          <Box sx={{ display: 'grid', gap: 1 }}>
            {cad.etapas.map((e, i) => (
              <Box key={e.k} sx={{ display: 'grid', gridTemplateColumns: { xs: '92px 1fr', sm: '140px 1fr 150px' }, gap: 1, alignItems: 'center' }}>
                <Box><Typography variant="body2" sx={{ fontWeight: 700 }}>{e.n}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>{e.largo}</Typography></Box>
                {/* La cifra en su propio fondo (2026-11-13): blanca sobre la barra, quedaba sobre el riel claro cuando la barra
                    era corta (1,26:1). */}
                <Box sx={{ position: 'relative', height: 26, bgcolor: c.borde, borderRadius: 1, overflow: 'hidden' }}>
                  <Box sx={{ position: 'absolute', inset: 0, width: `${e.v ? (100 * e.v) / max : 0}%`, bgcolor: c.mezcla(0.35 + 0.65 * ((i + 1) / ETAPAS.length), c.serie(0)), borderRadius: 1 }} />
                  <Typography variant="caption" sx={{ position: 'absolute', left: 6, top: 4, px: 0.5, borderRadius: 0.5, fontWeight: 600, color: c.tinta, bgcolor: c.superficie }}>{e.v === null ? 'sin dato' : `${cifraCorta(e.v, 0)} millones`}</Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}>{e.pctPim === null ? '' : `${cifra(e.pctPim, 1)} % del PIM`}{e.k === 'pia' && cad.modificacion !== null ? ` · modificación ${cad.modificacion >= 0 ? '+' : ''}${cifraCorta(cad.modificacion, 0)} millones` : ''}</Typography>
              </Box>
            ))}
          </Box>
          <Typography variant="body2" sx={{ mt: 1.5 }}>Avance de la ejecución: <b>{cad.avance === null ? '—' : `${cifra(cad.avance, 1)} %`}</b> (devengado sobre PIM){cad.modificacion !== null && cad.etapas[0].v ? `; el PIM ${cad.modificacion >= 0 ? 'creció' : 'bajó'} ${cifra(Math.abs((100 * cad.modificacion) / cad.etapas[0].v), 1)} % frente al PIA` : ''}.</Typography>
          <Box sx={{ mt: 1.5, display: 'grid', gap: 0.5 }}>
            {cad.etapas.map((e) => <Typography key={e.k} variant="caption" color="text.secondary"><b>{e.n}</b>: {e.def}</Typography>)}
          </Box>
        </Card>
      )}
      {avances.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Avance de la ejecución por nivel de gobierno, {nombreTerr(indice, terr)}</Typography>
          <GraficoLineas series={avances} dec={1} unidad="% del PIM" alto={260} />
          <Leyenda items={avances.map((s) => ({ n: s.n, color: s.color ?? c.tinta }))} />
          {modif[0]?.curva.length > 1 && (
            <>
              <Typography variant="body2" sx={{ fontWeight: 600, mt: 2, mb: 0.5 }}>Cuánto cambia el presupuesto durante el año (PIM − PIA, % del PIA)</Typography>
              <GraficoLineas series={modif} dec={1} unidad="% del PIA" alto={200} conCero />
            </>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Fuente: {fuente(indice, datos, variableEtapa(indice, 'pim', 'todos'))}. {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── GASTO: función, nivel, territorio ───────────────────────────────────────

function Gasto({ indice, terr: terrCtx, ir, par }: Contexto) {
  const c = useColores()
  const { datos, listos } = usePiezas(indice)
  const geometria = useGeometria(indice.generado)
  const terr = par.get('t') ?? (variableEtapa(indice, 'dev', 'todos')?.r.some((r) => r[0] === terrCtx) ? terrCtx : PERU)
  const anios = listos ? aniosCadena(indice, datos, terr) : []
  const anio = Number(par.get('anio')) || (listos ? anioCerrado(indice, datos, terr) : 0)
  const todas = listos && anio ? funciones(indice, datos, terr, anio) : []
  // El panel común de filtros sobre las funciones (2026-11-10, fase 7): varias funciones a la vez, rangos de devengado y de
  // avance; el territorio, el año y el nivel siguen siendo de la mesa (una cadena del gasto es de un territorio y un año).
  const fTexto = par.get('f')
  const sel = useMemo(() => seleccionDeUrl(fTexto) ?? {}, [fTexto])
  const registrosFun = todas.map(registroDeFuncion)
  const elegidas = new Set(filtrarFacetas(registrosFun, FACETAS_GASTO, sel).map((r) => r.id))
  const fun = todas.filter((f) => elegidas.has(f.k))
  const ponerSel = (s: Seleccion) => ir({ f: seleccionAUrl(s) }, { reemplazar: true })
  // El porcentaje de cada función es sobre el devengado de TODAS (lo filtrado no cambia el total del año).
  const totalFun = todas.reduce((a, b) => a + b.dev, 0)
  const niveles = listos ? (['nacional', 'regional', 'local'] as const).map((n, i) => ({ k: n, n: NIVELES.find((x) => x.k === n)!.n, v: valorEn(datos, variableEtapa(indice, 'dev', n), terr, anio) ?? 0, color: c.serie(i) })) : []
  const totalNiv = niveles.reduce((a, b) => a + b.v, 0)
  const pc = indice.variables.find((v) => publicada(v, 'ejecucion-presupuestal-departamental', (n) => n === 'Gasto devengado por habitante, todos los niveles de gobierno'))
  const anioPc = Math.min(anio, Number(pc?.r.find((r) => r[0] === PERU)?.[2].slice(0, 4)) || anio)
  const teselas: Tesela[] = listos && pc ? Object.entries(TESELAS).map(([k, [col, fila, abr]]) => ({ k, n: nombreTerr(indice, k), abr, col, fila, v: valorEn(datos, pc, k, anioPc), destacada: k === terr })) : []
  const escala = cortes(teselas.map((t) => t.v).filter((x): x is number => x !== null), false)
  if (!listos) return <Cargando />
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>El gasto devengado de un año: por función (en qué), por nivel de gobierno (quién) y por territorio (dónde, por habitante). Por programa presupuestal el acervo no trae serie, y se dice.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <SelectorTerritorio indice={indice} valor={terr} alCambiar={(t) => ir({ t, anio: undefined }, { reemplazar: true })} solo={territoriosFiscales(indice)} />
        <Select size="small" value={anio} onChange={(e) => ir({ anio: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 100 }}>{anios.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}</Select>
      </Box>
      <Box sx={rejilla(360)}>
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.75 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, flex: '1 1 auto' }}>Por función, {nombreTerr(indice, terr)} {anio}</Typography>
            {todas.length > 0 && <BotonFiltros facetas={FACETAS_GASTO} registros={registrosFun} seleccion={sel} alCambiar={ponerSel} vista={VISTAS.gasto} titulo="Filtros de las funciones" />}
          </Box>
          {todas.length > 0 && Object.keys(sel).length > 0 && (
            <Box sx={{ mb: 1 }}><LineaFiltros facetas={FACETAS_GASTO} registros={registrosFun} seleccion={sel} alCambiar={ponerSel} objeto="funciones" /></Box>
          )}
          {fun.length > 0 ? (
            <>
              <GraficoRanking barras={fun.map((f) => ({ k: f.k, n: f.n, v: f.dev, nota: f.avance === null ? undefined : `avance ${cifra(f.avance, 1)} %` }))} dec={0} unidad="millones de S/ corrientes" />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{fun.slice(0, 3).map((f) => `${f.n} ${cifra((100 * f.dev) / totalFun, 1)} %`).join(' · ')} del devengado por función. Tocar una función abre su ficha.</Typography>
            </>
          ) : <Typography variant="body2" color="text.secondary">{todas.length ? 'Ninguna función cumple los filtros.' : 'Sin gasto por función para ese año.'}</Typography>}
        </Card>
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Por nivel de gobierno, {nombreTerr(indice, terr)} {anio}</Typography>
          {totalNiv > 0 ? (
            <>
              <Box sx={{ display: 'flex', height: 28, borderRadius: 1, overflow: 'hidden', mb: 1 }}>
                {niveles.map((n) => <Box key={n.k} sx={{ width: `${(100 * n.v) / totalNiv}%`, bgcolor: n.color }} title={`${n.n}: ${cifra((100 * n.v) / totalNiv, 1)} %`} />)}
              </Box>
              <TableContainer><Table size="small"><TableBody>
                {niveles.map((n) => <TableRow key={n.k}><TableCell><Box component="span" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', bgcolor: n.color, mr: 1 }} />{n.n}</TableCell><TableCell align="right">{soles(n.v)}</TableCell><TableCell align="right">{cifra((100 * n.v) / totalNiv, 1)} %</TableCell></TableRow>)}
              </TableBody></Table></TableContainer>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Devengado del año por nivel de gobierno; en un departamento, lo que cada nivel gastó en él.</Typography>
            </>
          ) : <Typography variant="body2" color="text.secondary">Sin gasto por nivel para ese año.</Typography>}
        </Card>
      </Box>
      {pc && teselas.some((t) => t.v !== null) && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mt: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Por territorio: gasto devengado por habitante, todos los niveles, {anioPc}</Typography>
          <Box sx={{ maxWidth: 560 }}><GraficoMapa teselas={teselas} geometria={geometria} cortes={escala} divergente={false} dec={0} unidad={pc.u} alClic={(k) => ir({ t: k }, { reemplazar: true })} /></Box>
          <LeyendaMapa cortes={escala} divergente={false} dec={0} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Tocar un departamento lo pone como territorio de esta mesa. Fuente: {fuente(indice, datos, pc)}. {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── DEUDA Y SOSTENIBILIDAD ──────────────────────────────────────────────────

function Deuda({ indice, par, ir }: Contexto) {
  const c = useColores()
  const { datos, listos, pbi } = usePiezas(indice)
  if (!listos) return <Cargando />
  const s = (k: Parameters<typeof serieFiscal>[1]) => serieFiscal(indice, k)
  const desde = (p: [string, number]) => (anioDe(p[0]) ?? 0) >= 1999
  const deudas: Serie[] = (['deuda', 'neta', 'externa', 'interna'] as const).flatMap((k, i) => { const v = s(k); return v ? [{ k, n: v.n, curva: curvaPeru(datos, v).filter(desde), color: c.serie(i), destacada: k === 'deuda' }] : [] })
  const saldos: Serie[] = (['economico', 'primario', 'intereses'] as const).flatMap((k, i) => { const v = s(k); return v ? [{ k, n: v.n, curva: curvaPeru(datos, v).filter(desde), color: c.serie(i + 4), referencia: k === 'intereses' }] : [] })
  const deuda = curvaPeru(datos, s('deuda')), intereses = curvaPeru(datos, s('intereses')), primario = curvaPeru(datos, s('primario'))
  const d0 = deuda[deuda.length - 1], anio0 = anioDe(d0?.[0] ?? '') ?? new Date().getFullYear()
  const gDato = crecimientoMedio(curvaPeru(datos, pbi), 5)
  const rDato = gDato !== null ? tasaImplicita(intereses, deuda, gDato) : null
  const pbDato = primario[primario.length - 1]?.[1] ?? 0
  const r = par.has('r') ? Number(par.get('r')) : Math.round((rDato?.r ?? 5) * 10) / 10
  const g = par.has('g') ? Number(par.get('g')) : Math.round((gDato ?? 5) * 10) / 10
  const pb = par.has('pb') ? Number(par.get('pb')) : Math.round(pbDato * 10) / 10
  const anios = Number(par.get('h')) || 10
  const proy = d0 ? proyectarDeuda(d0[1], r, g, pb, anios, anio0) : []
  const estab = d0 ? saldoEstabilizador(d0[1], r, g) : null
  const series: Serie[] = d0 ? [{ k: 'obs', n: 'Observado', curva: deuda.filter(desde), color: c.tinta, destacada: true }, { k: 'proy', n: `Con r = ${r} %, g = ${g} %, saldo primario = ${pb} % del PBI`, curva: [d0, ...proy], color: c.serie(0), referencia: true }] : []
  const ficha = d0 ? fichaAnalisis({ titulo: 'Deuda pública: dinámica con supuestos explícitos', variables: [{ n: s('deuda')?.n ?? 'Deuda pública bruta', u: '% del PBI', fuente: fuente(indice, datos, s('deuda')), estudio: `finanzas-publicas-peru@${indice.estudios['finanzas-publicas-peru']?.version ?? ''}` }], territorios: ['Perú'], periodos: `desde ${d0[0]}, ${anios} años`, transformacion: `d(t+1) = d(t)·(1+r)/(1+g) − saldo primario; r = ${r} % (implícita ${rDato ? cifra(rDato.r, 1) : '—'} % en ${rDato?.anio ?? ''}), g = ${g} % nominal (media de cinco años ${gDato === null ? '—' : cifra(gDato, 1)} %), saldo primario = ${pb} % del PBI (último ${cifra(pbDato, 1)} %)`, generado: indice.generado, url: window.location.href, nota: CAVEAT }) : ''
  const deslizador = (k: string, etiqueta: string, valor: number, min: number, max: number) => (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography variant="caption" color="text.secondary">{etiqueta}</Typography><Typography variant="caption" sx={{ fontWeight: 700 }}>{valor > 0 && k === 'pb' ? '+' : ''}{valor} %</Typography></Box>
      <Slider size="small" value={valor} min={min} max={max} step={0.1} onChange={(_e, n) => ir({ [k]: String(n) }, { reemplazar: true })} aria-label={etiqueta} />
    </Box>
  )
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cuánto debe el Sector Público No Financiero y cómo se mueve: el resultado fiscal, el saldo primario, los intereses y la deuda bruta, neta, externa e interna, en % del PBI. Abajo, la aritmética de la sostenibilidad con sus tres supuestos a la vista.</Typography>
      {deudas.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Deuda pública, % del PBI</Typography>
          <GraficoLineas series={deudas} dec={1} unidad="% del PBI" alto={260} conCero />
          <Leyenda items={deudas.map((x) => ({ n: x.n, color: x.color ?? c.tinta }))} />
          {saldos.length > 0 && (
            <>
              <Typography variant="body2" sx={{ fontWeight: 600, mt: 2, mb: 0.5 }}>Resultado fiscal, saldo primario e intereses, % del PBI</Typography>
              <GraficoLineas series={saldos} dec={1} unidad="% del PBI" alto={220} conCero />
              <Leyenda items={saldos.map((x) => ({ n: x.n, color: x.color ?? c.tinta, discontinua: x.referencia }))} />
            </>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Fuente: {fuente(indice, datos, s('deuda'))}. {CAVEAT}</Typography>
        </Card>
      )}
      {d0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 1 }}><Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>Sostenibilidad: la deuda a {anios} años con r, g y el saldo primario a la vista</Typography>{ficha && <Button size="small" onClick={() => copiarTexto(ficha, 'Ficha copiada.')}>Copiar la ficha</Button>}</Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, mb: 1 }}>
            {deslizador('r', `Tasa de interés implícita (dato: ${rDato ? `${cifra(rDato.r, 1)} % en ${rDato.anio}` : 'sin dato'})`, r, 0, 15)}
            {deslizador('g', `Crecimiento nominal del PBI (media de cinco años: ${gDato === null ? 'sin dato' : `${cifra(gDato, 1)} %`})`, g, -5, 15)}
            {deslizador('pb', `Saldo primario, % del PBI (último: ${cifra(pbDato, 1)} %)`, pb, -6, 6)}
          </Box>
          <GraficoLineas series={series} dec={1} unidad="% del PBI" alto={260} />
          <Leyenda items={series.map((x) => ({ n: x.n, color: x.color ?? c.tinta, discontinua: x.referencia }))} />
          <Typography variant="body2" sx={{ mt: 1.5 }}>Con esos supuestos la deuda pasa de <b>{cifra(d0[1], 1)} %</b> del PBI ({d0[0]}) a <b>{proy.length ? cifra(proy[proy.length - 1][1], 1) : '—'} %</b> en {proy[proy.length - 1]?.[0]}. El saldo primario que la dejaría en {cifra(d0[1], 1) } % es <b>{estab === null ? '—' : `${estab > 0 ? '+' : ''}${cifra(estab, 2)} %`}</b> del PBI al año{estab !== null ? (pb >= estab ? ': el supuesto está por encima, la deuda baja.' : ': el supuesto está por debajo, la deuda sube.') : '.'}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>d(t+1) = d(t)·(1+r)/(1+g) − saldo primario. Supone r y g constantes y sin otros flujos (privatizaciones, reconocimiento de deudas, tipo de cambio). {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── COSTOS Y ESCENARIOS ─────────────────────────────────────────────────────

function Costos({ indice, terr: terrCtx, ir, par }: Contexto) {
  const { datos, listos, pbi, poblacion } = usePiezas(indice)
  const [texto, setTexto] = useState(par.get('costo') ?? '')
  const costo = Number(String(texto).replace(/[^\d.]/g, '')) || 0
  const terr = par.get('t') ?? (variableEtapa(indice, 'pim', 'todos')?.r.some((r) => r[0] === terrCtx) ? terrCtx : PERU)
  const anio = listos ? Number(par.get('anio')) || anioCerrado(indice, datos, terr) : 0
  const anios = listos ? aniosCadena(indice, datos, terr) : []
  const fun = listos ? funciones(indice, datos, terr, anio) : []
  const funcion = par.get('fun') ?? ''
  const refs = listos ? {
    pim: valorEn(datos, variableEtapa(indice, 'pim', 'todos'), terr, anio), dev: valorEn(datos, variableEtapa(indice, 'dev', 'todos'), terr, anio),
    pbi: terr === PERU ? valorEn(datos, pbi, PERU, anio) ?? curvaPeru(datos, pbi).slice(-1)[0]?.[1] ?? null : null,
    poblacionMiles: terr === PERU ? valorEn(datos, poblacion, PERU, anio) ?? curvaPeru(datos, poblacion).slice(-1)[0]?.[1] ?? null : null,
    funcion: fun.find((f) => f.n === funcion) ?? null,
  } : {}
  const p = peso(costo, refs)
  const cita = `Observatorio de datos (${indice.generado.slice(0, 4)}). Presupuesto institucional modificado (PIM), todos los niveles de gobierno, ${nombreTerr(indice, terr)}, ${anio} [conjunto de datos]. Con datos del MEF (SIAF).`
  const enlace = refs.pim ? `/inteligencia/escenario/nuevo?${new URLSearchParams({ referencia_etiqueta: `PIM ${anio}, ${nombreTerr(indice, terr)}, todos los niveles`, referencia_valor: String(Math.round(refs.pim * 1e6)), referencia_texto: cita })}` : ''
  if (!listos) return <Cargando />
  const fila = (n: string, v: string) => <TableRow key={n}><TableCell sx={{ color: 'text.secondary' }}>{n}</TableCell><TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600, whiteSpace: 'nowrap' }}>{v}</TableCell></TableRow>
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cuánto pesa un costo frente al presupuesto: escriba una cifra en soles (lo que costaría una medida en un año) y se compara con el PIM y el devengado del año, con una función, con el PBI y con la población. El escenario completo, con conceptos, alternativas y sensibilidad, se arma en el simulador de Yachay, que recibe el PIM como referencia.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <TextField size="small" label="Costo anual, en soles" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => ir({ costo: texto || undefined }, { reemplazar: true })} inputProps={{ inputMode: 'numeric' }} sx={{ minWidth: 220 }} />
        <SelectorTerritorio indice={indice} valor={terr} alCambiar={(t) => ir({ t, anio: undefined, fun: undefined }, { reemplazar: true })} solo={territoriosFiscales(indice)} />
        <Select size="small" value={anio} onChange={(e) => ir({ anio: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 100 }}>{anios.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}</Select>
        <Select size="small" value={funcion} displayEmpty onChange={(e) => ir({ fun: e.target.value || undefined }, { reemplazar: true })} sx={{ minWidth: 200 }}>
          <MenuItem value="">Frente a una función…</MenuItem>{fun.map((f) => <MenuItem key={f.n} value={f.n}>{f.n}</MenuItem>)}
        </Select>
      </Box>
      <Box sx={rejilla(320)}>
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{costo ? `S/ ${cifra(costo, 0)} al año es…` : 'Escriba un costo para compararlo'}</Typography>
          {costo > 0 && (
            <TableContainer><Table size="small"><TableBody>
              {refs.pim ? fila(`del PIM ${anio} de ${nombreTerr(indice, terr)} (${soles(refs.pim)})`, `${cifra(p.pctPim ?? 0, 3)} %`) : null}
              {refs.dev ? fila(`del devengado ${anio} (${soles(refs.dev)})`, `${cifra(p.pctDev ?? 0, 3)} %`) : null}
              {refs.funcion ? fila(`del devengado en ${refs.funcion.n} (${soles(refs.funcion.dev)})`, `${cifra(p.pctFuncion ?? 0, 2)} %`) : null}
              {refs.pbi ? fila(`del PBI nominal ${anio}`, `${cifra(p.pctPbi ?? 0, 3)} %`) : null}
              {refs.poblacionMiles ? fila('por habitante', `S/ ${cifra(p.porHabitante ?? 0, 2)}`) : null}
            </TableBody></Table></TableContainer>
          )}
          {costo > 0 && terr !== PERU && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>El PBI y la población nacionales solo se comparan con Perú.</Typography>}
        </Card>
        <Tarjeta>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>El escenario completo</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Conceptos con cantidad × costo unitario × cobertura por año, alternativas con deslizadores, sensibilidad y afirmaciones con fuente: el simulador de Yachay. Se abre con el PIM {anio} de {nombreTerr(indice, terr)} como referencia, para que cada cifra salga también como porcentaje del presupuesto.</Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {enlace && <Button size="small" variant="outlined" href={enlace}>Abrir el simulador con esta referencia</Button>}
            <Button size="small" onClick={() => ir({ vista: 'variable', v: variableEtapa(indice, 'pim', 'todos')?.k ?? '', t: terr === PERU ? PERU : `${terr},${PERU}` }, { limpiar: true })}>Ver el PIM</Button>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Referencia: {cita}</Typography>
        </Tarjeta>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>{CAVEAT}</Typography>
    </>
  )
}

// ── la pantalla ─────────────────────────────────────────────────────────────

export default function Fiscal(ctx: Contexto) {
  const sec = (ctx.par.get('sec') as Seccion) || 'presupuesto'
  const Cuerpo = { ingresos: Ingresos, presupuesto: Presupuesto, gasto: Gasto, deuda: Deuda, costos: Costos }[sec] ?? Presupuesto
  const glosario = useMemo(() => ETAPAS.map((e) => e.n).join(' → '), [])
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25, mb: 0.5 }}>Laboratorio fiscal y presupuestario</Typography>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cómo recauda, asigna y ejecuta recursos el Estado, con las series del SIAF (MEF), el BCRP y la SUNAT. La cadena {glosario}: seis conceptos que no se intercambian. Datos del {ctx.indice.generado}.</Typography>
      <Tabs value={sec} onChange={(_e, k: Seccion) => ctx.ir({ sec: k, f: undefined }, { reemplazar: true })} variant="scrollable" scrollButtons="auto" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        {SECCIONES.map((s) => <Tab key={s.k} value={s.k} label={<Box><Box component="span" sx={{ fontWeight: 600 }}>{s.n}</Box><Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{s.pregunta}</Typography></Box>} sx={{ textTransform: 'none', alignItems: 'flex-start', minHeight: 56 }} />)}
      </Tabs>
      <Cuerpo {...ctx} />
    </Box>
  )
}
