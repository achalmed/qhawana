/**
 * El OBSERVATORIO MACROECONÓMICO (2026-10-31, propuesta §02): un espacio para estudiar crecimiento, inflación, empleo,
 * tipo de cambio, inversión y productividad, sector externo, condiciones monetarias y fiscal, con las series que datafw
 * ya entrega. Cinco mesas, cada una en la dirección (`?vista=macro&sec=…`):
 *   panorama    cada bloque con sus series: el último valor, el cambio frente al periodo anterior y frente a un año atrás;
 *   tendencia   una serie descompuesta en tendencia (Hodrick-Prescott, λ por frecuencia), ciclo y media móvil, con sus
 *               tasas de crecimiento si es un nivel;
 *   comparar    dos ventanas históricas de una serie (media, desviación, extremos, crecimiento medio) y el atajo a la
 *               comparación por departamento cuando la variable la tiene;
 *   escenarios  hasta tres escenarios con un supuesto explícito cada uno (una tasa anual para un nivel, puntos por año
 *               para una tasa) sobre el último dato; con su ficha reproducible. No es una predicción;
 *   alertas     lo que las series dicen de sí al final: saltos, máximos y mínimos, cambios de signo, rachas, atrasos.
 * Lo puro está en macro.ts (con pruebas); nada se calcula en el servidor.
 */
import { useEffect, useMemo, useState } from 'react'
import { Alert, Box, Button, Card, Chip, IconButton, MenuItem, Select, Slider, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Tooltip, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import { anioDe, cifra, cifraCorta, citaApa, curvaDe, departamentosDe, indDe, PERU, publicada, type DatosTema, type Indice, type Punto, type Variable } from './datos'
import { copiarTexto } from './acciones'
import { Cargando, INTRO, ElegirVariable, Seccion, Tarjeta, rejilla, useTemas, type Contexto } from './vistas'
import { GraficoLineas, Leyenda, Minigrafico, useColores, type Serie } from './graficos'
import { fichaAnalisis } from './analisis'
import { BLOQUES, alertas, descomponer, elegir, esTasa, nombreAlerta, proyectar, tasaReciente, tasas, textoCambio, variaciones, ventana, type Alerta, type Escenario, type TipoAlerta } from './macro'

type Seccion = 'panorama' | 'tendencia' | 'comparar' | 'escenarios' | 'alertas'
const SECCIONES: { k: Seccion; n: string; pregunta: string }[] = [
  { k: 'panorama', n: 'Panorama', pregunta: '¿Dónde estamos?' }, { k: 'tendencia', n: 'Tendencia y ciclo', pregunta: '¿Qué es tendencia y qué es ciclo?' },
  { k: 'comparar', n: 'Comparaciones', pregunta: '¿Y antes? ¿Y en las regiones?' }, { k: 'escenarios', n: 'Escenarios', pregunta: '¿Y si…? Con supuestos a la vista' },
  { k: 'alertas', n: 'Alertas', pregunta: '¿Qué cambió de forma notable?' },
]
const CAVEAT = 'Descriptivo: lo que las series muestran. Una tendencia es un filtro, no una ley; un escenario es la aritmética de su supuesto, no una predicción.'

const conPeru = (v: Variable) => v.r.some((r) => r[0] === PERU) && v.r.find((r) => r[0] === PERU)![4].length >= 8
const curvaPeru = (datos: Record<string, DatosTema>, v: Variable): Punto[] => curvaDe(indDe(datos[v.t], v, PERU))
// La fuente en APA 7 (2026-11-16): `citaApa`, la misma regla de todo el Observatorio.
const fuenteDe = (indice: Indice, datos: Record<string, DatosTema>, v: Variable) => citaApa(indice, datos[v.t], v)
/** La serie por defecto de las mesas que parten de un nivel: el PBI a precios constantes del BCRP, o la primera del panorama. */
const nivelPorDefecto = (indice: Indice, re: RegExp) => indice.variables.find((w) => publicada(w, 'actividad-economica-peru', (n) => re.test(n)) && conPeru(w)) ?? elegir(indice).find((x) => conPeru(x.v))?.v

function BotonFicha({ texto: t }: { texto: string }) {
  return (
    <Tooltip title="Copiar la ficha del análisis: variables, fuentes, supuestos y el enlace que lo reabre">
      <IconButton size="small" onClick={() => copiarTexto(t, 'Ficha copiada.')} aria-label="Copiar la ficha"><DescriptionOutlinedIcon fontSize="small" /></IconButton>
    </Tooltip>
  )
}

/** Todas las series de los bloques con sus curvas de Perú (carga los temas que hagan falta). */
function useBloques(indice: Indice) {
  const elegidas = useMemo(() => elegir(indice), [indice])
  const { datos } = useTemas(indice, Array.from(new Set(elegidas.map((x) => x.v.t))))
  const listos = elegidas.every((x) => datos[x.v.t])
  return { elegidas, datos, listos }
}

// ── PANORAMA ────────────────────────────────────────────────────────────────

function Panorama({ indice, ir }: Contexto) {
  const { elegidas, datos, listos } = useBloques(indice)
  if (!listos) return <Cargando />
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Cada bloque con sus series oficiales: el último dato, cuánto cambió frente al periodo anterior y frente a un año atrás (en puntos si es una tasa, en porcentaje si es un nivel). Tocar una abre su ficha.</Typography>
      {BLOQUES.map((b) => {
        const mias = elegidas.filter((x) => x.bloque.k === b.k)
        if (!mias.length) return null
        return (
          <Seccion key={b.k} titulo={b.n} sub={b.pregunta}>
            <Box sx={rejilla(240)}>
              {mias.map(({ serie, v }) => {
                const curva = curvaPeru(datos, v)
                const x = variaciones(curva, v.f, v.u)
                return (
                  <Tarjeta key={v.k} onClick={() => ir({ vista: 'variable', v: v.k, t: PERU }, { limpiar: true })}>
                    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.3, minHeight: 36 }}>{serie.rotulo}</Typography>
                    <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1, mt: 0.5 }}>
                      <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{x ? cifraCorta(x.valor, v.d) : '—'}</Typography>
                      <Box sx={{ ml: 'auto' }}><Minigrafico valores={curva.slice(-24).map((p) => p[1])} ancho={84} alto={28} /></Box>
                    </Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{v.u}{x ? ` · ${x.periodo}` : ''}</Typography>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
                      {[x?.anterior ? `${textoCambio(x.anterior.cambio, v.u, v.d)} vs ${x.anterior.periodo}` : '', x?.interanual ? `${textoCambio(x.interanual.cambio, v.u, v.d)} vs ${x.interanual.periodo}` : ''].filter(Boolean).join(' · ')}
                    </Typography>
                  </Tarjeta>
                )
              })}
            </Box>
          </Seccion>
        )
      })}
      <Typography variant="caption" color="text.secondary">{CAVEAT}</Typography>
    </>
  )
}

// ── TENDENCIA Y CICLO ───────────────────────────────────────────────────────

function Tendencia({ indice, ir, par }: Contexto) {
  const c = useColores()
  const elegidas = useMemo(() => elegir(indice), [indice])
  void elegidas
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? nivelPorDefecto(indice, /^PBI trimestral a precios constantes de 2007$/)
  const anios = Number(par.get('anios')) || 20
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const curva = v && datos[v.t] ? curvaPeru(datos, v) : []
  const desde = anios ? (anioDe(curva[curva.length - 1]?.[0] ?? '') ?? 0) - anios : 0
  const recorte = curva.filter((p) => (anioDe(p[0]) ?? 0) >= desde)
  const d = v ? descomponer(recorte, v.f, v.u) : null
  const g = v && !esTasa(v.u) ? tasas(recorte, v.f) : null
  const series: Serie[] = d ? [
    { k: 's', n: v!.n, curva: d.periodos.map((p, i) => [p, d.serie[i]]), color: c.serie(0), destacada: true },
    { k: 't', n: `Tendencia (Hodrick-Prescott, λ = ${d.lambda.toLocaleString('es-PE')})`, curva: d.periodos.map((p, i) => [p, d.tendencia[i]]), color: c.serie(1) },
    { k: 'm', n: `Media móvil de ${d.ventanaMedia === 3 && v!.f === 'anual' ? 'tres años' : 'un año'}`, curva: d.periodos.map((p, i) => [p, d.media[i]]), color: c.serie(2), referencia: true },
  ] : []
  const ciclo: Serie[] = d ? [{ k: 'c', n: d.enPorcentaje ? 'Ciclo, % de la tendencia' : 'Ciclo, en puntos', curva: d.periodos.map((p, i) => [p, d.ciclo[i]]), color: c.serie(3) }] : []
  const ficha = v && d ? fichaAnalisis({ titulo: `${v.n}: tendencia y ciclo`, variables: [{ n: v.n, u: v.u, fuente: fuenteDe(indice, datos, v), estudio: `${v.e}@${indice.estudios[v.e]?.version ?? ''}` }], territorios: ['Perú'], periodos: `${d.periodos[0]} a ${d.periodos[d.periodos.length - 1]}`, transformacion: `filtro de Hodrick-Prescott con λ = ${d.lambda}; ciclo = ${d.enPorcentaje ? 'desvío en % de la tendencia' : 'serie menos tendencia'}; media móvil de ${d.ventanaMedia} periodos`, generado: indice.generado, url: window.location.href, nota: CAVEAT }) : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Una serie, separada en lo que persiste y lo que fluctúa: la tendencia (filtro de Hodrick-Prescott con el λ de su frecuencia), el ciclo (cuánto se aparta de ella) y la media móvil de un año. Si es un nivel, abajo sus tasas de crecimiento.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v?.k} etiqueta="Serie" filtro={conPeru} alCambiar={(k) => ir({ v: k }, { reemplazar: true })} />
        <Select size="small" value={anios} onChange={(e) => ir({ anios: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 150 }}>
          {[10, 20, 30, 50, 0].map((a) => <MenuItem key={a} value={a}>{a ? `Últimos ${a} años` : 'Toda la serie'}</MenuItem>)}
        </Select>
        {ficha && <BotonFicha texto={ficha} />}
      </Box>
      {v && !datos[v.t] && <Cargando />}
      {v && datos[v.t] && !d && <Alert severity="info">Esta serie es muy corta para separar tendencia y ciclo (hacen falta ocho puntos).</Alert>}
      {d && v && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Serie, tendencia y media móvil ({v.f || 'frecuencia deducida'}: {d.periodos[0]} a {d.periodos[d.periodos.length - 1]})</Typography>
          <GraficoLineas series={series} dec={v.d} unidad={v.u} alto={300} />
          <Leyenda items={series.map((s) => ({ n: s.n, color: s.color ?? c.tinta, discontinua: s.referencia }))} />
          <Typography variant="body2" sx={{ fontWeight: 600, mt: 2, mb: 0.5 }}>Ciclo</Typography>
          <GraficoLineas series={ciclo} dec={1} unidad={d.enPorcentaje ? '% de la tendencia' : 'puntos'} alto={200} conCero />
          {g && g.interanual.length > 2 && (
            <>
              <Typography variant="body2" sx={{ fontWeight: 600, mt: 2, mb: 0.5 }}>Tasas de crecimiento</Typography>
              <GraficoLineas series={[{ k: 'ia', n: 'Interanual', curva: g.interanual, color: c.serie(0) }, { k: 'pa', n: 'Frente al periodo anterior', curva: g.anterior, color: c.serie(1), referencia: true }]} dec={1} unidad="%" alto={200} conCero />
              <Leyenda items={[{ n: 'Interanual (%)', color: c.serie(0) }, { n: 'Frente al periodo anterior (%)', color: c.serie(1), discontinua: true }]} />
            </>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Hodrick-Prescott con λ = {d.lambda.toLocaleString('es-PE')} ({v.f || 'frecuencia deducida'}); el ciclo es {d.enPorcentaje ? 'el desvío en % de la tendencia' : 'la serie menos la tendencia'}. En los extremos de la serie la tendencia es menos fiable. {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── COMPARACIONES ───────────────────────────────────────────────────────────

function Comparaciones({ indice, ir, par }: Contexto) {
  const elegidas = useMemo(() => elegir(indice), [indice])
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? elegidas.find((x) => /PBI real — variación porcentual anual/.test(x.v.n))?.v ?? elegidas[0]?.v
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const curva = v && datos[v.t] ? curvaPeru(datos, v) : []
  const anios = Array.from(new Set(curva.map((p) => anioDe(p[0])).filter((a): a is number => a !== null))).sort((a, b) => a - b)
  const ult = anios[anios.length - 1] ?? 0
  const a0 = Number(par.get('a0')) || ult - 4, a1 = Number(par.get('a1')) || ult, b0 = Number(par.get('b0')) || ult - 9, b1 = Number(par.get('b1')) || ult - 5
  const A = v ? ventana(curva, a0, a1, v.u, v.f) : null, B = v ? ventana(curva, b0, b1, v.u, v.f) : null
  const deps = v ? departamentosDe(v).length : 0
  const fila = (n: string, f: (w: ReturnType<typeof ventana>) => string) => (
    <TableRow key={n}><TableCell component="th" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{n}</TableCell><TableCell align="right">{A ? f(A) : '—'}</TableCell><TableCell align="right">{B ? f(B) : '—'}</TableCell></TableRow>
  )
  const dec = v?.d ?? 1
  const selector = (k: string, val: number) => (
    <Select size="small" value={anios.includes(val) ? val : ''} displayEmpty onChange={(e) => ir({ [k]: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 92 }}>
      {anios.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}
    </Select>
  )
  const ficha = v && A && B ? fichaAnalisis({ titulo: `${v.n}: ${a0} a ${a1} frente a ${b0} a ${b1}`, variables: [{ n: v.n, u: v.u, fuente: fuenteDe(indice, datos, v), estudio: `${v.e}@${indice.estudios[v.e]?.version ?? ''}` }], territorios: ['Perú'], periodos: `${a0} a ${a1} y ${b0} a ${b1}`, generado: indice.generado, url: window.location.href, nota: CAVEAT }) : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Dos ventanas de la misma serie, lado a lado: la media, la desviación, los extremos con su periodo y el crecimiento medio anual si es un nivel. Para comparar regiones, la variable con datos por departamento abre su ranking.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v?.k} etiqueta="Serie" filtro={conPeru} alCambiar={(k) => ir({ v: k, a0: undefined, a1: undefined, b0: undefined, b1: undefined }, { reemplazar: true })} />
        {ficha && <BotonFicha texto={ficha} />}
      </Box>
      {v && !datos[v.t] && <Cargando />}
      {v && datos[v.t] && anios.length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}><Typography variant="body2" sx={{ fontWeight: 600 }}>Ventana A</Typography>{selector('a0', a0)}<Typography variant="body2">a</Typography>{selector('a1', a1)}</Box>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}><Typography variant="body2" sx={{ fontWeight: 600 }}>Ventana B</Typography>{selector('b0', b0)}<Typography variant="body2">a</Typography>{selector('b1', b1)}</Box>
          </Box>
          <TableContainer>
            <Table size="small" sx={{ '& th': { fontWeight: 600 }, '& td': { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }}>
              <TableHead><TableRow><TableCell /><TableCell align="right">A: {a0} a {a1}</TableCell><TableCell align="right">B: {b0} a {b1}</TableCell></TableRow></TableHead>
              <TableBody>
                {fila('Periodos con dato', (w) => String(w!.n))}
                {fila(`Media (${v.u})`, (w) => cifra(w!.media, dec))}
                {fila('Desviación estándar', (w) => cifra(w!.desviacion, dec))}
                {fila('Mínimo', (w) => `${cifra(w!.min[1], dec)} (${w!.min[0]})`)}
                {fila('Máximo', (w) => `${cifra(w!.max[1], dec)} (${w!.max[0]})`)}
                {fila('Primero y último', (w) => `${cifra(w!.primero[1], dec)} → ${cifra(w!.ultimo[1], dec)}`)}
                {!esTasa(v.u) && fila('Crecimiento medio anual', (w) => (w!.crecimientoMedio === null ? '—' : `${cifra(w!.crecimientoMedio, 1)} %`))}
              </TableBody>
            </Table>
          </TableContainer>
          {A && B && <Typography variant="body2" sx={{ mt: 1.5 }}>En A la media fue <b>{cifra(A.media, dec)}</b> {v.u}; en B, <b>{cifra(B.media, dec)}</b>: {textoCambio(esTasa(v.u) ? A.media - B.media : B.media === 0 ? NaN : (100 * (A.media - B.media)) / Math.abs(B.media), v.u, 1)} de A frente a B.</Typography>}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
            {deps >= 8 && <Button size="small" variant="outlined" onClick={() => ir({ vista: 'comparar', modo: 'territorios', v: v.k }, { limpiar: true })}>Comparar por departamento</Button>}
            <Button size="small" onClick={() => ir({ vista: 'variable', v: v.k, t: PERU }, { limpiar: true })}>Abrir la ficha</Button>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── ESCENARIOS ──────────────────────────────────────────────────────────────

/** Los tres escenarios por omisión: para un nivel, el inercial repite el crecimiento de cinco años y los otros van dos
 *  puntos por encima y por debajo; para una tasa, el inercial la mantiene y los otros la mueven medio punto por año. */
function leerEscenarios(par: URLSearchParams, inercial: number | null, tasa: boolean): Escenario[] {
  const crudo = par.get('esc')
  if (crudo) return crudo.split('|').slice(0, 3).map((x) => { const [nombre, t] = x.split(':'); return { nombre: nombre || 'Escenario', tasa: Number(t) || 0 } })
  if (tasa) return [{ nombre: 'Se mantiene', tasa: 0, nota: 'la tasa no cambia' }, { nombre: 'Sube', tasa: 0.5 }, { nombre: 'Baja', tasa: -0.5 }]
  const base = inercial ?? 0
  return [{ nombre: 'Inercial', tasa: Math.round(base * 10) / 10, nota: 'el crecimiento de los últimos cinco años sigue' }, { nombre: 'Favorable', tasa: Math.round((base + 2) * 10) / 10 }, { nombre: 'Adverso', tasa: Math.round((base - 2) * 10) / 10 }]
}
const escribirEscenarios = (es: Escenario[]) => es.map((e) => `${e.nombre.replace(/[|:]/g, ' ')}:${e.tasa}`).join('|')

function Escenarios({ indice, ir, par }: Contexto) {
  const c = useColores()
  const elegidas = useMemo(() => elegir(indice), [indice])
  void elegidas
  const v = indice.variables.find((w) => w.k === par.get('v')) ?? nivelPorDefecto(indice, /^PBI a precios constantes$/)
  const horizonte = Number(par.get('h')) || 5
  const { datos } = useTemas(indice, v ? [v.t] : [])
  const curva = v && datos[v.t] ? curvaPeru(datos, v) : []
  const tasa = v ? esTasa(v.u) : false
  const inercial = v && curva.length ? tasaReciente(curva, v.f, v.u) : null
  const pedidos = leerEscenarios(par, inercial, tasa)
  // Mientras se arrastra el supuesto de un escenario, la tasa es local (el gráfico y la tabla la siguen en vivo); la
  // dirección cambia solo al soltar (2026-11-13, como `SliderAnio` del laboratorio: cada paso navegaba).
  const [arrastre, setArrastre] = useState<{ i: number; tasa: number } | null>(null)
  const escPedido = par.get('esc')
  useEffect(() => { setArrastre(null) }, [escPedido, v?.k])
  const escenarios = arrastre ? pedidos.map((e, j) => (j === arrastre.i ? { ...e, tasa: arrastre.tasa } : e)) : pedidos
  const soltar = (i: number, n: number) => {
    if (n !== pedidos[i]?.tasa) poner(i, { tasa: n })
    else setArrastre(null)
  }
  const [nombres, setNombres] = useState<Record<number, string>>({})
  const ult = curva[curva.length - 1]
  const historia = curva.filter((p) => (anioDe(p[0]) ?? 0) >= (anioDe(ult?.[0] ?? '') ?? 0) - 10)
  const proyecciones = v ? escenarios.map((e) => ({ e, puntos: ult ? [ult, ...proyectar(curva, v.f, v.u, e, horizonte)] : [] })) : []
  const series: Serie[] = v ? [{ k: 'h', n: 'Observado', curva: historia, color: c.tinta, destacada: true }, ...proyecciones.map((p, i) => ({ k: `e${i}`, n: p.e.nombre, curva: p.puntos, color: c.serie(i), referencia: true }))] : []
  const poner = (i: number, cambio: Partial<Escenario>) => ir({ esc: escribirEscenarios(pedidos.map((e, j) => (j === i ? { ...e, ...cambio } : e))) }, { reemplazar: true })
  const supuestos = escenarios.map((e) => `${e.nombre}: ${tasa ? `${e.tasa > 0 ? '+' : ''}${e.tasa} puntos por año` : `${e.tasa > 0 ? '+' : ''}${e.tasa} % anual`} desde ${ult?.[0] ?? ''} (${cifra(ult?.[1] ?? NaN, v?.d ?? 1)} ${v?.u ?? ''}) durante ${horizonte} años${e.nota ? `; ${e.nota}` : ''}`)
  const ficha = v && ult ? fichaAnalisis({ titulo: `${v.n}: escenarios a ${horizonte} años`, variables: [{ n: v.n, u: v.u, fuente: fuenteDe(indice, datos, v), estudio: `${v.e}@${indice.estudios[v.e]?.version ?? ''}` }], territorios: ['Perú'], periodos: `desde ${ult[0]}, ${horizonte} años`, transformacion: tasa ? 'cada escenario suma sus puntos por año, repartidos por periodo' : 'cada escenario aplica su tasa anual compuesta por periodo', generado: indice.generado, url: window.location.href, nota: `Supuestos: ${supuestos.join('. ')}. ${CAVEAT}` }) : ''
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Hasta tres escenarios sobre el último dato, cada uno con un solo supuesto a la vista: {tasa ? 'cuántos puntos se mueve la tasa cada año' : 'a qué tasa anual crece el nivel'}. {tasa ? 'Por omisión: se mantiene, sube medio punto al año, baja medio punto al año.' : 'El inercial repite el crecimiento de los últimos cinco años.'} Es aritmética de supuestos, nunca una predicción.</Typography>
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <ElegirVariable indice={indice} valor={v?.k} etiqueta="Serie" filtro={conPeru} alCambiar={(k) => ir({ v: k, esc: undefined }, { reemplazar: true })} />
        <Select size="small" value={horizonte} onChange={(e) => ir({ h: String(e.target.value) }, { reemplazar: true })} sx={{ minWidth: 130 }}>
          {[1, 2, 3, 5, 10].map((h) => <MenuItem key={h} value={h}>{h} año{h > 1 ? 's' : ''}</MenuItem>)}
        </Select>
        {ficha && <BotonFicha texto={ficha} />}
      </Box>
      {v && !datos[v.t] && <Cargando />}
      {v && datos[v.t] && ult && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, mb: 2 }}>
            {escenarios.map((e, i) => (
              <Box key={i} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5 }}>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <TextField size="small" variant="standard" value={nombres[i] ?? e.nombre} onChange={(ev) => setNombres({ ...nombres, [i]: ev.target.value })} onBlur={() => { if (nombres[i] !== undefined && nombres[i] !== e.nombre) poner(i, { nombre: nombres[i] || `Escenario ${i + 1}` }) }} inputProps={{ 'aria-label': 'Nombre del escenario' }} sx={{ flex: 1 }} />
                  <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{e.tasa > 0 ? '+' : ''}{e.tasa} {tasa ? 'pp/año' : '% anual'}</Typography>
                </Box>
                <Slider size="small" value={e.tasa} min={tasa ? -5 : -10} max={tasa ? 5 : 15} step={tasa ? 0.25 : 0.5} onChange={(_ev, n) => setArrastre({ i, tasa: n as number })} onChangeCommitted={(_ev, n) => soltar(i, n as number)} aria-label={`Supuesto de ${e.nombre}`} />
                <Typography variant="caption" color="text.secondary">{supuestos[i]}</Typography>
              </Box>
            ))}
          </Box>
          <GraficoLineas series={series} dec={v.d} unidad={v.u} alto={300} conCero={tasa} />
          <Leyenda items={series.map((s) => ({ n: s.n, color: s.color ?? c.tinta, discontinua: s.referencia }))} />
          <TableContainer sx={{ mt: 1.5 }}>
            <Table size="small" sx={{ '& th': { fontWeight: 600 }, '& td': { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }}>
              <TableHead><TableRow><TableCell>Escenario</TableCell><TableCell align="right">Supuesto</TableCell><TableCell align="right">Al final ({proyecciones[0]?.puntos[proyecciones[0].puntos.length - 1]?.[0] ?? ''})</TableCell><TableCell align="right">Frente a hoy</TableCell></TableRow></TableHead>
              <TableBody>
                {proyecciones.map((p, i) => {
                  const fin = p.puntos[p.puntos.length - 1]
                  return <TableRow key={i}><TableCell>{p.e.nombre}</TableCell><TableCell align="right">{p.e.tasa > 0 ? '+' : ''}{p.e.tasa} {tasa ? 'pp/año' : '% anual'}</TableCell><TableCell align="right">{fin ? cifra(fin[1], v.d) : '—'} {v.u}</TableCell><TableCell align="right">{fin ? textoCambio(tasa ? fin[1] - ult[1] : (100 * (fin[1] - ult[1])) / Math.abs(ult[1] || 1), v.u, 1) : '—'}</TableCell></TableRow>
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Supuestos explícitos: {supuestos.join('. ')}. {CAVEAT}</Typography>
        </Card>
      )}
    </>
  )
}

// ── ALERTAS ─────────────────────────────────────────────────────────────────

function Alertas({ indice, ir, par }: Contexto) {
  const { elegidas, datos, listos } = useBloques(indice)
  const bloque = par.get('b') ?? '', tipo = (par.get('tipo') as TipoAlerta) || ''
  const lista = useMemo<Alerta[]>(() => (listos ? alertas(elegidas.map((x) => ({ v: x.v, bloque: x.bloque.k, curva: curvaPeru(datos, x.v) })), indice.generado) : []), [elegidas, datos, listos, indice.generado])
  if (!listos) return <Cargando />
  const tipos = Array.from(new Set(lista.map((a) => a.tipo)))
  const visibles = lista.filter((a) => (!bloque || a.bloque === bloque) && (!tipo || a.tipo === tipo))
  const nombreBloque = (k: string) => BLOQUES.find((b) => b.k === k)?.n ?? k
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Lo que las series de los bloques dicen de sí al final, por reglas fijas: un cambio último a más de dos desviaciones de los cambios de diez años, el valor más alto o más bajo en cinco años, una tasa que cambia de signo, cinco movimientos seguidos en la misma dirección, y series con el último dato lejos de la fecha. Señales para mirar, no juicios.</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        <Chip label={`Todas (${lista.length})`} color={!tipo ? 'primary' : 'default'} variant={!tipo ? 'filled' : 'outlined'} onClick={() => ir({ tipo: undefined }, { reemplazar: true })} />
        {tipos.map((t) => <Chip key={t} label={`${nombreAlerta(t)} (${lista.filter((a) => a.tipo === t).length})`} color={tipo === t ? 'primary' : 'default'} variant={tipo === t ? 'filled' : 'outlined'} onClick={() => ir({ tipo: t }, { reemplazar: true })} />)}
        <Select size="small" value={bloque} displayEmpty onChange={(e) => ir({ b: e.target.value || undefined }, { reemplazar: true })} sx={{ minWidth: 170 }}>
          <MenuItem value="">Todos los bloques</MenuItem>{BLOQUES.map((b) => <MenuItem key={b.k} value={b.k}>{b.n}</MenuItem>)}
        </Select>
        {(tipo || bloque) && <IconButton size="small" onClick={() => ir({ tipo: undefined, b: undefined }, { reemplazar: true })} aria-label="Quitar filtros"><CloseIcon fontSize="small" /></IconButton>}
      </Box>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        {visibles.map((a, i) => (
          <Box key={`${a.k}-${a.tipo}-${i}`} onClick={() => ir({ vista: 'variable', v: a.k, t: PERU }, { limpiar: true })} sx={{ px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip size="small" label={nombreAlerta(a.tipo)} variant="outlined" sx={{ height: 20 }} />
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{a.n}</Typography>
              <Typography variant="caption" color="text.secondary">· {nombreBloque(a.bloque)}</Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{a.texto}</Typography>
          </Box>
        ))}
        {visibles.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Ninguna alerta con ese filtro.</Typography>}
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{CAVEAT}</Typography>
    </>
  )
}

// ── la pantalla ─────────────────────────────────────────────────────────────

export default function Macro(ctx: Contexto) {
  const sec = (ctx.par.get('sec') as Seccion) || 'panorama'
  const Cuerpo = { panorama: Panorama, tendencia: Tendencia, comparar: Comparaciones, escenarios: Escenarios, alertas: Alertas }[sec] ?? Panorama
  return (
    <Box>
      <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.25, mb: 0.5 }}>Observatorio macroeconómico</Typography>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Crecimiento, inflación, empleo, tipo de cambio, inversión, sector externo, condiciones monetarias y cuentas públicas, con las series oficiales del BCRP, el INEI y el MEF. Datos del {ctx.indice.generado}.</Typography>
      <Tabs value={sec} onChange={(_e, k: Seccion) => ctx.ir({ sec: k }, { reemplazar: true })} variant="scrollable" scrollButtons="auto" sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        {SECCIONES.map((s) => <Tab key={s.k} value={s.k} label={<Box><Box component="span" sx={{ fontWeight: 600 }}>{s.n}</Box><Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{s.pregunta}</Typography></Box>} sx={{ textTransform: 'none', alignItems: 'flex-start', minHeight: 56 }} />)}
      </Tabs>
      <Cuerpo {...ctx} />
    </Box>
  )
}
