// Pruebas de los filtros del Observatorio con el panel común de Tiqsi y de Mi colección como consultas guardadas
// (2026-11-10, fase 7 del plan de los filtros). Desde la raíz: npm run web:pruebas
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FACETAS_GASTO, cambiosDeSeleccion, facetasPaquetes, facetasVariables, registroDeFuncion, registroDePaquete, registroDeVariable,
  seleccionAUrl, seleccionDe, seleccionDeUrl, territoriosPorPaquete,
} from '../src/componentes/observatorio/facetasObservatorio.ts'
import { aSeleccion, deConsultas, faltanEnServidor, type Guardado } from '../src/componentes/observatorio/coleccion.ts'
import type { Indice, Variable } from '../src/componentes/observatorio/datos.ts'
import type { Faceta } from '@qillqa/tiqsi'
import { existsSync } from 'node:fs'

const v = (k: string, extra: Partial<Variable>): Variable => ({ k, n: k, u: '%', t: 'salud', e: 'endes', i: 'INEI', d: 1, nat: '', tipo: 'dato', f: 'anual', r: [], ...extra })

const INDICE: Indice = {
  generado: '2026-11-10',
  temas: [
    { k: 'salud', n: 'Salud', d: '', nv: 2, ni: 3, fuentes: ['INEI'], dest: [] },
    { k: 'fiscal', n: 'Presupuesto y gasto', d: '', nv: 1, ni: 2, fuentes: ['MEF'], dest: [] },
  ],
  territorios: [
    { k: '00', n: 'Perú', g: 'pais' }, { k: '05', n: 'Ayacucho', g: 'departamento' }, { k: '08', n: 'Cusco', g: 'departamento' },
    { k: 'x-peru-urbano', n: 'Perú urbano', g: 'area' },
  ],
  fuentes: [],
  estudios: {
    endes: { titulo: 'ENDES', resumen: '', fecha: '', version: '3', i: ['INEI'], temas: ['salud'], nv: 2, fre: ['anual'], per: ['2000', '2025'] },
    siaf: { titulo: 'Ejecución presupuestal', resumen: '', fecha: '', version: '1', i: ['MEF'], temas: ['fiscal'], nv: 1, fre: ['anual', 'mensual'], per: ['2012', '2026-09'] },
  },
  variables: [
    v('anemia', { r: [['00', 'a0', '2025', 43.4, []], ['05', 'a5', '2025', 50.1, []]], per: ['2000', '2025'], fal: 3 }),
    v('agua', { u: '% de hogares', tipo: 'estimacion', f: '', r: [['08', 'g8', '2024', 0, []]], per: ['2010', '2024'], dup: 'g1' }),
    v('pim', { t: 'fiscal', e: 'siaf', i: 'MEF', u: 'millones de S/', r: [['00', 'p0', '2026', 250000, []], ['05', 'p5', '2026', 4000, []], ['08', 'p8', '2026', 6000, []]], per: ['2012', '2026-09'], cam: [1, 0, 0, 1, 0] }),
    v('victimas', { t: 'salud', r: [['x-peru-urbano', 'u', '2024', 22.5, []]] }),
    v('ipc', { t: 'fiscal', e: 'siaf', i: 'BCRP', ic: 'Banco Central de Reserva del Perú', u: 'índice', f: 'mensual',
               ofi: ['Banco Central de Reserva del Perú', 'Precios', 'Inflación'], oo: 1,
               r: [['00', 'i0', '2026-08', 142.5, []]] }),
  ],
  ordenes: [
    { ruta: ['Instituto Nacional de Estadística e Informática', 'Microdatos', 'ENDES'], nv: 2 },
    { ruta: ['Banco Central de Reserva del Perú', 'Precios', 'Inflación'], nv: 1 },
  ],
  resumen: { variables: 5, indicadores: 8, estudios: 2, fuentes: 2 },
}

// El motor común de Tiqsi, el de verdad (web/src/facetas.ts), junto a esta carpeta (~/Documents/tiqsi) o un nivel más arriba
// (desde un árbol de trabajo en ~/Documents/.worktrees). Sin él, las pruebas que lo usan se saltan.
const RUTA_MOTOR = ['../../../tiqsi/web/src/facetas.ts', '../../../../tiqsi/web/src/facetas.ts'].map((r) => new URL(r, import.meta.url)).find((u) => existsSync(u))
type Sel = Record<string, { valores?: string[]; min?: number | null; max?: number | null; sinDato?: boolean }>
type Motor = {
  filtrar: (rs: Record<string, unknown>[], fs: Faceta[], s: Sel) => Record<string, unknown>[]
  opciones: (rs: Record<string, unknown>[], fs: Faceta[], s: Sel, f: Faceta) => { valor: string; cuenta: number }[]
}
const motor: Motor | null = RUTA_MOTOR ? await import(RUTA_MOTOR.href) : null
const sinMotor = motor ? false : 'sin el motor de Tiqsi junto a qhawana'

test('cada variable como registro: categoría, fuente, territorios en lista, periodo y la cifra que se muestra', () => {
  const r = registroDeVariable(INDICE, INDICE.variables[0], '05')
  assert.deepEqual(
    { tema: r.tema, fuente: r.fuente, frecuencia: r.frecuencia, territorio: r.territorio, primer: r.primer, ultimo: r.ultimo, valor: r.valor, faltantes: r.faltantes },
    { tema: 'Salud', fuente: 'INEI', frecuencia: 'Anual', territorio: ['Perú', 'Ayacucho'], primer: 2000, ultimo: 2025, valor: 50.1, faltantes: 'Con periodos faltantes' },
  )
  // Sin dato del territorio, la del Perú; sin Perú, el corte nacional (valorIndice); un 0 es un dato y no «sin dato».
  assert.equal(registroDeVariable(INDICE, INDICE.variables[0], '08').valor, 43.4)
  assert.equal(registroDeVariable(INDICE, INDICE.variables[3], '05').valor, 22.5)
  // La institución con su nombre canónico y la rama con que ella la publica (datafw §8.36).
  const ipc = registroDeVariable(INDICE, INDICE.variables[4], '00')
  assert.equal(ipc.fuente, 'Banco Central de Reserva del Perú')
  assert.equal(ipc.sistema, 'Precios')
  assert.equal(ipc.rama, 'Precios › Inflación')
  // Lo que no trae ruta no se inventa una.
  assert.equal(registroDeVariable(INDICE, INDICE.variables[0], '05').rama, 'Sin orden declarado en la fuente')
  const agua = registroDeVariable(INDICE, INDICE.variables[1], '08')
  assert.equal(agua.valor, 0)
  assert.equal(agua.frecuencia, '', 'sin frecuencia declarada: (sin dato), no se inventa')
  assert.equal(agua.tipo, 'Estimación')
  // El periodo «2026-09» cuenta como 2026.
  assert.equal(registroDeVariable(INDICE, INDICE.variables[2], '00').ultimo, 2026)
})

test('las facetas de las variables: Explorar y el diccionario (este suma paquete y calidad)', () => {
  const ex = facetasVariables(INDICE, '05').map((f) => f.clave)
  assert.deepEqual(ex, ['tema', 'fuente', 'sistema', 'rama', 'frecuencia', 'unidad', 'tipo', 'territorio', 'primer', 'ultimo', 'valor'])
  const dic = facetasVariables(INDICE, '05', true).map((f) => f.clave)
  for (const k of ['paquete', 'faltantes', 'duplicada', 'cambios']) assert.ok(dic.includes(k), k)
  const valor = facetasVariables(INDICE, '05').find((f) => f.clave === 'valor')!
  assert.equal(valor.tipo, 'rango')
  assert.match(valor.etiqueta, /Ayacucho/)
  // Los territorios y las categorías, en el orden del índice (Perú primero), no alfabético.
  assert.deepEqual(facetasVariables(INDICE, '00').find((f) => f.clave === 'territorio')!.orden, ['Perú', 'Ayacucho', 'Cusco', 'Perú urbano'])
  // El orden de la fuente: las ramas en el orden del índice (el de cada portal), y en cascada bajo la institución.
  const sistema = facetasVariables(INDICE, '00').find((f) => f.clave === 'sistema')!
  assert.deepEqual(sistema.orden, ['Microdatos', 'Precios', 'Sin orden declarado en la fuente'])
  assert.equal(sistema.padre, 'fuente')
  assert.equal(facetasVariables(INDICE, '00').find((f) => f.clave === 'rama')!.padre, 'sistema')
})

test('O dentro de un filtro, Y entre filtros, rangos de años y de cifra, con el motor de Tiqsi', { skip: sinMotor }, () => {
  const rs = INDICE.variables.map((x) => registroDeVariable(INDICE, x, '05'))
  const fs = facetasVariables(INDICE, '05')
  const ids = (s: Sel) => motor!.filtrar(rs, fs, s).map((r) => r.id)
  assert.deepEqual(ids({ territorio: { valores: ['Ayacucho', 'Cusco'] } }), ['anemia', 'agua', 'pim'])
  assert.deepEqual(ids({ territorio: { valores: ['Ayacucho', 'Cusco'] }, tema: { valores: ['Salud'] } }), ['anemia', 'agua'])
  assert.deepEqual(ids({ ultimo: { min: 2025 } }), ['anemia', 'pim'], 'actualizadas desde 2025')
  assert.deepEqual(ids({ primer: { max: 2005 } }), ['anemia'], 'empiezan a más tardar en 2005')
  assert.deepEqual(ids({ valor: { max: 30 } }), ['agua', 'victimas'], 'el 0 entra en «hasta 30»')
  assert.deepEqual(ids({ frecuencia: { valores: [''] } }), ['agua'], 'la opción «(sin dato)»')
  // Los conteos dependen de los DEMÁS filtros y no del propio: con Salud elegida, los territorios cuentan solo lo de Salud,
  // y las categorías siguen contando todo (elegir una no hace desaparecer la otra).
  const sel: Sel = { tema: { valores: ['Salud'] } }
  const cuenta = (clave: string) => Object.fromEntries(motor!.opciones(rs, fs, sel, fs.find((f) => f.clave === clave)!).map((o) => [o.valor, o.cuenta]))
  assert.deepEqual(cuenta('territorio'), { 'Perú': 1, Ayacucho: 1, Cusco: 1, 'Perú urbano': 1 })
  assert.deepEqual(cuenta('tema'), { Salud: 3, 'Presupuesto y gasto': 2 })
})

test('los paquetes: instituciones, temas, territorios y frecuencias como listas', () => {
  const terrs = territoriosPorPaquete(INDICE)
  assert.deepEqual([...terrs.get('siaf')!].sort(), ['00', '05', '08'])
  const r = registroDePaquete(INDICE, 'siaf', INDICE.estudios.siaf, terrs.get('siaf'))
  assert.deepEqual({ institucion: r.institucion, tema: r.tema, territorio: r.territorio, frecuencia: r.frecuencia, primer: r.primer, ultimo: r.ultimo, variables: r.variables },
    { institucion: ['MEF'], tema: ['Presupuesto y gasto'], territorio: ['Perú', 'Ayacucho', 'Cusco'], frecuencia: ['Anual', 'Mensual'], primer: 2012, ultimo: 2026, variables: 1 })
  assert.deepEqual(facetasPaquetes(INDICE).map((f) => f.clave), ['institucion', 'tema', 'frecuencia', 'variables', 'territorio', 'primer', 'ultimo'])
})

test('el gasto por función: función, devengado y avance (sin dato no es cero)', () => {
  const r = registroDeFuncion({ k: 'f1', n: 'Educación', dev: 1200.5, avance: null })
  assert.deepEqual(r, { id: 'f1', funcion: 'Educación', devengado: 1200.5, avance: null })
  if (motor) {
    assert.equal(motor.filtrar([r], FACETAS_GASTO, { avance: { min: 0 } }).length, 0)
    assert.equal(motor.filtrar([r], FACETAS_GASTO, { avance: { min: 0, sinDato: true } }).length, 1)
  }
  assert.deepEqual(FACETAS_GASTO.map((f) => f.clave), ['funcion', 'devengado', 'avance'])
})

test('la selección viaja en &f= y los enlaces de antes siguen abriendo lo mismo', () => {
  const sel = { tema: { valores: ['Salud', 'Presupuesto y gasto'] }, ultimo: { min: 2024 } }
  assert.deepEqual(seleccionDeUrl(seleccionAUrl(sel)!), sel)
  assert.equal(seleccionAUrl({}), undefined, 'sin filtros, el parámetro se quita')
  assert.equal(seleccionDeUrl('{roto'), null)
  assert.equal(seleccionDeUrl('[1]'), null)
  // Explorar: &tema=salud → la categoría Salud.
  assert.deepEqual(seleccionDe('explorar', new URLSearchParams('tema=salud'), INDICE, '00'), { tema: { valores: ['Salud'] } })
  // Diccionario: &t=, &u=, &tipo=, &i=.
  assert.deepEqual(seleccionDe('diccionario', new URLSearchParams('t=fiscal&u=%25&tipo=estimacion&i=INEI'), INDICE, '00'),
    { tema: { valores: ['Presupuesto y gasto'] }, unidad: { valores: ['%'] }, tipo: { valores: ['Estimación'] }, fuente: { valores: ['INEI'] } })
  // Paquetes: «con datos de 2015» = empieza a más tardar en 2015 y termina desde 2015; &terr=1, el territorio de trabajo.
  assert.deepEqual(seleccionDe('paquetes', new URLSearchParams('anio=2015&terr=1&i=MEF'), INDICE, '05'),
    { institucion: { valores: ['MEF'] }, territorio: { valores: ['Ayacucho'] }, primer: { max: 2015 }, ultimo: { min: 2015 } })
  // Con &f=, manda &f= (los viejos se ignoran) y al cambiar se quitan.
  assert.deepEqual(seleccionDe('explorar', new URLSearchParams(`tema=salud&f=${encodeURIComponent('{"fuente":{"valores":["MEF"]}}')}`), INDICE, '00'), { fuente: { valores: ['MEF'] } })
  assert.deepEqual(cambiosDeSeleccion('diccionario', {}), { f: undefined, t: undefined, u: undefined, tipo: undefined, i: undefined })
})

test('Mi colección como consultas guardadas: ida y vuelta, orden y lo que falta subir', () => {
  const g: Guardado = { id: '1', titulo: 'Anemia en Ayacucho', consulta: 'vista=variable&v=anemia&t=05,00', fecha: '2026-10-30' }
  const sel = aSeleccion(g, 2)
  // Solo claves de una elección (lo que acepta limpiar_seleccion del anfitrión).
  for (const e of Object.values(sel)) for (const k of Object.keys(e)) assert.ok(['valores', 'min', 'desde'].includes(k), k)
  const consultas = [
    { id: 9, vista: 'observatorio_coleccion', nombre: 'Segunda', seleccion: aSeleccion({ consulta: 'vista=fuentes', fecha: '2026-11-01' }, 2), compartido: false, propia: true, puede_cambiar: true, autor: '' },
    { id: 4, vista: 'observatorio_coleccion', nombre: g.titulo, seleccion: aSeleccion(g, 1), compartido: false, propia: true, puede_cambiar: true, autor: '' },
    { id: 5, vista: 'observatorio_coleccion', nombre: 'Rota', seleccion: {}, compartido: false, propia: true, puede_cambiar: true, autor: '' },
  ]
  const lista = deConsultas(consultas)
  assert.deepEqual(lista.map((x) => [x.id, x.titulo, x.consulta, x.fecha]),
    [['4', 'Anemia en Ayacucho', g.consulta, '2026-10-30'], ['9', 'Segunda', 'vista=fuentes', '2026-11-01']])
  const locales: Guardado[] = [g, { ...g, id: '2' }, { id: '3', titulo: 'Nueva', consulta: 'vista=metodo', fecha: '2026-10-01' }, { id: '7', titulo: '', consulta: '', fecha: '' }]
  assert.deepEqual(faltanEnServidor(locales, lista).map((x) => x.id), ['3'], 'ni repetidas ni ya subidas ni vacías')
})
