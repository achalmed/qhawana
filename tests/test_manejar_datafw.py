"""tests/test_manejar_datafw.py — manejar datafw desde el Observatorio (2026-11-17): lo que lee (conectores, catálogo, fases,
paquetes, métodos, calidad) y las órdenes que lanza, sobre un datafw INVENTADO (su conector solo imprime sus argumentos).

Lo que no se negocia y aquí se prueba: solo el administrador; lo que escribe exige su simulación (428 sin ella) y cada
simulación autoriza UNA orden real; una orden que escribe a la vez; nada fuera del registro cerrado de acciones."""
import asyncio
import sqlite3
import time
from pathlib import Path
from types import SimpleNamespace

import pytest

from qhawana import datafw as df
from qhawana import ordenes as od
from qhawana import tareas as tr

CONECTOR = """import sys, time
args = sys.argv[1:]
print("ARGS", " ".join(args))
if "--lento" in " ".join(args) or any(a.startswith("PN00002") for a in ",".join(args).split(",")):
    time.sleep(1.5)
print("[DRY-RUN  ] no se descargó nada" if "-d" in args else "[OK       ] descargado")
"""


def _datafw(raiz: Path) -> Path:
    (raiz / "sources" / "peru").mkdir(parents=True)
    (raiz / "sources" / "peru" / "bcrp.yaml").write_text(
        "# ficha\nid: bcrp\nname: Banco Central de Reserva del Perú\nestado_fuente: verificado\nverificado_el: 2026-08-13\n"
        "connector: connectors/bcrp/   # piloto\ntopics: [economia, fiscal]\nlicense: >\n  libre\n", encoding="utf-8")
    (raiz / "sources" / "peru" / "_plantilla.yaml").write_text("id: x\n", encoding="utf-8")
    for nombre, texto in (("bcrp", CONECTOR), ("eurostat", "from _lib import app_sdmx\n"), ("pwt", "from _lib import app_bulk\n")):
        (raiz / "connectors" / nombre).mkdir(parents=True)
        (raiz / "connectors" / nombre / "main.py").write_text(texto, encoding="utf-8")
    (raiz / "connectors" / "_lib").mkdir()
    (raiz / "logs").mkdir()
    (raiz / "logs" / "bcrp_2026-11-16.log").write_text("10:00:00 [OK       ] PN00001MM\n", encoding="utf-8")
    raw = raiz / "data" / "raw" / "bcrp" / "pbi"
    raw.mkdir(parents=True)
    (raw / "PN00001MM_pbi_mensual.json").write_text("{}", encoding="utf-8")
    (raiz / "data" / "raw" / "bcrp" / "_procedencia.csv").write_text(
        "archivo,dataset_id,url,fecha,version,sha256,bytes,licencia\npbi/PN00001MM_pbi_mensual.json,bcrp/pbi/PN00001MM,"
        "https://x.example/api,2026-10-01,2,abc,10,libre\n", encoding="utf-8")
    (raiz / "catalog").mkdir()
    con = sqlite3.connect(raiz / "catalog" / "catalogo.sqlite")
    con.executescript("""
        CREATE TABLE datasets (dataset_id TEXT PRIMARY KEY, institution TEXT, country TEXT, dataset_name TEXT, frequency TEXT,
            period TEXT, api_url TEXT, original_format TEXT, file_path TEXT, file_size INTEGER, sha256 TEXT, n_obs INTEGER,
            version INTEGER, first_download TEXT, last_download TEXT, status TEXT, encuesta_serie TEXT, unidad_observacion TEXT);
        CREATE TABLE descargas (id INTEGER PRIMARY KEY, dataset_id TEXT, fecha TEXT, url TEXT, archivo TEXT, sha256 TEXT,
            bytes INTEGER, n_obs INTEGER, resultado TEXT, detalle TEXT);
        CREATE TABLE almacen (carpeta TEXT, clave TEXT, ext TEXT, nombre TEXT, version INTEGER, cubre_desde TEXT,
            cubre_hasta TEXT, bajado TEXT, sha256 TEXT, PRIMARY KEY (carpeta, clave, ext));
        CREATE TABLE alias_dataset (viejo TEXT PRIMARY KEY, nuevo TEXT, motivo TEXT, fecha TEXT);
        CREATE TABLE revisiones_pares (dataset_id TEXT, de_version INTEGER, a_version INTEGER, de_bajado TEXT, a_bajado TEXT,
            n_comunes INTEGER, ampliado INTEGER, alterado INTEGER, completado INTEGER, eliminado INTEGER, rango_distinto INTEGER,
            veredicto TEXT, registrado_el TEXT);
        CREATE TABLE auditoria (dataset_id TEXT PRIMARY KEY, archivo TEXT, sha256 TEXT, fecha TEXT, n_tablas INTEGER,
            n_avisos INTEGER, diseno_muestral_complejo INTEGER, reporte_json TEXT);
        CREATE TABLE resultados (estudio TEXT, version TEXT, fecha TEXT, titulo TEXT, autor TEXT, firma TEXT, n_indicadores INTEGER,
            n_figuras INTEGER, n_tablas INTEGER, n_mapas INTEGER, n_modelos INTEGER, insumos TEXT, avisos INTEGER,
            PRIMARY KEY (estudio, version));
        INSERT INTO datasets VALUES ('bcrp/pbi/PN00001MM','bcrp','peru','PBI mensual','Mensual','2000-1/2026-9','u','json',
            'data/raw/bcrp/pbi/PN00001MM_pbi_mensual.json',10,'abc',300,3,'2026-09-01','2026-09-20','ok',NULL,NULL);
        INSERT INTO datasets VALUES ('bcrp/PN00001MM','bcrp','peru','PBI mensual','Mensual','2000-1/2026-10','u','json',
            'data/raw/bcrp/pbi/PN00001MM_pbi_mensual.json',10,'abc',301,4,'2026-09-01','2026-10-26','ok',NULL,NULL);
        INSERT INTO datasets VALUES ('inei/enaho/2024','inei','peru','ENAHO 2024','Anual','2024','u','dta',
            'data/raw/inei/enaho/2024/x.dta',10,'zz',1,1,'2026-09-01','2026-09-02','ok',NULL,NULL);
        INSERT INTO alias_dataset VALUES ('bcrp/PN00001MM','bcrp/pbi/PN00001MM','código → nombre','2026-09-25');
        INSERT INTO descargas (dataset_id, fecha, resultado, n_obs) VALUES ('bcrp/PN00001MM','2026-10-26','actualizado',301),
            ('bcrp/pbi/PN00001MM','2026-09-20','nuevo',300);
        INSERT INTO almacen VALUES ('bcrp/pbi','PN00001MM','json','PN00001MM_pbi_mensual.json',4,'2000-01','2026-10','2026-10-26','abc');
        INSERT INTO revisiones_pares VALUES ('bcrp/pbi/PN00001MM',3,4,'2026-09-20','2026-10-26',300,1,1,0,0,0,'ALTERADO','2026-10-26T22:00');
        INSERT INTO auditoria VALUES ('bcrp/PN00001MM','x','abc','2026-10-27',1,2,0,'{}');
        INSERT INTO resultados VALUES ('crecimiento-peru','v2','2026-10-01','Crecimiento del Perú','datafw','f00',3,1,1,0,0,
            'bcrp/pbi/PN00001MM',0);
    """)
    con.commit()
    con.close()
    e = raiz / "resultados" / "estudios" / "crecimiento-peru"
    (e / "publicado" / "v1").mkdir(parents=True)
    (e / "publicado" / "v2").mkdir()
    (e / "estudio.py").write_text("import sys\nprint('publica' if '--publicar' in sys.argv else 'simula')\n", encoding="utf-8")
    (raiz / "metodos" / "series").mkdir(parents=True)
    (raiz / "metodos" / "series" / "filtros.py").write_text(
        '"""metodos/series/filtros.py — filtros de tendencia y ciclo.\n\nObjetivo: separar la tendencia.\nMétodo: HP.\n'
        'Fundamento: Hodrick y Prescott (1997), calibre_id 12.\nLímite: el final de la muestra.\n"""\n', encoding="utf-8")
    return raiz


@pytest.fixture
def raiz(tmp_path, monkeypatch):
    from qhawana import config as cfg

    r = _datafw(tmp_path / "datafw")
    (tmp_path / "qhawana").mkdir()
    monkeypatch.setattr(cfg.config, "datafw_dir", str(r))
    monkeypatch.setattr(cfg.config, "qhawana_dir", str(tmp_path / "qhawana"))
    # Las pruebas no necesitan pandas: el «python de datafw» es el de las pruebas.
    monkeypatch.setattr(od, "interprete", lambda: __import__("sys").executable)
    tr.olvidar_todo()
    yield r
    tr.olvidar_todo()


# ── lo que lee ──────────────────────────────────────────────────────────────────────────────────────────────────────

def test_conectores_con_su_ficha_su_familia_y_su_ultima_adquisicion(raiz):
    c = {x["conector"]: x for x in df.conectores(raiz)}
    assert set(c) == {"bcrp", "eurostat", "pwt"}
    assert c["bcrp"]["familia"] == "bcrp" and c["eurostat"]["familia"] == "sdmx" and c["pwt"]["familia"] == "masivo"
    assert c["bcrp"]["estado"] == "verificado" and c["bcrp"]["verificado_el"] == "2026-08-13"
    assert c["bcrp"]["fuentes"][0]["topics"] == ["economia", "fiscal"] and c["bcrp"]["fuentes"][0]["connector"] == "connectors/bcrp/"
    assert c["bcrp"]["ultima"] == "2026-10-26" and c["bcrp"]["registro"] == "bcrp_2026-11-16.log"
    assert "PN00001MM" in df.registro(raiz, "bcrp_2026-11-16.log")
    with pytest.raises(df.NoSePuede):
        df.registro(raiz, "../catalog/catalogo.sqlite")


def test_el_catalogo_muestra_una_fila_por_archivo_y_busca(raiz):
    r = df.catalogo(raiz)
    assert r["total"] == 2  # las dos filas del mismo archivo cuentan una vez, la más reciente
    assert {f["dataset_id"] for f in r["filas"]} == {"bcrp/PN00001MM", "inei/enaho/2024"}
    assert df.catalogo(raiz, q="pbi")["total"] == 1 and df.catalogo(raiz, institucion="inei")["total"] == 1
    assert {i["valor"] for i in r["instituciones"]} == {"bcrp", "inei"}


def test_un_dataset_junta_sus_alias_su_cobertura_sus_fases_y_su_procedencia(raiz):
    d = df.dataset(raiz, "bcrp/pbi/PN00001MM")
    assert d["dataset"]["dataset_id"] == "bcrp/PN00001MM" and "bcrp/pbi/PN00001MM" in d["alias"]
    assert len(d["descargas"]) == 2 and d["almacen"][0]["cubre_hasta"] == "2026-10"
    assert d["revisiones"][0]["veredicto"] == "ALTERADO"
    auditoria = next(f for f in d["fases"] if f["fase"] == "02")
    assert auditoria["hecha"] and auditoria["avisos"] == 2 and auditoria["al_dia"]
    assert d["procedencia"]["url"] == "https://x.example/api" and d["ruta"] == "bcrp/pbi/PN00001MM_pbi_mensual.json"


def test_paquetes_metodos_y_calidad(raiz):
    p = df.paquetes(raiz)[0]
    assert p["versiones"] == ["v1", "v2"] and p["paquete"] == "crecimiento-peru@v2" and p["contiene"]["indicadores"] == 3
    m = df.metodos(raiz)[0]
    assert m["descripcion"] == "filtros de tendencia y ciclo." and "calibre_id 12" in m["secciones"]["Fundamento"]
    c = df.calidad(raiz)
    primera = c["filas"][0]
    assert primera["dataset_id"] == "bcrp/PN00001MM" and primera["alteradas"] == 1 and primera["cubre_hasta"] == "2026-10"
    assert c["resumen"]["alteradas"] == 1
    assert [f["dataset_id"] for f in df.calidad(raiz, solo_alteradas=True)["filas"]] == ["bcrp/PN00001MM"]


def test_las_rutas_de_data_raw_no_salen_de_datafw(raiz):
    assert df.ruta_raw_valida(raiz, "bcrp/pbi/PN00001MM_pbi_mensual.json")
    for mala in ("../catalog/catalogo.sqlite", "/etc/passwd", "bcrp/no-existe.json", ""):
        with pytest.raises(df.NoSePuede):
            df.ruta_raw_valida(raiz, mala)


# ── el registro cerrado de órdenes ──────────────────────────────────────────────────────────────────────────────────

def test_las_ordenes_se_arman_validadas(raiz):
    o = od.armar(raiz, "bcrp_descargar", {"series": "PN00001MM, PN00001MM", "desde": "2020-1"})
    assert o.real[1:] == ["connectors/bcrp/main.py", "descargar", "--series", "PN00001MM", "--desde", "2020-1"]
    assert o.simulacion[-1] == "-d" and o.escribe and o.modo == "bandera"
    assert od.armar(raiz, "sdmx_descargar", {"conector": "eurostat", "dataflow": "NAMA_10_GDP"}).simulacion[-1] == "-d"
    p = od.armar(raiz, "fase_auditar", {"ruta": "bcrp/pbi/PN00001MM_pbi_mensual.json"})
    assert p.modo == "plan" and p.simulacion is None and "data/audited" in p.plan
    assert od.armar(raiz, "estudio_publicar", {"estudio": "crecimiento-peru"}).simulacion[-1].endswith("estudio.py")
    assert not od.armar(raiz, "paquete_verificar", {"estudio": "crecimiento-peru"}).escribe
    for accion, p in (("bcrp_descargar", {"series": "PN1; rm -rf /"}), ("bcrp_descargar", {"series": ",".join(["PN00001MM"] * 1) + ",X"}),
                      ("sdmx_descargar", {"conector": "pwt", "dataflow": "x"}), ("estudio_publicar", {"estudio": "otro"}),
                      ("fase_auditar", {"ruta": "../x"}), ("borrar_todo", {}),
                      ("bcrp_descargar", {"series": ",".join(f"PN{n:05d}MM" for n in range(21))})):
        with pytest.raises(od.Invalida):
            od.armar(raiz, accion, p)


# ── la API: solo el administrador, simular antes, de a una ─────────────────────────────────────────────────────────

def _cliente(rol: str = "administrador"):
    from fastapi import FastAPI, HTTPException
    from fastapi.testclient import TestClient
    from tiqsi.puertos import solo_administrador

    from qhawana import api_datafw

    app = FastAPI()
    app.include_router(api_datafw.router)

    async def admin():
        if rol != "administrador":
            raise HTTPException(403, "Solo el administrador.")
        return SimpleNamespace(rol=rol, nombre_usuario="prueba")

    app.dependency_overrides[solo_administrador] = admin
    return TestClient(app)


def _esperar(c, ident: str, segundos: float = 10) -> dict:
    fin = time.time() + segundos
    while time.time() < fin:
        t = c.get(f"/api/observatorio/gestion/tareas/{ident}").json()
        if t["estado"] != "corriendo":
            return t
        time.sleep(0.1)
    raise AssertionError("la tarea no terminó")


def test_solo_el_administrador_maneja_datafw(raiz):
    c = _cliente("asesor")
    for ruta in ("resumen", "conectores", "catalogo", "paquetes", "metodos", "calidad", "tareas"):
        assert c.get(f"/api/observatorio/gestion/{ruta}").status_code == 403
    assert c.post("/api/observatorio/gestion/ordenes", json={"accion": "actualizar_todo"}).status_code == 403


def test_lo_que_escribe_se_simula_primero_y_cada_simulacion_vale_una_vez(raiz):
    with _cliente() as c:
        pedido = {"accion": "bcrp_descargar", "parametros": {"series": "PN00001MM"}}
        assert c.post("/api/observatorio/gestion/ordenes", json={**pedido, "simular": False}).status_code == 428
        s = c.post("/api/observatorio/gestion/ordenes", json=pedido).json()
        assert s["modo"] == "simulacion"
        s = _esperar(c, s["id"])
        assert s["estado"] == "listo" and "-d" in s["salida"] and "no se descargó nada" in s["salida"]
        r = c.post("/api/observatorio/gestion/ordenes", json={**pedido, "simular": False})
        assert r.status_code == 200 and r.json()["modo"] == "real"
        r = _esperar(c, r.json()["id"])
        assert r["estado"] == "listo" and "descargado" in r["salida"] and r["por"] == "prueba"
        # La simulación ya se usó: otra orden real vuelve a pedirla.
        assert c.post("/api/observatorio/gestion/ordenes", json={**pedido, "simular": False}).status_code == 428
        # Otra serie no se autoriza con la simulación de la primera.
        otra = {"accion": "bcrp_descargar", "parametros": {"series": "PN00003MM"}, "simular": False}
        assert c.post("/api/observatorio/gestion/ordenes", json=otra).status_code == 428
        assert any(t["id"] == r["id"] for t in c.get("/api/observatorio/gestion/tareas").json()["tareas"])


def test_una_orden_que_escribe_a_la_vez(raiz):
    with _cliente() as c:
        lento = {"accion": "bcrp_descargar", "parametros": {"series": "PN00002MM"}}
        otra = {"accion": "bcrp_descargar", "parametros": {"series": "PN00001MM"}}
        for p in (lento, otra):
            _esperar(c, c.post("/api/observatorio/gestion/ordenes", json=p).json()["id"])
        r = c.post("/api/observatorio/gestion/ordenes", json={**lento, "simular": False}).json()
        assert c.post("/api/observatorio/gestion/ordenes", json={**otra, "simular": False}).status_code == 409
        _esperar(c, r["id"])
        assert c.post("/api/observatorio/gestion/ordenes", json={**otra, "simular": False}).status_code == 200


def test_una_fase_sin_simulacion_se_confirma_por_su_plan(raiz):
    with _cliente() as c:
        pedido = {"accion": "fase_auditar", "parametros": {"ruta": "bcrp/pbi/PN00001MM_pbi_mensual.json"}}
        p = c.post("/api/observatorio/gestion/ordenes", json=pedido).json()
        assert p["modo"] == "plan" and "no tiene simulación" in p["plan"] and p["orden"][1] == "pipeline/audit/main.py"
        # No hay fase de verdad en el datafw inventado: la orden arranca, falla, y su error queda en su registro.
        r = c.post("/api/observatorio/gestion/ordenes", json={**pedido, "simular": False}).json()
        t = _esperar(c, r["id"])
        assert t["estado"] == "error" and "pipeline/audit/main.py" in t["salida"]


def test_las_lecturas_corren_sin_simulacion_y_la_api_lee(raiz):
    with _cliente() as c:
        r = c.post("/api/observatorio/gestion/ordenes", json={"accion": "paquete_verificar", "parametros": {"estudio": "crecimiento-peru"}}).json()
        assert r["modo"] == "lectura" and not r["escribe"]
        assert c.get("/api/observatorio/gestion/conectores").json()["conectores"][0]["conector"] == "bcrp"
        assert c.get("/api/observatorio/gestion/dataset", params={"id": "bcrp/PN00001MM"}).json()["dataset"]["n_obs"] == 301
        assert c.get("/api/observatorio/gestion/dataset", params={"id": "no/existe"}).status_code == 404
        assert c.post("/api/observatorio/gestion/ordenes", json={"accion": "fase_auditar", "parametros": {"ruta": "../x"}}).status_code == 422
        assert c.get("/api/observatorio/gestion/escritos").json() == {"hay": False, "escritos": []}


def test_una_tarea_que_corria_queda_interrumpida_tras_un_reinicio(raiz):
    async def lanzar():
        return await tr.lanzar(["sleep", "5"], tipo="x", titulo="larga", cwd=raiz, escribe=False)

    async def todo():
        t = await lanzar()
        await asyncio.sleep(0.2)
        return t

    t = asyncio.run(todo())
    tr.TAREAS.clear()
    tr._CARGADAS = False
    assert tr.tarea(t["id"])["estado"] == "interrumpida"
