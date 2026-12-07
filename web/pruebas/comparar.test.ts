// Comparar y lo que datafw une al exportar (datafw §8.30, 6; §8.31, 7; §8.33). Los casos, los de datafw
// `tests/test_observatorio_comparar.py` y `tests/test_observatorio_unir.py`. `npm run web:pruebas` (node --test).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lecturaRelacion, nombreEn } from '../src/componentes/observatorio/comparar.ts'
import { buscarVariables, citaApa, consultaApa, curvaDe, indDe, leerConsulta, otrasPublicaciones, ponerAlDia, publicada, type DatosTema, type Indice, type Variable } from '../src/componentes/observatorio/datos.ts'
import { registroDeVariable, territoriosPorPaquete } from '../src/componentes/observatorio/facetasObservatorio.ts'
import { elegirDimensiones } from '../src/componentes/observatorio/territorio.ts'
import { territoriosDe } from '../src/componentes/observatorio/catalogo.ts'

test('con |r| menor de 0,4 no se dice una dirección', () => {
  assert.equal(lecturaRelacion(-0.07, 25), 'Correlación débil (r = -0.07, 25 departamentos): las dos cifras apenas se mueven juntas.')
  assert.equal(lecturaRelacion(0.39, 25), 'Correlación débil (r = 0.39, 25 departamentos): las dos cifras apenas se mueven juntas.')
  assert.equal(lecturaRelacion(0.4, 24), 'Correlación moderada positiva (r = 0.40, 24 departamentos): donde una es mayor, la otra también tiende a serlo.')
  assert.equal(lecturaRelacion(-0.85, 24), 'Correlación fuerte negativa (r = -0.85, 24 departamentos): donde una es mayor, la otra tiende a ser menor.')
})

test('el título de cada gráfico dice cuándo la serie es la del Perú', () => {
  assert.equal(nombreEn('Inflación', '00', '05', 'Perú'), 'Inflación (Perú)')
  assert.equal(nombreEn('Anemia', '05', '05', 'Ayacucho'), 'Anemia')
})

const GASTO: Variable = {
  k: 'a', n: 'Gasto', u: 'S/', t: 'fiscal', e: 'regional', i: 'MEF', d: 1, nat: '', tipo: 'dato', f: 'anual', per: ['2009', '2024'],
  r: [['00', 'z', '2024', 5, [1, 5], 'historico'], ['05', 'y', '2024', 2, [1, 2]]],
  tambien: [{ k: 'b', e: 'historico', n: 'Devengado', u: 'soles', t: 'fiscal', i: 'MEF', per: ['2009', '2024'], r: [['00', 'z'], ['x-urbana', 'w']] }],
}
const INDICE: Indice = {
  generado: '2026-11-23', temas: [{ k: 'fiscal', n: 'Presupuesto', d: '', nv: 1, ni: 2, fuentes: [], dest: [], antes: ['Gasto público'] }],
  territorios: [{ k: '00', n: 'Perú', g: 'pais' }, { k: '05', n: 'Ayacucho', g: 'departamento' },
    { k: 'x-urbano', n: 'Perú urbano', g: 'area', alias: [{ k: 'x-urbana', n: 'Urbana' }, { k: 'x-urbano', n: 'Urbano' }] }],
  fuentes: [], estudios: {
    regional: { titulo: 'Regional', resumen: '', fecha: '2025-01-01', version: 'v1' }, historico: { titulo: 'Histórico', resumen: '', fecha: '2026-01-01', version: 'v9' },
  },
  variables: [GASTO], resumen: { variables: 1, indicadores: 2, estudios: 2, fuentes: 1 },
}
const DATOS: DatosTema = { tema: 'fiscal', textos: ['MEF. Serie larga', 'MEF. Por departamento'], ind: {
  historico: { z: { c: { '': [['2009', 1], ['2024', 5]] }, m: { fuente: 0 }, ti: 'dato', pe: '', am: '' } },
  regional: { y: { c: { '': [['2023', 1], ['2024', 2]] }, m: { fuente: 1 }, ti: 'dato', pe: '', am: '' } } } }

test('una variable unida lee y cita el paquete de cada territorio', () => {
  assert.deepEqual(curvaDe(indDe(DATOS, GASTO, '00'))[0], ['2009', 1])
  assert.deepEqual(curvaDe(indDe(DATOS, GASTO, '05'))[0], ['2023', 1])
  assert.match(citaApa(INDICE, DATOS, GASTO, '00'), /2026.*Serie larga/)
  assert.match(citaApa(INDICE, DATOS, GASTO, '05'), /2025.*Por departamento/)
  assert.match(consultaApa(INDICE, GASTO, 'x'), /historico@v9/)
  assert.match(consultaApa(INDICE, GASTO, 'x', ['', ''], '05'), /regional@v1/)
})

test('una regla por estudio y nombre halla la variable por cualquiera de sus publicaciones', () => {
  assert.ok(publicada(GASTO, 'regional', (n) => n === 'Gasto') && publicada(GASTO, 'historico', (n) => n === 'Devengado') && publicada(GASTO, 'historico'))
  assert.ok(!publicada(GASTO, 'historico', (n) => n === 'Gasto') && !publicada(GASTO, 'otro'))
  const deps = Array.from({ length: 16 }, (_x, i): [string, string, string, number, number[]] => [String(i + 1).padStart(2, '0'), `i${i}`, '2024', 1, []])
  const v: Variable = { ...GASTO, r: deps, tambien: [{ ...GASTO.tambien![0], e: 'gasto-territorial-meta', n: 'Devengado por habitante' }] }
  assert.deepEqual(elegirDimensiones({ ...INDICE, variables: [v] }).map((x) => x.v.k), ['a'])
})

test('la consulta entiende la ciudad', () => {
  const ts: Indice['territorios'] = [{ k: '05', n: 'Ayacucho', g: 'departamento' }, { k: 'c-ayacucho', n: 'Ayacucho (ciudad)', g: 'ciudad' }, { k: 'c-abancay', n: 'Abancay (ciudad)', g: 'ciudad' }]
  const de = (q: string) => { const r = leerConsulta(q, ts); return [r.territorio?.k, r.palabras] }
  assert.deepEqual(de('desempleo Abancay'), ['c-abancay', ['desempleo']])
  assert.deepEqual(de('desempleo en la ciudad de Ayacucho'), ['c-ayacucho', ['desempleo']])
  assert.deepEqual(de('desempleo ayacucho'), ['05', ['desempleo']])
})

test('Explorar lee como territorio el lugar que ninguna variable lleva en el nombre', () => {
  const r = buscarVariables(INDICE, 'gasto ayacucho')
  assert.deepEqual([r.variables.map((v) => v.k), r.lugar], [['a'], '05'])
  assert.deepEqual(buscarVariables(INDICE, 'gasto'), { variables: [GASTO] })
  assert.deepEqual(buscarVariables(INDICE, 'anemia ayacucho').variables, [])
  const ipc = { ...GASTO, k: 'i', n: 'IPC de Ayacucho' }
  assert.deepEqual(buscarVariables({ ...INDICE, variables: [GASTO, ipc] }, 'ipc ayacucho'), { variables: [ipc] })   // lo lleva en el nombre
})

test('sin nada en los nombres, el buscador mira la unidad, la institución y el paquete (datafw §8.38)', () => {
  // lo que hacía el diccionario antes de juntarse con Explorar: «soles», «MEF», el paquete
  assert.deepEqual(buscarVariables(INDICE, 'MEF').variables.map((v) => v.k), ['a'])
  assert.deepEqual(buscarVariables(INDICE, 'regional').variables.map((v) => v.k), ['a'])
  assert.deepEqual(buscarVariables(INDICE, 'soles').variables.map((v) => v.k), ['a'])   // la unidad de una publicación unida
  // y no se entromete: lo que casa por nombre manda y nada inventado casa
  assert.deepEqual(buscarVariables(INDICE, 'gasto').variables.map((v) => v.k), ['a'])
  assert.deepEqual(buscarVariables(INDICE, 'no existe nada así').variables, [])
})

test('el catálogo y los filtros cuentan la unida en cada paquete que la publica', () => {
  assert.deepEqual([...territoriosDe(INDICE, 'historico')], ['00', 'x-urbana'])
  assert.deepEqual([...territoriosPorPaquete(INDICE).keys()], ['regional', 'historico'])
  const r = registroDeVariable(INDICE, GASTO, '00')
  assert.deepEqual(r.paquete, ['Regional', 'Histórico']); assert.equal(r.duplicada, 'En más de un paquete')
})

test('un enlace o una vista guardada con claves de antes abre lo mismo', () => {
  const al = (q: string) => ponerAlDia(new URLSearchParams(q), INDICE)
  assert.equal(al('vista=variable&v=b&t=x-urbana,00')?.toString(), 'vista=variable&v=a&t=x-urbano%2C00')
  // una cifra suelta de un territorio abre la variable en ese territorio; con uno pedido, en el pedido
  const suelta = { k: 's', e: 'regional', n: 'Gasto, 2023 — departamento de Ayacucho', u: 'S/', t: 'fiscal', i: 'MEF', p: '2023', r: [['05', 's']] as [string, string][] }
  const conSueltas = { ...INDICE, variables: [{ ...GASTO, tambien: [...GASTO.tambien!, suelta, { ...suelta, k: 's2', n: 'Gasto, 2023 — ciudad' }] }] }
  assert.equal(ponerAlDia(new URLSearchParams('vista=variable&v=s'), conSueltas)?.toString(), 'vista=variable&v=a&t=05')
  assert.equal(ponerAlDia(new URLSearchParams('vista=variable&v=s&t=00'), conSueltas)?.get('t'), '00')
  assert.deepEqual(otrasPublicaciones(conSueltas.variables[0]).map((x) => [x.k, x.mas]), [['b', 0], ['s', 1]])
  assert.equal(al('vista=comparar&vs=a,b')?.get('vs'), 'a')
  const f = al(`vista=explorar&f=${encodeURIComponent(JSON.stringify({ tema: { valores: ['Gasto público'] }, territorio: { valores: ['Urbano', 'Urbana', 'Perú'] } }))}`)
  assert.deepEqual(JSON.parse(f!.get('f')!), { tema: { valores: ['Presupuesto'] }, territorio: { valores: ['Perú urbano', 'Perú'] } })
  // Las vistas que se juntaron el 2026-11-24: lo guardado y lo enlazado abre donde ahora vive (datafw §8.37)
  assert.equal(al('vista=territorios&t=05')?.toString(), 'vista=territorial&t=05&sec=cifras')
  assert.equal(al('vista=laboratorio&sec=mapa&v=a')?.toString(), 'vista=territorial&sec=mapa&v=a')
  assert.equal(al('vista=laboratorio&sec=series&v=a'), null)                  // las demás mesas siguen en su sitio
  assert.equal(al('vista=datos&sec=diccionario&q=soles')?.toString(), 'vista=explorar&q=soles')
  // la sección «Datos» se juntó con «Gestión de datos» (§8.46)
  assert.equal(al('vista=datos&sec=catalogo')?.toString(), 'vista=gestion&sec=paquetes')
  assert.equal(al('vista=datos&sec=definiciones')?.toString(), 'vista=gestion&sec=definiciones')
  assert.equal(al('vista=datos&sec=calidad')?.toString(), 'vista=gestion&sec=calidad&de=publicado')
  assert.equal(al('vista=tema&tema=fiscal')?.toString(), 'vista=explorar&tema=fiscal')
  assert.equal(al('vista=metodo')?.toString(), 'vista=fuentes')
  assert.equal(al('vista=explorar&tema=fiscal'), null)                        // lo de hoy no se toca
  assert.equal(al('vista=variable&v=a&t=05,00'), null)                        // lo de hoy no se toca
  assert.equal(al('vista=explorar&f=%7B'), null)
})

test('se halla por el nombre de una publicación unida, después de las que lo llevan en el suyo', () => {
  const otra = { ...GASTO, k: 'z', n: 'Gasto girado', tambien: [{ ...GASTO.tambien![0], k: 'z2', n: 'Monto abierto' }] }
  assert.deepEqual(buscarVariables({ ...INDICE, variables: [GASTO, otra] }, 'abierto').variables, [otra])
  assert.deepEqual(buscarVariables({ ...INDICE, variables: [otra] }, 'girado abierto').variables, [])   // un nombre a la vez
})
