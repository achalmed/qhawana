"""tests/test_contrato.py — «observatorio.v1» (2026-11-10): lo que el Observatorio ofrece a quien conversa. Los temas con
sus cuentas, la búsqueda con la regla de la web (sin tildes, con sus sinónimos y con el territorio dentro del texto), la
ficha con su serie y su fuente, el resumen con las destacadas y la foto del presupuesto, y el PNG de una serie. Todo de
solo lectura sobre una carpeta de datos inventados con la forma de datafw; los rechazos, con su mensaje para la persona."""
import asyncio
import gzip
import json
import re
from pathlib import Path

import pytest

from qhawana import avisos, contrato
from qhawana import config as cfg
from qhawana.manifiesto import MANIFIESTO

WEB = Path(__file__).resolve().parents[1] / "web" / "src" / "componentes" / "observatorio" / "datos.ts"
TERRITORIOS = [
    {"k": "00", "n": "Perú", "g": "pais"},
    {"k": "05", "n": "Ayacucho", "g": "departamento"},
    {"k": "08", "n": "Cusco", "g": "departamento"},
    {"k": "09", "n": "Huancavelica", "g": "departamento"},
    {"k": "10", "n": "Huánuco", "g": "departamento"},
    {"k": "x-peru-urbano", "n": "Perú urbano", "g": "area"},
]
TEMAS = [
    {"k": "salud", "n": "Salud", "d": "Nutrición y servicios.", "nv": 3, "ni": 4, "fuentes": ["Instituto de Prueba"],
     "dest": ["vanemia", "vagua", "no-existe"]},
    {"k": "economia", "n": "Economía y producción", "d": "Producto e ingresos.", "nv": 5, "ni": 5,
     "fuentes": ["Banco de Prueba"], "dest": ["vingreso"]},
    {"k": "fiscal", "n": "Presupuesto y gasto", "d": "La ejecución del gasto.", "nv": 12, "ni": 14,
     "fuentes": ["Ministerio de Prueba"], "dest": []},
]


def _datos() -> dict[str, dict]:
    """El índice y sus temas, inventados y con la forma de datafw (tools/observatorio_datos.py): {archivo: contenido}."""
    m = {"fuente": 0, "publicacion": 1, "url": 2, "metodo": 3, "notas": 4}
    salud = {"tema": "salud", "textos": ["Instituto de Prueba (2025). Encuesta inventada de salud.", "Encuesta inventada de salud 2025",
                                         "https://ejemplo.invalid/salud", "Proporción sobre el total de la muestra.",
                                         "Cifras preliminares."],
             "ind": {"est-salud": {
                 "a00": {"m": m, "am": "Nacional", "c": {"": [["2023", 43.6], ["2024", 43.1], ["2025", 40.1]]}},
                 "a05": {"m": m, "am": "Departamental", "c": {"": [["2024", 50.0], ["2025", 48.2]]}},
                 "d00": {"m": {"publicacion": 1}, "c": {"": [["2024", 12.0], ["2025", None], ["2026", "s/d"]]}},
                 "g00": {"m": {"publicacion": 1}, "c": {"": [["2025", 88.0]]}},
             }}}
    economia = {"tema": "economia", "textos": ["Banco de Prueba, series inventadas"],
                "ind": {"est-eco": {
                    "i00": {"m": {"publicacion": 0}, "c": {"": [["2025-01", 1800.0], ["2025-02", 1820.25], ["2025-03", 1834.5]]}},
                    "p00": {"m": {"publicacion": 0}, "c": {"Agro": [["2024", 2.0], ["2025", 3.1]],
                                                          "Minería": [["2024", -1.5], ["2025", 0.4]]}},
                    "u00": {"m": {}, "co": {"periodo": "2025", "fecha": "2025-06-30", "nota": "Primer semestre"},
                            "c": {"": [["2024", 60.0], ["2025", 61.5]]}},
                    "e1": {"m": {}, "c": {"": [["2025", 70.0]]}},
                }}}
    variables = [
        {"k": "vanemia", "n": "Anemia en niñas y niños de 6 a 35 meses", "u": "%", "t": "salud", "e": "est-salud",
         "i": "Instituto de Prueba", "d": 1, "f": "anual", "nat": "proporcion", "tipo": "resultado",
         "r": [["00", "a00", "2025", 40.1, []], ["05", "a05", "2025", 48.2, []]]},
        {"k": "vdesnutricion", "n": "Desnutrición crónica infantil", "u": "%", "t": "salud", "e": "est-salud",
         "i": "Instituto de Prueba", "d": 1, "r": [["00", "d00", "2024", 12.0, []]]},
        {"k": "vagua", "n": "Cobertura de agua por red pública", "u": "% de hogares", "t": "salud", "e": "est-salud",
         "i": "Instituto de Prueba", "d": 1, "r": [["00", "g00", "2025", 88.0, []]]},
        {"k": "vingreso", "n": "Ingreso promedio mensual", "u": "S/", "t": "economia", "e": "est-eco",
         "i": "Banco de Prueba", "d": 0, "f": "mensual", "r": [["00", "i00", "2025-03", 1834.5, []]]},
        {"k": "vpbi", "n": "Producto bruto interno por sectores", "u": "var. %", "t": "economia", "e": "est-eco",
         "i": "Banco de Prueba", "d": 1, "comp": ["Agro", "Minería"], "r": [["00", "p00", "2025", 3.1, []]]},
        {"k": "vurbano", "n": "Hogares con internet", "u": "%", "t": "economia", "e": "est-eco", "i": "Banco de Prueba",
         "d": 1, "r": [["08", "u08", "2025", 40.0, []], ["x-peru-urbano", "u00", "2025", 61.5, []]]},
        {"k": "vempleo1", "n": "Tasa de empleo", "u": "%", "t": "economia", "e": "est-eco", "i": "Banco de Prueba",
         "d": 1, "r": [["00", "e1", "2025", 70.0, []]]},
        {"k": "vempleo2", "n": "Tasa de empleo", "u": "%", "t": "economia", "e": "est-otro", "i": "Banco de Prueba",
         "d": 1, "r": []},
    ]
    ind_fiscal = {}
    avance = {"todos": 60.9, "nacional": 64.5, "regional": 62.5, "local": 48.6}

    def var(nombre, clave, valores):
        filas = []
        for terr, v in valores.items():
            k = f"{clave}_{terr}"
            filas.append([terr, k, "2026, al 30 set.", v, []])
            ind_fiscal[k] = {"m": {"publicacion": 0}, "c": {"": [["2025", 90.0], ["2026", v]]},
                             "co": {"periodo": "2026", "fecha": "2026-09-30", "nota": "Año en curso"}}
        variables.append({"k": clave, "n": nombre, "u": "%", "e": avisos.ESTUDIO, "t": "fiscal",
                          "i": "Ministerio de Prueba", "d": 1, "r": filas})

    for k, _n, sufijo in avisos.NIVELES:
        var(f"Avance de la ejecución del gasto, {sufijo}", f"avance_{k}",
            {"00": avance[k], **({"05": 54.0, "08": 51.0} if k == "todos" else {})})
        var(f"Presupuesto institucional modificado (PIM), {sufijo}", f"pim_{k}", {"00": 286785.8 if k == "todos" else 1000.0})
        var(f"Gasto devengado, {sufijo}", f"dev_{k}", {"00": 500.0})
    fiscal = {"tema": "fiscal", "textos": ["Ministerio de Prueba, consulta inventada"], "ind": {avisos.ESTUDIO: ind_fiscal}}
    indice = {"generado": "2026-11-10T08:00:00", "temas": TEMAS, "territorios": TERRITORIOS, "variables": variables,
              "estudios": {"est-salud": {"titulo": "Salud infantil de prueba", "version": "v2", "fecha": "2026-01-15"},
                           "est-eco": {"titulo": "Economía de prueba", "version": "v1", "fecha": "2026-02-01"},
                           "est-otro": {"titulo": "Otro estudio de prueba"}},
              "fuentes": [{"n": "Instituto de Prueba"}, {"n": "Banco de Prueba"}, {"n": "Ministerio de Prueba"}],
              "resumen": {"variables": len(variables), "indicadores": 23, "estudios": 4, "fuentes": 3}}
    return {"indice.json": indice, "tema-salud.json": salud, "tema-economia.json": economia, "tema-fiscal.json": fiscal}


def _escribir(carpeta: Path, nombre: str, contenido) -> None:
    (carpeta / "datos" / nombre).write_text(json.dumps(contenido, ensure_ascii=False), encoding="utf-8")


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    """La carpeta de datos del Observatorio (QHAWANA_DIR), con lo inventado y la memoria del contrato en blanco."""
    (tmp_path / "datos").mkdir()
    for nombre, contenido in _datos().items():
        _escribir(tmp_path, nombre, contenido)
    monkeypatch.setattr(cfg.config, "qhawana_dir", str(tmp_path))
    contrato._MEMORIA.clear()
    yield tmp_path
    contrato._MEMORIA.clear()


def _rechazo(corrutina) -> str:
    with pytest.raises(ValueError) as e:
        asyncio.run(corrutina)
    return str(e.value)


# ── la superficie ───────────────────────────────────────────────────────────────────────────────────────────────────

def test_el_manifiesto_ofrece_el_contrato_y_la_superficie_es_una_lista_cerrada():
    superficie = MANIFIESTO.ofrece["observatorio.v1"]
    assert superficie is contrato.OBSERVATORIO_V1
    assert dir(superficie) == ["buscar_indicador", "consolidado", "coyuntura", "coyuntura_ajuste", "coyuntura_encender",
                               "departamentos", "fuentes", "grafico", "indicador", "resumen", "temas", "video"]
    assert superficie.indicador is contrato.indicador
    for ajeno in ("_leer", "cifra", "avisos"):
        with pytest.raises(AttributeError, match="no es parte de «observatorio.v1»"):
            getattr(superficie, ajeno)


def test_el_contrato_no_escribe_nada(carpeta):
    def foto():
        return {p.name: (p.stat().st_mtime_ns, p.stat().st_size) for p in carpeta.rglob("*")}
    antes = foto()
    asyncio.run(contrato.temas())
    asyncio.run(contrato.buscar_indicador("anemia ayacucho"))
    asyncio.run(contrato.indicador("vanemia"))
    asyncio.run(contrato.resumen())
    asyncio.run(contrato.grafico("vanemia"))
    assert foto() == antes


# ── las reglas de la web ────────────────────────────────────────────────────────────────────────────────────────────

def test_los_sinonimos_son_los_de_la_web():
    bloque = re.search(r"const SINONIMOS[^=]*=\s*\{(.*?)\n\}", WEB.read_text(encoding="utf-8"), re.S)
    assert bloque, "la web ya no declara SINONIMOS en datos.ts: hay que volver a emparejar la regla"
    de_la_web = {k: re.findall(r"'([^']*)'", lista) for k, lista in re.findall(r"^\s*(\w+):\s*\[(.*?)\]", bloque[1], re.M)}
    assert de_la_web == contrato.SINONIMOS


def test_norm_quita_tildes_y_mayusculas():
    assert contrato.norm("Educación de la NIÑEZ") == "educacion de la ninez"
    assert contrato.norm(None) == ""


@pytest.mark.parametrize("valor, dec, texto", [
    (40.14, 1, "40.1"), (1834.5, 0, "1,835"), (0.25, 2, "0.25"), (1234.56, 2, "1,234.6"), (286785.8, 1, "286,785.8"),
    (-2.25, 1, "-2.3"), (2.675, 2, "2.68"), (3, 1, "3.0"), (7, 9, "7.0000"), (7, "x", "7.0"),
    (None, 1, ""), ("12", 1, ""), (True, 1, ""), (float("nan"), 1, ""),
])
def test_la_cifra_se_escribe_como_en_la_web(valor, dec, texto):
    assert contrato.cifra(valor, dec) == texto


@pytest.mark.parametrize("periodo, numero", [
    ("2025", 2025.0), ("2025-04", 2025.25), ("2025-T2", 2025.25), ("2025Q3", 2025.5), ("2024-2025", 2025.0),
    ("2024-11/2025-10", 2025.75), ("Abr. 2025", 2025.25), ("2026, al 30 set.", 2026.0), ("Nacional urbano", None),
])
def test_el_periodo_se_ubica_en_el_tiempo(periodo, numero):
    assert contrato.periodo_num(periodo) == numero


def test_la_consulta_separa_el_territorio_de_las_palabras():
    palabras, territorio = contrato.leer_consulta("Anemia de los niños en Ayacucho", TERRITORIOS)
    assert palabras == ["anemia", "ninos"] and territorio["k"] == "05"
    assert contrato.leer_consulta("internet", TERRITORIOS) == (["internet"], None)
    # Un corte que no es país, departamento ni subregión no se toma por territorio de la consulta.
    assert contrato.leer_consulta("empleo perú urbano", TERRITORIOS)[1]["k"] == "00"


# ── temas ───────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_los_temas_con_su_titulo_y_sus_cuentas(carpeta):
    temas = asyncio.run(contrato.temas())
    assert [t["clave"] for t in temas] == ["salud", "economia", "fiscal"]
    assert temas[1] == {"clave": "economia", "titulo": "Economía y producción", "descripcion": "Producto e ingresos.",
                        "indicadores": 5, "series": 5, "fuentes": ["Banco de Prueba"],
                        "enlace": "/observatorio?vista=tema&tema=economia"}


def test_los_departamentos_del_observatorio(carpeta):
    """`departamentos()` (2026-11-12): los del índice, en su orden; ni el país ni Lima Metropolitana."""
    deps = asyncio.run(contrato.departamentos())
    assert deps and all(set(d) == {"clave", "nombre"} for d in deps)
    indice = {"territorios": [{"k": "PE", "n": "Perú", "g": "pais"}, {"k": "05", "n": "Ayacucho", "g": "departamento"},
                              {"k": "LM", "n": "Lima Metropolitana", "g": "subregion"}, {"k": "", "g": "departamento"}]}
    assert contrato.departamentos_del_indice(indice) == [{"clave": "05", "nombre": "Ayacucho"}]


# ── buscar ──────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_buscar_no_mira_tildes_y_trae_la_ultima_cifra(carpeta):
    r = asyncio.run(contrato.buscar_indicador("DESNUTRICION cronica"))
    assert r["total"] == 1 and r["territorio"] == "" and r["territorio_nombre"] == ""
    assert r["items"] == [{
        "clave": "vdesnutricion", "nombre": "Desnutrición crónica infantil", "tema": "salud", "tema_titulo": "Salud",
        "valor": 12.0, "valor_texto": "12.0", "unidad": "%", "periodo": "2024", "territorio": "00",
        "territorio_nombre": "Perú", "territorios": 1, "fuente": "Instituto de Prueba", "decimales": 1, "componentes": [],
        "enlace": "/observatorio?vista=variable&v=vdesnutricion&t=00"}]


def test_buscar_entiende_los_sinonimos_de_la_web(carpeta):
    r = asyncio.run(contrato.buscar_indicador("sueldo"))
    assert [i["clave"] for i in r["items"]] == ["vingreso"]
    assert r["items"][0]["valor_texto"] == "1,835" and r["items"][0]["unidad"] == "S/"
    assert [i["clave"] for i in asyncio.run(contrato.buscar_indicador("PBI"))["items"]] == ["vpbi"]
    assert asyncio.run(contrato.buscar_indicador("pbi"))["items"][0]["componentes"] == ["Agro", "Minería"]


def test_el_territorio_va_dentro_del_texto_o_aparte(carpeta):
    dentro = asyncio.run(contrato.buscar_indicador("anemia ayacucho"))
    aparte = asyncio.run(contrato.buscar_indicador("anemia", territorio="05"))
    por_nombre = asyncio.run(contrato.buscar_indicador("anemia", territorio="ayacucho"))
    assert dentro == aparte == por_nombre
    assert dentro["territorio"] == "05" and dentro["territorio_nombre"] == "Ayacucho"
    item = dentro["items"][0]
    assert (item["valor"], item["territorio"], item["territorio_nombre"], item["territorios"]) == (48.2, "05", "Ayacucho", 2)
    assert item["enlace"] == "/observatorio?vista=variable&v=vanemia&t=05,00"


def test_con_territorio_van_primero_los_que_lo_tienen_y_el_resto_trae_el_peru(carpeta):
    r = asyncio.run(contrato.buscar_indicador("avance ejecución", territorio="Cusco"))
    assert r["total"] == 4
    assert r["items"][0]["clave"] == "avance_todos" and r["items"][0]["valor"] == 51.0
    assert {i["territorio"] for i in r["items"][1:]} == {"00"}


def test_sin_peru_se_muestra_el_corte_nacional_urbano(carpeta):
    item = asyncio.run(contrato.buscar_indicador("internet"))["items"][0]
    assert (item["territorio"], item["territorio_nombre"], item["valor"]) == ("x-peru-urbano", "Perú urbano", 61.5)
    assert item["enlace"] == "/observatorio?vista=variable&v=vurbano&t=x-peru-urbano,00"


def test_buscar_dentro_de_un_tema_y_con_tope(carpeta):
    # «presupuesto» casa por sus sinónimos (pim, gasto, devengado, ejecución) con las doce variables de la ejecución.
    todo = asyncio.run(contrato.buscar_indicador("presupuesto"))
    assert todo["total"] == 12 and len(todo["items"]) == 10
    assert len(asyncio.run(contrato.buscar_indicador("presupuesto", limite=3))["items"]) == 3
    assert len(asyncio.run(contrato.buscar_indicador("presupuesto", limite=999))["items"]) == 12
    assert len(asyncio.run(contrato.buscar_indicador("presupuesto", limite="muchos"))["items"]) == 10
    assert asyncio.run(contrato.buscar_indicador("presupuesto", tema="Salud")) == {
        "total": 0, "territorio": "", "territorio_nombre": "", "items": []}
    assert asyncio.run(contrato.buscar_indicador("presupuesto", tema="presupuesto y gasto"))["total"] == 12
    assert asyncio.run(contrato.buscar_indicador("gasto", tema="fiscal"))["total"] == 8


def test_buscar_sin_coincidencias_no_es_un_error(carpeta):
    assert asyncio.run(contrato.buscar_indicador("astronomía"))["items"] == []


def test_buscar_rechaza_lo_que_no_alcanza(carpeta):
    assert _rechazo(contrato.buscar_indicador("  ")) == "Diga qué dato busca: una palabra del nombre del indicador."
    assert _rechazo(contrato.buscar_indicador("Ayacucho")) == \
        "Diga qué dato de Ayacucho busca: una palabra del nombre del indicador."
    assert _rechazo(contrato.buscar_indicador("de la")) == \
        "«de la» no alcanza para buscar: escriba una palabra del nombre del indicador."
    assert _rechazo(contrato.buscar_indicador("gasto", tema="minería")) == \
        "«minería» no es un tema del Observatorio. Los temas son: Salud, Economía y producción y Presupuesto y gasto."


# ── la ficha ────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_la_ficha_trae_su_serie_su_fuente_su_nota_y_su_enlace(carpeta):
    f = asyncio.run(contrato.indicador("vanemia"))
    assert f["serie"] == [{"periodo": "2023", "valor": 43.6}, {"periodo": "2024", "valor": 43.1},
                          {"periodo": "2025", "valor": 40.1}]
    assert (f["periodo"], f["valor"], f["valor_texto"], f["desde"], f["hasta"]) == ("2025", 40.1, "40.1", "2023", "2025")
    assert (f["nombre"], f["tema"], f["tema_titulo"], f["unidad"]) == ("Anemia en niñas y niños de 6 a 35 meses", "salud", "Salud", "%")
    assert (f["frecuencia"], f["naturaleza"], f["tipo"], f["decimales"]) == ("anual", "proporcion", "resultado", 1)
    assert (f["territorio"], f["territorio_nombre"], f["ambito"]) == ("00", "Perú", "Nacional")
    assert f["territorios"] == [{"clave": "00", "nombre": "Perú", "grupo": "pais"},
                                {"clave": "05", "nombre": "Ayacucho", "grupo": "departamento"}]
    assert f["fuente"] == "Instituto de Prueba"
    assert f["cita"] == "Instituto de Prueba (2025). Encuesta inventada de salud."
    assert f["publicacion"] == "Encuesta inventada de salud 2025" and f["url"] == "https://ejemplo.invalid/salud"
    assert f["metodo"] == "Proporción sobre el total de la muestra." and f["nota"] == "Cifras preliminares."
    assert (f["procesamiento"], f["universo"], f["base"], f["corte"]) == ("", "", "", None)
    assert (f["componente"], f["componentes"]) == ("", [])
    assert f["estudio"] == {"clave": "est-salud", "titulo": "Salud infantil de prueba", "version": "v2", "fecha": "2026-01-15"}
    assert f["enlace"] == "/observatorio?vista=variable&v=vanemia&t=00"


def test_la_ficha_de_un_territorio_y_por_su_nombre_exacto(carpeta):
    f = asyncio.run(contrato.indicador("anemia en ninas y ninos de 6 a 35 meses", territorio="Ayacucho"))
    assert (f["clave"], f["territorio"], f["valor"], f["ambito"]) == ("vanemia", "05", 48.2, "Departamental")
    assert [p["periodo"] for p in f["serie"]] == ["2024", "2025"]
    assert f["enlace"] == "/observatorio?vista=variable&v=vanemia&t=05,00"
    # Una parte única del nombre del territorio también lo nombra.
    assert asyncio.run(contrato.indicador("vanemia", territorio="ayacu"))["territorio"] == "05"


def test_la_serie_deja_fuera_lo_que_no_es_un_numero(carpeta):
    f = asyncio.run(contrato.indicador("vdesnutricion"))
    assert f["serie"] == [{"periodo": "2024", "valor": 12.0}] and f["hasta"] == "2024"


def test_la_ficha_con_su_corte_y_sin_peru(carpeta):
    f = asyncio.run(contrato.indicador("vurbano"))
    assert f["territorio"] == "x-peru-urbano" and f["valor"] == 61.5
    assert f["corte"] == {"periodo": "2025", "fecha": "2025-06-30", "nota": "Primer semestre"}


def test_un_indicador_con_componentes_dice_cual_muestra_y_deja_pedir_otro(carpeta):
    f = asyncio.run(contrato.indicador("vpbi"))
    assert (f["componente"], f["componentes"], f["valor"]) == ("Agro", ["Agro", "Minería"], 3.1)
    otro = asyncio.run(contrato.indicador("vpbi", componente="mineria"))
    assert (otro["componente"], otro["valor"], otro["serie"][0]) == ("Minería", 0.4, {"periodo": "2024", "valor": -1.5})
    assert _rechazo(contrato.indicador("vpbi", componente="Pesca")) == \
        "Este indicador no tiene el componente «Pesca». Tiene: Agro y Minería."
    assert _rechazo(contrato.indicador("vanemia", componente="Agro")) == "Este indicador tiene una sola serie, sin componentes."


def test_la_ficha_rechaza_lo_que_no_encuentra(carpeta):
    assert _rechazo(contrato.indicador("")) == "Diga qué indicador: su clave o su nombre."
    assert _rechazo(contrato.indicador("vnada")) == \
        "El Observatorio no tiene el indicador «vnada». Búsquelo por una palabra de su nombre."
    assert _rechazo(contrato.indicador("Tasa de empleo")) == (
        "Hay 2 indicadores que se llaman «Tasa de empleo»: vempleo1 (Economía de prueba) y vempleo2 (Otro estudio de prueba). "
        "Pida uno por su clave.")
    assert _rechazo(contrato.indicador("vempleo2")) == "«Tasa de empleo» no tiene datos."
    assert _rechazo(contrato.indicador("vanemia", territorio="Cusco")) == \
        "«Anemia en niñas y niños de 6 a 35 meses» no tiene datos de Cusco. Los tiene de: Perú y Ayacucho."
    # La fila del índice apunta a una serie que el tema no trae.
    assert _rechazo(contrato.indicador("vurbano", territorio="08")) == \
        "Los datos de «Hogares con internet» están incompletos: hay que generar de nuevo los datos del Observatorio."


def test_el_territorio_que_no_existe_se_rechaza_diciendo_hasta_donde_llega(carpeta):
    # Desde el 2026-12-02 sí hay provincias y distritos, pero solo en las variables que los
    # publican (datafw §8.49): el aviso ya no dice que no haya fuente, dice dónde la hay.
    assert _rechazo(contrato.indicador("vanemia", territorio="Villa Inventada")) == (
        "El Observatorio no tiene el territorio «Villa Inventada». "
        "Por provincia y distrito solo hay datos en las variables que los publican; "
        "las demás llegan hasta el departamento.")
    assert _rechazo(contrato.buscar_indicador("anemia", territorio="hua")) == \
        "Hay varios territorios con «hua»: Huancavelica y Huánuco. Diga cuál."


# ── el resumen ──────────────────────────────────────────────────────────────────────────────────────────────────────

def test_el_resumen_trae_las_destacadas_de_cada_tema_y_el_presupuesto(carpeta):
    r = asyncio.run(contrato.resumen())
    assert (r["generado"], r["variables"], r["indicadores"], r["estudios"], r["fuentes"]) == ("2026-11-10T08:00:00", 20, 23, 4, 3)
    assert (r["territorio"], r["territorio_nombre"], r["enlace"]) == ("00", "Perú", "/observatorio")
    salud, economia, fiscal = r["temas"]
    assert salud["titulo"] == "Salud" and salud["indicadores"] == 3
    assert [(d["clave"], d["valor_texto"], d["periodo"]) for d in salud["destacadas"]] == [
        ("vanemia", "40.1", "2025"), ("vagua", "88.0", "2025")]            # la que ya no existe se salta
    assert [d["clave"] for d in economia["destacadas"]] == ["vingreso"] and fiscal["destacadas"] == []
    p = r["presupuesto"]
    assert (p["anio"], p["corte"], p["fuente"]) == (2026, "2026-09-30", "Ministerio de Prueba, consulta inventada")
    assert p["niveles"]["todos"] == {"avance": 60.9, "pim": 286785.8, "dev": 500.0}
    assert p["departamentos"] == {"05": {"n": "Ayacucho", "avance": 54.0}, "08": {"n": "Cusco", "avance": 51.0}}
    assert p["enlace"] == avisos.RUTA_FISCAL


def test_el_resumen_de_un_territorio_y_sin_la_ejecucion(carpeta):
    (carpeta / "datos" / "tema-fiscal.json").unlink()
    r = asyncio.run(contrato.resumen("ayacucho"))
    assert (r["territorio"], r["territorio_nombre"], r["presupuesto"]) == ("05", "Ayacucho", None)
    anemia, agua = r["temas"][0]["destacadas"]
    assert (anemia["territorio"], anemia["valor"]) == ("05", 48.2)
    assert (agua["territorio"], agua["valor"]) == ("00", 88.0)             # no la tiene de Ayacucho: la del Perú


# ── el gráfico ──────────────────────────────────────────────────────────────────────────────────────────────────────

def test_el_grafico_es_un_png_de_la_serie(carpeta):
    pytest.importorskip("PIL")
    import io

    from PIL import Image
    for clave, componente in (("vanemia", ""), ("vingreso", ""), ("vpbi", "Minería")):
        png = asyncio.run(contrato.grafico(clave, componente=componente))
        assert png[:8] == b"\x89PNG\r\n\x1a\n"
        # La referencia APA entera al pie (2026-11-16): el ancho es fijo y el alto crece un renglón por cada uno de más.
        ancho, alto = Image.open(io.BytesIO(png)).size
        assert ancho == 1200 and alto >= 675 and (alto - 675) % 25 == 0


def test_sin_dos_puntos_no_hay_grafico_y_lo_que_no_existe_se_rechaza(carpeta):
    assert asyncio.run(contrato.grafico("vagua")) is None
    assert asyncio.run(contrato.grafico("vdesnutricion")) is None            # un solo punto con número
    assert "no tiene el indicador «vnada»" in _rechazo(contrato.grafico("vnada"))


def test_sin_pillow_el_grafico_es_none(carpeta, monkeypatch):
    import sys

    import qhawana
    monkeypatch.delattr(qhawana, "graficos", raising=False)
    monkeypatch.setitem(sys.modules, "qhawana.graficos", None)               # importarlo falla, como sin Pillow
    assert asyncio.run(contrato.grafico("vanemia")) is None


# ── el video ────────────────────────────────────────────────────────────────────────────────────────────────────────

def _video_falso(monkeypatch):
    """`qhawana/video.py` sin ffmpeg: anota cada video que arma y escribe un archivo en su lugar."""
    pytest.importorskip("PIL")
    from qhawana import video
    hechos = []

    def ensamblar(cuadros, destino, ejecutable, fps=video.FPS, limite=video.LIMITE_SEGUNDOS):
        hechos.append(destino)
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(b"mp4 falso")
        return destino
    monkeypatch.setattr(video, "ffmpeg", lambda: "ffmpeg-falso")
    monkeypatch.setattr(video, "ensamblar", ensamblar)
    return video, hechos


def test_el_video_se_guarda_en_los_avisos_con_cache_y_no_toca_los_datos(carpeta, monkeypatch):
    _video, hechos = _video_falso(monkeypatch)
    datos = {p.name: p.stat().st_mtime_ns for p in (carpeta / "datos").iterdir()}
    ruta = asyncio.run(contrato.video("vanemia"))
    assert Path(ruta).parent == carpeta / "avisos" / "videos" and Path(ruta).name.startswith("vanemia-00-serie-")
    assert asyncio.run(contrato.video("Anemia en niñas y niños de 6 a 35 meses")) == ruta and len(hechos) == 1
    assert {p.name: p.stat().st_mtime_ns for p in (carpeta / "datos").iterdir()} == datos


def test_sin_tres_puntos_o_sin_ffmpeg_no_hay_video_y_lo_que_no_existe_se_rechaza(carpeta, monkeypatch):
    video, hechos = _video_falso(monkeypatch)
    assert asyncio.run(contrato.video("vanemia", "Ayacucho")) is None               # dos puntos
    assert asyncio.run(contrato.video("vagua")) is None
    assert "no tiene el indicador «vnada»" in _rechazo(contrato.video("vnada"))
    monkeypatch.setattr(video, "ffmpeg", lambda: None)
    assert asyncio.run(contrato.video("vanemia")) is None
    assert hechos == [] and not (carpeta / "avisos").exists()


# ── leer los datos ──────────────────────────────────────────────────────────────────────────────────────────────────

def test_lee_tambien_los_gz(carpeta):
    for nombre in ("indice.json", "tema-salud.json"):
        ruta = carpeta / "datos" / nombre
        ruta.with_name(nombre + ".gz").write_bytes(gzip.compress(ruta.read_bytes()))
        ruta.unlink()
    assert asyncio.run(contrato.indicador("vanemia"))["valor"] == 40.1


def test_la_memoria_se_refresca_cuando_los_datos_cambian(carpeta):
    assert asyncio.run(contrato.temas())[0]["titulo"] == "Salud"
    datos = _datos()
    datos["indice.json"]["temas"][0]["n"] = "Salud y nutrición"
    datos["tema-salud.json"]["ind"]["est-salud"]["a00"]["c"][""].append(["2026", 39.25])
    _escribir(carpeta, "indice.json", datos["indice.json"])
    assert asyncio.run(contrato.indicador("vanemia"))["hasta"] == "2025"
    _escribir(carpeta, "tema-salud.json", datos["tema-salud.json"])
    assert asyncio.run(contrato.temas())[0]["titulo"] == "Salud y nutrición"
    assert asyncio.run(contrato.indicador("vanemia"))["hasta"] == "2026"


def test_en_memoria_quedan_el_indice_y_los_dos_ultimos_temas(carpeta):
    for clave in ("vanemia", "vingreso", "avance_todos"):
        asyncio.run(contrato.indicador(clave))
    assert sorted(Path(k).name for k in contrato._MEMORIA) == ["indice.json", "tema-economia.json", "tema-fiscal.json"]


def test_sin_carpeta_sin_indice_o_con_datos_rotos_se_dice(carpeta, monkeypatch):
    (carpeta / "datos" / "tema-salud.json").unlink()
    assert _rechazo(contrato.indicador("vanemia")) == \
        "Faltan los datos del tema «salud»: hay que generar de nuevo los datos del Observatorio."
    (carpeta / "datos" / "indice.json").write_text("{", encoding="utf-8")
    assert _rechazo(contrato.temas()) == "Los datos del Observatorio no se pueden leer (indice.json): hay que generarlos de nuevo."
    (carpeta / "datos" / "indice.json").unlink()
    assert _rechazo(contrato.resumen()) == "El Observatorio aún no tiene datos: falta generarlos (su índice no está)."
    monkeypatch.setattr(cfg.config, "qhawana_dir", "")
    assert _rechazo(contrato.buscar_indicador("anemia")) == (
        "El Observatorio no tiene configurada su carpeta de datos (QHAWANA_DIR). Avise a quien administra el sistema.")
