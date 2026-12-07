"""tests/test_coyuntura.py — la coyuntura del Observatorio (2026-11-14): cuándo un dato es nuevo (nunca se repite; la tasa
de referencia, solo si cambia), el texto del aviso, el interruptor apagado de fábrica, y una pasada que publica cada dato
nuevo UNA vez, con su video (o su imagen sin ffmpeg) y a lo más `MAX_POR_PASADA` por vuelta. Sin red ni datafw: el
`coyuntura.json` es una muestra con la forma que escribe `connectors/bcrp/main.py coyuntura`; el chat, el doble de
tests/test_avisos.py."""
import asyncio
import json
from datetime import datetime, timezone

import pytest
from PIL import Image

from qhawana import coyuntura, video
from tests.test_avisos import ChatDoble

AHORA = datetime(2026, 11, 14, 15, 0, tzinfo=timezone.utc)


def _ind(clave="tipo-de-cambio", puntos=None, frecuencia="diaria", unidad="S/ por US$", dec=3, ambito="Perú"):
    puntos = puntos if puntos is not None else [["2026-11-10", 3.4157], ["2026-11-11", 3.4108], ["2026-11-12", 3.4058]]
    return {"clave": clave, "codigo": "PD04638PD", "nombre": "Tipo de cambio interbancario, venta", "unidad": unidad,
            "frecuencia": frecuencia, "ambito": ambito, "territorio": "00", "dec": dec,
            "fuente": "BCRP, BCRPData (series estadísticas), serie PD04638PD", "consultado": AHORA.isoformat(),
            "vigente": True, "puntos": puntos}


TASA = _ind("tasa-de-referencia", [["2026-11-11", 4.25], ["2026-11-12", 4.25], ["2026-11-13", 4.5]], unidad="%", dec=2)
IPC = {**_ind("inflacion-mensual-lima", [["2026-08", 0.0668], ["2026-09", 0.1173], ["2026-10", 0.5715]], "mensual", "%", 2,
            "Lima Metropolitana"), "codigo": "PN01271PM", "nombre": "Inflación del mes, Lima Metropolitana",
       "fuente": "BCRP, BCRPData (series estadísticas), serie PN01271PM"}


def _escribir(carpeta, indicadores):
    (carpeta / "datos" / "coyuntura.json").write_text(json.dumps({"version": 1, "indicadores": indicadores}),
                                                      encoding="utf-8")


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    from qhawana import config as cfg

    (tmp_path / "datos").mkdir()
    monkeypatch.setattr(cfg.config, "qhawana_dir", str(tmp_path))
    monkeypatch.setattr(cfg.config, "datafw_dir", "")
    monkeypatch.setattr(cfg.config, "qhawana_coyuntura_enviar", False)
    monkeypatch.setattr(video, "ffmpeg", lambda: None)   # sin ffmpeg: la imagen (el video se prueba en test_video.py)
    return tmp_path


# ── lo puro ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_las_etiquetas_y_el_eje_del_tiempo():
    assert coyuntura.etiqueta("2026-11-12") == "12 nov 2026"
    assert coyuntura.etiqueta("2026-09", larga=True) == "setiembre de 2026"
    assert coyuntura.etiqueta("2026-11-02", larga=True) == "2 de noviembre de 2026"
    assert coyuntura.posicion("2026-07") == pytest.approx(2026.5)
    assert coyuntura.posicion("2026-01-01") == 2026.0


def test_un_dato_es_nuevo_una_sola_vez():
    assert coyuntura.novedad(_ind(), None)
    assert not coyuntura.novedad(_ind(), {"periodo": "2026-11-12", "valor": 3.4058})
    assert coyuntura.novedad(_ind(), {"periodo": "2026-11-11", "valor": 3.4108})
    assert not coyuntura.novedad(_ind(puntos=[]), None)


def test_la_tasa_de_referencia_solo_si_cambia():
    assert coyuntura.novedad(TASA, {"periodo": "2026-11-12", "valor": 4.25})       # pasó de 4.25 a 4.50
    sigue = _ind("tasa-de-referencia", [["2026-11-13", 4.5], ["2026-11-14", 4.5]], unidad="%", dec=2)
    assert not coyuntura.novedad(sigue, {"periodo": "2026-11-13", "valor": 4.5})  # un día más con la misma cifra


def test_el_texto_del_aviso():
    texto = coyuntura.mensaje(IPC, con_video=True)
    assert texto.startswith("🎬 *Observatorio · Inflación del mes, Lima Metropolitana*")
    assert "Lima Metropolitana · dato de octubre de 2026" in texto
    assert "• *0.57 %*" in texto
    assert "0.45 puntos porcentuales más que en set 2026 (0.12 %)" in texto
    # La fuente, en APA 7 (sin la `cita` de datafw, la que sale de lo que trae el archivo viejo)
    assert texto.endswith("🏛️ *Fuente*\nBanco Central de Reserva del Perú. (2026). Inflación del mes, Lima Metropolitana "
                          "(Serie PN01271PM) [Conjunto de datos]. BCRPData. "
                          "https://estadisticas.bcrp.gob.pe/estadisticas/series/mensuales/resultados/PN01271PM/html")
    diario = coyuntura.mensaje(_ind(), con_video=False)
    assert diario.startswith("📊") and "dato del 12 de noviembre de 2026" in diario and "S/ 3.406 por US$" in diario
    assert "—" not in texto + diario and "–" not in texto + diario                     # sin rayas


# ── el interruptor ──────────────────────────────────────────────────────────────────────────────────────────────────

def test_el_envio_esta_apagado_de_fabrica_y_se_enciende_en_ajustes(carpeta):
    assert coyuntura.ajuste() == {"enviar": False, "origen": "fábrica", "cambiado": None, "por": ""}
    hecho = coyuntura.encender(True, "centro de control")
    assert hecho["enviar"] is True and hecho["origen"] == "ajuste" and hecho["por"] == "centro de control"
    guardado = json.loads((carpeta / "ajustes.json").read_text(encoding="utf-8"))
    assert guardado["coyuntura"]["enviar"] is True
    assert coyuntura.encender(False)["enviar"] is False


def test_el_contrato_ofrece_el_interruptor(carpeta):
    from qhawana import contrato

    asyncio.run(contrato.OBSERVATORIO_V1.coyuntura_encender(True, "prueba"))
    assert asyncio.run(contrato.OBSERVATORIO_V1.coyuntura_ajuste())["enviar"] is True
    _escribir(carpeta, [IPC])
    (fila,) = asyncio.run(contrato.OBSERVATORIO_V1.coyuntura())
    assert fila["clave"] == "inflacion-mensual-lima" and fila["periodo"] == "2026-10" and fila["valor"] == 0.5715


# ── la pasada ───────────────────────────────────────────────────────────────────────────────────────────────────────

def test_apagado_no_publica(carpeta):
    _escribir(carpeta, [_ind()])
    chat = ChatDoble()
    chat.ahora = AHORA
    assert asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))["estado"] == "apagado"
    assert chat.publicados == []


def test_encendido_publica_cada_dato_una_vez_con_su_imagen(carpeta):
    coyuntura.encender(True)
    _escribir(carpeta, [_ind(), TASA, IPC])
    chat = ChatDoble()
    chat.ahora = AHORA
    r = asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))
    # Sin prioridad declarada (archivo viejo) todos cuentan como nacionales: van en el orden de su clave
    assert r["estado"] == "publicado" and r["publicados"] == ["inflacion-mensual-lima", "tasa-de-referencia", "tipo-de-cambio"]
    p = next(x for x in chat.publicados if x["entidad"].endswith("tipo-de-cambio"))
    assert p["canal_id"] == 40 and p["entidad"] == "observatorio:coyuntura-tipo-de-cambio"
    assert p["tarjeta"]["observatorio"]["coyuntura"] == {"clave": "tipo-de-cambio", "periodo": "2026-11-12", "valor": 3.4058}
    (adjunto,) = p["adjuntos"]
    with Image.open(adjunto["ruta"]) as im:
        assert im.format == "PNG"
    assert p["texto"].startswith("📊")                                               # sin ffmpeg, la imagen
    # La siguiente vuelta, nada nuevo: no repite. Un día más de tipo de cambio: solo ese.
    assert asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))["estado"] == "sin novedad"
    _escribir(carpeta, [_ind(puntos=[["2026-11-11", 3.4108], ["2026-11-12", 3.4058], ["2026-11-13", 3.401]]), TASA, IPC])
    r = asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))
    assert r["publicados"] == ["tipo-de-cambio"] and len(chat.publicados) == 4


def test_a_lo_mas_tres_por_vuelta(carpeta):
    coyuntura.encender(True)
    muchos = [_ind(f"serie-{i}") for i in range(5)]
    _escribir(carpeta, muchos)
    chat = ChatDoble()
    chat.ahora = AHORA
    r = asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))
    assert len(r["publicados"]) == coyuntura.MAX_POR_PASADA and r["pendientes"] == ["serie-3", "serie-4"]
    assert asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))["publicados"] == ["serie-3", "serie-4"]


def test_con_video_va_el_gif(carpeta, monkeypatch):
    coyuntura.encender(True)
    _escribir(carpeta, [IPC])
    hecho = carpeta / "x.mp4"
    hecho.write_bytes(b"mp4")
    monkeypatch.setattr(video, "hacer", lambda *a, **k: hecho)
    chat = ChatDoble()
    chat.ahora = AHORA
    asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))
    (p,) = chat.publicados
    assert p["adjuntos"] == [{"nombre": "x.mp4", "ruta": str(hecho)}] and p["texto"].startswith("🎬")


def test_la_ventana_del_dia():
    assert coyuntura.en_ventana(datetime(2026, 11, 14, 8, 0), 8, 20)
    assert not coyuntura.en_ventana(datetime(2026, 11, 14, 20, 0), 8, 20)
    assert not coyuntura.en_ventana(datetime(2026, 11, 14, 3, 0), 8, 20)


# ── 2026-11-14: escalones, APA, prioridad y contexto ──────────────────────────────────────────────────────────────────

TASA_LARGA = {**_ind("tasa-de-referencia", [["2025-09-11", 4.5], ["2025-09-12", 4.25], ["2025-09-15", 4.25],
                                             ["2026-11-12", 4.25], ["2026-11-13", 4.5]], unidad="%", dec=2),
              "codigo": "PD12301MD", "forma": "escalon", "prioridad": 2, "temas": ["financiero"]}


def test_la_serie_en_escalones_guarda_solo_sus_quiebres():
    puntos = [("d1", 5.0), ("d2", 5.0), ("d3", 4.75), ("d4", 4.75), ("d5", 4.75), ("d6", 4.5), ("d7", 4.5)]
    assert coyuntura.escalones(puntos) == [("d1", 5.0), ("d2", 5.0), ("d3", 4.75), ("d5", 4.75), ("d6", 4.5), ("d7", 4.5)]
    assert coyuntura.escalones([("a", 1.0), ("b", 1.0)]) == [("a", 1.0), ("b", 1.0)]
    assert coyuntura.tramo(TASA_LARGA) == "últimos 14 meses"
    assert coyuntura.tramo(_ind()) == "últimos 3 días"


def test_el_cambio_en_escalones_dice_desde_cuando_regia_la_cifra():
    assert coyuntura.cambio_texto(TASA_LARGA) == ("0.25 puntos porcentuales más que la cifra vigente desde el 12 set 2025 "
                                                 "(4.25 %)")
    sigue = {**TASA_LARGA, "puntos": TASA_LARGA["puntos"][:4]}
    assert coyuntura.cambio_texto(sigue) == "Sin cambio desde el 12 set 2025"


def test_la_cita_de_datafw_manda_y_el_pie_es_breve():
    cita = {"anio": "2026", "texto": "Banco Central de Reserva del Perú. (2026). T (Serie X) [Conjunto de datos]. BCRPData. "
                                     "Recuperado el 14 de noviembre de 2026, de https://x"}
    ind = {**IPC, "cita": cita, "origen": "INEI"}
    texto = coyuntura.mensaje(ind, con_video=True)
    assert texto.endswith(f"🏛️ *Fuente*\n{cita['texto']}\nDatos de origen: INEI.")
    assert coyuntura.fuente_pie(ind) == "BCRP (2026). BCRPData, serie PN01271PM, con datos de INEI"


def test_que_se_manda_prioridad_contexto_y_umbral():
    ayacucho = {**IPC, "clave": "credito-ayacucho", "prioridad": 1, "temas": ["financiero"]}
    lima = {**IPC, "prioridad": 3, "temas": ["precios"], "umbral": 0.5}
    temas = {"financiero": {"nombre": "crédito y sistema financiero", "cuenta": 2, "por_origen": {"documento": 2}}}
    assert coyuntura.motivo(ayacucho, {}) == {"tipo": "basico", "temas": []}
    assert coyuntura.motivo(ayacucho, temas)["temas"] == ["financiero"]
    assert coyuntura.motivo(lima, {}) is None                                           # 0.45 no pasa de 0.5
    assert coyuntura.motivo({**lima, "umbral": 0.4}, {})["tipo"] == "coyuntura"
    assert coyuntura.motivo(lima, {"precios": {"nombre": "precios", "cuenta": 2}})["tipo"] == "despacho"
    orden = sorted([(lima, {"tipo": "despacho", "temas": ["precios"]}), (TASA_LARGA, coyuntura.motivo(TASA_LARGA, {})),
                    (ayacucho, coyuntura.motivo(ayacucho, {}))], key=lambda im: coyuntura.orden(*im))
    assert [i["clave"] for i, _m in orden] == ["credito-ayacucho", "tasa-de-referencia", "inflacion-mensual-lima"]
    texto = coyuntura.mensaje(ayacucho, True, temas, coyuntura.motivo(ayacucho, temas))
    assert "📌 Va con lo que trabaja el despacho: crédito y sistema financiero (2 documentos)." in texto


def test_la_pasada_manda_lo_complementario_solo_con_contexto(carpeta, monkeypatch):
    from qhawana import contexto

    coyuntura.encender(True)
    lima = {**IPC, "prioridad": 3, "temas": ["precios"], "umbral": 0.5}
    _escribir(carpeta, [lima, {**_ind(), "prioridad": 1}])

    async def sin_temas():
        return {}

    monkeypatch.setattr(contexto, "temas_activos", sin_temas)
    chat = ChatDoble()
    chat.ahora = AHORA
    assert asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))["publicados"] == ["tipo-de-cambio"]

    async def con_precios():
        return {"precios": {"nombre": "precios y costo de vida", "cuenta": 3, "por_origen": {"recibido": 3}}}

    monkeypatch.setattr(contexto, "temas_activos", con_precios)
    r = asyncio.run(coyuntura.pasada(chat, AHORA, actualizar=False))
    assert r["publicados"] == ["inflacion-mensual-lima"]
    assert "precios y costo de vida (3 recibidos)" in chat.publicados[-1]["texto"]


# ── el contexto del despacho (qhawana/contexto.py) ───────────────────────────────────────────────────────────────────

def test_los_temas_de_un_asunto():
    from qhawana.contexto import temas_de

    assert temas_de("Solicito ampliación presupuestal para la obra de agua potable") == {"presupuesto", "inversion"}
    assert temas_de("Plataforma de atención") == set()                 # «plataforma» no es plata
    assert temas_de("Casa de la cultura") == set()                      # «casa» no es CAS
    assert "educacion" in temas_de("Docentes de la UGEL Huamanga")
    assert temas_de("") == set()
    # Falsos positivos que salieron con los asuntos reales del despacho (ensayo del 2026-11-14)
    assert temas_de("Saludo del distrito de Acocro por su aniversario") == set()
    assert temas_de("Biblioteca de inteligencia económica y legislativa") == set()
    assert temas_de("Financiamiento en el marco del crédito suplementario") == {"presupuesto"}


def test_un_tema_activo_pide_asuntos_distintos():
    from qhawana.contexto import activos, explicar

    asuntos = [{"origen": "documento", "texto": "Pedido de presupuesto"},
               {"origen": "documento", "texto": "Pedido de  presupuesto"},          # el mismo asunto no cuenta dos veces
               {"origen": "proyecto", "texto": "Ley del gasto público regional"}]
    t = activos(asuntos)
    assert list(t) == ["presupuesto"] and t["presupuesto"]["cuenta"] == 2
    assert explicar(t["presupuesto"]) == "presupuesto y gasto público (1 documento y 1 proyecto de ley)"
    assert activos(asuntos[:1]) == {}


def test_sin_anfitrion_no_hay_contexto():
    from qhawana.contexto import temas_activos

    assert asyncio.run(temas_activos()) == {}


def test_la_clave_cabe_en_la_entidad_del_chat():
    # Rimay guarda «observatorio:<40 caracteres como mucho>»; una más larga quedaba sin entidad y se repetía (ensayo 2026-11-14)
    assert coyuntura.entidad_valida("inversion-gr-ayacucho")
    assert not coyuntura.entidad_valida("inversion-gobierno-regional-ayacucho")
    assert not coyuntura.entidad_valida("con espacio")


def test_los_temas_del_tipo_de_caso_cuentan_como_si_el_asunto_los_dijera():
    """Un recibido trae los temas de sus fichas de caso (Punku, 2026-11-14): «Saludo y agenda del gremio» no dice
    «empleo», pero su caso de demanda laboral sí; un tema que el Observatorio no conoce se ignora."""
    from qhawana import contexto as ctx

    asuntos = [{"origen": "recibido", "texto": "Saludo y agenda del gremio", "temas": ["empleo", "no_existe"]},
               {"origen": "recibido", "texto": "Reunión protocolar con la federación", "temas": ["empleo"]}]
    activos = ctx.activos(asuntos)
    assert list(activos) == ["empleo"] and activos["empleo"]["cuenta"] == 2
