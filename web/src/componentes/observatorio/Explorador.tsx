/**
 * El EXPLORADOR de una variable (rediseño del 2026-10-27): la pieza que comparten la ficha y «Comparar territorios».
 * Ofrece solo las presentaciones que caben en el dato (una variable de un solo territorio no tiene ranking), aplica la
 * transformación y el rango de años, escribe la lectura automática (descriptiva: no interpreta) y arma la tabla que se
 * descarga y se copia. El estado (presentación, transformación, años) vive en la dirección: un enlace copiado abre lo
 * mismo. Mientras se arrastra un deslizador de años, el año (o el rango) es local y la vista se dibuja con él; al padre,
 * que en la ficha y en «Comparar» navega, se le avisa solo al soltar (2026-11-13, como `SliderAnio` del laboratorio:
 * cada paso del arrastre cambiaba la dirección y en el celular se trababa).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box, Chip, Dialog, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Select, Slider, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ShowChartOutlinedIcon from '@mui/icons-material/ShowChartOutlined'
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined'
import GridOnOutlinedIcon from '@mui/icons-material/GridOnOutlined'
import ViewModuleOutlinedIcon from '@mui/icons-material/ViewModuleOutlined'
import CompareArrowsOutlinedIcon from '@mui/icons-material/CompareArrowsOutlined'
import FormatListNumberedOutlinedIcon from '@mui/icons-material/FormatListNumberedOutlined'
import CandlestickChartOutlinedIcon from '@mui/icons-material/CandlestickChartOutlined'
import StackedBarChartOutlinedIcon from '@mui/icons-material/StackedBarChartOutlined'
import TableRowsOutlinedIcon from '@mui/icons-material/TableRowsOutlined'
import { anioDe, cifra, citaApa, consultaApa, curvaDe, departamentosDe, esPorcentaje, indDe, indDeFila, ordenarPeriodos, PERU, recortar, TRANSFORMACIONES, transformar, unidadTransformada, type DatosTema, type Indice, type Ind, type Punto, type Transformacion, type Variable } from './datos'
import {
  GraficoCalor, GraficoComposicion, GraficoLineas, GraficoMultiples, GraficoPendiente, GraficoPuesto, GraficoRango,
  GraficoRanking, Leyenda, LeyendaCalor, useColores, type Serie,
} from './graficos'
import { BarraAcciones, type Tabla } from './acciones'

export type Presentacion = 'evolucion' | 'ranking' | 'calor' | 'multiples' | 'pendiente' | 'puesto' | 'rango' | 'composicion' | 'tabla'

export const PRESENTACIONES: { k: Presentacion; n: string; pregunta: string; icono: typeof ShowChartOutlinedIcon }[] = [
  { k: 'evolucion', n: 'Evolución', pregunta: '¿Cómo cambió?', icono: ShowChartOutlinedIcon },
  { k: 'ranking', n: 'Ranking', pregunta: '¿Quién está arriba y quién abajo?', icono: BarChartOutlinedIcon },
  { k: 'calor', n: 'Mapa de calor', pregunta: 'Todo el panel de un vistazo', icono: GridOnOutlinedIcon },
  { k: 'multiples', n: 'Múltiplos', pregunta: 'La forma de cada trayectoria', icono: ViewModuleOutlinedIcon },
  { k: 'pendiente', n: 'Antes y después', pregunta: '¿Quién mejoró o empeoró, y cuánto?', icono: CompareArrowsOutlinedIcon },
  { k: 'puesto', n: 'Puestos', pregunta: '¿Quién sube y quién baja?', icono: FormatListNumberedOutlinedIcon },
  { k: 'rango', n: 'Brecha', pregunta: '¿La distancia entre departamentos se cierra?', icono: CandlestickChartOutlinedIcon },
  { k: 'composicion', n: 'Composición', pregunta: '¿De qué se compone?', icono: StackedBarChartOutlinedIcon },
  { k: 'tabla', n: 'Tabla', pregunta: 'Las cifras', icono: TableRowsOutlinedIcon },
]

export interface Ajustes {
  ver: Presentacion
  x: Transformacion
  desde?: number
  hasta?: number
  anio?: number
  pct?: boolean
}

interface Props {
  indice: Indice
  v: Variable
  datos: DatosTema
  /** Territorios elegidos; el primero es el principal. */
  territorios: string[]
  ajustes: Ajustes
  alCambiar: (a: Partial<Ajustes>) => void
  /** La consulta de la dirección de esta vista (para Mi colección). */
  consulta: string
  compacto?: boolean
}

export const nombreTerr = (indice: Indice, k: string) => indice.territorios.find((t) => t.k === k)?.n ?? k

/** Las hermanas de una variable con familia (la composición): mismo estudio, raíz y unidad. */
export const hermanas = (indice: Indice, v: Variable) =>
  v.fam ? indice.variables.filter((w) => w.e === v.e && w.fam === v.fam && w.u === v.u) : []

export function presentacionesDe(indice: Indice, v: Variable, datos: DatosTema): Presentacion[] {
  const deps = departamentosDe(v)
  const largos = v.r.map((r) => curvaDe(indDeFila(datos, v, r)).length)
  const conSerie = largos.some((n) => n > 1)
  const out: Presentacion[] = []
  if (conSerie) out.push('evolucion')
  if (deps.length >= 3) out.push('ranking')
  if (deps.length >= 3 && conSerie) out.push('calor', 'multiples', 'pendiente')
  if (deps.length >= 5 && conSerie) out.push('puesto', 'rango')
  if (hermanas(indice, v).length >= 2) out.push('composicion')
  out.push('tabla')
  return out
}

/** La banda de confianza al 95 % de un indicador de encuesta (si la trae), alineada con su curva. */
function banda(ind: Ind | undefined): [string, number, number][] | undefined {
  const b = (ind?.pr ?? []).filter((q) => q[2] !== null && q[3] !== null).map((q) => [q[0], q[2] as number, q[3] as number] as [string, number, number])
  return b.length > 1 ? b : undefined
}

type Arrastre = Partial<Pick<Ajustes, 'anio' | 'desde' | 'hasta'>>

export default function Explorador({ indice, v, datos, territorios: pedidos, ajustes: pedidosAjustes, alCambiar, consulta, compacto }: Props) {
  const [arrastre, setArrastre] = useState<Arrastre | null>(null)
  useEffect(() => { setArrastre(null) }, [pedidosAjustes.anio, pedidosAjustes.desde, pedidosAjustes.hasta])
  const ajustes: Ajustes = arrastre ? { ...pedidosAjustes, ...arrastre } : pedidosAjustes
  /** Al soltar: se avisa al padre si cambió; si no, el arrastre se descarta (si cambió, lo descarta el efecto). */
  const soltar = (a: Arrastre) => {
    const cambia = (Object.keys(a) as (keyof Arrastre)[]).some((k) => a[k] !== pedidosAjustes[k])
    if (cambia) alCambiar(a)
    else setArrastre(null)
  }
  const territorios = Array.from(new Set(pedidos))
  const c = useColores()
  const svgRef = useRef<SVGSVGElement>(null)
  const [ampliado, setAmpliado] = useState(false)
  const disponibles = useMemo(() => presentacionesDe(indice, v, datos), [indice, v, datos])
  const ver = disponibles.includes(ajustes.ver) ? ajustes.ver : disponibles[0]
  const x = ajustes.x
  // El principal es el primer territorio elegido que no es Perú (Perú es la referencia).
  const principal = territorios.find((t) => t !== PERU && v.r.some((r) => r[0] === t)) ?? territorios.find((t) => v.r.some((r) => r[0] === t)) ?? v.r[0]?.[0]
  const nT = (k: string) => nombreTerr(indice, k)
  const indPrincipal = indDe(datos, v, principal)
  const corte = indPrincipal?.co?.periodo
  const fechaCorte = indPrincipal?.co?.fecha ? new Date(`${indPrincipal.co.fecha}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) : ''

  // curvas crudas por territorio (todas las de la variable) y la de Perú
  const crudas = useMemo(() => {
    const m = new Map<string, Punto[]>()
    for (const r of v.r) m.set(r[0], curvaDe(indDeFila(datos, v, r)))
    return m
  }, [v, datos])
  const anios = useMemo(() => {
    const a = new Set<number>()
    crudas.forEach((cv) => cv.forEach(([p]) => { const y = anioDe(p); if (y !== null) a.add(y) }))
    return Array.from(a).sort((p, q) => p - q)
  }, [crudas])
  /** El rango del deslizador; los extremos van como «sin recorte» (no se escriben en la dirección). */
  const rangoDe = ([a, b]: number[]): Arrastre => ({ desde: a === anios[0] ? undefined : a, hasta: b === anios[anios.length - 1] ? undefined : b })
  const desde = ajustes.desde ?? anios[0]
  const hasta = ajustes.hasta ?? anios[anios.length - 1]
  const peruCruda = crudas.get(PERU)
  // En el tiempo, el año en curso al corte no entra (no es comparable con un año entero); se dice aparte.
  const curva = (k: string): Punto[] => transformar(recortar((crudas.get(k) ?? []).filter(([p]) => p !== corte || ver === 'tabla'), desde, hasta), x, x === 'brecha' ? peruCruda : undefined)

  // el año del ranking: el pedido o el último con más departamentos
  const deps = departamentosDe(v).map((r) => r[0])
  const anioRanking = useMemo(() => {
    if (ajustes.anio) return ajustes.anio
    const cuenta = new Map<number, number>()
    deps.forEach((d) => (crudas.get(d) ?? []).forEach(([p]) => { const y = anioDe(p); if (y !== null) cuenta.set(y, (cuenta.get(y) ?? 0) + 1) }))
    const max = Math.max(0, ...cuenta.values())
    const cerrados = Array.from(cuenta).filter(([y, n]) => n >= max * 0.8 && `${y}` !== corte).map(([y]) => y)
    return cerrados.length ? Math.max(...cerrados) : anios[anios.length - 1] ?? 0
  }, [ajustes.anio, crudas, deps, anios])
  /** El valor de un territorio en un año (el último periodo de ese año), transformado. */
  const valorEn = (k: string, anio: number): number | undefined => {
    const cv = transformar(crudas.get(k) ?? [], x, x === 'brecha' ? peruCruda : undefined).filter(([p]) => anioDe(p) === anio)
    return cv.length ? cv[cv.length - 1][1] : undefined
  }
  const unidad = unidadTransformada(v.u, x)
  const dec = x === 'valor' ? v.d : 1

  const elegidas: Serie[] = territorios.filter((t) => crudas.has(t)).map((t, i) => ({
    k: t, n: nT(t), curva: curva(t), color: t === PERU && territorios.length > 1 ? c.peru : c.serie(i), referencia: t === PERU && territorios.length > 1,
    destacada: t === principal, banda: x === 'valor' && territorios.length <= 3 ? banda(indDe(datos, v, t)) : undefined,
  }))
  const departamentales: Serie[] = deps.map((d) => ({ k: d, n: nT(d), curva: curva(d), destacada: territorios.includes(d) && d !== PERU }))
  const peru: Serie | undefined = peruCruda ? { k: PERU, n: 'Perú', curva: curva(PERU), referencia: true } : undefined

  // ── la tabla de esta vista (descarga y copia) ──
  const tabla: Tabla = useMemo(() => {
    if (ver === 'ranking' || ver === 'pendiente' || ver === 'composicion') {
      const filas = [...deps, ...(peruCruda ? [PERU] : [])].map((k) => [nT(k), valorEn(k, anioRanking) ?? null] as (string | number | null)[])
        .filter((f) => f[1] !== null).sort((a, b) => (b[1] as number) - (a[1] as number))
      return { columnas: ['Territorio', `${v.n} (${unidad}), ${anioRanking}`], filas }
    }
    const series = ver === 'evolucion' ? elegidas : [...departamentales, ...(peru ? [peru] : [])]
    const periodos = ordenarPeriodos(series.flatMap((s) => s.curva.map((p) => p[0])))
    return {
      columnas: ['Territorio', 'Periodo', 'Valor', 'Unidad'],
      filas: series.flatMap((s) => periodos.flatMap((p) => {
        const q = s.curva.find((z) => z[0] === p)
        return q ? [[s.n, p, Number(q[1].toFixed(6)), unidad]] : []
      })),
    }
  }, [ver, elegidas, departamentales, peru, anioRanking, unidad]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── fuente, cita y lectura ──
  const periodoTexto = desde && hasta ? (desde === hasta ? `${desde}` : `${desde}-${hasta}`) : indPrincipal?.pe ?? ''
  const alCorte = `${anioRanking}` === corte ? `, al ${fechaCorte}` : ''
  const titulo = `${v.n}${ver === 'evolucion' && territorios.length === 1 ? ` — ${nT(principal)}` : ''}${['ranking', 'pendiente', 'composicion'].includes(ver) ? `, ${anioRanking}${alCorte}` : ''}`
  // La fuente en APA 7 (2026-11-16, Edison: «estrictamente en sistema APA»): `citaApa`; la unidad y el periodo, aparte.
  const fuenteApa = citaApa(indice, datos, v, principal)
  const pie = `${unidad}. ${periodoTexto}. Fuente: ${fuenteApa}`
  const cita = `${fuenteApa}\n${consultaApa(indice, v, `${v.n}, ${territorios.map(nT).join(', ')}, ${periodoTexto}`)}`

  const lectura = useMemo(() => leer(indice, v, datos, principal, x), [indice, v, datos, principal, x])

  // ── el gráfico ──
  const deTerritorios = ['ranking', 'calor', 'multiples', 'pendiente', 'puesto', 'rango'].includes(ver)
  let grafico: React.ReactNode = null
  if (ver === 'evolucion') {
    grafico = (
      <>
        <GraficoLineas series={elegidas} dec={dec} unidad={unidad} alto={compacto ? 240 : 320} svgRef={svgRef} conCero={x === 'brecha'} />
        {elegidas.length > 1 && <Leyenda items={elegidas.map((s) => ({ n: s.n, color: s.color as string, discontinua: s.referencia }))} />}
        {corte && x === 'valor' && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {corte}, año en curso al {fechaCorte}: {territorios.filter((t) => crudas.has(t)).map((t) => `${nT(t)} ${cifra(crudas.get(t)!.find(([p]) => p === corte)?.[1], v.d)}`).join(' · ')}.
          </Typography>
        )}
      </>
    )
  } else if (ver === 'ranking') {
    grafico = (
      <GraficoRanking svgRef={svgRef} dec={dec} unidad={unidad}
        barras={[...deps, ...(peruCruda ? [PERU] : [])].map((k) => ({ k, n: nT(k), v: valorEn(k, anioRanking) as number, destacada: territorios.includes(k) && k !== PERU, referencia: k === PERU }))
          .filter((b) => b.v !== undefined)} />
    )
  } else if (ver === 'calor') {
    const filas = [...departamentales].sort((a, b) => (b.curva[b.curva.length - 1]?.[1] ?? 0) - (a.curva[a.curva.length - 1]?.[1] ?? 0))
    const vals = filas.flatMap((f) => f.curva.map((p) => p[1]))
    grafico = <><GraficoCalor filas={filas} dec={dec} svgRef={svgRef} destacado={principal} /><LeyendaCalor lo={Math.min(...vals)} hi={Math.max(...vals)} dec={dec} /></>
  } else if (ver === 'multiples') {
    grafico = <GraficoMultiples series={[...departamentales].sort((a, b) => a.n.localeCompare(b.n, 'es'))} referencia={peru} dec={dec} svgRef={svgRef} />
  } else if (ver === 'pendiente') {
    const primero = anios.find((y) => deps.filter((d) => valorEn(d, y) !== undefined).length >= deps.length * 0.6) ?? anios[0]
    const a = Math.min(ajustes.desde ?? primero, anioRanking - 1)
    grafico = (
      <GraficoPendiente svgRef={svgRef} dec={dec} anioA={`${a}`} anioB={`${anioRanking}`}
        pares={[...deps, ...(peruCruda ? [PERU] : [])].map((k) => ({ k, n: nT(k), a: valorEn(k, a) as number, b: valorEn(k, anioRanking) as number, destacada: territorios.includes(k) && k !== PERU, referencia: k === PERU }))
          .filter((p) => p.a !== undefined && p.b !== undefined)} />
    )
  } else if (ver === 'puesto') {
    grafico = <GraficoPuesto svgRef={svgRef} series={departamentales.map((s) => ({ ...s, destacada: territorios.includes(s.k) }))} />
  } else if (ver === 'rango') {
    const propia = principal !== PERU ? departamentales.find((s) => s.k === principal) : undefined
    grafico = (
      <>
        <GraficoRango svgRef={svgRef} dec={dec} series={departamentales} peru={peru} destacada={propia} />
        <Leyenda items={[{ n: 'Mediana de los departamentos (caja: la mitad central; línea: mínimo a máximo)', color: c.serie(0) },
          ...(peru ? [{ n: 'Perú', color: c.peru, discontinua: true }] : []), ...(propia ? [{ n: propia.n, color: c.serie(1) }] : [])]} />
      </>
    )
  } else if (ver === 'composicion') {
    const sis = hermanas(indice, v)
    const terrs = [...(peruCruda ? [PERU] : []), ...deps]
    const pilas = terrs.map((k) => ({
      k, n: nT(k), destacada: territorios.includes(k),
      partes: sis.map((w) => {
        const f = w.r.find((r) => r[0] === k)
        const cv = curvaDe(indDeFila(datos, w, f)).filter(([p]) => anioDe(p) === anioRanking)
        return { n: w.parte ?? w.n, v: cv.length ? cv[cv.length - 1][1] : 0 }
      }),
    })).filter((p) => p.partes.some((q) => q.v))
    grafico = <GraficoComposicion svgRef={svgRef} pilas={pilas} dec={v.d} alPorcentaje={esPorcentaje(v.u) || ajustes.pct !== false} />
  }

  const controles = (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
      {ver !== 'composicion' && ver !== 'tabla' && (
        <Select size="small" value={x} onChange={(e) => alCambiar({ x: e.target.value as Transformacion })} sx={{ minWidth: 150, fontSize: 14 }} aria-label="Mostrar como">
          {TRANSFORMACIONES.filter((t) => t.k !== 'brecha' || (peruCruda && principal !== PERU) || deTerritorios).map((t) => (
            <MenuItem key={t.k} value={t.k}><Tooltip title={t.ayuda} placement="right"><span>{t.n}</span></Tooltip></MenuItem>
          ))}
        </Select>
      )}
      {['ranking', 'pendiente', 'composicion'].includes(ver) && anios.length > 1 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 200, flex: '1 1 220px', maxWidth: 420 }}>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>Año <b>{anioRanking}</b>{alCorte}</Typography>
          <Slider size="small" min={anios[0]} max={anios[anios.length - 1]} step={1} value={anioRanking} marks
            onChange={(_e, n) => setArrastre({ anio: n as number })} onChangeCommitted={(_e, n) => soltar({ anio: n as number })} aria-label="Año" />
        </Box>
      )}
      {['evolucion', 'calor', 'multiples', 'puesto', 'rango', 'tabla'].includes(ver) && anios.length > 2 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 220, flex: '1 1 240px', maxWidth: 460 }}>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{desde}–{hasta}</Typography>
          <Slider size="small" min={anios[0]} max={anios[anios.length - 1]} step={1} value={[desde, hasta]} disableSwap
            onChange={(_e, n) => setArrastre(rangoDe(n as number[]))} onChangeCommitted={(_e, n) => soltar(rangoDe(n as number[]))}
            getAriaLabel={(i) => (i ? 'Hasta el año' : 'Desde el año')} />
        </Box>
      )}
      {ver === 'composicion' && !esPorcentaje(v.u) && (
        <FormControlLabel control={<Switch size="small" checked={ajustes.pct !== false} onChange={(e) => alCambiar({ pct: e.target.checked })} />} label="En % del total" />
      )}
    </Box>
  )

  const cuerpo = (
    <>
      {grafico}
      {ver === 'tabla' && <TablaDatos tabla={tabla} dec={dec} />}
    </>
  )

  return (
    <Box>
      {/* Ver como: solo lo que cabe en este dato */}
      <Box sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', pb: 1, mb: 1, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, '@media print': { display: 'none' } }}>
        {PRESENTACIONES.filter((p) => disponibles.includes(p.k)).map((p) => {
          const Icono = p.icono
          return (
            <Tooltip key={p.k} title={p.pregunta}>
              <Chip icon={<Icono fontSize="small" />} label={p.n} onClick={() => alCambiar({ ver: p.k })} color={ver === p.k ? 'primary' : 'default'}
                variant={ver === p.k ? 'filled' : 'outlined'} sx={{ flexShrink: 0 }} />
            </Tooltip>
          )
        })}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
        {controles}
        <BarraAcciones svgRef={svgRef} titulo={titulo} pie={pie} cita={cita} tabla={tabla} dec={dec} consulta={consulta}
          colores={{ fondo: c.superficie, tinta: c.tinta, tenue: c.tenue, letra: c.letra }} alAmpliar={ver !== 'tabla' ? () => setAmpliado(true) : undefined} />
      </Box>
      {!compacto && lectura.length > 0 && (
        <Box component="ul" sx={{ m: 0, mb: 1.5, pl: 2.5, color: 'text.secondary', fontSize: 14, '& li': { mb: 0.25 } }}>
          {lectura.map((l) => <li key={l}>{l}</li>)}
        </Box>
      )}
      {deTerritorios && territorios.some((t) => t !== PERU) && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
          Resaltado: {territorios.filter((t) => t !== PERU).map(nT).join(', ')}{peruCruda ? '; Perú, en línea discontinua o gris.' : '.'}
        </Typography>
      )}
      {cuerpo}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{pie}</Typography>
      <Dialog open={ampliado} onClose={() => setAmpliado(false)} fullScreen>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>{titulo}</Box>
          <IconButton onClick={() => setAmpliado(false)} aria-label="Cerrar"><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent>
          {controles}
          <Box sx={{ mt: 2 }}>{cuerpo}</Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{pie}</Typography>
        </DialogContent>
      </Dialog>
    </Box>
  )
}

export function TablaDatos({ tabla, dec, alto = 420 }: { tabla: Tabla; dec: number; alto?: number }) {
  // La forma larga (territorio, periodo, valor) se muestra ancha: territorios en filas, periodos en columnas.
  const larga = tabla.columnas[1] === 'Periodo'
  if (larga) {
    const periodos = ordenarPeriodos(tabla.filas.map((f) => String(f[1])))
    const terrs = Array.from(new Set(tabla.filas.map((f) => String(f[0]))))
    const m = new Map(tabla.filas.map((f) => [`${f[0]}|${f[1]}`, f[2] as number]))
    return (
      <TableContainer sx={{ maxHeight: alto, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
        <Table size="small" stickyHeader>
          <TableHead><TableRow><TableCell sx={{ fontWeight: 700, position: 'sticky', left: 0, zIndex: 3, bgcolor: 'background.paper' }}>Territorio</TableCell>
            {[...periodos].reverse().map((p) => <TableCell key={p} align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{p}</TableCell>)}</TableRow></TableHead>
          <TableBody>
            {terrs.map((t) => (
              <TableRow key={t} hover>
                <TableCell sx={{ position: 'sticky', left: 0, bgcolor: 'background.paper', whiteSpace: 'nowrap', fontWeight: 600 }}>{t}</TableCell>
                {[...periodos].reverse().map((p) => <TableCell key={p} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{cifra(m.get(`${t}|${p}`), dec)}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )
  }
  return (
    <TableContainer sx={{ maxHeight: alto, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
      <Table size="small" stickyHeader>
        <TableHead><TableRow>{tabla.columnas.map((c, i) => <TableCell key={c} align={i ? 'right' : 'left'} sx={{ fontWeight: 700 }}>{c}</TableCell>)}</TableRow></TableHead>
        <TableBody>
          {tabla.filas.map((f, i) => (
            <TableRow key={i} hover>{f.map((v, j) => <TableCell key={j} align={j ? 'right' : 'left'} sx={{ fontVariantNumeric: 'tabular-nums' }}>{typeof v === 'number' ? cifra(v, dec) : v}</TableCell>)}</TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}

/** La lectura automática de un territorio: frases descriptivas con cifras (no interpreta causas). */
export function leer(indice: Indice, v: Variable, datos: DatosTema, t: string, x: Transformacion = 'valor'): string[] {
  if (x !== 'valor') return []
  const out: string[] = []
  const ind = indDe(datos, v, t)
  const todo = curvaDe(ind)
  const nombre = nombreTerr(indice, t)
  const pp = esPorcentaje(v.u)
  // el año en curso al corte se dice aparte; las comparaciones, sobre el último periodo cerrado
  const co = ind?.co
  const enCurso = co ? todo.find(([p]) => p === co.periodo) : undefined
  const cv = enCurso ? todo.filter(([p]) => p !== co!.periodo) : todo
  if (!cv.length) return out
  const [pu, vu] = cv[cv.length - 1]
  if (enCurso && co) {
    const fecha = new Date(`${co.fecha}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })
    out.push(`${nombre}, ${co.periodo} (año en curso, al ${fecha}): ${cifra(enCurso[1], v.d)} ${v.u}.`)
  }
  out.push(`${nombre}, ${pu}${enCurso ? ' (último año cerrado)' : ''}: ${cifra(vu, v.d)} ${v.u}.`)
  if (t !== PERU) {
    const peru = curvaDe(indDe(datos, v, PERU)).find(([p]) => p === pu)
    if (peru) {
      const d = vu - peru[1]
      out.push(`${cifra(Math.abs(d), v.d)} ${pp ? 'puntos' : v.u} ${d >= 0 ? 'por encima' : 'por debajo'} de Perú (${cifra(peru[1], v.d)}).`)
    }
    const deps = departamentosDe(v)
    if (t.length === 2 && deps.length >= 5) {
      const vals = deps.map((r) => ({ k: r[0], v: curvaDe(indDeFila(datos, v, r)).find(([p]) => p === pu)?.[1] })).filter((z) => z.v !== undefined)
      vals.sort((a, b) => (b.v as number) - (a.v as number))
      const k = vals.findIndex((z) => z.k === t)
      if (k >= 0) out.push(`Puesto ${k + 1} de ${vals.length} departamentos, de mayor a menor.`)
    }
  }
  const base = cv.find(([p]) => anioDe(p) !== null && (anioDe(pu) as number) - (anioDe(p) as number) <= 10)
  if (base && base[0] !== pu) {
    const d = vu - base[1]
    out.push(`${d >= 0 ? 'Subió' : 'Bajó'} ${cifra(Math.abs(d), v.d)} ${pp ? 'puntos' : v.u} desde ${base[0]} (${cifra(base[1], v.d)}).`)
  }
  const pr = ind?.pr?.find((q) => q[0] === pu)
  if (pr?.[6] && pr[6] !== 'publicable') out.push(`Cifra ${pr[6].replace('_', ' ')}: coeficiente de variación de ${cifra(pr[4], 1)} % (el INEI considera firme hasta 15 %).`)
  return out
}
