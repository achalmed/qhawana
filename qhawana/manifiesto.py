"""qhawana/manifiesto.py — el manifiesto del Observatorio de datos (proyecto Qhawana; fase 10.2b de docs/plataforma/propuesta-repositorios.md,
2026-10-20).

Q1 (hecha): su configuración, su generador y su API. Q2: su web aislada y su página sola. Desde el rediseño del
2026-10-27 datafw entrega los datos por partes (generar.py) y la web los dibuja como pantalla del anfitrión (sin marco);
la API sirve los datos y su estado desde QHAWANA_DIR. No tiene base de datos ni necesita nada del anfitrión.

Desde el 2026-11-09 tiene una tarea, los avisos del Observatorio (`qhawana/avisos.py`): aprovecha «conversaciones.v1»
para publicar en el tema «observatorio» del chat, con sus gráficos; sin el chat, la tarea no hace nada.

Desde el 2026-11-10 ofrece «observatorio.v1» (`qhawana/contrato.py`): los temas, la búsqueda de indicadores, la ficha
con su serie, el resumen, el gráfico de una serie y su video corto (`qhawana/video.py`), de solo lectura sobre sus datos,
para quien conversa (el bot de la entidad).

Desde el 2026-11-14 tiene otra tarea, la coyuntura (`qhawana/coyuntura.py`): cada día pone al día los indicadores de
publicación frecuente (datafw, BCRP) y, con su interruptor encendido, publica cada dato nuevo con su GIF: primero
Ayacucho y lo nacional; lo complementario, si el despacho trabaja su tema (`qhawana/contexto.py`) o si su cambio pasa
el umbral.
"""
from __future__ import annotations

from tiqsi import Manifiesto

from qhawana import api as observatorio
from qhawana import api_datafw
from qhawana import avisos
from qhawana import contrato
from qhawana import coyuntura

VERSION = "0.1.0"

MANIFIESTO = Manifiesto(
    id="observatorio", nombre="Observatorio de datos", version=VERSION, contrato="^0.1",
    # Desde el 2026-11-17 también maneja datafw (`qhawana/api_datafw.py`, solo el administrador; docs/manejar-datafw.md).
    routers=[observatorio.router, api_datafw.router],
    # Los prefijos con que se apaga (los del registro de módulos encendibles, servicios/modulos.py).
    prefijos=("/api/observatorio",), publico=True,
    # Lo que ofrece a los demás módulos, por nombre (qhawana/contrato.py): solo lectura de sus datos.
    ofrece={"observatorio.v1": contrato.OBSERVATORIO_V1},
    # Desde el 2026-11-14 lee de qué trabaja el despacho (`qhawana/contexto.py`) para mandar los indicadores que le sirven:
    # solo lee, y sin esas capacidades la coyuntura manda lo básico.
    aprovecha=("conversaciones.v1", "documentos.v1", "recibidos.v1", "proyectos.v1", "tareas.v1", "escritos.v1"),
    # Los avisos del presupuesto (2026-11-09) y la coyuntura diaria con su GIF (2026-11-14, `qhawana/coyuntura.py`).
    tareas=[avisos.bucle, coyuntura.bucle_coyuntura],
)
