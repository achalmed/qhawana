"""tests/test_piezas_catalogo.py — el catálogo de piezas del Observatorio (`qhawana/piezas_catalogo.py`): qué variable da una
pieza (serie nacional, ranking de departamentos), sus nombres sin años, la fuente sin notas de proceso, y que volver a
correrlo pone al día las cifras sin pisar lo editado."""
import json
from pathlib import Path

from qhawana import piezas, piezas_catalogo as pc

DEPS = ["Amazonas", "Áncash", "Apurímac", "Ayacucho", "Cusco"]


def _datos(tmp_path: Path) -> Path:
    terr = [{"k": "00", "n": "Perú", "g": "pais"}] + [{"k": f"{i:02d}", "n": n, "g": "departamento"} for i, n in enumerate(DEPS, 1)]
    variables = [
        {"k": "v1", "n": "Pobreza monetaria 2025 — rural", "u": "% de la población", "t": "pobreza", "e": "pobreza-serie", "i": "INEI", "d": 1,
         "r": [["00", "pob", "2025", 20.0, []]] + [[f"{i:02d}", "pob_dep", "2025", 0, []] for i in range(1, 6)]},
        {"k": "v2", "n": "Variación del PBI", "u": "% anual", "t": "economia", "e": "macro", "i": "Cálculo propio sobre BCRP", "d": 1,
         "r": [["00", "pbi", "2025", 3.4, []]]},
        {"k": "v3", "n": "Una cifra suelta", "u": "soles", "t": "economia", "e": "macro", "i": "MEF", "d": 0,
         "r": [["00", "suelta", "2025", 9.0, []]]},
    ]
    indice = {"temas": [{"k": "pobreza", "n": "Pobreza y condiciones de vida"}, {"k": "economia", "n": "Economía y producción"}],
              "territorios": terr, "estudios": {"pobreza-serie": {"fecha": "2026-10-01"}, "macro": {"fecha": "2026-09-01"}},
              "variables": variables}
    serie = [[str(a), 20.0 + a - 2019] for a in range(2019, 2026)]
    dep = {n: [["2024", 10.0 + i], ["2025", 12.0 + i]] for i, n in enumerate(DEPS)}
    temas = {
        "pobreza": {"tema": "pobreza", "textos": ["Cálculo propio sobre microdatos del INEI. Encuesta Nacional de Hogares", "https://inei.gob.pe"],
                    "ind": {"pobreza-serie": {"pob": {"m": {"fuente": 0, "url": 1}, "c": {"": serie}},
                                              "pob_dep": {"m": {"fuente": 0, "url": 1}, "c": dep}}}},
        "economia": {"tema": "economia", "textos": ["Banco Central de Reserva del Perú (2026). BCRPData"],
                     "ind": {"macro": {"pbi": {"m": {"fuente": 0}, "c": {"": serie}}, "suelta": {"m": {"fuente": 0}, "c": {"": serie[:2]}}}}},
    }
    (tmp_path / "obs").mkdir()
    (tmp_path / "obs" / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    for k, v in temas.items():
        (tmp_path / "obs" / f"tema-{k}.json").write_text(json.dumps(v), encoding="utf-8")
    return tmp_path / "obs"


def test_nombres_sin_anios():
    assert pc.corto("PBI trimestral a precios constantes de 2007") == "pbi-trimestral-a-precios-constantes"
    assert pc.corto("Locales educativos (inmuebles escolarizados) — Sólo Primaria") == "locales-educativos-solo-primaria"
    largo = "Hogares según la edad de sus miembros — Con al menos un adolescente de 12 a 17 años — pobres extremos"
    assert pc.corto(largo).endswith("pobres-extremos") and "adolescente" in pc.corto(largo)


def test_el_catalogo_arma_las_piezas_posibles(tmp_path):
    datos, destino = _datos(tmp_path), tmp_path / "piezas"
    r = pc.catalogo(datos, destino, resaltar="Ayacucho", aplicar=False, avisar=lambda _t: None, minimo_departamentos=5)
    assert (r["piezas"], r["sin_pieza"]) == (3, 0) and not destino.exists()          # simula: nada escrito
    pc.catalogo(datos, destino, resaltar="Ayacucho", aplicar=True, avisar=lambda _t: None, minimo_departamentos=5)
    pobreza = destino / "pobreza" / "pobreza-monetaria-rural"
    ajustes, cifras = piezas.cargar(pobreza)
    assert ajustes["general"]["escenas"] == ["nacional", "departamentos"] and ajustes["general"]["grupo"] == "Pobreza y condiciones de vida"
    assert cifras["departamentos"]["periodo_antes"] == "2024"
    assert cifras["departamentos"]["referencia"] == {"nombre": "Perú", "clave": "peru", "valor": 26.0, "antes": 25.0}
    assert "2025" not in ajustes["general"]["clave"] and "Cálculo propio" not in ajustes["fuente"]["texto"]
    inf = piezas.revisar(pobreza)
    assert inf["faltas"] == [] and inf["avisos"] == []
    c = piezas.campos(ajustes, cifras)
    assert c["resaltado"] == "Ayacucho" and c["departamentos_periodo"] == "2025" and c["ultimo_periodo"] == "2025"
    assert (destino / "economia" / "variacion-del-pbi" / "pieza.toml").is_file()
    # un monto de dos periodos va en columnas y su cambio, en porcentaje (decisiones §8.24)
    suelta, datos_suelta = piezas.cargar(destino / "economia" / "una-cifra-suelta")
    assert datos_suelta["nacional"]["tipo"] == "columnas" and suelta["nacional"]["cambio"] == "porcentaje"


def test_volver_a_correr_respeta_lo_editado(tmp_path):
    datos, destino = _datos(tmp_path), tmp_path / "piezas"
    pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None, minimo_departamentos=5)
    pbi = destino / "economia" / "variacion-del-pbi"
    ajustes, _ = piezas.cargar(pbi)
    ajustes["nacional"]["titulo"] = "El PBI, a mi manera"
    piezas.guardar(pbi, ajustes)
    r = pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None, minimo_departamentos=5)
    assert r["nuevas"] == 0 and piezas.cargar(pbi)[0]["nacional"]["titulo"] == "El PBI, a mi manera"


# ── el gráfico lo pide la variable (2026-11-23, decisiones §8.24) ────────────────────────────────────────────────────

def _v(u: str, nat: str = "", f: str = "anual") -> dict:
    return {"u": u, "nat": nat, "f": f}


def test_el_grafico_segun_la_variable():
    anios = lambda vals: [(str(2015 + i), x) for i, x in enumerate(vals)]  # noqa: E731
    assert pc.escena_tiempo(anios([1, 2, 3, 4, 5, 6]), _v("millones de S/", "flujo"))["tipo"] == "columnas"
    assert pc.escena_tiempo(anios([1, 2, 3, 4, 5, 6]), _v("% de hogares", "tasa"))["tipo"] == "serie"
    assert pc.escena_tiempo(anios([3, -1, 2, 4, -2, 1]), _v("% anual"))["tipo"] == "columnas"      # una variación con signo
    assert pc.escena_tiempo(anios(range(40)), _v("millones de S/", "flujo"))["tipo"] == "serie"    # larga: una línea
    assert pc.escena_tiempo(anios([1, 2, 3, 4, 5, 6]), _v("denuncias", f="mensual"))["tipo"] == "serie"
    assert pc.escena_tiempo([("2025", 7.0)], _v("%"))["tipo"] == "cifra"
    assert pc.escena_tiempo([("Superciclo", 6.4), ("Pandemia", 1.9)], _v("% anual"))["tipo"] == "columnas"   # no son tiempo
    assert [pc.naturaleza(_v(u)) for u in ("% del PIM", "índice 2007 = 100", "denuncias", "alumnos por docente")] == \
        ["tasa", "indice", "monto", "nivel"]
    assert pc.modo_cambio(_v("soles corrientes al mes")) == "porcentaje" and pc.modo_cambio(_v("años")) == "diferencia"


def test_curvas_comparadores_y_categorias():
    paises = {k: [(str(a), 10.0 + i + a - 2015) for a in range(2015, 2022)] for i, k in enumerate(["PER", "CHL", "LCN"])}
    d = pc._escenas_curvas(paises, _v("%"), set(), 20)["comparacion"]
    assert d["tipo"] == "lineas" and d["resaltar"] == "Perú" and [x["nombre"] for x in d["series"]][1:] == ["Chile", "América Latina"]
    programas = {f"PP {i}": [("2027", x)] for i, x in enumerate([5.0, -3.0, 12.0, -40.0])}
    assert pc._escenas_curvas(programas, _v("porcentaje"), set(), 20)["categorias"]["tipo"] == "ranking"
    leyes = {f"Ley {a}": [(str(a), 100.0 + a - 2022)] for a in range(2022, 2027)}           # una curva por año: es una serie
    assert pc._escenas_curvas(leyes, _v("millones de S/ corrientes"), set(), 20)["evolucion"]["tipo"] == "columnas"
    assert pc._escenas_curvas({"rural": [("2024", 91.3)], "urbano": [("2024", 62.3)]}, _v("%"), set(), 20)["grupos"]["tipo"] == "barras"


def test_familias_por_territorio_y_por_anio():
    indice = {"territorios": [{"k": "00", "n": "Perú", "g": "pais"}]}
    ciudades = ["Abancay", "Arequipa", "Cusco", "Ica", "Piura"]
    sueltas = [({"n": f"Tasa de desempleo, 2025 — ciudad de {c}", "t": "empleo", "e": "epen", "u": "% de la PEA", "r": [["x", "i"]]},
                {"tipo": "cifra", "valor": 3.0 + i, "periodo": "2025"}) for i, c in enumerate(ciudades)]
    sueltas.append(({"n": "Tasa de desempleo, 2025", "t": "empleo", "e": "epen", "u": "% de la PEA", "r": [["00", "i"]]},
                    {"tipo": "cifra", "valor": 4.9, "periodo": "2025"}))
    sueltas += [({"n": f"Denuncias en Ayacucho, {a}" + (" (máximo de la serie)" if a == 2023 else ""), "t": "seguridad", "e": "s",
                  "u": "denuncias", "r": [["05", "i"]]}, {"tipo": "cifra", "valor": float(a - 2000), "periodo": str(a)}) for a in (2021, 2022, 2023)]
    sueltas.append(({"n": "Denuncias en Ayacucho, 2023 (según otra fuente)", "t": "seguridad", "e": "s", "u": "denuncias", "r": [["05", "i"]]},
                    {"tipo": "cifra", "valor": 99.0, "periodo": "2023"}))
    juntas = {f["nombre"]: f for f in pc.familias(sueltas, indice)}
    rank = juntas["Tasa de desempleo — por ciudad"]["escenas"]["categorias"]
    assert len(rank["filas"]) == 5 and rank["referencia"]["valor"] == 4.9
    serie = juntas["Denuncias en Ayacucho"]["escenas"]["evolucion"]
    assert [p for p, _x in serie["puntos"]] == ["2021", "2022", "2023"] and serie["tipo"] == "columnas"


def test_se_rehace_lo_que_nadie_edito(tmp_path):
    datos, destino = _datos(tmp_path), tmp_path / "piezas"
    pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None, minimo_departamentos=5)
    r = pc.catalogo(datos, destino, aplicar=True, avisar=lambda _t: None, minimo_departamentos=5)
    assert (r["nuevas"], r["rehechas"], r["editadas"]) == (0, 3, 0)
    pbi = destino / "economia" / "variacion-del-pbi"
    ajustes, _ = piezas.cargar(pbi)
    del ajustes["general"]["huella"]                       # escrito antes de la huella: solo --rehacer lo rehace
    piezas.guardar(pbi, ajustes)
    assert pc.catalogo(datos, destino, avisar=lambda _t: None, minimo_departamentos=5)["editadas"] == 1
    assert pc.catalogo(datos, destino, avisar=lambda _t: None, minimo_departamentos=5, rehacer=True)["editadas"] == 0


def test_sin_notas_de_proceso_en_lo_publicado():
    from qhawana.piezas_catalogo import _NOTA_PROCESO
    assert _NOTA_PROCESO.sub("", "Empleo informal 2024 — proxy propio (negocio sin RUC)") == "Empleo informal 2024"
    assert _NOTA_PROCESO.sub("", "ENAPRES, microdatos (cálculo propio con las medidas de datafw)") == "ENAPRES, microdatos"
    # «Techo Propio» es un programa, no una nota.
    assert "Techo Propio" in _NOTA_PROCESO.sub("", "Vivienda (Techo Propio, bono habitacional)")


def test_un_archivo_igual_no_se_reescribe(tmp_path):
    from qhawana.piezas_catalogo import _si_cambia
    r = tmp_path / "datos.json"
    assert _si_cambia(r, "a") is True
    antes = r.stat().st_mtime_ns
    assert _si_cambia(r, "a") is False and r.stat().st_mtime_ns == antes
    assert _si_cambia(r, "b") is True
