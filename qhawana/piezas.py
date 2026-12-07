"""qhawana/piezas.py — las piezas del Observatorio: el GIF (MP4 sin sonido) y los gráficos, cada uno con su mensaje, que se
mandan al tema «Observatorio» del chat y a su grupo de Telegram (2026-11-23, Edison: «control total» sobre títulos, textos
y colores; datafw decisiones §8.21).

Una pieza es una carpeta con dos archivos que manda quien la hace:

- `pieza.toml`: lo que se ve. Los títulos, los subtítulos, los nombres, los colores, el territorio resaltado, los tiempos
  del GIF, los textos de los mensajes y la fuente APA, todo comentado para quien lo edita.
- `datos.json`: las cifras ya calculadas, una entrada por escena, con su margen («fuera_del_margen») ya decidido por el
  cálculo. Aquí no se calcula: se dibuja y se escribe.

Los tipos de escena (el gráfico lo pide la variable, no la costumbre; datafw decisiones §8.24): `barras` (categorías ×
grupos, como las transiciones laborales por edad), `ranking` (los territorios o categorías de mayor a menor con la línea
de referencia, el resaltado y el cambio frente al periodo anterior, gris si queda dentro del margen; con barras a los dos
lados del cero si hay negativos), `serie` (una línea en el tiempo, con su línea de base si es un índice), `columnas` (una
columna por periodo: los montos de cada año, las variaciones con su signo), `lineas` (varias líneas en un eje, una
resaltada: el Perú frente a otros países) y `cifra` (un dato destacado). `[general] escenas` da su orden en el GIF y en el envío. El cierre del
GIF (`[cierre]`) es una cifra grande y hasta cuatro líneas sobre la última escena atenuada. Los textos ponen las cifras
entre llaves (`campos`): `{<grupo>_<categoría>}` de unas barras; `{<referencia>}`, `{resaltado_valor}`,
`{resaltado_puesto}`, `{mas_alto}`, `{suben}`… de un ranking; `{ultimo}`, `{variacion}`, `{cambio}`… de una serie o unas
columnas. La segunda escena que da los mismos campos los lleva con su nombre delante («ninis_mas_alto»; `TOCA`).

Qué sale (`armar`, en `<carpeta>/pieza/`): el MP4 de `[archivos] gif` (si lo hay y no se pide `--sin-gif`), un PNG por
escena y un `.txt` por mensaje, con la fuente al pie. Qué se envía (`envios`): el GIF con su texto y cada gráfico con el
suyo, por separado, con la entidad `observatorio:<clave>-<envío>` que usa el chat para reemplazarlos. Publicar es de
Qillqa (`scripts/pieza_observatorio.sh`): este módulo no escribe fuera de la carpeta de la pieza ni lee datafw ni Qillqa.

    python -m qhawana.piezas armar <carpeta> [--sin-gif]   # rehace pieza/ (el GIF tarda; --sin-gif, solo gráficos y textos)
    python -m qhawana.piezas revisar <carpeta> [--json]    # qué se enviaría, si está al día y qué falta
    python -m qhawana.piezas armar-todas <raíz> [--procesos 4]   # todas las de una carpeta; retoma donde quedó

Lo que se muestra no interpreta: cifras, puestos y diferencias. `revisar` avisa si un texto publicado dice «cálculo propio»
o «elaboración propia» (Edison: en lo que se publica no van notas de proceso).
"""
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import string
import sys
import tomllib
from pathlib import Path

PREFIJO = "observatorio:"
TIPOS = ("barras", "ranking", "serie", "columnas", "lineas", "cifra")
SALIDA = "pieza"
ALTOS = {"barras": 720, "ranking": 1080, "serie": 675, "columnas": 675, "lineas": 675, "cifra": 520}   # si pieza.toml no lo dice
# Los campos que da cada tipo, por bolsa: la primera escena de una bolsa los da sin prefijo; la siguiente que toque la
# misma bolsa, con su nombre delante («ninis_mas_alto»). «tiempo»: {ultimo}, {variacion}, {cambio}…; «orden»: {total},
# {mas_alto}, {mas_bajo}…
TOCA = {"serie": {"tiempo"}, "columnas": {"tiempo"}, "cifra": {"tiempo"}, "lineas": {"tiempo", "orden"}, "ranking": {"orden"},
        "barras": {"barras"}}
MODOS_CAMBIO = ("auto", "pp", "porcentaje", "diferencia")
NEGATIVO = "#B5484D"


def alto_de(tipo: str, d: dict) -> int:
    """El alto del gráfico si pieza.toml no lo dice: el de un ranking crece con sus filas (25 departamentos: 1080)."""
    if tipo == "ranking":
        return max(560, 230 + 34 * len(d.get("filas") or []))
    return ALTOS[tipo]
_PROPIO = re.compile(r"\b(?:c[aá]lculo|elaboraci[oó]n|estimaci[oó]n)\s+propi[ao]s?\b", re.IGNORECASE)
_CAMPO = string.Formatter()


class ErrorPieza(ValueError):
    """Lo que impide armar la pieza, dicho para quien edita `pieza.toml` (qué sección, qué falta)."""


# ── leer la pieza ────────────────────────────────────────────────────────────────────────────────────────────────────

def cargar(carpeta: Path) -> tuple[dict, dict]:
    """(ajustes de pieza.toml, cifras de datos.json); `ErrorPieza` si falta un archivo o no se puede leer."""
    toml, datos = carpeta / "pieza.toml", carpeta / "datos.json"
    for archivo in (toml, datos):
        if not archivo.is_file():
            raise ErrorPieza(f"Falta {archivo.name} en {carpeta}.")
    try:
        ajustes = tomllib.loads(toml.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as e:
        raise ErrorPieza(f"pieza.toml no se puede leer: {e}") from None
    try:
        cifras = json.loads(datos.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise ErrorPieza(f"datos.json no se puede leer: {e}") from None
    return ajustes, cifras


def escenas(ajustes: dict) -> list[str]:
    """Los nombres de las escenas, en el orden de `[general] escenas`."""
    lista = ajustes.get("general", {}).get("escenas", [])
    return [str(e) for e in lista] if isinstance(lista, list) else []


def faltas(ajustes: dict, cifras: dict) -> list[str]:
    """Lo que falta o no cuadra entre pieza.toml y datos.json (vacío si se puede armar)."""
    f: list[str] = []
    gen = ajustes.get("general", {})
    if not gen.get("clave"):
        f.append("[general] clave: falta (identifica la pieza en el chat).")
    lista = escenas(ajustes)
    if not lista:
        f.append("[general] escenas: falta la lista de escenas (por ejemplo [\"transiciones\", \"ninis\"]).")
    arch, men = ajustes.get("archivos", {}), ajustes.get("mensajes", {})
    if not ajustes.get("fuente", {}).get("texto"):
        f.append("[fuente] texto: falta la fuente (va al pie de cada imagen y de cada mensaje).")
    for e in lista:
        sec = ajustes.get(e)
        if not isinstance(sec, dict):
            f.append(f"[{e}]: la escena está en [general] escenas pero no tiene su sección.")
            continue
        tipo = sec.get("tipo")
        if tipo not in TIPOS:
            f.append(f"[{e}] tipo: «{tipo}» no es uno de {', '.join(TIPOS)}.")
        d = cifras.get(e)
        if not isinstance(d, dict):
            f.append(f"datos.json: no trae la escena «{e}».")
        elif d.get("tipo") != tipo:
            f.append(f"datos.json: «{e}» es de tipo «{d.get('tipo')}» y pieza.toml dice «{tipo}».")
        elif tipo == "ranking" and not d.get("filas"):
            f.append(f"datos.json: «{e}» no trae filas.")
        elif tipo == "serie" and len(d.get("puntos") or []) < 2:
            f.append(f"datos.json: «{e}» no trae dos puntos que unir.")
        elif tipo == "columnas" and not d.get("puntos"):
            f.append(f"datos.json: «{e}» no trae puntos.")
        elif tipo == "lineas" and not any(len(x.get("puntos") or []) >= 2 for x in d.get("series") or []):
            f.append(f"datos.json: «{e}» no trae una línea de dos puntos.")
        elif tipo == "cifra" and (not isinstance(d.get("valor"), (int, float)) or isinstance(d.get("valor"), bool)):
            f.append(f"datos.json: «{e}» no trae su valor.")
        if not arch.get(e):
            f.append(f"[archivos] {e}: falta el nombre de su imagen.")
        if e not in men:
            f.append(f"[mensajes] {e}: falta su mensaje.")
    if arch.get("gif") and "gif" not in men:
        f.append("[mensajes] gif: falta el mensaje del GIF.")
    return f


# ── el tramo de periodos de una escena en el tiempo (`desde`, `hasta`; Edison, 2026-11-23) ───────────────────────────

EN_EL_TIEMPO = ("serie", "columnas", "lineas")
_ANIO = re.compile(r"(?<!\d)(1[89]\d\d|2[01]\d\d)(?!\d)")


def _anio(periodo: str) -> int | None:
    m = _ANIO.search(str(periodo))
    return int(m.group(1)) if m else None


def _indice(periodos: list[str], texto: str, primero: bool) -> int | None:
    """Dónde empieza (`primero`) o termina el tramo que nombra `texto`: el periodo tal como viene («2015-06», «2003-T1»,
    «Ene.2011»; «2010» toma todos los de 2010) o, si no aparece así, un año dentro de los datos («2011» en «Ene.2011»)."""
    t = texto.strip().lower()
    hay = [k for k, p in enumerate(periodos) if str(p).strip().lower().startswith(t)]
    if hay:
        return hay[0] if primero else hay[-1]
    anios = [_anio(p) for p in periodos]
    if not re.fullmatch(r"\d{4}", t) or None in anios:
        return None
    a = int(t)
    if primero:
        return next((k for k, x in enumerate(anios) if x >= a), None)
    return next((k for k in range(len(anios) - 1, -1, -1) if anios[k] <= a), None)


def _tramo(periodos: list[str], desde: str, hasta: str, e: str) -> tuple[int, int] | str:
    """Los índices (i, j) de los periodos entre `desde` y `hasta`, incluidos, o lo que no cuadra dicho para la persona."""
    rango = f"los datos van de {periodos[0]} a {periodos[-1]}"
    i = _indice(periodos, desde, True) if desde else 0
    j = _indice(periodos, hasta, False) if hasta else len(periodos) - 1
    if i is None:
        return f"[{e}] desde: «{desde}» no es un periodo de los datos ni un año dentro de ellos ({rango})."
    if j is None:
        return f"[{e}] hasta: «{hasta}» no es un periodo de los datos ni un año dentro de ellos ({rango})."
    if i > j:
        return f"[{e}] desde «{desde}» queda después de hasta «{hasta}» ({rango})."
    return i, j


def recortar(ajustes: dict, cifras: dict) -> tuple[dict, list[str]]:
    """Las cifras con cada escena en el tiempo recortada a su `desde`–`hasta` de pieza.toml (vacíos: todo el periodo), y lo
    que no cuadra. Recorta antes de todo lo demás, para que el gráfico, las cifras entre llaves y el GIF digan el mismo
    tramo. datos.json no se toca: al poner al día el catálogo trae el periodo entero y el tramo se vuelve a aplicar."""
    nuevas, problemas = dict(cifras), []
    for e in escenas(ajustes):
        sec, d = ajustes.get(e), cifras.get(e)
        if not isinstance(sec, dict) or not isinstance(d, dict) or sec.get("tipo") not in EN_EL_TIEMPO:
            continue
        desde, hasta = str(sec.get("desde") or "").strip(), str(sec.get("hasta") or "").strip()
        if not desde and not hasta:
            continue
        d = dict(d)
        if sec["tipo"] == "lineas":
            series = [dict(x) for x in d.get("series") or []]
            periodos = [str(p) for p in d.get("periodos") or []] or list(dict.fromkeys(str(p) for x in series for p, _v in x.get("puntos") or []))
        else:
            periodos = [str(p) for p, _v in d.get("puntos") or []]
        if not periodos:
            continue
        tramo = _tramo(periodos, desde, hasta, e)
        if isinstance(tramo, str):
            problemas.append(tramo)
            continue
        i, j = tramo
        pos = d.get("posiciones")
        if isinstance(pos, list) and len(pos) == len(periodos):
            d["posiciones"] = pos[i:j + 1]
        if sec["tipo"] == "lineas":
            quedan = set(periodos[i:j + 1])
            if d.get("periodos"):
                d["periodos"] = periodos[i:j + 1]
            for x in series:
                x["puntos"] = [[p, v] for p, v in x.get("puntos") or [] if str(p) in quedan]
            d["series"] = series
        else:
            d["puntos"] = d["puntos"][i:j + 1]
        d.pop("periodo_texto", None)
        d["periodo"] = periodos[i] if i == j else f"{periodos[i]}–{periodos[j]}"
        nuevas[e] = d
    return nuevas, problemas


# ── las cifras que van entre llaves ─────────────────────────────────────────────────────────────────────────────────

def cifra(x: float, dec: int = 1) -> str:
    """La cifra con `dec` decimales, punto decimal y coma de miles (como la web: 272,541.0); lo negativo con el signo
    menos tipográfico (−24.9)."""
    return f"{x:,.{dec}f}".replace("-", "−")


def pct(x: float, dec: int = 1) -> str:
    return f"{cifra(x, dec)} %"


def es_pct(unidad: str) -> bool:
    """¿La unidad es un porcentaje («%», «% de la población»)? Entonces la cifra lleva « %» y un cambio va en «pp»."""
    u = str(unidad).strip().lower()
    return u.startswith("%") or u == "porcentaje" or u.startswith("porcentaje ")


def valor(x: float, unidad: str, dec: int = 1) -> str:
    """La cifra con « %» si la unidad es un porcentaje; si no, sola (la unidad la dice el subtítulo)."""
    return pct(x, dec) if es_pct(unidad) else cifra(x, dec)


def pp(d: float, dec: int = 1) -> str:
    """Una diferencia en puntos con su signo (−, el signo menos tipográfico)."""
    return f"{'+' if d >= 0 else '−'}{abs(d):,.{dec}f}"


def modo_cambio(unidad: str, modo: str = "auto") -> str:
    """Cómo se dice un cambio: en puntos porcentuales (una tasa), en porcentaje (un monto: soles, denuncias) o como
    diferencia en la unidad (años, un índice). `auto`: pp si la unidad es un porcentaje; si no, la diferencia."""
    if modo in MODOS_CAMBIO and modo != "auto":
        return modo
    return "pp" if es_pct(unidad) else "diferencia"


def cambio_texto(ahora: float, antes: float, unidad: str, dec: int = 1, modo: str = "auto", con_unidad: bool = True) -> str:
    """El cambio de `antes` a `ahora` con su signo: «+1.2 pp», «+8.4 %» o «+0.3» (un porcentaje sobre cero, como diferencia)."""
    m = modo_cambio(unidad, modo)
    if m == "porcentaje" and antes:
        return f"{pp((ahora - antes) / abs(antes) * 100, 1)} %"
    return pp(ahora - antes, dec) + (" pp" if m == "pp" and con_unidad else "")


def mezcla(color: str, hacia: str, a: float) -> str:
    """El color llevado hacia otro (el fondo) en `a`: 0, el mismo; 1, el otro. Acepta tokens («fondo») o #RRGGBB."""
    from qhawana import graficos as g
    rgb = lambda x: tuple(int(str(g.TOKENS.get(x, x)).lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))  # noqa: E731
    return "#" + "".join(f"{round(u + (w - u) * a):02X}" for u, w in zip(rgb(color), rgb(hacia)))


def barras(ajustes: dict, e: str, cifras: dict) -> tuple[list[tuple[str, str]], list[tuple[str, str, str]], dict]:
    """De unas barras: [(categoría, nombre)], [(grupo, nombre, color)] y {categoría: {grupo: valor}}. El orden y los nombres
    son los de pieza.toml (`[<escena>.nombres]`, `[<escena>.grupos]`); lo que no nombra, en el orden de datos.json."""
    sec, d = ajustes[e], cifras[e]
    nombres = sec.get("nombres") or {k: k for k in d["categorias"]}
    cats = [(k, str(v)) for k, v in nombres.items() if k in d["valores"]]
    grupos_toml = sec.get("grupos") or {}
    grupos = []
    for k in (list(grupos_toml) or d["grupos"]):
        g = grupos_toml.get(k, {})
        g = g if isinstance(g, dict) else {"nombre": str(g)}
        grupos.append((k, str(g.get("nombre", k)), str(g.get("color", "#2F5DA8"))))
    return cats, grupos, d["valores"]


def ranking(ajustes: dict, e: str, cifras: dict) -> tuple[list[dict], dict]:
    """De un ranking: las filas de mayor a menor (con `n`, el nombre que se ve) y la referencia."""
    sec, d = ajustes[e], cifras[e]
    nombres = sec.get("nombres") or {}

    def fila(x: dict) -> dict:
        antes = x.get("antes")
        sig = x.get("fuera_del_margen")
        return {"n": str(nombres.get(x["nombre"], x["nombre"])), "original": x["nombre"], "v": float(x["valor"]),
                "antes": None if antes is None else float(antes),
                "d": None if antes is None else float(x["valor"]) - float(antes),
                "sig": None if sig is None else bool(sig)}      # None: sin margen conocido (ni gris ni resaltado)

    filas = sorted((fila(x) for x in d["filas"]), key=lambda x: (-x["v"], x["n"]))
    if sec.get("orden") == "menor":
        filas.reverse()
    ref = d.get("referencia")
    return filas, (fila(ref) | {"clave": ref.get("clave", "referencia")}) if ref else None


def lineas(ajustes: dict, e: str, cifras: dict) -> tuple[list[str], list[float] | None, list[dict], str]:
    """De varias líneas: los periodos del eje, sus posiciones, [{n, puntos: {periodo: valor}}] y el nombre de la resaltada
    (`[<escena>] resaltar`, o la que datos.json sugiere, o la primera)."""
    d, sec = cifras[e], ajustes[e]
    nombres = sec.get("nombres") or {}
    periodos = [str(p) for p in d.get("periodos") or []]
    series = [{"n": str(nombres.get(x["nombre"], x["nombre"])), "original": str(x["nombre"]),
               "puntos": {str(p): float(v) for p, v in x.get("puntos") or [] if isinstance(v, (int, float))}}
              for x in d.get("series") or []]
    if not periodos:
        periodos = list(dict.fromkeys(p for x in series for p in x["puntos"]))
    quien = str(sec.get("resaltar") or d.get("resaltar") or (series[0]["original"] if series else ""))
    resaltada = next((x["n"] for x in series if quien in (x["n"], x["original"])), series[0]["n"] if series else "")
    return periodos, d.get("posiciones"), series, resaltada


def serie(ajustes: dict, e: str, cifras: dict) -> tuple[list[tuple[str, float]], list[float] | None]:
    """De una serie: [(periodo, valor)] en orden y, si datos.json las trae, las posiciones en el eje del tiempo."""
    d = cifras[e]
    puntos = [(str(p), float(v)) for p, v in d["puntos"] if v is not None]
    return puntos, d.get("posiciones")


def campos(ajustes: dict, cifras: dict) -> dict:
    """Las cifras que los textos de pieza.toml pueden poner entre llaves; `ErrorPieza` si el resaltado no está."""
    dec = int(ajustes.get("general", {}).get("decimales", 1))
    resaltar = str(ajustes.get("general", {}).get("resaltar", ""))
    c: dict = {}
    vistas: set[str] = set()
    for e in escenas(ajustes):
        tipo = ajustes[e]["tipo"]
        pre = f"{e}_" if TOCA.get(tipo, {tipo}) & vistas else ""
        vistas |= TOCA.get(tipo, {tipo})
        d = cifras.get(e) or {}
        # los periodos de cada escena, para que ningún texto lleve el año escrito a mano (Edison, 2026-11-23)
        for k in ("periodo", "periodo_antes"):
            if d.get(k + "_texto") or d.get(k):
                c[f"{e}_{k}"] = str(d.get(k + "_texto") or d.get(k))
        unidad_e = str(d.get("unidad", ""))
        fmt = lambda v, u=unidad_e: valor(v, u, dec)  # noqa: E731
        if tipo in ("serie", "columnas"):
            puntos, _pos = serie(ajustes, e, cifras)
            alto, bajo = max(puntos, key=lambda x: x[1]), min(puntos, key=lambda x: x[1])
            primero, ultimo = puntos[0][1], puntos[-1][1]
            c.update({pre + "ultimo": fmt(ultimo), pre + "ultimo_periodo": puntos[-1][0],
                      pre + "primero": fmt(primero), pre + "primero_periodo": puntos[0][0],
                      pre + "variacion": pp(ultimo - primero, dec),
                      pre + "variacion_pct": cambio_texto(ultimo, primero, unidad_e, dec, "porcentaje"),
                      pre + "maximo": fmt(alto[1]),
                      pre + "maximo_periodo": alto[0], pre + "minimo": fmt(bajo[1]), pre + "minimo_periodo": bajo[0],
                      pre + "puntos": len(puntos)})
            if len(puntos) >= 2:
                c.update({pre + "anterior": fmt(puntos[-2][1]), pre + "anterior_periodo": puntos[-2][0],
                          pre + "cambio": cambio_texto(ultimo, puntos[-2][1], unidad_e, dec, str(ajustes[e].get("cambio", "auto")))})
            continue
        if tipo == "lineas":
            periodos, _pos, series, res = lineas(ajustes, e, cifras)
            propia = next(x for x in series if x["n"] == res)["puntos"]
            ult = next((p for p in reversed(periodos) if p in propia), periodos[-1])
            al_final = sorted(((x["n"], x["puntos"][ult]) for x in series if ult in x["puntos"]), key=lambda x: -x[1])
            c.update({pre + "resaltada": res, pre + "ultimo": fmt(propia[ult]) if ult in propia else "", pre + "ultimo_periodo": ult,
                      pre + "primero_periodo": next((p for p in periodos if p in propia), periodos[0]), pre + "total": len(series),
                      pre + "mas_alto": al_final[0][0], pre + "mas_alto_valor": fmt(al_final[0][1]),
                      pre + "mas_bajo": al_final[-1][0], pre + "mas_bajo_valor": fmt(al_final[-1][1]),
                      pre + "resaltada_puesto": next((i for i, x in enumerate(al_final, 1) if x[0] == res), "")})
            continue
        if tipo == "cifra":
            c[pre + "valor"] = fmt(float(d["valor"]))
            if isinstance(d.get("antes"), (int, float)):
                c[pre + "antes"] = fmt(float(d["antes"]))
                c[pre + "cambio"] = cambio_texto(float(d["valor"]), float(d["antes"]), unidad_e, dec, str(ajustes[e].get("cambio", "auto")))
            continue
        if tipo == "barras":
            cats, grupos, valores = barras(ajustes, e, cifras)
            for cat, _n in cats:
                for g, _gn, _col in grupos:
                    if g in valores[cat]:
                        c[f"{pre}{g}_{cat}"] = cifra(float(valores[cat][g]), dec)
            continue
        filas, ref = ranking(ajustes, e, cifras)
        unidad = str(d.get("unidad", "%"))
        fv = lambda v: valor(v, unidad, dec)  # noqa: E731  (la cifra con su « %» solo si es un porcentaje)
        margen = lambda x: "sin margen" if x["sig"] is None else ("fuera" if x["sig"] else "dentro")  # noqa: E731
        modo = str(ajustes[e].get("cambio", "auto"))
        cambio = lambda x: f"{x['n']} ({cambio_texto(x['v'], x['antes'], unidad, dec, modo)})"  # noqa: E731
        if ref:
            r = ref["clave"]
            c[pre + r] = fv(ref["v"])
            if ref["antes"] is not None:
                c[f"{pre}{r}_antes"], c[f"{pre}{r}_margen"] = fv(ref["antes"]), margen(ref)
        c.update({pre + "total": len(filas), pre + "mas_alto": filas[0]["n"], pre + "mas_alto_valor": fv(filas[0]["v"]),
                  pre + "mas_bajo": filas[-1]["n"], pre + "mas_bajo_valor": fv(filas[-1]["v"]),
                  pre + "suben": ", ".join(cambio(x) for x in filas if x["sig"] and x["d"] is not None and x["d"] > 0) or "ninguno",
                  pre + "bajan": ", ".join(cambio(x) for x in filas if x["sig"] and x["d"] is not None and x["d"] < 0) or "ninguno"})
        if resaltar:
            hallado = next(((i, x) for i, x in enumerate(filas, 1) if resaltar in (x["n"], x["original"])), None)
            if hallado is None:
                raise ErrorPieza(f"[general] resaltar: «{resaltar}» no está entre las filas de «{e}».")
            i, x = hallado
            c.update({pre + "resaltado": x["n"], pre + "resaltado_valor": fv(x["v"]), pre + "resaltado_puesto": i})
            if x["antes"] is not None:
                c[pre + "resaltado_antes"], c[pre + "resaltado_margen"] = fv(x["antes"]), margen(x)
    return c


def rellenar(texto: str, c: dict, donde: str) -> str:
    """El texto con sus cifras; `ErrorPieza` que dice dónde está la llave que no es un campo."""
    try:
        return texto.format(**c)
    except KeyError as e:
        raise ErrorPieza(f"{donde}: pide {{{e.args[0]}}}, que no es un campo. Los que hay: {', '.join(sorted(c))}.") from None
    except (IndexError, ValueError) as e:
        raise ErrorPieza(f"{donde}: una llave mal cerrada ({e}). Para escribir una llave, dóblela: {{{{ }}}}.") from None


def textos(ajustes: dict) -> list[tuple[str, str]]:
    """[(dónde, texto)] de todo lo que lleva campos: títulos, subtítulos, notas, el cierre y los mensajes."""
    salida = []
    for e in escenas(ajustes):
        for k in ("titulo", "subtitulo", "nota", "encabezado_cambio", "linea"):
            if ajustes.get(e, {}).get(k):
                salida.append((f"[{e}] {k}", str(ajustes[e][k])))
    for k, v in ajustes.get("cierre", {}).items():
        if isinstance(v, str) and k != "archivo":
            salida.append((f"[cierre] {k}", v))
    for k, v in ajustes.get("mensajes", {}).items():
        salida.append((f"[mensajes] {k}", str(v)))
    return salida


def mensaje(ajustes: dict, clave: str, c: dict) -> str:
    """Un mensaje: el texto de `[mensajes] <clave>` con sus cifras y, al pie, la fuente."""
    cuerpo = rellenar(str(ajustes["mensajes"][clave]).strip(), c, f"[mensajes] {clave}")
    return f"{cuerpo}\n\n🏛️ *Fuente*\n{ajustes['fuente']['texto']}"


# ── qué se envía ────────────────────────────────────────────────────────────────────────────────────────────────────

def entidad(clave: str, envio: str) -> str:
    """La entidad del aviso en el chat («observatorio:empleo-juvenil-gif»): con ella se reemplazan los anteriores."""
    return f"{PREFIJO}{clave}-{envio}"


def envios(carpeta: Path, ajustes: dict | None = None) -> list[dict]:
    """[{clave, tipo (video · imagen), archivo, texto_archivo, entidad}] en el orden en que salen: el GIF, luego cada
    escena. No mira si los archivos existen (eso lo dice `revisar`)."""
    if ajustes is None:
        ajustes = cargar(carpeta)[0]
    arch, clave = ajustes.get("archivos", {}), str(ajustes.get("general", {}).get("clave", ""))
    salida = carpeta / SALIDA
    lista = [("gif", "video")] if arch.get("gif") else []
    lista += [(e, "imagen") for e in escenas(ajustes) if arch.get(e)]
    return [{"clave": k, "tipo": t, "archivo": salida / arch[k], "texto_archivo": salida / (Path(arch[k]).stem + ".txt"),
             "entidad": entidad(clave, k)} for k, t in lista]


def revisar(carpeta: Path) -> dict:
    """Lo que la ventana muestra antes de enviar: los envíos (con su texto, si existen y si son posteriores a pieza.toml y
    a datos.json), las faltas que impiden armar y los avisos (el texto con notas de proceso). Nunca lanza por la pieza."""
    carpeta = Path(carpeta).resolve()
    informe: dict = {"carpeta": str(carpeta), "clave": "", "envios": [], "faltas": [], "avisos": [], "campos": {}, "ajustes": {},
                     "al_dia": False, "armada": False}
    try:
        ajustes, cifras = cargar(carpeta)
    except ErrorPieza as e:
        informe["faltas"].append(str(e))
        return informe
    informe["clave"] = str(ajustes.get("general", {}).get("clave", ""))
    informe["ajustes"] = ajustes
    informe["tipos_datos"] = {k: v.get("tipo") for k, v in cifras.items() if isinstance(v, dict)}
    cifras, recorte = recortar(ajustes, cifras)
    informe["faltas"] = recorte + faltas(ajustes, cifras)
    if not informe["faltas"]:
        try:
            c = campos(ajustes, cifras)
            informe["campos"] = {k: str(v) for k, v in c.items()}
            for donde, texto in textos(ajustes):
                rellenar(texto, c, donde)
        except ErrorPieza as e:
            informe["faltas"].append(str(e))
    for donde, texto in textos(ajustes) + [("[fuente] texto", str(ajustes.get("fuente", {}).get("texto", "")))]:
        if _PROPIO.search(texto):
            informe["avisos"].append(f"{donde} dice «{_PROPIO.search(texto).group(0)}»: en lo que se publica no van notas de proceso.")
    base = max((carpeta / n).stat().st_mtime for n in ("pieza.toml", "datos.json"))
    for env in envios(carpeta, ajustes):
        a, t = env["archivo"], env["texto_archivo"]
        existe = a.is_file() and t.is_file()
        informe["envios"].append({"clave": env["clave"], "tipo": env["tipo"], "entidad": env["entidad"], "archivo": str(a),
                                  "nombre": a.name, "existe": existe, "texto": t.read_text(encoding="utf-8").strip() if t.is_file() else "",
                                  "al_dia": existe and min(a.stat().st_mtime, t.stat().st_mtime) >= base,
                                  "bytes": a.stat().st_size if a.is_file() else 0})
    anteriores = [str(x) for x in ajustes.get("general", {}).get("claves_anteriores", []) or []]
    informe["entidades_reemplazo"] = [e["entidad"] for e in informe["envios"]] + [
        entidad(a, e["clave"]) for a in anteriores for e in informe["envios"]]
    informe["armada"] = bool(informe["envios"]) and all(e["existe"] for e in informe["envios"])
    informe["al_dia"] = informe["armada"] and all(e["al_dia"] for e in informe["envios"]) and not informe["faltas"]
    return informe


# ── el dibujo (Pillow, con el lienzo y el video de los avisos) ──────────────────────────────────────────────────────

def _fuente_imagen(ajustes: dict) -> str:
    """La fuente del pie: la cursiva _así_ del archivo, con la marca que entiende el lienzo."""
    from qhawana.apa import CURSIVA
    partes = str(ajustes["fuente"]["texto"]).split("_")
    return "".join(p if i % 2 == 0 else CURSIVA[0] + p + CURSIVA[1] for i, p in enumerate(partes))


def _cabecera(lz, titulo: str) -> float:
    """El título en uno o dos renglones (el segundo, si no cabe en uno); → dónde empieza lo de abajo, como si fuera uno."""
    from qhawana import graficos as g
    renglones = lz.partir(titulo, "fuerte", 34, lz.anchura - 2 * g.MARGEN, 2)
    for i, r in enumerate(renglones):
        lz.texto(g.MARGEN, g.MARGEN + 44 * i, r, "fuerte", 34)
    return g.MARGEN + 44 * (len(renglones) - 1)


def escena_barras(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0) -> None:
    """Barras agrupadas por categoría (un color por grupo); `t` de 0 a 1 las hace crecer."""
    from qhawana import graficos as g
    from qhawana import video as v
    sec, dec = ajustes[e], int(ajustes.get("general", {}).get("decimales", 1))
    cats, grupos, valores = barras(ajustes, e, cifras)
    W, H = lz.anchura, lz.alto
    y0 = _cabecera(lz, rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"))
    lz.texto(g.MARGEN, y0 + 50, rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"), "regular", 22, "secundario")
    x = g.MARGEN
    for _k, nombre, color in grupos:
        lz.barra(x, y0 + 100, x + 18, y0 + 118, color, radio=3)
        x += 28 + lz.texto(x + 28, y0 + 109, nombre, "media", 20, "secundario", "lm") + 28
    arriba = y0 + 160
    abajo = H - g.MARGEN - 20 - 70 - lz.extra_pie
    x0, x1 = g.MARGEN + 40, W - g.MARGEN
    tope = float(sec.get("eje_maximo") or max(float(valores[k][gr]) for k, _ in cats for gr, _n, _c in grupos) * 1.15)
    paso = 5 if tope <= 40 else (10 if tope <= 100 else g.paso_redondo(tope))
    en_y = lambda val: abajo - (abajo - arriba) * val / tope  # noqa: E731
    m = 0.0
    while m <= tope + 1e-9:
        lz.linea(x0, en_y(m), x1, en_y(m), "tenue" if m == 0 else "borde", 1.5 if m == 0 else 1)
        lz.texto(x0 - 12, en_y(m), cifra(m, 0), "regular", 18, "tenue", "rm")
        m += paso
    ancho_grupo = (x1 - x0) / max(1, len(cats))
    n = max(1, len(grupos))
    barra = min(78 * 2 / n, ancho_grupo * 0.54 / n)
    for i, (cat, nombre_cat) in enumerate(cats):
        centro = x0 + ancho_grupo * (i + 0.5)
        izquierda = centro - (barra * n + 8 * (n - 1)) / 2
        for j, (gr, _nombre, color) in enumerate(grupos):
            if gr not in valores[cat]:
                continue
            val = float(valores[cat][gr])
            avance = v.suave(max(0.0, min(1.0, (t - (i * n + j) * 0.06) / (1 - 0.42))))
            bx0 = izquierda + j * (barra + 8)
            yv = en_y(min(val, tope) * avance)
            lz.barra(bx0, yv, bx0 + barra, abajo, color, radio=5 if abajo - yv > 10 else 0)
            if avance > 0.02:
                lz.texto(bx0 + barra / 2, yv - 8, cifra(val * avance, dec), "fuerte", 24 if j == 0 else 20,
                         "texto" if j == 0 else "secundario", "ms")
        lz.texto(centro, abajo + 16, lz.recortar(nombre_cat, "media", 21, ancho_grupo - 8), "media", 21, "texto", "ma")


def escena_ranking(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0, columnas: int = 1) -> None:
    """El ranking en `columnas`, la línea de la referencia, el resaltado y, si hay periodo anterior, el cambio. Con
    negativos (una variación), las barras salen del cero a los dos lados, las negativas en su color."""
    from qhawana import video as v
    from qhawana import graficos as g
    sec, col = ajustes[e], ajustes.get("colores", {})
    dec = int(ajustes.get("general", {}).get("decimales", 1))
    resaltar = str(ajustes.get("general", {}).get("resaltar", ""))
    filas, ref = ranking(ajustes, e, cifras)
    unidad = str(cifras[e].get("unidad", "%"))
    modo = str(sec.get("cambio", "auto"))
    cambio = bool(sec.get("mostrar_cambio", True)) and all(x["d"] is not None for x in filas)
    W, H = lz.anchura, lz.alto
    y0 = _cabecera(lz, rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"))
    lz.texto(g.MARGEN, y0 + 50, lz.recortar(rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"), "regular", 22,
                                            W - 2 * g.MARGEN), "regular", 22, "secundario")
    if sec.get("nota") and cambio:
        lz.texto(g.MARGEN, y0 + 82, rellenar(str(sec["nota"]), c, f"[{e}] nota"), "regular", 18, "tenue")
    arriba = y0 + 142
    abajo = H - g.MARGEN - 20 - 44 - lz.extra_pie
    por_col = -(-len(filas) // columnas)
    alto_fila = (abajo - arriba) / por_col
    hueco = 48
    ancho_col = (W - 2 * g.MARGEN - hueco * (columnas - 1)) / columnas
    tam = 19 if alto_fila < 34 else 21
    nombre_ancho = min(max(lz.ancho(x["n"], "fuerte", tam) for x in filas), ancho_col * 0.4) + 12
    textos_cambio = {id(x): cambio_texto(x["v"], x["antes"], unidad, dec, modo, con_unidad=False) for x in filas} if cambio else {}
    ancho_cambio = (max(lz.ancho(tx, "fuerte", tam - 1) for tx in textos_cambio.values()) + 18) if cambio else 0
    rotulo = max(lz.ancho(valor(x["v"], unidad, dec), "fuerte", tam - 1) for x in filas) + 14
    bajo_v = min(0.0, min(x["v"] for x in filas))
    alto_v = float(sec.get("eje_maximo") or max(0.0, max(x["v"] for x in filas)) * (1.15 if bajo_v == 0 else 1.0))
    if bajo_v < 0:
        bajo_v *= 1.04
    if alto_v - bajo_v < 1e-12:
        alto_v = bajo_v + 1
    color_ref = str(col.get("referencia", "#3F3F46"))
    negativo = str(col.get("negativo", NEGATIVO))
    for k_col in range(columnas):
        cx = g.MARGEN + k_col * (ancho_col + hueco)
        derecha = cx + ancho_col
        bx0, bx1 = cx + nombre_ancho, derecha - ancho_cambio - (rotulo if bajo_v == 0 else rotulo * 0.6)
        escala = lambda val: bx0 + (bx1 - bx0) * (max(min(val, alto_v), bajo_v) - bajo_v) / (alto_v - bajo_v)  # noqa: E731
        cero = escala(0.0)
        parte = filas[k_col * por_col:(k_col + 1) * por_col]
        fondo = arriba + alto_fila * len(parte)
        if bajo_v < 0:
            lz.linea(cero, arriba - 4, cero, fondo, "tenue", 1.5)
        if ref and sec.get("linea_referencia", True) and bajo_v <= ref["v"] <= alto_v:
            xp = escala(ref["v"])
            lz.linea(xp, arriba - 4, xp, fondo, color_ref, 1.5, discontinua=True)
            lz.texto(xp, fondo + 8, f"{ref['n']} {valor(ref['v'], unidad, dec)}", "fuerte", 17, color_ref, "ma")
        if cambio:
            lz.texto(derecha, arriba - 10, rellenar(str(sec.get("encabezado_cambio", "")), c, f"[{e}] encabezado_cambio"),
                     "regular", 16, "tenue", "rs")
        for k, x in enumerate(parte):
            puesto = k_col * por_col + k
            avance = v.suave(max(0.0, min(1.0, (t - puesto / len(filas) * 0.35) / 0.65)))
            yc = arriba + alto_fila * (k + 0.5)
            destacado = bool(resaltar) and resaltar in (x["n"], x["original"])
            lz.texto(bx0 - 10, yc, lz.recortar(x["n"], "fuerte" if destacado else "regular", tam, nombre_ancho - 12),
                     "fuerte" if destacado else "regular", tam, "texto" if destacado else "secundario", "rm")
            medio = min(9.0, alto_fila * 0.3)
            fin = escala(x["v"] * avance)
            color_barra = (str(col.get("resaltado", "#1D1D1F")) if destacado else
                           negativo if x["v"] < 0 else str(sec.get("color", "#2F5DA8")))
            if abs(fin - cero) > 0.5:
                lz.barra(min(cero, fin), yc - medio, max(cero, fin), yc + medio, color_barra, radio=4)
            if avance > 0.02:
                lz.texto(max(fin, cero) + 7, yc, valor(x["v"] * avance, unidad, dec), "fuerte" if destacado else "media", tam - 1,
                         ancla="lm", halo=True)
            if cambio and avance > 0.98:
                color_cambio = ("secundario" if x["sig"] is None else
                                str(col.get("cambio_fuera_del_margen" if x["sig"] else "cambio_dentro_del_margen", "#86868B")))
                lz.texto(derecha, yc, textos_cambio[id(x)], "fuerte" if x["sig"] else "regular", tam - 1, color_cambio, "rm")


def escena_serie(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0) -> None:
    """Una línea en el tiempo (el dibujo de la serie de los avisos, `graficos.disponer_serie`) que avanza con `t`; al
    final, el último punto con su cifra."""
    from qhawana import graficos as g
    from qhawana import video as v
    sec, dec = ajustes[e], int(ajustes.get("general", {}).get("decimales", 1))
    puntos, posiciones = serie(ajustes, e, cifras)
    puntos, posiciones = g.limpiar_serie(puntos, posiciones)
    color = str(sec.get("color", "#2F5DA8"))
    caja = g.disponer_serie(lz, puntos, posiciones, rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"),
                            rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"))
    trazo = caja["trazo"]
    base = sec.get("linea_base")
    if isinstance(base, (int, float)) and not isinstance(base, bool) and base:
        yb = caja["en_y"](float(base))
        if caja["arriba"] - 4 <= yb <= caja["abajo"]:
            lz.linea(caja["x0"], yb, caja["x1"], yb, "tenue", 1.5, discontinua=True)
            lz.texto(caja["x1"], yb - 6, f"base {cifra(float(base), 0)}", "regular", 16, "tenue", "rs")
    avance = v.suave(max(0.0, min(1.0, t)))
    x0, x1 = trazo[0][0], trazo[-1][0]
    xc = x0 + (x1 - x0) * avance
    hechos = [q for q in trazo if q[0] <= xc + 1e-6]
    cabeza = hechos[-1]
    i = len(hechos) - 1
    if i + 1 < len(trazo) and xc > cabeza[0]:
        (ax, ay), (bx, by) = cabeza, trazo[i + 1]
        u = (xc - ax) / (bx - ax) if bx > ax else 1.0
        cabeza = (xc, ay + (by - ay) * u)
    lz.trazo(hechos + ([cabeza] if cabeza != hechos[-1] else []), color, 3)
    lz.punto(*cabeza, 7, color)
    unidad = str(cifras[e].get("unidad", "")).strip()
    texto = f"{valor(puntos[i][1], unidad, dec)} ({puntos[i][0]})"
    if avance > 0.02:
        g.etiqueta_punto(lz, hechos[-1][0], hechos[-1][1], caja["arriba"], texto, 24 if t >= 1 else 20,
                         "fuerte" if t >= 1 else "media", "texto" if t >= 1 else "secundario")


def _hasta(trazo: list[tuple[float, float]], xc: float) -> list[tuple[float, float]]:
    """Lo de un trazo que queda a la izquierda de `xc`, con la punta interpolada (la línea que avanza en el GIF)."""
    hechos = [q for q in trazo if q[0] <= xc + 1e-6]
    if not hechos:
        return []
    i = len(hechos) - 1
    if i + 1 < len(trazo) and xc > hechos[-1][0]:
        (ax, ay), (bx, by) = hechos[-1], trazo[i + 1]
        u = (xc - ax) / (bx - ax) if bx > ax else 1.0
        hechos = hechos + [(xc, ay + (by - ay) * u)]
    return hechos


def escena_columnas(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0) -> None:
    """Una columna por periodo (los montos de cada año, una variación con su signo): la última en su color y las de antes
    más claras; las negativas en el color de lo negativo, bajo el cero. `t` las hace crecer de izquierda a derecha."""
    from qhawana import graficos as g
    from qhawana import video as v
    sec, col = ajustes[e], ajustes.get("colores", {})
    dec = int(ajustes.get("general", {}).get("decimales", 1))
    puntos, _pos = serie(ajustes, e, cifras)
    unidad = str(cifras[e].get("unidad", ""))
    W, H = lz.anchura, lz.alto
    y0 = _cabecera(lz, rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"))
    lz.texto(g.MARGEN, y0 + 50, lz.recortar(rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"), "regular", 22,
                                            W - 2 * g.MARGEN), "regular", 22, "secundario")
    arriba, abajo = y0 + 130, H - g.MARGEN - 20 - 56 - lz.extra_pie
    vals = [x for _p, x in puntos]
    lo, hi = min(0.0, min(vals)), max(0.0, max(vals))
    if hi - lo < 1e-12:
        hi = lo + 1.0
    paso = g.paso_redondo(hi - lo)
    piso, techo = math.floor(lo / paso + 1e-9) * paso, math.ceil(hi / paso - 1e-9) * paso
    marcas = [piso + i * paso for i in range(round((techo - piso) / paso) + 1)]
    rotulos = [cifra(m if abs(m) > 1e-12 else 0.0, g._decimales(paso)) for m in marcas]
    x0, x1 = g.MARGEN + max(lz.ancho(r, "regular", 18) for r in rotulos) + 14, W - g.MARGEN
    en_y = lambda val: abajo - (abajo - arriba) * (val - piso) / (techo - piso)  # noqa: E731
    for m, r in zip(marcas, rotulos):
        cero = abs(m) < 1e-12
        lz.linea(x0, en_y(m), x1, en_y(m), "tenue" if cero else "borde", 1.5 if cero else 1)
        lz.texto(x0 - 14, en_y(m), r, "regular", 18, "tenue", "rm")
    n = len(puntos)
    hueco = (x1 - x0) / n
    ancho = min(96.0, hueco * 0.64)
    color, negativo = str(sec.get("color", "#2F5DA8")), str(col.get("negativo", NEGATIVO))
    tam = 22 if n <= 8 else (19 if n <= 14 else 17)
    destacados = {n - 1, max(range(n), key=lambda i: vals[i]), min(range(n), key=lambda i: vals[i])}
    cada = 1 if n <= 12 else math.ceil(n / 10)
    base = en_y(0.0)
    for i, (periodo, val) in enumerate(puntos):
        cx = x0 + hueco * (i + 0.5)
        avance = v.suave(max(0.0, min(1.0, (t - i / n * 0.45) / 0.55)))
        yv = en_y(val * avance)
        tono = negativo if val < 0 else color
        if i != n - 1:
            tono = mezcla(tono, "fondo", 0.42)
        if abs(yv - base) > 0.5:
            lz.barra(cx - ancho / 2, min(yv, base), cx + ancho / 2, max(yv, base), tono, radio=4 if abs(yv - base) > 8 else 0)
        texto = valor(val * avance, unidad, dec)
        if avance > 0.02 and (i in destacados or (n <= 14 and lz.ancho(texto, "media", tam) < hueco - 4)):
            ultimo = i == n - 1
            lz.texto(cx, yv - 8 if val >= 0 else yv + 8, texto, "fuerte" if ultimo else "media", tam + (2 if ultimo else 0),
                     "texto" if ultimo else "secundario", "ms" if val >= 0 else "ma", halo=True)
        if (i % cada == 0 and n - 1 - i >= cada) or i == n - 1:
            lz.texto(cx, abajo + 14, lz.recortar(periodo, "regular", 18, max(hueco * cada - 6, 40)), "regular", 18,
                     "texto" if i == n - 1 else "tenue", "ma")


def escena_lineas(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0) -> None:
    """Varias líneas en un eje (el Perú frente a otros países, dos territorios): la resaltada gruesa y en su color, las
    demás finas y claras, cada una con su nombre al final; `t` las hace avanzar juntas."""
    from qhawana import graficos as g
    from qhawana import video as v
    sec = ajustes[e]
    dec = int(ajustes.get("general", {}).get("decimales", 1))
    periodos, posiciones, series, resaltada = lineas(ajustes, e, cifras)
    unidad = str(cifras[e].get("unidad", ""))
    if not posiciones or len(posiciones) != len(periodos) or posiciones[-1] <= posiciones[0]:
        posiciones = [float(i) for i in range(len(periodos))]
    todos = [x for s_ in series for x in s_["puntos"].values()]
    nombres = {s_["n"]: lz.recortar(s_["n"], "fuerte", 17, 190) for s_ in series}
    derecha = max(lz.ancho(f"{nombres[s_['n']]} {valor(max(todos, key=abs), unidad, dec)}", "fuerte", 17) for s_ in series) + 16
    caja = g.disponer_serie(lz, [(p, todos[0]) for p in periodos], posiciones,
                            rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"),
                            rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"),
                            rango=(min(todos), max(todos)), derecha=derecha)
    en_x, en_y = caja["en_x"], caja["en_y"]
    lugar = dict(zip(periodos, posiciones))
    avance = v.suave(max(0.0, min(1.0, t)))
    xc = caja["x0"] + (caja["x1"] - caja["x0"]) * avance
    otros = [s_ for s_ in series if s_["n"] != resaltada] + [s_ for s_ in series if s_["n"] == resaltada]
    color = str(sec.get("color", "#2F5DA8"))
    paleta = [p for p in PALETA if p.upper() != color.upper()]
    rotulos = []
    for k, s_ in enumerate(otros):
        propia = s_["n"] == resaltada
        tono = color if propia else mezcla(paleta[k % len(paleta)], "fondo", 0.3)
        trazo = [(en_x(lugar[p]), en_y(s_["puntos"][p])) for p in periodos if p in s_["puntos"]]
        hecho = _hasta(trazo, xc)
        if len(hecho) >= 2:
            lz.trazo(hecho, tono, 4 if propia else 2.5)
        if hecho:
            lz.punto(*hecho[-1], 6 if propia else 4, tono)
            ultimo = [p for p in periodos if p in s_["puntos"] and en_x(lugar[p]) <= xc + 1e-6]
            cifra_ = valor(s_["puntos"][ultimo[-1]], unidad, dec) if ultimo else ""
            rotulos.append([hecho[-1][1], hecho[-1][0], f"{nombres[s_['n']]} {cifra_}".strip(), tono, propia])
    rotulos.sort(key=lambda r: r[0])                      # sin pisarse: cada nombre a 22 px del de arriba
    for i in range(1, len(rotulos)):
        rotulos[i][0] = max(rotulos[i][0], rotulos[i - 1][0] + 22)
    for y, x, texto, tono, propia in rotulos:
        lz.texto(x + 10, y, texto, "fuerte" if propia else "media", 18 if propia else 16, tono if not propia else "texto", "lm",
                 halo=True)


def escena_cifra(lz, ajustes: dict, e: str, cifras: dict, c: dict, t: float = 1.0) -> None:
    """Un dato destacado: la cifra grande al centro (cuenta desde cero en el GIF), su línea debajo y, si hay un valor
    anterior, el cambio."""
    from qhawana import graficos as g
    from qhawana import video as v
    sec, d = ajustes[e], cifras[e]
    dec = int(ajustes.get("general", {}).get("decimales", 1))
    unidad = str(d.get("unidad", ""))
    W, H = lz.anchura, lz.alto
    y0 = _cabecera(lz, rellenar(str(sec.get("titulo", "")), c, f"[{e}] titulo"))
    lz.texto(g.MARGEN, y0 + 50, lz.recortar(rellenar(str(sec.get("subtitulo", "")), c, f"[{e}] subtitulo"), "regular", 22,
                                            W - 2 * g.MARGEN), "regular", 22, "secundario")
    arriba, abajo = y0 + 100, H - g.MARGEN - 20 - 44 - lz.extra_pie
    cy = (arriba + abajo) / 2 + 10
    a = v.suave(max(0.0, min(1.0, t)))
    lz.texto(W / 2, cy, valor(float(d["valor"]) * a, unidad, dec), "fuerte", 104, str(sec.get("color", "#2F5DA8")), "ms")
    if sec.get("linea"):
        lz.texto(W / 2, cy + 48, lz.recortar(rellenar(str(sec["linea"]), c, f"[{e}] linea"), "media", 26, W - 2 * g.MARGEN),
                 "media", 26, "secundario", "ms")
    if isinstance(d.get("antes"), (int, float)) and t >= 0.98:
        texto = (f"{d.get('periodo_antes_texto') or d.get('periodo_antes') or 'antes'}: {valor(float(d['antes']), unidad, dec)}   ·   "
                 f"{cambio_texto(float(d['valor']), float(d['antes']), unidad, dec, str(sec.get('cambio', 'auto')))}")
        lz.texto(W / 2, cy + 92, texto, "regular", 22, "tenue", "ms")


def _cierre(base, ajustes: dict, c: dict, a: float):
    """Sobre la última escena atenuada, la cifra grande y las líneas de `[cierre]`."""
    from PIL import Image, ImageDraw
    from qhawana import graficos as g
    from qhawana import video as v
    C = ajustes["cierre"]
    lz = g.Lienzo(v.ALTO, v.ANCHO)
    lz.img = Image.blend(base, Image.new("RGB", base.size, g.TOKENS["fondo"]), 0.97 * a)
    lz.d = ImageDraw.Draw(lz.img)
    if a < 0.5:
        return lz.img
    cx = v.ANCHO / 2
    estilo = {"grande": (200, "fuerte", 76, "texto"), "linea1": (252, "media", 27, "secundario"), "linea2": (296, "regular", 24, "tenue"),
              "linea3": (372, "fuerte", 34, str(ajustes.get("colores", {}).get("referencia", "#3F3F46"))),
              "linea4": (428, "regular", 25, "secundario")}
    for k, (y, peso, tam, color) in estilo.items():
        if C.get(k):
            lz.texto(cx, y, rellenar(str(C[k]), c, f"[cierre] {k}"), peso, tam, color, "ms")
    return lz.img


def _dibujar(lz, ajustes, e, cifras, c, t=1.0, columnas=1):
    tipo = ajustes[e]["tipo"]
    if tipo == "ranking":
        escena_ranking(lz, ajustes, e, cifras, c, t, columnas)
    else:
        {"barras": escena_barras, "serie": escena_serie, "columnas": escena_columnas, "lineas": escena_lineas,
         "cifra": escena_cifra}[tipo](lz, ajustes, e, cifras, c, t)


def cuadros(ajustes: dict, cifras: dict, c: dict):
    """Los cuadros del GIF: cada escena crece y se queda quieta, con un fundido entre escenas, y al final el cierre."""
    from PIL import Image
    from qhawana import graficos as g
    from qhawana import video as v
    fuente = _fuente_imagen(ajustes)
    T = ajustes.get("tiempos", {})
    n = lambda s: max(1, round(float(s) * v.FPS))  # noqa: E731

    def red(img):
        """El cuadro al tamaño del video: el lienzo se dibuja al doble y se reduce promediando cada 2×2 (`reduce`, ocho
        veces más rápido que Lanczos, que se llevaba el 60 % del GIF)."""
        if img.size == (v.ANCHO * g.ESCALA, v.ALTO * g.ESCALA):
            return img.reduce(g.ESCALA)
        return img.resize((v.ANCHO, v.ALTO), Image.LANCZOS)

    def dibujo(e, t):
        lz = g.Lienzo(v.ALTO, v.ANCHO)
        lz.extra_pie = g.extra_pie(fuente, v.ANCHO)
        _dibujar(lz, ajustes, e, cifras, c, t, int(ajustes[e].get("columnas_gif", 2 if ajustes[e]["tipo"] == "ranking" else 1)))
        lz.pie(fuente)
        return lz.img

    anterior = lleno = None
    for i, e in enumerate(escenas(ajustes)):
        inicio = red(dibujo(e, 0.0))
        if anterior is None:
            for _ in range(n(T.get("inicio", 0.5))):
                yield inicio
        else:
            for k in range(n(T.get("cambio_de_escena", 0.5))):
                yield Image.blend(anterior, inicio, (k + 1) / n(T.get("cambio_de_escena", 0.5)))
        crece = n(T.get(f"{e}_crece", 2.6))
        for k in range(crece):
            yield red(dibujo(e, (k + 1) / crece))
        lleno = dibujo(e, 1.0)
        anterior = red(lleno)
        for _ in range(n(T.get(f"{e}_quieto", 4.0))):
            yield anterior
    if ajustes.get("cierre") and lleno is not None:
        for k in range(n(0.4)):
            yield red(_cierre(lleno, ajustes, c, (k + 1) / n(0.4)))
        ultimo = red(_cierre(lleno, ajustes, c, 1.0))
        for _ in range(n(T.get("cierre", 4.5))):
            yield ultimo


def armar(carpeta: Path, sin_gif: bool = False, salida: Path | None = None, avisar=print) -> list[Path]:
    """Rehace la pieza: un PNG por escena, el MP4 (salvo `sin_gif` o sin ffmpeg) y un `.txt` por mensaje. → lo escrito."""
    from qhawana import graficos as g
    from qhawana import video as v
    carpeta = Path(carpeta).resolve()
    ajustes, cifras = cargar(carpeta)
    cifras, recorte = recortar(ajustes, cifras)
    problemas = recorte + faltas(ajustes, cifras)
    if problemas:
        raise ErrorPieza("\n".join(problemas))
    c = campos(ajustes, cifras)
    for donde, texto in textos(ajustes):     # una llave mala se dice antes de dibujar nada
        rellenar(texto, c, donde)
    destino = salida or carpeta / SALIDA
    destino.mkdir(parents=True, exist_ok=True)
    arch, col = ajustes["archivos"], ajustes.get("colores", {})
    guardados = dict(g.TOKENS)
    g.TOKENS.update({k: str(col[k]) for k in ("fondo", "texto", "secundario", "tenue") if col.get(k)})
    escritos: list[Path] = []
    try:
        fuente = _fuente_imagen(ajustes)
        extra = g.extra_pie(fuente)
        for e in escenas(ajustes):
            avisar(f"Gráfico «{e}» → {arch[e]}")
            alto = int(ajustes[e].get("alto") or alto_de(ajustes[e]["tipo"], cifras[e]))
            lz = g.Lienzo(alto + extra)
            lz.extra_pie = extra
            _dibujar(lz, ajustes, e, cifras, c, 1.0, int(ajustes[e].get("columnas", 1)))
            lz.pie(fuente)
            escritos.append(lz.guardar(destino / arch[e]))
        if arch.get("gif") and not sin_gif:
            ff = v.ffmpeg() or shutil.which("ffmpeg")
            if not ff:
                avisar("Sin ffmpeg: no hay GIF (los gráficos sí).")
            else:
                avisar(f"GIF → {arch['gif']} (tarda: se dibuja cuadro a cuadro)")
                escritos.append(v.ensamblar(cuadros(ajustes, cifras, c), destino / arch["gif"], ff, limite=300))
        claves = (["gif"] if arch.get("gif") else []) + escenas(ajustes)
        for k in claves:
            texto = mensaje(ajustes, k, c)
            ruta = destino / (Path(arch[k]).stem + ".txt")
            ruta.write_text(texto + "\n", encoding="utf-8")
            escritos.append(ruta)
            avisar(f"── {arch[k]}\n{texto}\n")
    finally:
        g.TOKENS.clear()
        g.TOKENS.update(guardados)
    if salida is None:      # en su carpeta de siempre, lo de escenas que ya no existen se va (no queda un PNG viejo)
        hechos = {p.resolve() for p in escritos} | ({(destino / arch["gif"]).resolve()} if arch.get("gif") else set())
        for viejo in destino.iterdir():
            if viejo.is_file() and not viejo.name.startswith(".") and viejo.resolve() not in hechos:
                viejo.unlink()
    avisar(f"Listo en {destino}")
    return escritos


# ── el formulario: el esquema de pieza.toml, la plantilla y la escritura ────────────────────────────────────────────

PALETA = ("#2F5DA8", "#3F3F46", "#9A7A3C", "#4F8A5B", "#B5484D", "#86868B")   # los colores de serie de los avisos
_NOMBRE_ESCENA = re.compile(r"^[a-z][a-z0-9_]{0,31}$")


def _c(ruta: str, etiqueta: str, tipo: str = "texto", ayuda: str = "", defecto=None, **extra) -> dict:
    """Un campo del formulario: dónde vive en pieza.toml (`ruta`, con `{e}` por la escena), su rótulo, su tipo y su ayuda."""
    return {"ruta": ruta, "etiqueta": etiqueta, "tipo": tipo, "ayuda": ayuda,
            "defecto": defecto if defecto is not None else {"texto": "", "parrafo": "", "logico": False, "color": "#2F5DA8",
                                                            "entero": 0, "numero": 0.0}.get(tipo, ""), **extra}


_OPCIONES_CAMBIO = [{"clave": "auto", "texto": "Según la unidad (pp si es un porcentaje)"},
                    {"clave": "pp", "texto": "Puntos porcentuales"},
                    {"clave": "porcentaje", "texto": "Porcentaje (montos: soles, denuncias)"},
                    {"clave": "diferencia", "texto": "Diferencia en la unidad"}]

SECCIONES = [
    {"titulo": "General", "campos": [
        _c("general.titulo", "Nombre de la pieza", ayuda="Como se ve en la lista de piezas"),
        _c("general.grupo", "Grupo", ayuda="El tema bajo el que se lista: Empleo e ingresos, Pobreza y desigualdad…"),
        _c("general.clave", "Clave de la pieza", ayuda="Identifica la pieza en el chat: «Reemplazar» retira sus envíos anteriores"),
        _c("general.resaltar", "Territorio resaltado", ayuda="El que va en negro en un ranking y en el cierre del GIF (vacío: ninguno)"),
        _c("general.decimales", "Decimales", "entero", "Las cifras de los gráficos y de los textos", 1, minimo=0, maximo=3)]},
    {"titulo": "Colores", "campos": [
        _c("colores.resaltado", "Barra resaltada", "color", "La del territorio resaltado", "#1D1D1F"),
        _c("colores.referencia", "Línea de referencia", "color", "La línea punteada del ranking (el Perú) y una línea del cierre", "#3F3F46"),
        _c("colores.negativo", "Barra negativa", "color", "Las barras y columnas bajo el cero (una caída, un déficit)", NEGATIVO),
        _c("colores.cambio_fuera_del_margen", "Cambio fuera del margen", "color", "El cambio frente al periodo anterior que sale del margen de error", "#1D1D1F"),
        _c("colores.cambio_dentro_del_margen", "Cambio dentro del margen", "color", "", "#86868B"),
        _c("colores.fondo", "Fondo", "color", "", "#FFFFFF"),
        _c("colores.texto", "Texto", "color", "Títulos y cifras", "#1D1D1F"),
        _c("colores.secundario", "Texto secundario", "color", "Subtítulos y nombres", "#515154"),
        _c("colores.tenue", "Texto tenue", "color", "Notas, ejes y fuente", "#86868B")]},
    {"titulo": "Fuente", "campos": [
        _c("fuente.texto", "Fuente (APA 7)", "parrafo", "Va al pie de cada imagen y al final de cada mensaje; el título entre _guiones bajos_ sale en cursiva")]},
    {"titulo": "El GIF", "campos": [
        _c("archivos.gif", "Archivo del GIF", ayuda="El nombre con que sale el MP4 (y con que se ve en Telegram); vacío: sin GIF"),
        _c("mensajes.gif", "Mensaje del GIF", "parrafo", "*así* va en negrita y _así_ en cursiva; las cifras entre llaves; la fuente se añade sola"),
        _c("tiempos.inicio", "Quieto al empezar (s)", "numero", "", 0.5, minimo=0, maximo=10),
        _c("tiempos.cambio_de_escena", "Fundido entre escenas (s)", "numero", "", 0.5, minimo=0, maximo=5),
        _c("tiempos.cierre", "Cierre quieto (s)", "numero", "La última imagen, para leerla con calma", 4.5, minimo=0, maximo=15)]},
    {"titulo": "Cierre del GIF", "campos": [
        _c("cierre.grande", "Cifra grande", ayuda="Por ejemplo {resaltado}: {resaltado_valor}; vacío: sin cierre"),
        _c("cierre.linea1", "Línea 1"), _c("cierre.linea2", "Línea 2"), _c("cierre.linea3", "Línea 3", ayuda="En el color de la referencia"),
        _c("cierre.linea4", "Línea 4")]},
]
# el tramo de periodos de una escena en el tiempo: lo recorta `recortar` antes de dibujar y de rellenar los textos
_TRAMO = [
    _c("{e}.desde", "Desde", ayuda="El primer periodo del gráfico, como viene en los datos (2010, 2015-06, 2003-T1) o solo el año; "
                                   "vacío: el primero que hay"),
    _c("{e}.hasta", "Hasta", ayuda="El último periodo del gráfico; vacío: el más reciente")]
CAMPOS_ESCENA = {
    "comun": [
        _c("{e}.titulo", "Título"), _c("{e}.subtitulo", "Subtítulo"),
        _c("archivos.{e}", "Archivo de la imagen", ayuda="El nombre con que sale el PNG"),
        _c("mensajes.{e}", "Mensaje de la imagen", "parrafo", "Va con la imagen, por separado del GIF; la fuente se añade sola"),
        _c("tiempos.{e}_crece", "En el GIF: crece (s)", "numero", "", 2.6, minimo=0.1, maximo=15),
        _c("tiempos.{e}_quieto", "En el GIF: quieto (s)", "numero", "", 4.0, minimo=0, maximo=15)],
    "barras": [
        _c("{e}.eje_maximo", "Máximo del eje", "numero", "0: lo decide el gráfico", 0.0, minimo=0),
        _c("{e}.grupos", "Grupos (nombre y color de cada barra)", "grupos"),
        _c("{e}.nombres", "Nombres de las categorías (y su orden)", "nombres"),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
    "ranking": [
        _c("{e}.color", "Color de las barras", "color", "", "#2F5DA8"),
        _c("{e}.orden", "Orden", "opciones", "", "mayor", opciones=[{"clave": "mayor", "texto": "De mayor a menor"}, {"clave": "menor", "texto": "De menor a mayor"}]),
        _c("{e}.mostrar_cambio", "Mostrar el cambio frente al periodo anterior", "logico", "", True),
        _c("{e}.encabezado_cambio", "Encabezado del cambio", ayuda="Por ejemplo «vs 2025»", defecto="vs antes"),
        _c("{e}.cambio", "El cambio, en", "opciones", "", "auto", opciones=_OPCIONES_CAMBIO),
        _c("{e}.linea_referencia", "Línea de la referencia", "logico",
           "La línea punteada del Perú; apagada cuando el Perú es la suma (un monto) y no se compara con cada barra", True),
        _c("{e}.nota", "Nota bajo el subtítulo", ayuda="Sale si se muestra el cambio"),
        _c("{e}.eje_maximo", "Máximo del eje", "numero", "0: lo decide el gráfico", 0.0, minimo=0),
        _c("{e}.columnas_gif", "Columnas en el GIF", "entero", "", 2, minimo=1, maximo=3),
        _c("{e}.nombres", "Nombres cortos", "nombres", "Los que se ven distinto de como vienen"),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
    "serie": [*_TRAMO,
        _c("{e}.color", "Color de la línea", "color", "", "#2F5DA8"),
        _c("{e}.linea_base", "Línea de base", "numero", "Una línea punteada en ese valor: 100 en un índice (0: ninguna)", 0.0),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
    "columnas": [*_TRAMO,
        _c("{e}.color", "Color de las columnas", "color", "La del último periodo; las de antes, más claras", "#2F5DA8"),
        _c("{e}.cambio", "El cambio frente al periodo anterior, en", "opciones", "Para {cambio}", "auto", opciones=_OPCIONES_CAMBIO),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
    "lineas": [*_TRAMO,
        _c("{e}.color", "Color de la línea resaltada", "color", "Las demás van finas y más claras", "#2F5DA8"),
        _c("{e}.resaltar", "Línea resaltada", ayuda="Su nombre, como viene en datos.json (vacío: la que sugieren los datos)"),
        _c("{e}.nombres", "Nombres de las líneas", "nombres", "Los que se ven distinto de como vienen"),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
    "cifra": [
        _c("{e}.color", "Color de la cifra", "color", "", "#2F5DA8"),
        _c("{e}.linea", "Línea bajo la cifra", ayuda="Por ejemplo «{e}_periodo»; las cifras entre llaves"),
        _c("{e}.cambio", "El cambio, en", "opciones", "Si hay un valor anterior", "auto", opciones=_OPCIONES_CAMBIO),
        _c("{e}.alto", "Alto de la imagen (px)", "entero", "0: el de siempre", 0, minimo=0, maximo=2400)],
}
NOMBRES_TIPO = {"barras": "Barras agrupadas", "ranking": "Ranking (de mayor a menor)", "serie": "Serie en el tiempo (línea)",
                "columnas": "Columnas por periodo (montos, variaciones)", "lineas": "Varias líneas (comparación)",
                "cifra": "Dato destacado (una cifra)"}


def esquema() -> dict:
    """El formulario de pieza.toml para quien lo dibuja (Datafw Studio): secciones, campos por tipo de escena y la paleta."""
    return {"secciones": SECCIONES, "escena": CAMPOS_ESCENA, "tipos": [{"clave": k, "texto": v} for k, v in NOMBRES_TIPO.items()],
            "paleta": list(PALETA)}


def _poner(ajustes: dict, ruta: str, valor) -> None:
    partes = ruta.split(".")
    d = ajustes
    for k in partes[:-1]:
        d = d.setdefault(k, {})
    d[partes[-1]] = valor


def plantilla(clave: str) -> dict:
    """Una pieza nueva sin escenas: los valores de partida del esquema."""
    a: dict = {"general": {"escenas": []}}
    for s in SECCIONES:
        for campo in s["campos"]:
            _poner(a, campo["ruta"], campo["defecto"])
    a["general"]["clave"] = clave
    a["archivos"]["gif"] = f"{clave}.mp4"
    a["mensajes"]["gif"] = "🎬 *Observatorio · {titulo}*\n".replace("{titulo}", clave.replace("-", " ").capitalize())
    a["fuente"]["texto"] = ""
    for k in ("grande", "linea1", "linea2", "linea3", "linea4"):
        a["cierre"][k] = ""
    return a


def agregar_escena(ajustes: dict, nombre: str, tipo: str, titulo: str = "", cifras: dict | None = None) -> dict:
    """Añade (o pone al día) una escena con los valores de partida de su tipo; `cifras` sugiere grupos y nombres."""
    if not _NOMBRE_ESCENA.match(nombre or "") or nombre in {"general", "colores", "fuente", "cierre", "tiempos", "mensajes", "archivos", "gif"}:
        raise ErrorPieza(f"«{nombre}» no sirve de nombre de escena: minúsculas, cifras y _, empezando por letra.")
    if tipo not in TIPOS:
        raise ErrorPieza(f"«{tipo}» no es un tipo de escena ({', '.join(TIPOS)}).")
    clave = str(ajustes.get("general", {}).get("clave") or "pieza")
    nueva = nombre not in escenas(ajustes)
    sec = ajustes.setdefault(nombre, {})
    sec["tipo"] = tipo
    for campo in CAMPOS_ESCENA["comun"] + CAMPOS_ESCENA[tipo]:
        ruta = campo["ruta"].replace("{e}", nombre)
        partes = ruta.split(".")
        d = ajustes
        for k in partes[:-1]:
            d = d.setdefault(k, {})
        if partes[-1] not in d and campo["tipo"] not in ("grupos", "nombres"):
            d[partes[-1]] = campo["defecto"]
    if titulo and (nueva or not sec.get("titulo")):
        sec["titulo"] = titulo
    ajustes["archivos"][nombre] = ajustes["archivos"].get(nombre) or f"{clave}-{nombre.replace('_', '-')}.png"
    if nueva or not str(ajustes["mensajes"].get(nombre, "")).strip():
        ajustes["mensajes"][nombre] = f"📊 *{sec.get('titulo') or nombre}*\n"
    d = (cifras or {}).get(nombre) or {}
    if tipo == "barras" and d.get("grupos"):
        previos = sec.get("grupos") or {}
        visibles = d.get("nombres_grupos") or {}
        sec["grupos"] = {g: previos.get(g) or {"nombre": str(visibles.get(g, g)), "color": PALETA[i % len(PALETA)]}
                         for i, g in enumerate(d["grupos"])}
        sec.setdefault("nombres", {k: str((d.get("nombres") or {}).get(k, k)) for k in d.get("categorias", [])})
    if nueva:
        ajustes["general"].setdefault("escenas", []).append(nombre)
    return ajustes


def quitar_escena(ajustes: dict, nombre: str) -> dict:
    """Quita la escena de pieza.toml (sus cifras se quedan en datos.json)."""
    ajustes["general"]["escenas"] = [e for e in escenas(ajustes) if e != nombre]
    ajustes.pop(nombre, None)
    for s, k in (("archivos", nombre), ("mensajes", nombre), ("tiempos", f"{nombre}_crece"), ("tiempos", f"{nombre}_quieto")):
        ajustes.get(s, {}).pop(k, None)
    return ajustes


def _clave_toml(k: str) -> str:
    return k if re.fullmatch(r"[A-Za-z0-9_-]+", k) else json.dumps(k, ensure_ascii=False)


def _valor_toml(v) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return repr(round(v, 6)) if math.isfinite(v) else "0.0"
    if isinstance(v, str):
        if "\n" in v:
            cuerpo = v.replace("\\", "\\\\").replace('"""', '\\"\\"\\"')
            return '"""\n' + cuerpo + '"""'      # el salto tras las comillas no cuenta; el texto queda exacto
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(_valor_toml(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{_clave_toml(k)} = {_valor_toml(x)}" for k, x in v.items()) + " }"
    return json.dumps(str(v), ensure_ascii=False)


def escribir_toml(ajustes: dict) -> str:
    """pieza.toml en su forma de siempre, comentado: lo escribe el formulario. Verifica que se lea igual que `ajustes`."""
    ayudas = {c["ruta"]: c for s in SECCIONES for c in s["campos"]}
    for tipo in TIPOS:
        for c in CAMPOS_ESCENA["comun"] + CAMPOS_ESCENA[tipo]:
            ayudas.setdefault(c["ruta"], c)
    lineas = ["# pieza.toml — todo lo que se ve en el GIF, en los gráficos y en los mensajes de esta pieza del Observatorio.",
              "# Se edita en Datafw Studio (Publicar › Piezas del Observatorio: el formulario o este texto) o en cualquier editor.",
              "# En los textos, lo que va entre llaves se reemplaza por la cifra (la ventana las lista en «Cifras»). En los",
              "# mensajes, *así* va en negrita y _así_ en cursiva. Los colores, en hexadecimal (#RRGGBB). Las cifras no se",
              "# cambian aquí: vienen de datos.json.", ""]

    def tabla(nombre: str, d: dict, plantilla_ruta: str = "") -> None:
        escalares = {k: v for k, v in d.items() if not (isinstance(v, dict) and k in ("grupos", "nombres"))}
        lineas.append(f"[{nombre}]")
        for k, v in escalares.items():
            c = ayudas.get(f"{plantilla_ruta or nombre}.{k}")
            if c:
                lineas.append(f"# {c['etiqueta']}" + (f": {c['ayuda']}" if c["ayuda"] else ""))
            lineas.append(f"{_clave_toml(k)} = {_valor_toml(v)}")
        for k in ("grupos", "nombres"):
            if isinstance(d.get(k), dict):
                lineas.append(f"[{nombre}.{k}]")
                for kk, vv in d[k].items():
                    lineas.append(f"{_clave_toml(kk)} = {_valor_toml(vv)}")
        lineas.append("")

    orden = ["general", "colores", "fuente"] + [e for e in escenas(ajustes) if e in ajustes]
    otras = [k for k in ajustes if k not in orden and k not in ("cierre", "tiempos", "mensajes", "archivos")]
    for nombre in orden + otras + ["cierre", "tiempos", "mensajes", "archivos"]:
        if isinstance(ajustes.get(nombre), dict):
            tabla(_clave_toml(nombre), ajustes[nombre], "{e}" if nombre in escenas(ajustes) else "")
    texto = "\n".join(lineas).rstrip() + "\n"
    if tomllib.loads(texto) != json.loads(json.dumps(ajustes)):
        raise ErrorPieza("pieza.toml no se escribió: lo escrito no se lee igual que lo editado (avise: es un error de Qhawana).")
    return texto


def _normalizar(ajustes: dict) -> dict:
    """Los números del formulario llegan como texto o como float: se dejan con el tipo de su campo."""
    tipos = {c["ruta"]: c["tipo"] for s in SECCIONES for c in s["campos"]}
    for e in escenas(ajustes):
        for c in CAMPOS_ESCENA["comun"] + CAMPOS_ESCENA.get(ajustes.get(e, {}).get("tipo", ""), []):
            tipos[c["ruta"].replace("{e}", e)] = c["tipo"]
    for ruta, tipo in tipos.items():
        partes = ruta.split(".")
        d = ajustes
        for k in partes[:-1]:
            d = d.get(k) if isinstance(d, dict) else None
            if d is None:
                break
        if not isinstance(d, dict) or partes[-1] not in d:
            continue
        v = d[partes[-1]]
        try:
            if tipo == "entero":
                d[partes[-1]] = int(float(v or 0))
            elif tipo == "numero":
                d[partes[-1]] = float(v or 0)
            elif tipo == "logico":
                d[partes[-1]] = v in (True, "true", "1", 1)
        except (TypeError, ValueError):
            raise ErrorPieza(f"{ruta}: «{v}» no es un número.") from None
    return ajustes


def guardar(carpeta: Path, ajustes: dict) -> Path:
    """Escribe pieza.toml desde lo editado en el formulario (comprobado al leerlo de vuelta)."""
    ruta = Path(carpeta) / "pieza.toml"
    ruta.write_text(escribir_toml(_normalizar(ajustes)), encoding="utf-8")
    return ruta


def _armar_una(tarea: tuple[str, bool]) -> tuple[str, str, float]:
    """Para `armar_todas` (en un proceso aparte): arma una pieza y dice cómo le fue. → (carpeta, «ok» o el error, segundos)."""
    import time
    carpeta, sin_gif = tarea
    t0 = time.monotonic()
    try:
        armar(Path(carpeta), sin_gif, avisar=lambda _t: None)
        return carpeta, "ok", time.monotonic() - t0
    except Exception as e:  # noqa: BLE001 — una pieza mala no detiene las demás: se dice y se sigue
        return carpeta, f"{type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}", time.monotonic() - t0


def armar_todas(raiz: Path, procesos: int = 2, sin_gif: bool = False, forzar: bool = False, avisar=print) -> dict:
    """Arma todas las piezas bajo `raiz` (cada carpeta con pieza.toml), `procesos` a la vez; salta las que ya están al día
    salvo `forzar`, así que se puede cortar y retomar. → {total, hechas, al_dia, fallidas: [(carpeta, error)]}."""
    import multiprocessing
    import time
    carpetas = sorted(p.parent for p in Path(raiz).rglob("pieza.toml") if SALIDA not in p.parent.parts[len(Path(raiz).parts):])
    pendientes = [c for c in carpetas if forzar or not revisar(c)["al_dia"]]
    resumen = {"total": len(carpetas), "hechas": 0, "al_dia": len(carpetas) - len(pendientes), "fallidas": []}
    avisar(f"{len(carpetas)} piezas · {resumen['al_dia']} ya al día · {len(pendientes)} por armar con {procesos} procesos")
    t0 = time.monotonic()
    with multiprocessing.get_context("spawn").Pool(max(1, procesos), maxtasksperchild=50) as pool:
        for i, (carpeta, estado, seg) in enumerate(pool.imap_unordered(_armar_una, [(str(c), sin_gif) for c in pendientes]), 1):
            if estado == "ok":
                resumen["hechas"] += 1
            else:
                resumen["fallidas"].append((carpeta, estado))
            falta = (time.monotonic() - t0) / i * (len(pendientes) - i)
            avisar(f"[{i}/{len(pendientes)}] {Path(carpeta).relative_to(raiz)}: {estado} ({seg:.0f} s) · faltan {falta / 60:.0f} min")
    avisar(f"Listo: {resumen['hechas']} armadas, {len(resumen['fallidas'])} fallidas, {resumen['al_dia']} ya estaban al día.")
    for carpeta, error in resumen["fallidas"]:
        avisar(f"  fallida: {carpeta}: {error}")
    return resumen


def _principal(argv: list[str]) -> int:
    p = argparse.ArgumentParser(prog="python -m qhawana.piezas", description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="orden", required=True)
    a = sub.add_parser("armar", help="rehace pieza/: los gráficos, el GIF y los textos")
    a.add_argument("carpeta", type=Path)
    a.add_argument("--sin-gif", action="store_true", help="solo los gráficos y los textos (más rápido, para probar)")
    a.add_argument("--salida", type=Path, help="otra carpeta de salida (por omisión, <carpeta>/pieza)")
    at = sub.add_parser("armar-todas", help="arma todas las piezas de una carpeta (salta las que ya están al día)")
    at.add_argument("raiz", type=Path)
    at.add_argument("--procesos", type=int, default=2, help="cuántas a la vez (cada una ocupa unos 400 MB)")
    at.add_argument("--sin-gif", action="store_true")
    at.add_argument("--forzar", action="store_true", help="rearmar también las que están al día")
    r = sub.add_parser("revisar", help="qué se enviaría, si está al día y qué falta")
    r.add_argument("carpeta", type=Path)
    r.add_argument("--json", action="store_true")
    sub.add_parser("esquema", help="el formulario de pieza.toml, en JSON")
    gu = sub.add_parser("guardar", help="escribe pieza.toml desde el JSON de la entrada estándar (lo usa el formulario)")
    gu.add_argument("carpeta", type=Path)
    nu = sub.add_parser("nueva", help="una pieza sin escenas en una carpeta nueva o vacía")
    nu.add_argument("carpeta", type=Path)
    nu.add_argument("--clave", required=True)
    es = sub.add_parser("escena", help="añade una escena con sus valores de partida (o la pone al día)")
    es.add_argument("carpeta", type=Path)
    es.add_argument("--nombre", required=True)
    es.add_argument("--tipo", required=True, choices=TIPOS)
    es.add_argument("--titulo", default="")
    args = p.parse_args(argv)
    try:
        if args.orden == "esquema":
            print(json.dumps(esquema(), ensure_ascii=False))
            return 0
        if args.orden == "guardar":
            print(f"Guardado: {guardar(args.carpeta, json.loads(sys.stdin.read()))}")
            return 0
        if args.orden == "nueva":
            if (args.carpeta / "pieza.toml").exists():
                raise ErrorPieza(f"Ya hay una pieza en {args.carpeta}.")
            args.carpeta.mkdir(parents=True, exist_ok=True)
            print(f"Nueva: {guardar(args.carpeta, plantilla(args.clave))}")
            return 0
        if args.orden == "escena":
            ajustes = tomllib.loads((args.carpeta / "pieza.toml").read_text(encoding="utf-8"))
            datos = args.carpeta / "datos.json"
            cifras = json.loads(datos.read_text(encoding="utf-8")) if datos.is_file() else {}
            guardar(args.carpeta, agregar_escena(ajustes, args.nombre, args.tipo, args.titulo, cifras))
            print(f"Escena «{args.nombre}» ({args.tipo}) en {args.carpeta / 'pieza.toml'}")
            return 0
    except (ErrorPieza, OSError, json.JSONDecodeError, tomllib.TOMLDecodeError) as e:
        print(f"No se pudo: {e}", file=sys.stderr)
        return 2
    if args.orden == "armar-todas":
        r = armar_todas(args.raiz, args.procesos, args.sin_gif, args.forzar, avisar=lambda t: print(t, flush=True))
        return 1 if r["fallidas"] else 0
    if args.orden == "revisar":
        inf = revisar(args.carpeta)
        if args.json:
            print(json.dumps(inf, ensure_ascii=False, indent=1))
        else:
            for e in inf["envios"]:
                estado = "al día" if e["al_dia"] else ("anterior a los ajustes" if e["existe"] else "falta")
                print(f"{e['clave']:>14}  {e['nombre']}  ({estado})")
            for f in inf["faltas"]:
                print("falta:", f)
            for a_ in inf["avisos"]:
                print("aviso:", a_)
        return 1 if inf["faltas"] else 0
    try:
        armar(args.carpeta, args.sin_gif, args.salida, avisar=lambda t: print(t, flush=True))
    except (ErrorPieza, ValueError) as e:
        print(f"No se armó la pieza:\n{e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
