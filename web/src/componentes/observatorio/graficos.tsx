/**
 * Los GRÁFICOS del Observatorio (rediseño del 2026-10-27): SVG propio, sin bibliotecas (el paquete web no trae
 * dependencias), con los colores del tema del anfitrión (claro u oscuro) y atributos explícitos para que el mismo SVG se
 * pueda descargar como imagen. Cada presentación responde a una pregunta: cómo cambió (líneas), quién está arriba
 * (ranking), todo el panel (calor), la forma de cada trayectoria (múltiplos), quién mejoró (pendiente), quién sube y
 * quién baja (puesto), si dos cosas van juntas (dispersión), de qué se compone (composición) y si la brecha se cierra
 * (rango).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as EventoPuntero, type ReactNode, type RefObject } from 'react'
import { Box, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { cifra, cifraCorta, ordenarPeriodos, periodoNum, type Geometria, type Punto } from './datos'
import { altoMapa, cajaDe, caminoDe, proyector } from './analisis'

/** El paso de la escala de Qillqa (11, 12, 13, 14, 16 px) más cercano a un tamaño calculado, nunca menos de 11: la letra de
 *  un rótulo que crece con la tesela no sale de la escala (2026-11-14, diseño medido). */
const PASOS_LETRA = [11, 12, 13, 14, 16]
/** Contraste WCAG entre dos colores (#rrggbb o rgb()), para elegir la letra de un rótulo sobre su relleno. */
const canales = (col: string) => (col.startsWith('#') ? [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)) : (col.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number))
const luz = (col: string) => {
  const [r, g, b] = canales(col).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrasteDe = (a: string, b: string) => { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

/** La letra de un rótulo sobre un relleno: la de más contraste entre la tinta y la superficie, medido (no por un umbral
 *  de la clase: en los tonos medios ninguna llegaba a 4,5:1, 2026-11-14). Si ni así alcanza, un halo del otro color la
 *  separa del relleno, como en la cartografía. */
export function letraSobre(fondo: string, tinta: string, superficie: string) {
  const conTinta = contrasteDe(tinta, fondo), conSuperficie = contrasteDe(superficie, fondo)
  const fill = conSuperficie > conTinta ? superficie : tinta
  if (Math.max(conTinta, conSuperficie) >= 4.5) return { fill }
  return { fill, stroke: fill === tinta ? superficie : tinta, strokeWidth: 2.5, strokeLinejoin: 'round' as const, paintOrder: 'stroke' }
}

export const pasoDeLetra = (px: number) => PASOS_LETRA.reduce((a, b) => (Math.abs(b - px) < Math.abs(a - px) ? b : a))

// ── base: ancho, colores, escalas, ayuda flotante ───────────────────────────

export function useAncho<T extends HTMLElement>(): [RefObject<T>, number] {
  const ref = useRef<T>(null)
  const [ancho, setAncho] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setAncho(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, ancho]
}

// Series: tonos apagados legibles sobre el fondo claro y, subidos de luz, sobre el oscuro (los del tema de Qhawana).
const SERIES = ['#2F5DA8', '#B5484D', '#5C8A1E', '#9A7A3C', '#7350A8', '#00866E', '#C2410C', '#4B5563']
const SERIES_OSCURO = ['#8FAEE0', '#E08287', '#9BC47A', '#CFAF6E', '#B59CE0', '#6FC2B0', '#F0A070', '#AEB6C2']

export interface Colores {
  oscuro: boolean
  serie: (i: number) => string
  tinta: string
  tenue: string
  borde: string
  fondo: string
  superficie: string
  peru: string
  letra: string
  /** Mezcla del fondo hacia un color (0 = fondo, 1 = color): la escala de la tabla de calor. */
  mezcla: (t: number, color?: string) => string
}

function hex(c: string): [number, number, number] {
  const m = c.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [128, 128, 128]
}

export function useColores(): Colores {
  const t = useTheme()
  return useMemo(() => {
    const oscuro = t.palette.mode === 'dark'
    const lista = oscuro ? SERIES_OSCURO : SERIES
    const fondo = /^#/.test(t.palette.background.paper) ? t.palette.background.paper : oscuro ? '#1E1E20' : '#FFFFFF'
    return {
      oscuro,
      serie: (i: number) => lista[i % lista.length],
      tinta: t.palette.text.primary,
      tenue: t.palette.text.secondary,
      borde: t.palette.divider,
      fondo: t.palette.background.default,
      superficie: fondo,
      peru: oscuro ? '#D4D4D8' : '#3F3F46',
      letra: String(t.typography.fontFamily ?? 'system-ui, sans-serif'),
      mezcla: (k: number, color = lista[0]) => {
        const a = hex(fondo)
        const b = hex(color)
        const x = Math.max(0, Math.min(1, k))
        return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * x)).join(',')})`
      },
    }
  }, [t])
}

export const escala = (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
  d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)

export function marcas(min: number, max: number, n = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (min === max) return [min]
  const crudo = (max - min) / n
  const mag = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= crudo) ?? 10 * mag
  const out: number[] = []
  for (let v = Math.ceil(min / paso) * paso; v <= max + paso * 1e-9; v += paso) out.push(Math.abs(v) < paso * 1e-9 ? 0 : v)
  return out
}

function extension(vals: number[], conCero = false): [number, number] {
  const ok = vals.filter(Number.isFinite)
  if (!ok.length) return [0, 1]
  let lo = Math.min(...ok)
  let hi = Math.max(...ok)
  if (conCero) {
    lo = Math.min(lo, 0)
    hi = Math.max(hi, 0)
  }
  if (lo === hi) {
    lo -= Math.abs(lo) * 0.1 || 1
    hi += Math.abs(hi) * 0.1 || 1
  }
  const m = (hi - lo) * 0.06
  return [conCero && lo === 0 ? 0 : lo - m, hi + m]
}

interface Ayuda {
  x: number
  y: number
  contenido: ReactNode
}

/** La caja del gráfico: mide el ancho, aloja la ayuda flotante y da el `ref` del SVG para descargarlo.
 *
 *  Con el dedo (2026-11-13): un toque muestra el valor y este se queda (el dedo «sale» del elemento al levantarse y la
 *  ayuda se borraba al instante); se va al tocar fuera del gráfico o en un lugar sin dato. Lo que solo seguía al puntero
 *  (`onPointerMove`) también responde al toque (`onPointerDown`, con `alTocar`). Con el ratón, como siempre. */
function Caja({ children, ayuda, alto }: { children: (ancho: number) => ReactNode; ayuda: Ayuda | null; alto?: number }) {
  const [ref, ancho] = useAncho<HTMLDivElement>()
  const tactil = useRef(false)
  const fijada = useRef<{ a: Ayuda; en: number } | null>(null)
  const inicio = useRef(0)
  const [, redibujar] = useState(0)
  if (ayuda && fijada.current?.a !== ayuda) fijada.current = { a: ayuda, en: Date.now() }
  const vista = ayuda ?? (tactil.current ? fijada.current?.a ?? null : null)
  const quitar = () => { fijada.current = null; redibujar((n) => n + 1) }
  useEffect(() => {
    if (!vista || !tactil.current) return
    const fuera = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) quitar() }
    document.addEventListener('pointerdown', fuera, true)
    return () => document.removeEventListener('pointerdown', fuera, true)
  }, [vista]) // eslint-disable-line react-hooks/exhaustive-deps
  const marcar = (e: EventoPuntero) => { tactil.current = e.pointerType !== 'mouse' }
  return (
    <Box ref={ref} sx={{ position: 'relative', width: '100%', minHeight: alto }}
      onPointerOverCapture={marcar}
      onPointerDownCapture={(e) => { marcar(e); inicio.current = Date.now() }}
      // Un toque que no puso ayuda nueva (en un lugar sin dato) quita la que había.
      onPointerUp={(e) => { if (e.pointerType !== 'mouse' && fijada.current && fijada.current.en < inicio.current - 100) quitar() }}>
      {ancho > 0 && children(ancho)}
      {vista && (
        <Box
          sx={{
            position: 'absolute', left: Math.min(vista.x + 12, Math.max(0, ancho - 220)), top: Math.max(0, vista.y - 8),
            pointerEvents: 'none', zIndex: 2, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider',
            borderRadius: 1.5, boxShadow: 3, px: 1.25, py: 0.75, maxWidth: 240, fontSize: 13,
          }}
        >
          {vista.contenido}
        </Box>
      )}
    </Box>
  )
}

/** Lo que sigue al puntero responde también al toque: `{...alTocar((ev) => …)}` en vez de `onPointerMove`. */
const alTocar = (f: (ev: EventoPuntero<SVGElement>) => void) => ({ onPointerMove: f, onPointerDown: f })

const Lineas = ({ filas }: { filas: { color?: string; n: string; v: string; fuerte?: boolean }[] }) => (
  <Box component="table" sx={{ borderSpacing: 0, '& td': { py: 0.1, pr: 1, verticalAlign: 'baseline' } }}>
    <tbody>
      {filas.map((f, i) => (
        <tr key={i}>
          <td>{f.color && <Box component="span" sx={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', bgcolor: f.color, mr: 0.5 }} />}{f.n}</td>
          <td style={{ textAlign: 'right', fontWeight: f.fuerte ? 700 : 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{f.v}</td>
        </tr>
      ))}
    </tbody>
  </Box>
)

// ── evolución (líneas) ─────────────────────────────────────────────────────

export interface Serie {
  k: string
  n: string
  curva: Punto[]
  color?: string
  /** Perú o una referencia: línea discontinua. */
  referencia?: boolean
  destacada?: boolean
  /** Banda de confianza [periodo, inferior, superior]. */
  banda?: [string, number, number][]
}

export interface PropsLineas {
  series: Serie[]
  dec: number
  unidad: string
  alto?: number
  /** Periodo en curso al corte: su tramo va punteado. */
  corte?: string
  svgRef?: RefObject<SVGSVGElement>
  conCero?: boolean
  /** Marcas en el tiempo (una norma, un hecho): una línea vertical con su rótulo. */
  marcas?: { cuando: string; texto: string }[]
}

export function GraficoLineas({ series, dec, unidad, alto = 300, corte, svgRef, conCero, marcas: marcasTiempo = [] }: PropsLineas) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const periodos = useMemo(() => ordenarPeriodos(series.flatMap((s) => s.curva.map((p) => p[0]))), [series])
  const tiempo = periodos.every((p) => periodoNum(p) !== null)
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const angosto = ancho < 520
        const m = { t: 12, r: angosto ? 12 : 24, b: 28, l: angosto ? 44 : 56 }
        const xs = tiempo ? periodos.map((p) => periodoNum(p) as number) : periodos.map((_p, i) => i)
        const x = escala(Math.min(...xs), Math.max(...xs), m.l, ancho - m.r)
        const xDe = (p: string) => (tiempo ? x(periodoNum(p) as number) : x(periodos.indexOf(p)))
        const vals = series.flatMap((s) => [...s.curva.map((p) => p[1]), ...(s.banda ?? []).flatMap((b) => [b[1], b[2]])])
        const [lo, hi] = extension(vals, conCero)
        const y = escala(lo, hi, alto - m.b, m.t)
        const ty = marcas(lo, hi, alto < 220 ? 3 : 5)
        const cada = Math.max(1, Math.ceil(periodos.length / Math.max(2, Math.floor((ancho - m.l - m.r) / 64))))
        const mover = (ev: React.PointerEvent<SVGElement>) => {
          const r = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
          const px = ev.clientX - r.left
          let mejor = periodos[0]
          let dist = Infinity
          for (const p of periodos) {
            const d = Math.abs(xDe(p) - px)
            if (d < dist) {
              dist = d
              mejor = p
            }
          }
          const filas = series
            .map((s, i) => ({ s, i, v: s.curva.find((q) => q[0] === mejor)?.[1] }))
            .filter((f) => f.v !== undefined)
            .sort((a, b) => (b.v as number) - (a.v as number))
            .slice(0, 10)
            .map((f) => ({ color: f.s.color ?? c.serie(f.i), n: f.s.n, v: cifra(f.v as number, dec), fuerte: f.s.destacada }))
          setAyuda({ x: xDe(mejor), y: ev.clientY - r.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{mejor}{corte === mejor ? ' (al corte)' : ''}</Typography><Lineas filas={filas} /></> })
        }
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img"
            aria-label={`Evolución: ${series.map((s) => s.n).join(', ')}. ${unidad}`}>
            {ty.map((v) => (
              <g key={v}>
                <line x1={m.l} x2={ancho - m.r} y1={y(v)} y2={y(v)} stroke={c.borde} strokeWidth={v === 0 ? 1.2 : 1} />
                <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{cifraCorta(v, dec)}</text>
              </g>
            ))}
            {periodos.map((p, i) => (i % cada === 0 || i === periodos.length - 1) && (i === periodos.length - 1 || periodos.length - 1 - i >= cada / 2) ? (
              <text key={p} x={xDe(p)} y={alto - 8} textAnchor="middle" fontSize={11} fill={c.tenue}>{tiempo && /^\d{4}$/.test(p) ? p : p.length > 9 ? p.slice(0, 9) : p}</text>
            ) : null)}
            {tiempo && marcasTiempo.map((mk, i) => {
              const t = periodoNum(mk.cuando)
              if (t === null || t < Math.min(...xs) - 0.5 || t > Math.max(...xs) + 0.5) return null
              const mx = x(Math.max(Math.min(...xs), Math.min(Math.max(...xs), t)))
              return (
                <g key={`m${i}`}>
                  <line x1={mx} x2={mx} y1={m.t} y2={alto - m.b} stroke={c.tinta} strokeWidth={1} strokeDasharray="4 3" opacity={0.7} />
                  {mk.texto && <text x={mx + 4} y={m.t + 10 + i * 13} fontSize={11} fill={c.tinta}>{mk.texto.length > 28 ? `${mk.texto.slice(0, 27)}…` : mk.texto}</text>}
                </g>
              )
            })}
            {series.map((s, i) => s.banda && s.banda.length > 1 ? (
              <path key={`b${s.k}`} fill={s.color ?? c.serie(i)} opacity={0.14}
                d={`M${s.banda.map((b) => `${xDe(b[0])},${y(b[2])}`).join('L')}L${[...s.banda].reverse().map((b) => `${xDe(b[0])},${y(b[1])}`).join('L')}Z`} />
            ) : null)}
            {series.map((s, i) => {
              const color = s.color ?? c.serie(i)
              const pts = [...s.curva].sort((a, b) => periodos.indexOf(a[0]) - periodos.indexOf(b[0]))
              const firme = corte ? pts.filter((p) => p[0] !== corte) : pts
              const d = firme.map((p, k) => `${k ? 'L' : 'M'}${xDe(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
              const ult = pts[pts.length - 1]
              const tramo = corte && ult?.[0] === corte && firme.length ? `M${xDe(firme[firme.length - 1][0])},${y(firme[firme.length - 1][1])}L${xDe(ult[0])},${y(ult[1])}` : ''
              return (
                <g key={s.k}>
                  <path d={d} fill="none" stroke={color} strokeWidth={s.destacada ? 2.6 : 1.7} strokeDasharray={s.referencia ? '5 4' : undefined} strokeLinejoin="round" />
                  {tramo && <path d={tramo} fill="none" stroke={color} strokeWidth={1.7} strokeDasharray="2 3" />}
                  {pts.length === 1 && <circle cx={xDe(pts[0][0])} cy={y(pts[0][1])} r={3.5} fill={color} />}
                  {ult && series.length <= 6 && (
                    <circle cx={xDe(ult[0])} cy={y(ult[1])} r={s.destacada ? 3.6 : 2.6} fill={color} />
                  )}
                </g>
              )
            })}
            <rect x={m.l} y={0} width={Math.max(0, ancho - m.l - m.r)} height={alto} fill="transparent" {...alTocar(mover)} onPointerLeave={() => setAyuda(null)} />
          </svg>
        )
      }}
    </Caja>
  )
}

// ── ranking de un año (barras horizontales) ────────────────────────────────

export interface Barra {
  k: string
  n: string
  v: number
  destacada?: boolean
  referencia?: boolean
  nota?: string
}

export function GraficoRanking({ barras, dec, unidad, svgRef }: { barras: Barra[]; dec: number; unidad: string; svgRef?: RefObject<SVGSVGElement> }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const orden = [...barras].sort((a, b) => b.v - a.v)
  const fila = 22
  const alto = orden.length * fila + 8
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const etiqueta = Math.min(150, Math.max(92, ancho * 0.28))
        const valor = 64
        const [lo, hi] = extension(orden.map((b) => b.v), true)
        const x = escala(lo, hi, etiqueta + 6, ancho - valor)
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label={`Ranking. ${unidad}`}>
            {orden.map((b, i) => {
              const color = b.destacada ? c.serie(0) : b.referencia ? c.peru : c.mezcla(0.45, c.serie(0))
              const y0 = i * fila + 4
              const x0 = x(Math.min(0, b.v))
              const x1 = x(Math.max(0, b.v))
              return (
                <g key={b.k} onPointerEnter={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setAyuda({ x: e.clientX - r.left, y: y0, contenido: <Lineas filas={[{ n: `${i + 1}. ${b.n}`, v: cifra(b.v, dec), fuerte: true }, ...(b.nota ? [{ n: b.nota, v: '' }] : [])]} /> })
                }} onPointerLeave={() => setAyuda(null)}>
                  <text x={etiqueta} y={y0 + fila / 2 - 1} dy="0.32em" textAnchor="end" fontSize={12} fill={b.destacada || b.referencia ? c.tinta : c.tenue} fontWeight={b.destacada || b.referencia ? 700 : 400}>
                    {b.n.length > 22 ? `${b.n.slice(0, 21)}…` : b.n}
                  </text>
                  <rect x={x0} y={y0 + 3} width={Math.max(1, x1 - x0)} height={fila - 8} rx={3} fill={color} />
                  <text x={x1 + 5} y={y0 + fila / 2 - 1} dy="0.32em" fontSize={12} fill={c.tinta} fontWeight={b.destacada ? 700 : 400}>{cifra(b.v, dec)}</text>
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── tabla de calor (territorio × periodo) ──────────────────────────────────

export function GraficoCalor({ filas, dec, svgRef, destacado }: { filas: Serie[]; dec: number; svgRef?: RefObject<SVGSVGElement>; destacado?: string }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const periodos = ordenarPeriodos(filas.flatMap((f) => f.curva.map((p) => p[0])))
  const vals = filas.flatMap((f) => f.curva.map((p) => p[1]))
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const alto = filas.length * 20 + 30
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const etiqueta = Math.min(130, Math.max(84, ancho * 0.22))
        const w = Math.max(6, (ancho - etiqueta - 4) / Math.max(1, periodos.length))
        const cada = Math.max(1, Math.ceil(periodos.length / Math.floor((ancho - etiqueta) / 44)))
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Tabla de calor por territorio y periodo">
            {filas.map((f, i) => {
              const mapa = new Map(f.curva)
              return (
                <g key={f.k}>
                  <text x={etiqueta - 6} y={i * 20 + 10} dy="0.32em" textAnchor="end" fontSize={12} fill={f.k === destacado ? c.tinta : c.tenue} fontWeight={f.k === destacado ? 700 : 400}>
                    {f.n.length > 18 ? `${f.n.slice(0, 17)}…` : f.n}
                  </text>
                  {periodos.map((p, j) => {
                    const v = mapa.get(p)
                    return (
                      <rect key={p} x={etiqueta + j * w} y={i * 20 + 1} width={w - 1} height={18} rx={2}
                        fill={v === undefined ? 'transparent' : c.mezcla(0.08 + 0.92 * ((v - lo) / (hi - lo || 1)))}
                        stroke={f.k === destacado ? c.tinta : 'none'} strokeWidth={f.k === destacado ? 0.8 : 0}
                        onPointerEnter={(e) => {
                          if (v === undefined) return
                          const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                          setAyuda({ x: e.clientX - r.left, y: i * 20, contenido: <Lineas filas={[{ n: `${f.n}, ${p}`, v: cifra(v, dec), fuerte: true }]} /> })
                        }} onPointerLeave={() => setAyuda(null)} />
                    )
                  })}
                </g>
              )
            })}
            {periodos.map((p, j) => j % cada === 0 ? <text key={p} x={etiqueta + j * w + w / 2} y={alto - 8} textAnchor="middle" fontSize={11} fill={c.tenue}>{p.slice(0, 7)}</text> : null)}
          </svg>
        )
      }}
    </Caja>
  )
}

/** La leyenda de la tabla de calor: de menor a mayor. */
export function LeyendaCalor({ lo, hi, dec }: { lo: number; hi: number; dec: number }) {
  const c = useColores()
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 12, color: 'text.secondary', mt: 1 }}>
      <span>{cifra(lo, dec)}</span>
      <Box sx={{ width: 140, height: 10, borderRadius: 5, background: `linear-gradient(90deg, ${c.mezcla(0.08)}, ${c.mezcla(1)})` }} />
      <span>{cifra(hi, dec)}</span>
    </Box>
  )
}

// ── pequeños múltiplos ─────────────────────────────────────────────────────

export function GraficoMultiples({ series, dec, referencia, svgRef }: { series: Serie[]; dec: number; referencia?: Serie; svgRef?: RefObject<SVGSVGElement> }) {
  const c = useColores()
  const todos = [...series, ...(referencia ? [referencia] : [])]
  const periodos = ordenarPeriodos(todos.flatMap((s) => s.curva.map((p) => p[0])))
  const [lo, hi] = extension(todos.flatMap((s) => s.curva.map((p) => p[1])))
  return (
    <Caja ayuda={null}>
      {(ancho) => {
        const cols = ancho < 420 ? 2 : ancho < 760 ? 3 : ancho < 1100 ? 5 : 6
        const w = ancho / cols
        const h = 92
        const filas = Math.ceil(series.length / cols)
        const xs = periodos.map((p) => periodoNum(p) ?? 0)
        return (
          <svg ref={svgRef} width={ancho} height={filas * h} viewBox={`0 0 ${ancho} ${filas * h}`} fontFamily={c.letra} role="img" aria-label="Pequeños múltiplos con la misma escala">
            {series.map((s, i) => {
              const ox = (i % cols) * w
              const oy = Math.floor(i / cols) * h
              const x = escala(Math.min(...xs), Math.max(...xs), ox + 6, ox + w - 8)
              const y = escala(lo, hi, oy + h - 10, oy + 26)
              const linea = (curva: Punto[]) => [...curva].sort((a, b) => (periodoNum(a[0]) ?? 0) - (periodoNum(b[0]) ?? 0))
                .map((p, k) => `${k ? 'L' : 'M'}${x(periodoNum(p[0]) ?? 0).toFixed(1)},${y(p[1]).toFixed(1)}`).join('')
              const ult = s.curva[s.curva.length - 1]
              return (
                <g key={s.k}>
                  <rect x={ox + 2} y={oy + 2} width={w - 4} height={h - 4} rx={6} fill={s.destacada ? c.mezcla(0.08) : 'transparent'} stroke={c.borde} />
                  <text x={ox + 8} y={oy + 15} fontSize={12} fill={c.tinta} fontWeight={s.destacada ? 700 : 600}>{s.n.length > 16 ? `${s.n.slice(0, 15)}…` : s.n}</text>
                  {ult && <text x={ox + w - 8} y={oy + 15} fontSize={11} textAnchor="end" fill={c.tenue}>{cifra(ult[1], dec)}</text>}
                  {referencia && <path d={linea(referencia.curva)} fill="none" stroke={c.peru} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />}
                  <path d={linea(s.curva)} fill="none" stroke={c.serie(0)} strokeWidth={1.8} />
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── pendiente: año A frente a año B ────────────────────────────────────────

export interface Par {
  k: string
  n: string
  a: number
  b: number
  destacada?: boolean
  referencia?: boolean
}

export function GraficoPendiente({ pares, anioA, anioB, dec, svgRef }: { pares: Par[]; anioA: string; anioB: string; dec: number; svgRef?: RefObject<SVGSVGElement> }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const alto = Math.max(280, Math.min(560, pares.length * 18))
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const lado = Math.min(140, ancho * 0.3)
        const [lo, hi] = extension(pares.flatMap((p) => [p.a, p.b]))
        const y = escala(lo, hi, alto - 16, 26)
        const xa = lado
        const xb = ancho - lado
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label={`Pendiente entre ${anioA} y ${anioB}`}>
            <text x={xa} y={14} textAnchor="middle" fontSize={12} fontWeight={700} fill={c.tinta}>{anioA}</text>
            <text x={xb} y={14} textAnchor="middle" fontSize={12} fontWeight={700} fill={c.tinta}>{anioB}</text>
            <line x1={xa} x2={xa} y1={22} y2={alto - 10} stroke={c.borde} />
            <line x1={xb} x2={xb} y1={22} y2={alto - 10} stroke={c.borde} />
            {[...pares].sort((p, q) => Number(!!p.destacada || !!p.referencia) - Number(!!q.destacada || !!q.referencia)).map((p) => {
              // Sin verde ni rojo: que una cifra suba no es bueno ni malo en sí (la pobreza baja, el ingreso sube).
              const color = p.destacada ? c.serie(0) : p.referencia ? c.peru : c.mezcla(0.4, c.tenue)
              const fuerte = p.destacada || p.referencia
              return (
                <g key={p.k} onPointerEnter={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setAyuda({ x: e.clientX - r.left, y: e.clientY - r.top, contenido: <Lineas filas={[{ n: p.n, v: '' }, { n: anioA, v: cifra(p.a, dec) }, { n: anioB, v: cifra(p.b, dec), fuerte: true }]} /> })
                }} onPointerLeave={() => setAyuda(null)}>
                  <line x1={xa} x2={xb} y1={y(p.a)} y2={y(p.b)} stroke={color} strokeWidth={fuerte ? 2.6 : 1.4} strokeDasharray={p.referencia ? '5 4' : undefined} />
                  <circle cx={xa} cy={y(p.a)} r={fuerte ? 3.5 : 2.5} fill={color} />
                  <circle cx={xb} cy={y(p.b)} r={fuerte ? 3.5 : 2.5} fill={color} />
                  {(fuerte || pares.length <= 12) && (
                    <>
                      <text x={xa - 6} y={y(p.a)} dy="0.32em" textAnchor="end" fontSize={11} fill={fuerte ? c.tinta : c.tenue} fontWeight={fuerte ? 700 : 400}>{`${p.n.slice(0, 14)} ${cifra(p.a, dec)}`}</text>
                      <text x={xb + 6} y={y(p.b)} dy="0.32em" fontSize={11} fill={fuerte ? c.tinta : c.tenue} fontWeight={fuerte ? 700 : 400}>{`${cifra(p.b, dec)} ${p.n.slice(0, 14)}`}</text>
                    </>
                  )}
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── evolución del puesto (ranking en el tiempo) ────────────────────────────

export function GraficoPuesto({ series, svgRef, mayorPrimero = true }: { series: Serie[]; svgRef?: RefObject<SVGSVGElement>; mayorPrimero?: boolean }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const periodos = ordenarPeriodos(series.flatMap((s) => s.curva.map((p) => p[0])))
  const puestos = useMemo(() => {
    const out = new Map<string, Map<string, number>>()
    for (const p of periodos) {
      const valores = series.map((s) => ({ k: s.k, v: s.curva.find((q) => q[0] === p)?.[1] })).filter((x) => x.v !== undefined)
      valores.sort((a, b) => (mayorPrimero ? (b.v as number) - (a.v as number) : (a.v as number) - (b.v as number)))
      valores.forEach((x, i) => {
        if (!out.has(x.k)) out.set(x.k, new Map())
        out.get(x.k)!.set(p, i + 1)
      })
    }
    return out
  }, [series, periodos, mayorPrimero])
  const n = series.length
  const alto = n * 20 + 34
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const izq = 30
        const der = Math.min(130, ancho * 0.28)
        const x = escala(0, Math.max(1, periodos.length - 1), izq, ancho - der)
        const y = (k: number) => 14 + (k - 1) * 20
        const cada = Math.max(1, Math.ceil(periodos.length / Math.floor((ancho - der) / 50)))
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Evolución del puesto de cada territorio">
            {Array.from({ length: n }, (_v, i) => <text key={i} x={izq - 8} y={y(i + 1)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{i + 1}</text>)}
            {periodos.map((p, j) => j % cada === 0 ? <text key={p} x={x(j)} y={alto - 6} textAnchor="middle" fontSize={11} fill={c.tenue}>{p.slice(0, 7)}</text> : null)}
            {[...series].sort((a, b) => Number(!!a.destacada || !!a.referencia) - Number(!!b.destacada || !!b.referencia)).map((s) => {
              const pts = periodos.map((p, j) => [j, puestos.get(s.k)?.get(p)] as const).filter((q) => q[1] !== undefined) as [number, number][]
              if (!pts.length) return null
              const fuerte = s.destacada || s.referencia
              const color = s.destacada ? c.serie(0) : s.referencia ? c.peru : c.mezcla(0.35, c.tenue)
              const ult = pts[pts.length - 1]
              return (
                <g key={s.k} onPointerEnter={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                  setAyuda({ x: e.clientX - r.left, y: e.clientY - r.top, contenido: <Lineas filas={[{ n: s.n, v: `puesto ${ult[1]} de ${n}`, fuerte: true }, { n: `en ${periodos[pts[0][0]]}`, v: `puesto ${pts[0][1]}` }]} /> })
                }} onPointerLeave={() => setAyuda(null)}>
                  <path d={pts.map(([j, k], i) => `${i ? 'L' : 'M'}${x(j)},${y(k)}`).join('')} fill="none" stroke={color} strokeWidth={fuerte ? 2.8 : 1.3} strokeDasharray={s.referencia ? '5 4' : undefined} />
                  <circle cx={x(ult[0])} cy={y(ult[1])} r={fuerte ? 3.6 : 2.4} fill={color} />
                  <text x={x(ult[0]) + 7} y={y(ult[1])} dy="0.32em" fontSize={11} fill={fuerte ? c.tinta : c.tenue} fontWeight={fuerte ? 700 : 400}>{s.n.slice(0, 18)}</text>
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── dispersión de dos variables entre territorios ──────────────────────────

export interface PuntoXY {
  k: string
  n: string
  x: number
  y: number
  tam?: number
  destacada?: boolean
  referencia?: boolean
}

/** Correlación de Pearson y recta de mínimos cuadrados (descriptivas: no hablan de causas). */
export function ajuste(pts: PuntoXY[]): { r: number; a: number; b: number } | null {
  const n = pts.length
  if (n < 3) return null
  const mx = pts.reduce((s, p) => s + p.x, 0) / n
  const my = pts.reduce((s, p) => s + p.y, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (const p of pts) {
    sxy += (p.x - mx) * (p.y - my)
    sxx += (p.x - mx) ** 2
    syy += (p.y - my) ** 2
  }
  if (!sxx || !syy) return null
  const b = sxy / sxx
  return { r: sxy / Math.sqrt(sxx * syy), a: my - b * mx, b }
}

export function GraficoDispersion({ puntos, ux, uy, dx, dy, nx, ny, svgRef, alto = 360 }: {
  puntos: PuntoXY[]; ux: string; uy: string; dx: number; dy: number; nx: string; ny: string; svgRef?: RefObject<SVGSVGElement>; alto?: number
}) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const recta = ajuste(puntos.filter((p) => !p.referencia))
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const m = { t: 14, r: 16, b: 40, l: 56 }
        const [x0, x1] = extension(puntos.map((p) => p.x))
        const [y0, y1] = extension(puntos.map((p) => p.y))
        const x = escala(x0, x1, m.l, ancho - m.r)
        const y = escala(y0, y1, alto - m.b, m.t)
        const tams = puntos.map((p) => p.tam ?? 1)
        const tmax = Math.max(...tams)
        const radio = (p: PuntoXY) => (p.tam ? 3 + 11 * Math.sqrt(p.tam / tmax) : 5)
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label={`Dispersión: ${nx} frente a ${ny}`}>
            {marcas(y0, y1).map((v) => <g key={`y${v}`}><line x1={m.l} x2={ancho - m.r} y1={y(v)} y2={y(v)} stroke={c.borde} /><text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{cifraCorta(v, dy)}</text></g>)}
            {marcas(x0, x1, ancho < 500 ? 3 : 6).map((v) => <g key={`x${v}`}><line y1={m.t} y2={alto - m.b} x1={x(v)} x2={x(v)} stroke={c.borde} strokeDasharray="2 3" /><text x={x(v)} y={alto - m.b + 14} textAnchor="middle" fontSize={11} fill={c.tenue}>{cifraCorta(v, dx)}</text></g>)}
            <text x={(m.l + ancho - m.r) / 2} y={alto - 6} textAnchor="middle" fontSize={12} fill={c.tinta}>{`${nx.slice(0, 70)} (${ux})`}</text>
            {recta && <line x1={x(x0)} x2={x(x1)} y1={y(recta.a + recta.b * x0)} y2={y(recta.a + recta.b * x1)} stroke={c.tenue} strokeDasharray="6 4" strokeWidth={1.2} />}
            {puntos.map((p) => (
              <g key={p.k} onPointerEnter={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                setAyuda({ x: e.clientX - r.left, y: e.clientY - r.top, contenido: <Lineas filas={[{ n: p.n, v: '' }, { n: nx.slice(0, 32), v: cifra(p.x, dx) }, { n: ny.slice(0, 32), v: cifra(p.y, dy), fuerte: true }]} /> })
              }} onPointerLeave={() => setAyuda(null)}>
                <circle cx={x(p.x)} cy={y(p.y)} r={radio(p)} fill={p.destacada ? c.serie(0) : p.referencia ? c.peru : c.mezcla(0.5, c.serie(0))} fillOpacity={0.85} stroke={c.superficie} />
                {(p.destacada || p.referencia || puntos.length <= 26) && (
                  <text x={x(p.x) + radio(p) + 3} y={y(p.y)} dy="0.32em" fontSize={11} fill={p.destacada || p.referencia ? c.tinta : c.tenue} fontWeight={p.destacada ? 700 : 400}>{p.n.slice(0, 12)}</text>
                )}
              </g>
            ))}
            <text x={m.l + 4} y={m.t + 2} dy="0.8em" fontSize={11} fill={c.tenue}>{`↑ ${uy}`}</text>
          </svg>
        )
      }}
    </Caja>
  )
}

// ── composición (barras apiladas) ──────────────────────────────────────────

export interface Pila {
  k: string
  n: string
  partes: { n: string; v: number }[]
  destacada?: boolean
}

export function GraficoComposicion({ pilas, dec, alPorcentaje, svgRef }: { pilas: Pila[]; dec: number; alPorcentaje: boolean; svgRef?: RefObject<SVGSVGElement> }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const nombres = Array.from(new Set(pilas.flatMap((p) => p.partes.map((q) => q.n))))
  const fila = 24
  const alto = pilas.length * fila + 6
  return (
    <>
      <Caja ayuda={ayuda} alto={alto}>
        {(ancho) => {
          const etiqueta = Math.min(140, Math.max(84, ancho * 0.25))
          const maxTotal = Math.max(...pilas.map((p) => p.partes.reduce((s, q) => s + Math.max(0, q.v), 0)))
          return (
            <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Composición">
              {pilas.map((p, i) => {
                const total = p.partes.reduce((s, q) => s + Math.max(0, q.v), 0) || 1
                const escalaX = (ancho - etiqueta - 8) / (alPorcentaje ? total : maxTotal || 1)
                let x0 = etiqueta
                return (
                  <g key={p.k}>
                    <text x={etiqueta - 6} y={i * fila + fila / 2} dy="0.32em" textAnchor="end" fontSize={12} fill={p.destacada ? c.tinta : c.tenue} fontWeight={p.destacada ? 700 : 400}>{p.n.slice(0, 18)}</text>
                    {p.partes.map((q) => {
                      const w = Math.max(0, q.v) * escalaX
                      const el = (
                        <rect key={q.n} x={x0} y={i * fila + 3} width={Math.max(0, w - 1)} height={fila - 7} rx={2} fill={c.serie(nombres.indexOf(q.n))}
                          onPointerEnter={(e) => {
                            const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                            setAyuda({ x: e.clientX - r.left, y: i * fila, contenido: <Lineas filas={[{ n: p.n, v: '' }, { color: c.serie(nombres.indexOf(q.n)), n: q.n, v: `${cifra(q.v, dec)} (${cifra((100 * q.v) / total, 1)} %)`, fuerte: true }]} /> })
                          }} onPointerLeave={() => setAyuda(null)} />
                      )
                      x0 += w
                      return el
                    })}
                  </g>
                )
              })}
            </svg>
          )
        }}
      </Caja>
      <Leyenda items={nombres.map((n, i) => ({ n, color: c.serie(i) }))} />
    </>
  )
}

export function Leyenda({ items }: { items: { n: string; color: string; discontinua?: boolean }[] }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', mt: 1, fontSize: 13, color: 'text.secondary' }}>
      {items.map((it) => (
        <Box key={it.n} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box component="span" sx={{ width: 14, height: 0, borderTop: `3px ${it.discontinua ? 'dashed' : 'solid'} ${it.color}` }} />
          {it.n}
        </Box>
      ))}
    </Box>
  )
}

// ── rango entre territorios por periodo (mínimo, mediana, máximo) ──────────

export function GraficoRango({ series, peru, destacada, dec, svgRef, alto = 300 }: { series: Serie[]; peru?: Serie; destacada?: Serie; dec: number; svgRef?: RefObject<SVGSVGElement>; alto?: number }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const periodos = ordenarPeriodos(series.flatMap((s) => s.curva.map((p) => p[0])))
  const stats = periodos.map((p) => {
    const vs = series.map((s) => s.curva.find((q) => q[0] === p)?.[1]).filter((v): v is number => v !== undefined).sort((a, b) => a - b)
    const med = vs.length ? (vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2) : NaN
    const q = (f: number) => vs[Math.min(vs.length - 1, Math.max(0, Math.round(f * (vs.length - 1))))]
    return { p, min: vs[0], max: vs[vs.length - 1], med, q1: q(0.25), q3: q(0.75), n: vs.length }
  }).filter((s) => s.n >= 3)
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const m = { t: 12, r: 16, b: 28, l: 52 }
        const xs = stats.map((s) => periodoNum(s.p) ?? 0)
        const x = escala(Math.min(...xs), Math.max(...xs), m.l + 8, ancho - m.r - 8)
        const extra = [...(peru?.curva ?? []), ...(destacada?.curva ?? [])].map((p) => p[1])
        const [lo, hi] = extension([...stats.flatMap((s) => [s.min, s.max]), ...extra])
        const y = escala(lo, hi, alto - m.b, m.t)
        const w = Math.max(3, Math.min(18, (ancho - m.l - m.r) / Math.max(1, stats.length) - 4))
        const linea = (s?: Serie) => s ? [...s.curva].filter((p) => stats.some((q) => q.p === p[0])).map((p, k) => `${k ? 'L' : 'M'}${x(periodoNum(p[0]) ?? 0)},${y(p[1])}`).join('') : ''
        const cada = Math.max(1, Math.ceil(stats.length / Math.floor((ancho - m.l) / 56)))
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Rango entre territorios por periodo">
            {marcas(lo, hi).map((v) => <g key={v}><line x1={m.l} x2={ancho - m.r} y1={y(v)} y2={y(v)} stroke={c.borde} /><text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{cifraCorta(v, dec)}</text></g>)}
            {stats.map((s, j) => (
              <g key={s.p} onPointerEnter={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
                setAyuda({ x: e.clientX - r.left, y: e.clientY - r.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{s.p}</Typography><Lineas filas={[{ n: 'Máximo', v: cifra(s.max, dec) }, { n: 'Mediana', v: cifra(s.med, dec), fuerte: true }, { n: 'Mínimo', v: cifra(s.min, dec) }, { n: 'Distancia', v: cifra(s.max - s.min, dec) }]} /></> })
              }} onPointerLeave={() => setAyuda(null)}>
                <line x1={x(xs[j])} x2={x(xs[j])} y1={y(s.min)} y2={y(s.max)} stroke={c.mezcla(0.5, c.serie(0))} strokeWidth={1.5} />
                <rect x={x(xs[j]) - w / 2} y={y(s.q3)} width={w} height={Math.max(1, y(s.q1) - y(s.q3))} rx={2} fill={c.mezcla(0.28, c.serie(0))} />
                <line x1={x(xs[j]) - w / 2} x2={x(xs[j]) + w / 2} y1={y(s.med)} y2={y(s.med)} stroke={c.serie(0)} strokeWidth={2} />
                {j % cada === 0 && <text x={x(xs[j])} y={alto - 8} textAnchor="middle" fontSize={11} fill={c.tenue}>{s.p.slice(0, 7)}</text>}
              </g>
            ))}
            {peru && <path d={linea(peru)} fill="none" stroke={c.peru} strokeWidth={1.8} strokeDasharray="5 4" />}
            {destacada && <path d={linea(destacada)} fill="none" stroke={c.serie(1)} strokeWidth={2.4} />}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── minigráfico ────────────────────────────────────────────────────────────

export function Minigrafico({ valores, ancho = 72, alto = 22, color }: { valores: number[]; ancho?: number; alto?: number; color?: string }) {
  const c = useColores()
  if (valores.length < 2) return <Box sx={{ width: ancho, height: alto }} />
  const lo = Math.min(...valores)
  const hi = Math.max(...valores)
  const x = escala(0, valores.length - 1, 1, ancho - 3)
  const y = escala(lo, hi, alto - 2, 2)
  const d = valores.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} aria-hidden style={{ flexShrink: 0, display: 'block' }}>
      <path d={d} fill="none" stroke={color ?? c.serie(0)} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={x(valores.length - 1)} cy={y(valores[valores.length - 1])} r={2} fill={color ?? c.serie(0)} />
    </svg>
  )
}

// ── el mapa del Perú: coroplético con la geometría oficial, o en teselas (2026-10-31) ──────────────────────────────

export interface Tesela { k: string; n: string; abr: string; col: number; fila: number; v: number | null; destacada?: boolean }

/** El país por departamento, con el tono de su valor (cinco clases) y su cifra. Con `geometria` (los límites del INEI que
 *  exporta datafw) es un coroplético; sin ella, una cuadrícula de teselas que guarda la forma del Perú. Cabe en el celular. */
export function GraficoMapa({ teselas, geometria, cortes: cortesEscala, divergente, dec, unidad, svgRef, alClic, alto, sinCifra, rotulo }: {
  teselas: Tesela[]; geometria?: Geometria; cortes: number[]; divergente: boolean; dec: number; unidad: string; svgRef?: RefObject<SVGSVGElement>; alClic?: (k: string) => void; alto?: number
  /** Sin la cifra bajo la abreviatura (una categoría, no un número) y, si se da, el texto de la ayuda por tesela. */
  sinCifra?: boolean; rotulo?: (t: Tesela) => string
}) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const cajas = useMemo(() => (geometria ? geometria.deps.map((d) => cajaDe(d.p)) : []), [geometria])
  const columnas = 6, filas = 8
  const extremo = Math.max(Math.abs(cortesEscala[0] ?? 0), Math.abs(cortesEscala[cortesEscala.length - 1] ?? 0)) || 1
  const intensidadDe = (v: number) => {
    if (cortesEscala.length < 2) return 0.5
    const n = cortesEscala.length - 1
    let i = 0
    while (i < n - 1 && v > cortesEscala[i + 1]) i++
    return (i + 1) / n
  }
  const colorDe = (v: number | null) => {
    if (v === null) return c.borde
    if (divergente) return c.mezcla(Math.max(0.15, Math.abs(v) / extremo), v >= 0 ? c.serie(0) : c.serie(1))
    return c.mezcla(0.15 + 0.85 * intensidadDe(v), c.serie(0))
  }
  const rotuloSobre = (v: number | null) => letraSobre(colorDe(v), c.tinta, c.superficie)
  const mostrar = (t: Tesela, ev: { clientX: number; clientY: number; currentTarget: SVGElement }) => {
    const r = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
    setAyuda({ x: ev.clientX - r.left, y: ev.clientY - r.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{t.n}</Typography><Lineas filas={[{ n: unidad, v: rotulo ? rotulo(t) : t.v === null ? 'sin dato' : cifra(t.v, dec) }]} /></> })
  }
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        if (geometria) {
          const altoSvg = alto ?? altoMapa(geometria.bbox, ancho)
          const p = proyector(geometria.bbox, ancho, altoSvg)
          const porClave = new Map(teselas.map((t) => [t.k, t]))
          // Rótulos en el paso mínimo de la escala (11 px), nunca menos: donde no caben, queda la ayuda al pasar (2026-11-14).
          const letra = 11
          const orden = [...geometria.deps.keys()].sort((a, b) => Number(porClave.get(geometria.deps[a].k)?.destacada ?? false) - Number(porClave.get(geometria.deps[b].k)?.destacada ?? false))
          return (
            <svg ref={svgRef} width={ancho} height={altoSvg} viewBox={`0 0 ${ancho} ${altoSvg}`} fontFamily={c.letra} role="img" aria-label={`Mapa por departamento. ${unidad}`}>
              {orden.map((i) => {
                const d = geometria.deps[i], t = porClave.get(d.k) ?? { k: d.k, n: d.n, abr: '', col: 0, fila: 0, v: null }
                return (
                  <path key={d.k} d={caminoDe(d.p, p)} fill={colorDe(t.v)} fillRule="evenodd" stroke={t.destacada ? c.tinta : c.superficie} strokeWidth={t.destacada ? 2 : 0.8} strokeLinejoin="round"
                    style={{ cursor: alClic ? 'pointer' : 'default' }} onClick={() => alClic?.(t.k)} {...alTocar((ev) => mostrar(t, ev))} onPointerLeave={() => setAyuda(null)} />
                )
              })}
              {geometria.deps.map((d, i) => {
                const t = porClave.get(d.k)
                if (!t) return null
                const [x0, y0, x1, y1] = cajas[i]
                const anchoPx = (p.x(x1) - p.x(x0)), altoPx = (p.y(y0) - p.y(y1))
                if (anchoPx < letra * 3.4 || altoPx < letra * 1.8) return null  // Callao, Tumbes: el rótulo no cabe; queda la ayuda al pasar
                const x = p.x(d.c[0]), y = p.y(d.c[1])
                const conCifra = !sinCifra && anchoPx >= letra * 4.5 && altoPx >= letra * 3.2
                const color = rotuloSobre(t.v)
                return (
                  <g key={d.k} pointerEvents="none">
                    <text x={x} y={conCifra ? y - letra * 0.15 : y + letra * 0.35} textAnchor="middle" fontSize={letra} fontWeight={700} {...color}>{t.abr}</text>
                    {conCifra && <text x={x} y={y + letra * 0.95} textAnchor="middle" fontSize={letra} {...color}>{t.v === null ? '—' : cifraCorta(t.v, dec)}</text>}
                  </g>
                )
              })}
            </svg>
          )
        }
        const lado = Math.max(34, Math.min(72, Math.floor((ancho - 8) / columnas) - 6))
        const sep = Math.max(3, Math.round(lado * 0.1))
        const altoSvg = alto ?? filas * (lado + sep) + 8
        const x0 = Math.max(0, (ancho - columnas * (lado + sep)) / 2)
        return (
          <svg ref={svgRef} width={ancho} height={altoSvg} viewBox={`0 0 ${ancho} ${altoSvg}`} fontFamily={c.letra} role="img" aria-label={`Mapa por departamento. ${unidad}`}>
            {teselas.map((t) => {
              const x = x0 + t.col * (lado + sep), y = 4 + t.fila * (lado + sep)
              const color = rotuloSobre(t.v)
              return (
                <g key={t.k} style={{ cursor: alClic ? 'pointer' : 'default' }} onClick={() => alClic?.(t.k)} {...alTocar((ev) => mostrar(t, ev))} onPointerLeave={() => setAyuda(null)}>
                  <rect x={x} y={y} width={lado} height={lado} rx={Math.round(lado * 0.14)} fill={colorDe(t.v)} stroke={t.destacada ? c.tinta : c.superficie} strokeWidth={t.destacada ? 2 : 1} />
                  <text x={x + lado / 2} y={y + lado * 0.42} textAnchor="middle" fontSize={pasoDeLetra(lado * 0.21)} fontWeight={700} {...color}>{t.abr}</text>
                  {lado >= 44 && !sinCifra && <text x={x + lado / 2} y={y + lado * 0.74} textAnchor="middle" fontSize={pasoDeLetra(lado * 0.17)} {...color}>{t.v === null ? '—' : cifraCorta(t.v, dec)}</text>}
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

/** La leyenda de cinco clases del mapa. */
export function LeyendaMapa({ cortes: cortesEscala, divergente, dec }: { cortes: number[]; divergente: boolean; dec: number }) {
  const c = useColores()
  if (cortesEscala.length < 2) return null
  const n = cortesEscala.length - 1
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1, alignItems: 'center' }}>
      {Array.from({ length: n }, (_, i) => {
        const medio = (cortesEscala[i] + cortesEscala[i + 1]) / 2
        const color = divergente ? (medio >= 0 ? c.mezcla(Math.max(0.15, Math.abs(medio) / (Math.abs(cortesEscala[n]) || 1)), c.serie(0)) : c.mezcla(Math.max(0.15, Math.abs(medio) / (Math.abs(cortesEscala[0]) || 1)), c.serie(1))) : c.mezcla(0.15 + 0.85 * ((i + 1) / n), c.serie(0))
        return (
          <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: color, border: '1px solid', borderColor: 'divider' }} />
            <Typography variant="caption" color="text.secondary">{cifraCorta(cortesEscala[i], dec)} a {cifraCorta(cortesEscala[i + 1], dec)}</Typography>
          </Box>
        )
      })}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: c.borde }} /><Typography variant="caption" color="text.secondary">sin dato</Typography></Box>
    </Box>
  )
}

// ── histograma ─────────────────────────────────────────────────────────────

export function GraficoHistograma({ clases, dec, unidad, svgRef, alto = 240 }: { clases: { desde: number; hasta: number; n: number; nombres: string[] }[]; dec: number; unidad: string; svgRef?: RefObject<SVGSVGElement>; alto?: number }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const max = Math.max(1, ...clases.map((k) => k.n))
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const m = { t: 10, r: 12, b: 30, l: 36 }
        const w = (ancho - m.l - m.r) / Math.max(1, clases.length)
        const y = escala(0, max, alto - m.b, m.t)
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label={`Histograma. ${unidad}`}>
            {marcas(0, max, 4).filter((v) => Number.isInteger(v)).map((v) => (
              <g key={v}><line x1={m.l} x2={ancho - m.r} y1={y(v)} y2={y(v)} stroke={c.borde} /><text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{v}</text></g>
            ))}
            {clases.map((k, i) => (
              <g key={i} {...alTocar((ev) => { const r = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setAyuda({ x: ev.clientX - r.left, y: ev.clientY - r.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{cifra(k.desde, dec)} a {cifra(k.hasta, dec)}</Typography><Typography variant="caption" sx={{ display: 'block' }}>{k.n} {k.n === 1 ? 'territorio' : 'territorios'}: {k.nombres.slice(0, 8).join(', ')}{k.nombres.length > 8 ? '…' : ''}</Typography></> }) })}
                onPointerLeave={() => setAyuda(null)}>
                <rect x={m.l + i * w + 1} y={y(k.n)} width={Math.max(1, w - 2)} height={alto - m.b - y(k.n)} fill={c.serie(0)} opacity={0.85} rx={2} />
                <text x={m.l + i * w + w / 2} y={alto - 10} textAnchor="middle" fontSize={11} fill={c.tenue}>{cifraCorta(k.desde, dec)}</text>
              </g>
            ))}
            <text x={ancho - m.r} y={alto - 10} textAnchor="end" fontSize={11} fill={c.tenue}>{clases.length ? cifraCorta(clases[clases.length - 1].hasta, dec) : ''}</text>
          </svg>
        )
      }}
    </Caja>
  )
}

// ── cajas con bigotes ───────────────────────────────────────────────────────

export interface CajaDibujo { k: string; n: string; min: number; q1: number; mediana: number; q3: number; max: number; bigoteInf: number; bigoteSup: number; atipicos: { n: string; v: number }[]; cuenta: number }

export function GraficoCajas({ cajas, dec, unidad, svgRef, alto = 280 }: { cajas: CajaDibujo[]; dec: number; unidad: string; svgRef?: RefObject<SVGSVGElement>; alto?: number }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const vals = cajas.flatMap((k) => [k.min, k.max])
  const [lo, hi] = extension(vals)
  return (
    <Caja ayuda={ayuda} alto={alto}>
      {(ancho) => {
        const m = { t: 10, r: 12, b: 30, l: 48 }
        const w = (ancho - m.l - m.r) / Math.max(1, cajas.length)
        const y = escala(lo, hi, alto - m.b, m.t)
        const bw = Math.max(6, Math.min(40, w * 0.6))
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label={`Cajas. ${unidad}`}>
            {marcas(lo, hi, 5).map((v) => (
              <g key={v}><line x1={m.l} x2={ancho - m.r} y1={y(v)} y2={y(v)} stroke={c.borde} /><text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{cifraCorta(v, dec)}</text></g>
            ))}
            {cajas.map((k, i) => {
              const cx = m.l + i * w + w / 2
              return (
                <g key={k.k} {...alTocar((ev) => { const r = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setAyuda({ x: ev.clientX - r.left, y: ev.clientY - r.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{k.n} · {k.cuenta}</Typography><Lineas filas={[{ n: 'Máximo', v: cifra(k.max, dec) }, { n: 'Cuartil 3', v: cifra(k.q3, dec) }, { n: 'Mediana', v: cifra(k.mediana, dec), fuerte: true }, { n: 'Cuartil 1', v: cifra(k.q1, dec) }, { n: 'Mínimo', v: cifra(k.min, dec) }]} />{k.atipicos.length > 0 && <Typography variant="caption" sx={{ display: 'block' }}>Atípicos: {k.atipicos.map((a) => a.n).join(', ')}</Typography>}</> }) })}
                  onPointerLeave={() => setAyuda(null)}>
                  <line x1={cx} x2={cx} y1={y(k.bigoteSup)} y2={y(k.q3)} stroke={c.tinta} />
                  <line x1={cx} x2={cx} y1={y(k.q1)} y2={y(k.bigoteInf)} stroke={c.tinta} />
                  <line x1={cx - bw / 3} x2={cx + bw / 3} y1={y(k.bigoteSup)} y2={y(k.bigoteSup)} stroke={c.tinta} />
                  <line x1={cx - bw / 3} x2={cx + bw / 3} y1={y(k.bigoteInf)} y2={y(k.bigoteInf)} stroke={c.tinta} />
                  <rect x={cx - bw / 2} y={y(k.q3)} width={bw} height={Math.max(1, y(k.q1) - y(k.q3))} fill={c.mezcla(0.35, c.serie(0))} stroke={c.serie(0)} rx={2} />
                  <line x1={cx - bw / 2} x2={cx + bw / 2} y1={y(k.mediana)} y2={y(k.mediana)} stroke={c.tinta} strokeWidth={2} />
                  {k.atipicos.map((a, j) => <circle key={j} cx={cx} cy={y(a.v)} r={2.6} fill={c.serie(1)} />)}
                  <text x={cx} y={alto - 10} textAnchor="middle" fontSize={11} fill={c.tenue}>{k.n.length > 9 ? k.n.slice(0, 8) + '…' : k.n}</text>
                </g>
              )
            })}
          </svg>
        )
      }}
    </Caja>
  )
}

// ── la matriz de correlación ────────────────────────────────────────────────

export function GraficoMatriz({ nombres, celdas, svgRef, alClic }: { nombres: { k: string; n: string }[]; celdas: { a: string; b: string; r: number | null; n: number }[]; svgRef?: RefObject<SVGSVGElement>; alClic?: (a: string, b: string) => void }) {
  const c = useColores()
  const [ayuda, setAyuda] = useState<Ayuda | null>(null)
  const porPar = new Map(celdas.map((x) => [`${x.a}|${x.b}`, x]))
  return (
    <Caja ayuda={ayuda}>
      {(ancho) => {
        const rot = Math.min(150, Math.max(70, ancho * 0.25))
        const lado = Math.max(28, Math.min(64, Math.floor((ancho - rot - 8) / Math.max(1, nombres.length))))
        const alto = rot + nombres.length * lado + 8
        return (
          <svg ref={svgRef} width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Matriz de correlación">
            {nombres.map((nb, j) => <text key={`c${nb.k}`} x={rot + j * lado + lado / 2} y={rot - 6} fontSize={11} fill={c.tenue} textAnchor="start" transform={`rotate(-55 ${rot + j * lado + lado / 2} ${rot - 6})`}>{nb.n.length > 26 ? nb.n.slice(0, 25) + '…' : nb.n}</text>)}
            {nombres.map((na, i) => (
              <g key={na.k}>
                <text x={rot - 6} y={rot + i * lado + lado / 2} dy="0.32em" textAnchor="end" fontSize={11} fill={c.tenue}>{na.n.length > 22 ? na.n.slice(0, 21) + '…' : na.n}</text>
                {nombres.map((nb, j) => {
                  const x = porPar.get(`${na.k}|${nb.k}`)
                  const r = x?.r ?? null
                  const fondo = r === null ? c.borde : c.mezcla(Math.min(1, 0.12 + Math.abs(r) * 0.88), r >= 0 ? c.serie(0) : c.serie(1))
                  return (
                    <g key={nb.k} style={{ cursor: alClic && i !== j ? 'pointer' : 'default' }} onClick={() => i !== j && alClic?.(na.k, nb.k)}
                      {...alTocar((ev) => { const rc = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setAyuda({ x: ev.clientX - rc.left, y: ev.clientY - rc.top, contenido: <><Typography variant="caption" sx={{ fontWeight: 700 }}>{na.n} × {nb.n}</Typography><Typography variant="caption" sx={{ display: 'block' }}>{r === null ? 'sin pares suficientes' : `r = ${cifra(r, 2)} · ${x?.n} territorios`}</Typography></> }) })}
                      onPointerLeave={() => setAyuda(null)}>
                      <rect x={rot + j * lado + 1} y={rot + i * lado + 1} width={lado - 2} height={lado - 2} rx={3} fill={fondo} />
                      {r !== null && lado >= 34 && <text x={rot + j * lado + lado / 2} y={rot + i * lado + lado / 2} dy="0.32em" textAnchor="middle" fontSize={11} fontWeight={600} {...letraSobre(fondo, c.tinta, c.superficie)}>{cifra(r, 2)}</text>}
                    </g>
                  )
                })}
              </g>
            ))}
          </svg>
        )
      }}
    </Caja>
  )
}
