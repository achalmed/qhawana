"""qhawana/ordenes.py — las órdenes de datafw que el Observatorio puede lanzar (2026-11-17, `docs/manejar-datafw.md`): un registro
CERRADO; cada acción valida sus parámetros y arma la lista de argumentos de la orden real y de su simulación.

Objetivo: que nada llegue a la línea de órdenes sin pasar por aquí: ni un texto libre, ni una ruta fuera de datafw, ni un
conector que no existe; y que toda orden que escribe en disco o baja de la red tenga su simulación.

Método: cada `Accion` declara si escribe, cómo se simula y cuánto puede durar. Hay tres maneras de simular:
- `"bandera"`: la orden de datafw tiene la suya (`-d` de los conectores, `--dry-run` de `actualizar.sh`, el estudio sin
  `--publicar`, `revisiones.py` sin `--aplicar`, `qhawana.generar` sin `--aplicar`): se corre y su salida es la simulación;
- `"plan"`: la fase de datafw no tiene simulación (02 y 03 escriben al correr): el Observatorio dice qué orden correrá, qué
  escribirá y si ya está hecha; esa lectura es la simulación que la persona confirma;
- `None`: solo lee (verificar, auditar, el estado de las fases, buscar series).

Límite: un conector «propio» sin receta (ESCALE, MEF, PNDA…) se pone al día con la actualización general
(`tools/actualizar.sh`), que también simula primero; un estudio nuevo se escribe en datafw (`estudio.py`): aquí se publican
versiones de los que existen.
"""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from qhawana import config as cfg
from qhawana import datafw as df

RE_SERIE_BCRP = re.compile(r"^[A-Z]{2}\d{5}[A-Z]{2}$")
RE_PERIODO = re.compile(r"^\d{4}(-\d{1,2})?$")
RE_DATAFLOW = re.compile(r"^[A-Za-z0-9_.@\-]{1,80}$")
RE_CLAVE_SDMX = re.compile(r"^[A-Za-z0-9_.+\-]{1,120}$")
RE_IDS = re.compile(r"^[A-Za-z0-9_.\-]{1,60}$")
RE_INSTITUCION = re.compile(r"^[a-z_]{2,30}$")
RE_DATASET = re.compile(r"^[A-Za-z0-9_./\-]{3,200}$")
FASES_ESTADO = {"clean": "Limpieza", "harmonize": "Territorio", "transform": "Transformación", "integrate": "Integración",
                "modelo": "Modelamiento"}


class Invalida(Exception):
    """Los parámetros no forman una orden válida (mensaje para la persona)."""


@dataclass(frozen=True)
class Orden:
    accion: str
    titulo: str
    real: list[str]
    simulacion: list[str] | None  # None con modo «plan» o si solo lee
    modo: str | None  # "bandera" | "plan" | None
    escribe: bool
    limite: float
    plan: str = ""  # lo que se dice cuando el modo es «plan»
    cwd: Path | None = None


@lru_cache(maxsize=4)
def _interprete_con(ruta: str) -> bool:
    try:
        return subprocess.run([ruta, "-c", "import pandas, yaml"], capture_output=True, timeout=30).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def interprete() -> str:
    """El python con que corre datafw (pandas y PyYAML): QHAWANA_PYTHON_DATAFW o el `python3` del PATH del servidor."""
    ruta = cfg.config.qhawana_python_datafw or shutil.which("python3") or ""
    if not ruta or not _interprete_con(ruta):
        raise Invalida("No hay un python con pandas y PyYAML para datafw: configure QHAWANA_PYTHON_DATAFW.")
    return ruta


def _texto(v, nombre: str, regex: re.Pattern, obligatorio: bool = True) -> str:
    v = str(v or "").strip()
    if not v:
        if obligatorio:
            raise Invalida(f"Falta {nombre}.")
        return ""
    if not regex.match(v):
        raise Invalida(f"{nombre.capitalize()} no tiene una forma válida.")
    return v


def _lista(v, nombre: str, regex: re.Pattern, tope: int) -> list[str]:
    partes = [p.strip() for p in re.split(r"[,\s]+", str(v or "")) if p.strip()]
    if not partes:
        raise Invalida(f"Falta {nombre}.")
    if len(partes) > tope:
        raise Invalida(f"Se adquieren hasta {tope} {nombre} a la vez (descarga progresiva, regla 0 de datafw).")
    malas = [p for p in partes if not regex.match(p)]
    if malas:
        raise Invalida(f"No se reconocen: {', '.join(malas[:5])}.")
    return list(dict.fromkeys(partes))


def _conector(raiz: Path, nombre: str, familia: str | None = None) -> str:
    nombre = _texto(nombre, "el conector", RE_INSTITUCION)
    if not (raiz / "connectors" / nombre / "main.py").is_file():
        raise Invalida("Ese conector no existe en datafw.")
    if familia and df.familia(raiz, nombre) != familia:
        raise Invalida("Ese conector no se adquiere así.")
    return nombre


def _estudio(raiz: Path, nombre: str) -> str:
    nombre = _texto(nombre, "el estudio", re.compile(r"^[a-z0-9][a-z0-9\-]{2,80}$"))
    if nombre not in df.estudios(raiz):
        raise Invalida("Ese estudio no existe en datafw.")
    return nombre


def armar(raiz: Path, accion: str, p: dict) -> Orden:
    """La orden de una acción con sus parámetros, validada. `Invalida` si algo no cuadra."""
    py_conector = sys.executable  # los conectores son stdlib: el python del servidor basta
    if accion == "bcrp_descargar":
        series = _lista(p.get("series"), "series", RE_SERIE_BCRP, 20)
        extra = []
        if p.get("desde"):
            extra += ["--desde", _texto(p.get("desde"), "el periodo inicial", RE_PERIODO)]
        if p.get("hasta"):
            extra += ["--hasta", _texto(p.get("hasta"), "el periodo final", RE_PERIODO)]
        real = [py_conector, "connectors/bcrp/main.py", "descargar", "--series", ",".join(series), *extra]
        return Orden(accion, f"BCRP: adquirir {', '.join(series)}", real, [*real, "-d"], "bandera", True, 1800)
    if accion == "sdmx_descargar":
        c = _conector(raiz, p.get("conector"), "sdmx")
        flujo = _texto(p.get("dataflow"), "el flujo de datos", RE_DATAFLOW)
        real = [py_conector, f"connectors/{c}/main.py", "descargar", flujo]
        if p.get("clave"):
            real += ["--clave", _texto(p.get("clave"), "la clave", RE_CLAVE_SDMX)]
        if p.get("desde"):
            real += ["--desde", _texto(p.get("desde"), "el periodo inicial", RE_PERIODO)]
        return Orden(accion, f"{c.upper()}: adquirir {flujo}", real, [*real, "-d"], "bandera", True, 1800)
    if accion == "masivo_descargar":
        c = _conector(raiz, p.get("conector"), "masivo")
        real = [py_conector, f"connectors/{c}/main.py", "descargar"]
        if p.get("datasets"):
            real += ["--dataset", ",".join(_lista(p.get("datasets"), "datasets", RE_IDS, 10))]
        return Orden(accion, f"{c.upper()}: actualizar sus datasets", real, [*real, "-d"], "bandera", True, 3600)
    if accion == "actualizar_todo":
        real = ["bash", "tools/actualizar.sh"]
        return Orden(accion, "Actualizar todas las fuentes (Fase 01)", real, [*real, "--dry-run"], "bandera", True, 4 * 3600)
    if accion in ("fase_auditar", "fase_metadatos"):
        ruta = _ruta(raiz, p.get("ruta"))
        modulo, sub, capa, nombre = (("audit", "auditar", "data/audited", "Fase 02, auditoría") if accion == "fase_auditar"
                                     else ("metadata", "generar", "data/metadata", "Fase 03, metadatos"))
        real = [interprete(), f"pipeline/{modulo}/main.py", sub, ruta]
        if p.get("rehacer"):
            real.append("--rehacer")
        plan = (f"{nombre} de data/raw/{ruta}. datafw no tiene simulación para esta fase: al correr escribe en {capa}/ "
                f"y registra el resultado en su catálogo. Lee el original, no lo cambia."
                + (" Con «rehacer» repite la fase aunque ya esté hecha." if p.get("rehacer") else
                   " Si ya está hecha para este archivo, no hace nada."))
        return Orden(accion, f"{nombre}: {Path(ruta).name}", real, None, "plan", True, 3600, plan)
    if accion == "estudio_publicar":
        e = _estudio(raiz, p.get("estudio"))
        real = [interprete(), f"resultados/estudios/{e}/estudio.py", "--publicar"]
        return Orden(accion, f"Publicar una versión nueva de {e}", real, real[:-1], "bandera", True, 3600)
    if accion == "revisiones_registrar":
        real = [interprete(), "tools/revisiones.py", "registrar"]
        if p.get("dataset"):
            real += ["--dataset", _texto(p.get("dataset"), "el dataset", RE_DATASET)]
        elif p.get("institucion"):
            real += ["--institucion", _texto(p.get("institucion"), "la institución", RE_INSTITUCION)]
        return Orden(accion, "Registrar las revisiones de las series", [*real, "--aplicar"], real, "bandera", True, 1800)
    if accion == "observatorio_generar":
        real = [sys.executable, "-m", "qhawana.generar", "--aplicar"]
        return Orden(accion, "Poner al día los datos del Observatorio", real, real[:-1], "bandera", True, 1800,
                     cwd=Path(__file__).resolve().parents[1])
    # ── solo leen ──
    if accion == "paquete_verificar":
        e = _estudio(raiz, p.get("estudio"))
        return Orden(accion, f"Verificar el paquete de {e}", [interprete(), "resultados/main.py", "verificar", e], None, None, False, 600)
    if accion == "paquete_auditar":
        e = _estudio(raiz, p.get("estudio"))
        return Orden(accion, f"Auditar los insumos de {e}", [interprete(), "resultados/main.py", "auditar", "--estudio", e], None, None, False, 600)
    if accion == "bcrp_auditar":
        real = [interprete(), "tools/auditar_bcrp.py"]
        titulo = "Auditar el acervo del BCRP"
        if p.get("serie"):
            serie = _texto(p.get("serie"), "la serie", RE_SERIE_BCRP)
            real += ["--serie", serie]
            titulo = f"Calidad de la serie {serie}"
        return Orden(accion, titulo, real, None, None, False, 900)
    if accion == "revisiones_consultar":
        d = _texto(p.get("dataset"), "el dataset", RE_DATASET)
        return Orden(accion, f"Revisiones de {d}", [interprete(), "tools/revisiones.py", "consultar", d], None, None, False, 300)
    if accion == "fase_estado":
        fase = str(p.get("fase") or "")
        if fase == "audit":
            return Orden(accion, "Fase 02: qué falta auditar", [interprete(), "pipeline/audit/main.py", "listar"], None, None, False, 600)
        if fase not in FASES_ESTADO:
            raise Invalida("Esa fase no tiene estado que mostrar.")
        return Orden(accion, f"Estado de {FASES_ESTADO[fase]}", [interprete(), f"pipeline/{fase}/main.py", "estado"], None, None, False, 600)
    raise Invalida("Esa acción no existe.")


def _ruta(raiz: Path, ruta) -> str:
    try:
        return df.ruta_raw_valida(raiz, str(ruta or ""))
    except df.NoSePuede as e:
        raise Invalida(str(e)) from e
