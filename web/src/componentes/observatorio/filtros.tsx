/**
 * El botón «Filtros» del Observatorio (2026-11-10; fase 7 del plan de los filtros): abre el panel común de Tiqsi
 * (`FiltrosFacetados`) en una hoja flotante, como la lista de casos de la Mesa de Partes, y debajo de la barra deja una
 * sola línea tenue con cuántos quedan y lo puesto (nada de nubes de pastillas). Lo que se elige viaja en `&f=` y, con el
 * anfitrión, se guarda como consulta de la pantalla (`vista`). Lo puro está en facetasObservatorio.ts.
 */
import { useState } from 'react'
import { Box, Button, Link, Popover, Typography } from '@mui/material'
import TuneIcon from '@mui/icons-material/Tune'
import { FiltrosFacetados, distintos, filtrarFacetas, resumenFacetas, type Faceta, type Registro, type Seleccion } from '@qillqa/tiqsi'

export function BotonFiltros({ facetas, registros, seleccion, alCambiar, vista, titulo = 'Filtros' }: {
  facetas: Faceta[]
  registros: Registro[]
  seleccion: Seleccion
  alCambiar: (s: Seleccion) => void
  /** El nombre de la pantalla para las consultas guardadas (facetasObservatorio.ts, `VISTAS`). */
  vista: string
  titulo?: string
}) {
  const [ancla, setAncla] = useState<HTMLElement | null>(null)
  const [universo, setUniverso] = useState(false)
  const n = resumenFacetas(facetas, seleccion).length
  return (
    <>
      <Button variant="outlined" color="inherit" startIcon={<TuneIcon fontSize="small" />} onClick={(e) => setAncla(e.currentTarget)}
        aria-haspopup="dialog" sx={{ flexShrink: 0, borderRadius: 999, textTransform: 'none', borderColor: n ? 'primary.main' : 'divider', color: n ? 'primary.main' : 'text.secondary' }}>
        Filtros{n ? ` · ${n}` : ''}
      </Button>
      <Popover open={Boolean(ancla)} anchorEl={ancla} onClose={() => setAncla(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { p: 1.5, width: 400, maxWidth: 'calc(100vw - 24px)', maxHeight: 'min(78dvh, 720px)', overflow: 'auto', borderRadius: 3 } } }}>
        <Typography sx={{ fontWeight: 600, mb: 1 }}>{titulo}</Typography>
        <FiltrosFacetados facetas={facetas} registros={registros} seleccion={seleccion} alCambiar={alCambiar}
          universo={universo} alCambiarUniverso={setUniverso} vista={vista} />
      </Popover>
    </>
  )
}

/** «12 de 1468 variables · Categoría: Salud · Con datos de: Ayacucho» y «Quitar filtros», en una línea tenue. */
export function LineaFiltros({ facetas, registros, seleccion, alCambiar, objeto }: {
  facetas: Faceta[]; registros: Registro[]; seleccion: Seleccion; alCambiar: (s: Seleccion) => void
  /** El plural de lo que se cuenta («variables», «paquetes»). */
  objeto: string
}) {
  const puestos = resumenFacetas(facetas, seleccion)
  const total = distintos(registros)
  const quedan = puestos.length ? distintos(filtrarFacetas(registros, facetas, seleccion)) : total
  return (
    <Typography variant="body2" color="text.secondary" component="div" sx={{ minWidth: 0 }}>
      {puestos.length ? `${quedan} de ${total} ${objeto}` : `${total} ${objeto}`}
      {puestos.length > 0 && (
        <>
          <Box component="span" sx={{ opacity: 0.8 }}> · {puestos.map((p) => p.texto).join(' · ')}</Box>
          {' · '}<Link component="button" variant="body2" underline="hover" onClick={() => alCambiar({})} sx={{ verticalAlign: 'baseline' }}>Quitar filtros</Link>
        </>
      )}
    </Typography>
  )
}
