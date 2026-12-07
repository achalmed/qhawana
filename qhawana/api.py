"""qhawana/api.py — la API del Observatorio de datos (proyecto Qhawana Q1; fase 10.2b, 2026-10-20): sus datos y de cuándo son.

- `GET /api/observatorio/estado`: {generado, variables, indicadores, estudios, datos} de los datos vigentes; 404 si aún
  no se generaron;
- `GET /api/observatorio/datos/{indice|tema-<clave>|geometria}.json`: los datos que entrega datafw (rediseño del
  2026-10-27; `geometria.json`, los límites departamentales del INEI simplificados, y `catalogo.json`, los paquetes con sus insumos
  cruzados con el catálogo de datafw, desde el 2026-10-31), con su gemelo
  comprimido si el navegador lo acepta (pesan; Qillqa no comprime sus respuestas);
- `GET /api/observatorio/plataforma.html`: la página clásica de datafw, si se generó (`--pagina`).

Públicas, como antes `/obs/`: son indicadores de fuentes oficiales, el mismo observatorio de la web.
"""
from __future__ import annotations

import json
import re

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from qhawana import config as cfg

router = APIRouter(prefix="/api/observatorio", tags=["observatorio"])
NOMBRE_DATOS = re.compile(r"^(indice|geometria|catalogo|tema-[a-z]+)\.json$")
# Revalidar siempre: la web pide ?v=<generado>, y el ETag de cada archivo evita volver a bajarlo si no cambió.
SIN_CACHE = {"Cache-Control": "no-cache"}


def _archivo(nombre: str):
    carpeta = cfg.carpeta()
    ruta = carpeta / nombre if carpeta is not None else None
    if ruta is None or not ruta.is_file():
        raise HTTPException(404, "El observatorio aún no tiene sus datos.")
    return ruta


@router.get("/estado")
async def estado() -> dict:
    return json.loads(_archivo("estado.json").read_text(encoding="utf-8"))


@router.get("/datos/{nombre}")
async def datos(nombre: str, request: Request) -> FileResponse:
    if not NOMBRE_DATOS.match(nombre):
        raise HTTPException(404, "No existe ese archivo de datos.")
    ruta = _archivo(f"datos/{nombre}")
    comprimido = ruta.with_name(ruta.name + ".gz")
    if "gzip" in request.headers.get("accept-encoding", "") and comprimido.is_file():
        return FileResponse(comprimido, media_type="application/json",
                            headers={**SIN_CACHE, "Content-Encoding": "gzip", "Vary": "Accept-Encoding"})
    return FileResponse(ruta, media_type="application/json", headers={**SIN_CACHE, "Vary": "Accept-Encoding"})


@router.get("/plataforma.html")
async def pagina() -> FileResponse:
    # En línea (no como descarga) y revalidada cada vez.
    return FileResponse(_archivo("plataforma.html"), media_type="text/html; charset=utf-8", headers=SIN_CACHE)
