"""qhawana/piezas_catalogo.py — el catálogo de piezas del Observatorio: una pieza por cada variable que da para una, con el
gráfico que su variable pide (2026-11-23, Edison: «genere todas las piezas posibles, organizar y agrupar profesionalmente
las piezas… evitar poner fecha o año a las piezas»; y «los gráficos no deben ser los mismos, deben ser de acuerdo a la
exigencia de la variable»; datafw decisiones §8.23 y §8.24).

De dónde: los datos que datafw entrega al Observatorio (`indice.json` y `tema-*.json`, `tools/observatorio_datos.py`), los
mismos que la web y los avisos. Aquí se elige qué se avisa y cómo se dibuja; nada se calcula.

El gráfico lo decide la variable (`escenas_de`; la tabla entera, en datafw decisiones §8.24):

- **en el tiempo** (el Perú o el territorio de la variable): `serie` (una línea) para una tasa, un índice (con su línea de
  base 100), un saldo o cualquier serie larga, mensual o trimestral; `columnas` para un monto que se suma por periodo
  (presupuesto, devengado, denuncias, víctimas), para una variación con signo y para dos a cuatro periodos;
- **entre territorios o categorías**: `ranking` de departamentos (veinte o más) o de categorías (programas, funciones,
  ciudades), con barras a los dos lados del cero si hay negativos y el cambio frente al periodo anterior en pp (una tasa),
  en porcentaje (un monto) o como diferencia;
- **comparación**: `lineas` cuando la variable trae de dos a ocho curvas en el tiempo (el Perú frente a Chile, Colombia,
  México, Brasil y América Latina; el Perú y Ayacucho), con el Perú resaltado; `barras` cuando trae pocas categorías en
  pocos periodos (urbano y rural; un semestre frente al anterior por ámbito);
- **un dato**: `cifra`, cuando la variable es un solo número y no es parte de una familia.

Las **familias**: las variables de un solo número que son la misma medida partida por ciudad, por departamento o por año
(«Tasa de desempleo, 2025 — ciudad de Abancay», «… — ciudad de Arequipa»…; «Denuncias por extorsión en Ayacucho, 2021»,
«…, 2022»…) se juntan en una pieza: un ranking (con el Perú de referencia) o una serie.

Dónde: `<destino>/<tema>/<variable>/` (pieza.toml y datos.json), el grupo con el nombre del tema del Observatorio. El nombre
sale de la variable, sin años: una pieza se rehace con el periodo que traigan los datos. Los textos usan las cifras entre
llaves (`{ultimo_periodo}`, `{departamentos_periodo}`), nunca el año escrito.

Volver a correr: datos.json se pone al día (el periodo nuevo) y pieza.toml se rehace solo si nadie lo editó (su
`[general] huella` todavía cuadra con lo escrito); lo editado se respeta. `--rehacer` rehace también los de antes de la
huella (los que el catálogo escribió y nadie tocó). Simula por defecto: cuenta y muestra ejemplos; `--aplicar` escribe.

    python -m qhawana.piezas_catalogo --datos <carpeta de indice.json> --destino <laboratorio/piezas> [--resaltar Ayacucho] [--aplicar]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import tomllib
import unicodedata
from collections import Counter
from pathlib import Path

from qhawana import apa
from qhawana import piezas as pz
from qhawana.contrato import _curva, _texto, como_publicada, estudio_de, periodo_num
from qhawana.video import _PROPIO

PERU = "00"
MINIMO_DEPARTAMENTOS = 20
MINIMO_PUNTOS = 5
# Una nota de proceso dentro de un nombre o de una cita: «(cálculo propio con …)», «— proxy propio (…)» (feedback de
# Edison: en lo que se publica no va el método; va en la ficha técnica). «Techo Propio» no es nota: hace falta el verbo.
_NOTA_PROCESO = re.compile(r"\s*\([^()]*\b(?:(?:c[aá]lculo|elaboraci[oó]n|estimaci[oó]n)\s+propi[ao]s?|proxy)\b[^()]*\)"
                           r"|\s+[—–]\s+(?:proxy|(?:c[aá]lculo|elaboraci[oó]n|estimaci[oó]n)\s+propi[ao])\b.*$", re.IGNORECASE)
_ANIO = re.compile(r"\b(19|20)\d{2}(?:\s*[-–]\s*(19|20)?\d{2,4})?\b")


_COLGANTES = {"de", "del", "la", "el", "los", "las", "y", "a", "en", "al", "con", "respecto", "base", "desde", "por", "para"}


def _palabras(texto: str, parentesis: bool = False) -> list[str]:
    t = str(texto) if parentesis else re.sub(r"\([^()]*\)", " ", str(texto))   # entre paréntesis explica; tras la raya, distingue
    t = _ANIO.sub(" ", t)
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return [w for w in re.split(r"[^a-z0-9]+", t) if w]


def _recortar(palabras: list[str], sitio: int) -> list[str]:
    salida: list[str] = []
    for w in palabras:
        if len("-".join(salida + [w])) > sitio:
            break
        salida.append(w)
    while salida and salida[-1] in _COLGANTES:
        salida.pop()
    return salida


def corto(texto: str, tope: int = 80, parentesis: bool = False) -> str:
    """El nombre de carpeta de una variable, sin años y cortado entre palabras: «PBI trimestral a precios constantes de
    2007» → «pbi-trimestral-a-precios-constantes». Si no cabe, se acorta primero el comienzo (a sus primeras palabras) y
    después el tramo del medio; el último tramo tras la raya, que distingue a las hermanas, siempre queda."""
    tramos = [_palabras(x, parentesis) for x in re.split(r"\s+[—–]\s+", str(texto)) if _palabras(x, parentesis)]
    if not tramos:
        return "pieza"
    if len("-".join(w for tr in tramos for w in tr)) <= tope or len(tramos) == 1:
        return "-".join(_recortar([w for tr in tramos for w in tr], tope)) or "pieza"
    primero, medio, ultimo = tramos[0][:4], [w for tr in tramos[1:-1] for w in tr], tramos[-1]
    while primero and primero[-1] in _COLGANTES:
        primero.pop()
    sitio = tope - len("-".join(primero + ultimo)) - 2
    return "-".join(primero + _recortar(medio, max(sitio, 0)) + ultimo) or "pieza"


PAISES = {"PER": "Perú", "CHL": "Chile", "COL": "Colombia", "MEX": "México", "BRA": "Brasil", "ARG": "Argentina",
          "BOL": "Bolivia", "ECU": "Ecuador", "LCN": "América Latina", "OED": "OCDE", "WLD": "Mundo"}
_SIN_GLIFO = {"∪": " o ", "∩": " y ", "→": " a "}      # lo que la letra de las imágenes no dibuja
FRECUENTES = ("mensual", "trimestral", "diaria")
MAXIMO_LINEAS = 8
LARGA = 30                    # más periodos que esto: una línea, nunca columnas
_MONTO = re.compile(r"\b(millones?|miles|soles|s/|us\$|denuncias|v[ií]ctimas|personas|estudiantes|alumnos|docentes|locales|"
                    r"servicios|hogares|clientes|casos|proyectos|empresas|viviendas|instituciones|homicidios)\b", re.IGNORECASE)
_PER_CAPITA = re.compile(r"\bpor\b|\bal mes\b|\bpromedio\b|per c[aá]pita|\bmediana?\b|\bmedio\b|\btasa\b", re.IGNORECASE)
_TECNICA = re.compile(r"V de Cram|posici[oó]n \(|p-valor|coeficiente|estad[ií]stico", re.IGNORECASE)
_PARTE = re.compile(r"^(ciudad|departamento|provincia|regi[oó]n) de (.+)$", re.IGNORECASE)
_BASE = re.compile(r"(?:=\s*100|base\s+100|100\s*=)")
_PERU = ("Perú", "PER", "Peru", "Nacional", "Total")


def _unidad_corta(unidad: str) -> str:
    """La unidad para distinguir dos variables del mismo nombre: «soles de 2025 al mes» → «soles-constantes-al-mes»."""
    return corto(re.sub(r"\bde\s+(19|20)\d{2}\b", "constantes", str(unidad)), 30)


def naturaleza(v: dict) -> str:
    """Qué mide la variable, para elegir el gráfico y cómo se dice su cambio: «tasa» (un porcentaje o puntos), «indice»
    (un índice, un precio, un tipo de cambio), «monto» (algo que se suma por periodo: soles, denuncias, personas) o
    «nivel» (un promedio, un valor por habitante, años)."""
    u, nat = str(v.get("u") or "").lower(), str(v.get("nat") or "")
    if pz.es_pct(u) or u.startswith("porcentaje") or "puntos porcentuales" in u or "puntos básicos" in u or nat == "tasa":
        return "tasa"
    if "índice" in u or "indice" in u or nat in ("indice", "precio") or " por us$" in u:
        return "indice"
    if nat in ("flujo", "stock") or (_MONTO.search(u) and not _PER_CAPITA.search(f"{u} {v.get('n') or ''}")):
        return "monto"
    return "nivel"


def modo_cambio(v: dict) -> str:
    """El cambio de la variable: pp (una tasa), porcentaje (un monto o un nivel en soles) o diferencia (años, un índice)."""
    n = naturaleza(v)
    if n == "tasa":
        return "pp"
    if n == "monto" or re.search(r"\bs/|soles|us\$", str(v.get("u") or ""), re.IGNORECASE):
        return "porcentaje"
    return "diferencia"


def _numeros(puntos) -> list[tuple[str, float]]:
    return [(str(p[0]), float(p[1])) for p in puntos or []
            if isinstance(p, (list, tuple)) and len(p) >= 2 and isinstance(p[1], (int, float)) and not isinstance(p[1], bool)]


def _ind(datos_tema: dict, v: dict, fila: list) -> dict:
    ind = ((datos_tema.get("ind") or {}).get(estudio_de(v, fila)) or {}).get(fila[1])
    return ind if isinstance(ind, dict) else {}


def _serie(datos_tema: dict, v: dict, fila: list, territorio_nombre: str) -> list[tuple[str, float]]:
    """La serie de la variable en un territorio: la curva con el nombre del territorio si el indicador las trae así; si
    no, la principal (como la ficha de «observatorio.v1»)."""
    ind = _ind(datos_tema, v, fila)
    if not ind:
        return []
    curvas = ind.get("c") or {}
    puntos = curvas.get(territorio_nombre) if isinstance(curvas.get(territorio_nombre), list) else _curva(ind)[1]
    return _numeros(puntos)


def _en_orden(puntos: list[tuple[str, float]]) -> list[tuple[str, float]]:
    """Los puntos en el orden del tiempo (los que no son un tiempo, fuera)."""
    con = [(periodo_num(p), p, x) for p, x in puntos]
    return [(p, x) for n, p, x in sorted((c for c in con if c[0] is not None), key=lambda c: c[0])]


def _ordenar(puntos: list[tuple[str, float]]) -> tuple[list[tuple[str, float]], bool]:
    """Los puntos en el orden del tiempo si todos son un tiempo (→ True); si no («Superciclo», «I trim»), como vienen."""
    if puntos and all(periodo_num(p) is not None for p, _x in puntos):
        return _en_orden(puntos), True
    return list(puntos), False


def _fuente(datos_tema: dict, v: dict, fila: list, estudio: dict) -> str:
    """La referencia APA 7 (la del Observatorio: la fuente del paquete, su URL y el año del estudio) con el título entre
    _guiones bajos_, sin notas de proceso («cálculo propio sobre…» no va en lo que se publica)."""
    m = _ind(datos_tema, v, fila).get("m") or {}
    cita = _texto(datos_tema, m.get("fuente")) or _texto(datos_tema, m.get("publicacion")) or v.get("i", "")
    cita = _NOTA_PROCESO.sub("", _PROPIO.sub("", cita)).strip(" ,;:")
    p = apa.partes(cita, _texto(datos_tema, m.get("url")), (estudio.get("fecha") or "")[:4] or None)
    if not p.get("autor") and v.get("i"):
        p["autor"] = apa.autor_institucional(_PROPIO.sub("", v["i"]).strip())
    return apa.texto(p, ("_", "_"))


# ── qué escena pide cada forma de los datos ─────────────────────────────────────────────────────────────────────────

def escena_tiempo(puntos: list[tuple[str, float]], v: dict) -> dict:
    """La escena de una serie en el tiempo, con el gráfico que su variable pide (la regla está en el docstring del módulo).
    Un solo punto es una `cifra`."""
    puntos, son_tiempo = _ordenar(puntos)
    unidad = str(v.get("u") or "")
    if len(puntos) == 1:
        p, x = puntos[0]
        return {"tipo": "cifra", "unidad": unidad, "valor": x, "periodo": p}
    n, nat = len(puntos), naturaleza(v)
    negativos = any(x < 0 for _p, x in puntos)
    if v.get("f") in FRECUENTES or n > LARGA:
        tipo = "serie"
    elif (nat == "monto" and v.get("nat") != "stock") or negativos or n <= 4:
        tipo = "columnas"
    else:
        tipo = "serie"
    if tipo == "serie" and not son_tiempo:
        tipo = "columnas"
    d = {"tipo": tipo, "unidad": unidad, "puntos": [[p, x] for p, x in puntos], "periodo": f"{puntos[0][0]}–{puntos[-1][0]}"}
    if tipo == "serie":
        d["posiciones"] = [periodo_num(p) for p, _x in puntos]
    return d


def escena_ranking(series: dict[str, dict[str, float]], v: dict, referencia: dict[str, float] | None = None,
                   minimo: int = 3) -> dict | None:
    """El ranking de territorios o categorías en el último periodo que más comparten, con el cambio frente al anterior si
    todos lo tienen y la referencia (el Perú) si la hay. Admite negativos (barras a los dos lados del cero)."""
    series = {k: s for k, s in series.items() if s}
    ultimos = Counter(max(s, key=lambda p: periodo_num(p) or 0) for s in series.values())
    if not ultimos:
        return None
    periodo, n = ultimos.most_common(1)[0]
    if n < minimo:
        return None
    con = {k: s for k, s in series.items() if periodo in s}
    previos = Counter(max((p for p in s if (periodo_num(p) or 0) < (periodo_num(periodo) or 0)), key=periodo_num, default=None)
                      for s in con.values())
    antes = next((p for p, _n in previos.most_common() if p), None)
    if antes and not all(antes in s for s in con.values()):
        antes = None
    filas = [{"nombre": k, "valor": s[periodo], **({"antes": s[antes]} if antes else {})} for k, s in con.items()]
    d = {"tipo": "ranking", "unidad": str(v.get("u") or ""), "filas": filas, "periodo": periodo}
    if antes:
        d["periodo_antes"] = antes
    if referencia and periodo in referencia:
        d["referencia"] = {"nombre": "Perú", "clave": "peru", "valor": referencia[periodo],
                           **({"antes": referencia[antes]} if antes and antes in referencia else {})}
    return d


def escena_barras(curvas: dict[str, list[tuple[str, float]]], v: dict) -> dict | None:
    """Pocas categorías en pocos periodos, en barras agrupadas: las categorías son las curvas y los grupos, sus periodos;
    si los puntos no son un tiempo (ámbitos) y las curvas sí (semestres), al revés."""
    puntos_tiempo = all(periodo_num(p) is not None for c in curvas.values() for p, _x in c)
    if not puntos_tiempo:          # los puntos son las categorías; las curvas, los grupos
        cats = list(dict.fromkeys(p for c in curvas.values() for p, _x in c))
        grupos = list(curvas)
        valores = {k: {g: x for g, c in curvas.items() for p, x in c if p == k} for k in cats}
    else:
        cats = list(curvas)
        grupos = sorted({p for c in curvas.values() for p, _x in c}, key=lambda p: periodo_num(p) or 0)
        valores = {k: {p: x for p, x in c} for k, c in curvas.items()}
    todos = [x for d in valores.values() for x in d.values()]
    if not (2 <= len(cats) <= 8 and 1 <= len(grupos) <= 4) or min(todos) < 0:
        return None
    if len(cats) >= 3 and max(len(str(k)) for k in cats) > 16:   # nombres largos: caben en un ranking, no bajo una columna
        return None
    return {"tipo": "barras", "unidad": str(v.get("u") or ""), "categorias": cats, "grupos": grupos, "valores": valores,
            "periodo": grupos[-1] if puntos_tiempo else ""}


def escena_lineas(curvas: dict[str, list[tuple[str, float]]], v: dict) -> dict:
    """Varias curvas en el tiempo, en un eje; el Perú resaltado si está, con el nombre del país si viene en código."""
    periodos = sorted({p for c in curvas.values() for p, _x in c}, key=lambda p: periodo_num(p) or 0)
    nombre = lambda k: PAISES.get(k, k)  # noqa: E731
    resaltar = next((nombre(k) for k in curvas if k in _PERU), nombre(next(iter(curvas))))
    return {"tipo": "lineas", "unidad": str(v.get("u") or ""), "periodos": periodos,
            "posiciones": [periodo_num(p) for p in periodos], "resaltar": resaltar,
            "series": [{"nombre": nombre(k), "puntos": [[p, x] for p, x in _en_orden(c)]} for k, c in curvas.items()],
            "periodo": f"{periodos[0]}–{periodos[-1]}"}


def escenas_de(v: dict, indice: dict, temas: dict, minimo_departamentos: int = MINIMO_DEPARTAMENTOS) -> dict[str, dict]:
    """Las escenas de una variable, en orden, con el gráfico que pide su forma: {nombre de la escena: datos}."""
    terr = {t["k"]: t for t in indice.get("territorios") or []}
    departamentos = {t["n"] for t in terr.values() if t.get("g") == "departamento"}
    datos_tema = temas.get(v.get("t")) or {}
    filas = v.get("r") or []
    escenas: dict[str, dict] = {}
    peru = next((r for r in filas if r and r[0] == PERU), None)
    deps = [r for r in filas if r and (terr.get(r[0]) or {}).get("g") == "departamento"]

    if len(filas) == 1:
        curvas = {k: _numeros(c) for k, c in (_ind(datos_tema, v, filas[0]).get("c") or {}).items() if isinstance(c, list)}
        curvas = {k: c for k, c in curvas.items() if c}
        if len(curvas) >= 2:
            return _escenas_curvas(curvas, v, departamentos, minimo_departamentos)
        if curvas:
            puntos = next(iter(curvas.values()))
            nombre = "nacional" if peru else "evolucion"
            escenas[nombre] = escena_tiempo(puntos, v)
            escenas[nombre]["territorio"] = (terr.get(filas[0][0]) or {}).get("n", "") if (terr.get(filas[0][0]) or {}).get("g") in (
                "pais", "departamento", "subregion", "region", "area", "ciudad") else ""
        return escenas

    if peru:
        puntos = _serie(datos_tema, v, peru, "Perú")
        if puntos:
            escenas["nacional"] = escena_tiempo(puntos, v) | {"territorio": "Perú"}
    if len(deps) >= minimo_departamentos:
        series = {terr[r[0]]["n"]: dict(_en_orden(_serie(datos_tema, v, r, terr[r[0]]["n"]))) for r in deps}
        ref = dict(_serie(datos_tema, v, peru, "Perú")) if peru else None
        rank = escena_ranking(series, v, ref, minimo_departamentos)
        if rank:
            escenas["departamentos"] = rank
    if escenas.get("nacional", {}).get("tipo") == "cifra" and "departamentos" in escenas:
        del escenas["nacional"]             # el Perú de un solo número ya va como referencia del ranking
    return escenas


def _una_cifra(v: dict, indice: dict, temas: dict, periodo: str) -> dict | None:
    """La escena «cifra» de una publicación unida de un solo año: la de ese año, aunque la variable que la reúne traiga la serie."""
    puntos = [p for p in _numeros((_ind(temas.get(v.get("t")) or {}, v, v["r"][0]).get("c") or {}).get("")) if p[0] == periodo]
    return escena_tiempo(puntos, v) if puntos else None


def _escenas_curvas(curvas: dict[str, list[tuple[str, float]]], v: dict, departamentos: set[str], minimo_departamentos: int
                    ) -> dict[str, dict]:
    """Las escenas de una variable que trae varias curvas en un territorio (países, departamentos, programas, periodos)."""
    nombres = set(curvas)
    peru = next((k for k in curvas if k in _PERU), None)
    son_tiempo = all(periodo_num(p) is not None for c in curvas.values() for p, _x in c)
    largas = max(len(c) for c in curvas.values())
    if len(nombres & departamentos) >= minimo_departamentos:
        escenas: dict[str, dict] = {}
        if peru and len(curvas[peru]) >= 2:
            escenas["nacional"] = escena_tiempo(curvas[peru], v) | {"territorio": "Perú"}
        series = {k: dict(_en_orden(c)) for k, c in curvas.items() if k in departamentos}
        rank = escena_ranking(series, v, dict(_en_orden(curvas[peru])) if peru else None, minimo_departamentos)
        if rank:
            escenas["departamentos"] = rank
        return escenas
    # una curva por periodo, de un punto cada una («Ley 2022», «Ley 2023»…): es una serie en el tiempo
    if largas == 1 and son_tiempo:
        unicos = [c[0] for c in curvas.values()]
        if len({p for p, _x in unicos}) == len(unicos):
            return {"evolucion": escena_tiempo(unicos, v) | {"territorio": ""}}
    if son_tiempo and largas >= MINIMO_PUNTOS and 2 <= len(curvas) <= MAXIMO_LINEAS:
        return {"comparacion": escena_lineas({k: c for k, c in curvas.items() if len(c) >= 2}, v)}
    if largas <= 4 and len(curvas) <= 8:
        barras = escena_barras(curvas, v)
        if barras:
            return {"grupos": barras}
    puntos_tiempo = all(periodo_num(p) is not None for c in curvas.values() for p, _x in c)
    if not puntos_tiempo and all(periodo_num(k) is not None for k in curvas):
        # los puntos son las categorías (ámbitos) y las curvas, los periodos (semestres): el ranking va por categoría
        por_categoria: dict[str, dict[str, float]] = {}
        for periodo, c in curvas.items():
            for cat, x in c:
                por_categoria.setdefault(cat, {})[periodo] = x
        rank = escena_ranking(por_categoria, v)
        if rank:
            return {"categorias": rank}
    if len(curvas) >= 3:
        rank = escena_ranking({k: dict(c) if son_tiempo else {c[-1][0]: c[-1][1]} for k, c in curvas.items()}, v)
        if rank:
            return {"categorias": rank}
    return {}


# ── las familias: la misma medida partida en variables de un número ────────────────────────────────────────────────

def _cabeza(nombre: str) -> tuple[str, str]:
    """(la medida sin años ni lo que va entre paréntesis, la parte tras la raya): «Tasa de desempleo, 2025 — ciudad de
    Abancay» → («tasa de desempleo», «ciudad de Abancay»)."""
    partes = re.split(r"\s+[—–]\s+", str(nombre), maxsplit=1)
    cabeza = re.sub(r"\([^()]*\)", " ", partes[0])
    cabeza = _ANIO.sub(" ", cabeza)
    cabeza = re.sub(r"[\s,;:]+", " ", cabeza).strip(" ,").lower()
    return cabeza, (partes[1].strip() if len(partes) > 1 else "")


def _titulo_sin_anio(nombre: str) -> str:
    """El nombre visible sin el año: «Denuncias por extorsión en Ayacucho, 2021» → «Denuncias por extorsión en Ayacucho»."""
    t = re.sub(r"\((?:[^()]*\b(?:19|20)\d{2}\b[^()]*|m[aá]ximo de la serie|(?:estimaci[oó]n )?preliminar|cifra preliminar)\)", " ", str(nombre))
    t = _ANIO.sub(" ", t)
    t = re.sub(r"\s+([,;:])", r"\1", re.sub(r"\s{2,}", " ", t)).strip(" ,;:—–")
    return re.sub(r"[,;:]\s*(?=[—–]|$)", "", t).strip()


def familias(sueltas: list[tuple[dict, dict]], indice: dict) -> list[dict]:
    """Junta las variables de un número que son la misma medida por territorio o por año. `sueltas`: [(variable, su
    escena cifra)]. → [{nombre, variables, escenas, variable_fuente}] (las que no se juntan, fuera)."""
    terr = {t["k"]: t for t in indice.get("territorios") or []}
    departamentos = {t["n"] for t in terr.values() if t.get("g") == "departamento"}
    por_parte: dict[tuple, list] = {}
    por_anio: dict[tuple, list] = {}
    for v, d in sueltas:
        cabeza, parte = _cabeza(v.get("n", ""))
        llave = (v.get("t"), v.get("e"), v.get("u"), cabeza)
        m = _PARTE.match(parte)
        if m:
            por_parte.setdefault(llave + (m[1].lower(),), []).append((m[2].strip(), v, d))
        elif not parte or periodo_num(parte) is None:
            por_anio.setdefault(llave + (parte.lower(),), []).append((v, d))
    salida: list[dict] = []
    for (t, e, u, cabeza, clase), miembros in sorted(por_parte.items(), key=lambda x: str(x[0])):
        if len(miembros) < 5:
            continue
        v0 = miembros[0][1]
        # el Perú: la misma medida sin la parte, en el país
        ref = next((d for vv, d in sueltas if (vv.get("t"), vv.get("e"), vv.get("u")) == (t, e, u) and _cabeza(vv.get("n", "")) == (cabeza, "")
                    and any(r and r[0] == PERU for r in vv.get("r") or [])), None)
        series = {nombre: {d["periodo"]: d["valor"]} for nombre, _v, d in miembros}
        es_dep = clase == "departamento" and len(set(series) & departamentos) >= MINIMO_DEPARTAMENTOS
        rank = escena_ranking(series, v0, {ref["periodo"]: ref["valor"]} if ref else None, 5)
        if not rank:
            continue
        base = _titulo_sin_anio(v0["n"].split(" — ")[0])
        clase_texto = {"ciudad": "ciudad", "departamento": "departamento", "provincia": "provincia"}.get(clase, "región")
        salida.append({"nombre": f"{base} — por {clase_texto}", "variables": [m[1] for m in miembros],
                       "escenas": {"departamentos" if es_dep else "categorias": rank}, "variable_fuente": v0})
    for (t, e, u, cabeza, parte), todos in sorted(por_anio.items(), key=lambda x: str(x[0])):
        # los que dicen lo mismo sin el año («…, 2021», «…, 2023 (máximo de la serie)»); un corte o una fuente distinta
        # entre paréntesis («(según el CEIC)») queda suelto
        nombre = Counter(_titulo_sin_anio(v["n"]) for v, _d in todos).most_common(1)[0][0]
        miembros = [(v, d) for v, d in todos if _titulo_sin_anio(v["n"]) == nombre]
        periodos = {d["periodo"] for _v, d in miembros}
        if len(miembros) < 2 or len(periodos) < len(miembros) or not all(periodo_num(p) is not None for p in periodos):
            continue
        v0 = miembros[0][0]
        escena = escena_tiempo([(d["periodo"], d["valor"]) for _v, d in miembros], v0) | {"territorio": ""}
        salida.append({"nombre": nombre, "variables": [v for v, _d in miembros], "escenas": {"evolucion": escena}, "variable_fuente": v0})
    return salida


# ── los textos de la pieza: dependen de la escena ──────────────────────────────────────────────────────────────────

def _texto_cambio(v: dict, campo_pp: str = "variacion", campo_pct: str = "variacion_pct") -> str:
    m = modo_cambio(v)
    return f"{{{campo_pct}}}" if m == "porcentaje" else f"{{{campo_pp}}}" + (" pp" if m == "pp" else "")


def ajustes_de(nombre: str, clave: str, v: dict, escenas: dict, tema: dict, fuente: str, resaltar: str = "") -> dict:
    """El pieza.toml de una pieza del catálogo: títulos, subtítulos, mensajes y cierre según sus escenas."""
    unidad = str(v.get("u") or "")
    modo = modo_cambio(v)
    resalta = ""
    for d in escenas.values():
        if d["tipo"] == "ranking" and resaltar and any(f["nombre"] == resaltar for f in d["filas"]):
            resalta = resaltar
    a = pz.plantilla(clave)
    a["general"].update({"titulo": nombre, "grupo": tema.get("n", v.get("t", "")), "resaltar": resalta,
                         "decimales": v.get("d") if isinstance(v.get("d"), int) else 1,
                         "variable": v.get("k", ""), "estudio": v.get("e", ""), "origen": "catálogo del Observatorio"})
    a["fuente"]["texto"] = fuente
    for e, d in escenas.items():
        pz.agregar_escena(a, e, d["tipo"], nombre, escenas)
    lineas = [f"🎬 *Observatorio · {tema.get('n', '')}*", f"*{nombre}*", ""]
    cierre: dict = {}
    sufijo = f"{unidad} · " if unidad else ""
    for e, d in escenas.items():
        sec, tipo = a[e], d["tipo"]
        lugar = d.get("territorio") or ""
        donde = f"{lugar}, " if lugar else ""
        if tipo in ("serie", "columnas"):
            sec["subtitulo"] = f"{sufijo}{donde}{{ultimo_periodo}}: {{ultimo}}"
            if tipo == "columnas":
                sec["cambio"] = modo
                lineas.append(f"• {donde}{{ultimo_periodo}}: *{{ultimo}}* ({{cambio}} frente a {{anterior_periodo}}).")
            else:
                if naturaleza(v) == "indice" and _BASE.search(unidad + " " + nombre):
                    sec["linea_base"] = 100.0
                lineas.append(f"• {donde}{{ultimo_periodo}}: *{{ultimo}}* ({_texto_cambio(v)} desde {{primero_periodo}}).")
            a["mensajes"][e] = f"📊 *{nombre}*\n{donde}{{primero_periodo}}–{{ultimo_periodo}}\n"
            cierre = cierre or {"grande": f"{lugar or nombre[:28]}: {{ultimo}}", "linea1": f"{{ultimo_periodo}}",
                                "linea2": (f"{{cambio}} frente a {{anterior_periodo}}" if tipo == "columnas"
                                           else f"{_texto_cambio(v)} desde {{primero_periodo}}"),
                                "linea4": "Máximo: {maximo} ({maximo_periodo})   ·   Mínimo: {minimo} ({minimo_periodo})" if len(d["puntos"]) >= 3 else ""}
        elif tipo == "cifra":
            sec["subtitulo"] = f"{unidad}" if unidad else ""
            sec["linea"] = f"{donde}{{{e}_periodo}}"
            lineas.append(f"• {donde}{{{e}_periodo}}: *{{valor}}*.")
            a["mensajes"][e] = f"📊 *{nombre}*\n{donde}{{{e}_periodo}}\n"
        elif tipo == "ranking":
            por = "departamento" if e == "departamentos" else ""
            sec["titulo"] = f"{nombre}, por departamento" if por and "por departamento" not in nombre.lower() else nombre
            sec["subtitulo"] = f"{sufijo}{{{e}_periodo}}" + (" · Perú: {peru}" if "referencia" in d else "")
            sec["cambio"] = modo
            sec["linea_referencia"] = naturaleza(v) != "monto"     # el Perú de un monto es la suma: no se compara con cada barra
            sec["mostrar_cambio"] = "periodo_antes" in d
            sec["encabezado_cambio"] = f"vs {{{e}_periodo_antes}}" if "periodo_antes" in d else ""
            sec["nota"] = f"A la derecha, el cambio frente a {{{e}_periodo_antes}}" if "periodo_antes" in d else ""
            a["mensajes"][e] = f"📊 *{sec['titulo']}*\n{{{e}_periodo}}\n"
            lineas.append(f"• Más alto: {{mas_alto}} ({{mas_alto_valor}}); más bajo: {{mas_bajo}} ({{mas_bajo_valor}}), {{{e}_periodo}}.")
            if resalta:
                lineas.append("• {resaltado}: *{resaltado_valor}*, puesto {resaltado_puesto} de {total}.")
                cierre = {"grande": "{resaltado}: {resaltado_valor}", "linea1": f"puesto {{resaltado_puesto}} de {{total}} · {{{e}_periodo}}",
                          "linea2": "un periodo antes: {resaltado_antes}" if "periodo_antes" in d else "",
                          "linea3": "Perú: {peru}" if "referencia" in d else "",
                          "linea4": "Más alto: {mas_alto}, {mas_alto_valor}   ·   Más bajo: {mas_bajo}, {mas_bajo_valor}"}
            elif not cierre:
                cierre = {"grande": "{mas_alto}: {mas_alto_valor}", "linea1": f"el más alto de {{total}} · {{{e}_periodo}}",
                          "linea3": "Perú: {peru}" if "referencia" in d else "",
                          "linea4": "Más bajo: {mas_bajo}, {mas_bajo_valor}"}
        elif tipo == "lineas":
            sec["subtitulo"] = f"{sufijo}{{{e}_periodo}}"
            sec["resaltar"] = d["resaltar"]
            a["mensajes"][e] = f"📊 *{nombre}*\n{{{e}_periodo}}\n"
            lineas.append("• {resaltada}, {ultimo_periodo}: *{ultimo}*, puesto {resaltada_puesto} de {total}.")
            lineas.append("• Más alto: {mas_alto} ({mas_alto_valor}); más bajo: {mas_bajo} ({mas_bajo_valor}).")
            cierre = {"grande": "{resaltada}: {ultimo}", "linea1": "{ultimo_periodo} · puesto {resaltada_puesto} de {total}",
                      "linea4": "Más alto: {mas_alto}, {mas_alto_valor}   ·   Más bajo: {mas_bajo}, {mas_bajo_valor}"}
        elif tipo == "barras":
            sec["subtitulo"] = unidad
            a["mensajes"][e] = f"📊 *{nombre}*\n"
    a["mensajes"]["gif"] = "\n".join(lineas) + "\n"
    if cierre:
        a["cierre"].update({k: str(x) for k, x in cierre.items()})
    return a


def pieza_de(v: dict, indice: dict, temas: dict, resaltar: str = "", minimo_departamentos: int = MINIMO_DEPARTAMENTOS,
             minimo_puntos: int = MINIMO_PUNTOS, clave: str = "") -> tuple[dict, dict] | None:
    """(datos.json, ajustes de pieza.toml) de una variable, o None si no da para una pieza (un solo número va a
    `familias` o es una `cifra`: eso lo decide `catalogo`)."""
    escenas = escenas_de(v, indice, temas, minimo_departamentos)
    if not escenas or all(d["tipo"] == "cifra" for d in escenas.values()):
        return None
    return _armar(v, escenas, indice, temas, resaltar, clave)


def _armar(v: dict, escenas: dict, indice: dict, temas: dict, resaltar: str, clave: str, nombre: str = "") -> tuple[dict, dict]:
    datos_tema = temas.get(v.get("t")) or {}
    tema = next((t for t in indice.get("temas") or [] if t.get("k") == v.get("t")), {})
    nombre = nombre or str(v.get("n") or v.get("k"))
    for a, b in _SIN_GLIFO.items():
        nombre = re.sub(r"\s*" + re.escape(a) + r"\s*", b, nombre)
    nombre = _NOTA_PROCESO.sub("", nombre).strip() or nombre
    clave = clave or corto(nombre)
    fila = next((r for r in v.get("r") or [] if r and r[0] == PERU), (v.get("r") or [None])[0])
    estudio = (indice.get("estudios") or {}).get(estudio_de(v, fila)) or {}
    ajustes = ajustes_de(nombre, clave, v, escenas, tema, _fuente(datos_tema, v, fila, estudio), resaltar)
    cifras = {"_": f"{v.get('t')}/{clave}/datos.json — las cifras de la pieza; GENERADO por qhawana.piezas_catalogo; no editar",
              **{e: {k: x for k, x in d.items() if k != "territorio"} for e, d in escenas.items()}}
    return cifras, ajustes


# ── la huella: se rehace lo que nadie editó ────────────────────────────────────────────────────────────────────────

def _si_cambia(ruta: Path, texto: str) -> bool:
    """Escribe `texto` en `ruta` solo si cambia: un archivo igual conserva su fecha, y `armar-todas` (que compara fechas)
    no rehace por eso una pieza que sigue al día. → si escribió."""
    if ruta.is_file() and ruta.read_text(encoding="utf-8") == texto:
        return False
    ruta.write_text(texto, encoding="utf-8")
    return True


def huella(ajustes: dict) -> str:
    """La huella de un pieza.toml del catálogo (sin su propia huella): si el archivo todavía la da, nadie lo editó."""
    sin = json.loads(json.dumps(ajustes))
    sin.get("general", {}).pop("huella", None)
    return hashlib.sha256(pz.escribir_toml(sin).encode("utf-8")).hexdigest()[:16]


def editado(ruta: Path, rehacer: bool = False) -> bool:
    """¿Alguien editó este pieza.toml? Sin huella (escrito antes de ella), solo `rehacer` lo da por intacto si es del catálogo."""
    try:
        ajustes = tomllib.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return True
    gen = ajustes.get("general", {})
    if gen.get("origen") != "catálogo del Observatorio":
        return True
    if "huella" not in gen:
        return not rehacer
    try:
        return huella(ajustes) != gen["huella"]
    except pz.ErrorPieza:
        return True


def catalogo(datos: Path, destino: Path, resaltar: str = "", aplicar: bool = False, avisar=print, rehacer: bool = False,
             **umbrales) -> dict:
    """Arma (o pone al día) una pieza por cada variable que da para una. → {piezas, nuevas, rehechas, editadas, por_tema,
    por_tipo, sin_pieza, fallidas}."""
    indice = json.loads((Path(datos) / "indice.json").read_text(encoding="utf-8"))
    temas = {}
    for t in indice.get("temas") or []:
        ruta = Path(datos) / f"tema-{t['k']}.json"
        if ruta.is_file():
            temas[t["k"]] = json.loads(ruta.read_text(encoding="utf-8"))
    minimo_dep = umbrales.get("minimo_departamentos", MINIMO_DEPARTAMENTOS)
    destino = Path(destino)
    # lo que ya existe conserva su carpeta (la clave de la variable o de la familia → la carpeta)
    existentes: dict[str, Path] = {}
    for toml in destino.glob("*/*/pieza.toml"):
        try:
            gen = tomllib.loads(toml.read_text(encoding="utf-8")).get("general", {})
        except (OSError, tomllib.TOMLDecodeError):
            continue
        if gen.get("variable"):
            existentes.setdefault(str(gen["variable"]), toml.parent)

    piezas_: list[tuple[str, str, dict, dict]] = []     # (identidad, nombre, variable de la fuente, escenas)
    sueltas: list[tuple[dict, dict]] = []
    unidas: set[int] = set()                            # las publicaciones unidas de una sola cifra, entre las sueltas
    sin = 0
    for v in sorted(indice.get("variables") or [], key=lambda x: (x.get("t", ""), x.get("n", ""), x.get("e", ""))):
        escenas = escenas_de(v, indice, temas, minimo_dep)
        if escenas and all(d["tipo"] == "cifra" for d in escenas.values()):
            sueltas.append((v, next(iter(escenas.values()))))
        elif escenas:
            piezas_.append((str(v.get("k")), str(v.get("n") or v.get("k")), v, escenas))
        else:
            sin += 1
        # lo que datafw unió en ella y ya tenía su pieza (propia o en una familia) sigue al día con su nombre, su clave y sus
        # territorios; no estrena ninguna
        for x in v.get("tambien") or []:
            if x.get("k") == v.get("k"):
                continue
            w = como_publicada(v, x)
            if x.get("p") and len(w["r"]) == 1:
                d = _una_cifra(w, indice, temas, str(x["p"]))
                if d:
                    sueltas.append((w, d))
                    unidas.add(id(w))
            elif x.get("k") in existentes and (otras := escenas_de(w, indice, temas, minimo_dep)):
                piezas_.append((str(x["k"]), str(x.get("n")), w, otras))
    sueltas.sort(key=lambda x: (x[0].get("t", ""), x[0].get("n", ""), x[0].get("e", "")))      # las unidas, en su sitio de siempre
    juntas = familias(sueltas, indice)
    en_familia = {id(x) for f in juntas for x in f["variables"]}
    for f in juntas:
        ident = "familia:" + hashlib.sha256("|".join(sorted(str(x.get("k")) for x in f["variables"])).encode()).hexdigest()[:12]
        if ident not in existentes and any(id(x) in unidas for x in f["variables"]):
            continue
        piezas_.append((ident, f["nombre"], f["variable_fuente"], f["escenas"]))
    for v, d in sueltas:
        if id(v) in en_familia or (id(v) in unidas and str(v.get("k")) not in existentes):
            continue
        if _TECNICA.search(str(v.get("u") or "")):
            sin += 1
            continue
        piezas_.append((str(v.get("k")), str(v.get("n") or v.get("k")), v, {"dato": d | {"territorio": ""}}))

    vistos: dict[str, str] = {}
    for ident, _n, v, _e in piezas_:
        if ident in existentes:
            vistos[existentes[ident].name] = v.get("e", "")
    resumen = {"piezas": 0, "nuevas": 0, "rehechas": 0, "editadas": 0, "escritas": 0, "por_tema": Counter(), "por_tipo": Counter(),
               "sin_pieza": sin, "fallidas": []}
    # los nombres limpios eligen primero: «Denuncias por extorsión en Ayacucho» antes que «… (corte del Observatorio)»
    for ident, nombre, v, escenas in sorted(piezas_, key=lambda x: "(" in x[1]):
        if ident in existentes:
            clave = existentes[ident].name
        else:
            clave = corto(nombre)
            if clave in vistos and corto(nombre, parentesis=True) not in vistos:   # lo que va entre paréntesis distingue
                clave = corto(nombre, parentesis=True)
            if clave in vistos:   # el mismo nombre: se distingue por su estudio o, en el mismo estudio, por su unidad
                primero = vistos[clave]
                clave = f"{clave}-{_unidad_corta(v.get('u', '')) if primero == v.get('e') else corto(v.get('e', ''), 30)}"
            base, n = clave, 1
            while clave in vistos:
                n += 1
                clave = f"{base}-{n}"
        vistos[clave] = v.get("e", "")
        cifras, ajustes = _armar(v, escenas, indice, temas, resaltar, clave, nombre)
        ajustes["general"]["variable"] = ident
        try:
            c = pz.campos(ajustes, cifras)
            for donde, texto in pz.textos(ajustes):               # una llave mala se dice antes de escribir
                pz.rellenar(texto, c, donde)
            ajustes["general"]["huella"] = huella(ajustes)
        except (pz.ErrorPieza, KeyError, ValueError) as e:
            resumen["fallidas"].append(f"{clave}: {e}")
            continue
        carpeta = existentes.get(ident) or destino / v.get("t", "otros") / clave
        resumen["piezas"] += 1
        resumen["por_tema"][ajustes["general"]["grupo"]] += 1
        for d in escenas.values():
            resumen["por_tipo"][d["tipo"]] += 1
        toml = carpeta / "pieza.toml"
        nueva = not toml.exists()
        rehecha = not nueva and not editado(toml, rehacer)
        resumen["nuevas"] += nueva
        resumen["rehechas"] += rehecha
        resumen["editadas"] += not nueva and not rehecha
        if aplicar:
            carpeta.mkdir(parents=True, exist_ok=True)
            cifras["_"] = f"{v.get('t')}/{clave}/datos.json — las cifras de la pieza; GENERADO por qhawana.piezas_catalogo; no editar"
            resumen["escritas"] += _si_cambia(carpeta / "datos.json", json.dumps(cifras, ensure_ascii=False, indent=1) + "\n")
            if nueva or rehecha:
                resumen["escritas"] += _si_cambia(toml, pz.escribir_toml(pz._normalizar(ajustes)))
    avisar(f"{resumen['piezas']} piezas ({resumen['nuevas']} nuevas, {resumen['rehechas']} rehechas, {resumen['editadas']} editadas "
           f"que se respetan; {resumen['escritas']} archivos cambiaron) · {resumen['sin_pieza']} variables sin material para una"
           + (f" · {len(resumen['fallidas'])} fallidas" if resumen["fallidas"] else ""))
    for g, n in sorted(resumen["por_tema"].items(), key=lambda x: -x[1]):
        avisar(f"  {g}: {n}")
    avisar("  gráficos: " + ", ".join(f"{pz.NOMBRES_TIPO.get(t, t).lower()} {n}" for t, n in resumen["por_tipo"].most_common()))
    for f in resumen["fallidas"][:10]:
        avisar(f"  fallida: {f}")
    if not aplicar:
        avisar("(simulación: nada se escribió; --aplicar escribe)")
    return resumen


def _principal(argv: list[str]) -> int:
    p = argparse.ArgumentParser(prog="python -m qhawana.piezas_catalogo", description=__doc__.splitlines()[0])
    p.add_argument("--datos", type=Path, required=True, help="la carpeta con indice.json y tema-*.json (tools/observatorio_datos.py)")
    p.add_argument("--destino", type=Path, required=True, help="donde van las piezas, una carpeta por tema (datafw: laboratorio/piezas)")
    p.add_argument("--resaltar", default="", help="el departamento que va en negro y en el cierre (vacío: ninguno)")
    p.add_argument("--minimo-departamentos", type=int, default=MINIMO_DEPARTAMENTOS)
    p.add_argument("--minimo-puntos", type=int, default=MINIMO_PUNTOS)
    p.add_argument("--rehacer", action="store_true",
                   help="rehacer también los pieza.toml del catálogo escritos antes de la huella (los que nadie editó)")
    p.add_argument("--aplicar", action="store_true", help="escribir (sin esto, solo cuenta)")
    a = p.parse_args(argv)
    if not (a.datos / "indice.json").is_file():
        print(f"No hay indice.json en {a.datos}: genere antes los datos del Observatorio (datafw tools/observatorio_datos.py).",
              file=sys.stderr)
        return 2
    catalogo(a.datos, a.destino, a.resaltar, a.aplicar, avisar=lambda t: print(t, flush=True), rehacer=a.rehacer,
             minimo_departamentos=a.minimo_departamentos, minimo_puntos=a.minimo_puntos)
    return 0


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
