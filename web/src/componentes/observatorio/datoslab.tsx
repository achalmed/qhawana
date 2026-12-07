/**
 * LAS VARIABLES PUBLICADAS, vistas de cerca (2026-10-31, propuesta §01 «Laboratorio de datos económicos»). Desde el
 * 2026-11-24 estas dos mesas viven dentro de «Gestión de datos» (datafw decisiones §8.46), que es donde se maneja
 * datafw: la sección «Datos» repetía lo que ya había ahí. Son:
 *   definiciones  hasta cuatro variables lado a lado: unidad, fuente, método, universo, base, comparabilidad… y su
 *                 cobertura temporal año por año (lo que hay y lo que falta);
 *   calidad       lo que datafw detectó al exportar: faltantes (periodos que la serie no trae), duplicados (el mismo
 *                 nombre en más de un paquete, con la misma unidad o con otra definición) y cambios metodológicos declarados.
 * Nada se calcula aquí que no venga del índice: lo puro está en catalogo.ts (con pruebas) y en datafw.
 *
 * El DICCIONARIO se juntó con Explorar el 2026-11-24 (datafw decisiones §8.38): era el mismo listado de variables con
 * cuatro filtros más, y Explorar los tiene todos, su tabla y su CSV. El CATÁLOGO de paquetes se juntó con «Gestión de
 * datos › Paquetes», que ya los listaba para operarlos y ahora trae también sus filtros (§8.46).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Button, Card, Chip, IconButton, MenuItem, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { citaApa, curvaDe, indDe, PERU, texto, type DatosTema, type Indice, type Variable } from './datos'
import { Cargando, INTRO, ElegirVariable, Tarjeta, rejilla, useTemas, type Contexto } from './vistas'
import { nombreTerr } from './Explorador'
import { useColores } from './graficos'
import { ListaCatalogo } from '@qillqa/tiqsi'
import { TIPO_CORTO, aniosConDato, aniosDe, conCambios, conFaltantes, gruposDuplicados, textoCambios } from './catalogo'


const temaDe = (indice: Indice, k: string) => indice.temas.find((t) => t.k === k)?.n ?? k
const periodoDe = (per?: [string, string] | null) => (per ? (per[0] === per[1] ? per[0] : `${per[0]} a ${per[1]}`) : 'sin periodo legible')

// ── CATÁLOGO ────────────────────────────────────────────────────────────────

// ── DEFINICIONES Y COBERTURA ────────────────────────────────────────────────

const CAMPOS: { n: string; de: (indice: Indice, v: Variable, d: DatosTema | undefined) => string }[] = [
  { n: 'Unidad', de: (_i, v) => v.u },
  { n: 'Qué clase de cifra', de: (_i, v) => TIPO_CORTO[v.tipo] ?? v.tipo },
  { n: 'Fuente', de: (i, v, d) => citaApa(i, d, v) },   // en APA 7 (2026-11-16)
  { n: 'Publicación', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.publicacion) },
  { n: 'Método', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.metodo) },
  { n: 'Procesamiento', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.procesamiento) },
  { n: 'Universo', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.universo) },
  { n: 'Base', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.base) },
  { n: 'Empalme', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.empalme) },
  { n: 'Comparabilidad', de: (_i, v, d) => (indDe(d, v, v.r[0]?.[0])?.cmp ?? []).map((i) => texto(d, i)).join(' · ') },
  { n: 'Frecuencia', de: (_i, v) => v.f },
  { n: 'Periodo', de: (_i, v) => periodoDe(v.per) },
  { n: 'Territorios', de: (_i, v) => String(v.r.length) },
  { n: 'Faltantes', de: (_i, v) => (v.fal ? `${v.fal} periodos en ${v.falt} territorio${v.falt === 1 ? '' : 's'}` : 'ninguno detectado') },
  { n: 'Cambios declarados', de: (_i, v) => textoCambios(v.cam) || 'ninguno' },
  { n: 'Paquete', de: (i, v) => `${v.e}@${i.estudios[v.e]?.version ?? ''}` },
  { n: 'Conjunto de datos', de: (_i, v, d) => texto(d, indDe(d, v, v.r[0]?.[0])?.m.dataset_id) },
]

/** La cobertura año por año de cada variable en su territorio principal: punto lleno con dato, hueco sin él. */
function GraficoCobertura({ filas }: { filas: { n: string; anios: Set<number>; per: [number, number] | null }[] }) {
  const c = useColores()
  const ref = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(0)
  useEffect(() => { const o = new ResizeObserver((es) => setAncho(es[0].contentRect.width)); if (ref.current) o.observe(ref.current); return () => o.disconnect() }, [])
  const rangos = filas.map((f) => f.per).filter((p): p is [number, number] => !!p)
  const a0 = Math.min(...rangos.map((r) => r[0])), a1 = Math.max(...rangos.map((r) => r[1]))
  const m = { l: 8, r: 12, t: 18, b: 22 }, alto = m.t + filas.length * 26 + m.b
  const n = Math.max(1, a1 - a0)
  const x = (a: number) => m.l + ((a - a0) / n) * Math.max(1, ancho - m.l - m.r)
  const paso = n > 40 ? 10 : n > 16 ? 5 : 1
  return (
    <Box ref={ref} sx={{ width: '100%' }}>
      {ancho > 0 && Number.isFinite(a0) && (
        <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} fontFamily={c.letra} role="img" aria-label="Cobertura temporal por variable">
          {Array.from({ length: Math.floor(n / paso) + 1 }, (_, i) => a0 + i * paso).map((a) => (
            <g key={a}><line x1={x(a)} x2={x(a)} y1={m.t - 4} y2={alto - m.b + 4} stroke={c.borde} strokeDasharray="2 3" /><text x={x(a)} y={alto - 6} textAnchor="middle" fontSize={11} fill={c.tenue}>{a}</text></g>
          ))}
          {filas.map((f, i) => {
            const y = m.t + i * 26 + 13
            return (
              <g key={i}>
                {f.per && <line x1={x(f.per[0])} x2={x(f.per[1])} y1={y} y2={y} stroke={c.borde} strokeWidth={6} strokeLinecap="round" />}
                {f.per && Array.from({ length: f.per[1] - f.per[0] + 1 }, (_, k) => f.per![0] + k).map((a) => (
                  <circle key={a} cx={x(a)} cy={y} r={n > 60 ? 2 : 3.5} fill={f.anios.has(a) ? c.serie(i) : c.superficie} stroke={f.anios.has(a) ? c.serie(i) : c.tenue} strokeWidth={1} />
                ))}
                <text x={m.l} y={y - 9} fontSize={11} fill={c.tinta} fontWeight={600}>{f.n.length > 70 ? `${f.n.slice(0, 68)}…` : f.n}</text>
              </g>
            )
          })}
        </svg>
      )}
    </Box>
  )
}

export function Definiciones({ indice, terr, ir, par }: Contexto) {
  const claves = (par.get('vs') ?? '').split(',').filter((k) => indice.variables.some((v) => v.k === k)).slice(0, 4)
  const vs = claves.map((k) => indice.variables.find((v) => v.k === k)!)
  const { datos } = useTemas(indice, vs.map((v) => v.t))
  const listos = vs.every((v) => datos[v.t])
  const cambiar = (i: number, k?: string) => { const n = [...claves]; if (k) n[i] = k; else n.splice(i, 1); ir({ vs: n.join(',') || undefined }, { reemplazar: true }) }
  const cobertura = vs.map((v) => {
    const t = v.r.some((r) => r[0] === terr) ? terr : v.r.some((r) => r[0] === PERU) ? PERU : v.r[0]?.[0]
    const puntos = curvaDe(indDe(datos[v.t], v, t))
    return { n: `${v.n} · ${nombreTerr(indice, t)}`, anios: aniosConDato(puntos.map((p) => p[0])), per: aniosDe(v.per) }
  })
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Hasta cuatro variables lado a lado: la misma cifra en dos fuentes, dos definiciones con el mismo nombre, o una serie y su reconstrucción. Abajo, qué años trae cada una en su territorio.</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, mb: 1.5 }}>
        {[...claves, ...(claves.length < 4 ? [''] : [])].map((k, i) => (
          <Box key={`${i}-${k}`} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <ElegirVariable indice={indice} valor={k || undefined} etiqueta={k ? `Variable ${i + 1}` : 'Agregar una variable'} alCambiar={(nk) => cambiar(i, nk)} />
            {k && <IconButton size="small" onClick={() => cambiar(i)} aria-label="Quitar"><CloseIcon fontSize="small" /></IconButton>}
          </Box>
        ))}
      </Box>
      {vs.length === 0 && (indice.duplicados?.length ?? 0) > 0 && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Para empezar: nombres repetidos en más de un paquete</Typography>
          <ListaCatalogo compacto buscar={false} items={gruposDuplicados(indice).slice(0, 10).map((g) => ({ clave: g.g, titulo: g.n, meta: `${g.variables.length} paquetes` }))}
            alElegir={(i) => { const g = gruposDuplicados(indice).find((x) => x.g === i.clave); if (g) ir({ vs: g.variables.slice(0, 4).map((v) => v.k).join(',') }, { reemplazar: true }) }} />
        </Box>
      )}
      {vs.length > 0 && !listos && <Cargando />}
      {vs.length > 0 && listos && (
        <Card variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
          <TableContainer>
            <Table size="small" sx={{ '& th': { fontWeight: 600, verticalAlign: 'top' }, '& td': { verticalAlign: 'top', minWidth: 180, maxWidth: 360 } }}>
              <TableHead><TableRow><TableCell /> {vs.map((v) => <TableCell key={v.k}><Button size="small" sx={{ textAlign: 'left', textTransform: 'none', p: 0, lineHeight: 1.3 }} onClick={() => ir({ vista: 'variable', v: v.k }, { limpiar: true })}>{v.n}</Button></TableCell>)}</TableRow></TableHead>
              <TableBody>
                {CAMPOS.map((campo) => {
                  const valores = vs.map((v) => campo.de(indice, v, datos[v.t]))
                  if (valores.every((x) => !x)) return null
                  const distintos = new Set(valores.map((x) => x.trim())).size > 1
                  return (
                    <TableRow key={campo.n}>
                      <TableCell component="th" sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>{campo.n}{vs.length > 1 && distintos && <Chip size="small" label="difiere" variant="outlined" sx={{ ml: 0.75, height: 18 }} />}</TableCell>
                      {valores.map((x, i) => <TableCell key={i} sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{x || '—'}</TableCell>)}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
          {cobertura.some((f) => f.per) && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Cobertura temporal</Typography>
              <GraficoCobertura filas={cobertura} />
              <Typography variant="caption" color="text.secondary">Punto lleno: hay dato ese año; vacío: falta. Los periodos no anuales se cuentan por su año.</Typography>
            </Box>
          )}
        </Card>
      )}
    </>
  )
}

// ── CALIDAD ─────────────────────────────────────────────────────────────────

export function CalidadPublicada({ indice, ir, par }: Contexto) {
  const tema = par.get('t') ?? ''
  const sub = (par.get('de') as 'faltantes' | 'duplicados' | 'cambios') || 'faltantes'
  const [mas, setMas] = useState(false)
  const faltan = useMemo(() => conFaltantes(indice, tema || undefined), [indice, tema])
  const dup = useMemo(() => gruposDuplicados(indice, tema || undefined), [indice, tema])
  const cam = useMemo(() => conCambios(indice, tema || undefined), [indice, tema])
  const r = indice.resumen
  const abrir = (v: Variable) => ir({ vista: 'variable', v: v.k }, { limpiar: true })
  const lim = mas ? 10000 : 60
  return (
    <>
      <Typography color="text.secondary" sx={{ mb: 1.5, maxWidth: INTRO }}>Lo que datafw detectó al exportar: periodos que una serie no trae entre su primero y su último, el mismo nombre en más de un paquete, y lo que cada variable declara sobre sus cambios de método. No corrige nada: lo muestra para que se lea con cuidado.</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5, alignItems: 'center' }}>
        {([['faltantes', `${r.faltantes ?? faltan.length} con faltantes`], ['duplicados', `${r.duplicados ?? dup.length} grupos de duplicados`], ['cambios', `${r.cambios ?? cam.length} con cambios declarados`]] as const).map(([k, n]) => (
          <Chip key={k} label={n} color={sub === k ? 'primary' : 'default'} variant={sub === k ? 'filled' : 'outlined'} onClick={() => ir({ de: k }, { reemplazar: true })} />
        ))}
        <Select size="small" value={tema} displayEmpty onChange={(e) => ir({ t: e.target.value || undefined }, { reemplazar: true })} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todo tema</MenuItem>{indice.temas.map((t) => <MenuItem key={t.k} value={t.k}>{t.n}</MenuItem>)}
        </Select>
      </Box>
      {sub === 'faltantes' && (
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
          {faltan.slice(0, lim).map((v) => (
            <Box key={v.k} onClick={() => abrir(v)} sx={{ px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{v.n}</Typography>
              <Typography variant="caption" color="text.secondary">{v.fal} periodo{v.fal === 1 ? '' : 's'} sin dato en {v.falt} territorio{v.falt === 1 ? '' : 's'} · {periodoDe(v.per)} · {v.e} · {temaDe(indice, v.t)}{v.falp?.length ? ` · faltan: ${v.falp.slice(0, 12).join(', ')}${(v.falp.length > 12 || (v.fal ?? 0) > v.falp.length) ? '…' : ''}` : ''}</Typography>
            </Box>
          ))}
          {faltan.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Ninguna variable con faltantes detectados.</Typography>}
        </Box>
      )}
      {sub === 'duplicados' && (
        <Box sx={rejilla(320)}>
          {dup.slice(0, lim).map((g) => (
            <Tarjeta key={g.g}>
              <Typography sx={{ fontWeight: 600 }}>{g.n}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{g.misma_unidad ? `La misma cifra en ${g.variables.length} paquetes (misma unidad): elija una y cite su fuente.` : `${g.variables.length} definiciones distintas con el mismo nombre (unidades distintas): no son comparables sin leer su ficha.`}</Typography>
              <ListaCatalogo compacto buscar={false} items={g.variables.map((v) => ({ clave: v.k, titulo: v.e, meta: `${v.u || 'sin unidad'} · ${periodoDe(v.per)}` }))}
                alElegir={(i) => { const v = g.variables.find((x) => x.k === i.clave); if (v) abrir(v) }} />
              <Button size="small" sx={{ mt: 1 }} onClick={() => ir({ sec: 'definiciones', vs: g.variables.slice(0, 4).map((v) => v.k).join(','), de: undefined }, { reemplazar: true })}>Comparar definiciones</Button>
            </Tarjeta>
          ))}
          {dup.length === 0 && <Typography variant="body2" color="text.secondary">Ningún nombre repetido entre paquetes.</Typography>}
        </Box>
      )}
      {sub === 'cambios' && (
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
          {cam.slice(0, lim).map((v) => (
            <Box key={v.k} onClick={() => abrir(v)} sx={{ px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{v.n}</Typography>
              <Typography variant="caption" color="text.secondary">{textoCambios(v.cam)} · {periodoDe(v.per)} · {v.e} · {temaDe(indice, v.t)}</Typography>
            </Box>
          ))}
          {cam.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Ninguna variable declara cambios.</Typography>}
        </Box>
      )}
      {((sub === 'faltantes' && faltan.length > 60) || (sub === 'duplicados' && dup.length > 60) || (sub === 'cambios' && cam.length > 60)) && (
        <Button size="small" sx={{ mt: 1 }} onClick={() => setMas(!mas)}>{mas ? 'Mostrar menos' : 'Mostrar todo'}</Button>
      )}
    </>
  )
}

// ── la pantalla ─────────────────────────────────────────────────────────────
