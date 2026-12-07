"""qhawana/contrato.py — «observatorio.v1»: lo que el Observatorio de datos ofrece a los demás módulos (2026-11-10; lo pide
el bot de la entidad para sus órdenes de consulta en el chat y en Telegram).

SOLO LECTURA sobre los datos que el módulo ya sirve (`QHAWANA_DIR/datos/indice.json` y `tema-<clave>.json`, o sus `.gz`):

- `temas()`: los temas con su título y cuántos indicadores traen;
- `buscar_indicador(texto)`: los indicadores que casan, con su última cifra, unidad, periodo y fuente;
- `indicador(clave)`: la ficha de uno con su serie, su fuente, su nota y el enlace a su vista en la web;
- `resumen()`: las cifras destacadas de cada tema y la foto de la ejecución del presupuesto (la de los avisos);
- `grafico(clave)`: el PNG de la serie (Pillow, `qhawana/graficos.py`), o None si no hay con qué dibujarla;
- `video(clave)`: la ruta de un MP4 de doce segundos y medio con la serie que se dibuja y su cifra final (Pillow y ffmpeg,
  `qhawana/video.py`), o None si no hay con qué armarlo. Es lo único que escribe, y solo su caché en `avisos/videos`;
- `coyuntura()`, `coyuntura_ajuste()` y `coyuntura_encender(enviar, por)` (2026-11-14, `qhawana/coyuntura.py`): lo último
  de cada indicador de publicación frecuente y el interruptor del envío diario al tema «Observatorio» (apagado de
  fábrica). `coyuntura_encender` es lo otro que escribe, y solo `QHAWANA_DIR/ajustes.json`: la llama el centro de
  control del bot, que decide quién puede;
- `fuentes()` y `consolidado(clave, filtros)` (2026-11-10): las variables y los indicadores por territorio para el motor de
  consolidados del anfitrión (`qhawana/consolidados.py`), con su procedencia de datafw.

La CLAVE de un indicador es la `k` de la variable en el índice, la misma de `/observatorio?vista=variable&v=<clave>`. Desde
datafw §8.33 la misma serie de varios paquetes es una variable (`tambien` trae las otras): la clave o el nombre de cualquiera
de ellas da con ella, y cada territorio cita su paquete (el sexto elemento de su fila).
La búsqueda sigue la regla de la web (`web/src/componentes/observatorio/datos.ts`: `norm`, `SINONIMOS`, `puntaje`,
`leerConsulta`) y el valor que se muestra, la de `valorIndice` (`vistas.tsx`): un solo lugar de verdad, dos lectores.
Los territorios llegan hasta el departamento: de provincias y distritos no hay fuente, y se dice.

Las funciones son `async`, no escriben en los datos y rechazan con `ValueError` y un mensaje para la persona. Lo que se muestra
no interpreta: cifras, periodos y fuentes. Los enlaces son rutas de la web («/observatorio?…»): el anfitrión pone su origen.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import math
import re
import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from urllib.parse import quote

from qhawana import avisos
from qhawana import apa as _apa
from qhawana import config as cfg

PERU = "00"
RUTA = "/observatorio"
LIMITE_MAXIMO = 50
TEMAS_EN_MEMORIA = 2          # un tema pesa hasta 7 MB: el índice y, como mucho, los dos últimos temas pedidos
GRUPOS_PRINCIPALES = ("pais", "departamento", "subregion")
URBANOS = ("x-peru-urbano", "x-urbano", "x-urbana")
VACIAS = ("de", "la", "el", "en", "los", "las", "del", "por", "y")
# Desde el 2026-12-02 hay provincias y distritos (datafw §8.49: `tools/referencia_territorial.py
# generar-menor` y el estudio `matricula-subdepartamental`), pero solo en las variables que los
# publican: la mayoría sigue llegando al departamento, y eso es lo que hay que decir.
SIN_NIVEL_MENOR = ("Por provincia y distrito solo hay datos en las variables que los publican; "
                   "las demás llegan hasta el departamento.")

# Sinónimos de lo que la gente escribe → lo que dicen los nombres de las variables. Es el bloque de `datos.ts` de la web;
# `tests/test_contrato.py` comprueba que los dos digan lo mismo.
SINONIMOS: dict[str, list[str]] = {
    "presupuesto": ["pim", "pia", "gasto", "devengado", "ejecucion"],
    "gasto": ["devengado", "gasto"],
    "ejecucion": ["avance", "devengado"],
    "anemia": ["anemia"],
    "desnutricion": ["desnutricion"],
    "empleo": ["empleo", "ocupad", "pea"],
    "desempleo": ["desempleo", "desocupad"],
    "informalidad": ["informal"],
    "sueldo": ["ingreso"],
    "salario": ["ingreso"],
    "delito": ["victima", "denuncia", "delictivo"],
    "inseguridad": ["inseguridad", "victima"],
    "crimen": ["victima", "denuncia"],
    "colegio": ["escolar", "matricula", "asistencia"],
    "escuela": ["escolar", "matricula", "asistencia"],
    "agua": ["agua"],
    "luz": ["alumbrado", "electric"],
    "internet": ["internet"],
    "inflacion": ["inflacion", "ipc"],
    "pbi": ["pbi", "producto"],
    "pobres": ["pobreza"],
}
MESES = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8, "set": 9, "sep": 9, "oct": 10,
         "nov": 11, "dic": 12}


# ── las reglas de la web, en Python (puras) ─────────────────────────────────────────────────────────────────────────

def norm(s: str) -> str:
    """Sin tildes y en minúsculas, como `norm` de la web («Educación» → «educacion», «niño» → «nino»)."""
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if not "̀" <= c <= "ͯ").lower()


def puntaje(v: dict, palabras: list[str]) -> float:
    """El puntaje de una variable para una consulta (0 = no casa): cada palabra, o un sinónimo suyo, debe estar en el
    nombre (el suyo o, a mitad de puntaje, el de una publicación unida a ella); vale más si el nombre empieza con ella y, a
    igualdad, la variable con más territorios."""
    def casa(nombre: str) -> float:
        n, p = norm(nombre), 0.0
        for w in palabras:
            hallada = next((a for a in [w, *SINONIMOS.get(w, [])] if a in n), None)
            if not hallada:
                return 0.0
            p += 3 if n.startswith(hallada) else 1
        return p

    p = casa(v.get("n", "")) or max((casa(x.get("n", "")) / 2 for x in v.get("tambien") or []), default=0.0)
    return p + min(len(v.get("r") or []), 30) / 30 if p or not palabras else 0.0


def leer_consulta(q: str, territorios: list[dict]) -> tuple[list[str], dict | None]:
    """Separa el territorio que una consulta nombra («anemia ayacucho») de las palabras que buscan la variable."""
    t = norm(q)
    territorio = None
    orden = sorted(territorios, key=lambda x: -len(x.get("n", "")))
    ciudades = [x for x in orden if x.get("g") == "ciudad"]
    # «ciudad de Ayacucho» es la ciudad; «Ayacucho», el departamento; «Abancay», que solo es una ciudad, también se entiende
    for lista, antes in ((ciudades, "ciudad de "), ([x for x in orden if x.get("g") in GRUPOS_PRINCIPALES], ""), (ciudades, "")):
        for x in lista:
            nombre = antes + norm(x.get("n", "")).replace(" (ciudad)", "")
            if len(nombre) >= 3 and re.search(rf"(^|\s){re.escape(nombre)}(\s|$)", t):
                territorio = x
                t = t.replace(nombre, " ", 1)
                break
        if territorio:
            break
    palabras = [w for w in re.split(r"[^a-z0-9ñ%]+", t) if len(w) >= 2 and w not in VACIAS]
    return palabras, territorio


def periodo_num(p: str) -> float | None:
    """El periodo como número para el eje del tiempo (año con su fracción); None si no es un tiempo («Nacional urbano»)."""
    s = str(p).strip()
    if m := re.fullmatch(r"(\d{4})", s):
        return float(m[1])
    if m := re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", s):
        return int(m[1]) + (int(m[2]) - 1) / 12 + (int(m[3]) - 1) / 365
    if m := re.fullmatch(r"(\d{4})-(\d{2})", s):
        return int(m[1]) + (int(m[2]) - 1) / 12
    if m := re.fullmatch(r"(\d{4})-?[TQtq](\d)", s):
        return int(m[1]) + (int(m[2]) - 1) / 4
    if m := re.fullmatch(r"\d{4}-\d{2}/(\d{4})-(\d{2})", s):   # año móvil: se ubica en su final
        return int(m[1]) + (int(m[2]) - 1) / 12
    if m := re.fullmatch(r"(\d{4})-(\d{4})", s):
        return float(m[2])
    if (m := re.search(r"([A-Za-z]{3})\S*\s+(\d{4})", s)) and m[1].lower() in MESES:
        return int(m[2]) + (MESES[m[1].lower()] - 1) / 12
    m = re.search(r"(19|20)\d{2}", s)
    return float(m[0]) if m else None


def _numero(x) -> float | None:
    """El valor si es un número que se puede mostrar; None si no (un texto, un grupo de cifras, un vacío)."""
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        return None
    return x


def cifra(v, dec: int = 1) -> str:
    """La cifra como la escribe la web (coma de miles, punto decimal; un decimal como mucho desde mil); «» si no es número."""
    v = _numero(v)
    if v is None:
        return ""
    try:
        dec = int(dec)
    except (TypeError, ValueError):
        dec = 1
    d = max(0, min(4, min(dec, 1) if abs(v) >= 1000 else dec))
    # `repr` da el número como se escribe (2.675, no 2.67499…): así redondea `Intl.NumberFormat`, hacia fuera en la mitad.
    return format(Decimal(repr(v)).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP), ",f")


def _fila(v: dict, terr: str) -> list | None:
    return next((r for r in v.get("r") or [] if r and r[0] == terr), None)


def estudio_de(v: dict, fila: list | None) -> str:
    """El paquete de una fila: el de la variable, salvo en una unida (datafw §8.33), donde cada territorio trae el suyo."""
    return (fila[5] if fila and len(fila) > 5 and fila[5] else v.get("e")) or ""


def publicaciones(v: dict) -> list[dict]:
    """La variable y las otras publicaciones de la misma serie que datafw unió en ella: cada una con su k, e y n."""
    return [v, *(x for x in v.get("tambien") or [] if isinstance(x, dict))]


def como_publicada(v: dict, x: dict) -> dict:
    """La variable como una de sus publicaciones: con su clave, su nombre, su unidad y solo sus territorios, con los datos de hoy
    (cada fila con el paquete del que sale)."""
    suyos = {r[0] for r in x.get("r") or []}
    filas = [[*r[:5], estudio_de(v, r)] for r in v.get("r") or [] if r[0] in suyos]
    return {**v, **{c: x[c] for c in ("k", "e", "n", "u", "i") if x.get(c)}, "r": filas, "tambien": []}


def _territorio_unico(v: dict, clave: str) -> str:
    """El territorio de una clave unida que solo tenía uno («…, 2025 — ciudad de Abancay»): su cifra es la de ese, no la del Perú."""
    if v.get("k") == clave:
        return ""
    for x in v.get("tambien") or []:
        if x.get("k") == clave or norm(x.get("n", "")) == norm(clave) != norm(v.get("n", "")):
            suyos = x.get("r") or []
            return suyos[0][0] if len(suyos) == 1 and len(v.get("r") or []) > 1 else ""
    return ""


def fila_de(v: dict, terr: str = PERU) -> list | None:
    """La fila que se muestra de una variable: la del territorio; si no la tiene, la del Perú; si tampoco, el corte
    nacional más cercano (Perú urbano) o su única fila (`valorIndice` de la web). None si no hay cuál elegir."""
    filas = v.get("r") or []
    return (_fila(v, terr) or _fila(v, PERU) or next((r for r in filas if r and r[0] in URBANOS), None)
            or (filas[0] if len(filas) == 1 else None))


# ── leer lo que datafw entregó ──────────────────────────────────────────────────────────────────────────────────────

_MEMORIA: dict[str, tuple[tuple[str, int, int], dict]] = {}


def _carpeta() -> Path:
    carpeta = cfg.carpeta_datos()
    if carpeta is None:
        raise ValueError("El Observatorio no tiene configurada su carpeta de datos (QHAWANA_DIR). Avise a quien administra el sistema.")
    return carpeta


def _leer(ruta: Path) -> dict | None:
    """El JSON de `ruta` (o de su `.gz`), de memoria si el archivo no cambió; None si no está."""
    real = ruta if ruta.is_file() else ruta.with_name(ruta.name + ".gz")
    if not real.is_file():
        _MEMORIA.pop(str(ruta), None)
        return None
    st = real.stat()
    sello = (real.name, st.st_mtime_ns, st.st_size)
    guardado = _MEMORIA.get(str(ruta))
    if guardado and guardado[0] == sello:
        _MEMORIA[str(ruta)] = _MEMORIA.pop(str(ruta))   # el más reciente, al final
        return guardado[1]
    try:
        crudo = real.read_bytes()
        datos = json.loads((gzip.decompress(crudo) if real.suffix == ".gz" else crudo).decode("utf-8"))
    except (OSError, ValueError, EOFError) as e:
        raise ValueError(f"Los datos del Observatorio no se pueden leer ({ruta.name}): hay que generarlos de nuevo.") from e
    if not isinstance(datos, dict):
        raise ValueError(f"Los datos del Observatorio no se pueden leer ({ruta.name}): hay que generarlos de nuevo.")
    _MEMORIA.pop(str(ruta), None)
    _MEMORIA[str(ruta)] = (sello, datos)
    en_memoria = [k for k in _MEMORIA if Path(k).name.startswith("tema-")]
    for sobrante in en_memoria[:-TEMAS_EN_MEMORIA]:
        del _MEMORIA[sobrante]
    return datos


def _leer_indice() -> dict:
    indice = _leer(_carpeta() / "indice.json")
    if indice is None:
        raise ValueError("El Observatorio aún no tiene datos: falta generarlos (su índice no está).")
    return indice


def _leer_tema(clave: str) -> dict:
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", str(clave or "")):
        raise ValueError(f"«{clave}» no es un tema del Observatorio.")
    datos = _leer(_carpeta() / f"tema-{clave}.json")
    if datos is None:
        raise ValueError(f"Faltan los datos del tema «{clave}»: hay que generar de nuevo los datos del Observatorio.")
    return datos


async def _indice() -> dict:
    return await asyncio.to_thread(_leer_indice)


async def _tema(clave: str) -> dict:
    return await asyncio.to_thread(_leer_tema, clave)


# ── resolver lo que la persona escribió ─────────────────────────────────────────────────────────────────────────────

def _lista(nombres: list[str], tope: int = 8) -> str:
    """«A, B y C», y «… y N más» si son muchos."""
    nombres = [n for n in nombres if n]
    if len(nombres) > tope:
        return ", ".join(nombres[:tope]) + f" y {len(nombres) - tope} más"
    return ", ".join(nombres[:-1]) + (" y " if len(nombres) > 1 else "") + (nombres[-1] if nombres else "")


def _nombre_territorio(indice: dict, clave: str) -> str:
    return next((t.get("n", clave) for t in indice.get("territorios") or [] if t.get("k") == clave), clave)


def _territorio(indice: dict, texto: str) -> dict:
    """El territorio que la persona nombró: su clave, su nombre o una parte única de su nombre."""
    territorios = indice.get("territorios") or []
    pedido = str(texto or "").strip()
    if directo := next((t for t in territorios if t.get("k") == pedido), None):
        return directo
    # una clave o un nombre que tuvo («x-urbana», «Urbana»): hoy es uno solo
    antes = [t for t in territorios if any(pedido == a.get("k") or (norm(pedido) and norm(a.get("n", "")) == norm(pedido))
                                           for a in t.get("alias") or [])]
    if len(antes) == 1 and not any(norm(t.get("n", "")) == norm(pedido) for t in territorios):
        return antes[0]
    n = norm(pedido)
    if not n:
        raise ValueError("Diga de qué territorio: el Perú o un departamento.")
    principales = [t for t in territorios if t.get("g") in GRUPOS_PRINCIPALES]
    for grupo in (principales, territorios):
        iguales = [t for t in grupo if norm(t.get("n", "")) == n]
        if len(iguales) == 1:
            return iguales[0]
        if len(iguales) > 1:
            raise ValueError(f"Hay varios territorios que se llaman «{pedido}»: use su clave ({_lista([t['k'] for t in iguales])}).")
    # Primero entre los principales; si ninguno casa, entre TODOS, para que «Huamanga» dé con
    # «Huamanga (Ayacucho)» sin obligar a escribir el paréntesis. El orden importa: un
    # departamento nunca pierde contra una provincia o un distrito de nombre parecido.
    for grupo in (principales, territorios):
        parecidos = [t for t in grupo if len(n) >= 3 and n in norm(t.get("n", ""))]
        if len(parecidos) == 1:
            return parecidos[0]
        if parecidos:
            raise ValueError(f"Hay varios territorios con «{pedido}»: "
                             f"{_lista([t['n'] for t in parecidos])}. Diga cuál.")
    raise ValueError(f"El Observatorio no tiene el territorio «{pedido}». {SIN_NIVEL_MENOR}")


def _tema_pedido(indice: dict, texto: str) -> dict:
    temas = indice.get("temas") or []
    n = norm(str(texto or "").strip())
    hallado = next((t for t in temas if t.get("k") == n or n in (norm(x) for x in [t.get("n", ""), *(t.get("antes") or [])])), None)
    if hallado is None:
        raise ValueError(f"«{texto}» no es un tema del Observatorio. Los temas son: {_lista([t.get('n', t.get('k', '')) for t in temas], 20)}.")
    return hallado


def _variable(indice: dict, clave: str) -> dict:
    """La variable de una clave o, si no es una clave, la del nombre exacto cuando es una sola."""
    pedido = str(clave or "").strip()
    if not pedido:
        raise ValueError("Diga qué indicador: su clave o su nombre.")
    variables = indice.get("variables") or []
    if directa := (next((v for v in variables if v.get("k") == pedido), None)
                   or next((v for v in variables if any(x.get("k") == pedido for x in publicaciones(v))), None)):
        return directa
    n = norm(pedido)
    iguales = ([v for v in variables if norm(v.get("n", "")) == n]
               or [v for v in variables if any(norm(x.get("n", "")) == n for x in publicaciones(v))])
    if len(iguales) == 1:
        return iguales[0]
    if iguales:
        estudios = indice.get("estudios") or {}
        cuales = [f"{v['k']} ({(estudios.get(v.get('e')) or {}).get('titulo') or v.get('i') or v.get('e', '')})" for v in iguales]
        raise ValueError(f"Hay {len(iguales)} indicadores que se llaman «{pedido}»: {_lista(cuales, 6)}. Pida uno por su clave.")
    raise ValueError(f"El Observatorio no tiene el indicador «{pedido}». Búsquelo por una palabra de su nombre.")


# ── lo que se entrega ───────────────────────────────────────────────────────────────────────────────────────────────

def enlace_variable(clave: str, territorio: str = PERU) -> str:
    """La vista de una variable en la web, abierta en un territorio (junto al Perú, como la abre el buscador)."""
    t = PERU if territorio == PERU else f"{territorio},{PERU}"
    return f"{RUTA}?vista=variable&v={quote(str(clave), safe='')}&t={quote(t, safe=',')}"


def enlace_tema(clave: str) -> str:
    return f"{RUTA}?vista=tema&tema={quote(str(clave), safe='')}"


def _titulos(indice: dict) -> dict[str, str]:
    return {t.get("k", ""): t.get("n", "") for t in indice.get("temas") or []}


def _item(indice: dict, v: dict, terr: str = PERU, titulos: dict[str, str] | None = None) -> dict:
    """Una variable con la cifra que se muestra de ella en un territorio (la del índice, sin cargar su tema)."""
    filas = v.get("r") or []
    f = fila_de(v, terr) or (filas[0] if filas else None)
    t = f[0] if f else ""
    valor = _numero(f[3]) if f and len(f) > 3 else None
    dec = v.get("d", 1)
    titulos = _titulos(indice) if titulos is None else titulos
    return {
        "clave": v.get("k", ""), "nombre": v.get("n", ""), "tema": v.get("t", ""), "tema_titulo": titulos.get(v.get("t", ""), ""),
        "valor": valor, "valor_texto": cifra(valor, dec), "unidad": v.get("u", ""),
        "periodo": str(f[2]) if f and len(f) > 2 and f[2] is not None else "",
        "territorio": t, "territorio_nombre": _nombre_territorio(indice, t) if t else "", "territorios": len(filas),
        "fuente": v.get("i", ""), "decimales": dec if isinstance(dec, int) else 1,
        "componentes": [str(c) for c in v.get("comp") or []],
        "enlace": enlace_variable(v.get("k", ""), t or PERU),
    }


def _ficha_tema(t: dict) -> dict:
    return {"clave": t.get("k", ""), "titulo": t.get("n", ""), "descripcion": t.get("d", ""), "indicadores": t.get("nv", 0),
            "series": t.get("ni", 0), "fuentes": list(t.get("fuentes") or []), "enlace": enlace_tema(t.get("k", ""))}


def _texto(datos: dict, i) -> str:
    """Un texto del tema por su posición (las fichas guardan índices para no repetir la misma cita mil veces)."""
    textos = datos.get("textos") or []
    return str(textos[i]) if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < len(textos) else ""


def _curva(ind: dict, componente: str = "") -> tuple[str, list]:
    """(nombre, puntos) de la curva pedida; sin pedido, la principal (la más larga, como `curvaDe` de la web)."""
    curvas = {k: c for k, c in (ind.get("c") or {}).items() if isinstance(c, list)}
    if componente:
        n = norm(componente.strip())
        hallada = next((k for k in curvas if k == componente or (k and norm(k) == n)), None)
        if hallada is None:
            con_nombre = [k for k in curvas if k]
            if not con_nombre:
                raise ValueError("Este indicador tiene una sola serie, sin componentes.")
            raise ValueError(f"Este indicador no tiene el componente «{componente}». Tiene: {_lista(con_nombre, 12)}.")
        return hallada, curvas[hallada]
    nombre, puntos = "", []
    for k, c in curvas.items():
        if len(c) > len(puntos):
            nombre, puntos = k, c
    return nombre, puntos


# ── el contrato ─────────────────────────────────────────────────────────────────────────────────────────────────────

async def temas() -> list[dict]:
    """Los temas del Observatorio, en su orden: [{clave, titulo, descripcion, indicadores, series, fuentes, enlace}].
    `indicadores` cuenta las variables del tema; `series`, sus series (una por variable y territorio)."""
    indice = await _indice()
    return [_ficha_tema(t) for t in indice.get("temas") or []]


def departamentos_del_indice(indice: dict) -> list[dict]:
    """Los departamentos del índice, en su orden: [{clave, nombre}]. Pura (2026-11-12)."""
    return [{"clave": t.get("k", ""), "nombre": t.get("n", "")} for t in indice.get("territorios") or []
            if t.get("g") == "departamento" and t.get("k")]


async def departamentos() -> list[dict]:
    """Los departamentos que el Observatorio conoce: [{clave, nombre}] (2026-11-12: el chat los deducía del resumen del
    presupuesto o de los territorios de un indicador)."""
    return departamentos_del_indice(await _indice())


async def buscar_indicador(texto: str, tema: str = "", territorio: str = "", limite: int = 10) -> dict:
    """Los indicadores cuyo nombre casa con `texto` (sin tildes, con los sinónimos de la web), del mejor al peor:
    {total, territorio, territorio_nombre, items: [{clave, nombre, tema, tema_titulo, valor, valor_texto, unidad, periodo,
    territorio, territorio_nombre, territorios, fuente, decimales, componentes, enlace}]}.

    El territorio puede ir dentro del texto («anemia ayacucho») o aparte; la cifra de cada uno es la de ese territorio y,
    si el indicador no lo tiene, la del Perú. `tema` limita la búsqueda a un tema (su clave o su título). Un indicador con
    `componentes` trae varias curvas y su cifra es la de la primera (como en la web): la ficha dice cuál."""
    if not str(texto or "").strip():
        raise ValueError("Diga qué dato busca: una palabra del nombre del indicador.")
    indice = await _indice()
    palabras, nombrado = leer_consulta(texto, indice.get("territorios") or [])
    if str(territorio or "").strip():
        nombrado = _territorio(indice, territorio)
    if not palabras:
        if nombrado:
            raise ValueError(f"Diga qué dato de {nombrado['n']} busca: una palabra del nombre del indicador.")
        raise ValueError(f"«{str(texto).strip()}» no alcanza para buscar: escriba una palabra del nombre del indicador.")
    solo_tema = _tema_pedido(indice, tema)["k"] if str(tema or "").strip() else ""
    terr = nombrado["k"] if nombrado else PERU
    casan = []
    for orden, v in enumerate(indice.get("variables") or []):
        if solo_tema and v.get("t") != solo_tema:
            continue
        p = puntaje(v, palabras)
        if p > 0:
            # Con un territorio pedido, primero los que lo tienen; después, el puntaje de la web y su orden.
            casan.append((0 if not nombrado or _fila(v, terr) else 1, -p, orden, v))
    casan.sort(key=lambda x: x[:3])
    try:
        limite = max(1, min(LIMITE_MAXIMO, int(limite)))
    except (TypeError, ValueError):
        limite = 10
    titulos = _titulos(indice)
    return {"total": len(casan), "territorio": nombrado["k"] if nombrado else "",
            "territorio_nombre": nombrado["n"] if nombrado else "",
            "items": [_item(indice, v, terr, titulos) for *_o, v in casan[:limite]]}


async def indicador(clave: str, territorio: str = "", componente: str = "") -> dict:
    """La ficha de un indicador con su serie: {clave, nombre, tema, tema_titulo, unidad, decimales, frecuencia, naturaleza,
    tipo, territorio, territorio_nombre, territorios[{clave, nombre, grupo}], periodo, valor, valor_texto,
    serie[{periodo, valor}], componente, componentes, desde, hasta, ambito, corte, fuente, cita, publicacion, url, metodo,
    procesamiento, universo, base, nota, estudio{clave, titulo, version, fecha}, enlace}.

    `clave` es la del índice (o el nombre exacto, si es uno solo). Sin `territorio`, el Perú (o el corte nacional que el
    indicador tenga); `componente` elige una de sus curvas cuando trae varias (sin pedirlo, la más larga y, a igualdad, la
    primera, como en la web: `componente` dice cuál salió). `periodo` y `valor` son el último punto de esa curva."""
    indice = await _indice()
    v = _variable(indice, clave)
    filas = v.get("r") or []
    if not filas:
        raise ValueError(f"«{v.get('n', clave)}» no tiene datos.")
    territorio = territorio or _territorio_unico(v, str(clave or "").strip())
    if str(territorio or "").strip():
        t = _territorio(indice, territorio)
        f = _fila(v, t["k"])
        if f is None:
            tiene = [_nombre_territorio(indice, r[0]) for r in filas]
            raise ValueError(f"«{v.get('n', '')}» no tiene datos de {t['n']}. Los tiene de: {_lista(tiene)}.")
    else:
        f = fila_de(v, PERU) or filas[0]
    datos = await _tema(v.get("t", ""))
    e = estudio_de(v, f)
    ind = ((datos.get("ind") or {}).get(e) or {}).get(f[1])
    if not isinstance(ind, dict):
        raise ValueError(f"Los datos de «{v.get('n', '')}» están incompletos: hay que generar de nuevo los datos del Observatorio.")
    nombre_curva, puntos = _curva(ind, componente)
    serie = [{"periodo": str(p[0]), "valor": p[1]} for p in puntos
             if isinstance(p, (list, tuple)) and len(p) >= 2 and _numero(p[1]) is not None]
    dec = v.get("d", 1)
    ultimo = serie[-1] if serie else None
    valor = ultimo["valor"] if ultimo else (_numero(f[3]) if len(f) > 3 else None)
    m = ind.get("m") or {}
    co = ind.get("co") if isinstance(ind.get("co"), dict) else None
    estudio = (indice.get("estudios") or {}).get(e) or {}
    grupos = {t.get("k"): t for t in indice.get("territorios") or []}
    return {
        "clave": v.get("k", ""), "nombre": v.get("n", ""), "tema": v.get("t", ""),
        "tema_titulo": _titulos(indice).get(v.get("t", ""), ""), "unidad": v.get("u", ""),
        "decimales": dec if isinstance(dec, int) else 1, "frecuencia": v.get("f") or ind.get("fre") or "",
        "naturaleza": v.get("nat") or ind.get("nat") or "", "tipo": v.get("tipo", ""),
        "territorio": f[0], "territorio_nombre": _nombre_territorio(indice, f[0]),
        "territorios": [{"clave": r[0], "nombre": (grupos.get(r[0]) or {}).get("n", r[0]),
                         "grupo": (grupos.get(r[0]) or {}).get("g", "")} for r in filas],
        "periodo": ultimo["periodo"] if ultimo else (str(f[2]) if len(f) > 2 and f[2] is not None else ""),
        "valor": valor, "valor_texto": cifra(valor, dec), "serie": serie,
        "componente": nombre_curva, "componentes": [k for k in (ind.get("c") or {}) if k],
        "desde": serie[0]["periodo"] if serie else "", "hasta": serie[-1]["periodo"] if serie else "",
        "ambito": ind.get("am", ""),
        "corte": {"periodo": str(co.get("periodo", "")), "fecha": co.get("fecha") or "", "nota": co.get("nota") or ""} if co else None,
        "fuente": v.get("i", ""), "cita": _texto(datos, m.get("fuente")), "publicacion": _texto(datos, m.get("publicacion")),
        "url": _texto(datos, m.get("url")), "metodo": _texto(datos, m.get("metodo")),
        "procesamiento": _texto(datos, m.get("procesamiento")), "universo": _texto(datos, m.get("universo")),
        "base": _texto(datos, m.get("base")), "nota": _texto(datos, m.get("notas")),
        "estudio": {"clave": e, "titulo": estudio.get("titulo", ""), "version": estudio.get("version", ""),
                    "fecha": estudio.get("fecha", "")},
        "enlace": enlace_variable(v.get("k", ""), f[0]),
    }


async def resumen(territorio: str = "") -> dict:
    """Las cifras destacadas de cada tema (las de la portada del Observatorio) y la ejecución del presupuesto:
    {generado, variables, indicadores, estudios, fuentes, territorio, territorio_nombre, temas[{clave, titulo, descripcion,
    indicadores, series, fuentes, enlace, destacadas[item de `buscar_indicador`]}], presupuesto, enlace}.

    Con `territorio`, cada destacada trae la cifra de ese territorio y, si no la tiene, la del Perú. `presupuesto` es la
    foto de los avisos ({anio, corte, niveles, departamentos, fuente, enlace}) o None si datafw no trae la ejecución."""
    indice = await _indice()
    t = _territorio(indice, territorio) if str(territorio or "").strip() else None
    terr = t["k"] if t else PERU
    por_clave = {v.get("k"): v for v in indice.get("variables") or []}
    titulos = _titulos(indice)
    lista = []
    for tema in indice.get("temas") or []:
        destacadas = [_item(indice, por_clave[k], terr, titulos) for k in tema.get("dest") or [] if k in por_clave]
        lista.append({**_ficha_tema(tema), "destacadas": destacadas})
    presupuesto = None
    fiscal = await asyncio.to_thread(_leer, _carpeta() / "tema-fiscal.json")
    if fiscal is not None:
        foto = avisos.extraer(indice, fiscal)
        presupuesto = {**foto, "enlace": avisos.RUTA_FISCAL} if foto else None
    cuentas = indice.get("resumen") or {}
    return {"generado": indice.get("generado", ""), "variables": cuentas.get("variables", len(por_clave)),
            "indicadores": cuentas.get("indicadores", 0), "estudios": cuentas.get("estudios", len(indice.get("estudios") or {})),
            "fuentes": cuentas.get("fuentes", len(indice.get("fuentes") or [])),
            "territorio": terr, "territorio_nombre": _nombre_territorio(indice, terr),
            "temas": lista, "presupuesto": presupuesto, "enlace": RUTA}


def _dibujo_de(ficha: dict) -> dict:
    """Lo que el PNG y el video dibujan de una ficha: los puntos, su lugar en el tiempo (None si los periodos no son un
    tiempo ordenado), el título, el subtítulo y la fuente."""
    serie = ficha["serie"]
    posiciones = [periodo_num(p["periodo"]) for p in serie]
    con_tiempo = all(x is not None for x in posiciones) and all(a < b for a, b in zip(posiciones, posiciones[1:]))
    partes = [ficha["territorio_nombre"], ficha["unidad"], f"{ficha['desde']} a {ficha['hasta']}"]
    return {"puntos": [(p["periodo"], p["valor"]) for p in serie],
            "posiciones": posiciones if con_tiempo else None,
            "titulo": ficha["nombre"] + (f": {ficha['componente']}" if ficha["componente"] else ""),
            "subtitulo": " · ".join(x for x in partes if x),
            # La referencia APA 7 entera (2026-11-16, Edison: «estrictamente en sistema APA»), la misma que arma la web
            # (`partesApa` con la fuente, la URL y el año del estudio), con el título marcado para la cursiva.
            "fuente": _apa_de(ficha)}


def _apa_de(ficha: dict) -> str:
    """La referencia APA 7 de una ficha (la fuente del paquete, su URL y el año del estudio), con el título marcado; si
    la cita no trae autor, la institución del indicador lo es (2026-11-16)."""
    p = _apa.partes(ficha["cita"] or ficha["publicacion"] or ficha["fuente"], ficha.get("url") or "",
                    (ficha.get("estudio") or {}).get("fecha", "")[:4] or None)
    if not p.get("autor") and ficha.get("fuente"):
        p["autor"] = _apa.autor_institucional(ficha["fuente"])
    return _apa.texto(p, _apa.CURSIVA)


async def grafico(clave: str, territorio: str = "", componente: str = "") -> bytes | None:
    """El PNG de la serie de un indicador (los mismos argumentos de `indicador`), o None si no se puede dibujar: la serie
    tiene menos de dos puntos o el entorno no trae Pillow. Un indicador que no existe se rechaza como en `indicador`."""
    ficha = await indicador(clave, territorio, componente)
    if len(ficha["serie"]) < 2:
        return None
    try:
        from qhawana import graficos
    except ImportError:   # sin Pillow no hay con qué dibujar
        return None
    d = _dibujo_de(ficha)
    return await asyncio.to_thread(graficos.serie, d["puntos"], d["titulo"], d["subtitulo"], d["fuente"],
                                   ficha["decimales"], d["posiciones"])


async def video(clave: str, territorio: str = "", componente: str = "") -> str | None:
    """La ruta del MP4 de la serie de un indicador (doce segundos y medio, con 4 s de cifra final; 1280 × 720, H.264: `qhawana/video.py`), con los
    mismos argumentos de `indicador`; o None si no se puede armar: la serie tiene menos de tres puntos, o el servidor no
    trae Pillow o ffmpeg. Solo lee los datos: el video se guarda en `<QHAWANA_DIR>/avisos/videos`, con la huella de la
    serie en el nombre (los mismos datos devuelven el mismo archivo, sin rehacerlo). Un indicador que no existe se
    rechaza como en `indicador`; si ffmpeg falla o se pasa de su tiempo, `ValueError` con su mensaje."""
    ficha = await indicador(clave, territorio, componente)
    try:
        from qhawana import video as hacer_video
    except ImportError:   # sin Pillow no hay con qué dibujar
        return None
    if len(ficha["serie"]) < hacer_video.MINIMO_PUNTOS or not hacer_video.ffmpeg():
        return None
    avisos_ = cfg.carpeta_avisos()
    if avisos_ is None:
        raise ValueError("El Observatorio no tiene configurada su carpeta de datos (QHAWANA_DIR). Avise a quien administra el sistema.")
    d = _dibujo_de(ficha)
    ruta = await asyncio.to_thread(
        hacer_video.hacer, avisos_ / "videos", ficha["clave"], ficha["territorio"], ficha["componente"], d["puntos"],
        d["titulo"], d["subtitulo"], d["fuente"], ficha["decimales"], ficha["unidad"], ficha["territorio_nombre"],
        d["posiciones"])
    return str(ruta) if ruta else None


# ── la coyuntura (los avisos diarios) ───────────────────────────────────────────────────────────────────────────────

async def coyuntura() -> list[dict]:
    """Lo último de cada indicador de publicación frecuente: [{clave, nombre, ambito, unidad, frecuencia, periodo, valor,
    fuente, cita (APA 7), prioridad, consultado, vigente}]; [] si datafw aún no la entregó. Solo lectura."""
    from qhawana import coyuntura as coy

    datos = cfg.carpeta_datos()
    leido = await asyncio.to_thread(coy.leer, datos / "coyuntura.json") if datos is not None else None
    salida = []
    for ind in (leido or {}).get("indicadores", []):
        u = coy.ultimo(ind)
        salida.append({**{k: ind.get(k) for k in ("clave", "nombre", "ambito", "unidad", "frecuencia", "fuente",
                                                  "consultado", "vigente", "prioridad")},
                       "cita": coy.cita_texto(ind),
                       "periodo": u[0] if u else None, "valor": u[1] if u else None})
    return salida


async def coyuntura_ajuste() -> dict:
    """El interruptor del envío diario de la coyuntura: {enviar, origen («ajuste» o «fábrica»), cambiado, por}."""
    from qhawana import coyuntura as coy

    return coy.ajuste()


async def coyuntura_encender(enviar: bool, por: str = "") -> dict:
    """Enciende o apaga el envío diario de la coyuntura al tema «Observatorio». → el ajuste vigente."""
    from qhawana import coyuntura as coy

    return await asyncio.to_thread(coy.encender, bool(enviar), por)


# ── el motor de consolidados del anfitrión ──────────────────────────────────────────────────────────────────────────

async def fuentes() -> list[dict]:
    """Lo que el Observatorio aporta al MOTOR DE CONSOLIDADOS (2026-11-10; `qhawana/consolidados.py`): sus variables y sus
    indicadores por territorio, con su procedencia de datafw. Sin datos generados, nada (no rompe el motor)."""
    from qhawana import consolidados

    return consolidados.fuentes_declaradas()


async def consolidado(clave: str, filtros: list[dict] | None = None) -> list[dict]:
    """Las filas de una fuente del Observatorio (el motor del anfitrión aplica los `filtros`; las series los usan además para
    no leer los temas que no hacen falta). Solo lectura."""
    from qhawana import consolidados

    indice = await _indice()
    return await asyncio.to_thread(consolidados.filas, clave, indice, _leer_tema, filtros)


# ── la superficie que se ofrece ─────────────────────────────────────────────────────────────────────────────────────

class _Superficie:
    """Resuelve cada nombre al usarlo y rechaza lo que no está en la lista (el contrato se cumple)."""

    def __init__(self, nombre: str, funciones: tuple[str, ...]) -> None:
        self._nombre, self._funciones = nombre, funciones

    def __getattr__(self, nombre: str):
        if nombre in self._funciones:
            return globals()[nombre]
        raise AttributeError(f"«{nombre}» no es parte de «{self._nombre}» (qhawana/contrato.py)")

    def __dir__(self):
        return sorted(self._funciones)


OBSERVATORIO_V1 = _Superficie("observatorio.v1", ("temas", "buscar_indicador", "indicador", "resumen", "grafico", "video", "fuentes",
                                                  "consolidado", "departamentos", "coyuntura",
                                                  "coyuntura_ajuste", "coyuntura_encender"))
