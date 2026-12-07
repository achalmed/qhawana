"""qhawana/tareas.py — las órdenes de datafw que el Observatorio lanza (2026-11-17, `docs/manejar-datafw.md`): cada una corre
aparte, como la compilación, con su registro en `QHAWANA_DIR/gestion/registro/<id>.log` y su estado en
`QHAWANA_DIR/gestion/tareas.json`.

Objetivo: que la pantalla maneje datafw sin reescribirlo: aquí no se adquiere, ni se limpia, ni se publica nada; se LLAMA a
la orden de datafw que lo hace y se cuenta lo que dijo.

Método: `asyncio.create_subprocess_exec` con la lista de argumentos (nunca una línea de shell), en la carpeta de datafw, con
el entorno del servidor; la salida va entera al registro y la pantalla lee su cola. Lo que escribe en disco o baja de la
red exige una SIMULACIÓN previa de la misma orden (su huella), hecha hace menos de `VIGENCIA` segundos: el servidor la
pide, no solo la pantalla. Una sola orden que escribe a la vez (el catálogo SQLite de datafw tiene una puerta).

Límite: el estado vive en este proceso y en `tareas.json`; si la API se reinicia con una orden corriendo, esa orden queda
«interrumpida» al volver (su proceso murió con la API).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path

from qhawana import config as cfg

# Cuánto vale una simulación para confirmar la orden real (la persona la lee y confirma).
VIGENCIA = 30 * 60
# Cuánto del final del registro se devuelve a la pantalla.
COLA = 12_000
# Cuántas tareas se recuerdan.
RECORDAR = 60

TAREAS: dict[str, dict] = {}
SIMULACIONES: dict[str, float] = {}
_CARGADAS = False


class Rechazo(Exception):
    """Una orden que no se puede lanzar ahora, con el motivo para la persona y su código HTTP."""

    def __init__(self, mensaje: str, codigo: int = 409) -> None:
        super().__init__(mensaje)
        self.codigo = codigo


def carpeta() -> Path | None:
    base = cfg.carpeta()
    return base / "gestion" if base is not None else None


def _ahora() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def huella(argv: list[str]) -> str:
    """La identidad de una orden real: la simulación que la autoriza lleva la misma huella."""
    return hashlib.sha256("\x00".join(argv).encode("utf-8")).hexdigest()[:16]


def _archivo_tareas() -> Path | None:
    c = carpeta()
    return c / "tareas.json" if c is not None else None


def _cargar() -> None:
    """Las tareas de antes de un reinicio: las que corrían quedan interrumpidas."""
    global _CARGADAS
    if _CARGADAS:
        return
    _CARGADAS = True
    archivo = _archivo_tareas()
    if archivo is None or not archivo.is_file():
        return
    try:
        guardadas = json.loads(archivo.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    for t in guardadas if isinstance(guardadas, list) else []:
        if isinstance(t, dict) and t.get("id"):
            if t.get("estado") == "corriendo":
                t.update(estado="interrumpida", fin=t.get("fin") or _ahora())
            TAREAS[t["id"]] = t


def _guardar() -> None:
    archivo = _archivo_tareas()
    if archivo is None:
        return
    archivo.parent.mkdir(parents=True, exist_ok=True)
    lista = sorted(TAREAS.values(), key=lambda t: t.get("inicio", ""), reverse=True)[:RECORDAR]
    tmp = archivo.with_suffix(".tmp")
    tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(archivo)


def cola(t: dict, cuanto: int = COLA) -> str:
    """El final del registro de una tarea (lo último que dijo datafw)."""
    ruta = Path(t.get("registro", ""))
    if not ruta.is_file():
        return ""
    with ruta.open("rb") as f:
        f.seek(0, os.SEEK_END)
        largo = f.tell()
        f.seek(max(0, largo - cuanto))
        return f.read().decode("utf-8", "replace")


def listar(tipo: str | None = None) -> list[dict]:
    """Las tareas, de la más nueva a la más vieja, sin su registro."""
    _cargar()
    lista = sorted(TAREAS.values(), key=lambda t: t.get("inicio", ""), reverse=True)
    return [t for t in lista if tipo is None or t.get("tipo") == tipo]


def tarea(ident: str, con_registro: bool = True) -> dict | None:
    _cargar()
    t = TAREAS.get(ident)
    if t is None:
        return None
    return {**t, "salida": cola(t)} if con_registro else dict(t)


def escribe_ahora() -> dict | None:
    """La orden que escribe y sigue corriendo, si hay una."""
    _cargar()
    return next((t for t in TAREAS.values() if t.get("estado") == "corriendo" and t.get("escribe")), None)


def autorizada(argv: list[str]) -> bool:
    """Si la orden real tiene su simulación vigente."""
    hecha = SIMULACIONES.get(huella(argv))
    return hecha is not None and time.time() - hecha <= VIGENCIA


async def lanzar(argv: list[str], *, tipo: str, titulo: str, cwd: Path, escribe: bool, simulacion_de: list[str] | None = None,
                 por: str = "", limite: float = 3600, al_terminar=None, **datos) -> dict:
    """Lanza una orden aparte y devuelve su tarea. `escribe` = escribe en disco o baja de la red: exige que `argv` tenga su
    simulación vigente. `simulacion_de` = esta orden ES la simulación de esa otra (al terminar bien, la autoriza)."""
    _cargar()
    base = carpeta()
    if base is None:
        raise Rechazo("Falta QHAWANA_DIR: el Observatorio no tiene dónde llevar sus registros.", 503)
    if escribe:
        if not autorizada(argv):
            raise Rechazo("Primero se simula: la orden real se confirma después de leer su simulación.", 428)
        otra = escribe_ahora()
        if otra is not None:
            raise Rechazo(f"Ya corre «{otra['titulo']}»: datafw escribe una orden a la vez.")
        # Una simulación autoriza UNA orden real: la siguiente vuelve a simularse.
        SIMULACIONES.pop(huella(argv), None)
    ident = datetime.now().strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(3)
    (base / "registro").mkdir(parents=True, exist_ok=True)
    registro = base / "registro" / f"{ident}.log"
    t = {"id": ident, "tipo": tipo, "titulo": titulo, "orden": argv, "escribe": escribe, "simula": simulacion_de is not None,
         "estado": "corriendo", "inicio": _ahora(), "por": por, "registro": str(registro), **datos}
    TAREAS[ident] = t
    _guardar()
    asyncio.get_running_loop().create_task(_correr(t, cwd, limite, simulacion_de, al_terminar))
    return dict(t)


async def _correr(t: dict, cwd: Path, limite: float, simulacion_de: list[str] | None, al_terminar) -> None:
    registro = Path(t["registro"])
    try:
        with registro.open("wb") as salida:
            salida.write(f"$ {' '.join(t['orden'])}\n(en {cwd}, {t['inicio']})\n\n".encode("utf-8"))
            salida.flush()
            proceso = await asyncio.create_subprocess_exec(
                *t["orden"], cwd=str(cwd), stdout=salida, stderr=asyncio.subprocess.STDOUT, stdin=asyncio.subprocess.DEVNULL,
                env={**os.environ, "PYTHONUNBUFFERED": "1"}, start_new_session=True)
            t["pid"] = proceso.pid
            try:
                codigo = await asyncio.wait_for(proceso.wait(), timeout=limite)
            except asyncio.TimeoutError:
                proceso.kill()
                await proceso.wait()
                codigo = -9
                salida.write(f"\n(se detuvo: pasó el límite de {int(limite)} s)\n".encode("utf-8"))
        t.update(codigo=codigo, estado="listo" if codigo == 0 else "error", fin=_ahora())
        if codigo == 0 and simulacion_de is not None:
            SIMULACIONES[huella(simulacion_de)] = time.time()
            t["autoriza"] = huella(simulacion_de)
        if al_terminar is not None:
            try:
                extra = al_terminar(t)
                if asyncio.iscoroutine(extra):
                    extra = await extra
                if isinstance(extra, dict):
                    t.update(extra)
            except Exception as e:  # noqa: BLE001 — lo de después no cambia cómo terminó la orden
                t["despues"] = f"Lo de después falló: {e}"[:400]
    except Exception as e:  # noqa: BLE001 — una orden que no arranca queda como error, no tumba la API
        t.update(estado="error", codigo=None, fin=_ahora(), error=str(e)[:400])
    finally:
        t.pop("pid", None)
        _guardar()


def olvidar_todo() -> None:
    """Para las pruebas: sin tareas ni simulaciones en memoria."""
    global _CARGADAS
    TAREAS.clear()
    SIMULACIONES.clear()
    _CARGADAS = False


def autorizar(argv: list[str]) -> str:
    """La simulación de una orden SIN simulación propia (las fases 02 y 03): la persona leyó su plan; la huella queda
    vigente como la de una simulación que terminó bien."""
    h = huella(argv)
    SIMULACIONES[h] = time.time()
    return h
