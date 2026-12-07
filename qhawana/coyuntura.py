"""qhawana/coyuntura.py — los datos de publicación frecuente en el tema «Observatorio», cada día y con su GIF (2026-11-14,
Edison: «que el Observatorio se actualice solo y a diario con los datos más recientes y envíe al grupo los datos
nuevos»; «me gustó mucho este GIF, debemos mandar el GIF de preferencia»).

Qué mira: `coyuntura.json` en la carpeta de datos del Observatorio, que escribe datafw (`connectors/bcrp/main.py
coyuntura`: gasto, inversión, crédito y tributos de Ayacucho, lo nacional y lo complementario; la tabla razonada de
qué datos, de qué fuente, con qué prioridad y frecuencia está en datafw `docs/coyuntura.md`).

Qué va (2026-11-14, `motivo`, puro): lo de prioridad 1 (Ayacucho) y 2 (nacional), siempre que hay dato nuevo; lo de 3,
solo si el despacho trabaja uno de sus temas (`qhawana/contexto.py`) o si su último cambio pasa su umbral; el aviso dice
por qué llega. La serie en escalones (la tasa de referencia) se dibuja por sus quiebres. La fuente, en APA 7 (`cita` de
datafw). El diseño entero: `docs/envios-del-observatorio.md`.

Cuándo publica (`novedad`, puro): por cada indicador, si su último periodo es MÁS NUEVO que el del último aviso de ese
indicador (nunca repite un dato), y, en los que se publican cada día aunque no cambien (`SOLO_SI_CAMBIA`: la tasa de
referencia), solo si cambió la cifra. A lo más `MAX_POR_PASADA` avisos por pasada (el resto, en la siguiente): encender
el envío no suelta ocho mensajes de golpe.

Qué publica: UN aviso por dato, con el video corto de la serie (`qhawana/video.py`; Telegram lo muestra como GIF) y, si
no hay con qué armarlo (sin ffmpeg, menos de tres datos), la imagen fija de la serie. El texto no interpreta: la cifra,
su periodo, la variación frente al anterior y la fuente con su serie.

Dónde queda lo avisado: en la tarjeta del propio aviso (`tarjeta.observatorio.coyuntura` = {clave, periodo, valor}),
con la entidad `observatorio:coyuntura-<clave>`: cada anfitrión (producción, la prueba) compara con SU chat.

El interruptor: el envío está APAGADO de fábrica (QHAWANA_COYUNTURA_ENVIAR=0). Lo enciende quien administra el bot con
«observatorio.v1» `coyuntura_encender(True)`, que lo guarda en `QHAWANA_DIR/ajustes.json`; la revisión y la caché corren
igual, encendido o no (así el Observatorio tiene el dato del día aunque no se avise).

Cuándo corre (`bucle_coyuntura`, una tarea del módulo como los avisos del presupuesto y la programación del día de Minka): cada
`QHAWANA_COYUNTURA_HORAS` dentro de la ventana (de QHAWANA_COYUNTURA_DESDE a QHAWANA_COYUNTURA_HASTA, hora de Lima).

    python -m qhawana.coyuntura --salida DIR                 # simula: pone al día y deja en DIR el texto y el video
    python -m qhawana.coyuntura --salida DIR --coyuntura F   # con un coyuntura.json dado (sin red ni datafw)
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from qhawana import config as cfg
from qhawana.apa import CURSIVA

log = logging.getLogger("qillqa.observatorio")

TEMA_CHAT = "observatorio"
PREFIJO = "observatorio:coyuntura-"
RUTA = "/observatorio"
SOLO_SI_CAMBIA = ("tasa-de-referencia",)   # su serie diaria repite la cifra hasta que el Directorio la cambia
MAX_POR_PASADA = 3
LIMITE_DATAFW = 180                        # segundos para poner al día la coyuntura
MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic")
MESES_LARGOS = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre",
                "noviembre", "diciembre")


# ── lo puro ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def ultimo(ind: dict) -> tuple[str, float] | None:
    puntos = ind.get("puntos") or []
    return (str(puntos[-1][0]), float(puntos[-1][1])) if puntos else None


def etiqueta(periodo: str, larga: bool = False) -> str:
    """«2026-11-12» → «12 nov 2026» (larga: «12 de noviembre de 2026»); «2026-10» → «oct 2026» («octubre de 2026»)."""
    partes = str(periodo).split("-")
    try:
        anio, mes = int(partes[0]), int(partes[1])
    except (IndexError, ValueError):
        return str(periodo)
    nombre = (MESES_LARGOS if larga else MESES)[mes - 1]
    if len(partes) == 3:
        return f"{int(partes[2])} de {nombre} de {anio}" if larga else f"{int(partes[2])} {nombre} {anio}"
    return f"{nombre} de {anio}" if larga else f"{nombre} {anio}"


def posicion(periodo: str) -> float:
    """El lugar del periodo en el eje del tiempo: el año con su fracción (días o meses)."""
    partes = str(periodo).split("-")
    if len(partes) == 3:
        d = date.fromisoformat(periodo)
        return d.year + (d.timetuple().tm_yday - 1) / 366
    return int(partes[0]) + (int(partes[1]) - 1) / 12


def decimales(ind: dict) -> int:
    """Los decimales con que se muestra el indicador (los que declara datafw; 2 si no dice)."""
    try:
        return max(0, min(4, int(ind.get("dec"))))
    except (TypeError, ValueError):
        return 2


def cifra(v: float, dec: int) -> str:
    """Como la web (Intl es-PE): coma de miles y punto decimal."""
    return f"{v:,.{max(0, int(dec))}f}"


def novedad(ind: dict, avisado: dict | None) -> bool:
    """¿El último dato del indicador aún no se avisó? Más nuevo que el del último aviso y, en `SOLO_SI_CAMBIA`, con otra
    cifra (como se muestra)."""
    u = ultimo(ind)
    if u is None:
        return False
    if not avisado:
        return True
    if u[0] <= str(avisado.get("periodo") or ""):
        return False
    if ind.get("clave") in SOLO_SI_CAMBIA:
        dec = decimales(ind)
        return avisado.get("valor") is None or cifra(u[1], dec) != cifra(float(avisado["valor"]), dec)
    return True


def escalones(puntos: list) -> list:
    """Una serie que cambia en escalones (la tasa de referencia: se publica cada día hábil y cambia a lo más una vez al
    mes) → solo sus quiebres: el primer día, y en cada cambio el último día de la cifra vieja y el primero de la nueva,
    y el último día. Unidos por rectas, dibujan los escalones sin cientos de puntos repetidos (puro)."""
    if len(puntos) < 3:
        return list(puntos)
    salida = [puntos[0]]
    for anterior, actual in zip(puntos, puntos[1:]):
        if float(actual[1]) != float(anterior[1]):
            if salida[-1] != anterior:
                salida.append(anterior)
            salida.append(actual)
    if salida[-1] != puntos[-1]:
        salida.append(puntos[-1])
    return salida


def _meses(desde: str, hasta: str) -> int:
    a, b = str(desde).split("-"), str(hasta).split("-")
    return max(1, (int(b[0]) - int(a[0])) * 12 + int(b[1]) - int(a[1]))


def tramo(ind: dict) -> str:
    """«últimos 60 días», «últimos 24 meses» o, en escalones, los meses que cubre la serie («últimos 25 meses»)."""
    puntos = ind.get("puntos") or []
    if ind.get("forma") == "escalon" and len(puntos) > 1:
        return f"últimos {_meses(puntos[0][0], puntos[-1][0])} meses"
    return f"últimos {len(puntos)} {'días' if ind.get('frecuencia') == 'diaria' else 'meses'}"


def serie_dibujada(ind: dict) -> list:
    """Los puntos (periodo ISO, valor) que se dibujan: todos, o los quiebres si la serie va en escalones."""
    puntos = [(str(p), float(v)) for p, v in ind.get("puntos") or []]
    return escalones(puntos) if ind.get("forma") == "escalon" else puntos


def cita_texto(ind: dict, cursiva: tuple[str, str] = ("", "")) -> str:
    """La referencia APA 7 de la serie: la que arma datafw (`cita`, desde coyuntura.json versión 2) o, con un archivo
    viejo, la que sale de lo que trae. Con `cursiva` (2026-11-14: «_», «_» para el chat y Telegram), el título marcado."""
    c = ind.get("cita")
    abre, cierra = cursiva
    if isinstance(c, dict) and abre and all(c.get(k) for k in ("autor", "anio", "titulo", "descripcion", "base", "recuperado", "url")):
        return (f"{c['autor']}. ({c['anio']}). {abre}{c['titulo']}{cierra} {c['descripcion']}. {c['base']}. "
                f"Recuperado el {c['recuperado']}, de {c['url']}")
    if isinstance(c, dict) and c.get("texto"):
        return str(c["texto"])
    codigo = str(ind.get("codigo") or "")
    carpeta = "diarias" if ind.get("frecuencia") == "diaria" else "mensuales"
    anio = str(ind.get("consultado") or "")[:4] or str(date.today().year)
    titulo = str(ind.get("titulo_fuente") or ind.get("nombre") or ind.get("clave") or "").replace(" - ", ": ", 1)
    serie = f" (Serie {codigo})" if codigo else ""
    return (f"Banco Central de Reserva del Perú. ({anio}). {titulo}{serie} [Conjunto de datos]. BCRPData. "
            f"https://estadisticas.bcrp.gob.pe/estadisticas/series/{carpeta}/resultados/{codigo}/html")


def fuente_pie(ind: dict) -> str:
    """La fuente al pie del gráfico, breve y con la forma de la cita: «BCRP (2026). BCRPData, serie PD12301MD»."""
    anio = str((ind.get("cita") or {}).get("anio") or str(ind.get("consultado") or "")[:4] or date.today().year)
    origen = f", con datos de {ind['origen']}" if ind.get("origen") else ""
    return f"BCRP ({anio}). BCRPData, serie {ind.get('codigo') or ''}{origen}".rstrip()


def dibujo(ind: dict) -> dict:
    """Lo que el video y la imagen de la serie necesitan: puntos con su etiqueta, posiciones, títulos y fuente."""
    serie = serie_dibujada(ind)
    puntos = [(etiqueta(p), v) for p, v in serie]
    posiciones = [posicion(p) for p, _v in serie]
    sub = " · ".join(x for x in (ind.get("ambito"), ind.get("unidad"), tramo(ind)) if x)
    return {"puntos": puntos, "posiciones": posiciones, "titulo": ind.get("nombre") or ind.get("clave", ""),
            # La referencia APA 7 entera, con el título marcado para la cursiva (2026-11-16: antes, la forma breve).
            "subtitulo": sub, "fuente": cita_texto(ind, CURSIVA)}


# ── qué se manda: prioridad, contexto de la entidad y coyuntura nacional ─────────────────────────────────────────────

def prioridad(ind: dict) -> int:
    """1 Ayacucho, 2 nacional, 3 complementario (lo declara datafw); un archivo viejo sin el campo cuenta como 2."""
    try:
        return int(ind.get("prioridad") or 2)
    except (TypeError, ValueError):
        return 2


def supera_umbral(ind: dict) -> bool:
    """¿El último cambio pasa el umbral que datafw declara (en la unidad del indicador)? La coyuntura nacional: un salto
    del tipo de cambio o de la inflación del mes llega aunque nadie en el despacho trabaje el tema."""
    try:
        umbral = float(ind.get("umbral"))
    except (TypeError, ValueError):
        return False
    serie = serie_dibujada(ind)
    return len(serie) >= 2 and abs(serie[-1][1] - serie[-2][1]) >= umbral


def motivo(ind: dict, temas: dict | None) -> dict | None:
    """Por qué se manda un dato (puro): {tipo: «básico» | «despacho» | «coyuntura», temas: [tema]}; None si no va.
    Lo de prioridad 1 y 2 va siempre; lo de 3, si el despacho trabaja uno de sus temas o si pasó su umbral."""
    tocados = [t for t in ind.get("temas") or [] if t in (temas or {})]
    if prioridad(ind) <= 2:
        return {"tipo": "basico", "temas": tocados}
    if tocados:
        return {"tipo": "despacho", "temas": tocados}
    if supera_umbral(ind):
        return {"tipo": "coyuntura", "temas": []}
    return None


def orden(ind: dict, mot: dict) -> tuple:
    """Primero Ayacucho, luego lo nacional; dentro de cada uno, lo que toca el trabajo de la entidad."""
    return (prioridad(ind) if mot["tipo"] == "basico" else 2.5, -len(mot["temas"]), str(ind.get("clave")))


def linea_motivo(ind: dict, mot: dict | None, temas: dict | None) -> str:
    """La línea que dice por qué llega el dato (sin interpretar): el tema de la entidad que lo toca o el umbral."""
    from qhawana.contexto import explicar

    if not mot:
        return ""
    if mot["temas"]:
        nombres = [explicar(temas[t]) for t in mot["temas"] if t in (temas or {})]
        return "📌 Va con lo que trabaja el despacho: " + "; ".join(nombres) + "." if nombres else ""
    if mot["tipo"] == "coyuntura":
        return (f"📌 Va por la coyuntura: el último cambio pasa de {cifra(float(ind['umbral']), decimales(ind))} "
                f"{ind.get('unidad') or ''}.").replace(" .", ".")
    return ""


def cambio_texto(ind: dict) -> str:
    """La variación frente al dato anterior; en escalones, frente a la cifra que regía antes y desde cuándo regía."""
    from qhawana.video import variacion

    dec, unidad = decimales(ind), str(ind.get("unidad") or "")
    if ind.get("forma") != "escalon":
        return variacion([(etiqueta(p), float(v)) for p, v in ind.get("puntos") or []], unidad, dec)
    puntos = [(str(p), float(v)) for p, v in ind.get("puntos") or []]
    if len(puntos) < 2:
        return ""

    def inicio(hasta: int) -> int:   # dónde empieza la racha de cifras iguales que termina en `hasta`
        i = hasta
        while i > 0 and puntos[i - 1][1] == puntos[hasta][1]:
            i -= 1
        return i

    actual = inicio(len(puntos) - 1)
    if actual == 0:
        return f"Sin cambio desde el {etiqueta(puntos[0][0])} (el primer dato de la serie)"
    if actual < len(puntos) - 1:
        return f"Sin cambio desde el {etiqueta(puntos[actual][0])}"
    rige = etiqueta(puntos[inicio(actual - 1)][0])
    texto = variacion([(rige, puntos[actual - 1][1]), (etiqueta(puntos[-1][0]), puntos[-1][1])], unidad, dec)
    return texto.replace(f"que en {rige}", f"que la cifra vigente desde el {rige}")


def mensaje(ind: dict, con_video: bool, temas: dict | None = None, mot: dict | None = None) -> str:
    """El aviso (puro), con las *negritas* del chat: el dato, su variación, por qué llega y la referencia APA 7."""
    from qhawana.video import con_unidad

    periodo, valor = ultimo(ind)
    dec = decimales(ind)
    unidad = str(ind.get("unidad") or "")
    lineas = [f"• *{con_unidad(cifra(valor, dec), unidad)}*"]
    cambio = cambio_texto(ind)
    if cambio:
        lineas.append(f"• {cambio}")
    bloques = [
        f"{'🎬' if con_video else '📊'} *Observatorio · {ind.get('nombre') or ind.get('clave')}*\n"
        f"{ind.get('ambito') or 'Perú'} · dato {'del' if len(periodo) == 10 else 'de'} {etiqueta(periodo, larga=True)}",
        "\n".join(lineas),
    ]
    porque = linea_motivo(ind, mot, temas)
    if porque:
        bloques.append(porque)
    origen = f"\nDatos de origen: {ind['origen']}." if ind.get("origen") else ""
    bloques.append(f"🏛️ *Fuente*\n{cita_texto(ind, ('_', '_'))}{origen}")
    return "\n\n".join(bloques)


_ENTIDAD = re.compile(r"^[\w-]{1,40}$")   # lo que el chat (Rimay) acepta tras «observatorio:»


def entidad_valida(clave: str) -> bool:
    """¿«observatorio:coyuntura-<clave>» es una entidad que el chat guarda? Rimay acepta hasta 40 caracteres tras los dos
    puntos; con una más larga guarda el aviso sin entidad, no lo encuentra al buscar lo avisado y lo repetiría."""
    return bool(_ENTIDAD.match((PREFIJO + str(clave or "")).split(":", 1)[1]))


def en_ventana(ahora_local: datetime, desde: int, hasta: int) -> bool:
    return desde <= ahora_local.hour < hasta


# ── el interruptor (ajustes.json) ──────────────────────────────────────────────────────────────────────────────────

def _ruta_ajustes() -> Path | None:
    return cfg.carpeta() / "ajustes.json" if cfg.carpeta() is not None else None


def ajuste() -> dict:
    """{enviar, origen, cambiado, por}: el de `ajustes.json` si existe; si no, el de fábrica (QHAWANA_COYUNTURA_ENVIAR)."""
    ruta = _ruta_ajustes()
    try:
        guardado = json.loads(ruta.read_text(encoding="utf-8")).get("coyuntura") if ruta else None
    except (OSError, ValueError, AttributeError):
        guardado = None
    if isinstance(guardado, dict) and isinstance(guardado.get("enviar"), bool):
        return {"enviar": guardado["enviar"], "origen": "ajuste", "cambiado": guardado.get("cambiado"),
                "por": guardado.get("por", "")}
    return {"enviar": bool(cfg.config.qhawana_coyuntura_enviar), "origen": "fábrica", "cambiado": None, "por": ""}


def encender(enviar: bool, por: str = "") -> dict:
    """Guarda el interruptor del envío en `ajustes.json` (por un temporal que se renombra). → el ajuste vigente."""
    ruta = _ruta_ajustes()
    if ruta is None:
        raise ValueError("El Observatorio no tiene configurada su carpeta de datos (QHAWANA_DIR).")
    try:
        todo = json.loads(ruta.read_text(encoding="utf-8"))
        todo = todo if isinstance(todo, dict) else {}
    except (OSError, ValueError):
        todo = {}
    todo["coyuntura"] = {"enviar": bool(enviar), "cambiado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                         "por": str(por or "")[:80]}
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fd, nombre = tempfile.mkstemp(prefix=".ajustes-", suffix=".json", dir=ruta.parent)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(json.dumps(todo, ensure_ascii=False, indent=1) + "\n")
    os.replace(nombre, ruta)
    log.info("Coyuntura del Observatorio: envío %s (%s)", "encendido" if enviar else "apagado", por or "sin nombre")
    return ajuste()


# ── leer, poner al día, dibujar ─────────────────────────────────────────────────────────────────────────────────────

def leer(ruta: Path) -> dict | None:
    try:
        datos = json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return datos if isinstance(datos, dict) and isinstance(datos.get("indicadores"), list) else None


def refrescar() -> int:
    """Pone al día `coyuntura.json` con datafw (su caché decide qué se pide de verdad). → el código de salida."""
    conector, datos, cache = cfg.conector_bcrp(), cfg.carpeta_datos(), cfg.carpeta_coyuntura()
    if conector is None or not conector.is_file() or datos is None:
        log.warning("Coyuntura del Observatorio: sin datafw (DATAFW_DIR) o sin QHAWANA_DIR")
        return 1
    try:
        r = subprocess.run([sys.executable, str(conector), "coyuntura", "--salida", str(datos), "--cache", str(cache)],
                           cwd=conector.parent, capture_output=True, text=True, timeout=LIMITE_DATAFW)
    except subprocess.TimeoutExpired:
        log.warning("Coyuntura del Observatorio: datafw pasó de %s s", LIMITE_DATAFW)
        return 1
    if r.returncode:
        log.warning("Coyuntura del Observatorio: datafw salió con %s: %s", r.returncode, (r.stdout + r.stderr)[-600:])
    return r.returncode


def medios(ind: dict, carpeta: Path) -> tuple[Path | None, bool]:
    """El archivo del aviso: el video (y True) o, si no se puede armar, la imagen fija (y False); (None, False) si
    tampoco hay imagen."""
    d = dibujo(ind)
    try:
        from qhawana import graficos, video
    except ImportError:   # sin Pillow no hay con qué dibujar
        return None, False
    try:
        ruta = video.hacer(carpeta / "videos", f"coyuntura-{ind['clave']}", str(ind.get("territorio") or ""), "",
                           d["puntos"], d["titulo"], d["subtitulo"], d["fuente"], decimales(ind),
                           str(ind.get("unidad") or ""), str(ind.get("ambito") or ""), d["posiciones"],
                           cambio=cambio_texto(ind) if ind.get("forma") == "escalon" else None)
    except ValueError:    # ffmpeg falló o tardó: la imagen
        log.warning("Coyuntura del Observatorio: sin video para %s; va la imagen", ind.get("clave"))
        ruta = None
    if ruta:
        return ruta, True
    png = graficos.serie(d["puntos"], d["titulo"], d["subtitulo"], d["fuente"], decimales(ind), d["posiciones"])
    if not png:
        return None, False
    periodo = ultimo(ind)[0]
    destino = carpeta / f"coyuntura-{ind['clave']}-{periodo}.png"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(png)
    return destino, False


# ── el chat ─────────────────────────────────────────────────────────────────────────────────────────────────────────

async def avisado(chat, clave: str) -> dict | None:
    """Lo del último aviso de un indicador ({clave, periodo, valor}), o None si nunca se avisó."""
    for m in reversed(await chat.del_sistema(PREFIJO + clave) or []):
        c = ((m.get("tarjeta") or {}).get("observatorio") or {}).get("coyuntura") or {}
        if c.get("periodo"):
            return c
    return None


async def pasada(chat=None, ahora: datetime | None = None, actualizar: bool = True) -> dict:
    """Una revisión: pone al día los datos y, con el envío encendido, publica cada dato nuevo con su GIF."""
    ahora = ahora or datetime.now(timezone.utc)
    datos = cfg.carpeta_datos()
    if datos is None:
        return {"estado": "sin carpeta"}
    if actualizar:
        await asyncio.to_thread(refrescar)
    coy = await asyncio.to_thread(leer, datos / "coyuntura.json")
    if coy is None:
        return {"estado": "sin datos"}
    if not ajuste()["enviar"]:
        return {"estado": "apagado", "indicadores": len(coy["indicadores"])}
    if chat is None:
        from tiqsi.modulo import opcional

        chat = opcional("conversaciones.v1")
    if chat is None:
        return {"estado": "sin chat"}
    from qhawana import contexto

    temas = await contexto.temas_activos()
    nuevos = []
    for ind in coy["indicadores"]:
        if not ind.get("clave"):
            continue
        if not entidad_valida(ind["clave"]):   # sin entidad el chat no la recuerda: se repetiría en cada pasada
            log.warning("Coyuntura del Observatorio: la clave «%s» no cabe en la entidad del chat; no se avisa", ind["clave"])
            continue
        mot = motivo(ind, temas)
        if mot and novedad(ind, await avisado(chat, ind["clave"])):
            nuevos.append((ind, mot))
    if not nuevos:
        return {"estado": "sin novedad", "temas": list(temas)}
    nuevos.sort(key=lambda im: orden(*im))
    canal = await chat.canal(TEMA_CHAT) or await chat.canal("general")
    if not canal:
        return {"estado": "sin tema"}
    publicados = []
    for ind, mot in nuevos[:MAX_POR_PASADA]:
        archivo, es_video = await asyncio.to_thread(medios, ind, cfg.carpeta_avisos())
        periodo, valor = ultimo(ind)
        mid = await chat.publicar_sistema({
            "canal_id": canal["id"], "entidad": PREFIJO + ind["clave"], "texto": mensaje(ind, es_video, temas, mot),
            "acciones": [{"texto": "Abrir el Observatorio", "ruta": RUTA}],
            "tarjeta": {"estilo": "mensaje", "firma": "Observatorio",
                        "observatorio": {"coyuntura": {"clave": ind["clave"], "periodo": periodo, "valor": valor}}},
            "adjuntos": [{"nombre": archivo.name, "ruta": str(archivo)}] if archivo else [],
        })
        log.info("Coyuntura del Observatorio: %s %s publicado (mensaje %s, %s)", ind["clave"], periodo, mid,
                 "video" if es_video else "imagen" if archivo else "sin archivo")
        publicados.append(ind["clave"])
    return {"estado": "publicado", "publicados": publicados, "temas": list(temas),
            "pendientes": [i["clave"] for i, _m in nuevos[MAX_POR_PASADA:]]}


async def bucle_coyuntura(_anfitrion=None) -> None:
    """La tarea del módulo: una revisión cada `QHAWANA_COYUNTURA_HORAS` dentro de la ventana; se apaga con
    QHAWANA_COYUNTURA=0 (o QHAWANA_AVISOS=0)."""
    c = cfg.config
    if not (c.qhawana_avisos and c.qhawana_coyuntura):
        log.info("Coyuntura del Observatorio apagada (QHAWANA_AVISOS o QHAWANA_COYUNTURA en 0).")
        return
    try:
        zona = ZoneInfo(c.qhawana_zona)
    except Exception:  # noqa: BLE001 — una zona mal escrita no detiene el módulo
        zona = ZoneInfo("America/Lima")
    await asyncio.sleep(c.qhawana_avisos_espera + 60)   # después de la primera pasada del presupuesto
    while True:
        if en_ventana(datetime.now(zona), c.qhawana_coyuntura_desde, c.qhawana_coyuntura_hasta):
            try:
                r = await pasada()
                log.info("Coyuntura del Observatorio: %s", r.get("estado"))
            except Exception:  # noqa: BLE001 — un dato roto no detiene el bucle
                log.exception("La revisión de la coyuntura del Observatorio falló")
        await asyncio.sleep(max(600.0, c.qhawana_coyuntura_horas * 3600))


# ── la simulación ───────────────────────────────────────────────────────────────────────────────────────────────────

def _principal(argv: list[str]) -> int:
    import argparse

    p = argparse.ArgumentParser(prog="python -m qhawana.coyuntura",
                                description="Simula los avisos de la coyuntura: su texto y su video (no publica).")
    p.add_argument("--salida", type=Path, required=True, help="dónde dejar los textos, videos e imágenes")
    p.add_argument("--coyuntura", type=Path, help="un coyuntura.json dado (sin él, se pone al día el de QHAWANA_DIR)")
    p.add_argument("--solo", help="claves separadas por coma")
    a = p.parse_args(argv)
    if a.coyuntura is None:
        if cfg.carpeta_datos() is None:
            print("Falta QHAWANA_DIR (la carpeta de los datos del observatorio).", file=sys.stderr)
            return 1
        refrescar()
    coy = leer(a.coyuntura or cfg.carpeta_datos() / "coyuntura.json")
    if coy is None:
        print("No hay coyuntura.json que leer.", file=sys.stderr)
        return 1
    a.salida.mkdir(parents=True, exist_ok=True)
    for ind in coy["indicadores"]:
        if a.solo and ind.get("clave") not in a.solo.split(","):
            continue
        if ultimo(ind) is None:
            continue
        archivo, es_video = medios(ind, a.salida)
        mot = motivo(ind, {})
        texto = mensaje(ind, es_video, {}, mot) + ("" if mot else "\n(prioridad 3: solo va con el contexto o el umbral)")
        (a.salida / f"{ind['clave']}.txt").write_text(texto + "\n", encoding="utf-8")
        print(f"{texto}\n  → {archivo or 'sin archivo'}\n")
    print(f"(simulación: el envío está {'encendido' if ajuste()['enviar'] else 'apagado'}; nada se publicó)")
    return 0


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
