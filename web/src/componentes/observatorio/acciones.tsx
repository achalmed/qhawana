/**
 * Las ACCIONES de cada gráfico del Observatorio (rediseño del 2026-10-27): descargar los datos (CSV) y la imagen (PNG,
 * SVG), copiar la tabla (para pegarla en Word o Excel), la cita y el enlace, guardar la vista en «Mi colección»,
 * verla a pantalla completa e imprimir. Aprovecha los servicios del anfitrión cuando los hay (Qillqa: el aviso breve,
 * copiar con formato, guardar en la carpeta recordada); solo, usa lo del navegador.
 */
import { marcaDeImagen } from '@qillqa/tiqsi/rotulos'
import { useState, type ReactNode, type RefObject } from 'react'
import { Box, Button, Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined'
import OpenInFullOutlinedIcon from '@mui/icons-material/OpenInFullOutlined'
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import FormatQuoteOutlinedIcon from '@mui/icons-material/FormatQuoteOutlined'
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined'
import { servicio } from '@qillqa/tiqsi'
import { cifra } from './datos'
import { agregarAColeccion } from './coleccionGuardada'

// ── avisos ─────────────────────────────────────────────────────────────────

export const EVENTO_AVISO = 'qhawana:aviso'

/** Un aviso breve: el del anfitrión si lo tiene; si no, el de la página (escucha EVENTO_AVISO). */
export function avisarBreve(textoAviso: string) {
  const f = servicioSeguro<(t: string) => void>('avisos.breve')
  if (f) f(textoAviso)
  else window.dispatchEvent(new CustomEvent(EVENTO_AVISO, { detail: textoAviso }))
}

function servicioSeguro<F extends (...a: any[]) => any>(nombre: string): F | undefined {
  try {
    return servicio<F>(nombre)
  } catch {
    return undefined
  }
}

// ── archivos ───────────────────────────────────────────────────────────────

export const nombreArchivo = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'observatorio'

export async function guardarBlob(blob: Blob, nombre: string) {
  const guardar = servicioSeguro<(b: Blob, n: string) => Promise<unknown>>('descargas.guardar_en')
  if (guardar) {
    try {
      await guardar(blob, nombre)
      avisarBreve(`Descargado: ${nombre}`)
      return
    } catch {
      /* el navegador decide */
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Una tabla: encabezados y filas (lo que se descarga en CSV y se copia para Word o Excel). */
export interface Tabla {
  columnas: string[]
  filas: (string | number | null)[][]
}

const celdaCsv = (v: string | number | null) => {
  const s = v === null ? '' : typeof v === 'number' ? String(v) : v
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function descargarCsv(t: Tabla, nombre: string) {
  const texto = [t.columnas, ...t.filas].map((f) => f.map(celdaCsv).join(',')).join('\r\n')
  return guardarBlob(new Blob(['﻿', texto], { type: 'text/csv;charset=utf-8' }), `${nombreArchivo(nombre)}.csv`)
}

export async function copiarTabla(t: Tabla, dec: number) {
  const tsv = [t.columnas, ...t.filas].map((f) => f.map((v) => (v === null ? '' : typeof v === 'number' ? cifra(v, dec) : v)).join('\t')).join('\n')
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const html = `<table><thead><tr>${t.columnas.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.filas
    .map((f) => `<tr>${f.map((v) => `<td>${v === null ? '' : esc(typeof v === 'number' ? cifra(v, dec) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  const conFormato = servicioSeguro<(h: string, t: string) => Promise<unknown>>('copiar.texto_con_formato')
  try {
    if (conFormato) await conFormato(html, tsv)
    else if (window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([tsv], { type: 'text/plain' }) })])
    } else await navigator.clipboard.writeText(tsv)
    avisarBreve('Tabla copiada: péguela en Word o Excel.')
  } catch {
    avisarBreve('No se pudo copiar la tabla.')
  }
}

export async function copiarTexto(t: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(t)
    avisarBreve(aviso)
  } catch {
    avisarBreve('No se pudo copiar.')
  }
}

/** El gráfico como SVG autónomo, con su título arriba y la fuente abajo (lo que se descarga). */
export function svgConMarco(svg: SVGSVGElement, titulo: string, pie: string, fondo: string, tinta: string, tenue: string, letra: string): { texto: string; ancho: number; alto: number } {
  const ancho = Math.max(320, Math.round(svg.viewBox.baseVal?.width || svg.clientWidth))
  const altoG = Math.round(svg.viewBox.baseVal?.height || svg.clientHeight)
  const margen = 16
  const lineasTitulo = partir(titulo, Math.floor((ancho - 2 * margen) / 8.4))
  // La fuente entera, en APA, en los renglones que pida (2026-11-16: antes se cortaba en cuatro) y, debajo, la marca de
  // Qillqa a la derecha, pequeña y gris (la regla de la marca en lo que el sistema genera).
  const lineasPie = partir(pie, Math.floor((ancho - 2 * margen) / 6.2))
  const marca = marcaDeImagen()
  const arriba = margen + lineasTitulo.length * 20 + 6
  const alto = arriba + altoG + 10 + lineasPie.length * 15 + 16 + margen
  const interior = new XMLSerializer().serializeToString(svg).replace(/^<svg/, `<svg x="0" y="${arriba}"`)
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const texto = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="${esc(letra).replace(/"/g, "'")}">`
    + `<rect width="100%" height="100%" fill="${fondo}"/>`
    + lineasTitulo.map((l, i) => `<text x="${margen}" y="${margen + 15 + i * 20}" font-size="16" font-weight="700" fill="${tinta}">${esc(l)}</text>`).join('')
    + interior
    + lineasPie.map((l, i) => `<text x="${margen}" y="${arriba + altoG + 22 + i * 15}" font-size="11" fill="${tenue}">${esc(l)}</text>`).join('')
    + `<text x="${ancho - margen}" y="${arriba + altoG + 22 + lineasPie.length * 15 + 4}" font-size="10" text-anchor="end" fill="${tenue}">${esc(marca)}</text>`
    + '</svg>'
  return { texto, ancho, alto }
}

function partir(s: string, n: number): string[] {
  const out: string[] = []
  let linea = ''
  for (const w of s.split(/\s+/)) {
    if ((linea + ' ' + w).trim().length > n && linea) {
      out.push(linea)
      linea = w
    } else linea = (linea + ' ' + w).trim()
  }
  if (linea) out.push(linea)
  return out
}

export async function descargarImagen(svg: SVGSVGElement | null, formato: 'png' | 'svg', titulo: string, pie: string, colores: { fondo: string; tinta: string; tenue: string; letra: string }) {
  if (!svg) return
  const { texto, ancho, alto } = svgConMarco(svg, titulo, pie, colores.fondo, colores.tinta, colores.tenue, colores.letra)
  const nombre = `${nombreArchivo(titulo)}.${formato}`
  if (formato === 'svg') return guardarBlob(new Blob([texto], { type: 'image/svg+xml' }), nombre)
  const img = new Image()
  const url = URL.createObjectURL(new Blob([texto], { type: 'image/svg+xml' }))
  await new Promise<void>((ok, mal) => {
    img.onload = () => ok()
    img.onerror = () => mal(new Error('imagen'))
    img.src = url
  })
  const k = 2
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * k
  lienzo.height = alto * k
  const ctx = lienzo.getContext('2d')!
  ctx.scale(k, k)
  ctx.drawImage(img, 0, 0)
  URL.revokeObjectURL(url)
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/png'))
  if (blob) await guardarBlob(blob, nombre)
}

// ── la barra de acciones ───────────────────────────────────────────────────

export interface PropsAcciones {
  svgRef: RefObject<SVGSVGElement>
  titulo: string
  /** La fuente y el periodo, para el pie de la imagen y la cita. */
  pie: string
  cita: string
  tabla: Tabla
  dec: number
  colores: { fondo: string; tinta: string; tenue: string; letra: string }
  alAmpliar?: () => void
  /** La consulta de la dirección que reproduce esta vista (para Mi colección). */
  consulta: string
  extra?: ReactNode
}

export function BarraAcciones({ svgRef, titulo, pie, cita, tabla, dec, colores, alAmpliar, consulta, extra }: PropsAcciones) {
  const [descargar, setDescargar] = useState<HTMLElement | null>(null)
  const [copiar, setCopiar] = useState<HTMLElement | null>(null)
  const cerrar = () => {
    setDescargar(null)
    setCopiar(null)
  }
  const item = (icono: ReactNode, etiqueta: string, alPulsar: () => unknown, ayuda?: string) => (
    <MenuItem onClick={() => { cerrar(); void alPulsar() }}>
      <ListItemIcon>{icono}</ListItemIcon>
      <ListItemText primary={etiqueta} secondary={ayuda} />
    </MenuItem>
  )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap', '@media print': { display: 'none' } }}>
      {extra}
      <Button size="small" variant="outlined" color="inherit" startIcon={<DownloadOutlinedIcon />} onClick={(e) => setDescargar(e.currentTarget)}
        sx={{ borderColor: 'divider', color: 'text.secondary' }}>Descargar</Button>
      <Button size="small" variant="outlined" color="inherit" startIcon={<ContentCopyOutlinedIcon />} onClick={(e) => setCopiar(e.currentTarget)}
        sx={{ borderColor: 'divider', color: 'text.secondary' }}>Copiar</Button>
      <Tooltip title="Guardar en Mi colección">
        <IconButton size="small" onClick={() => { agregarAColeccion(titulo, consulta).then(avisarBreve, (e) => avisarBreve(e instanceof Error ? e.message : 'No se pudo guardar.')) }} aria-label="Guardar en Mi colección"><BookmarkAddOutlinedIcon fontSize="small" /></IconButton>
      </Tooltip>
      {alAmpliar && (
        <Tooltip title="Pantalla completa">
          <IconButton size="small" onClick={alAmpliar} aria-label="Pantalla completa"><OpenInFullOutlinedIcon fontSize="small" /></IconButton>
        </Tooltip>
      )}
      <Tooltip title="Imprimir">
        <IconButton size="small" onClick={() => window.print()} aria-label="Imprimir"><PrintOutlinedIcon fontSize="small" /></IconButton>
      </Tooltip>
      <Menu anchorEl={descargar} open={!!descargar} onClose={cerrar}>
        {item(<TableChartOutlinedIcon fontSize="small" />, 'Datos (CSV)', () => descargarCsv(tabla, titulo), 'Para Excel, R, Stata o Python')}
        {item(<ImageOutlinedIcon fontSize="small" />, 'Imagen (PNG)', () => descargarImagen(svgRef.current, 'png', titulo, pie, colores), 'Con título y fuente')}
        {item(<ImageOutlinedIcon fontSize="small" />, 'Imagen vectorial (SVG)', () => descargarImagen(svgRef.current, 'svg', titulo, pie, colores), 'Para editar o imprimir en grande')}
      </Menu>
      <Menu anchorEl={copiar} open={!!copiar} onClose={cerrar}>
        {item(<TableChartOutlinedIcon fontSize="small" />, 'La tabla', () => copiarTabla(tabla, dec), 'Se pega en Word o Excel')}
        {item(<FormatQuoteOutlinedIcon fontSize="small" />, 'La cita', () => copiarTexto(cita, 'Cita copiada.'), 'Fuente original y esta consulta')}
        <Divider />
        {item(<LinkOutlinedIcon fontSize="small" />, 'El enlace', () => copiarTexto(window.location.href, 'Enlace copiado: abre esta misma vista.'))}
      </Menu>
    </Box>
  )
}
