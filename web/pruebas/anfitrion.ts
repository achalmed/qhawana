// Las pruebas que cargan @qillqa/tiqsi (la referencia APA común, 2026-11-16) usan las dependencias del ANFITRIÓN, como la web en
// producción: Qhawana no tiene node_modules propio (copia del gancho de Yachay). Este gancho reintenta desde
// el node_modules de la web de Qillqa lo que no se encontró aquí, también lo que importa @qillqa/tiqsi (Node sigue su
// enlace hasta su carpeta real, que no tiene node_modules). Qillqa, en QILLQA_DIR o en la carpeta hermana.
//   node --import ./web/pruebas/anfitrion.ts --test --experimental-strip-types web/pruebas/*.test.ts
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const QILLQA = process.env.QILLQA_DIR ?? new URL('../../../qillqa/', import.meta.url).pathname
const PADRE = pathToFileURL(`${QILLQA.replace(/\/$/, '')}/frontend/package.json`).href
const RELATIVO = /^(\.|\/|file:|node:|data:)/

registerHooks({
  resolve(especificador, contexto, siguiente) {
    try {
      return siguiente(especificador, contexto)
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_MODULE_NOT_FOUND' || RELATIVO.test(especificador)) throw e
      return siguiente(especificador, { ...contexto, parentURL: PADRE })
    }
  },
})
