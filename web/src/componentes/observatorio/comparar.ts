/**
 * Lo puro de COMPARAR (2026-11-23, datafw §8.30, 6 y §8.31, 7): lo que dicen los títulos y las frases. Las mismas reglas que
 * `observatorio_comparar.py` de Datafw Studio, con los mismos casos (web/pruebas/comparar.test.ts).
 */
import { cifra } from './datos.ts'

/** El nombre de una serie, con su territorio entre paréntesis cuando no es el pedido (la variable no lo tiene y se usa la del Perú). */
export const nombreEn = (n: string, de: string, pedido: string, nombreDe: string): string => (de === pedido ? n : `${n} (${nombreDe})`)

/** La correlación de Pearson en una frase que describe: fuerte desde 0,7 y moderada desde 0,4; por debajo no se dice una
 *  dirección que el dato no muestra. */
export function lecturaRelacion(r: number, n: number): string {
  const a = Math.abs(r)
  const fuerza = a >= 0.7 ? 'fuerte' : a >= 0.4 ? 'moderada' : 'débil'
  const signo = a < 0.4 ? '' : r >= 0 ? ' positiva' : ' negativa'
  const sentido = a < 0.4 ? 'las dos cifras apenas se mueven juntas'
    : r >= 0 ? 'donde una es mayor, la otra también tiende a serlo' : 'donde una es mayor, la otra tiende a ser menor'
  return `Correlación ${fuerza}${signo} (r = ${cifra(r, 2)}, ${n} departamentos): ${sentido}.`
}
