/**
 * El módulo web del Observatorio de datos (proyecto Qhawana; fase 10.2b Q2 del contrato de Tiqsi, 2026-10-20): su
 * pantalla, su ruta y cómo entra al menú del anfitrión. Qillqa arma con esto su entrada en el menú (navegacion.ts) y su
 * ruta (App.tsx); la página del Observatorio SOLO (src/sola.tsx), su cáscara mínima.
 *
 * Desde el rediseño del 2026-10-27 el Observatorio es una pantalla del anfitrión (no una página en un marco): sus
 * opciones llevan a sus vistas por la consulta (`?vista=`). Las ocho categorías se abren desde Inicio y Explorar, todas
 * con el mismo tablero; Comparar y Mi colección son formas de presentar, no categorías.
 *
 * El 2026-11-24 «Territorios» dejó de ser una opción propia: era el mismo perfil de un departamento que ya daba el
 * laboratorio de desarrollo territorial, y vive ahí como su mesa «En cifras» (datafw decisiones §8.37).
 */
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import ManageSearchOutlinedIcon from '@mui/icons-material/ManageSearchOutlined'
import StackedLineChartOutlinedIcon from '@mui/icons-material/StackedLineChartOutlined'
import CollectionsBookmarkOutlinedIcon from '@mui/icons-material/CollectionsBookmarkOutlined'
import SourceOutlinedIcon from '@mui/icons-material/SourceOutlined'
import QueryStatsOutlinedIcon from '@mui/icons-material/QueryStatsOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined'
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import { definirModuloWeb } from '@qillqa/tiqsi'

export const QHAWANA = definirModuloWeb({
  id: 'observatorio',
  nombre: 'Observatorio de datos',
  corto: 'Observatorio',
  ruta: '/observatorio',
  icono: InsightsOutlinedIcon,
  descripcion: 'Cifras oficiales por territorio, con su evolución, su fuente y cómo citarlas.',
  opciones: [
    { etiqueta: 'Explorar', ruta: '/observatorio', icono: ManageSearchOutlinedIcon, ayuda: 'Todas las variables, con buscador, categorías y filtros; en tarjetas o en tabla con su CSV' },
    // El observatorio macroeconómico (2026-10-31, propuesta §02): panorama, tendencia y ciclo, comparaciones, escenarios, alertas.
    { etiqueta: 'Macro', ruta: '/observatorio?vista=macro', icono: QueryStatsOutlinedIcon, ayuda: 'Crecimiento, inflación, empleo y demás indicadores: tendencia, ciclo y alertas' },
    // El laboratorio fiscal y presupuestario (2026-10-31, propuesta §04): ingresos, la cadena del gasto, gasto, deuda, costos.
    { etiqueta: 'Fiscal', ruta: '/observatorio?vista=fiscal', icono: AccountBalanceOutlinedIcon, ayuda: 'Cómo recauda, asigna y ejecuta el Estado: ingresos, gasto, deuda y costos' },
    // El laboratorio de desarrollo territorial (2026-10-31, propuesta §05): brechas, mapa y ranking, desigualdad, análisis espacial.
    // En el menú se llama «Desarrollo» (Edison, 2026-10-31: «Territorial» y «Territorios» se confundían); la vista sigue siendo `territorial`.
    { etiqueta: 'Desarrollo', ruta: '/observatorio?vista=territorial', icono: PublicOutlinedIcon, ayuda: 'Un departamento frente al Perú: sus cifras, sus brechas, el mapa, el ranking y la desigualdad' },
    { etiqueta: 'Comparar', ruta: '/observatorio?vista=comparar', icono: StackedLineChartOutlinedIcon, ayuda: 'Territorios, variables o la relación entre dos' },
    // El laboratorio de evidencia (2026-10-31): mapas, series con marcas, distribuciones, tabla dinámica, correlaciones.
    { etiqueta: 'Laboratorio', ruta: '/observatorio?vista=laboratorio', icono: BiotechOutlinedIcon, ayuda: 'Series con marcas, distribuciones, tabla dinámica y correlaciones, cada una con su ficha reproducible' },
    { etiqueta: 'Mi colección', ruta: '/observatorio?vista=coleccion', icono: CollectionsBookmarkOutlinedIcon, ayuda: 'Vistas guardadas para presentar o imprimir' },
    { etiqueta: 'Fuentes y método', ruta: '/observatorio?vista=fuentes', icono: SourceOutlinedIcon, ayuda: 'Quién publica los datos, cómo llega una cifra y qué no se le puede pedir' },
    // Manejar datafw (2026-11-17, Edison: «todo datafw debemos manejarlo desde el Observatorio»): fuentes, catálogo, fases,
    // paquetes, métodos y calidad; lo que escribe se simula primero. Solo el administrador (la API también lo exige).
    { etiqueta: 'Gestión de datos', ruta: '/observatorio?vista=gestion', icono: StorageOutlinedIcon, ayuda: 'Adquirir, procesar, versionar y revisar los datos de datafw: fuentes, catálogo, fases, paquetes, definiciones, calidad y tareas', soloAdmin: true },
  ],
  cargar: () => import('../../paginas/Observatorio'),
})
