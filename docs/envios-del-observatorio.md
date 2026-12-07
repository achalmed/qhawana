---
tipo: doc
titulo: "Los envíos del Observatorio al chat: qué se manda, por qué y con qué fuente"
estado: activo
genero: explicacion
---
# Los envíos del Observatorio al chat

Qué datos manda el Observatorio al tema «Observatorio» del chat (y a su grupo de Telegram), en qué orden, por qué llega
cada uno y cómo cita su fuente. Pedido de Edison del 2026-11-14 tras ver los primeros envíos: la tasa de referencia
«casi vacía», la fuente no en APA, datos de Lima y nada según lo que el despacho trabaja. Qué series hay, de qué fuente
y con qué prioridad, lo dice la tabla de datafw (`docs/coyuntura.md`, decisiones §7.103); aquí, cómo las usa Qhawana.

## 1. La tasa de referencia y la ventana de cada cifra

No faltaban datos: la serie `PD12301MD` traía sus 60 días hábiles completos (los «n.d.» de los feriados se descartan).
El problema era la ventana: la tasa se publica cada día pero cambia a lo más una vez al mes, así que 60 días eran una
recta y un salto. datafw ahora trae unos dos años y la declara `forma: escalon`; Qhawana (`coyuntura.escalones`) dibuja
solo sus quiebres (el primer día, el último de cada cifra y el primero de la siguiente), el subtítulo dice los meses que
cubre y la variación se dice frente a la cifra que regía antes y desde cuándo («0.25 puntos porcentuales más que la
cifra vigente desde el 12 set 2025 (4.25 %)»), también en el cierre del GIF (`video.hacer(cambio=…)`).

## 2. Qué se manda y en qué orden

Cada indicador trae de datafw su `prioridad`, sus `temas` y, si aplica, su `umbral`. `coyuntura.motivo` (puro) decide:

| prioridad | se manda | motivo que dice el aviso |
|---|---|---|
| 1 Ayacucho | siempre que hay dato nuevo | si un tema del despacho lo toca, lo nombra |
| 2 nacional | siempre que hay dato nuevo | ídem |
| 3 complementario (Lima, sectorial) | solo si el despacho trabaja uno de sus temas, o si su último cambio pasa el umbral | «Va con lo que trabaja el despacho: …» o «Va por la coyuntura: el último cambio pasa de …» |

El orden (`coyuntura.orden`): Ayacucho, luego lo nacional, luego lo complementario; dentro de cada uno, primero lo que
toca más temas activos. Siguen las reglas de antes: un dato se avisa una vez, la tasa solo si cambia, a lo más tres por
pasada. La clave de cada serie cabe en la entidad del chat («observatorio:coyuntura-<clave>», 40 caracteres tras los
dos puntos en Rimay): una más larga se guardaba sin entidad y se habría repetido en cada pasada, así que
`coyuntura.entidad_valida` la descarta con un aviso en el registro. Un `coyuntura.json` viejo (sin prioridad) cuenta todo como nacional: nada se pierde si datafw va por detrás.

## 3. El contexto del despacho (`qhawana/contexto.py`)

Qhawana no importa nada de Qillqa: lee por capacidades de Tiqsi, de solo lectura, que el manifiesto declara en
`aprovecha` (sin ellas, el contexto sale vacío y se manda lo básico):

| fuente | capacidad y llamada | qué texto mira |
|---|---|---|
| documentos de las últimas tres semanas | «documentos.v1» `listar({"desde": …})` | asunto, sumilla, etiquetas |
| recibidos de Mesa de Partes de las últimas tres semanas | «recibidos.v1» `listar({"desde": …})` | asunto, materia, etiquetas |
| proyectos de ley que siguen en el despacho | «proyectos.v1» `pendientes()` | título, materia, etiquetas |
| tareas abiertas | «tareas.v1» `listar()` | título, descripción, etiquetas |

Cada tema (`TEMAS`: presupuesto, inversión, tributos, empleo, pensiones, precios, financiero, producción, agro, minería,
energía, comercio, educación, salud) tiene raíces de palabra sin tildes; las de tres letras o menos y las marcadas con
«=» valen solo como palabra entera («casa» no es CAS, «plataforma» no es plata). Un tema está activo si lo tocan al
menos dos asuntos distintos. Nada se guarda: se arma en cada pasada y se cuenta en el aviso («presupuesto y gasto
público (3 documentos y 1 proyecto de ley)»). Educación y salud se detectan pero aún no tienen serie de coyuntura (la
tabla de datafw dice qué falta).

**La coyuntura nacional** entra por el `umbral` que datafw declara en la unidad del indicador: un salto del tipo de cambio
(0.05 S/ por US$ en un día) o de la inflación del mes de Lima (0.5 pp) llega aunque nadie en el despacho trabaje el tema.

## 4. La fuente en APA 7

- **Coyuntura**: datafw arma la referencia de cada serie (`cita`): autor institucional, año, título de la serie como lo
  publica el BCRP, «(Serie CÓDIGO) [Conjunto de datos]», BCRPData, «Recuperado el … de» (es una base que cambia) y la
  página pública de la serie. El aviso la pone bajo «🏛️ *Fuente*» y, si el BCRP solo difunde la cifra, «Datos de
  origen: INEI.». El pie del gráfico va breve con la misma forma («BCRP (2026). BCRPData, serie PD12301MD, con datos de
  INEI»).
- **Los demás avisos y la página**: los paquetes de datafw escriben su fuente de varias formas y no se reescriben
  (un paquete publicado es inmutable); `qhawana/apa.py` y su espejo `web/src/componentes/observatorio/apa.ts` las llevan
  al mostrarlas a «Autor. (Año). *Título* [Conjunto de datos]. URL» (despliegan siglas, toman el año de la fuente o del
  paquete, «s. f.» si no hay). Lo usan el aviso del presupuesto (`avisos.py`) y la tarjeta «Fuente y cómo citar» de la
  ficha de cada variable. Las dos reglas prueban los mismos casos (`tests/test_apa.py`, `web/pruebas/apa.test.ts`).
- **Cursiva**: la página la pone en el título. El chat y su grupo de Telegram solo tienen negritas (rimay
  `telegram.formato_html`), así que ahí la referencia va en redonda; llevar la cursiva al chat es un cambio de Rimay
  (su web y su puente), pendiente.

## 5. Cómo se prueba sin publicar

```bash
QHAWANA_DIR=<copia> .venv/bin/python -m qhawana.coyuntura --salida DIR --coyuntura <copia>/datos/coyuntura.json
.venv/bin/python -m qhawana.contexto --texto "Solicito ampliación presupuestal para la obra de Huanta"
```
