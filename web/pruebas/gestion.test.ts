/** Lo puro de la pantalla de gestión de datafw (2026-11-17): fechas, cifras, códigos de serie y el paso de una orden. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuantos, diasDesde, entero, fecha, hace, lineaOrden, lineasDestacadas, pasoDe, peso, seccionDe, serieValida, seriesDe, type Respuesta, type Tarea } from '../src/componentes/observatorio/gestion.ts'

test('las fechas se leen en español, con su hora si la tienen', () => {
  assert.equal(fecha('2026-10-26T22:31:38'), '26 oct 2026, 22:31')
  assert.equal(fecha('2026-09-02'), '2 set 2026')
  assert.equal(fecha(null), 'nunca')
  const hoy = new Date('2026-11-17T12:00:00')
  assert.equal(diasDesde('2026-11-16', hoy), 1)
  assert.equal(hace('2026-11-17T08:00:00', hoy), 'hoy')
  assert.equal(hace('2026-10-26T22:31:38', hoy), 'hace 21 días')
})

test('cifras y pesos como se leen', () => {
  assert.equal(entero(27015), '27 015')
  assert.equal(entero(null), '—')
  assert.equal(peso(4926), '4,8 KB')
  assert.equal(peso(178462720), '170 MB')
  assert.equal(peso(512), '512 B')
  assert.equal(cuantos(1, 'indicador', 'indicadores'), '1 indicador')
  assert.equal(cuantos(1200, 'tabla', 'tablas'), '1\u202f200 tablas')
})

test('los códigos del BCRP se limpian y se validan', () => {
  assert.deepEqual(seriesDe(' pn01207pm, PD04638PD;PN01207PM '), ['PN01207PM', 'PD04638PD'])
  assert.ok(serieValida('PM04860AA'))
  assert.ok(!serieValida('PM04860') && !serieValida('rm -rf'))
})

test('una sección desconocida es Fuentes', () => {
  assert.equal(seccionDe('calidad'), 'calidad')
  assert.equal(seccionDe('otra'), 'fuentes')
  assert.equal(seccionDe(null), 'fuentes')
})

const t = (estado: Tarea['estado']): Tarea => ({ id: 'x', tipo: 'a', titulo: 'a', orden: [], escribe: true, simula: false, estado, inicio: '' })
const sim = (estado: Tarea['estado']): Respuesta => ({ ...t(estado), simula: true, modo: 'simulacion' })

test('el paso de una orden: simular, leer, aplicar', () => {
  assert.equal(pasoDe(null, null, false), 'simulando')
  assert.equal(pasoDe(sim('corriendo'), null, false), 'simulando')
  assert.equal(pasoDe(sim('listo'), null, false), 'leer')
  assert.equal(pasoDe(sim('error'), null, false), 'fallo_simulacion')
  assert.equal(pasoDe({ modo: 'plan', titulo: '', plan: 'p', orden: [], autoriza: 'h', estado: 'listo', simula: true }, null, false), 'leer')
  assert.equal(pasoDe(sim('listo'), t('corriendo'), false), 'aplicando')
  assert.equal(pasoDe(sim('listo'), t('listo'), false), 'hecho')
  assert.equal(pasoDe(sim('listo'), t('error'), false), 'fallo')
  assert.equal(pasoDe(sim('corriendo'), null, true), 'leyendo')
  assert.equal(pasoDe(sim('listo'), null, true), 'leido')
})

test('la línea de la orden se lee como en una terminal', () => {
  assert.equal(lineaOrden(['/home/x/anaconda3/bin/python3', 'connectors/bcrp/main.py', 'descargar', '--series', 'PN01207PM', '-d']),
    'python3 connectors/bcrp/main.py descargar --series PN01207PM -d')
  assert.equal(lineaOrden(['bash', 'tools/actualizar.sh', '--dry-run']), 'bash tools/actualizar.sh --dry-run')
  assert.equal(lineaOrden(['python3', 'a', 'con espacio']), "python3 a 'con espacio'")
})

test('se cuentan los errores y avisos del registro', () => {
  assert.deepEqual(lineasDestacadas('[OK       ] a\n[ERROR    ] b\nTraceback (most recent call last):\n[AVISO    ] c'), { error: 2, aviso: 1 })
  // El resumen de la fase 02 no es un aviso.
  assert.deepEqual(lineasDestacadas('[✓] x.json  (1 tabla(s), 0 aviso(s))\nAuditados: 1 | con avisos: 0'), { error: 0, aviso: 0 })
})
