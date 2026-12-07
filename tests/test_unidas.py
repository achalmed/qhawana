"""tests/test_unidas.py — la misma serie de varios paquetes es una variable (datafw §8.33): cada territorio se lee y se cita de su
paquete, y lo guardado con una clave o un nombre de antes (un indicador, un territorio, un tema, un filtro, una pieza) sigue
encontrando su dato."""
import asyncio
import json
import tomllib

import pytest
from tiqsi import consolidados as motor

from qhawana import avisos, consolidados, contrato
from qhawana import piezas_catalogo as pc


def _datos():
    serie = lambda a, b: {"c": {"": [["2022", a - 1], ["2023", a], ["2024", b]]}, "m": {"fuente": 0}}  # noqa: E731
    indice = {
        "generado": "2026-11-23",
        "temas": [{"k": "fiscal", "n": "Vivienda y servicios", "antes": ["Territorio y servicios"], "dest": []}],
        "territorios": [{"k": "00", "n": "Perú", "g": "pais"}, {"k": "05", "n": "Ayacucho", "g": "departamento"},
                        {"k": "x-urbano", "n": "Perú urbano", "g": "area", "alias": [{"k": "x-urbana", "n": "Urbana"}]}],
        "estudios": {"regional": {"titulo": "Regional", "version": "v1", "fecha": "2025-01-01"},
                     "historico": {"titulo": "Histórico", "version": "v9", "fecha": "2026-01-01"}},
        "variables": [{"k": "va", "n": "Gasto devengado", "u": "S/", "t": "fiscal", "e": "regional", "i": "MEF", "d": 1, "f": "anual", "nat": "flujo",
                       "r": [["00", "z", "2024", 5.0, [1.0, 5.0], "historico"], ["05", "y", "2024", 2.0, []], ["x-urbano", "u", "2024", 3.0, []]],
                       "tambien": [{"k": "vb", "e": "historico", "n": "Devengado", "u": "soles", "t": "fiscal", "i": "MEF", "r": [["00", "z"]]}]}],
        "resumen": {}, "fuentes": [],
    }
    tema = {"textos": ["MEF. Serie"], "ind": {"historico": {"z": serie(1.0, 5.0)}, "regional": {"y": serie(1.0, 2.0), "u": serie(2.0, 3.0)}}}
    return indice, tema


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    indice, tema = _datos()
    (tmp_path / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    (tmp_path / "tema-fiscal.json").write_text(json.dumps(tema), encoding="utf-8")
    monkeypatch.setattr(contrato.cfg, "carpeta_datos", lambda: tmp_path)
    return tmp_path


def test_la_ficha_lee_y_cita_el_paquete_de_cada_territorio(carpeta):
    peru = asyncio.run(contrato.indicador("va"))
    assert [p["valor"] for p in peru["serie"]] == [0.0, 1.0, 5.0] and peru["estudio"]["clave"] == "historico" and peru["estudio"]["version"] == "v9"
    assert asyncio.run(contrato.indicador("va", "05"))["estudio"]["clave"] == "regional"


def test_una_clave_o_un_nombre_de_antes_da_con_su_indicador(carpeta):
    for pedido in ("vb", "Devengado", "va", "gasto devengado"):
        assert asyncio.run(contrato.indicador(pedido))["clave"] == "va"
    for t in ("x-urbana", "Urbana", "Perú urbano"):
        assert asyncio.run(contrato.indicador("va", t))["territorio"] == "x-urbano"
    for t in ("Territorio y servicios", "Vivienda y servicios", "fiscal"):
        assert asyncio.run(contrato.buscar_indicador("gasto", tema=t))["total"] == 1


def test_un_consolidado_guardado_sigue_encontrando_su_dato():
    indice, tema = _datos()
    for fuente, n in ((consolidados.FUENTE_VARIABLES, 1), (consolidados.FUENTE_INDICADORES, 3), (consolidados.FUENTE_SERIES, 9)):
        todas = {c.clave for c in fuente.campos}
        suyas = {"observatorio_variables": 1, "observatorio_indicadores": 1, "observatorio_series": 3}[fuente.clave]
        for campo, valor in (("clave", "vb"), ("nombre", "Devengado")):        # la publicación, con sus territorios: solo el Perú
            filtros = [{"campo": campo, "op": "igual", "valor": valor}]
            filas = motor.filtrar(consolidados.filas(fuente.clave, indice, lambda _t: tema, filtros), filtros, fuente)
            assert len(filas) == suyas and {f["nombre"] for f in filas} == {"Devengado"}, (fuente.clave, campo)
        for campo, valor in (("unidad", "soles"), ("paquete", "Histórico"),
                             ("tema", "Territorio y servicios"), ("nombre", "Gasto devengado"), ("tema", "Vivienda y servicios")):
            assert campo in todas
            filtros = [{"campo": campo, "op": "igual", "valor": valor}]
            filas = consolidados.filas(fuente.clave, indice, lambda _t: tema, filtros)
            assert len(motor.filtrar(filas, filtros, fuente)) == n, (fuente.clave, campo, valor)
    filtros = [{"campo": "territorio", "op": "en", "valor": ["Urbana"]}]
    assert len(motor.filtrar(consolidados.filas_indicadores(indice, filtros), filtros, consolidados.FUENTE_INDICADORES)) == 1
    # sin filtros, cada medida una sola vez y con su nombre de hoy; «no es» no trae lo de antes
    assert [f["nombre"] for f in consolidados.filas_variables(indice)] == ["Gasto devengado"]
    no = [{"campo": "nombre", "op": "distinto", "valor": "Gasto devengado"}]
    assert motor.filtrar(consolidados.filas_variables(indice, no), no, consolidados.FUENTE_VARIABLES) == []
    # la procedencia es la de la fila
    p = {f["territorio_clave"]: f["_procedencia"] for f in consolidados.filas_indicadores(indice)}
    assert p["00"] == "datafw: historico@v9 · MEF" and p["05"] == "datafw: regional@v1 · MEF"


def _con_una_suelta():
    """La fila de Ayacucho, publicada además aparte y en un solo año."""
    indice, tema = _datos()
    indice["variables"][0]["tambien"].append({"k": "vs", "e": "regional", "n": "Gasto, 2023 — departamento de Ayacucho", "u": "S/", "t": "fiscal",
                                              "i": "MEF", "per": ["2023", "2023"], "p": "2023", "r": [["05", "s"]]})
    return indice, tema


def test_la_clave_de_una_cifra_de_un_territorio_da_ese_territorio(tmp_path, monkeypatch):
    indice, tema = _con_una_suelta()
    (tmp_path / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    (tmp_path / "tema-fiscal.json").write_text(json.dumps(tema), encoding="utf-8")
    monkeypatch.setattr(contrato.cfg, "carpeta_datos", lambda: tmp_path)
    for pedido in ("vs", "Gasto, 2023 — departamento de Ayacucho"):
        assert asyncio.run(contrato.indicador(pedido))["territorio"] == "05"
    assert asyncio.run(contrato.indicador("vs", "00"))["territorio"] == "00" and asyncio.run(contrato.indicador("va"))["territorio"] == "00"
    filtros = [{"campo": "clave", "op": "en", "valor": ["vs", "vb"]}]
    filas = motor.filtrar(consolidados.filas_indicadores(indice, filtros), filtros, consolidados.FUENTE_INDICADORES)
    assert [(f["clave"], f["territorio_clave"]) for f in filas] == [("vb", "00"), ("vs", "05")]


def test_la_pieza_de_una_cifra_unida_sigue_con_su_cifra(tmp_path):
    indice, tema = _con_una_suelta()
    datos, destino = tmp_path / "datos", tmp_path / "piezas"
    (destino / "fiscal" / "gasto-ayacucho").mkdir(parents=True)
    (destino / "fiscal" / "gasto-ayacucho" / "pieza.toml").write_text('[general]\nvariable = "vs"\n', encoding="utf-8")
    datos.mkdir()
    (datos / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    (datos / "tema-fiscal.json").write_text(json.dumps(tema), encoding="utf-8")
    r = pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None)
    cifras = json.loads((destino / "fiscal" / "gasto-ayacucho" / "datos.json").read_text(encoding="utf-8"))
    assert cifras["dato"]["valor"] == 1.0 and cifras["dato"]["periodo"] == "2023" and r["piezas"] == 2    # la suya y la de la variable


def test_la_consulta_entiende_la_ciudad():
    ts = [{"k": "05", "n": "Ayacucho", "g": "departamento"}, {"k": "c-ayacucho", "n": "Ayacucho (ciudad)", "g": "ciudad"},
          {"k": "c-abancay", "n": "Abancay (ciudad)", "g": "ciudad"}]
    for q, k in (("desempleo Abancay", "c-abancay"), ("desempleo en la ciudad de Ayacucho", "c-ayacucho"), ("desempleo ayacucho", "05")):
        palabras, t = contrato.leer_consulta(q, ts)
        assert (t["k"], palabras) == (k, ["desempleo"])


def test_los_avisos_hallan_su_serie_aunque_otra_la_encabece():
    indice, tema = _datos()
    v = indice["variables"][0]
    v["tambien"].append({"k": "vc", "e": avisos.ESTUDIO, "n": "Gasto devengado, todos", "r": []})
    assert avisos._variable(indice, "Gasto devengado, todos") is v
    assert avisos._curva(avisos._ind(tema, v, "00"))[-1] == (2024, 5.0)


def test_la_pieza_de_una_publicacion_unida_sigue_al_dia_y_no_nace_otra(tmp_path):
    indice, tema = _datos()
    datos, destino = tmp_path / "datos", tmp_path / "piezas"
    datos.mkdir()
    antes = json.loads(json.dumps(indice))
    v = antes["variables"][0]
    vb = {**v, "k": "vb", "n": "Devengado", "e": "historico", "r": [v["r"][0][:5]]}
    antes["variables"] = [{**v, "r": v["r"][1:]} | {"tambien": []}, vb]
    (datos / "tema-fiscal.json").write_text(json.dumps(tema), encoding="utf-8")
    (datos / "indice.json").write_text(json.dumps(antes), encoding="utf-8")
    pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None)
    (vieja,) = [t for t in destino.glob("*/*/pieza.toml") if 'variable = "vb"' in t.read_text(encoding="utf-8")]
    (datos / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    r = pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None)
    gen = tomllib.loads(vieja.read_text(encoding="utf-8"))["general"]
    assert gen["variable"] == "vb" and gen["titulo"] == "Devengado" and not r["fallidas"]
    assert json.loads((vieja.parent / "datos.json").read_text(encoding="utf-8"))["nacional"]["puntos"][-1] == ["2024", 5.0]
    # sin una pieza propia, la publicación unida no estrena ninguna: solo la variable
    r2 = pc.catalogo(datos, tmp_path / "otra", aplicar=True, avisar=lambda _t: None)
    assert r2["piezas"] == 1


def test_se_halla_por_el_nombre_de_una_publicacion_unida():
    v = {"n": "Tasa de desempleo, anual", "r": [["00", "d"]], "tambien": [{"n": "Tasa de desempleo abierto, Perú"}]}
    assert contrato.puntaje(v, ["desempleo", "abierto"]) > 0
    propio = {**v, "n": "Desempleo abierto", "tambien": []}
    assert contrato.puntaje(propio, ["desempleo", "abierto"]) > contrato.puntaje(v, ["desempleo", "abierto"])   # el suyo vale más
    assert contrato.puntaje(v, ["abierto", "anual"]) == 0                                          # un nombre a la vez
    assert contrato.puntaje({**v, "tambien": []}, ["abierto"]) == 0
