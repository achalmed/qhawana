---
tipo: doc
titulo: "Manejar datafw desde el Observatorio: qué se lee, qué órdenes se lanzan y cómo se confirman"
estado: activo
genero: explicacion
---
# Manejar datafw desde el Observatorio

Pedido de Edison del 2026-11-17: «en el Observatorio deben estar incluidas todas sus capacidades de datafw; todo datafw
debemos manejarlo desde el Observatorio». La **Gestión de datos** (`?vista=gestion`, solo el administrador) maneja datafw
entero sin reescribirlo: **lee** su catálogo y sus carpetas, y **llama** a sus órdenes. Nada de lo que datafw hace se hace
de nuevo aquí.

## 1. Qué hay en cada sección

| sección | qué muestra | qué se puede lanzar |
|---|---|---|
| Fuentes | los conectores (una institución cada uno) con sus fichas de `sources/`, su estado (verificada, por verificar, rota), su última adquisición y su registro de `logs/` | adquirir series del BCRP, un flujo SDMX o los datasets de un conector masivo; la actualización general (`tools/actualizar.sh`) |
| Catálogo | `catalog/catalogo.sqlite`: una fila por archivo (la vigente), con su cobertura (almacén), sus descargas, sus revisiones, el estado de cada fase, su procedencia (`_procedencia.csv`) y sus variables; o las variables del índice (`indice_variables.sqlite`) | la fase 02 o 03 del archivo; los huecos y revisiones de una serie del BCRP; actualizarla |
| Fases | las fases 02 a 11, qué hace cada una | el estado de cada fase (`listar`, `estado`); la 02 o la 03 sobre un archivo de `data/raw/` |
| Paquetes | los paquetes de `resultados/estudios/` con sus versiones y lo que registró el catálogo (`resultados`) | publicar una versión nueva; verificar su firma; auditar sus insumos; **llevarlo a un escrito de Yachay**; **ponerlo en el Observatorio** |
| Métodos | los módulos de `metodos/` con su cabecera (Objetivo, Método, Fundamento, Alternativa, Límite) | — |
| Calidad | las series con revisiones (las alteradas primero: cambió un valor ya publicado), su fecha de corte y su último veredicto | registrar revisiones (`tools/revisiones.py`); auditar el acervo del BCRP (`tools/auditar_bcrp.py`) |
| Tareas | todo lo lanzado desde aquí, con su orden, quién, cuándo y su registro | — |

## 2. Simular antes de aplicar (lo exige el servidor)

Lo que escribe en disco o baja de la red se **simula primero** y se confirma después de leer la simulación; lo exige
`qhawana/tareas.py`, no solo la pantalla:

- la simulación que termina bien deja la **huella** de la orden real (sha256 de sus argumentos); la orden real sin su
  huella vigente (30 minutos) responde **428**;
- cada simulación autoriza **una** orden real: aplicar otra vez pide simular otra vez;
- **una** orden que escribe a la vez (el catálogo SQLite de datafw tiene una sola puerta, `registro.upsert_dataset`): 409.

Tres maneras de simular (`qhawana/ordenes.py`):

| modo | cuándo | qué ve la persona |
|---|---|---|
| bandera | la orden de datafw simula: `-d` de los conectores, `--dry-run` de `actualizar.sh`, el estudio sin `--publicar`, `revisiones.py` sin `--aplicar`, `qhawana.generar` sin `--aplicar` | la salida de la simulación |
| plan | la fase 02 o 03 escribe al correr y datafw no tiene simulación para ella | qué orden correrá, qué escribe (`data/audited/`, `data/metadata/` y su tabla del catálogo) y que no cambia el original |
| lectura | solo lee (verificar, auditar, el estado de las fases, la calidad de una serie) | corre de una |

Las órdenes salen de un **registro cerrado** de acciones: cada una valida sus parámetros (códigos del BCRP, un conector que
existe y es de su familia, un estudio que existe, una ruta dentro de `data/raw/` sin «..») y arma la lista de argumentos;
nunca una línea de shell. Corren como el servidor, con su entorno (el de su `.env`), en la carpeta de datafw, aparte (como
la compilación); el registro va a `QHAWANA_DIR/gestion/registro/<id>.log` y el estado a `gestion/tareas.json`. Una orden
que corría cuando la API se reinició queda «interrumpida».

## 3. De un paquete a donde se usa

- **A un escrito de Yachay**: el Observatorio lista los escritos que la persona ve por **«escritos.v1»** (Yachay, con la
  regla de la fase A: un trabajo personal solo para su dueño) y abre el elegido con `?datos=<estudio>@<vN>`; allí se abre
  «Cifras y tablas» con ese paquete elegido y su plan (qué cambia en lo escrito) y se importa con la orden de escritura
  (`reporting/main.py importar`), como en la fase D. Sin Yachay en el anfitrión, el botón lo dice.
- **A una vista del Observatorio**: «Ponerlo en el Observatorio» corre `python -m qhawana.generar` (simula) y después con
  `--aplicar` (escribe `QHAWANA_DIR/datos`); al terminar, la pantalla pide recargar y el paquete se ve en Datos.

## 4. Qué no hace (límite honesto)

- **No crea un estudio nuevo**: un estudio es código (`resultados/estudios/<slug>/estudio.py`) con su fundamento; aquí se
  publican versiones de los que existen.
- **No corre las fases 04 a 11**: cada una corre con la decisión de una persona escrita en su spec (`specs/clean/`,
  `specs/transform/`, `specs/modelo/`); aquí se ve su estado.
- Los conectores sin receta en la pantalla (INEI, ESCALE, MEF, PNDA, CEPAL…) se ponen al día con la actualización general,
  que también simula primero.
- La unidad de una serie no está en el catálogo de datafw (vive en los paquetes); el catálogo dice frecuencia y periodo.
- Las órdenes que necesitan pandas corren con `QHAWANA_PYTHON_DATAFW` o el `python3` del PATH del servidor (el de Qillqa
  lleva el de conda); sin él, la cabecera de la sección lo dice. Los conectores son stdlib y corren con el del servidor.
- Toda orden de un conector, también su simulación, escribe una línea en `logs/` de datafw; algunas simulaciones piden a
  la fuente qué hay (sin bajar los datos).

## 5. Cómo se ensaya sin tocar producción

Con una **copia** de datafw (un worktree desacoplado de `main` con su propio `data/raw/` y una copia del catálogo hecha
con `sqlite3 … ".backup …"`: datafw resuelve sus rutas por la ubicación de su código, así que todo lo que corre ahí escribe
ahí), una copia de escritura (un worktree con `sparse-checkout` de lo que importa y un informe) y una carpeta propia de
`QHAWANA_DIR`; la API privada con el entorno de la instancia de prueba y `DATAFW_DIR`, `WRITING_DIR` y `QHAWANA_DIR`
apuntando a las copias (`QHAWANA_AVISOS=0`, `QHAWANA_COYUNTURA=0`: nada al chat). El ensayo del 2026-11-17 adquirió
PM04860AA del BCRP, corrió la fase 02 sobre ella, publicó `regimenes-crecimiento-peru@v2`, la importó en un informe y la
puso en el Observatorio, a 1440 y 375 px.
