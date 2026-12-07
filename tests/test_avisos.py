"""tests/test_avisos.py — los avisos del Observatorio (2026-11-09): la foto de la ejecución presupuestal sale de los datos de
datafw por regla, su huella cambia solo con lo que se muestra, los umbrales deciden qué cambio importa, el texto es breve y
correcto, y una pasada publica una vez (con sus dos gráficos) y no repite mientras nada cambie. Sin base ni chat de verdad:
el chat es un doble que guarda lo publicado y lo devuelve con `del_sistema`, como Rimay."""
import asyncio
import copy
import json
from datetime import datetime, timedelta, timezone

import pytest

from qhawana import avisos

ESTUDIO = avisos.ESTUDIO
AHORA = datetime(2026, 11, 9, 12, 0, tzinfo=timezone.utc)
DEPARTAMENTOS = {"01": "Amazonas", "02": "Áncash", "03": "Apurímac", "04": "Arequipa", "05": "Ayacucho", "06": "Cajamarca"}


def _datos(avance_todos=60.9, corte="2026-09-30", pim_todos=286785.8, deps=None, anio=2026):
    """Un índice y un tema fiscal mínimos con la forma de datafw (tools/observatorio_datos.py)."""
    deps = deps or {k: 50.0 + i for i, k in enumerate(DEPARTAMENTOS)}
    variables, ind = [], {}

    def var(nombre, clave, valores):  # valores: {territorio: valor del último año}
        filas = []
        for terr, v in valores.items():
            k = f"{clave}_{terr}"
            filas.append([terr, k, f"{anio}, al 30 set.", v, []])
            ind[k] = {"m": {"publicacion": 0}, "c": {"": [[str(anio - 1), 90.0], [str(anio), v]]},
                      "co": {"periodo": str(anio), "fecha": corte, "nota": "Año en curso"} if corte else None}
            if not corte:
                ind[k].pop("co")
        variables.append({"k": clave, "n": nombre, "e": ESTUDIO, "t": "fiscal", "r": filas})

    avance = {"todos": avance_todos, "nacional": 64.5, "regional": 62.5, "local": 48.6}
    for k, _n, sufijo in avisos.NIVELES:
        valores = {"00": avance[k]}
        if k == "todos":
            valores.update(deps)
        var(f"Avance de la ejecución del gasto, {sufijo}", f"avance_{k}", valores)
        var(f"Presupuesto institucional modificado (PIM), {sufijo}", f"pim_{k}", {"00": pim_todos if k == "todos" else 1000.0})
        var(f"Gasto devengado, {sufijo}", f"dev_{k}", {"00": 500.0})
    # Una variable de otro estudio con el mismo nombre no confunde la regla.
    variables.append({"k": "otra", "n": "Avance de la ejecución del gasto, todos los niveles de gobierno", "e": "otro", "r": []})
    indice = {"territorios": [{"k": "00", "n": "Perú"}] + [{"k": k, "n": n} for k, n in DEPARTAMENTOS.items()],
              "variables": variables}
    fiscal = {"tema": "fiscal", "textos": ["MEF, Consulta Amigable"], "ind": {ESTUDIO: ind}}
    return indice, fiscal


def _foto(**kw):
    return avisos.extraer(*_datos(**kw))


def test_la_foto_sale_por_regla_con_su_corte_y_su_fuente():
    f = _foto()
    assert f["anio"] == 2026 and f["corte"] == "2026-09-30" and f["fuente"] == "MEF, Consulta Amigable"
    assert f["niveles"]["todos"] == {"avance": 60.9, "pim": 286785.8, "dev": 500.0}
    assert f["niveles"]["local"]["avance"] == 48.6
    assert list(f["departamentos"]) == list(DEPARTAMENTOS) and f["departamentos"]["05"] == {"n": "Ayacucho", "avance": 54.0}
    assert _foto(corte=None)["corte"] is None                      # año cerrado: sin corte
    assert avisos.extraer({"variables": []}, {"ind": {}}) is None   # sin ejecución presupuestal


def test_la_huella_cambia_solo_con_lo_que_se_muestra():
    h = avisos.huella(_foto())
    assert h == avisos.huella(_foto()) and len(h) == 16
    assert h == avisos.huella(_foto(avance_todos=60.91))          # se muestra 60.9: no cambia
    assert h != avisos.huella(_foto(avance_todos=61.0))
    assert h != avisos.huella(_foto(corte="2026-10-31"))
    assert h != avisos.huella(_foto(pim_todos=290000.0))


def test_los_umbrales_deciden_que_cambio_importa():
    base = _foto()
    assert not avisos.cambios(base, _foto(avance_todos=61.3))["relevante"]       # 0.4 pp
    assert avisos.cambios(base, _foto(avance_todos=61.4))["relevante"]           # 0.5 pp
    c = avisos.cambios(base, _foto(pim_todos=286785.8 * 1.009))                  # el PIM, 0.9 %
    assert c["pim"] and not c["relevante"]
    assert avisos.cambios(base, _foto(pim_todos=286785.8 * 1.011))["relevante"]  # 1.1 %
    deps = {k: 50.0 + i for i, k in enumerate(DEPARTAMENTOS)}
    assert not avisos.cambios(base, _foto(deps={**deps, "05": 55.9}))["relevante"]  # +1.9 pp
    c = avisos.cambios(base, _foto(deps={**deps, "05": 56.0}))                    # +2.0 pp
    assert c["relevante"] and c["departamentos"][0]["n"] == "Ayacucho"
    c = avisos.cambios(base, _foto(corte="2026-10-31"))
    assert c["relevante"] and c["corte"] == ("2026-09-30", "2026-10-31")
    c = avisos.cambios(base, _foto(anio=2027))
    assert c["anio_nuevo"] and c["relevante"] and not c["niveles"]                # el avance vuelve a empezar


def test_decidir_primero_cambio_periodico_o_nada():
    f = _foto()
    assert avisos.decidir(None, f, AHORA, 7)[0] == "primero"
    ultimo = {"foto": f, "huella": avisos.huella(f), "creado_en": AHORA - timedelta(days=2)}
    assert avisos.decidir(ultimo, f, AHORA, 7)[0] is None
    assert avisos.decidir(ultimo, _foto(corte="2026-10-31"), AHORA, 7)[0] == "cambio"
    assert avisos.decidir(ultimo, _foto(avance_todos=61.0), AHORA, 7)[0] is None   # cambió poco: se suma hasta importar
    viejo = {**ultimo, "creado_en": AHORA - timedelta(days=7)}
    assert avisos.decidir(viejo, f, AHORA, 7)[0] == "periodico"
    assert avisos.decidir(viejo, f, AHORA, 0)[0] is None                            # 0 = solo con cambios


def test_el_texto_es_breve_y_dice_lo_que_cambio():
    antes, ahora = _foto(corte="2026-08-31", avance_todos=55.3, pim_todos=280000.0), _foto()
    c = avisos.cambios(antes, ahora)
    t = avisos.mensaje(ahora, c, "cambio", datetime(2026, 11, 2, tzinfo=timezone.utc), resaltar="05")
    assert t.startswith("📊 *Observatorio: ejecución del presupuesto 2026*")
    assert "al 30 de setiembre de 2026" in t
    assert "• Todos los niveles: *60.9 %* (+5.6 pp)" in t
    assert "*Qué cambió desde el aviso del 2 de noviembre*" in t
    assert "• Nuevo corte: del 31 de agosto al 30 de setiembre." in t
    assert "• PIM de todos los niveles: S/ 280,000 → S/ 286,786 millones (+2.4 %)." in t
    assert "Más avance: Cajamarca (55.0 %), Ayacucho (54.0 %), Arequipa (53.0 %)." in t
    assert "Ayacucho: *54.0 %*, puesto 2 de 6." in t
    # La fuente, en APA 7 (2026-11-14): «MEF, Consulta Amigable» con su autor desplegado y el año del corte
    assert "🏛️ *Fuente*\nMinisterio de Economía y Finanzas. (2026). _Consulta Amigable_ [Conjunto de datos]." in t
    assert "Observatorio › Fiscal" in t
    assert "—" not in t and "–" not in t                                            # sin rayas
    assert "Qué cambió" not in avisos.mensaje(ahora, avisos.cambios(None, ahora), "primero")
    assert "Sin cambios desde el último aviso." in avisos.mensaje(ahora, avisos.cambios(ahora, ahora), "periodico")


class ChatDoble:
    """El chat («conversaciones.v1») como lo usa la tarea: canal, del_sistema y publicar_sistema."""

    def __init__(self, temas=("observatorio", "general"), guarda_entidad=True):
        self.temas, self.publicados, self.guarda_entidad = temas, [], guarda_entidad

    async def canal(self, destino):
        return {"id": 40 + self.temas.index(destino), "nombre": destino.title()} if destino in self.temas else None

    async def del_sistema(self, entidad):
        return [{**p, "id": i + 1} for i, p in enumerate(self.publicados) if entidad is None or p["entidad"] == entidad]

    async def publicar_sistema(self, datos):
        datos = json.loads(json.dumps(datos))
        if not self.guarda_entidad:   # Rimay descarta la entidad cuyo prefijo no conoce
            datos["entidad"] = ""
        self.publicados.append({**datos, "creado_en": self.ahora.isoformat()})
        return len(self.publicados)


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    from qhawana import config as cfg

    (tmp_path / "datos").mkdir()
    monkeypatch.setattr(cfg.config, "qhawana_dir", str(tmp_path))
    monkeypatch.setattr(cfg.config, "qhawana_regenerar", False)
    monkeypatch.setattr(cfg.config, "qhawana_avisos_dias", 7.0)
    monkeypatch.setattr(cfg.config, "qhawana_avisos_resaltar", "05")
    return tmp_path


def _escribir(carpeta, **kw):
    indice, fiscal = _datos(**kw)
    (carpeta / "datos" / "indice.json").write_text(json.dumps(indice), encoding="utf-8")
    (carpeta / "datos" / "tema-fiscal.json").write_text(json.dumps(fiscal), encoding="utf-8")


def test_una_pasada_publica_una_vez_con_sus_graficos_y_no_repite(carpeta):
    pytest.importorskip("PIL")
    from PIL import Image

    chat = ChatDoble()
    chat.ahora = AHORA
    _escribir(carpeta)
    r = asyncio.run(avisos.pasada(chat, AHORA))
    assert r["estado"] == "publicado" and r["motivo"] == "primero"
    p = chat.publicados[0]
    assert p["canal_id"] == 40 and p["entidad"] == "observatorio:presupuesto"
    assert p["acciones"] == [{"texto": "Abrir el Observatorio", "ruta": "/observatorio?vista=fiscal&sec=presupuesto"}]
    assert p["tarjeta"]["firma"] == "Observatorio" and p["tarjeta"]["observatorio"]["huella"] == r["huella"]
    assert [a["nombre"] for a in p["adjuntos"]] == ["observatorio-20261109-1200-avance-por-nivel.png",
                                                    "observatorio-20261109-1200-avance-por-departamento.png"]
    for a in p["adjuntos"]:
        with Image.open(a["ruta"]) as im:
            assert im.format == "PNG" and im.width == 1200
        assert a["ruta"].startswith(str(carpeta / "avisos"))
    # Nada cambió: no repite; un corte nuevo: avisa con lo que cambió; pasada una semana: el resumen.
    chat.ahora = AHORA + timedelta(hours=6)
    assert asyncio.run(avisos.pasada(chat, chat.ahora))["estado"] == "sin novedad"
    _escribir(carpeta, corte="2026-10-31", avance_todos=68.2)
    r = asyncio.run(avisos.pasada(chat, chat.ahora))
    assert r["motivo"] == "cambio" and "Nuevo corte: del 30 de setiembre al 31 de octubre." in chat.publicados[1]["texto"]
    chat.ahora = AHORA + timedelta(days=8)
    assert asyncio.run(avisos.pasada(chat, chat.ahora))["motivo"] == "periodico"
    assert len(chat.publicados) == 3


def test_reconoce_su_ultimo_aviso_aunque_el_chat_descarte_la_entidad(carpeta):
    pytest.importorskip("PIL")
    _escribir(carpeta)
    chat = ChatDoble(guarda_entidad=False)
    chat.ahora = AHORA
    chat.publicados.append({"entidad": "", "tarjeta": {"firma": "Mesa de Partes"}, "creado_en": AHORA.isoformat()})
    assert asyncio.run(avisos.pasada(chat, AHORA))["motivo"] == "primero"
    assert asyncio.run(avisos.pasada(chat, AHORA + timedelta(hours=6)))["estado"] == "sin novedad"
    assert len(chat.publicados) == 2


def test_sin_su_tema_va_al_general_y_sin_chat_no_hace_nada(carpeta):
    pytest.importorskip("PIL")
    _escribir(carpeta)
    chat = ChatDoble(temas=("general",))
    chat.ahora = AHORA
    assert asyncio.run(avisos.pasada(chat, AHORA))["estado"] == "publicado" and chat.publicados[0]["canal_id"] == 40
    assert asyncio.run(avisos.pasada(ChatDoble(temas=()), AHORA))["estado"] == "sin tema"


def test_regenera_solo_si_datafw_publico_algo_nuevo(tmp_path):
    import os

    paquete = tmp_path / "datafw" / "resultados" / "estudios" / "x" / "publicado" / "v1"
    paquete.mkdir(parents=True)
    (paquete / "indicadores.json").write_text("{}")
    indice = tmp_path / "indice.json"
    assert avisos.datafw_mas_nuevo(tmp_path / "datafw", indice)        # sin exportar aún
    indice.write_text("{}")
    os.utime(paquete / "indicadores.json", (1, 1))
    assert not avisos.datafw_mas_nuevo(tmp_path / "datafw", indice)
    os.utime(paquete / "indicadores.json", None)
    os.utime(indice, (1, 1))
    assert avisos.datafw_mas_nuevo(tmp_path / "datafw", indice)


def test_limpiar_borra_solo_los_graficos_viejos(tmp_path):
    import os

    viejo, nuevo = tmp_path / "a.png", tmp_path / "b.png"
    viejo.write_bytes(b"x")
    nuevo.write_bytes(b"x")
    os.utime(viejo, ((AHORA - timedelta(days=61)).timestamp(),) * 2)
    os.utime(nuevo, ((AHORA - timedelta(days=1)).timestamp(),) * 2)
    assert avisos.limpiar(tmp_path, AHORA) == 1 and not viejo.exists() and nuevo.exists()


def test_el_grafico_del_anio_transcurrido_y_el_manifiesto():
    from qhawana import graficos
    from qhawana.manifiesto import MANIFIESTO

    assert round(graficos.anio_transcurrido("2026-09-30"), 1) == 74.8
    assert graficos.anio_transcurrido(None) is None
    assert avisos.bucle in MANIFIESTO.tareas and "conversaciones.v1" in MANIFIESTO.aprovecha
    assert not MANIFIESTO.errores()


def test_la_foto_viaja_en_la_tarjeta_como_json():
    """La foto se guarda en la tarjeta del aviso (JSON en la base del chat): debe ir y volver igual."""
    f = _foto()
    assert json.loads(json.dumps(f)) == f
    assert copy.deepcopy(f) == f
