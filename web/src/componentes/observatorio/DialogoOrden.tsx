/**
 * El DIÁLOGO DE UNA ORDEN de datafw (2026-11-17): lo que escribe en disco o baja de la red se SIMULA primero (o, si datafw
 * no tiene simulación para esa fase, se lee su plan), la persona lee lo que haría y recién entonces lo aplica. Lo que solo
 * lee corre de una. Mientras corre se ve el final de su registro; el servidor exige la simulación (428 sin ella).
 */
import { useEffect, useRef, useState } from 'react'
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography, useMediaQuery } from '@mui/material'
import { ErrorApi } from '@qillqa/tiqsi'
import { lineaOrden, lineasDestacadas, pasoDe, type Respuesta, type Tarea } from './gestion'
import { orden, tarea } from './gestionApi'

export interface PedidoOrden { accion: string; parametros: Record<string, unknown>; titulo: string; soloLee?: boolean; aplicar?: string }

export function Registro({ texto, alto = '46vh' }: { texto: string; alto?: string }) {
  const caja = useRef<HTMLPreElement>(null)
  useEffect(() => { caja.current?.scrollTo({ top: caja.current.scrollHeight }) }, [texto])
  return (
    <Box component="pre" ref={caja} sx={{ m: 0, p: 1.5, maxHeight: alto, overflow: 'auto', bgcolor: 'action.hover', borderRadius: '8px', fontSize: 12, lineHeight: 1.5, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
      {texto || '…'}
    </Box>
  )
}

/** Pregunta cada 1,5 s por una tarea hasta que termina. */
export function useTarea(id: string | undefined, inicial?: Tarea | null): Tarea | null {
  const [t, setT] = useState<Tarea | null>(inicial ?? null)
  useEffect(() => {
    if (!id) { setT(null); return }
    let vivo = true
    const mirar = () => tarea(id).then((x) => { if (vivo) setT(x); return x }).catch(() => null)
    void mirar()
    const intervalo = window.setInterval(() => {
      void mirar().then((x) => { if (x && x.estado !== 'corriendo') window.clearInterval(intervalo) })
    }, 1500)
    return () => { vivo = false; window.clearInterval(intervalo) }
  }, [id])
  return t
}

export default function DialogoOrden({ pedido, alCerrar, alTerminar }: { pedido: PedidoOrden | null; alCerrar: () => void; alTerminar?: (t: Tarea) => void }) {
  const angosta = useMediaQuery('(max-width:600px)')
  const [sim, setSim] = useState<Respuesta | null>(null)
  const [realId, setRealId] = useState<string>()
  const [error, setError] = useState('')
  const simTarea = useTarea(sim && sim.modo !== 'plan' ? sim.id : undefined)
  const real = useTarea(realId)
  const avisado = useRef('')

  useEffect(() => {
    setSim(null); setRealId(undefined); setError(''); avisado.current = ''
    if (!pedido) return
    orden(pedido.accion, pedido.parametros, true).then(setSim).catch((e) => setError((e as Error).message))
  }, [pedido])

  const simulada: Respuesta | null = sim?.modo === 'plan' ? sim : simTarea ? { ...simTarea, modo: 'simulacion' } : sim
  const paso = pasoDe(simulada, real, Boolean(pedido?.soloLee))
  useEffect(() => {
    const fin = pedido?.soloLee ? (simTarea && simTarea.estado !== 'corriendo' ? simTarea : null) : (real && real.estado !== 'corriendo' ? real : null)
    if (fin && avisado.current !== fin.id) { avisado.current = fin.id; alTerminar?.(fin) }
  }, [real, simTarea, pedido, alTerminar])

  const aplicar = async () => {
    if (!pedido) return
    setError('')
    try {
      const r = await orden(pedido.accion, pedido.parametros, false)
      if (r.modo !== 'plan') setRealId(r.id)
    } catch (e) {
      setError(e instanceof ErrorApi && e.estado === 428 ? 'La simulación venció o ya se usó: ciérrelo y vuelva a simular.' : (e as Error).message)
    }
  }

  const salidaSim = simulada && simulada.modo !== 'plan' ? simulada.salida ?? '' : ''
  const marcas = lineasDestacadas(real?.salida ?? salidaSim)
  const corriendo = paso === 'simulando' || paso === 'aplicando' || paso === 'leyendo'
  return (
    <Dialog open={Boolean(pedido)} onClose={corriendo ? undefined : alCerrar} fullWidth maxWidth="md" fullScreen={angosta}>
      <DialogTitle sx={{ fontSize: 16, fontWeight: 600, pb: 1 }}>{pedido?.titulo}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {simulada && (
          <Typography variant="caption" color="text.secondary" component="div" sx={{ fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>
            {lineaOrden(real?.orden ?? (simulada.modo === 'plan' ? simulada.orden : simulada.orden))}
          </Typography>
        )}
        {paso === 'simulando' && !error && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'text.secondary' }}><CircularProgress size={18} /><Typography variant="body2">Simulando: datafw dice qué haría, sin escribir nada…</Typography></Box>}
        {paso === 'leyendo' && !error && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'text.secondary' }}><CircularProgress size={18} /><Typography variant="body2">Leyendo…</Typography></Box>}
        {simulada?.modo === 'plan' && !real && <Alert severity="info">{simulada.plan}</Alert>}
        {paso === 'leer' && simulada?.modo !== 'plan' && <Alert severity="info">Esto haría. Nada se escribió todavía: léalo y, si es lo que quiere, aplíquelo.</Alert>}
        {paso === 'fallo_simulacion' && <Alert severity="error">La simulación terminó con error: abajo, lo que dijo datafw. No se aplica.</Alert>}
        {paso === 'aplicando' && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'text.secondary' }}><CircularProgress size={18} /><Typography variant="body2">Aplicando. Puede cerrar este aviso: sigue en Tareas.</Typography></Box>}
        {paso === 'hecho' && <Alert severity="success">Listo.{marcas.aviso ? ` datafw dejó ${marcas.aviso} avisos en su registro.` : ''}</Alert>}
        {paso === 'fallo' && <Alert severity="error">La orden terminó con error ({real?.codigo ?? 'sin código'}): abajo, lo último que dijo datafw.</Alert>}
        {(real?.salida || salidaSim) && <Registro texto={real?.salida ?? salidaSim} />}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: 'wrap' }}>
        <Button onClick={alCerrar} sx={{ minHeight: { xs: 44, sm: 36 } }}>{paso === 'aplicando' ? 'Seguir en segundo plano' : 'Cerrar'}</Button>
        {paso === 'leer' && !pedido?.soloLee && (
          <Button variant="contained" onClick={aplicar} sx={{ minHeight: { xs: 44, sm: 36 } }}>{pedido?.aplicar ?? 'Aplicar'}</Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
