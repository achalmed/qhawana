"""tests/test_piezas.py — las piezas del Observatorio (`qhawana/piezas.py`): lo que falta, los campos entre llaves, los
envíos con su entidad, `revisar` (al día, notas de proceso) y el armado de los gráficos y los textos, sin ffmpeg."""
import json
from pathlib import Path

import pytest

from qhawana import piezas

TOML = '''
[general]
clave = "prueba"
resaltar = "Beta"
decimales = 1
escenas = ["barras", "lista"]

[colores]
referencia = "#3F3F46"

[fuente]
texto = "Instituto. (2026). _Encuesta_ [Conjunto de datos]."

[barras]
tipo = "barras"
titulo = "Las barras"
subtitulo = "jóvenes: {jov_a}"
[barras.grupos]
jov = { nombre = "Jóvenes", color = "#2F5DA8" }
adu = { nombre = "Adultos", color = "#3F3F46" }
[barras.nombres]
a = "Categoría A"
b = "Categoría B"

[lista]
tipo = "ranking"
titulo = "El ranking"
subtitulo = "Total: {total_ref}"
[lista.nombres]
"Gamma larga" = "Gamma"

[cierre]
grande = "{resaltado}: {resaltado_valor}"

[tiempos]
inicio = 0.04
barras_crece = 0.04
barras_quieto = 0.04
cambio_de_escena = 0.04
lista_crece = 0.04
lista_quieto = 0.04
cierre = 0.04

[mensajes]
gif = "Jóvenes {jov_a} · {resaltado} puesto {resaltado_puesto} de {total}; suben: {suben}"
barras = "Las barras"
lista = "El ranking"

[archivos]
gif = "prueba.mp4"
barras = "prueba-barras.png"
lista = "prueba-lista.png"
'''

DATOS = {
    "barras": {"tipo": "barras", "categorias": ["a", "b"], "grupos": ["jov", "adu"],
               "valores": {"a": {"jov": 10.28, "adu": 7.85}, "b": {"jov": 20.93, "adu": 15.44}}},
    "lista": {"tipo": "ranking", "referencia": {"clave": "total_ref", "nombre": "Total", "valor": 21.0, "antes": 20.0,
                                                "fuera_del_margen": True},
              "filas": [{"nombre": "Alfa", "valor": 18.0, "antes": 18.5, "fuera_del_margen": False},
                        {"nombre": "Beta", "valor": 25.0, "antes": 20.0, "fuera_del_margen": True},
                        {"nombre": "Gamma larga", "valor": 12.0, "antes": 15.0, "fuera_del_margen": True}]},
}


@pytest.fixture
def pieza(tmp_path: Path) -> Path:
    (tmp_path / "pieza.toml").write_text(TOML, encoding="utf-8")
    (tmp_path / "datos.json").write_text(json.dumps(DATOS), encoding="utf-8")
    return tmp_path


def test_campos_de_barras_y_ranking(pieza):
    ajustes, cifras = piezas.cargar(pieza)
    assert piezas.faltas(ajustes, cifras) == []
    c = piezas.campos(ajustes, cifras)
    assert c["jov_a"] == "10.3" and c["adu_b"] == "15.4"
    assert c["total_ref"] == "21.0 %" and c["total_ref_margen"] == "fuera"
    assert (c["resaltado"], c["resaltado_puesto"], c["total"]) == ("Beta", 1, 3)
    assert c["mas_bajo"] == "Gamma"                      # el nombre corto de pieza.toml
    assert c["suben"] == "Beta (+5.0 pp)" and c["bajan"] == "Gamma (−3.0 pp)"


def test_faltas_dice_donde(pieza):
    ajustes, cifras = piezas.cargar(pieza)
    del ajustes["mensajes"]["lista"]
    cifras["barras"]["tipo"] = "ranking"
    f = piezas.faltas(ajustes, cifras)
    assert any("[mensajes] lista" in x for x in f) and any("«barras» es de tipo «ranking»" in x for x in f)


def test_una_llave_que_no_es_campo(pieza):
    with pytest.raises(piezas.ErrorPieza, match=r"\[mensajes\] gif: pide \{no_existe\}"):
        piezas.rellenar("{no_existe}", {"a": 1}, "[mensajes] gif")


def test_resaltado_que_no_esta(pieza):
    ajustes, cifras = piezas.cargar(pieza)
    ajustes["general"]["resaltar"] = "Omega"
    with pytest.raises(piezas.ErrorPieza, match="Omega"):
        piezas.campos(ajustes, cifras)


def test_envios_en_orden_con_su_entidad(pieza):
    lista = piezas.envios(pieza)
    assert [e["clave"] for e in lista] == ["gif", "barras", "lista"]
    assert lista[0]["entidad"] == "observatorio:prueba-gif" and lista[0]["tipo"] == "video"
    assert lista[1]["texto_archivo"].name == "prueba-barras.txt"


def test_armar_sin_gif_y_revisar(pieza):
    escritos = piezas.armar(pieza, sin_gif=True, avisar=lambda _t: None)
    nombres = {p.name for p in escritos}
    assert {"prueba-barras.png", "prueba-lista.png", "prueba.txt", "prueba-barras.txt"} <= nombres
    texto = (pieza / "pieza" / "prueba.txt").read_text(encoding="utf-8")
    assert texto.startswith("Jóvenes 10.3 · Beta puesto 1 de 3") and "🏛️ *Fuente*\nInstituto." in texto
    inf = piezas.revisar(pieza)
    assert inf["faltas"] == [] and not inf["armada"]          # el MP4 no se armó
    assert [e["al_dia"] for e in inf["envios"]] == [False, True, True]


def test_revisar_avisa_las_notas_de_proceso(pieza):
    (pieza / "pieza.toml").write_text(TOML.replace('lista = "El ranking"', 'lista = "Cálculo propio con la EPEN"'),
                                      encoding="utf-8")
    inf = piezas.revisar(pieza)
    assert any("Cálculo propio" in a for a in inf["avisos"])


def test_revisar_no_lanza_sin_archivos(tmp_path):
    inf = piezas.revisar(tmp_path)
    assert inf["faltas"] and inf["envios"] == []


def test_los_cuadros_del_gif(pieza):
    ajustes, cifras = piezas.cargar(pieza)
    c = piezas.campos(ajustes, cifras)
    cuadros = list(piezas.cuadros(ajustes, cifras, c))
    # inicio 1 + (crece 1 + quieto 1) × 2 escenas + fundido 1 + fundido del cierre 12 + cierre 1
    assert len(cuadros) == 1 + 2 * 2 + 1 + 12 + 1
    assert cuadros[0].size == (1280, 720)


# ── el formulario (2026-11-23): serie, ranking sin referencia, plantilla, escenas y escritura de pieza.toml ──────────

SERIE = {"tipo": "serie", "unidad": "%", "puntos": [["2019", 20.0], ["2020", 25.5], ["2021", 22.0], ["2022", 21.0]]}


def test_pieza_nueva_con_serie_y_ranking_sin_referencia(tmp_path):
    import subprocess
    import sys as _sys
    carpeta = tmp_path / "nueva"
    py = [_sys.executable, "-m", "qhawana.piezas"]
    assert subprocess.run(py + ["nueva", str(carpeta), "--clave", "prueba-nueva"], capture_output=True).returncode == 0
    datos = {"_": "prueba", "linea": SERIE,
             "lista": {"tipo": "ranking", "filas": [{"nombre": "A", "valor": 3.0, "antes": 2.0},
                                                    {"nombre": "B", "valor": 5.0, "antes": 6.0}]}}
    (carpeta / "datos.json").write_text(json.dumps(datos), encoding="utf-8")
    for nombre, tipo in (("linea", "serie"), ("lista", "ranking")):
        r = subprocess.run(py + ["escena", str(carpeta), "--nombre", nombre, "--tipo", tipo, "--titulo", f"Título {nombre}"],
                           capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
    ajustes, cifras = piezas.cargar(carpeta)
    ajustes["fuente"]["texto"] = "Instituto. (2026). _Encuesta_ [Conjunto de datos]."
    ajustes["mensajes"]["gif"] = "Último: {ultimo} ({ultimo_periodo}), {variacion} desde {primero_periodo}; alto {mas_alto}"
    piezas.guardar(carpeta, ajustes)
    assert piezas.faltas(*piezas.cargar(carpeta)) == []
    c = piezas.campos(*piezas.cargar(carpeta))
    assert (c["ultimo"], c["primero_periodo"], c["variacion"], c["maximo_periodo"]) == ("21.0 %", "2019", "+1.0", "2020")
    assert c["suben"] == "ninguno"                         # sin margen conocido, nadie «sale del margen»
    escritos = piezas.armar(carpeta, sin_gif=True, avisar=lambda _t: None)
    assert {"prueba-nueva-linea.png", "prueba-nueva-lista.png"} <= {p.name for p in escritos}
    assert (carpeta / "pieza" / "prueba-nueva.txt").read_text(encoding="utf-8").startswith("Último: 21.0 % (2022), +1.0")


def test_escribir_toml_ida_y_vuelta(pieza):
    import tomllib
    ajustes, _ = piezas.cargar(pieza)
    ajustes["mensajes"]["gif"] = 'Con "comillas", \\ barra y """ triples\ny dos líneas'
    texto = piezas.escribir_toml(ajustes)
    assert tomllib.loads(texto) == ajustes and texto.startswith("# pieza.toml")


def test_el_formulario_convierte_los_numeros(pieza):
    ajustes, _ = piezas.cargar(pieza)
    ajustes["general"]["decimales"] = "2"
    ajustes["tiempos"]["inicio"] = "1,5".replace(",", ".")
    piezas.guardar(pieza, ajustes)
    a, _ = piezas.cargar(pieza)
    assert a["general"]["decimales"] == 2 and a["tiempos"]["inicio"] == 1.5


def test_agregar_y_quitar_escena(pieza):
    ajustes, cifras = piezas.cargar(pieza)
    with pytest.raises(piezas.ErrorPieza):
        piezas.agregar_escena(ajustes, "General", "serie")
    piezas.agregar_escena(ajustes, "otra", "barras", "Otra", cifras={"otra": {"grupos": ["x", "y"], "categorias": ["c"]}})
    assert ajustes["general"]["escenas"][-1] == "otra" and ajustes["otra"]["grupos"]["y"]["color"] == piezas.PALETA[1]
    assert ajustes["archivos"]["otra"] == "prueba-otra.png" and ajustes["tiempos"]["otra_crece"] == 2.6
    piezas.quitar_escena(ajustes, "otra")
    assert "otra" not in ajustes and "otra" not in ajustes["archivos"]


def test_el_esquema_cubre_cada_tipo():
    e = piezas.esquema()
    assert {t["clave"] for t in e["tipos"]} == set(piezas.TIPOS) and all(t in e["escena"] for t in piezas.TIPOS)
    assert all(c["ruta"] and c["etiqueta"] for s in e["secciones"] for c in s["campos"])


# ── los tipos que pide la variable (2026-11-23, datafw decisiones §8.24): columnas, varias líneas, cifra, ranking con signo ──

def _pieza_de(tmp_path: Path, escenas: dict) -> Path:
    a = piezas.plantilla("tipos")
    a["fuente"]["texto"] = "Instituto. (2026). _Encuesta_ [Conjunto de datos]."
    a["tiempos"].update({"inicio": 0.04, "cambio_de_escena": 0.04, "cierre": 0.04})
    for e, d in escenas.items():
        piezas.agregar_escena(a, e, d["tipo"], f"Título {e}", escenas)
        a["tiempos"].update({f"{e}_crece": 0.08, f"{e}_quieto": 0.04})
    (tmp_path / "datos.json").write_text(json.dumps({"_": "prueba", **escenas}), encoding="utf-8")
    piezas.guardar(tmp_path, a)
    return tmp_path


def test_los_tipos_nuevos_se_arman(tmp_path):
    escenas = {
        "montos": {"tipo": "columnas", "unidad": "millones de S/", "puntos": [["2022", 900.0], ["2023", 1000.0], ["2024", 1250.0]]},
        "paises": {"tipo": "lineas", "unidad": "%", "resaltar": "Perú", "periodos": ["2020", "2021", "2022"], "posiciones": [2020, 2021, 2022],
                   "series": [{"nombre": "Perú", "puntos": [["2020", 10.0], ["2021", 12.0], ["2022", 11.0]]},
                              {"nombre": "Chile", "puntos": [["2020", 8.0], ["2022", 9.5]]}]},
        "dato": {"tipo": "cifra", "unidad": "%", "valor": -24.9, "periodo": "ene-jul 2026", "antes": 3.0},
        "signo": {"tipo": "ranking", "unidad": "porcentaje", "filas": [{"nombre": "A", "valor": 12.0}, {"nombre": "B", "valor": -30.0}]},
    }
    carpeta = _pieza_de(tmp_path, escenas)
    a, d = piezas.cargar(carpeta)
    assert piezas.faltas(a, d) == []
    c = piezas.campos(a, d)
    assert (c["ultimo"], c["anterior_periodo"], c["variacion_pct"]) == ("1,250.0", "2023", "+38.9 %")
    assert (c["paises_resaltada"], c["paises_resaltada_puesto"], c["paises_mas_bajo"]) == ("Perú", 1, "Chile")
    assert c["dato_valor"] == "−24.9 %" and c["signo_mas_bajo_valor"] == "−30.0 %"   # el signo menos y «porcentaje» como %
    escritos = piezas.armar(carpeta, sin_gif=True, avisar=lambda _t: None)
    assert {f"tipos-{e}.png" for e in escenas} <= {p.name for p in escritos}
    assert len(list(piezas.cuadros(a, d, c))) > 4 * 2


def test_el_cambio_segun_la_unidad():
    assert piezas.cambio_texto(12.0, 10.0, "% de hogares", 1) == "+2.0 pp"
    assert piezas.cambio_texto(1100.0, 1000.0, "millones de S/", 1, "porcentaje") == "+10.0 %"
    assert piezas.cambio_texto(5.0, 7.5, "años", 1) == "−2.5"
    assert piezas.cambio_texto(3.0, 0.0, "denuncias", 0, "porcentaje") == "+3"     # sobre cero, la diferencia


# ── el tramo de periodos (desde, hasta; Edison, 2026-11-23) ─────────────────────────────────────────────────────────

def test_desde_y_hasta_recortan_el_grafico_y_las_cifras(tmp_path):
    escenas = {
        "anual": {"tipo": "serie", "unidad": "%", "periodo": "2018–2024", "posiciones": list(range(2018, 2025)),
                  "puntos": [[str(a), float(a - 2000)] for a in range(2018, 2025)]},
        "mensual": {"tipo": "columnas", "unidad": "millones de S/", "puntos": [["2023-11", 1.0], ["2023-12", 2.0], ["2024-01", 3.0],
                                                                                   ["2024-02", 4.0]]},
        "paises": {"tipo": "lineas", "unidad": "%", "periodos": ["2020", "2021", "2022"], "posiciones": [2020, 2021, 2022],
                   "series": [{"nombre": "Perú", "puntos": [["2020", 10.0], ["2021", 12.0], ["2022", 11.0]]},
                              {"nombre": "Chile", "puntos": [["2020", 8.0], ["2022", 9.5]]}]},
    }
    carpeta = _pieza_de(tmp_path, escenas)
    a, d = piezas.cargar(carpeta)
    a["anual"].update({"desde": "2020", "hasta": "2022"})
    a["mensual"]["desde"] = "2024"                     # el año toma todos sus meses
    a["paises"]["hasta"] = "2021"
    piezas.guardar(carpeta, a)
    a, d = piezas.cargar(carpeta)
    r, problemas = piezas.recortar(a, d)
    assert problemas == [] and d["anual"]["puntos"][0][0] == "2018"          # datos.json no se toca
    assert [p for p, _v in r["anual"]["puntos"]] == ["2020", "2021", "2022"] and r["anual"]["posiciones"] == [2020, 2021, 2022]
    assert r["anual"]["periodo"] == "2020–2022" and [p for p, _v in r["mensual"]["puntos"]] == ["2024-01", "2024-02"]
    assert r["paises"]["periodos"] == ["2020", "2021"] and r["paises"]["series"][1]["puntos"] == [["2020", 8.0]]
    c = piezas.campos(a, r)
    assert (c["primero_periodo"], c["ultimo_periodo"], c["variacion"]) == ("2020", "2022", "+2.0")
    assert piezas.revisar(carpeta)["campos"]["primero_periodo"] == "2020"
    escritos = piezas.armar(carpeta, sin_gif=True, avisar=lambda _t: None)
    assert "tipos-anual.png" in {p.name for p in escritos}


def test_un_tramo_que_no_cuadra_se_dice(tmp_path):
    carpeta = _pieza_de(tmp_path, {"anual": {"tipo": "serie", "unidad": "%", "puntos": [["2018", 1.0], ["2019", 2.0], ["2020", 3.0]]}})
    a, d = piezas.cargar(carpeta)
    for desde, hasta, dice in (("2030", "", "no es un periodo"), ("2020", "2018", "queda después"), ("ayer", "", "no es un periodo")):
        a["anual"].update({"desde": desde, "hasta": hasta})
        problemas = piezas.recortar(a, d)[1]
        assert len(problemas) == 1 and dice in problemas[0] and "2018 a 2020" in problemas[0]
    piezas.guardar(carpeta, a)
    assert any("[anual] desde" in f for f in piezas.revisar(carpeta)["faltas"])


def test_el_anio_vale_en_periodos_con_nombre_de_mes():
    assert piezas._tramo(["Dic.2010", "Ene.2011", "Feb.2011", "Ene.2012"], "2011", "2011", "x") == (1, 2)
    assert piezas._tramo(["2022-08/2022-10", "2022-09/2022-11", "2023-01/2023-03"], "2022-09", "", "x") == (1, 2)
    assert piezas._tramo(["I trim", "II trim", "III trim"], "II trim", "II trim", "x") == (1, 1)
