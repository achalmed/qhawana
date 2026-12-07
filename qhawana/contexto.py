"""qhawana/contexto.py — de qué trabaja el despacho, para mandar los indicadores que le sirven (2026-11-14, Edison: «que
mande datos según lo que el despacho esté trabajando y según la coyuntura nacional»).

Qué lee (solo lee, y solo por capacidades de Tiqsi; sin ellas, el contexto sale vacío y la coyuntura manda lo básico):

- «documentos.v1» `listar({"desde": …})`: el asunto, la sumilla y las etiquetas de los documentos de las últimas semanas;
- «recibidos.v1» `listar({"desde": …})`: el asunto, la materia y las etiquetas de lo que llegó por Mesa de Partes;
- «proyectos.v1» `pendientes()`: el título y la materia de los proyectos de ley que siguen en el despacho;
- «tareas.v1» `listar()`: el título y la descripción de las tareas abiertas.

Cómo decide (`temas_de` y `activos`, puros): cada tema (`TEMAS`) tiene sus raíces de palabra, sin tildes; un asunto
cuenta para un tema si alguna de sus palabras empieza por una de ellas. Un tema está ACTIVO si lo tocan al menos
`UMBRAL` asuntos distintos. Nada se guarda: el contexto se arma en cada pasada y se cuenta en el aviso («Llega por…»).

Además de las palabras, un recibido trae los TEMAS de sus fichas de caso (2026-11-14, «recibidos.v1» `listar`: `temas`,
de la tipología de Punku; una demanda laboral activa «empleo», un financiamiento «presupuesto» e «inversión»): cuentan
como si su asunto los dijera.

Las claves de tema son las que datafw declara en cada indicador (`connectors/bcrp/config.py` `COYUNTURA`, campo
`temas`); un tema sin indicador (educación, salud) se detecta igual y queda en el registro: la tabla de datafw
`docs/coyuntura.md` dice qué falta para cubrirlo.

    python -m qhawana.contexto --texto "Solicito ampliación presupuestal para la obra de agua de Huanta"
"""
from __future__ import annotations

import logging
import re
import sys
import unicodedata
from datetime import date, timedelta

log = logging.getLogger("qillqa.observatorio")

DIAS = 21            # cuánto atrás mira en documentos y recibidos
UMBRAL = 2           # cuántos asuntos distintos hacen activo un tema
LIMITE = 300         # filas por fuente, como mucho

# tema → (cómo se dice, raíces de palabra sin tildes). Una raíz corta («pbi») vale como palabra entera.
TEMAS: dict[str, tuple[str, tuple[str, ...]]] = {
    "presupuesto": ("presupuesto y gasto público", (
        "presupuest", "gasto", "devengad", "pim", "pia", "credito suplementario", "transferencia de partida",
        "transferencias", "demanda adicional", "ampliacion presupuestal", "modificacion presupuestal", "ejecucion del gasto",
        "ejecucion presupuestal", "fonc", "foncomun", "recursos ordinarios", "viatico")),
    "inversion": ("inversión pública", (
        "inversion", "cui", "obra=", "obras=", "expediente tecnico", "invierte", "infraestructura", "carretera", "asfaltad",
        "puente", "saneamiento", "agua potable", "alcantarillad", "irrigacion", "represa", "pavimentacion", "construccion",
        "reconstruccion", "mantenimiento vial", "proyecto de inversion")),
    "tributos": ("tributos", ("tribut", "impuest", "sunat", "igv", "canon", "regalia", "recaudacion", "arbitrio")),
    "empleo": ("empleo y trabajo", (
        "empleo", "trabajador", "laboral", "salari", "remunerac", "planilla", "cas", "contrato administrativo", "despido",
        "sindicat", "nombramiento", "docentes contratados", "jornal")),
    "pensiones": ("pensiones", ("pension", "jubilad", "cesante", "afp", "onp", "fonavi", "aportes=")),
    "precios": ("precios y costo de vida", (
        "precio", "inflacion", "canasta", "costo de vida", "carestia", "alza=", "combustible", "gasolina", "balon de gas",
        "tarifa", "pasaje")),
    "financiero": ("crédito y sistema financiero", (
        "credito directo", "creditos", "credito agrari", "credito hipotecario", "credito de consumo", "financiera", "financieras",
        "sistema financiero", "banco", "bancari", "caja municipal", "ahorro", "deposit", "prestamo", "deuda",
        "endeudamiento", "agrobanco", "fae", "reactiva", "tasa de interes", "dolar", "tipo de cambio")),
    "produccion": ("producción y crecimiento", (
        "pbi", "crecimiento economico", "produccion", "productiv", "reactivacion economica", "mype",
        "emprend", "comercio", "turism")),
    "agro": ("agro", ("agrari", "agricol", "agricult", "agro", "ganader", "ganado=", "riego", "campesin", "cosecha", "helada", "sequia",
                      "fertilizante", "productores")),
    "mineria": ("minería", ("miner", "mina=", "minas=", "oro=", "cobre", "plata=", "reinfo", "formalizacion minera", "relave",
                           "canon minero", "extractiv")),
    "energia": ("energía", ("electric", "energia", "luz=", "alumbrado", "hidroelectric", "gas natural", "electrificacion")),
    "comercio": ("comercio exterior", ("exporta", "importa", "arancel", "aduana", "comercio exterior")),
    # Sin indicador de coyuntura todavía (datafw docs/coyuntura.md): se detectan para que el registro lo diga.
    "educacion": ("educación", ("educa", "colegio", "escuela", "docente", "maestr", "ugel", "universidad", "estudiant",
                               "alumno", "matricula", "pronoei", "inicial=", "secundaria", "beca")),
    "salud": ("salud", ("salud=", "hospital", "posta", "medic", "sis", "essalud", "anemia", "desnutric", "vacun",
                        "enfermer", "diresa")),
}


# ── lo puro ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def norm(texto: str) -> str:
    """En minúsculas, sin tildes y con un solo espacio entre palabras."""
    t = unicodedata.normalize("NFKD", str(texto or "").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^a-z0-9ñ]+", " ", t).split())


def _patron(raices: tuple[str, ...]) -> re.Pattern:
    """Una raíz vale como comienzo de palabra (o de frase, si son varias). Valen solo como palabra entera las de tres
    letras o menos («pbi», «cas», «sis»: «casa» no es CAS) y las que terminan en «=» («plata=»: «plataforma» no es plata)."""
    partes = []
    for crudo in sorted(set(raices), key=len, reverse=True):
        entera = crudo.endswith("=")
        r = norm(crudo.rstrip("="))
        partes.append(rf"\b{re.escape(r)}\b" if entera or len(r) <= 3 else rf"\b{re.escape(r)}")
    return re.compile("|".join(partes))


_PATRONES = {t: _patron(raices) for t, (_n, raices) in TEMAS.items()}


def temas_de(texto: str) -> set[str]:
    """Los temas que toca un asunto."""
    t = norm(texto)
    return {tema for tema, p in _PATRONES.items() if p.search(t)} if t else set()


def activos(asuntos: list[dict], umbral: int = UMBRAL) -> dict[str, dict]:
    """De los asuntos ({origen, texto, temas?}) → {tema: {nombre, cuenta, por_origen: {origen: n}, ejemplos: [texto]}} de los
    temas que tocan al menos `umbral` asuntos distintos, del más tocado al menos."""
    vistos: set[str] = set()
    cuenta: dict[str, dict] = {}
    for a in asuntos:
        texto = " ".join(str(a.get("texto") or "").split())
        clave = norm(texto)
        if not clave or clave in vistos:
            continue
        vistos.add(clave)
        for tema in temas_de(texto) | {t for t in a.get("temas") or () if t in TEMAS}:
            c = cuenta.setdefault(tema, {"nombre": TEMAS[tema][0], "cuenta": 0, "por_origen": {}, "ejemplos": []})
            c["cuenta"] += 1
            origen = str(a.get("origen") or "otro")
            c["por_origen"][origen] = c["por_origen"].get(origen, 0) + 1
            if len(c["ejemplos"]) < 3:
                c["ejemplos"].append(texto[:120])
    return dict(sorted(((t, c) for t, c in cuenta.items() if c["cuenta"] >= umbral),
                       key=lambda tc: (-tc[1]["cuenta"], tc[0])))


_PALABRAS = {"documento": ("documento", "documentos"), "recibido": ("recibido", "recibidos"),
             "proyecto": ("proyecto de ley", "proyectos de ley"), "tarea": ("tarea", "tareas")}


def explicar(tema: dict, dias: int = DIAS) -> str:
    """«presupuesto y gasto público (3 documentos, 2 recibidos y 1 proyecto de ley)» (puro)."""
    trozos = [f"{n} {_PALABRAS.get(o, (o, o))[0 if n == 1 else 1]}" for o, n in tema.get("por_origen", {}).items()]
    lista = trozos[0] if len(trozos) == 1 else ", ".join(trozos[:-1]) + " y " + trozos[-1] if trozos else ""
    return f"{tema['nombre']} ({lista})" if lista else tema["nombre"]


def _texto(fila: dict, claves: tuple[str, ...]) -> str:
    partes = []
    for k in claves:
        v = fila.get(k)
        if isinstance(v, (list, tuple)):
            v = " ".join(str(x.get("nombre") if isinstance(x, dict) else x) for x in v)
        elif isinstance(v, dict):
            v = v.get("nombre") or v.get("etiqueta") or ""
        if v:
            partes.append(str(v))
    return " · ".join(partes)


# ── leer lo que el despacho trabaja (por capacidades; cada una puede faltar) ──────────────────────────────────────────

async def _leer(nombre: str, llamada) -> list:
    from tiqsi.modulo import opcional

    cap = opcional(nombre)
    if cap is None:
        return []
    try:
        r = await llamada(cap)
    except Exception:  # noqa: BLE001 — una capacidad que falla no deja sin coyuntura
        log.warning("Contexto del Observatorio: «%s» no respondió", nombre, exc_info=True)
        return []
    if isinstance(r, dict):
        r = r.get("documentos") or r.get("items") or []
    return [f for f in r or [] if isinstance(f, dict)]


async def asuntos(dias: int = DIAS, hoy: date | None = None) -> list[dict]:
    """Los asuntos de lo que el despacho trabaja: [{origen, texto}]."""
    desde = ((hoy or date.today()) - timedelta(days=dias)).isoformat()
    fuentes = (
        ("documento", "documentos.v1", lambda c: c.listar({"desde": desde}, limite=LIMITE),
         ("asunto", "sumilla", "etiquetas")),
        ("recibido", "recibidos.v1", lambda c: c.listar({"desde": desde}, limite=LIMITE),
         ("asunto", "materia", "materia_etiqueta", "etiquetas")),
        ("proyecto", "proyectos.v1", lambda c: c.pendientes(), ("titulo", "materia", "etiquetas")),
        ("tarea", "tareas.v1", lambda c: c.listar(limite=LIMITE), ("titulo", "descripcion", "etiquetas")),
    )
    salida = []
    for origen, nombre, llamada, claves in fuentes:
        for fila in await _leer(nombre, llamada):
            texto = _texto(fila, claves)
            if texto:
                # Los temas que trae la fila por su tipo de caso (Punku, 2026-11-14), solo los que el Observatorio conoce.
                temas = [t for t in fila.get("temas") or () if isinstance(t, str) and t in TEMAS]
                salida.append({"origen": origen, "texto": texto, **({"temas": temas} if temas else {})})
    return salida


async def temas_activos(dias: int = DIAS) -> dict[str, dict]:
    """Los temas activos de la entidad ahora (vacío sin anfitrión o sin las capacidades)."""
    try:
        lista = await asuntos(dias)
    except Exception:  # noqa: BLE001 — fuera de un anfitrión activo no hay contexto
        log.info("Contexto del Observatorio: sin anfitrión, sin contexto")
        return {}
    temas = activos(lista)
    log.info("Contexto del Observatorio: %s asuntos; temas activos: %s", len(lista),
             ", ".join(f"{t} ({c['cuenta']})" for t, c in temas.items()) or "ninguno")
    return temas


def _principal(argv: list[str]) -> int:
    import argparse

    p = argparse.ArgumentParser(prog="python -m qhawana.contexto", description="Los temas que toca un asunto (puro).")
    p.add_argument("--texto", action="append", required=True, help="un asunto (se puede repetir)")
    a = p.parse_args(argv)
    for t in a.texto:
        print(f"{t}\n  → {', '.join(sorted(temas_de(t))) or 'ningún tema'}")
    print(activos([{"origen": "documento", "texto": t} for t in a.texto], umbral=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
