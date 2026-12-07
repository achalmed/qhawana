"""qhawana/config.py — la configuración PROPIA del Observatorio de datos (proyecto Qhawana Q1; fase 10.2b de docs/plataforma/propuesta-repositorios.md,
2026-10-20). No depende de `app.config`: viaja con el módulo.

- QHAWANA_DIR: la carpeta de sus datos (`datos/indice.json`, `datos/tema-*.json`) y de su `estado.json`; sin ella, el
  observatorio no tiene qué mostrar;
- DATAFW_DIR: datafw, que entrega los datos (tools/observatorio_datos.py; desde el rediseño del 2026-10-27 la pantalla la
  dibuja la web de Qhawana con el tema del anfitrión) y, si se pide, la página clásica (tools/plataforma.py);
- UNANCHA_DIR: la identidad común, de la que sale el tema de la página clásica cuando corre solo.

Los avisos del Observatorio en el chat (2026-11-09, `qhawana/avisos.py`):

- QHAWANA_AVISOS (1): 0 los apaga;
- QHAWANA_AVISOS_HORAS (6): cada cuánto se mira si los datos cambiaron;
- QHAWANA_AVISOS_DIAS (7): sin cambios, cada cuántos días sale igual el resumen con sus gráficos (0 = solo con cambios);
- QHAWANA_AVISOS_ESPERA (180): segundos tras arrancar antes de la primera pasada;
- QHAWANA_AVISOS_RESALTAR (vacío): el código de un departamento («05») que los gráficos y el texto destacan;
- QHAWANA_REGENERAR (0): 1 vuelve a generar los datos en la pasada si datafw publicó algo más nuevo que `indice.json`.

La coyuntura (2026-11-14, `qhawana/coyuntura.py`; la tabla de qué datos y con qué frecuencia, en datafw `docs/coyuntura.md`):

- QHAWANA_COYUNTURA (1): 0 apaga la revisión diaria (con QHAWANA_AVISOS=0 tampoco corre);
- QHAWANA_COYUNTURA_ENVIAR (0): el interruptor de fábrica del envío al chat; el que rige es el de `ajustes.json`
  (`coyuntura.encender`, «observatorio.v1» `coyuntura_encender`), si existe;
- QHAWANA_COYUNTURA_HORAS (3): cada cuánto se revisa dentro de la ventana;
- QHAWANA_COYUNTURA_DESDE (8) y QHAWANA_COYUNTURA_HASTA (20): la ventana, en horas de QHAWANA_ZONA (America/Lima): fuera
  de ella no se pide nada ni se publica (un reinicio de noche no suelta avisos).

Manejar datafw desde el Observatorio (2026-11-17, `docs/manejar-datafw.md`):

- QHAWANA_PYTHON_DATAFW (vacío): el intérprete con que corren las órdenes de datafw que necesitan pandas (fases, estudios,
  paquetes); vacío = el `python3` del PATH del servidor (el de Qillqa lleva el de conda). Los conectores son stdlib.
"""
from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings


class ConfigQhawana(BaseSettings):
    qhawana_dir: str = ""
    datafw_dir: str = ""
    unancha_dir: str = ""
    qhawana_avisos: bool = True
    qhawana_avisos_horas: float = 6.0
    qhawana_avisos_dias: float = 7.0
    qhawana_avisos_espera: float = 180.0
    qhawana_avisos_resaltar: str = ""
    qhawana_regenerar: bool = False
    qhawana_coyuntura: bool = True
    qhawana_coyuntura_enviar: bool = False
    qhawana_coyuntura_horas: float = 3.0
    qhawana_coyuntura_desde: int = 8
    qhawana_coyuntura_hasta: int = 20
    qhawana_zona: str = "America/Lima"
    qhawana_python_datafw: str = ""


config = ConfigQhawana()


def carpeta() -> Path | None:
    """Donde vive su página; None si no se configuró."""
    return Path(config.qhawana_dir) if config.qhawana_dir else None


def generador() -> Path | None:
    """La página clásica de datafw (una sola pieza con su tema; la usa el hub)."""
    return Path(config.datafw_dir) / "tools" / "plataforma.py" if config.datafw_dir else None


def exportador() -> Path | None:
    """Los datos del Observatorio, por partes (índice y un archivo por tema)."""
    return Path(config.datafw_dir) / "tools" / "observatorio_datos.py" if config.datafw_dir else None


def conector_bcrp() -> Path | None:
    """El conector del BCRP de datafw, que trae la coyuntura (`main.py coyuntura`)."""
    return Path(config.datafw_dir) / "connectors" / "bcrp" / "main.py" if config.datafw_dir else None


def carpeta_coyuntura() -> Path | None:
    """La caché de la coyuntura (la respuesta exacta de cada serie) y su interruptor (`ajustes.json` va en la raíz)."""
    return carpeta() / "coyuntura" if carpeta() is not None else None


def carpeta_datos() -> Path | None:
    return carpeta() / "datos" if carpeta() is not None else None


def tokens_unancha() -> Path | None:
    return Path(config.unancha_dir) / "tokens" if config.unancha_dir else None


def carpeta_avisos() -> Path | None:
    """Los gráficos de los avisos (PNG): el chat los vuelve a subir si el aviso cambia de tema, así que viven aquí."""
    return carpeta() / "avisos" if carpeta() is not None else None


def datafw() -> Path | None:
    """La carpeta de datafw, si está configurada y existe."""
    if not config.datafw_dir:
        return None
    raiz = Path(config.datafw_dir)
    return raiz if raiz.is_dir() else None
