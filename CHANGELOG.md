---
tipo: changelog
estado: activo
---
# CHANGELOG — qhawana

## [Unreleased]

- **Cambiar de vista dentro del Taller ya no saca de la herramienta** (2026-11-30). El Observatorio armaba su
  dirección con la del navegador; embebido, esa era la del Taller, así que tocar «Macro» o «Fiscal» pintaba el tablero
  del Taller dentro de la ventana. Ahora usa la dirección de su propio enrutador.

- **Las vistas se eligen dentro de la página** (T3 del Taller, 2026-11-29;
  `../qillqa/docs/plataforma/propuesta-taller-de-produccion.md`). Desde que el Observatorio entró al Taller, la barra
  de arriba es la del Taller: sus ocho vistas (Explorar, Macro, Fiscal, Desarrollo, Comparar, Laboratorio, Mi
  colección, Fuentes y método) pasan a un control segmentado junto al buscador, como hacen las secciones de Yachay, y
  así no se queda sin navegación. «Gestión de datos» no está ahí: es de administración y sigue en el menú.

- **«Datos» se juntó con «Gestión de datos»** (2026-11-24, Edison; datafw decisiones §8.46): eran tres pares, no una sección que se muda. El catálogo de paquetes ya era «Paquetes», que ahora trae sus filtros (institución, categoría, territorio, frecuencia, periodo); las dos «Calidad» —la del acervo y la de lo publicado— son una sola mesa con dos fichas; «Definiciones» se mudó tal cual. El menú queda en ocho opciones más «Gestión de datos». `ponerAlDia` traduce `vista=datos` y sus tres mesas.

- **El orden de la fuente es EL orden, y la entrada se ve mejor** (2026-11-24, Edison; datafw decisiones §8.45): fuera el selector y la lista de corrido —Explorar agrupa siempre por institución y su rama—; la institución como cabecera con su número de variables y de ramas, cada rama con su cuenta; y las tarjetas de categoría con título mayor, descripción a tres líneas y el recuento al pie. El modo «Tabla» sigue plano a propósito.

- **Volver a la lista la devuelve como se dejó** (2026-11-24, Edison: «entro a una serie, regreso y el filtro cambia al anterior; debe quedarse donde lo dejé»; datafw decisiones §8.44): la ficha de una variable abre con «← Volver a la lista», que repone la búsqueda, los filtros, el orden y la presentación desde la sesión del navegador; la dirección de la ficha sigue siendo solo la de la ficha. El nombre de la categoría queda al lado, en tono secundario: es un atajo para filtrar, no el camino de vuelta.

- **La lista también se agrupa como lo ordena la fuente** (2026-11-24, Edison: «¿dónde está el agrupamiento de acuerdo a MEF, BCRP y otros? eso hicimos en Data Studio y aquí no»; datafw decisiones §8.43): el selector «Agrupar por categoría · Agrupar como lo ordena la fuente» en Explorar. Con el segundo, la lista va por institución y, dentro, por su rama —«Moneda y Crédito › Tasas de interés» en BCRPData, «Microdatos › ENAHO» en el INEI—, con las ramas en el orden de su portal y no alfabético. Faltaba desde §8.36: el árbol estaba en el índice y en Datafw Studio, pero en la web solo como filtros.

- **Explorar entra por las categorías y la lista va agrupada** (2026-11-24, Edison: «Inicio tenía mejor presentación visual; Explorar lo veo todo desordenado, abrumador»; datafw decisiones §8.42): sin nada buscado ni filtrado, las ocho categorías como tarjetas —nombre, qué trae, cuántas variables y series, de qué instituciones— que ponen su filtro, sin repetir ninguna cifra; con búsqueda o filtro, la lista agrupada por categoría con su cuenta, doce por grupo. El modo «Tabla» sigue plano a propósito.

- **Una cosa, un solo sitio** (2026-11-24, Edison: «sigo viendo las grandes duplicidades; Inicio con Explorar: ¿acaso no muestras las mismas series pero diferente formato?»; datafw decisiones §8.41): Explorar es la pantalla de entrada y gana el recuento y las ocho categorías como puertas (ponen su filtro, no repiten cifras); «Inicio» y la vista de una categoría abren Explorar; «Fuentes y método» es una sola sección y explica las once fases, que la consola de Gestión ya no describe. El menú baja de trece opciones a nueve. `ponerAlDia` traduce `vista=inicio`, `vista=tema` y `vista=metodo`.

- **El listado de una categoría, a Explorar** (2026-11-24; datafw decisiones §8.40): la vista de una categoría terminaba en «Todas las variables de la categoría» con su propio cuadro de filtrar y su chip de territorio —Explorar otra vez, con un buscador sin sinónimos y un filtro en vez de quince—, y es el camino que llevan las tarjetas de Inicio. Ahora muestra las doce con más territorios y un botón «Verlas en Explorar» que abre el listado con la categoría puesta. Las dos duplicidades que quedaban en la lista se leyeron y no lo eran: «Inicio» es la portada y «En cifras» el perfil; «Macro › Comparaciones» compara dos ventanas de tiempo de una serie, no territorios.

- **Una institución, un nombre** (2026-11-24, datafw decisiones §8.39): el índice trae 22 instituciones en vez de 43 grafías, y cada una sus líneas de publicación con lo que aporta y su portal. La página «Fuentes» muestra una tarjeta por institución y dice por qué líneas publica («INEI (10 141) · INEI-CEIC (32)…»); la cabecera y el filtro ya dicen el mismo número; el catálogo de paquetes filtra por el nombre canónico. El tipo `Fuente` suma `grafias`.

- **Explorar y el diccionario, un solo listado** (2026-11-24, Edison; datafw decisiones §8.38): Explorar se queda con los cuatro filtros que solo tenía el diccionario (paquete, faltantes, duplicados, cambios) y con su tabla —unidad, clase de cifra, fuente, paquete, periodo y territorios, con las marcas «duplicada» y «N faltantes» y su CSV—; un interruptor «Tarjetas · Tabla» elige la presentación y va en la dirección (`&ver=tabla`). El laboratorio de datos queda con tres mesas. El buscador, cuando nada casa por nombre, busca por unidad, institución y paquete («soles», «INEI», «enaho»), como hacía el diccionario. `ponerAlDia` traduce `vista=datos&sec=diccionario` a `vista=explorar` con su palabra y sus filtros.

- **Una pregunta, un solo sitio** (2026-11-24, Edison: «no queremos duplicidades o ver la misma serie o data en distintos lugares»; datafw decisiones §8.37): «Territorios» deja el menú y es la mesa «En cifras» del laboratorio de desarrollo territorial (de trece opciones a doce); los dos mapas se funden en el de Desarrollo, que suma las tres lecturas (valor, brecha con el Perú, variación anual), los dos años lado a lado y la ficha reproducible que traía el de evidencia, y conserva su ranking y la serie del departamento. El laboratorio de evidencia queda con cuatro mesas. La matriz de correlaciones no se junta con «Comparar › Relación»: cada celda ya abre su par allí. `ponerAlDia` traduce `vista=territorios` y `vista=laboratorio&sec=mapa`, así que Mi colección, los enlaces copiados y los favoritos siguen abriendo.

- **El buscador halla los nombres unidos** (2026-11-24): una variable se halla también por el nombre de una publicación unida a ella («desempleo abierto»), después de las que lo llevan en el suyo; en la web y en «observatorio.v1».
- **Lo que aún se repetía** (2026-11-24, Edison: «únelas todas»; datafw decisiones §8.34): una clave unida da lo que daba. Si tenía un solo territorio, abre ese (`ponerAlDia`, `_territorio_unico`); en los consolidados sale la publicación con sus territorios (`_pedidas`, `como_publicada`); la pieza de una cifra suelta y su familia siguen con su cifra. El buscador entiende la ciudad («desempleo abancay», «ciudad de Ayacucho») y Explorar lee como territorio el lugar que ninguna variable lleva en el nombre (`buscarVariables`). «También publicada en» junta las cifras sueltas.

- **Cada medida, una vez** (2026-11-23, Edison: «evitemos duplicidades»; datafw decisiones §8.33): datafw une al exportar la misma serie de varios paquetes. La web, «observatorio.v1», los consolidados, los avisos y las piezas leen y citan el paquete de cada territorio (el sexto elemento de la fila), hallan una variable por cualquiera de sus publicaciones (`publicada`, `publicaciones`) y lo guardado con una clave o un nombre de antes sigue abriendo lo mismo (`ponerAlDia`, `_como_se_pide`). Los datos de antes se leen igual. En Comparar (`comparar.ts`), «Un gráfico por variable» dice cuándo la serie es la del Perú y, con |r| menor de 0,4, la relación no dice una dirección. La ficha técnica dice dónde más está publicada.

- **El tramo de años de cada gráfico** (2026-11-23, Edison: «cómo agrego o quito años»; datafw decisiones §8.27): las escenas `serie`, `columnas` y `lineas` llevan `desde` y `hasta` (en el formulario, «Desde» y «Hasta»). Se escribe el periodo como viene en los datos (2010, 2015-06, 2003-T1, Ene.2011) o solo el año, y el año toma todos sus meses. `recortar` corta las cifras antes de las faltas, de los campos y del dibujo: el gráfico, el GIF y las cifras entre llaves (`{primero_periodo}`, `{variacion}`, `{maximo}`…) dicen el mismo tramo. datos.json no se toca. Un tramo que no cuadra es una falta que dice de qué a qué van los datos.

- **El gráfico lo pide la variable, y se arman todas** (2026-11-23, Edison: «los gráficos no deben ser los mismos, deben ser de acuerdo a la exigencia de la variable»; datafw decisiones §8.24): tres tipos de escena nuevos (`columnas` por periodo, `lineas` para comparar con una resaltada, `cifra` para un dato destacado), el ranking con barras a los dos lados del cero, el cambio en pp, en porcentaje o como diferencia según la unidad (`cambio`), la línea de base de un índice, el signo menos tipográfico y «porcentaje» leído como %. El catálogo elige el gráfico por la naturaleza de la variable (tasa, índice, monto, nivel), su frecuencia, su signo y sus curvas, junta en familias las variables de un número (por ciudad, departamento o año), y rehace los `pieza.toml` que nadie editó (`huella`). Nueva orden `armar-todas`, que arma en paralelo y retoma donde quedó. El cuadro del GIF se reduce con `reduce` en vez de Lanczos: un GIF baja de 42 a 19 s.

- **El catálogo de piezas** (2026-11-23, Edison: «todas las piezas posibles… sin fecha ni año»): `qhawana.piezas_catalogo` arma una pieza por cada variable del Observatorio que da para una (serie nacional, ranking de departamentos del último periodo con su cambio), agrupadas por tema y con nombres sin años; las piezas toman sus periodos como cifras (`{e}_periodo`), las cifras grandes llevan coma de miles, el % solo va con porcentajes, los títulos largos van en dos renglones y `claves_anteriores` deja reemplazar los envíos de una pieza que cambió de nombre.

- **Las piezas, sin código** (2026-11-23, Edison: «crear cualquier gráfico con GIF de cualquier variable»): `esquema` describe el formulario de `pieza.toml` (Datafw Studio lo dibuja), `guardar` lo escribe comentado y comprobado, `nueva` y `escena` crean una pieza y le suman escenas; el tipo `serie` (una línea en el tiempo, con `{ultimo}`, `{variacion}`, `{maximo}`…), el ranking sin referencia y con cambios sin margen conocido, y su alto según sus filas.

- **Las piezas del Observatorio** (2026-11-23, Edison: «control total» sobre títulos, textos y colores): `qhawana/piezas.py`
  arma una pieza hecha a mano (el GIF y sus gráficos, cada uno con su mensaje y la fuente al pie) desde `pieza.toml` y
  `datos.json`, con escenas `barras` y `ranking` y el cierre; `revisar --json` dice qué se enviaría, si está al día y si
  un texto lleva notas de proceso. La primera es la de empleo juvenil (`datafw/laboratorio/piezas/`).

- **Las variables se eligen de la lista y las series avanzan solas** (2026-11-19): en `observatorio_series` y
  `observatorio_indicadores`, la clave de la variable se elige del catálogo `observatorio_variables` (con buscador y por
  categoría en Consolidados de Qillqa); las series declaran variable, territorio y componente con su periodo, para «el
  último disponible» de cada una; el panel de filtros ofrece siempre el nivel del territorio.

- **Series del Observatorio para los consolidados** (2026-11-18): la fuente `observatorio_series` entrega cada cifra de cada
  serie (una variable en un territorio en un periodo) para los cuadros por año de Qillqa, como los de la educación pública.
  Recorta por variable y territorio antes de leer los temas; sin filtro, solo el Perú.

- **El Observatorio cita en APA 7 en todas partes** (2026-11-16, Edison: «sin excepción, en todo el sistema»): `citaApa`, `citasApa` y `consultaApa` (datos.ts) dan la referencia de la fuente original (con su URL y el año del estudio) y la de la consulta (Observatorio de datos, con su versión, editada por Qillqa); las usan el Explorador, el Laboratorio, Comparar, Relación, la vista macro, la fiscal y la territorial (también los límites del geoservidor), el diccionario de datos (pantalla y CSV), lo que se copia como cita y lo que va al simulador de Yachay (sin cortar en 300 caracteres). La imagen descargada lleva la fuente entera (antes, cuatro renglones) y la marca «Qillqa · fecha». Consolidados suma «Fuente (APA)» y escribe la institución con su nombre. El formateador vive ahora en Tiqsi (`tiqsi.apa`, `@qillqa/tiqsi/apa`): `qhawana/apa.py` y `apa.ts` lo reexportan; las pruebas web cargan a Tiqsi por `web/pruebas/anfitrion.ts`.

- **La fuente de las imágenes, en APA 7 entera** (2026-11-16, Edison: «las fuentes en las imágenes deben ser estrictamente en sistema APA… sin excepción»): el pie de los gráficos que salen a Telegram (avance por nivel y por departamento, la serie de la coyuntura y la que se pide en el chat) y del video de la serie escribe la referencia completa de `apa.py` (autor con su nombre, año, título en cursiva, «[Conjunto de datos]», URL), partida en renglones; la imagen crece lo que pide (el video achica el gráfico) y nada se corta con «…». Antes: «Fuente: MEF, Transparencia…» o una forma breve recortada (`fuente_breve` ya no se usa en el video). `segmentos`, `lineas_pie`, `extra_pie`; avisos guarda `cita_imagen`.

- **La marca de Qillqa en las imágenes del Observatorio** (2026-11-16, Edison: «pon la marca en las imágenes de Telegram también, pero no en las de documentos de gestión documental, sino en las del observatorio»): el pie de los gráficos que salen al tema «Observatorio» de Telegram (avance por nivel y por departamento, la serie de un indicador) y del video de la serie dice a la derecha «Qillqa · fecha», pequeño y gris, donde antes decía «Observatorio de datos» (`graficos.marca`); la fuente sigue entera a la izquierda.

- **Observatorio sin letras ocultas** (2026-11-16, Edison: «revisa en todo Qillqa las letras ocultas y alineaciones»): el nombre de un indicador en la tarjeta de un tema pasa a una segunda línea en vez de cortarse por pocos píxeles.

- **Gestión de datos: datafw entero desde el Observatorio** (2026-11-17, Edison: «todo datafw debemos manejarlo desde el
  Observatorio»; `docs/manejar-datafw.md`). Una vista nueva, solo para el administrador (`?vista=gestion`, «Gestión de
  datos» en el menú), con siete secciones: Fuentes (conectores con su ficha, estado, última adquisición y registro;
  adquirir series del BCRP, un flujo SDMX o un conector masivo, y la actualización general), Catálogo (el SQLite de datafw
  en solo lectura, una fila por archivo, con cobertura, descargas, revisiones, fases, procedencia y variables; o las
  variables del índice), Fases (estado de la 02 a la 11; la 02 y la 03 sobre un archivo), Paquetes (publicar una versión
  nueva, verificar, auditar insumos, llevarlo a un escrito de Yachay por «escritos.v1» o ponerlo en el Observatorio),
  Métodos, Calidad (revisiones con las alteradas primero, fecha de corte; registrar revisiones, auditar el BCRP) y Tareas.
  Nada se reescribe: se lee el catálogo (`qhawana/datafw.py`) y se llaman sus órdenes desde un registro cerrado
  (`qhawana/ordenes.py`), aparte, con su registro (`qhawana/tareas.py`). Lo que escribe o baja de la red se simula primero
  y el servidor lo exige (428 sin simulación vigente; cada simulación vale una orden; una orden que escribe a la vez). API
  en `qhawana/api_datafw.py`; `QHAWANA_PYTHON_DATAFW` elige el python de datafw.
- **«Yachay» donde el Observatorio nombra al simulador** (2026-11-15, fase H de `yachay/docs/propuesta-escritura-en-qillqa.md` §6): «el simulador de Yachay» y «Desde Yachay, «Evidencia» de una norma llega aquí». Las rutas siguen en `/inteligencia`.
- **Los temas de las fichas de caso** (2026-11-14, los tipos de caso de Punku): un recibido trae en «recibidos.v1» `listar`
  los temas de sus fichas (`temas`); `contexto.activos` los cuenta como si su asunto los dijera (una demanda laboral activa
  «empleo» aunque su asunto sea «Saludo y agenda del gremio»).
- **Los envíos del Observatorio, según el despacho** (2026-11-14, Edison; `docs/envios-del-observatorio.md`): la tasa de
  referencia se dibuja en escalones sobre dos años (con 60 días era una recta y un salto) y su variación dice desde cuándo
  regía la cifra anterior; primero Ayacucho y lo nacional, lo complementario solo si el despacho trabaja su tema
  (`qhawana/contexto.py`: documentos, recibidos, proyectos y tareas por capacidades) o si su cambio pasa el umbral, y el
  aviso dice por qué llega; la fuente en APA 7 en el chat, en el aviso del presupuesto y en «Fuente y cómo citar» de la
  página, con el título en cursiva (`qhawana/apa.py`, `apa.ts`).
- **Diseño medido** (2026-11-14, qillqa/docs/plataforma/rediseno-macos.md §Todas las disciplinas): medidas las doce vistas,
  una categoría y la ficha de una variable a 1280 y 375 px, también la letra de los gráficos (la auditoría solo mira el
  HTML). La letra de los SVG en la escala (10, 10,5 y 11,5 px a 11 y 12; peso 500 a 400; sin opacidad en las marcas); los
  rótulos del mapa en 11 px o en el paso más cercano al tamaño de la tesela (`pasoDeLetra`), nunca 8 o 9; la letra sobre
  un relleno (mapa y matriz de correlaciones) elegida por contraste medido (`letraSobre`), con halo del otro color donde
  ninguna llega a 4,5:1 (la cifra gris del mapa daba 3,58; el blanco sobre el tono medio, 4,4); los párrafos de
  introducción a 68ch (`INTRO`; daban 154 caracteres por renglón); las cifras grandes en 24 px; sin rayas en los títulos
  del laboratorio («… en Ayacucho») y de la comparación de periodos («2015 a 2019»).
- **El GIF del Observatorio deja leer el dato** (2026-11-14, Edison): el cierre del video, con la cifra final y su
  variación, dura 4 s (antes 1.5 s); el resto, igual (12.5 s en total; `VERSION` 2 rehace los videos guardados). La
  unidad ya no se repite bajo una cifra que la lleva entera («S/ 3.406 por US$»).
- **La coyuntura diaria** (2026-11-14, `qhawana/coyuntura.py`): una tarea del módulo pone al día cada día los
  indicadores de publicación frecuente de datafw (BCRP: tipo de cambio, tasa de referencia, inflación y desempleo de
  Lima; crédito, depósitos y tributos de Ayacucho) y, con su interruptor encendido, publica en el tema «Observatorio»
  cada dato nuevo con su GIF, una sola vez (lo avisado, en la tarjeta del aviso; la tasa de referencia, solo si
  cambia; a lo más tres por vuelta). Apagado de fábrica; «observatorio.v1» suma `coyuntura`, `coyuntura_ajuste` y
  `coyuntura_encender`. Variables nuevas: `QHAWANA_COYUNTURA`, `QHAWANA_COYUNTURA_ENVIAR`, `QHAWANA_COYUNTURA_HORAS`,
  `QHAWANA_COYUNTURA_DESDE`, `QHAWANA_COYUNTURA_HASTA`, `QHAWANA_ZONA`.
- **Celular, fase 2** (2026-11-13): el deslizador de año navega al soltar (no en cada paso); los valores de los gráficos se ven con un toque y se quedan hasta tocar fuera.
- **Diseño medido** (2026-11-13, qillqa/docs/plataforma/rediseno-macos.md §Todas las disciplinas): títulos en la escala (23,2 y 19,2 px a 24 y 20; 20,8 y 17,6 a 20 y 16); las cifras del embudo fiscal con su propio fondo (blancas, quedaban a 1,26:1 sobre una barra corta).
### 2026-11-12 · Escala de diseño de Qillqa

- Tamaños y pesos escritos a mano llevados a la escala de `qillqa/frontend/src/diseno.ts` (letra 11 a 24 px; pesos
  400, 600 y 700; el 500 pasa a 400); colores fijos y controles de menos de 24 px corregidos donde la medición los
  encontró (qillqa/docs/plataforma/rediseno-macos.md §Tercera fase).

- **`observatorio.v1` ofrece `departamentos()`** (2026-11-12, «Asistente · funciones que faltan en los contratos» de
  Qillqa): los departamentos del índice, [{clave, nombre}]; el chat los deducía del resumen o de un indicador.

### Añadido

- **El Observatorio cruza por departamento** (2026-11-12, auditoría de integraciones de Qillqa, pendiente 12): los
  indicadores declaran el enlace «departamento»; el expediente consolidado de un departamento trae sus cifras.

- **Los filtros del Observatorio con el panel común de Tiqsi** (2026-11-10; fase 7 del plan de los filtros que aprobó
  Edison): Explorar, el diccionario y el catálogo de paquetes del laboratorio de datos y el gasto por función del
  laboratorio fiscal dejan sus barras de un solo valor por `FiltrosFacetados`. Varias categorías, fuentes o territorios a
  la vez (O dentro de un filtro, Y entre filtros); cada opción cuenta con los demás filtros puestos; rangos del primer y del
  último año con dato y de la última cifra; «(sin dato)» como opción (86 variables no declaran frecuencia). El diccionario
  suma el paquete y la calidad que detectó datafw (faltantes, duplicados, cambios). Lo elegido viaja en `&f=`, se guarda
  como consulta de cada pantalla y los enlaces de antes (`&tema=`, `&t=`, `&u=`, `&tipo=`, `&i=`, `&terr=1`, `&anio=`)
  abren lo mismo. Tocar un tema de una tarjeta de paquete lo suma al filtro. Lo puro en `facetasObservatorio.ts` con
  pruebas en `web/pruebas/facetas.test.ts` (con el motor real de Tiqsi).
- **Mi colección en la cuenta** (2026-11-10): con el anfitrión, las vistas guardadas son consultas guardadas de la cuenta
  (servicios `consultas.*`, vista `observatorio_coleccion`, solo para quien las guarda), así que se ven en el celular y en
  la laptop. La primera vez, lo que el navegador tenía se sube sin repetir y no se borra; sin el anfitrión o para el
  invitado, todo sigue en el navegador. La fecha «guardada el» es la local (con UTC, de noche ya era mañana).
- **El Observatorio en el Generador de consolidados** (2026-11-10): «observatorio.v1» ofrece `fuentes()` y
  `consolidado()` con dos fuentes, `observatorio_variables` (1468: categoría, unidad, fuente, frecuencia, clase de cifra,
  paquete y versión de datafw, periodo, territorios, última cifra del Perú y calidad) y `observatorio_indicadores` (13 914:
  cada variable en cada territorio con su cifra, su periodo, su nivel y su departamento). Cada fila trae su procedencia
  («datafw: endes@v3 · INEI») y el enlace a su ficha. `qhawana/consolidados.py`, con pruebas en `tests/test_consolidados.py`.

- **El video corto de una serie** (2026-11-10, Edison: «videos bien cortitos sobre el comportamiento histórico o temporal
  de una variable… muy ejecutivo y elegante para el despacho»): `video(clave, territorio, componente)` en
  «observatorio.v1» devuelve la ruta de un MP4 de diez segundos (1280 × 720, 30 cuadros, H.264 yuv420p con `+faststart`,
  sin audio; unos 200 KB) con el mismo dibujo del PNG: la línea avanza periodo a periodo, el último punto crece y cierra
  con la cifra final y su variación frente al periodo anterior en palabras. `qhawana/video.py`: cuadros con Pillow (la parte
  fija sale de `graficos.disponer_serie`, nuevo), unidos con ffmpeg del sistema por una tubería con tiempo límite; caché por
  huella en `<QHAWANA_DIR>/avisos/videos`. None con menos de tres puntos o sin ffmpeg. Pruebas en `tests/test_video.py`
  (la de ffmpeg de verdad se salta sin él).

- **«observatorio.v1», lo que el Observatorio ofrece a quien conversa** (2026-11-10; lo pide el bot del despacho para sus
  órdenes de consulta en el chat y en Telegram): el primer contrato del módulo (`qhawana/contrato.py`, `ofrece` en el
  manifiesto), de solo lectura sobre `indice.json` y `tema-*.json` de `QHAWANA_DIR`. `temas()` da los temas con sus
  cuentas; `buscar_indicador(texto)` busca con la regla de la web (sin tildes, con sus sinónimos y con el territorio dentro
  del texto, «anemia ayacucho») y trae la última cifra, la unidad, el periodo y la fuente; `indicador(clave)` da la ficha
  con su serie, su cita, su nota y el enlace a su vista; `resumen()`, las destacadas de cada tema y la foto del presupuesto
  de los avisos; `grafico(clave)`, el PNG de la serie (`graficos.serie`, con Pillow: no entra ninguna dependencia) o None
  si la serie no tiene dos puntos. Los rechazos son `ValueError` con un mensaje para la persona; pedir una provincia o un
  distrito responde que de ese nivel no hay fuente. Pruebas puras en `tests/test_contrato.py` (una compara los sinónimos
  con los de `datos.ts`).

- **Los avisos del Observatorio, con sus gráficos** (2026-11-09, Edison: «enviar imágenes o gráficos actualizados
  periódicamente y cuando haya cambios relevantes, por ejemplo en los presupuestos… presentación clara, elegante y
  profesional»; `../qillqa/docs/decisiones.md` §Los avisos del Observatorio): la primera tarea del módulo
  (`qhawana/avisos.py`, `bucle` en el manifiesto, que aprovecha «conversaciones.v1»). Cada 6 horas lee la ejecución del
  presupuesto en los datos exportados (avance por nivel de gobierno y por departamento, PIM, corte), compara su huella con
  la del último aviso y, si el cambio importa (corte o año nuevo, 0.5 puntos en un nivel, 1 % del PIM, 2 puntos en un
  departamento) o pasaron 7 días, publica en el tema «observatorio» un texto breve y dos PNG (`qhawana/graficos.py`, con
  Pillow y los tokens de la web) que el chat sube debajo del aviso en Telegram. Lo avisado viaja en la tarjeta del aviso.
  `python -m qhawana.avisos` simula sin publicar. Pillow entra como dependencia (la versión de Qillqa). Pruebas puras en
  `tests/test_avisos.py`.

### Cambiado

- **Nada de nubes de pastillas** (2026-11-08, Edison: «es muy abrumador… intuitivos y fáciles de manejar»; `../qillqa/docs/decisiones.md`
  §Nada de nubes de pastillas): en el laboratorio de datos, las instituciones y los temas de cada paquete van en una línea de
  texto (los temas como enlaces), los nombres repetidos y las variables de un grupo duplicado son una lista (`ListaCatalogo`
  de Tiqsi web); en las vistas, «para empezar» y «otras partes» de una variable también; la categoría al explorar es un desplegable, y los datos de una variable, de las alertas macro, de las brechas territoriales y los estadísticos del laboratorio van en texto.

- **«Territorial» pasa a llamarse «Desarrollo» en el menú** (2026-10-31, Edison: «hay dos nombres similares, cambiar uno»): junto a «Territorios» (el perfil de un departamento) se confundían. La dirección `?vista=territorial` no cambia.

### Añadido

- **El laboratorio de desarrollo territorial** (2026-10-31, Edison: «¿esto?: empleo, ingresos, pobreza y productividad; inversión pública e infraestructura; educación, salud y acceso a servicios; desigualdades entre territorios y grupos; mapas interactivos y análisis espacial»; propuesta del laboratorio §05): la vista `?vista=territorial` y «Desarrollo» en el menú, sobre las variables con cobertura departamental que datafw ya entrega y la geometría oficial. Lo puro, en `territorio.ts` con pruebas.
  - **Brechas** (`sec=brechas`): un departamento frente al Perú en ocho dimensiones por regla declarada (`DIMENSIONES`: empleo e ingresos, pobreza y desigualdad, productividad, inversión pública, educación, salud, servicios, seguridad), cada variable con su valor, la diferencia con el Perú, su puesto entre los departamentos con dato (el primero es el mejor según el sentido de la variable) y el resumen de dónde está más rezagado; la productividad laboral se calcula como PBI real por ocupado desde las curvas del BCRP.
  - **Mapa y ranking** (`sec=mapa`): una variable y un año con deslizador: el mapa coroplético, el ranking y la evolución del departamento frente al Perú y a sus áreas urbana y rural.
  - **Desigualdad** (`sec=desigualdad`): la dispersión entre departamentos año por año (coeficiente de variación, Gini entre departamentos, razón mayor/menor, extremos con nombre) con su lectura de convergencia, y los grupos de población (área, región, sexo, edad) frente al Perú donde la variable los trae.
  - **Análisis espacial** (`sec=espacial`): la vecindad por fronteras compartidas en la geometría oficial (`vecinos`), la **I de Moran** con pesos de contigüidad estandarizados por fila y su z bajo normalidad (`moran`), la lectura en una frase y los cuadrantes locales (alto-alto, bajo-bajo, alto-bajo, bajo-alto) en el mapa y en la tabla con los vecinos de cada departamento.
- **El laboratorio fiscal y presupuestario** (2026-10-31, Edison: «¿esto?: ingresos tributarios y no tributarios; presupuesto institucional, modificaciones y ejecución; gasto por función, programa, nivel de gobierno y territorio; déficit, deuda, intereses y sostenibilidad; costos fiscales de propuestas; distinguir aprobado, modificado, certificado, comprometido, devengado y pagado»; propuesta del laboratorio §04): la vista `?vista=fiscal` y «Fiscal» en el menú, sobre las series del SIAF, el BCRP y la SUNAT que datafw ya entrega. Lo puro, en `fiscal.ts` con pruebas.
  - **Ingresos** (`sec=ingresos`): presión tributaria, IGV, renta e ingresos corrientes del Gobierno Central (% del PBI) y lo no tributario como diferencia, dicho como aproximación; la recaudación de tributos internos de la SUNAT por departamento, por año.
  - **Presupuesto** (`sec=presupuesto`): la **cadena del gasto** de un territorio, un año y un nivel de gobierno, PIA → PIM → certificado → comprometido → devengado → girado, cada etapa con su monto, su % del PIM y su definición (no son intercambiables; «ejecutado» es devengado sobre PIM); el avance por nivel a lo largo de los años y cuánto cambia el presupuesto durante el año (PIM − PIA).
  - **Gasto** (`sec=gasto`): por función (devengado y avance), por nivel de gobierno (la composición) y por territorio (devengado por habitante en el mapa coroplético); por programa presupuestal no hay serie en el acervo, y se dice.
  - **Deuda y sostenibilidad** (`sec=deuda`): deuda bruta, neta, externa e interna; resultado económico, saldo primario e intereses; y la aritmética de la sostenibilidad con tres deslizadores (r implícita, g nominal, saldo primario, cada uno con su dato de partida): la deuda a diez años y el saldo primario que la estabiliza, con ficha reproducible.
  - **Costos y escenarios** (`sec=costos`): un costo en soles frente al PIM y el devengado del año, una función, el PBI y la población; «Abrir el simulador con esta referencia» lleva el PIM del año, con su cita, como referencia del simulador de Inteligencia Legislativa.
- **El observatorio macroeconómico** (2026-10-31, Edison: «¿y esto?: indicadores y tasas de crecimiento; descomposición de tendencias y ciclos; comparaciones históricas y regionales; escenarios macroeconómicos con supuestos explícitos; alertas estadísticas»; propuesta del laboratorio §02): la vista `?vista=macro` y «Macro» en el menú, sobre las series que datafw ya entrega (BCRP, INEI, MEF). Lo puro, en `macro.ts` con pruebas; nada en el servidor.
  - **Panorama** (`sec=panorama`): ocho bloques por regla declarada (`BLOQUES`: crecimiento, inflación, empleo, tipo de cambio, inversión y productividad, sector externo, condiciones monetarias, fiscal), cada serie con su último dato, el cambio frente al periodo anterior y frente a un año atrás (puntos si es tasa, % si es nivel) y su minigráfico.
  - **Tendencia y ciclo** (`sec=tendencia`): la serie, su tendencia por el filtro de Hodrick-Prescott (λ 100 anual, 1 600 trimestral, 14 400 mensual; resuelto en banda, O(n)), el ciclo (en % de la tendencia o en puntos), la media móvil de un año y, si es un nivel, sus tasas interanual y frente al periodo anterior; últimos 10, 20, 30, 50 años o toda la serie.
  - **Comparaciones** (`sec=comparar`): dos ventanas históricas (media, desviación, mínimo y máximo con su periodo, primero y último, crecimiento medio anual compuesto) y el atajo al ranking por departamento cuando la variable lo tiene.
  - **Escenarios** (`sec=escenarios&esc=`): hasta tres sobre el último dato, cada uno con un solo supuesto a la vista (tasa anual para un nivel, puntos por año para una tasa) movido con deslizador; el inercial repite la tendencia de cinco años; gráfico de lo observado y las trayectorias, tabla al final del horizonte y ficha reproducible con los supuestos. Nunca una predicción.
  - **Alertas** (`sec=alertas`): por reglas fijas sobre todas las series de los bloques: salto (el último cambio a más de dos desviaciones de los cambios de diez años), máximo o mínimo de cinco años, cambio de signo de una tasa, racha de cinco movimientos, serie desactualizada; por tipo y por bloque, cada una abre su ficha.
- **El laboratorio de datos** (2026-10-31, Edison: «¿ya tenemos esto?: catálogo por institución, tema, territorio y periodo; diccionario de variables y unidades; comparación de definiciones y cobertura temporal; detección de faltantes, duplicados y cambios metodológicos; trazabilidad hasta la fuente original»; propuesta del laboratorio §01): la vista `?vista=datos` y «Datos» en el menú, sobre lo que datafw exporta de más desde el mismo día (`per`, `fal`, `cam`, `dup` por variable; la ficha de cada paquete; `catalogo.json`).
  - **Catálogo** (`sec=catalogo`): los 48 paquetes con institución, temas, variables, territorios, periodo, frecuencias, versión, fecha e insumos; filtros por institución, tema, periodo (un año con datos), territorio de trabajo y texto. Cada paquete (`est=`) con su **trazabilidad**: la cadena fuente original → descarga de datafw → paquete con firma → esta pantalla, y la tabla de insumos (conjunto, rol, institución, formato, versión, tamaño, fecha de descarga, SHA-256, periodo, enlace al portal), más sus variables.
  - **Diccionario** (`sec=diccionario`): todas las variables con unidad, clase de cifra, fuente, paquete, periodo y territorios; filtros por texto, tema, unidad, tipo y fuente; marcas de «duplicada» y «faltantes»; CSV de lo filtrado.
  - **Definiciones** (`sec=definiciones&vs=`): hasta cuatro variables lado a lado (unidad, fuente, publicación, método, procesamiento, universo, base, empalme, comparabilidad, frecuencia, periodo, territorios, faltantes, cambios, paquete, conjunto de datos), con la marca «difiere» en cada fila que no coincide, y la **cobertura temporal** año por año de cada una en su territorio (`GraficoCobertura`); los nombres repetidos entre paquetes, como punto de partida.
  - **Calidad** (`sec=calidad&de=`): las variables con **faltantes** (periodos sin dato entre el primero y el último, con la muestra), los **grupos de duplicados** (el mismo nombre en más de un paquete: misma unidad, o definiciones distintas) con «Comparar definiciones», y las variables con **cambios metodológicos declarados** (comparabilidad, empalme, revisiones, año al corte, estado de la serie); por tema.
  - **La ficha técnica** de cada variable suma el insumo del catálogo del que sale (institución, formato, versión, tamaño, descarga, SHA-256, enlace a la fuente), la firma del paquete con «Ver el paquete y sus insumos», la cadena de trazabilidad y la cobertura con sus faltantes. Lo puro, en `catalogo.ts` con pruebas.
- **«Simular con esta cifra»** (2026-10-31, el simulador de políticas de Inteligencia Legislativa, espacio E): en la ficha de una variable, la última cifra del territorio principal abre un escenario nuevo del simulador con esa cantidad, su unidad, la etiqueta y la cita del Observatorio como fuente (`analisis.enlaceSimulador`, con prueba).
- **El laboratorio de evidencia** (2026-10-31, Edison: «el laboratorio de evidencia se implementa en el módulo del Observatorio que ya tenemos»; propuesta del laboratorio de Inteligencia Legislativa §D): la vista `?vista=laboratorio&sec=…` y su entrada «Laboratorio» en el menú, sobre los datos que ya entrega datafw y sin backend nuevo.
  - **Mapa** (`sec=mapa`): el Perú por departamento, un año, en valor, brecha con Perú o variación anual, con cinco clases (cuantiles; divergentes alrededor de cero) y su leyenda; dos años lado a lado; tocar un departamento abre la ficha. Nació en teselas (`analisis.TESELAS`: una por departamento en su lugar aproximado) y el mismo día pasó a **coroplético** (abajo).
- **El mapa coroplético con la geometría oficial** (2026-10-31, Edison: «sí, descárgala»): datafw descargó los límites departamentales del INEI por el geoservidor del MINAM y los exporta simplificados en `geometria.json`, junto a los demás datos (`../datafw/tools/geometria.py`; 25 departamentos, 4 789 vértices, 85 KB, la cita de la fuente). La API lo sirve en `GET /api/observatorio/datos/geometria.json`; `GraficoMapa` lo proyecta (equirrectangular con la latitud media corregida: `analisis.proyector`, `caminoDe`, `altoMapa`) con el rótulo de cada departamento en su punto interior y la cifra si cabe; los que no caben (Callao, Tumbes) hablan al pasar. Si el archivo falta, las teselas de siempre. La ficha y el pie citan la fuente y la fecha de descarga.
  - **Series y marcas** (`sec=series`): hasta cuatro variables en un territorio con **marcas en el tiempo** (`marcas=AAAA-MM-DD:texto|…`): la fecha de una norma, de un programa, de un hecho; una línea vertical con su rótulo en el gráfico (`GraficoLineas` admite `marcas`) y la tabla de **medias antes y después** de cada marca (hasta 2, 3 o 5 periodos a cada lado). Dicho en pantalla: la coincidencia temporal no demuestra causalidad.
  - **Distribución** (`sec=distribucion`): el histograma de un año entre departamentos (clases de Sturges) con su resumen (media, mediana, desviación, coeficiente de variación, mínimo y máximo con nombre, el territorio propio) y las cajas con bigotes año por año (cuartiles, bigotes a 1,5 RIC, atípicos con nombre).
  - **Tabla dinámica** (`sec=tabla`): territorios × años de una variable, o territorios × variables de un año; orden por cualquier columna, promedio por fila, transponer; se copia a Word o Excel y se baja en CSV.
  - **Correlaciones** (`sec=correlacion`): la matriz de Pearson entre dos y ocho variables sobre los departamentos de un año (al menos cinco pares), los pares de más a menos fuerte, y cada celda abre la dispersión de ese par en Comparar.
  - **La ficha reproducible**: cada mesa copia con un botón qué variables se usaron (unidad, fuente, estudio y versión), qué territorios y periodos, la transformación, las marcas, la fecha de los datos y el enlace que reabre el análisis.
  - Lo puro, en `web/src/componentes/observatorio/analisis.ts` con sus pruebas (`npm run web:pruebas`, node --test); los gráficos nuevos (`GraficoMapa`, `LeyendaMapa`, `GraficoHistograma`, `GraficoCajas`, `GraficoMatriz`) en `graficos.tsx`, SVG propio como los demás.
  - Desde Inteligencia Legislativa, «Evidencia» en la ficha de una norma abre esta vista con la fecha de la norma ya marcada.

### Cambiado

- **El Observatorio es una pantalla del anfitrión, no una página en un marco** (2026-10-27; datafw decisiones §7.81):
  datafw entrega los datos por partes (`tools/observatorio_datos.py`: un índice y un archivo por tema) y la web de
  Qhawana los dibuja con los componentes, la letra, el modo y los avisos del anfitrión. `python -m qhawana.generar
  --aplicar` escribe `datos/` y `estado.json`; la página clásica de datafw, solo con `--pagina`. La API sirve
  `/api/observatorio/datos/{indice|tema-<clave>}.json` (con su `.gz` si el navegador lo acepta).
- **Vistas**: Inicio (las ocho categorías con las cifras del territorio elegido, todas con el mismo peso), Tema,
  Explorar, la ficha de cada variable, Comparar (territorios, variables y la relación entre dos), Territorios (el
  perfil de un departamento), Mi colección (con modo presentación e informe imprimible), Fuentes y Método. Nueve
  presentaciones (evolución con banda de confianza, ranking, mapa de calor, múltiplos, antes y después, puestos,
  brecha, composición y tabla) y la dispersión con su correlación; transformaciones (índice 100, variación, brecha
  con Perú); lectura automática descriptiva; descargar CSV, PNG y SVG; copiar la tabla, la cita y el enlace. Todo el
  estado en la dirección: un enlace copiado abre la misma vista. Los enlaces anteriores (`?vista=catalogo`,
  `?ir=ind-…`, `?ir=tema-…`) siguen sirviendo.

### Añadido

- **Qhawana nace** (2026-10-22, fase 10.3 de Qillqa): el Observatorio de datos sale de Qillqa (commit `9dc219d`) con su
  backend (`qhawana/`: API, configuración, tema, generador, manifiesto y arranque solo), sus pruebas, su paquete web
  `@qillqa/qhawana`, su página sola y la receta de su demo (`demo/`, sobre `tiqsi.demo`); su prueba de fronteras exige
  que no importe nada de Qillqa.
