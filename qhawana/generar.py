"""qhawana/generar.py — los datos del Observatorio de datos: los entrega datafw por partes y la web de Qhawana los muestra con
el tema de quien la monta (rediseño del 2026-10-27; antes, una página que datafw armaba con el tema del anfitrión).
Simula por omisión: muestra lo que haría.

    python -m qhawana.generar                          # simula
    python -m qhawana.generar --aplicar                # escribe datos/ (índice y un archivo por tema) y estado.json
    python -m qhawana.generar --pagina [--tema-de tema.json] --aplicar   # además, la página clásica (plataforma.html)

La página clásica de datafw sigue existiendo (la usa el hub) y se puede generar con un tema: el del anfitrión, un JSON
{clara, oscura, letra, apariencia, origen, pie} (Qillqa lo arma en `scripts/observatorio.py`), o, solo, el de Unancha
(UNANCHA_DIR). La pantalla del Observatorio ya no la necesita: `--tema-de` sin `--pagina` no cambia nada.
Los datos van a QHAWANA_DIR/datos; datafw, de DATAFW_DIR.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from qhawana import config as cfg
from qhawana.tema import tema, tema_unancha

CLAVES_TEMA = ("clara", "oscura", "letra")


def texto_tema(tema_de: Path | None) -> str:
    """El tema de la página clásica: el del anfitrión (su JSON) o, solo, el de Unancha."""
    if tema_de is not None:
        d = json.loads(tema_de.read_text(encoding="utf-8"))
        faltan = [k for k in CLAVES_TEMA if not d.get(k)]
        if faltan:
            raise SystemExit(f"El tema de {tema_de} no trae {', '.join(faltan)}.")
        extra = {k: d[k] for k in ("apariencia", "origen", "pie") if d.get(k)}
        return tema(d["clara"], d["oscura"], d["letra"], **extra)
    tokens = cfg.tokens_unancha()
    if tokens is None or not (tokens / "colors.json").is_file():
        raise SystemExit("Sin tema del anfitrión hace falta Unancha: UNANCHA_DIR (con tokens/colors.json).")
    clara, oscura, letra = tema_unancha(tokens)
    return tema(clara, oscura, letra)


def escribir_estado(carpeta: Path) -> dict:
    """estado.json desde el índice de los datos (su fecha y sus cuentas): lo pide la web antes de cargar nada."""
    indice = json.loads((carpeta / "datos" / "indice.json").read_text(encoding="utf-8"))
    r = indice["resumen"]
    estado = {"generado": indice["generado"], "variables": r["variables"], "indicadores": r["indicadores"],
              "estudios": r["estudios"], "datos": True}
    (carpeta / "estado.json").write_text(json.dumps(estado, ensure_ascii=False) + "\n", encoding="utf-8")
    return estado


def _pagina(carpeta: Path, tema_de: Path | None) -> int:
    """La página clásica de datafw, con su tema, en plataforma.html."""
    generador = cfg.generador()
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as t:
        t.write(texto_tema(tema_de))
    try:
        return subprocess.run([sys.executable, str(generador), "--tema", t.name, "--salida", str(carpeta / "plataforma.html")],
                              cwd=generador.parents[1]).returncode
    finally:
        os.unlink(t.name)


def generar(tema_de: Path | None = None, aplicar: bool = False, pagina: bool = False) -> int:
    exportador, carpeta = cfg.exportador(), cfg.carpeta()
    if exportador is None or not exportador.is_file():
        print(f"No se encontró datafw (DATAFW_DIR → {exportador}).", file=sys.stderr)
        return 1
    if carpeta is None:
        print("Falta QHAWANA_DIR (la carpeta de los datos del observatorio).", file=sys.stderr)
        return 1
    if not aplicar:
        r = subprocess.run([sys.executable, str(exportador), "--salida", str(carpeta / "datos"), "--resumen"],
                           cwd=exportador.parents[1])
        print(f"(simulación: con --aplicar se escriben {carpeta / 'datos'} y {carpeta / 'estado.json'}"
              + (" y la página clásica" if pagina else "") + ")")
        return r.returncode
    carpeta.mkdir(parents=True, exist_ok=True)
    r = subprocess.run([sys.executable, str(exportador), "--salida", str(carpeta / "datos")], cwd=exportador.parents[1])
    if r.returncode:
        return r.returncode
    if pagina and (codigo := _pagina(carpeta, tema_de)):
        return codigo
    estado = escribir_estado(carpeta)
    print(f"Escrito {carpeta / 'datos'} ({estado['variables']} variables, {estado['indicadores']} series, "
          f"{estado['estudios']} estudios).")
    return 0


def _principal(argv: list[str]) -> int:
    import argparse

    p = argparse.ArgumentParser(prog="python -m qhawana.generar", description="Los datos del observatorio.")
    p.add_argument("--tema-de", type=Path, help="el tema del anfitrión para la página clásica (JSON)")
    p.add_argument("--pagina", action="store_true", help="además, la página clásica de datafw (plataforma.html)")
    p.add_argument("--aplicar", action="store_true", help="escribir (sin esto, solo simula)")
    a = p.parse_args(argv)
    return generar(a.tema_de, a.aplicar, a.pagina)


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
