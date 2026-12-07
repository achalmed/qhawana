// Lo puro del laboratorio de evidencia. `npm run web:pruebas` (node --test).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { altoMapa, antesDespues, enlaceSimulador, caja, cajaDe, caminoDe, cortes, dinamica, celdaDe, escribirMarcas, fichaAnalisis, histograma, intensidad, leerMarcas, matrizCorrelacion, pearson, proyector, resumen, TESELAS } from '../src/componentes/observatorio/analisis.ts'

test('el resumen trae media, mediana, cuartiles y desviación', () => {
  const r = resumen([2, 4, 4, 4, 5, 5, 7, 9])!
  assert.equal(r.n, 8); assert.equal(r.media, 5); assert.equal(r.mediana, 4.5); assert.equal(r.min, 2); assert.equal(r.max, 9)
  assert.ok(Math.abs(r.desviacion - 2.138) < 0.01); assert.equal(resumen([]), null)
})

test('el histograma reparte por clases de Sturges y nombra a quiénes caen', () => {
  const h = histograma(Array.from({ length: 16 }, (_, i) => ({ n: `d${i}`, v: i })))
  assert.equal(h.length, 5)    // 1 + log2(16) = 5
  assert.equal(h.reduce((a, c) => a + c.n, 0), 16); assert.ok(h[0].nombres.includes('d0')); assert.ok(h[4].nombres.includes('d15'))
  assert.deepEqual(histograma([{ n: 'a', v: 3 }, { n: 'b', v: 3 }])[0].n, 2)
})

test('la caja marca bigotes a 1,5 RIC y separa los atípicos', () => {
  const c = caja('x', 'X', [1, 2, 3, 4, 5, 6, 7, 8, 9, 40].map((v, i) => ({ n: `d${i}`, v })))!
  assert.equal(c.mediana, 5.5); assert.equal(c.atipicos.length, 1); assert.equal(c.atipicos[0].v, 40); assert.equal(c.bigoteSup, 9)
})

test('pearson y la matriz, solo con cinco pares y varianza', () => {
  assert.ok(Math.abs((pearson([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]) ?? 0) - 1) < 1e-9)
  assert.equal(pearson([1, 2, 3], [1, 2, 3]), null); assert.equal(pearson([1, 1, 1, 1, 1], [1, 2, 3, 4, 5]), null)
  const m = matrizCorrelacion({ a: new Map([['01', 1], ['02', 2], ['03', 3], ['04', 4], ['05', 5]]), b: new Map([['01', 5], ['02', 4], ['03', 3], ['04', 2], ['05', 1], ['06', 9]]) })
  const ab = m.find((c) => c.a === 'a' && c.b === 'b')!
  assert.ok(Math.abs((ab.r ?? 0) + 1) < 1e-9); assert.equal(ab.n, 5); assert.equal(m.find((c) => c.a === 'a' && c.b === 'a')!.r, 1)
})

test('antes y después de una marca compara medias y el periodo de la marca cuenta como después', () => {
  const r = antesDespues([['2019', 10], ['2020', 12], ['2021', 20], ['2022', 22], ['2023', 24]], '2021', 2)
  assert.equal(r.antes, 11); assert.equal(r.despues, 21); assert.equal(r.nAntes, 2); assert.equal(r.nDespues, 2); assert.equal(r.cambio, 10)
  assert.equal(antesDespues([['2019', 1]], 'nunca').antes, null)
})

test('las marcas van y vuelven de la dirección', () => {
  const m = leerMarcas('2021-05-01:Ley 31234|2023|x:no es fecha')
  assert.deepEqual(m, [{ cuando: '2021-05-01', texto: 'Ley 31234' }, { cuando: '2023', texto: '' }])
  assert.equal(escribirMarcas(m), '2021-05-01:Ley 31234|2023')
})

test('la tabla dinámica cruza filas y columnas con una medida', () => {
  const d = dinamica([{ fila: 'Ayacucho', columna: '2023', v: 1 }, { fila: 'Ayacucho', columna: '2024', v: 3 }, { fila: 'Cusco', columna: '2023', v: 5 }], 'ultimo')
  assert.deepEqual(d.filas, ['Ayacucho', 'Cusco']); assert.deepEqual(d.columnas, ['2023', '2024'])
  assert.equal(celdaDe(d, 'Ayacucho', '2024'), 3); assert.equal(celdaDe(d, 'Cusco', '2024'), undefined); assert.equal(d.totalFila.get('Ayacucho'), 2); assert.equal(d.totalColumna.get('2023'), 3)
})

test('los cortes y la intensidad reparten cinco clases, secuenciales o alrededor de cero', () => {
  const c = cortes([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], false)
  assert.equal(c.length, 6); assert.equal(c[0], 1); assert.equal(c[5], 10); assert.equal(intensidad(1, c), 0.2); assert.equal(intensidad(10, c), 1)
  const d = cortes([-3, 2], true); assert.equal(d[0], -3); assert.equal(d[5], 3)
})

test('la ficha reproducible nombra variables, fuentes, periodos y el enlace', () => {
  const t = fichaAnalisis({ titulo: 'Prueba', variables: [{ n: 'Anemia', u: '%', fuente: 'INEI', estudio: 'x@v1' }], territorios: ['Ayacucho'], periodos: '2015 a 2024', marcas: [{ cuando: '2021', texto: 'Ley 1' }], generado: '2026-10-27', url: 'http://x' })
  assert.ok(t.includes('- Anemia (%). Fuente: INEI. Estudio: x@v1.')); assert.ok(t.includes('Marcas: 2021 (Ley 1).')); assert.ok(t.endsWith('Reabrir: http://x'))
  assert.equal(Object.keys(TESELAS).length, 25)
})

test('la proyección del mapa ajusta el país a la caja, corrige la latitud media y traza el path con sus huecos', () => {
  const bbox: [number, number, number, number] = [-81.328, -18.351, -68.652, -0.039]
  const alto = altoMapa(bbox, 600)
  assert.ok(alto > 600 && alto <= 640, `más alto que ancho: ${alto}`)
  const p = proyector(bbox, 600, alto, 0)
  assert.ok(Math.abs(p.y(-0.039) - 0) < 1e-9 && Math.abs(p.y(-18.351) - alto) < 1e-9)  // el norte arriba, el sur al pie
  const anchoPx = p.x(-68.652) - p.x(-81.328)
  assert.ok(anchoPx < 600 && anchoPx > 300 && p.x(-81.328) > 0)  // más angosto que la caja y centrado
  assert.ok(p.x(-75) < p.x(-70))
  const poligonos = [[[[0, 0], [1, 0], [1, 1], [0, 1]], [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6]]]]
  const q = proyector([0, 0, 1, 1], 100, 100, 0)
  const d = caminoDe(poligonos, q)
  assert.equal(d.split('M').length - 1, 2); assert.ok(d.endsWith('Z')); assert.ok(d.startsWith('M0.0,100.0L'))
  assert.deepEqual(cajaDe(poligonos), [0, 0, 1, 1])
})

test('el enlace al simulador lleva la cifra, su unidad, la etiqueta y la cita como fuente', () => {
  const e = enlaceSimulador({ cantidad: 48000, unidad: 'alumnos', etiqueta: 'Alumnos, Ayacucho 2025', cita: 'Observatorio de datos (2026). Alumnos.', url: 'http://x/observatorio?v=1' })
  assert.ok(e.startsWith('/inteligencia/escenario/nuevo?'))
  const q = new URLSearchParams(e.split('?')[1])
  assert.equal(q.get('cantidad'), '48000'); assert.equal(q.get('unidad_cantidad'), 'alumnos'); assert.equal(q.get('fuente_url'), 'http://x/observatorio?v=1')
  assert.equal(enlaceSimulador({ cantidad: 1, unidad: 'u', etiqueta: 'x'.repeat(200), cita: '', url: '' }).length < 260, true)
})

// ── el laboratorio de datos (catalogo.ts) ───────────────────────────────────
import { aniosConDato, conFaltantes, cubreAnio, filaDiccionario, filtrarDiccionario, filtrarEstudios, gruposDuplicados, instituciones, rangoAnios, textoCambios, unidades } from '../src/componentes/observatorio/catalogo.ts'
import type { Indice } from '../src/componentes/observatorio/datos.ts'

const INDICE = {
  generado: '2026-10-31', temas: [], territorios: [], fuentes: [],
  estudios: {
    a: { titulo: 'Pobreza monetaria', resumen: 'ENAHO', fecha: '2026-09-30', version: 'v2', i: ['INEI'], temas: ['pobreza'], nv: 2, nt: 26, fre: ['anual'], per: ['2004', '2025'], ni: 3 },
    b: { titulo: 'Presupuesto del MEF', resumen: 'SIAF', fecha: '2026-10-01', version: 'v1', i: ['MEF'], temas: ['fiscal'], nv: 1, nt: 1, fre: ['anual'], per: ['2015', '2024'], ni: 1 },
  },
  variables: [
    { k: 'v1', n: 'Incidencia de la pobreza', u: '%', t: 'pobreza', e: 'a', i: 'INEI', d: 1, nat: '', tipo: 'estimacion', f: 'anual', r: [['00', 'x', '2025', 1, []], ['05', 'y', '2025', 2, []]], per: ['2004', '2025'], fal: 3, falt: 1, falp: ['2010', '2011', '2012'], cam: [2, 0, 0, 0, 0], dup: 'd1' },
    { k: 'v2', n: 'Incidencia de la pobreza', u: '%', t: 'pobreza', e: 'b', i: 'MEF', d: 1, nat: '', tipo: 'dato', f: 'anual', r: [['00', 'z', '2024', 1, []]], per: ['2015', '2024'], dup: 'd1' },
    { k: 'v3', n: 'PIM', u: 'soles', t: 'fiscal', e: 'b', i: 'MEF', d: 0, nat: '', tipo: 'dato', f: 'anual', r: [['00', 'w', '2024', 1, []]], per: ['2015', '2024'] },
  ],
  duplicados: [{ g: 'd1', n: 'Incidencia de la pobreza', misma_unidad: true, vs: ['v1', 'v2'], estudios: ['a', 'b'] }],
  resumen: { variables: 3, indicadores: 4, estudios: 2, fuentes: 2 },
} as unknown as Indice

test('el catálogo filtra paquetes por institución, tema, territorio, periodo y texto', () => {
  assert.deepEqual(filtrarEstudios(INDICE, {}).map(([s]) => s), ['a', 'b'])
  assert.deepEqual(filtrarEstudios(INDICE, { i: 'MEF' }).map(([s]) => s), ['b'])
  assert.deepEqual(filtrarEstudios(INDICE, { t: 'pobreza' }).map(([s]) => s), ['a'])
  assert.deepEqual(filtrarEstudios(INDICE, { terr: '05' }).map(([s]) => s), ['a'])
  assert.deepEqual(filtrarEstudios(INDICE, { anio: 2010 }).map(([s]) => s), ['a'])
  assert.deepEqual(filtrarEstudios(INDICE, { q: 'siaf' }).map(([s]) => s), ['b'])
  assert.ok(cubreAnio(['2004', '2025'], 2025) && !cubreAnio(['2004', '2025'], 2026) && !cubreAnio(null, 2000))
  assert.deepEqual(instituciones(INDICE), [['INEI', 1], ['MEF', 1]]); assert.deepEqual(rangoAnios(INDICE), [2004, 2025])
})

test('el diccionario lista cada variable con unidad, tipo, fuente, paquete, periodo y territorios', () => {
  assert.deepEqual(filaDiccionario(INDICE, INDICE.variables[0]), ['Incidencia de la pobreza', '%', 'estimación', 'INEI', 'a@v2', '2004 a 2025', 2])
  assert.equal(filtrarDiccionario(INDICE, { u: 'soles' }).length, 1); assert.equal(filtrarDiccionario(INDICE, { q: 'pobreza', i: 'MEF' }).length, 1)
  assert.deepEqual(unidades(INDICE), [['%', 2], ['soles', 1]])
})

test('la calidad reúne faltantes, duplicados y cambios declarados', () => {
  assert.deepEqual(conFaltantes(INDICE).map((v) => v.k), ['v1']); assert.equal(conFaltantes(INDICE, 'fiscal').length, 0)
  const g = gruposDuplicados(INDICE)
  assert.equal(g.length, 1); assert.ok(g[0].misma_unidad); assert.deepEqual(g[0].variables.map((v) => v.e), ['a', 'b'])
  assert.equal(textoCambios([2, 1, 0, 1, 0]), '2 notas de comparabilidad · empalme de series · año en curso al corte'); assert.equal(textoCambios(undefined), '')
  assert.deepEqual([...aniosConDato(['2020', '2021-T1', '2021-T2', 'x'])], [2020, 2021])
})

// ── el observatorio macroeconómico (macro.ts) ───────────────────────────────
import { BLOQUES, alertasDe, descomponer, elegir, hp, mediaMovil, proyectar, tasaReciente, tasas, textoCambio, variaciones, ventana } from '../src/componentes/observatorio/macro.ts'

const mensual = (n: number, f: (i: number) => number): [string, number][] => Array.from({ length: n }, (_, i) => [`${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, f(i)])

test('el filtro de Hodrick-Prescott deja una recta intacta y suaviza el ruido', () => {
  const recta = Array.from({ length: 40 }, (_, i) => 10 + 0.5 * i)
  const t = hp(recta, 1600)
  assert.ok(recta.every((y, i) => Math.abs(t[i] - y) < 1e-6))
  const ruidosa = recta.map((y, i) => y + (i % 2 ? 3 : -3))
  const t2 = hp(ruidosa, 1600)
  assert.ok(ruidosa.every((y, i) => Math.abs(t2[i] - recta[i]) < 1.5), 'la tendencia se queda cerca de la recta')
  assert.deepEqual(hp([1, 2], 100), [1, 2])
  assert.deepEqual(mediaMovil([1, 2, 3, 4, 5], 3), [1.5, 2, 3, 4, 4.5])
})

test('la descomposición da tendencia, ciclo y media móvil con el λ de la frecuencia', () => {
  const curva = mensual(60, (i) => 100 * 1.003 ** i * (1 + 0.02 * Math.sin(i / 3)))
  const d = descomponer(curva, 'mensual', 'millones de S/')!
  assert.equal(d.lambda, 14400); assert.ok(d.enPorcentaje); assert.equal(d.tendencia.length, 60)
  assert.ok(Math.abs(d.ciclo.reduce((a, b) => a + b, 0) / 60) < 0.5)
  assert.equal(descomponer(curva.slice(0, 5), 'mensual', '%'), null)
  const g = tasas(curva, 'mensual')
  assert.equal(g.anterior.length, 59); assert.equal(g.interanual.length, 48); assert.ok(Math.abs(g.anterior[0][1]) < 5)
})

test('las variaciones distinguen tasas (puntos) de niveles (porcentaje) y miran un año atrás', () => {
  const nivel = mensual(25, (i) => 100 + i)
  const v = variaciones(nivel, 'mensual', 'millones de S/')!
  assert.equal(v.periodo, '2002-01'); assert.ok(Math.abs(v.anterior!.cambio - 100 / 123) < 1e-9); assert.ok(Math.abs(v.interanual!.cambio - 100 * 12 / 112) < 1e-9)
  const tasa = variaciones([['2024', 7.5], ['2025', 7.8]], 'anual', '% de la PEA')!
  assert.ok(Math.abs(tasa.anterior!.cambio - 0.3) < 1e-9); assert.equal(tasa.interanual, undefined)
  assert.equal(textoCambio(0.3, '% de la PEA'), '+0.3 pp'); assert.equal(textoCambio(-2.14, 'soles'), '-2.1 %')
})

test('una ventana histórica resume media, extremos y crecimiento medio compuesto', () => {
  const curva: [string, number][] = [['2010', 100], ['2011', 110], ['2012', 121], ['2013', 133.1], ['2020', 90]]
  const w = ventana(curva, 2010, 2013, 'millones', 'anual')!
  assert.equal(w.n, 4); assert.deepEqual(w.max, ['2013', 133.1]); assert.ok(Math.abs(w.crecimientoMedio! - 10) < 1e-6)
  assert.equal(ventana(curva, 2014, 2019, 'millones', 'anual'), null)
  assert.equal(ventana(curva, 2010, 2013, '%', 'anual')!.crecimientoMedio, null)
})

test('un escenario proyecta un nivel a una tasa anual y una tasa en puntos por año', () => {
  const nivel: [string, number][] = [['2024-T3', 100], ['2024-T4', 102]]
  const p = proyectar(nivel, 'trimestral', 'millones', { nombre: 'base', tasa: 4 }, 1)
  assert.deepEqual(p.map((x) => x[0]), ['2025-T1', '2025-T2', '2025-T3', '2025-T4']); assert.ok(Math.abs(p[3][1] - 102 * 1.04) < 1e-9)
  const t = proyectar([['2025', 7.8]], 'anual', '% de la PEA', { nombre: 'meta', tasa: -0.5 }, 2)
  assert.deepEqual(t.map((x) => [x[0], Math.round(x[1] * 1000) / 1000]), [['2026', 7.3], ['2027', 6.8]])
  assert.ok(Math.abs(tasaReciente([['2020', 100], ['2025', 161.051]], 'anual', 'millones')! - 10) < 1e-6)
  assert.equal(proyectar([['Huancavelica', 1]], 'anual', 'x', { nombre: 'x', tasa: 1 }, 1).length, 0)
})

test('las alertas detectan saltos, extremos, cambios de signo, rachas y series viejas', () => {
  const v = { k: 'v', n: 'Serie', u: '%', d: 1, f: 'mensual' } as unknown as import('../src/componentes/observatorio/datos.ts').Variable
  const base = mensual(130, (i) => 2 + 0.1 * Math.sin(i))
  base[129][1] = 9  // un salto final
  const a = alertasDe(v, 'inflacion', base, 'mensual', '2010-11')
  assert.ok(a.some((x) => x.tipo === 'salto') && a.some((x) => x.tipo === 'maximo'))
  const signo = alertasDe(v, 'x', [...mensual(20, () => -1), ['2001-09', 1]], 'mensual', '2001-10')
  assert.ok(signo.some((x) => x.tipo === 'signo'))
  const racha = alertasDe(v, 'x', mensual(30, (i) => i), 'mensual', '2002-07')
  assert.ok(racha.some((x) => x.tipo === 'racha'))
  const vieja = alertasDe(v, 'x', mensual(30, () => 1), 'mensual', '2004-01')
  assert.ok(vieja.some((x) => x.tipo === 'desactualizada'))
  assert.equal(BLOQUES.length, 8)
  assert.deepEqual(elegir({ variables: [] } as unknown as import('../src/componentes/observatorio/datos.ts').Indice), [])
})

// ── el laboratorio fiscal (fiscal.ts) ───────────────────────────────────────
import { ETAPAS, cadena, crecimientoMedio, funciones, peso, porComponente, proyectarDeuda, saldoEstabilizador, tasaImplicita, variableEtapa } from '../src/componentes/observatorio/fiscal.ts'

const variableFiscal = (k: string, n: string, id: string) => ({ k, n, u: 'millones de S/ corrientes', t: 'fiscal', e: 'ejecucion-presupuestal-departamental', i: 'MEF', d: 0, nat: '', tipo: 'dato', f: 'anual', r: [['00', id, '2025', 1, []]] })
const INDICE_FISCAL = { generado: '2026-10-31', temas: [], territorios: [], fuentes: [], estudios: {}, resumen: { variables: 0, indicadores: 0, estudios: 0, fuentes: 0 }, variables: [
  variableFiscal('a', 'Presupuesto institucional de apertura (PIA), todos los niveles de gobierno', 'pia'), variableFiscal('b', 'Presupuesto institucional modificado (PIM), todos los niveles de gobierno', 'pim'),
  variableFiscal('c', 'Monto certificado, todos los niveles de gobierno', 'cert'), variableFiscal('d', 'Compromiso anual, todos los niveles de gobierno', 'comp'),
  variableFiscal('e', 'Gasto devengado, todos los niveles de gobierno', 'dev'), variableFiscal('f', 'Monto girado, todos los niveles de gobierno', 'gir'),
  variableFiscal('g', 'Gasto devengado por función: Salud', 'devfun_20'), variableFiscal('h', 'Avance de la ejecución por función: Salud', 'avfun_20'), variableFiscal('i', 'Gasto devengado por función: Educación', 'devfun_22'),
] } as unknown as import('../src/componentes/observatorio/datos.ts').Indice
const curva = (v: number) => ({ c: { '': [['2024', v * 0.9], ['2025', v]] }, m: {}, ti: 'dato', pe: '2025', am: 'Perú' })
const DATOS_FISCAL = { fiscal: { tema: 'fiscal', textos: [], ind: { 'ejecucion-presupuestal-departamental': { pia: curva(100), pim: curva(120), cert: curva(110), comp: curva(105), dev: curva(96), gir: curva(90), devfun_20: curva(30), avfun_20: curva(80), devfun_22: curva(40) } } } } as unknown as Record<string, import('../src/componentes/observatorio/datos.ts').DatosTema>

test('la cadena del gasto va de PIA a girado con su porcentaje del PIM, el avance y la modificación', () => {
  assert.equal(ETAPAS.map((e) => e.n).join(' → '), 'PIA → PIM → Certificado → Comprometido → Devengado → Girado')
  assert.equal(variableEtapa(INDICE_FISCAL, 'dev', 'todos')?.k, 'e'); assert.equal(variableEtapa(INDICE_FISCAL, 'dev', 'local'), undefined)
  const c = cadena(INDICE_FISCAL, DATOS_FISCAL, '00', 2025, 'todos')
  assert.deepEqual(c.etapas.map((e) => e.v), [100, 120, 110, 105, 96, 90]); assert.equal(c.avance, 80); assert.equal(c.modificacion, 20)
  assert.ok(Math.abs(c.etapas[5].pctPim! - 75) < 1e-9)
  assert.equal(cadena(INDICE_FISCAL, DATOS_FISCAL, '00', 2020, 'todos').avance, null)
  const f = funciones(INDICE_FISCAL, DATOS_FISCAL, '00', 2025)
  assert.deepEqual(f.map((x) => [x.n, x.dev, x.avance]), [['Educación', 40, null], ['Salud', 30, 80]])
})

test('la dinámica de la deuda y el saldo que la estabiliza', () => {
  assert.deepEqual(proyectarDeuda(30, 5, 5, 0, 3, 2025).map((p) => p[1]), [30, 30, 30])
  const estab = saldoEstabilizador(30, 7, 4)
  const p = proyectarDeuda(30, 7, 4, estab, 5, 2025)
  assert.ok(p.every((x) => Math.abs(x[1] - 30) < 1e-6)); assert.deepEqual(p.map((x) => x[0]), ['2026', '2027', '2028', '2029', '2030'])
  assert.ok(proyectarDeuda(30, 7, 4, 0, 1, 2025)[0][1] > 30 && proyectarDeuda(30, 7, 4, 2, 1, 2025)[0][1] < 30)
  const r = tasaImplicita([['2024', 1.5], ['2025', 1.6]], [['2023', 30], ['2024', 32], ['2025', 33]], 0)!
  assert.equal(r.anio, 2025); assert.ok(Math.abs(r.r - 5) < 1e-9)
  assert.ok(Math.abs(crecimientoMedio([['2020', 100], ['2025', 161.051]])! - 10) < 1e-6); assert.equal(crecimientoMedio([['2020', 100]]), null)
})

test('el peso de un costo frente al presupuesto, el PBI y la población', () => {
  const p = peso(500_000_000, { pim: 250_000, dev: 200_000, pbi: 1_000_000, poblacionMiles: 34_000, funcion: { n: 'Salud', dev: 25_000 } })
  assert.ok(Math.abs(p.pctPim! - 0.2) < 1e-9 && Math.abs(p.pctDev! - 0.25) < 1e-9 && Math.abs(p.pctPbi! - 0.05) < 1e-9 && Math.abs(p.pctFuncion! - 2) < 1e-9)
  assert.ok(Math.abs(p.porHabitante! - 500_000_000 / 34_000_000) < 1e-9)
  assert.equal(peso(1, {}).pctPim, null)
  const datos = { fiscal: { tema: 'fiscal', textos: [], ind: { x: { id: { c: { Lima: [['2024', 5], ['2025', 9]], Cusco: [['2025', 2]], Puno: [['2024', 1]] }, m: {}, ti: 'dato', pe: '2025', am: 'x' } } } } } as unknown as Record<string, import('../src/componentes/observatorio/datos.ts').DatosTema>
  const v = { k: 'v', t: 'fiscal', e: 'x', r: [['00', 'id', '2025', 9, []]] } as unknown as import('../src/componentes/observatorio/datos.ts').Variable
  assert.deepEqual(porComponente(datos, v, 2025), [{ n: 'Lima', v: 9 }, { n: 'Cusco', v: 2 }])
})

// ── el laboratorio territorial (territorio.ts) ──────────────────────────────
import { DIMENSIONES, brechas, dispersion, elegirDimensiones, gini, grupos, leerMoran, moran, productividad, ultimoAnio, valoresPorAnio as valoresTerr, vecinos } from '../src/componentes/observatorio/territorio.ts'

const varTerr = (k: string, n: string, e: string, u: string, filas: [string, number][]) => ({ k, n, u, t: 'pobreza', e, i: 'INEI', d: 1, nat: '', tipo: 'estimacion', f: 'anual', r: filas.map(([t, v]) => [t, `${k}-${t}`, '2025', v, []]) })
const INDICE_TERR = { generado: '2026-10-31', temas: [], fuentes: [], estudios: {}, resumen: { variables: 0, indicadores: 0, estudios: 0, fuentes: 0 },
  territorios: [{ k: '00', n: 'Perú', g: 'pais' }, ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16'].map((k) => ({ k, n: `Dep ${k}`, g: 'departamento' })), { k: 'x-rural', n: 'Rural', g: 'area' }, { k: 'x-urbano', n: 'Urbano', g: 'area' }],
  variables: [varTerr('p', 'Incidencia de la pobreza monetaria total', 'pobreza-monetaria-serie', '% de personas', [['00', 27], ...Array.from({ length: 16 }, (_, i) => [String(i + 1).padStart(2, '0'), 10 + i * 2] as [string, number]), ['x-rural', 40], ['x-urbano', 24]])] } as unknown as import('../src/componentes/observatorio/datos.ts').Indice
const DATOS_TERR = { pobreza: { tema: 'pobreza', textos: [], ind: { 'pobreza-monetaria-serie': Object.fromEntries(INDICE_TERR.variables[0].r.map((r) => [r[1], { c: { '': [['2024', (r[3] as number) + 1], ['2025', r[3]]] }, m: {}, ti: 'estimacion', pe: '2025', am: 'x' }])) } } } as unknown as Record<string, import('../src/componentes/observatorio/datos.ts').DatosTema>

test('las dimensiones eligen por regla y las brechas dan valor, Perú, puesto y sentido', () => {
  assert.equal(DIMENSIONES.length, 8)
  const el = elegirDimensiones(INDICE_TERR, 10)
  assert.equal(el.length, 1); assert.equal(el[0].regla.rotulo, 'Pobreza monetaria')
  const m = valoresTerr(DATOS_TERR.pobreza, INDICE_TERR.variables[0])
  assert.equal(ultimoAnio(m, 10), 2025); assert.equal(m.size, 17)
  const b = brechas(DATOS_TERR, '05', el)
  assert.equal(b.length, 1); assert.equal(b[0].valor, 18); assert.equal(b[0].peru, 27); assert.equal(b[0].brecha, -9); assert.equal(b[0].puesto, 5); assert.equal(b[0].de, 16); assert.equal(b[0].mejorQuePeru, true)
  assert.equal(brechas(DATOS_TERR, '16', el)[0].puesto, 16)
  const g = grupos(INDICE_TERR, DATOS_TERR.pobreza, INDICE_TERR.variables[0])
  assert.deepEqual(g.map((x) => [x.n, x.valor, x.peru]), [['Rural', 40, 27], ['Urbano', 24, 27]])
})

test('la dispersión entre departamentos trae CV, razón, Gini y extremos', () => {
  const m = valoresTerr(DATOS_TERR.pobreza, INDICE_TERR.variables[0])
  const d = dispersion(m, 10)
  assert.equal(d.length, 2); assert.equal(d[1].anio, 2025); assert.equal(d[1].n, 16); assert.deepEqual(d[1].max, ['16', 40]); assert.deepEqual(d[1].min, ['01', 10]); assert.equal(d[1].razon, 4)
  assert.ok(d[1].gini > 0.15 && d[1].gini < 0.25); assert.ok(d[1].cv > 35 && d[1].cv < 40)
  assert.equal(gini([5, 5, 5]), 0); assert.ok(Math.abs(gini([0, 0, 0, 10]) - 0.75) < 1e-9)
})

test('la vecindad sale de las fronteras compartidas y la I de Moran distingue conglomerados del azar', () => {
  // cuatro cuadrados en fila: 01|02|03|04 (vecinos consecutivos); el 05 no toca a nadie
  const cuadro = (x: number): number[][][][] => [[[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]]]]
  const geo = { generado: '', fuente: { n: '', url: '', dataset: '', version: 1, descargado: '' }, tolerancia: 0, bbox: [0, 0, 5, 1] as [number, number, number, number], deps: [{ k: '01', n: '', c: [0.5, 0.5] as [number, number], p: cuadro(0) }, { k: '02', n: '', c: [1.5, 0.5] as [number, number], p: cuadro(1) }, { k: '03', n: '', c: [2.5, 0.5] as [number, number], p: cuadro(2) }, { k: '04', n: '', c: [3.5, 0.5] as [number, number], p: cuadro(3) }, { k: '05', n: '', c: [9.5, 0.5] as [number, number], p: cuadro(9) }] }
  const v = vecinos(geo)
  assert.deepEqual(v.get('01'), ['02']); assert.deepEqual(v.get('02'), ['01', '03']); assert.deepEqual(v.get('05'), [])
  const agrupado = moran(new Map([['01', 1], ['02', 2], ['03', 9], ['04', 10]]), v)!
  const alterno = moran(new Map([['01', 1], ['02', 10], ['03', 1], ['04', 10]]), v)!
  assert.ok(agrupado.i > 0 && alterno.i < 0 && agrupado.n === 4)
  assert.ok(agrupado.locales.find((l) => l.k === '04')!.cuadrante === 'alto-alto' && agrupado.locales.find((l) => l.k === '01')!.cuadrante === 'bajo-bajo')
  assert.equal(moran(new Map([['01', 1], ['02', 2]]), v), null); assert.ok(leerMoran(agrupado).includes('I ='))
  assert.deepEqual(productividad({ Lima: [['2020', 100], ['2021', 110]] }, { Lima: [['2020', 50], ['2022', 60]] }), { Lima: [['2020', 2000]] })
})
