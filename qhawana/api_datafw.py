"""qhawana/api_datafw.py — manejar datafw desde el Observatorio (2026-11-17, `docs/manejar-datafw.md`): sus fuentes y conectores,
su catálogo, sus fases, sus paquetes y métodos, la calidad de sus series, y las órdenes que lo cambian. Solo el administrador.

- `GET /api/observatorio/gestion/resumen`: si datafw está, si su disco de datos está montado, el intérprete y lo que corre;
- `GET …/conectores` y `GET …/registro/{nombre}`: los conectores con sus fuentes y su última adquisición; el final de su registro;
- `GET …/catalogo?q&institucion&frecuencia&desde`, `GET …/dataset?id=` y `GET …/variables?q=`: el catálogo SQLite (solo lectura);
- `GET …/paquetes`, `GET …/metodos` y `GET …/calidad?q&institucion&alteradas`;
- `POST …/ordenes` {accion, parametros, simular}: simula (o lee) o, con su simulación vigente, lanza la orden real
  (`qhawana/ordenes.py`); `GET …/tareas` y `GET …/tareas/{id}` (con el final de su registro);
- `GET …/escritos?paquete=`: los escritos de Yachay a los que llevar un paquete («escritos.v1», si el anfitrión la tiene).

Lo que escribe exige su simulación (428 sin ella) y corre de a una (409 si ya corre otra): `qhawana/tareas.py`.
"""
from __future__ import annotations

import asyncio
import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from tiqsi.puertos import Usuario, solo_administrador

from qhawana import config as cfg
from qhawana import datafw as df
from qhawana import ordenes as od
from qhawana import tareas as tr

router = APIRouter(prefix="/api/observatorio/gestion", tags=["observatorio"])


def _raiz() -> Path:
    raiz = cfg.datafw()
    if raiz is None:
        raise HTTPException(503, "datafw no está en esta máquina (DATAFW_DIR).")
    return raiz


async def _leer(funcion, *args, **kw):
    try:
        return await asyncio.to_thread(funcion, *args, **kw)
    except df.NoSePuede as e:
        raise HTTPException(404, str(e)) from e


def _disco(raiz: Path) -> dict:
    """Si `data/` de datafw resuelve (un enlace al disco de datos que puede no estar montado)."""
    data = raiz / "data"
    destino = os.path.realpath(data)
    return {"montado": (Path(destino) / "raw").is_dir(), "enlace": data.is_symlink(), "destino": destino}


@router.get("/resumen")
async def resumen(_: Usuario = Depends(solo_administrador)) -> dict:
    raiz = _raiz()
    try:
        python = await asyncio.to_thread(od.interprete)
        error_python = ""
    except od.Invalida as e:
        python, error_python = "", str(e)
    corriendo = [t for t in tr.listar() if t.get("estado") == "corriendo"]
    return {"datafw": str(raiz), "disco": _disco(raiz), "python": python, "error_python": error_python,
            "corriendo": corriendo, "registros": tr.carpeta() is not None}


@router.get("/conectores")
async def conectores(_: Usuario = Depends(solo_administrador)) -> dict:
    return {"conectores": await _leer(df.conectores, _raiz())}


@router.get("/registro/{nombre}")
async def registro(nombre: str, _: Usuario = Depends(solo_administrador)) -> dict:
    return {"nombre": nombre, "texto": await _leer(df.registro, _raiz(), nombre)}


@router.get("/catalogo")
async def catalogo(q: str = "", institucion: str = "", frecuencia: str = "", desde: int = 0, limite: int = 50,
                   _: Usuario = Depends(solo_administrador)) -> dict:
    return await _leer(df.catalogo, _raiz(), q[:120], institucion[:40], frecuencia[:40], limite, desde)


@router.get("/dataset")
async def dataset(id: str, _: Usuario = Depends(solo_administrador)) -> dict:  # noqa: A002 — el nombre del parámetro es el de datafw
    return await _leer(df.dataset, _raiz(), id[:300])


@router.get("/variables")
async def variables(q: str, limite: int = 50, _: Usuario = Depends(solo_administrador)) -> dict:
    return {"variables": await _leer(df.variables, _raiz(), q[:120], limite)}


@router.get("/paquetes")
async def paquetes(_: Usuario = Depends(solo_administrador)) -> dict:
    return {"paquetes": await _leer(df.paquetes, _raiz())}


@router.get("/metodos")
async def metodos(_: Usuario = Depends(solo_administrador)) -> dict:
    return {"metodos": await _leer(df.metodos, _raiz())}


@router.get("/calidad")
async def calidad(q: str = "", institucion: str = "", alteradas: bool = False, _: Usuario = Depends(solo_administrador)) -> dict:
    return await _leer(df.calidad, _raiz(), q[:120], institucion[:40], alteradas)


class Pedido(BaseModel):
    accion: str = Field(min_length=3, max_length=40)
    parametros: dict[str, str | bool | int | None] = Field(default_factory=dict)
    # True: simular (o, si solo lee, correr). False: la orden real, con su simulación vigente.
    simular: bool = True


@router.post("/ordenes")
async def ordenes(pedido: Pedido, usuario: Usuario = Depends(solo_administrador)) -> dict:
    raiz = _raiz()
    try:
        o = await asyncio.to_thread(od.armar, raiz, pedido.accion, pedido.parametros)
    except od.Invalida as e:
        raise HTTPException(422, str(e)) from e
    por = str(getattr(usuario, "nombre_usuario", "") or getattr(usuario, "nombre", "") or "")
    cwd = o.cwd or raiz
    comun = {"tipo": o.accion, "titulo": o.titulo, "cwd": cwd, "por": por, "limite": o.limite, "accion": o.accion,
             "parametros": pedido.parametros}
    try:
        if not o.escribe:
            return {**await tr.lanzar(o.real, escribe=False, **comun), "modo": "lectura"}
        if pedido.simular:
            if o.modo == "plan":
                return {"modo": "plan", "titulo": o.titulo, "plan": o.plan, "orden": o.real, "autoriza": tr.autorizar(o.real),
                        "estado": "listo", "simula": True}
            return {**await tr.lanzar(o.simulacion or [], escribe=False, simulacion_de=o.real, **comun), "modo": "simulacion"}
        return {**await tr.lanzar(o.real, escribe=True, **comun), "modo": "real"}
    except tr.Rechazo as e:
        raise HTTPException(e.codigo, str(e)) from e


@router.get("/tareas")
async def tareas(tipo: str | None = None, _: Usuario = Depends(solo_administrador)) -> dict:
    return {"tareas": [{k: v for k, v in t.items() if k != "registro"} for t in tr.listar(tipo)][:60]}


@router.get("/tareas/{ident}")
async def tarea(ident: str, _: Usuario = Depends(solo_administrador)) -> dict:
    t = tr.tarea(ident)
    if t is None:
        raise HTTPException(404, "Esa tarea no existe.")
    t.pop("registro", None)
    return t


@router.get("/escritos")
async def escritos(paquete: str | None = None, usuario: Usuario = Depends(solo_administrador)) -> dict:
    """Los escritos de Yachay que la persona ve (con su regla de privacidad), con la ruta que abre el paquete en uno."""
    from tiqsi.modulo import opcional

    try:
        cap = opcional("escritos.v1")
    except Exception:  # noqa: BLE001 — fuera de un anfitrión activo no hay escritos
        cap = None
    if cap is None:
        return {"hay": False, "escritos": []}
    try:
        return {"hay": True, "escritos": await cap.proyectos(usuario, paquete=paquete)}
    except ValueError as e:
        raise HTTPException(403, str(e)) from e
