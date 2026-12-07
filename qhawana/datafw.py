"""qhawana/datafw.py — lo que el Observatorio LEE de datafw para manejarlo (2026-11-17, `docs/manejar-datafw.md`): sus conectores y
fuentes, su catálogo, el estado de sus fases, sus paquetes, sus métodos y la calidad de sus series.

Objetivo: mostrar datafw tal como está, sin copiarlo ni reescribirlo; lo que cambia algo lo hacen sus órdenes
(`qhawana/ordenes.py`).

Método: el catálogo SQLite se abre en SOLO LECTURA (`mode=ro`), nunca por `registro.py` (la puerta de escritura de datafw);
las fichas de fuente se leen por sus claves de primer nivel (`clave: valor`, sin PyYAML: Qhawana no lo declara); los métodos,
por la primera línea y las secciones de su docstring (`ast`, sin importarlos). Todo es puro sobre la carpeta de datafw que se
le pasa, y se prueba con un datafw inventado.

Límite: el catálogo no tiene tablas de unidades ni de variables por serie (la unidad vive en los paquetes); las variables
salen de `catalog/indice_variables.sqlite` (FTS5) si existe. Un dataset con alias (`alias_dataset`) se muestra por su
nombre nuevo.
"""
from __future__ import annotations

import ast
import csv
import re
import sqlite3
from contextlib import closing
from pathlib import Path

# Las fichas de fuente: solo las claves de primer nivel que se muestran.
RE_CLAVE = re.compile(r"^([a-z_]+):\s*(.*?)\s*(?:#.*)?$")
CLAVES_FUENTE = ("id", "name", "short_name", "country", "type", "url", "estado_fuente", "verificado_el", "connector",
                 "update_frequency", "topics")
# Las familias de conector: por la fachada que importa su main.py.
FAMILIAS = (("app_sdmx", "sdmx"), ("app_bulk", "masivo"))
PROPIOS = {"bcrp": "bcrp", "inei": "inei"}
# Las fases del pipeline (docs/fases/): carpeta, tabla del catálogo que las registra y su columna de dataset.
FASES = (
    ("02", "Auditoría", "audit", "auditoria", "dataset_id"),
    ("03", "Metadatos", "metadata", "metadatos", "dataset_id"),
    ("04", "Limpieza", "clean", "limpieza", "dataset_id"),
    ("05", "Territorio", "harmonize", "armonizacion", "dataset"),
    ("06", "Transformación", "transform", "transformacion", "dataset"),
)
RE_SEGURO = re.compile(r"^[A-Za-z0-9_\-./ áéíóúñÁÉÍÓÚÑ()]+$")


class NoSePuede(Exception):
    """Lo pedido no existe o no se puede leer, con el mensaje para la persona."""


# ── el catálogo ─────────────────────────────────────────────────────────────────────────────────────────────────────

def _bd(raiz: Path, nombre: str = "catalogo.sqlite") -> sqlite3.Connection:
    ruta = raiz / "catalog" / nombre
    if not ruta.is_file():
        raise NoSePuede(f"datafw no tiene su catálogo ({ruta.name}) en esta máquina.")
    con = sqlite3.connect(f"file:{ruta}?mode=ro", uri=True, timeout=5)
    con.row_factory = sqlite3.Row
    return con


def _filas(con: sqlite3.Connection, consulta: str, parametros: tuple | dict = ()) -> list[dict]:
    return [dict(f) for f in con.execute(consulta, parametros).fetchall()]


def _tablas(con: sqlite3.Connection) -> set[str]:
    return {f[0] for f in con.execute("SELECT name FROM sqlite_master WHERE type IN ('table','view')")}


# Un mismo archivo puede tener varias filas (el código del portal y su nombre nuevo, `alias_dataset`): se muestra la más
# reciente de cada archivo, que es la que el conector sigue poniendo al día.
UNA_POR_ARCHIVO = """d.rowid IN (SELECT rid FROM (SELECT rowid AS rid, row_number() OVER (
    PARTITION BY coalesce(file_path, dataset_id) ORDER BY last_download DESC) AS n FROM datasets) WHERE n = 1)"""


def catalogo(raiz: Path, q: str = "", institucion: str = "", frecuencia: str = "", limite: int = 50, desde: int = 0) -> dict:
    """Los datasets del catálogo (sin los alias), con búsqueda por nombre o clave y filtro por institución y frecuencia;
    y las cuentas de cada institución y frecuencia para los filtros."""
    with closing(_bd(raiz)) as con:
        donde, p = [UNA_POR_ARCHIVO], {}
        for i, palabra in enumerate(q.split()[:6]):
            donde.append(f"(d.dataset_name LIKE :q{i} OR d.dataset_id LIKE :q{i})")
            p[f"q{i}"] = f"%{palabra}%"
        base = list(donde)
        if institucion:
            donde.append("d.institution = :i")
            p["i"] = institucion
        if frecuencia:
            donde.append("d.frequency = :f")
            p["f"] = frecuencia
        w = " AND ".join(donde)
        total = con.execute(f"SELECT count(*) FROM datasets d WHERE {w}", p).fetchone()[0]
        filas = _filas(con, f"""SELECT d.dataset_id, d.institution, d.dataset_name, d.frequency, d.period, d.original_format,
                                       d.n_obs, d.version, d.last_download, d.status, d.file_size
                                FROM datasets d WHERE {w} ORDER BY d.last_download DESC, d.dataset_id
                                LIMIT :lim OFFSET :des""", {**p, "lim": max(1, min(limite, 200)), "des": max(0, desde)})
        wb = " AND ".join(base)
        pb = {k: v for k, v in p.items() if k.startswith("q")}
        instituciones = _filas(con, f"SELECT d.institution AS valor, count(*) AS n FROM datasets d WHERE {wb} GROUP BY 1 ORDER BY 2 DESC", pb)
        frecuencias = _filas(con, f"SELECT coalesce(d.frequency, '') AS valor, count(*) AS n FROM datasets d WHERE {wb} GROUP BY 1 ORDER BY 2 DESC", pb)
    return {"total": total, "filas": filas, "instituciones": instituciones, "frecuencias": frecuencias}


def _procedencia(raiz: Path, file_path: str) -> dict | None:
    """La fila de `data/raw/<institución>/_procedencia.csv` del archivo (su URL, fecha, versión, licencia)."""
    partes = Path(file_path or "").parts
    if len(partes) < 4 or partes[:2] != ("data", "raw"):
        return None
    archivo = raiz / "data" / "raw" / partes[2] / "_procedencia.csv"
    relativo = "/".join(partes[3:])
    if not archivo.is_file():
        return None
    with archivo.open(encoding="utf-8", newline="") as f:
        for fila in csv.DictReader(f):
            if fila.get("archivo") == relativo:
                return {k: fila.get(k, "") for k in ("url", "fecha", "version", "sha256", "bytes", "licencia")}
    return None


def dataset(raiz: Path, ident: str) -> dict:
    """Un dataset: su ficha, sus descargas, su almacén (cobertura), sus revisiones, el estado de cada fase, su procedencia
    y sus variables (las primeras 200 del índice)."""
    with closing(_bd(raiz)) as con:
        tablas = _tablas(con)
        ids = _grupo(con, tablas, ident)
        marcas = ",".join("?" * len(ids))
        fila = con.execute(f"SELECT * FROM datasets WHERE dataset_id IN ({marcas}) ORDER BY last_download DESC LIMIT 1", ids).fetchone()
        if fila is None:
            raise NoSePuede("Ese dataset no está en el catálogo de datafw.")
        d = dict(fila)
        ident = d["dataset_id"]
        descargas = _filas(con, f"SELECT fecha, resultado, n_obs, bytes, url, detalle FROM descargas WHERE dataset_id IN ({marcas}) ORDER BY fecha DESC LIMIT 20", ids)
        almacen = _almacen(con, tablas, ids)
        if not almacen and "almacen" in tablas:
            cob = _cobertura(con, d.get("file_path") or "")
            almacen = [cob] if cob else []
        revisiones = _filas(con, f"""SELECT de_version, a_version, de_bajado, a_bajado, n_comunes, ampliado, alterado, completado,
                                            eliminado, veredicto, registrado_el FROM revisiones_pares WHERE dataset_id IN ({marcas})
                                     ORDER BY registrado_el DESC LIMIT 20""", ids) if "revisiones_pares" in tablas else []
        fases = _fases(con, tablas, ident, d)
    variables = []
    try:
        with closing(_bd(raiz, "indice_variables.sqlite")) as idx:
            variables = _filas(idx, "SELECT tabla, variable, etiqueta FROM variables WHERE dataset_id = ? LIMIT 200", (ident,))
    except (NoSePuede, sqlite3.Error):
        pass
    return {"dataset": d, "alias": [i for i in ids if i != ident], "descargas": descargas, "almacen": almacen, "revisiones": revisiones, "fases": fases,
            "procedencia": _procedencia(raiz, d.get("file_path") or ""), "variables": variables,
            "ruta": _ruta_raw(d.get("file_path") or "")}


def _grupo(con: sqlite3.Connection, tablas: set[str], ident: str) -> list[str]:
    """El dataset, sus alias (en los dos sentidos) y las demás filas del mismo archivo."""
    ids = {ident}
    if "alias_dataset" in tablas:
        for viejo, nuevo in con.execute("SELECT viejo, nuevo FROM alias_dataset WHERE viejo = ? OR nuevo = ?", (ident, ident)):
            ids |= {viejo, nuevo}
    marcas = ",".join("?" * len(ids))
    archivos = [f[0] for f in con.execute(f"SELECT DISTINCT file_path FROM datasets WHERE dataset_id IN ({marcas}) AND file_path IS NOT NULL", tuple(ids))]
    for archivo in archivos:
        ids |= {f[0] for f in con.execute("SELECT dataset_id FROM datasets WHERE file_path = ?", (archivo,))}
    return sorted(ids)


def _almacen(con: sqlite3.Connection, tablas: set[str], ids: list[str]) -> list[dict]:
    """La cobertura de cada id en el almacén (su clave es carpeta + clave)."""
    if "almacen" not in tablas:
        return []
    salida = []
    for i in ids:
        carpeta, _, clave = i.rpartition("/")
        salida += _filas(con, "SELECT nombre, version, cubre_desde, cubre_hasta, bajado FROM almacen WHERE carpeta = ? AND clave = ?", (carpeta, clave))
    return salida


def _cobertura(con: sqlite3.Connection, file_path: str) -> dict | None:
    """La fila del almacén del archivo (carpeta + nombre fijo): versión, desde y hasta dónde cubre, cuándo se bajó."""
    relativo = _ruta_raw(file_path)
    if not relativo:
        return None
    carpeta, _, nombre = relativo.rpartition("/")
    f = con.execute("SELECT nombre, version, cubre_desde, cubre_hasta, bajado FROM almacen WHERE carpeta = ? AND nombre = ?",
                    (carpeta, nombre)).fetchone()
    return dict(f) if f else None


def _ruta_raw(file_path: str) -> str:
    """La ruta del archivo relativa a `data/raw/` (lo que piden las fases 02 y 03)."""
    partes = Path(file_path).parts
    return "/".join(partes[2:]) if len(partes) > 2 and partes[:2] == ("data", "raw") else ""


def _fases(con: sqlite3.Connection, tablas: set[str], ident: str, d: dict) -> list[dict]:
    """Por fase, si el dataset ya pasó por ella y cuándo (lo registra cada fase en su tabla del catálogo)."""
    salida = []
    for numero, nombre, carpeta, tabla, columna in FASES:
        fila = None
        if tabla in tablas:
            fila = con.execute(f"SELECT * FROM {tabla} WHERE {columna} = ? LIMIT 1", (ident,)).fetchone()
        r = {"fase": numero, "nombre": nombre, "carpeta": carpeta, "hecha": fila is not None,
             "fecha": dict(fila).get("fecha") if fila else None}
        if fila is not None and tabla == "auditoria":
            f = dict(fila)
            r.update(avisos=f.get("n_avisos"), tablas=f.get("n_tablas"), al_dia=f.get("sha256") == d.get("sha256"))
        if fila is not None and tabla == "metadatos":
            f = dict(fila)
            r.update(variables=f.get("n_variables"), etiquetadas=f.get("n_con_etiqueta"), al_dia=f.get("sha256") == d.get("sha256"))
        salida.append(r)
    return salida


def variables(raiz: Path, q: str, limite: int = 50) -> list[dict]:
    """Las variables del índice de datafw (FTS5) que coinciden con el texto."""
    palabras = [re.sub(r"[^\wáéíóúñü]", "", p, flags=re.I) for p in q.split()[:6]]
    palabras = [p for p in palabras if len(p) >= 2]
    if not palabras:
        return []
    with closing(_bd(raiz, "indice_variables.sqlite")) as con:
        consulta = " ".join(f'"{p}"*' for p in palabras)
        return _filas(con, "SELECT dataset_id, tabla, variable, etiqueta FROM variables WHERE variables MATCH ? LIMIT ?",
                      (consulta, max(1, min(limite, 200))))


# ── fuentes y conectores ────────────────────────────────────────────────────────────────────────────────────────────

def _ficha(ruta: Path) -> dict:
    """Las claves de primer nivel de una ficha de fuente (`sources/<país>/<id>.yaml`)."""
    ficha = {}
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        m = RE_CLAVE.match(linea)
        if m and m.group(1) in CLAVES_FUENTE and m.group(2) not in ("", ">", "|"):
            v = m.group(2).strip().strip("'\"")
            if m.group(1) == "topics":
                v = [t.strip() for t in v.strip("[]").split(",") if t.strip()]
            ficha[m.group(1)] = v
    ficha.setdefault("id", ruta.stem)
    ficha["ambito"] = ruta.parent.name
    return ficha


def fuentes(raiz: Path) -> list[dict]:
    salida = []
    for ruta in sorted((raiz / "sources").glob("*/*.yaml")):
        if not ruta.name.startswith("_"):
            try:
                salida.append(_ficha(ruta))
            except (OSError, UnicodeDecodeError):
                continue
    return salida


def familia(raiz: Path, nombre: str) -> str:
    """Cómo se adquiere con ese conector: «sdmx», «masivo», «bcrp», «inei» o «propio» (sin receta en la pantalla)."""
    if nombre in PROPIOS:
        return PROPIOS[nombre]
    main = raiz / "connectors" / nombre / "main.py"
    texto = main.read_text(encoding="utf-8", errors="replace") if main.is_file() else ""
    return next((f for marca, f in FAMILIAS if marca in texto), "propio")


def conectores(raiz: Path) -> list[dict]:
    """Los conectores (una institución cada uno), con sus fichas de fuente, su familia y su última adquisición."""
    base = raiz / "connectors"
    if not base.is_dir():
        raise NoSePuede("datafw no tiene sus conectores en esta máquina.")
    por_conector: dict[str, list[dict]] = {}
    for f in fuentes(raiz):
        c = (f.get("connector") or "").strip("/").split("/")
        if len(c) >= 2 and c[0] == "connectors":
            por_conector.setdefault(c[1], []).append(f)
    ultimas: dict[str, dict] = {}
    try:
        with closing(_bd(raiz)) as con:
            for fila in con.execute("""SELECT institution, count(*) AS n, max(last_download) AS ultima,
                                              sum(status = 'error') AS errores FROM datasets GROUP BY institution"""):
                ultimas[fila["institution"]] = dict(fila)
    except NoSePuede:
        pass
    salida = []
    for d in sorted(p for p in base.iterdir() if p.is_dir() and not p.name.startswith(("_", ".")) and (p / "main.py").is_file()):
        fichas = por_conector.get(d.name, [])
        ids = {d.name} | {f.get("id", "") for f in fichas}
        cuentas = [ultimas[i] for i in ids if i in ultimas]
        ultima = max((c["ultima"] for c in cuentas if c.get("ultima")), default=None)
        salida.append({"conector": d.name, "familia": familia(raiz, d.name), "fuentes": fichas,
                       "nombre": next((f.get("name") for f in fichas if f.get("name")), d.name.upper()),
                       "estado": _estado(fichas), "verificado_el": max((f.get("verificado_el", "") for f in fichas), default="") or None,
                       "datasets": sum(c["n"] for c in cuentas), "errores": sum(c.get("errores") or 0 for c in cuentas),
                       "ultima": ultima, "registro": _ultimo_registro(raiz, d.name)})
    return salida


def _estado(fichas: list[dict]) -> str:
    """El peor estado de sus fichas (roto > bloqueado > por_verificar > verificado)."""
    orden = ("roto", "bloqueado", "por_verificar", "verificado")
    estados = {f.get("estado_fuente", "por_verificar") for f in fichas}
    return next((e for e in orden if e in estados), "sin_ficha")


def _ultimo_registro(raiz: Path, nombre: str) -> str | None:
    """El nombre del último registro del conector en `logs/` (`<institución>_<fecha>.log`)."""
    registros = sorted((raiz / "logs").glob(f"{nombre}_????-??-??.log"))
    return registros[-1].name if registros else None


def registro(raiz: Path, nombre: str, cuanto: int = 12_000) -> str:
    """El final de un registro de `logs/` (solo los de los conectores: `<nombre>_<fecha>.log`)."""
    if not re.fullmatch(r"[a-z_]+_\d{4}-\d{2}-\d{2}\.log", nombre):
        raise NoSePuede("Ese registro no existe.")
    ruta = raiz / "logs" / nombre
    if not ruta.is_file():
        raise NoSePuede("Ese registro no existe.")
    texto = ruta.read_bytes()[-cuanto:]
    return texto.decode("utf-8", "replace")


# ── paquetes y métodos ──────────────────────────────────────────────────────────────────────────────────────────────

def estudios(raiz: Path) -> list[str]:
    base = raiz / "resultados" / "estudios"
    return sorted(d.name for d in base.iterdir() if d.is_dir() and (d / "estudio.py").is_file()) if base.is_dir() else []


def paquetes(raiz: Path) -> list[dict]:
    """Cada estudio con sus versiones publicadas (en disco) y lo que registró el catálogo de la última (`resultados`)."""
    registrados: dict[str, list[dict]] = {}
    try:
        with closing(_bd(raiz)) as con:
            for f in _filas(con, """SELECT estudio, version, fecha, titulo, autor, firma, n_indicadores, n_figuras, n_tablas,
                                           n_mapas, n_modelos, avisos, insumos FROM resultados"""):
                registrados.setdefault(f["estudio"], []).append(f)
    except NoSePuede:
        pass
    salida = []
    for e in estudios(raiz):
        publicado = raiz / "resultados" / "estudios" / e / "publicado"
        versiones = sorted((d.name for d in publicado.iterdir() if d.is_dir() and re.fullmatch(r"v\d+", d.name)),
                           key=lambda v: int(v[1:])) if publicado.is_dir() else []
        filas = {f["version"]: f for f in registrados.get(e, [])}
        ultima = versiones[-1] if versiones else None
        f = filas.get(ultima or "", {})
        insumos = [i for i in (f.get("insumos") or "").split(",") if i]
        salida.append({"estudio": e, "versiones": versiones, "ultima": ultima, "titulo": f.get("titulo") or e,
                       "fecha": f.get("fecha"), "firma": f.get("firma"), "autor": f.get("autor"),
                       "contiene": {k: f.get(f"n_{k}") or 0 for k in ("indicadores", "figuras", "tablas", "mapas", "modelos")},
                       "avisos": f.get("avisos") or 0, "insumos": insumos[:40], "n_insumos": len(insumos),
                       "paquete": f"{e}@{ultima}" if ultima else None})
    return salida


SECCIONES_METODO = ("Objetivo", "Método", "Fundamento", "Alternativa", "Límite")


def _secciones(doc: str) -> dict[str, str]:
    """Las secciones de la cabecera normativa de un módulo (Objetivo · Método · Fundamento · Alternativa · Límite)."""
    salida, actual = {}, None
    for linea in doc.splitlines()[1:]:
        m = re.match(r"^\s*(?:\*\*)?(" + "|".join(SECCIONES_METODO) + r")(?:\*\*)?\s*[:.]\s*(.*)$", linea)
        if m:
            actual = m.group(1)
            salida[actual] = m.group(2).strip()
        elif actual and linea.strip():
            salida[actual] = (salida[actual] + " " + linea.strip()).strip()
        elif not linea.strip():
            actual = None
    return {k: v[:600] for k, v in salida.items()}


def metodos(raiz: Path) -> list[dict]:
    """Los métodos de `metodos/<área>/` con la primera línea y las secciones de su cabecera (sin importarlos)."""
    base = raiz / "metodos"
    salida = []
    for ruta in sorted(base.glob("*/*.py")) if base.is_dir() else []:
        if ruta.name.startswith("_"):
            continue
        try:
            doc = ast.get_docstring(ast.parse(ruta.read_text(encoding="utf-8"))) or ""
        except (SyntaxError, UnicodeDecodeError, OSError):
            doc = ""
        primera = doc.splitlines()[0] if doc else ""
        descripcion = primera.split("—", 1)[1].strip() if "—" in primera else primera
        salida.append({"area": ruta.parent.name, "modulo": f"metodos/{ruta.parent.name}/{ruta.name}", "nombre": ruta.stem,
                       "descripcion": descripcion, "secciones": _secciones(doc)})
    return salida


# ── calidad ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def calidad(raiz: Path, q: str = "", institucion: str = "", solo_alteradas: bool = False, limite: int = 60) -> dict:
    """La calidad de las series del catálogo: hasta dónde llegan (fecha de corte, del almacén), cuántas veces se bajaron y
    sus revisiones (ampliadas, alteradas: un valor ya publicado que cambió), con el último veredicto. Primero las que
    tienen valores alterados, después las de revisión más reciente. Lo detallado de una serie del BCRP (huecos, n.d.) lo
    cuenta `tools/auditar_bcrp.py --serie`, por su orden."""
    with closing(_bd(raiz)) as con:
        tablas = _tablas(con)
        if "revisiones_pares" not in tablas:
            raise NoSePuede("El catálogo de datafw no tiene sus tablas de revisiones.")
        revisiones: dict[str, dict] = {}
        for f in _filas(con, """SELECT dataset_id, count(*) AS revisiones, sum(alterado > 0) AS alteradas, sum(ampliado > 0) AS ampliadas,
                                       max(registrado_el) AS ultima_revision FROM revisiones_pares GROUP BY dataset_id"""):
            revisiones[f["dataset_id"]] = f
        for f in _filas(con, """SELECT dataset_id, veredicto FROM (SELECT dataset_id, veredicto, row_number() OVER (
                                    PARTITION BY dataset_id ORDER BY registrado_el DESC) AS n FROM revisiones_pares) WHERE n = 1"""):
            revisiones[f["dataset_id"]]["veredicto"] = f["veredicto"]
        # Las revisiones se registran con un nombre del dataset y la fila vigente puede llevar otro: se unen por archivo.
        archivo_de = {i: f for i, f in con.execute("SELECT dataset_id, file_path FROM datasets WHERE file_path IS NOT NULL")}
        por_archivo: dict[str, dict] = {}
        for i, r in revisiones.items():
            clave = archivo_de.get(i, i)
            ya = por_archivo.get(clave)
            if ya is None or (r.get("ultima_revision") or "") > (ya.get("ultima_revision") or ""):
                por_archivo[clave] = r
        donde, p = [UNA_POR_ARCHIVO], {}
        for i, palabra in enumerate(q.split()[:6]):
            donde.append(f"(d.dataset_name LIKE :q{i} OR d.dataset_id LIKE :q{i})")
            p[f"q{i}"] = f"%{palabra}%"
        if institucion:
            donde.append("d.institution = :i")
            p["i"] = institucion
        w = " AND ".join(donde)
        columnas = "d.dataset_id, d.institution, d.dataset_name, d.frequency, d.period, d.n_obs, d.last_download, d.status, d.file_path"
        tope = max(1, min(limite, 200))
        # Las que tienen revisiones (pocas) y, si no alcanza, las más recientes sin ellas.
        con_rev = []
        for f in _filas(con, f"SELECT {columnas} FROM datasets d WHERE {w}", p) if por_archivo else []:
            r = por_archivo.get(f["file_path"] or f["dataset_id"])
            if r is not None:
                con_rev.append({**f, **{k: v for k, v in r.items() if k != "dataset_id"}})
        con_rev.sort(key=lambda f: (f.get("alteradas") or 0, f.get("ultima_revision") or ""), reverse=True)
        if solo_alteradas:
            con_rev = [f for f in con_rev if f.get("alteradas")]
        filas = con_rev[:tope]
        if len(filas) < tope and not solo_alteradas:
            vistos = {f["dataset_id"] for f in filas}
            for f in _filas(con, f"SELECT {columnas} FROM datasets d WHERE {w} ORDER BY d.last_download DESC LIMIT :lim", {**p, "lim": tope * 2}):
                if f["dataset_id"] not in vistos and len(filas) < tope:
                    filas.append({**f, "revisiones": 0, "alteradas": 0, "ampliadas": 0, "ultima_revision": None, "veredicto": None})
        for f in filas:
            cob = _cobertura(con, f.pop("file_path", None) or "") if "almacen" in tablas else None
            f.update(cubre_desde=cob["cubre_desde"] if cob else None, cubre_hasta=cob["cubre_hasta"] if cob else None,
                     version_almacen=cob["version"] if cob else None)
        resumen = {"con_revisiones": len(revisiones), "alteradas": sum(1 for r in revisiones.values() if r.get("alteradas")),
                   "ultima": max((r["ultima_revision"] or "" for r in revisiones.values()), default=None) or None,
                   "con_error": con.execute("SELECT count(*) FROM datasets WHERE status = 'error'").fetchone()[0]}
    return {"filas": filas, "resumen": resumen}


def ruta_raw_valida(raiz: Path, ruta: str) -> str:
    """Una ruta de `data/raw/` que una fase puede leer: relativa, sin «..», que exista y sea un archivo."""
    ruta = (ruta or "").strip().lstrip("/")
    if not ruta or ".." in Path(ruta).parts or not RE_SEGURO.match(ruta):
        raise NoSePuede("La ruta va relativa a data/raw/, sin «..».")
    base = (raiz / "data" / "raw").resolve()
    destino = (raiz / "data" / "raw" / ruta).resolve()
    if base not in destino.parents or not destino.is_file():
        raise NoSePuede("Ese archivo no está en data/raw/ de datafw.")
    return ruta
