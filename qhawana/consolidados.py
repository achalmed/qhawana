"""qhawana/consolidados.py — lo que el Observatorio aporta al MOTOR DE CONSOLIDADOS del anfitrión (2026-11-10; fase 7 del plan de
los filtros que aprobó Edison). Tres fuentes, de solo lectura sobre lo que datafw exporta (`indice.json` y `tema-*.json`):

- `observatorio_variables`: cada VARIABLE (1468 hoy) con su categoría, unidad, fuente, frecuencia, clase de cifra, paquete de
  datafw y su versión, su periodo, en cuántos territorios está y cuáles, su última cifra del Perú y lo que datafw detectó de
  su calidad (faltantes, duplicados, cambios declarados);
- `observatorio_indicadores`: cada INDICADOR, es decir una variable en un territorio (13 914 hoy), con su última cifra, su
  periodo, el departamento si lo es y el nivel del territorio (país, departamento, Lima, áreas…);
- `observatorio_series` (2026-11-18): cada CIFRA de cada serie, una variable en un territorio en un periodo, para los cuadros
  por año (el consolidado de la educación pública); sin filtro por variable, paquete o territorio, solo las del Perú.

Cada fila trae su PROCEDENCIA de datafw («datafw: endes-salud@3 · INEI») y el enlace a su ficha en la web. Lo que el índice
no trae vale None y el motor lo cuenta como faltante: nada se rellena. Las cifras son las del índice (las que muestran las
tarjetas), sin cargar las series de cada tema. Sin dependencias del anfitrión; lo prueba tests/test_consolidados.py.
"""
from __future__ import annotations

from tiqsi.apa import DESCRIPCION, _autor, texto as texto_apa
from tiqsi import consolidados as motor
from tiqsi.consolidados import Campo, Fuente

from qhawana.contrato import _numero, como_publicada, enlace_variable, estudio_de, fila_de, periodo_num, publicaciones

MODULO = "observatorio"
PERU = "00"
DE_DATAFW = "datafw: índice del Observatorio"
GRUPOS = {"pais": "País", "departamento": "Departamento", "subregion": "Lima", "area": "Área", "region": "Región natural",
          "ciudad": "Ciudad", "grupo": "Grupo"}
TIPO_CIFRA = {"dato": "Dato", "calculo": "Cálculo", "estimacion": "Estimación", "prensa": "Prensa", "verificar": "Por verificar"}

_COMUNES = (
    Campo("tema", "Categoría", procedencia=DE_DATAFW), Campo("unidad", "Unidad de medida", procedencia=DE_DATAFW),
    Campo("fuente", "Fuente (institución)", procedencia=DE_DATAFW),
    # La fuente como referencia APA 7 (2026-11-16, Edison: «estrictamente en sistema APA»): la institución con su nombre,
    # el año y el título del estudio, como conjunto de datos (`tiqsi.apa`).
    Campo("fuente_apa", "Fuente (APA)", agrupable=False, procedencia=DE_DATAFW),
    Campo("frecuencia", "Frecuencia", procedencia=DE_DATAFW),
    Campo("tipo", "Clase de cifra", procedencia=DE_DATAFW, descripcion="Dato publicado por la fuente, cálculo sobre datos o estimación por encuesta."),
    Campo("paquete", "Paquete de datafw", procedencia=DE_DATAFW), Campo("version", "Versión del paquete", agrupable=False, procedencia=DE_DATAFW),
)

FUENTE_VARIABLES = Fuente(
    clave="observatorio_variables", nombre="Variables del Observatorio", modulo=MODULO, objeto="variable",
    descripcion="Las variables del Observatorio de datos: categoría, unidad, fuente, frecuencia, paquete de datafw, periodo, territorios y calidad.",
    campos=(
        Campo("clave", "Clave", agrupable=False), Campo("nombre", "Variable", agrupable=False), *_COMUNES,
        Campo("desde", "Primer periodo", agrupable=False, procedencia=DE_DATAFW), Campo("hasta", "Último periodo", agrupable=False, procedencia=DE_DATAFW),
        Campo("primer_anio", "Primer año con dato", "numero", procedencia=DE_DATAFW),
        Campo("ultimo_anio", "Último año con dato", "numero", procedencia=DE_DATAFW),
        Campo("n_territorios", "Territorios con dato", "numero", procedencia=DE_DATAFW),
        Campo("territorios", "Con datos de", "lista", agrupable=False, procedencia=DE_DATAFW),
        Campo("valor_peru", "Última cifra del Perú", "numero", agrupable=False, procedencia=DE_DATAFW,
              descripcion="La del índice; sin dato nacional, el corte nacional (Perú urbano) o su única fila. En la unidad de la variable."),
        Campo("periodo_peru", "Periodo de esa cifra", agrupable=False, procedencia=DE_DATAFW),
        Campo("faltantes", "Periodos faltantes", "numero", procedencia="lo que datafw detectó al exportar"),
        Campo("duplicada", "En más de un paquete", "booleano", procedencia="lo que datafw detectó al exportar"),
        Campo("cambios", "Con cambios metodológicos declarados", "booleano", procedencia="el manifiesto de cada paquete"),
    ),
    predeterminadas=("nombre", "tema", "unidad", "fuente", "frecuencia", "hasta", "n_territorios"),
    orden="nombre",
)

FUENTE_INDICADORES = Fuente(
    clave="observatorio_indicadores", nombre="Indicadores del Observatorio (por territorio)", modulo=MODULO, objeto="indicador",
    descripcion="Cada variable del Observatorio en cada territorio con su última cifra y su periodo: para comparar departamentos o armar un cuadro.",
    campos=(
        Campo("clave", "Clave de la variable", agrupable=False, etiqueta_filtro="Variable",
              # Se elige de la lista de variables (2026-11-19): con buscador y por categoría, sin escribir su nombre.
              catalogo="observatorio_variables", catalogo_valor="clave", catalogo_etiqueta="nombre", catalogo_grupo="tema"), Campo("nombre", "Variable", agrupable=False),
        Campo("territorio", "Territorio", procedencia=DE_DATAFW), Campo("territorio_clave", "Código del territorio", agrupable=False),
        Campo("nivel", "Nivel del territorio", procedencia=DE_DATAFW), Campo("departamento", "Departamento", procedencia=DE_DATAFW),
        Campo("valor", "Última cifra", "numero", agrupable=False, procedencia=DE_DATAFW, descripcion="En la unidad de la variable."),
        Campo("periodo", "Periodo", procedencia=DE_DATAFW), Campo("anio", "Año de la cifra", "numero", procedencia=DE_DATAFW),
        *_COMUNES,
    ),
    predeterminadas=("nombre", "territorio", "valor", "unidad", "periodo", "fuente"),
    orden="nombre",
    facetas=("nivel", "territorio", "tema", "fuente"),
    # El expediente por departamento cruza las cifras del territorio con lo que el despacho tiene de él (2026-11-12,
    # auditoría de integraciones de Qillqa, pendiente 12): las del Observatorio son por departamento.
    enlaces={"departamento": "departamento"},
)

# Las series año por año (2026-11-18, el consolidado de la educación pública que pidió Edison: «que Qillqa lo genere
# solo»): cada cifra de cada serie, una variable en un territorio en un periodo, leída de los temas (`tema-*.json`). Son
# cientos de miles: sin un filtro por variable o por territorio, solo las del Perú (lo dice la descripción).
FUENTE_SERIES = Fuente(
    clave="observatorio_series", nombre="Series del Observatorio (por periodo)", modulo=MODULO, objeto="cifra",
    descripcion="Cada cifra de las series del Observatorio: una variable en un territorio en un periodo, para cuadros por año o "
                "por departamento. Elija las variables de la lista; sin elegir ninguna, solo las del Perú.",
    campos=(
        Campo("clave", "Clave de la variable", agrupable=False, etiqueta_filtro="Variable",
              # Se elige de la lista de variables (2026-11-19, Edison: «que los usuarios generen esas tablas de manera
              # sencilla»): con buscador y por categoría; el filtro va por la clave, que no cambia si datafw renombra.
              catalogo="observatorio_variables", catalogo_valor="clave", catalogo_etiqueta="nombre", catalogo_grupo="tema"),
        Campo("nombre", "Variable"),
        Campo("estudio", "Clave del paquete", procedencia=DE_DATAFW),
        Campo("territorio", "Territorio", procedencia=DE_DATAFW), Campo("territorio_clave", "Código del territorio", agrupable=False),
        Campo("nivel", "Nivel del territorio", procedencia=DE_DATAFW), Campo("departamento", "Departamento", procedencia=DE_DATAFW),
        Campo("componente", "Componente", procedencia=DE_DATAFW, descripcion="El desglose de la serie, si lo tiene (Agro, Minería…)."),
        Campo("periodo", "Periodo", "fecha", procedencia=DE_DATAFW, descripcion="El año (o el mes) de la cifra, como lo publica la fuente."),
        Campo("anio", "Año", "numero", procedencia=DE_DATAFW),
        # No sumable: una serie mezcla años, territorios y variables (el cruce la suma celda por celda).
        Campo("valor", "Cifra", "numero", agrupable=False, procedencia=DE_DATAFW, descripcion="En la unidad de la variable.",
              sumable=False),
        *_COMUNES,
    ),
    predeterminadas=("nombre", "territorio", "periodo", "valor", "unidad", "fuente"),
    orden="nombre",
    enlaces={"departamento": "departamento"},
    # Lo que el panel de filtros ofrece siempre (el nivel: solo departamentos y el Perú) y las SERIES: una variable en un
    # territorio (y su componente). Con ellas, «el último disponible» deja la cifra más reciente de cada una y avanza sola.
    facetas=("nombre", "nivel", "territorio", "periodo", "tema", "fuente"),
    series=("clave", "territorio_clave", "componente"),
    periodo="periodo",
)

FUENTES = (FUENTE_VARIABLES, FUENTE_INDICADORES, FUENTE_SERIES)

# Los campos que valen para toda la variable y los que valen para un territorio: con ellos se recorta ANTES de abrir los
# temas (el motor vuelve a filtrar todo después; aquí solo se evita leer lo que no se pidió).
_DE_VARIABLE = ("clave", "nombre", "estudio", "tema", "unidad", "fuente", "frecuencia", "tipo", "paquete")
_DE_TERRITORIO = ("territorio", "territorio_clave", "nivel", "departamento")


def _anio(p) -> int | None:
    n = periodo_num(str(p)) if p not in (None, "") else None
    return int(n) if n is not None else None


def _texto(v) -> str | None:
    t = str(v).strip() if v is not None else ""
    return t or None


def _base(indice: dict, v: dict, titulos: dict[str, str]) -> dict:
    e = (indice.get("estudios") or {}).get(v.get("e", "")) or {}
    f = _texto(v.get("f"))
    return {
        "tema": titulos.get(v.get("t", "")) or _texto(v.get("t")), "unidad": _texto(v.get("u")),
        "fuente": _autor(v.get("i") or "") or None, "fuente_apa": _apa_de(v, e, indice),
        "frecuencia": f[0].upper() + f[1:] if f else None, "tipo": TIPO_CIFRA.get(v.get("tipo", ""), _texto(v.get("tipo"))),
        "paquete": _texto(e.get("titulo")) or _texto(v.get("e")), "version": _texto(e.get("version")),
    }


def _apa_de(v: dict, e: dict, indice: dict) -> str | None:
    """La referencia APA 7 de la variable con lo que trae el índice: «Institución. (Año). *Estudio* [Conjunto de datos].»"""
    titulo = _texto(e.get("titulo")) or _texto(v.get("n"))
    if not titulo:
        return None
    anio = str(e.get("fecha") or indice.get("generado") or "")[:4] or "s. f."
    return texto_apa({"autor": _autor(v.get("i") or ""), "anio": anio, "titulo": titulo, "cola": "", "descripcion": DESCRIPCION, "url": ""})


def _procedencia(indice: dict, v: dict, fila: list | None = None) -> str:
    """El paquete de la fila (en una variable unida, cada territorio trae el suyo) y la institución."""
    slug = estudio_de(v, fila)
    e = (indice.get("estudios") or {}).get(slug) or {}
    paquete = f"{slug}@{e.get('version', '')}" if e.get("version") else slug
    return " · ".join(x for x in (f"datafw: {paquete}", str(v.get("i") or "")) if x)


# ── lo guardado antes: datafw une por medida (§8.33) y un territorio o un tema puede haber cambiado de clave o de nombre ─────

def _alternas_variable(indice: dict, v: dict) -> dict[str, list]:
    """Los otros valores de cada campo con que un consolidado guardado puede pedir la variable: los de las publicaciones
    que reúne y el nombre que tuvo su tema (por clave o por nombre, `_pedidas`)."""
    estudios = indice.get("estudios") or {}
    otras = publicaciones(v)[1:]
    antes = next((t.get("antes") or [] for t in indice.get("temas") or [] if t.get("k") == v.get("t")), [])
    titulos = {t.get("k", ""): t.get("n", "") for t in indice.get("temas") or []}
    return {"estudio": [x.get("e") for x in otras],
            "unidad": [x.get("u") for x in otras], "fuente": [_autor(x.get("i") or "") for x in otras],
            "paquete": [_texto((estudios.get(x.get("e", "")) or {}).get("titulo")) or x.get("e") for x in otras],
            "version": [_texto((estudios.get(x.get("e", "")) or {}).get("version")) for x in otras],
            "tema": [*antes, *(titulos.get(x.get("t", "")) for x in otras)]}


def _alternas_territorio(t: dict) -> dict[str, list]:
    alias = t.get("alias") or []
    return {"territorio_clave": [a.get("k") for a in alias], "territorio": [a.get("n") for a in alias],
            "departamento": [a.get("n") for a in alias]}


def _pedidas(indice: dict, filtros: list[dict], fuente: Fuente):
    """Las variables del índice y, si un filtro de igualdad nombra por su clave o su nombre una publicación unida, esa publicación:
    con sus territorios y no con los de la que la reúne."""
    expresos = [f for f in filtros if f.get("campo") in ("clave", "nombre") and (f.get("op") or "igual") in ("igual", "en")]
    for v in indice.get("variables") or []:
        yield v
        for x in (v.get("tambien") or []) if expresos else []:
            if x.get("k") != v.get("k") and x.get("n") != v.get("n") and all(
                    motor.cumple({"clave": x.get("k"), "nombre": _texto(x.get("n"))}, f, fuente.campo(f["campo"])) for f in expresos):
                yield como_publicada(v, x)
            elif x.get("k") != v.get("k") and x.get("n") == v.get("n") and all(f["campo"] == "clave" for f in expresos) and all(
                    motor.cumple({"clave": x.get("k")}, f, fuente.campo("clave")) for f in expresos):
                yield como_publicada(v, x)


def _como_se_pide(fila: dict, filtros: list[dict], fuente: Fuente, alternas: dict[str, list]) -> dict:
    """La fila, o la fila con el valor que tuvo si un filtro de igualdad la pide por él: lo guardado con una clave o un nombre
    de antes sigue encontrando su dato (el motor vuelve a filtrar y la fila lleva lo que se pidió)."""
    cambios = {}
    for f in filtros:
        campo = f.get("campo")
        if (f.get("op") or "igual") not in ("igual", "en") or not alternas.get(campo) or motor.cumple(fila, f, fuente.campo(campo)):
            continue
        otro = next((x for x in alternas[campo] if x and motor.cumple({campo: x}, f, fuente.campo(campo))), None)
        if otro is not None:
            cambios[campo] = otro
    return {**fila, **cambios} if cambios else fila


def filas_variables(indice: dict, filtros: list[dict] | None = None) -> list[dict]:
    """Cada variable como fila de la fuente `observatorio_variables` (puro)."""
    filtros = [f for f in (filtros or []) if isinstance(f, dict) and f.get("campo")]
    titulos = {t.get("k", ""): t.get("n", "") for t in indice.get("temas") or []}
    nombres = {t.get("k", ""): t.get("n", "") for t in indice.get("territorios") or []}
    salida = []
    for v in _pedidas(indice, filtros, FUENTE_VARIABLES):
        filas = v.get("r") or []
        per = v.get("per") or [None, None]
        f = fila_de(v, PERU)
        fila = {
            "_id": v.get("k", ""), "_procedencia": _procedencia(indice, v, f), "_enlace": enlace_variable(v.get("k", ""), f[0] if f else PERU),
            "clave": v.get("k", ""), "nombre": _texto(v.get("n")), **_base(indice, v, titulos),
            "desde": _texto(per[0]), "hasta": _texto(per[1]) if len(per) > 1 else None,
            "primer_anio": _anio(per[0]), "ultimo_anio": _anio(per[1]) if len(per) > 1 else None,
            "n_territorios": len(filas),
            "territorios": [nombres[r[0]] for r in filas if r and r[0] in nombres],
            "valor_peru": _numero(f[3]) if f and len(f) > 3 else None,
            "periodo_peru": _texto(f[2]) if f and len(f) > 2 else None,
            "faltantes": int(v.get("fal") or 0), "duplicada": bool(v.get("dup")) or any(x.get("e") != v.get("e") for x in v.get("tambien") or []), "cambios": bool(v.get("cam")),
        }
        salida.append(_como_se_pide(fila, filtros, FUENTE_VARIABLES, _alternas_variable(indice, v)) if filtros else fila)
    return salida


def filas_indicadores(indice: dict, filtros: list[dict] | None = None) -> list[dict]:
    """Cada variable en cada territorio como fila de la fuente `observatorio_indicadores` (puro)."""
    filtros = [f for f in (filtros or []) if isinstance(f, dict) and f.get("campo")]
    titulos = {t.get("k", ""): t.get("n", "") for t in indice.get("temas") or []}
    territorios = {t.get("k", ""): t for t in indice.get("territorios") or []}
    salida = []
    for v in _pedidas(indice, filtros, FUENTE_INDICADORES):
        base = _base(indice, v, titulos)
        alternas = _alternas_variable(indice, v) if filtros else {}
        for r in v.get("r") or []:
            if not r:
                continue
            t = territorios.get(r[0]) or {}
            grupo = t.get("g", "")
            fila = {
                "_id": f"{v.get('k', '')}:{r[0]}", "_procedencia": _procedencia(indice, v, r), "_enlace": enlace_variable(v.get("k", ""), r[0]),
                "clave": v.get("k", ""), "nombre": _texto(v.get("n")),
                "territorio": _texto(t.get("n")) or str(r[0]), "territorio_clave": str(r[0]),
                "nivel": GRUPOS.get(grupo) if grupo else None, "departamento": _texto(t.get("n")) if grupo == "departamento" else None,
                "valor": _numero(r[3]) if len(r) > 3 else None, "periodo": _texto(r[2]) if len(r) > 2 else None,
                "anio": _anio(r[2]) if len(r) > 2 else None, **base,
            }
            salida.append(_como_se_pide(fila, filtros, FUENTE_INDICADORES, {**alternas, **_alternas_territorio(t)}) if filtros else fila)
    return salida


def _pasa(fila: dict, filtros: list[dict], campos: tuple[str, ...]) -> bool:
    return all(motor.cumple(fila, f, FUENTE_SERIES.campo(f["campo"])) for f in filtros if f.get("campo") in campos)


def filas_series(indice: dict, leer_tema, filtros: list[dict] | None = None) -> list[dict]:
    """Cada cifra de cada serie como fila de `observatorio_series` (puro salvo `leer_tema(clave) -> dict`). Recorta por los
    filtros de variable y de territorio antes de leer los temas; sin ninguno, solo el Perú. Un tema que falta no rompe:
    sus variables se omiten."""
    filtros = [f for f in (filtros or []) if isinstance(f, dict) and f.get("campo")]
    restringe = any(f["campo"] in _DE_VARIABLE + _DE_TERRITORIO for f in filtros)
    titulos = {t.get("k", ""): t.get("n", "") for t in indice.get("temas") or []}
    territorios = {t.get("k", ""): t for t in indice.get("territorios") or []}
    temas: dict[str, dict | None] = {}
    salida = []
    for v in _pedidas(indice, filtros, FUENTE_SERIES):
        base = {"clave": v.get("k", ""), "nombre": _texto(v.get("n")), "estudio": _texto(v.get("e")), **_base(indice, v, titulos)}
        base = _como_se_pide(base, filtros, FUENTE_SERIES, _alternas_variable(indice, v)) if filtros else base
        if not _pasa(base, filtros, _DE_VARIABLE):
            continue
        t = v.get("t", "")
        if t not in temas:
            try:
                temas[t] = leer_tema(t)
            except (ValueError, OSError):
                temas[t] = None
        ind = (temas[t] or {}).get("ind") or {}
        for r in v.get("r") or []:
            if not r or len(r) < 2 or (not restringe and r[0] != PERU):
                continue
            te = territorios.get(r[0]) or {}
            grupo = te.get("g", "")
            lugar = {"territorio": _texto(te.get("n")) or str(r[0]), "territorio_clave": str(r[0]),
                     "nivel": GRUPOS.get(grupo) if grupo else None,
                     "departamento": _texto(te.get("n")) if grupo == "departamento" else None}
            lugar = _como_se_pide(lugar, filtros, FUENTE_SERIES, _alternas_territorio(te)) if filtros else lugar
            if not _pasa(lugar, filtros, _DE_TERRITORIO):
                continue
            procedencia = _procedencia(indice, v, r)
            for comp, puntos in (((ind.get(estudio_de(v, r)) or {}).get(r[1]) or {}).get("c") or {}).items():
                for punto in puntos or []:
                    if not punto:
                        continue
                    per = _texto(punto[0])
                    salida.append({
                        "_id": f"{v.get('k', '')}:{r[0]}:{comp}:{per}", "_procedencia": procedencia,
                        "_enlace": enlace_variable(v.get("k", ""), r[0]), **base, **lugar,
                        "componente": _texto(comp), "periodo": per, "anio": _anio(per),
                        "valor": _numero(punto[1]) if len(punto) > 1 else None,
                    })
    return salida


def fuentes_declaradas() -> list[dict]:
    return [f.como_dict() for f in FUENTES]


def filas(clave: str, indice: dict, leer_tema=None, filtros: list[dict] | None = None) -> list[dict]:
    if clave == FUENTE_SERIES.clave:
        return filas_series(indice, leer_tema or (lambda _t: None), filtros)
    if clave == FUENTE_VARIABLES.clave:
        return filas_variables(indice, filtros)
    if clave == FUENTE_INDICADORES.clave:
        return filas_indicadores(indice, filtros)
    raise ValueError(f"El Observatorio no tiene la fuente «{clave}».")
