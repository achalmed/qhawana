"""tests/test_consolidados.py — lo que el Observatorio aporta al motor de consolidados del anfitrión (2026-11-10; fase 7 del plan de
los filtros): sus variables y sus indicadores por territorio, con la procedencia de datafw, el faltante como None (nunca se
rellena) y la misma cifra que muestra la web. Sobre los datos inventados de test_contrato.py y con el motor puro de Tiqsi."""
import asyncio

import pytest
from tiqsi import consolidados as motor
from tiqsi.consolidados import Fuente

from qhawana import consolidados, contrato
from test_contrato import _datos, carpeta  # noqa: F401 — la carpeta inventada es un fixture

INDICE = _datos()["indice.json"]


def _por_id(filas):
    return {f["_id"]: f for f in filas}


def test_las_dos_fuentes_estan_bien_declaradas_y_entran_por_el_contrato(carpeta):
    for f in consolidados.FUENTES:
        assert f.errores() == []
    lista = asyncio.run(contrato.OBSERVATORIO_V1.fuentes())
    assert [d["clave"] for d in lista] == ["observatorio_variables", "observatorio_indicadores", "observatorio_series"]
    assert all(d["modulo"] == "observatorio" for d in lista)
    # El anfitrión las lee con Fuente.desde_dict (servicios/consolidados.py de Qillqa): ida y vuelta sin pérdida.
    assert [Fuente.desde_dict(d) for d in lista] == list(consolidados.FUENTES)


def test_cada_variable_con_su_ficha_su_periodo_sus_territorios_y_su_procedencia():
    v = _por_id(consolidados.filas_variables(INDICE))
    anemia = v["vanemia"]
    assert anemia["nombre"] == "Anemia en niñas y niños de 6 a 35 meses"
    assert (anemia["tema"], anemia["unidad"], anemia["fuente"], anemia["frecuencia"]) == ("Salud", "%", "Instituto de Prueba", "Anual")
    assert (anemia["paquete"], anemia["version"]) == ("Salud infantil de prueba", "v2")
    assert anemia["territorios"] == ["Perú", "Ayacucho"] and anemia["n_territorios"] == 2
    assert (anemia["valor_peru"], anemia["periodo_peru"]) == (40.1, "2025")
    assert anemia["_procedencia"] == "datafw: est-salud@v2 · Instituto de Prueba"
    assert anemia["_enlace"] == "/observatorio?vista=variable&v=vanemia&t=00"
    # La cifra «del Perú» sigue la regla de la web: sin dato nacional, el corte urbano.
    assert v["vurbano"]["valor_peru"] == 61.5
    # Lo que el índice no trae es None (faltante), no un texto vacío ni un cero.
    assert v["vdesnutricion"]["frecuencia"] is None
    assert v["vempleo2"]["valor_peru"] is None and v["vempleo2"]["n_territorios"] == 0
    assert v["vempleo2"]["version"] is None and v["vempleo2"]["paquete"] == "Otro estudio de prueba"


def test_cada_indicador_es_una_variable_en_un_territorio():
    filas = consolidados.filas_indicadores(INDICE)
    assert len(filas) == sum(len(v["r"]) for v in INDICE["variables"])
    assert len(_por_id(filas)) == len(filas), "el id de cada indicador es único"
    i = _por_id(filas)
    ay = i["vanemia:05"]
    assert (ay["territorio"], ay["nivel"], ay["departamento"], ay["valor"], ay["periodo"], ay["anio"]) == ("Ayacucho", "Departamento", "Ayacucho", 48.2, "2025", 2025)
    assert ay["_enlace"] == "/observatorio?vista=variable&v=vanemia&t=05,00"
    peru = i["vanemia:00"]
    assert (peru["nivel"], peru["departamento"]) == ("País", None)
    urbano = i["vurbano:x-peru-urbano"]
    assert (urbano["territorio"], urbano["nivel"]) == ("Perú urbano", "Área")
    # «2026, al 30 set.» es del año 2026.
    assert i["avance_todos:05"]["anio"] == 2026


def test_el_motor_filtra_cuenta_y_cruza_las_filas_del_observatorio(carpeta):
    filas = asyncio.run(contrato.OBSERVATORIO_V1.consolidado("observatorio_indicadores", []))
    f = consolidados.FUENTE_INDICADORES
    r = motor.ejecutar(f, filas, {"fuente": f.clave, "columnas": ["nombre", "territorio", "valor", "tema", "departamento"],
                                  "facetas": {"departamento": {"valores": ["Ayacucho", "Cusco"]}},
                                  "cruce": {"filas": "departamento", "columnas": "tema"}})
    assert r["errores"] == []
    assert r["total"] == sum(1 for x in filas if x["departamento"] in ("Ayacucho", "Cusco"))
    # Los conteos del panel aplican los demás filtros y no el propio: el departamento sigue ofreciendo (sin dato) para el Perú.
    opciones = {o["valor"]: o["cuenta"] for o in r["conteos"]["facetas"]["departamento"]["opciones"]}
    assert opciones["Ayacucho"] == sum(1 for x in filas if x["departamento"] == "Ayacucho")
    assert opciones[""] == sum(1 for x in filas if x["departamento"] is None)
    # Las procedencias viajan con cada fila.
    assert all(p.startswith("datafw: ") for p in r["procedencias"])


def test_una_fuente_que_no_es_del_observatorio_se_rechaza(carpeta):
    with pytest.raises(ValueError, match="no tiene la fuente"):
        asyncio.run(contrato.consolidado("recibidos", []))


def test_el_consolidado_no_escribe_nada(carpeta):
    def foto():
        return {p.name: (p.stat().st_mtime_ns, p.stat().st_size) for p in carpeta.rglob("*")}

    antes = foto()
    for f in consolidados.FUENTES:
        asyncio.run(contrato.consolidado(f.clave, []))
    assert foto() == antes


def test_el_expediente_por_departamento_trae_sus_cifras():
    """Los indicadores declaran el enlace «departamento» (2026-11-12, auditoría de integraciones de Qillqa, pendiente 12):
    el expediente de Ayacucho trae sus cifras, escriba quien escriba «AYACUCHO» o «Ayacucho»."""
    from tiqsi import consolidados as motor

    from qhawana import consolidados as c

    f = c.FUENTE_INDICADORES
    assert not f.errores() and f.enlaces == {"departamento": "departamento"}
    filas = [{"_id": "a", "departamento": "Ayacucho"}, {"_id": "b", "departamento": "Cusco"}, {"_id": "c", "departamento": None}]
    assert [x["_id"] for x in motor.filtrar(filas, [motor.filtro_de_enlace(f, "departamento", "AYACUCHO")], f)] == ["a"]


# ── las series año por año (2026-11-18) ──────────────────────────────────────────────────────────────────────────────

TEMAS = {k[len("tema-"):-len(".json")]: v for k, v in _datos().items() if k.startswith("tema-")}


def _leer_tema(clave):
    if clave not in TEMAS:
        raise ValueError(f"falta {clave}")
    return TEMAS[clave]


def test_sin_filtros_las_series_son_solo_del_peru_y_cada_cifra_es_una_fila():
    filas = consolidados.filas_series(INDICE, _leer_tema)
    assert filas and {f["territorio_clave"] for f in filas} == {"00"}
    assert len(_por_id(filas)) == len(filas), "el id de cada cifra es único"
    anemia = [f for f in filas if f["clave"] == "vanemia"]
    assert [(f["periodo"], f["valor"], f["anio"]) for f in anemia] == [("2023", 43.6, 2023), ("2024", 43.1, 2024), ("2025", 40.1, 2025)]
    assert anemia[0]["estudio"] == "est-salud" and anemia[0]["_procedencia"] == "datafw: est-salud@v2 · Instituto de Prueba"
    # Lo que no es número se publica como faltante (None), nunca como cero.
    d = {f["periodo"]: f["valor"] for f in filas if f["clave"] == "vdesnutricion"}
    assert d == {"2024": 12.0, "2025": None, "2026": None}


def test_un_filtro_de_territorio_o_de_variable_abre_los_demas_territorios():
    ay = consolidados.filas_series(INDICE, _leer_tema, [{"campo": "departamento", "op": "igual", "valor": "Ayacucho"}])
    assert {f["territorio"] for f in ay} == {"Ayacucho"}
    assert [f["valor"] for f in ay if f["clave"] == "vanemia"] == [50.0, 48.2]
    una = consolidados.filas_series(INDICE, _leer_tema, [{"campo": "clave", "op": "igual", "valor": "vanemia"}])
    assert {f["territorio_clave"] for f in una} == {"00", "05"}


def test_los_componentes_de_una_serie_van_aparte():
    filas = consolidados.filas_series(INDICE, _leer_tema, [{"campo": "clave", "op": "en", "valor": ["vpbi"]}])
    assert {f["componente"] for f in filas} >= {"Agro"}


def test_un_tema_que_falta_no_rompe_y_el_motor_ordena_los_periodos():
    assert consolidados.filas_series(INDICE, lambda t: (_ for _ in ()).throw(ValueError("no"))) == []
    filas = consolidados.filas_series(INDICE, _leer_tema, [{"campo": "clave", "op": "igual", "valor": "vanemia"}])
    r = motor.ejecutar(consolidados.FUENTE_SERIES, filas, {"filtros": [{"campo": "territorio_clave", "op": "igual", "valor": "00"}],
                                                          "agrupar": {"campo": "periodo", "sumar": ["valor"]}})
    assert [(g["valor"], g["sumas"]["valor"]) for g in r["grupos"]["items"]] == [("2023", 43.6), ("2024", 43.1), ("2025", 40.1)]


def test_las_series_entran_por_el_contrato(carpeta):
    filas = asyncio.run(contrato.OBSERVATORIO_V1.consolidado("observatorio_series", [{"campo": "clave", "op": "igual", "valor": "vanemia"}]))
    assert {f["territorio_clave"] for f in filas} == {"00", "05"}


def test_la_variable_se_elige_de_la_lista_y_las_series_avanzan_solas():
    """2026-11-19: la clave de la variable se elige del catálogo de variables (sin escribir su nombre) y las series declaran
    variable, territorio y componente, para «el último disponible» de cada una."""
    from qhawana import consolidados as c

    for f in (c.FUENTE_SERIES, c.FUENTE_INDICADORES):
        campo = f.campo("clave")
        assert campo.catalogo == c.FUENTE_VARIABLES.clave and campo.etiqueta_filtro == "Variable"
        assert c.FUENTE_VARIABLES.campo(campo.catalogo_valor) and c.FUENTE_VARIABLES.campo(campo.catalogo_etiqueta)
        assert c.FUENTE_VARIABLES.campo(campo.catalogo_grupo)
    assert c.FUENTE_SERIES.series == ("clave", "territorio_clave", "componente") and c.FUENTE_SERIES.periodo == "periodo"
    assert "nivel" in c.FUENTE_SERIES.facetas and not c.FUENTE_SERIES.errores()
