"""qhawana/avisos.py — los avisos del Observatorio en el chat y en su tema de Telegram (2026-11-09, Edison: «enviar imágenes
o gráficos actualizados periódicamente y cuando haya cambios relevantes, por ejemplo en los presupuestos… presentación
clara, elegante y profesional»).

Qué mira: la ejecución del presupuesto que datafw entrega (`ejecucion-presupuestal-departamental`, la Consulta Amigable
del MEF), en los datos ya exportados (`QHAWANA_DIR/datos`): el avance (devengado sobre PIM) por nivel de gobierno y por
departamento, el PIM y el devengado del año en curso y la fecha de su corte. Las variables se buscan por regla (estudio y
nombre exacto, como `web/src/componentes/observatorio/fiscal.ts`), nunca por clave.

Cuándo avisa (`decidir`, puro): la primera vez; cuando la HUELLA de esas cifras cambió y el cambio es relevante (un
corte nuevo, un año nuevo, el avance de un nivel que se mueve `UMBRAL_AVANCE` puntos o más, el PIM de un nivel que cambia
`UMBRAL_PIM` % o más, un departamento que se mueve `UMBRAL_DEPARTAMENTO` puntos o más); y, aunque nada cambie, cada
`QHAWANA_AVISOS_DIAS` días, el resumen con sus gráficos. Se compara siempre con lo del ÚLTIMO AVISO, no con la pasada
anterior: los cambios pequeños se suman hasta que importan.

Dónde queda lo avisado: en la tarjeta del propio aviso (`tarjeta.observatorio` = {huella, foto}), que el chat devuelve con
`del_sistema`. Así cada anfitrión (producción, la instancia de prueba) compara con SU chat aunque compartan `QHAWANA_DIR`.

Qué publica: `publicar_sistema` de «conversaciones.v1» en el tema «observatorio» (o, donde aún no existe, en el General),
con el texto (`mensaje`, puro), el botón al laboratorio fiscal y los dos gráficos (`qhawana/graficos.py`) como `adjuntos`,
que el chat sube debajo del aviso en Telegram. Lo que se muestra no interpreta: cifras, diferencias y puestos.

    python -m qhawana.avisos                 # simula: el texto y los gráficos en <QHAWANA_DIR>/avisos/simulacion
    python -m qhawana.avisos --salida DIR    # los gráficos de la simulación en DIR
"""
from __future__ import annotations

import asyncio
import gzip
import hashlib
import json
import logging
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from qhawana import config as cfg
from qhawana.apa import CURSIVA, partes as partes_apa, referencia, texto as texto_apa

log = logging.getLogger("qillqa.observatorio")

ESTUDIO = "ejecucion-presupuestal-departamental"
ENTIDAD = "observatorio:presupuesto"
TEMA_CHAT = "observatorio"
RUTA_FISCAL = "/observatorio?vista=fiscal&sec=presupuesto"
PERU = "00"
NIVELES = (("todos", "Todos los niveles", "todos los niveles de gobierno"),
           ("nacional", "Gobierno nacional", "gobierno nacional"),
           ("regional", "Gobiernos regionales", "gobiernos regionales"),
           ("local", "Gobiernos locales", "gobiernos locales"))
UMBRAL_AVANCE = 0.5          # puntos porcentuales del avance de un nivel
UMBRAL_PIM = 1.0             # % de cambio del PIM de un nivel (créditos suplementarios, transferencias)
UMBRAL_DEPARTAMENTO = 2.0    # puntos porcentuales del avance de un departamento
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre",
         "diciembre")
GUARDAR_GRAFICOS_DIAS = 60   # los PNG de avisos más viejos se borran (el chat ya no los vuelve a subir)


# ── leer lo que datafw entregó ──────────────────────────────────────────────────────────────────────────────────────

def _json(ruta: Path) -> dict:
    gz = ruta.with_name(ruta.name + ".gz")
    if ruta.is_file():
        return json.loads(ruta.read_text(encoding="utf-8"))
    return json.loads(gzip.decompress(gz.read_bytes()).decode("utf-8"))


def leer(carpeta_datos: Path) -> tuple[dict, dict]:
    """→ (indice, tema fiscal) de la carpeta de datos del Observatorio."""
    return _json(carpeta_datos / "indice.json"), _json(carpeta_datos / "tema-fiscal.json")


def _variable(indice: dict, nombre: str) -> dict | None:
    return next((v for v in indice.get("variables", []) if any(x.get("e") == ESTUDIO and x.get("n") == nombre for x in [v, *(v.get("tambien") or [])])), None)


def _ind(fiscal: dict, v: dict | None, terr: str) -> dict | None:
    fila = next((r for r in (v or {}).get("r", []) if r[0] == terr), None)
    return (fiscal.get("ind", {}).get(fila[5] if len(fila) > 5 else v.get("e")) or {}).get(fila[1]) if fila else None


def _curva(ind: dict | None) -> list[tuple[int, float]]:
    """La curva principal (la más larga) de un indicador, como [(año, valor)] ordenada; sin lo que no es número."""
    if not ind:
        return []
    puntos = max((ind.get("c") or {}).values(), key=len, default=[])
    salida = []
    for periodo, valor in puntos:
        try:
            salida.append((int(str(periodo)[:4]), float(valor)))
        except (TypeError, ValueError):
            continue
    return sorted(salida)


def _en(fiscal: dict, v: dict | None, terr: str, anio: int) -> float | None:
    return next((x for a, x in _curva(_ind(fiscal, v, terr)) if a == anio), None)


def extraer(indice: dict, fiscal: dict) -> dict | None:
    """La FOTO de la ejecución del año más reciente (pura): {anio, corte, niveles{k: {avance, pim, dev}},
    departamentos{código: {n, avance}}, fuente}. None si datafw no trae la ejecución presupuestal."""
    v_avance = _variable(indice, f"Avance de la ejecución del gasto, {NIVELES[0][2]}")
    curva = _curva(_ind(fiscal, v_avance, PERU))
    if not curva:
        return None
    anio = curva[-1][0]
    ind = _ind(fiscal, v_avance, PERU) or {}
    co = ind.get("co") or {}
    corte = co.get("fecha") if str(co.get("periodo", "")) == str(anio) else None
    niveles = {}
    for k, _n, sufijo in NIVELES:
        niveles[k] = {
            "avance": _en(fiscal, _variable(indice, f"Avance de la ejecución del gasto, {sufijo}"), PERU, anio),
            "pim": _en(fiscal, _variable(indice, f"Presupuesto institucional modificado (PIM), {sufijo}"), PERU, anio),
            "dev": _en(fiscal, _variable(indice, f"Gasto devengado, {sufijo}"), PERU, anio),
        }
    nombres = {t["k"]: t["n"] for t in indice.get("territorios", [])}
    departamentos = {}
    for fila in v_avance.get("r", []):
        codigo = fila[0]
        if len(codigo) == 2 and codigo != PERU:
            valor = _en(fiscal, v_avance, codigo, anio)
            if valor is not None:
                departamentos[codigo] = {"n": nombres.get(codigo, codigo), "avance": valor}
    textos = fiscal.get("textos") or []
    m = ind.get("m") or {}
    fuente = textos[m["publicacion"]] if isinstance(m.get("publicacion"), int) and m["publicacion"] < len(textos) else "MEF"
    # La referencia APA 7 (2026-11-14): la fuente original del paquete con su URL; el pie de los gráficos sigue breve.
    larga = textos[m["fuente"]] if isinstance(m.get("fuente"), int) and m["fuente"] < len(textos) else fuente
    url = textos[m["url"]] if isinstance(m.get("url"), int) and m["url"] < len(textos) else ""
    return {"anio": anio, "corte": corte, "niveles": niveles, "departamentos": dict(sorted(departamentos.items())),
            "fuente": fuente, "cita": referencia(larga, url, str(corte or anio)[:4]),
            # Para el chat y Telegram, el título en _cursiva_ (2026-11-14); la web arma la suya de las partes.
            "cita_chat": texto_apa(partes_apa(larga, url, str(corte or anio)[:4]), ("_", "_")),
            # Para el pie de las imágenes (2026-11-16): la misma referencia con el título marcado para la cursiva.
            "cita_imagen": texto_apa(partes_apa(larga, url, str(corte or anio)[:4]), CURSIVA)}


def huella(foto: dict) -> str:
    """La huella de las series clave (pura): cambia solo si cambia una cifra que se muestra (redondeada como se muestra)."""
    def r(x, d):
        return None if x is None else round(float(x), d)
    clave = {"anio": foto["anio"], "corte": foto.get("corte"),
             "niveles": {k: {"avance": r(n.get("avance"), 1), "pim": r(n.get("pim"), 0), "dev": r(n.get("dev"), 0)}
                         for k, n in sorted(foto["niveles"].items())},
             "departamentos": {k: r(d["avance"], 1) for k, d in sorted(foto["departamentos"].items())}}
    return hashlib.sha256(json.dumps(clave, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


# ── qué cambió y si importa ─────────────────────────────────────────────────────────────────────────────────────────

def _delta(a, b):
    return None if a is None or b is None else b - a


def cambios(anterior: dict | None, nueva: dict) -> dict:
    """Lo que cambió de una foto a otra (pura). Un año nuevo no se compara (el avance vuelve a empezar)."""
    salida = {"anio_nuevo": False, "corte": None, "niveles": [], "pim": [], "departamentos": [], "relevante": False}
    if anterior is None:
        salida["relevante"] = True
        return salida
    if anterior.get("anio") != nueva["anio"]:
        salida.update(anio_nuevo=True, relevante=True)
        return salida
    if anterior.get("corte") != nueva.get("corte"):
        salida["corte"] = (anterior.get("corte"), nueva.get("corte"))
    for k, n, _s in NIVELES:
        a, b = (anterior.get("niveles") or {}).get(k) or {}, nueva["niveles"].get(k) or {}
        d = _delta(a.get("avance"), b.get("avance"))
        if d is not None and abs(d) >= 0.05:
            salida["niveles"].append({"k": k, "n": n, "antes": a["avance"], "ahora": b["avance"], "delta": d})
        if a.get("pim") and b.get("pim") is not None and abs(b["pim"] - a["pim"]) >= 0.5:
            salida["pim"].append({"k": k, "n": n, "antes": a["pim"], "ahora": b["pim"],
                                  "pct": 100 * (b["pim"] - a["pim"]) / a["pim"]})
    previos = anterior.get("departamentos") or {}
    for codigo, d in nueva["departamentos"].items():
        x = _delta((previos.get(codigo) or {}).get("avance"), d["avance"])
        if x is not None and abs(x) >= 0.05:
            salida["departamentos"].append({"k": codigo, "n": d["n"], "delta": x, "ahora": d["avance"]})
    salida["departamentos"].sort(key=lambda d: (-abs(d["delta"]), d["n"]))
    salida["relevante"] = bool(
        salida["corte"]
        or any(abs(x["delta"]) >= UMBRAL_AVANCE for x in salida["niveles"])
        or any(abs(x["pct"]) >= UMBRAL_PIM for x in salida["pim"])
        or any(abs(x["delta"]) >= UMBRAL_DEPARTAMENTO for x in salida["departamentos"]))
    return salida


def decidir(ultimo: dict | None, foto: dict, ahora: datetime, dias: float) -> tuple[str | None, dict]:
    """→ (motivo, cambios). Motivo: «primero» (nunca se avisó), «cambio» (un cambio relevante desde el último aviso),
    «periodico» (pasaron `dias` sin aviso) o None (nada que decir). `ultimo` = {huella, foto, creado_en} del último aviso."""
    if not ultimo or not ultimo.get("foto"):
        return "primero", cambios(None, foto)
    c = cambios(ultimo["foto"], foto)
    if ultimo.get("huella") != huella(foto) and c["relevante"]:
        return "cambio", c
    creado = ultimo.get("creado_en")
    if dias > 0 and (creado is None or ahora - creado >= timedelta(days=dias)):
        return "periodico", c
    return None, c


# ── el texto ────────────────────────────────────────────────────────────────────────────────────────────────────────

def cifra(v: float | None, dec: int = 1) -> str:
    """Como la web (Intl es-PE): coma de miles y punto decimal."""
    return "—" if v is None else f"{v:,.{dec}f}"


def puntos(d: float) -> str:
    return f"{'+' if d >= 0 else '−'}{abs(d):.1f} pp"


def _pct(p: float) -> str:
    return f"{'+' if p >= 0 else '−'}{abs(p):.1f} %"


def fecha_larga(iso: str | None) -> str:
    """«2026-09-30» → «30 de setiembre de 2026»."""
    if not iso:
        return ""
    f = date.fromisoformat(iso[:10])
    return f"{f.day} de {MESES[f.month - 1]} de {f.year}"


def _corte_breve(iso: str | None) -> str:
    if not iso:
        return "cierre del año"
    f = date.fromisoformat(iso[:10])
    return f"{f.day} de {MESES[f.month - 1]}"


def puesto(foto: dict, codigo: str) -> tuple[int, int] | None:
    """El puesto de un departamento por su avance (1 = el que más avanzó) entre los que tienen dato."""
    orden = sorted(foto["departamentos"], key=lambda k: -foto["departamentos"][k]["avance"])
    return (orden.index(codigo) + 1, len(orden)) if codigo in orden else None


def mensaje(foto: dict, c: dict, motivo: str, desde: datetime | None = None, resaltar: str = "") -> str:
    """El aviso (puro), con las *negritas* del chat (Telegram las pinta). Breve: el avance por nivel, lo que cambió desde
    el último aviso, los extremos por departamento y la fuente."""
    nivel = {k: n for k, n, _s in NIVELES}
    delta = {x["k"]: x["delta"] for x in c["niveles"]}
    corte = f"al {fecha_larga(foto['corte'])}" if foto.get("corte") else f"de {foto['anio']}"
    bloques = [f"📊 *Observatorio: ejecución del presupuesto {foto['anio']}*\n"
               f"Avance del gasto público {corte} (lo devengado sobre el PIM)."]
    lineas = ["*Por nivel de gobierno*"]
    for k, n, _s in NIVELES:
        av = foto["niveles"].get(k, {}).get("avance")
        if av is None:
            continue
        extra = f" ({puntos(delta[k])})" if k in delta else ""
        lineas.append(f"• {n}: *{cifra(av)} %*{extra}")
    bloques.append("\n".join(lineas))

    desde_txt = f"el aviso del {desde.day} de {MESES[desde.month - 1]}" if desde else "el último aviso"
    if c.get("anio_nuevo"):
        bloques.append(f"*Año nuevo*\nEmpieza la ejecución de {foto['anio']}: el avance vuelve a contarse desde cero.")
    elif motivo != "primero":
        lineas = []
        if c.get("corte"):
            antes, ahora = c["corte"]
            lineas.append(f"• Nuevo corte: del {_corte_breve(antes)} al {_corte_breve(ahora)}.")
        pim = [x for x in c.get("pim", []) if abs(x["pct"]) >= 0.05]
        total = next((x for x in pim if x["k"] == "todos"), None)
        if total:
            lineas.append(f"• PIM de todos los niveles: S/ {cifra(total['antes'], 0)} → S/ {cifra(total['ahora'], 0)} millones "
                          f"({_pct(total['pct'])}).")
        otros = [x for x in pim if x["k"] != "todos"]
        if otros:
            lineas.append(("• Por nivel: " if total else "• PIM: ")
                          + ", ".join(f"{nivel[x['k']].lower()} {_pct(x['pct'])}" for x in otros) + ".")
        suben = [d for d in c.get("departamentos", []) if d["delta"] > 0][:3]
        if suben:
            lineas.append("• Más avanzaron: " + ", ".join(f"{d['n']} {puntos(d['delta'])}" for d in suben) + ".")
        if lineas:
            bloques.append(f"*Qué cambió desde {desde_txt}*\n" + "\n".join(lineas))
        else:
            bloques.append(f"Sin cambios desde {desde_txt}.")

    deps = sorted(foto["departamentos"].items(), key=lambda kv: -kv[1]["avance"])
    if len(deps) >= 6:
        alto = ", ".join(f"{d['n']} ({cifra(d['avance'])} %)" for _k, d in deps[:3])
        bajo = ", ".join(f"{d['n']} ({cifra(d['avance'])} %)" for _k, d in deps[-3:][::-1])
        lineas = ["*Por departamento*", f"Más avance: {alto}.", f"Menos avance: {bajo}."]
        p = puesto(foto, resaltar) if resaltar else None
        if p:
            d = foto["departamentos"][resaltar]
            lineas.append(f"{d['n']}: *{cifra(d['avance'])} %*, puesto {p[0]} de {p[1]}.")
        bloques.append("\n".join(lineas))
    bloques.append(f"🏛️ *Fuente*\n{foto.get('cita_chat') or foto.get('cita') or foto.get('fuente') or 'MEF'}\n➡️ El detalle, en Observatorio › Fiscal.")
    return "\n\n".join(bloques)


# ── la pasada y el bucle ────────────────────────────────────────────────────────────────────────────────────────────

def _fecha(texto) -> datetime | None:
    if not texto:
        return None
    f = datetime.fromisoformat(str(texto))
    return f if f.tzinfo else f.replace(tzinfo=timezone.utc)


async def ultimo_aviso(chat) -> dict | None:
    """El último aviso del Observatorio que el chat guarda: {huella, foto, creado_en, id}, o None. Se reconoce por su
    tarjeta; primero entre los de su entidad y, si no hay, entre todos los del sistema: Rimay guarda la entidad solo si
    su prefijo es uno de los suyos (`chat._ENTIDAD`), y «observatorio:» aún no lo es (ensayo del 2026-11-09)."""
    for entidad in (ENTIDAD, None):
        for m in reversed(await chat.del_sistema(entidad) or []):
            o = (m.get("tarjeta") or {}).get("observatorio") or {}
            if o.get("foto"):
                return {"huella": o.get("huella"), "foto": o["foto"], "creado_en": _fecha(m.get("creado_en")), "id": m.get("id")}
    return None


def datafw_mas_nuevo(datafw: Path, indice: Path) -> bool:
    """¿datafw publicó un paquete después de la última exportación? (las fechas de sus `indicadores.json`)."""
    if not indice.is_file():
        return True
    limite = indice.stat().st_mtime
    return any(p.stat().st_mtime > limite for p in (datafw / "resultados" / "estudios").glob("*/publicado/*/indicadores.json"))


def limpiar(carpeta: Path, ahora: datetime, dias: int = GUARDAR_GRAFICOS_DIAS) -> int:
    """Borra los gráficos de avisos de más de `dias` (la simulación no se toca). → cuántos."""
    borrados = 0
    for p in carpeta.glob("*.png"):
        if datetime.fromtimestamp(p.stat().st_mtime, timezone.utc) < ahora - timedelta(days=dias):
            p.unlink(missing_ok=True)
            borrados += 1
    return borrados


async def pasada(chat=None, ahora: datetime | None = None) -> dict:
    """Una mirada: regenera si toca, lee la foto, decide y, si hay algo que decir, publica con sus gráficos."""
    from qhawana import graficos

    c = cfg.config
    ahora = ahora or datetime.now(timezone.utc)
    datos = cfg.carpeta_datos()
    if datos is None:
        return {"estado": "sin carpeta"}
    if c.qhawana_regenerar and c.datafw_dir and datafw_mas_nuevo(Path(c.datafw_dir), datos / "indice.json"):
        from qhawana import generar

        codigo = await asyncio.to_thread(generar.generar, None, True)
        log.info("Observatorio: datos regenerados desde datafw (código %s)", codigo)
    if not (datos / "indice.json").is_file() and not (datos / "indice.json.gz").is_file():
        return {"estado": "sin datos"}
    foto = extraer(*await asyncio.to_thread(leer, datos))
    if foto is None:
        return {"estado": "sin ejecución presupuestal"}
    if chat is None:
        from tiqsi.modulo import opcional

        chat = opcional("conversaciones.v1")
    if chat is None:
        return {"estado": "sin chat"}
    ultimo = await ultimo_aviso(chat)
    motivo, cambio = decidir(ultimo, foto, ahora, c.qhawana_avisos_dias)
    if motivo is None:
        log.info("Observatorio: sin novedad desde el aviso %s (huella %s)", ultimo["id"] if ultimo else "-", huella(foto))
        return {"estado": "sin novedad", "huella": huella(foto)}
    canal = await chat.canal(TEMA_CHAT) or await chat.canal("general")
    if not canal:
        return {"estado": "sin tema"}
    carpeta = cfg.carpeta_avisos()
    anterior = ultimo["foto"] if ultimo and not cambio.get("anio_nuevo") else None
    archivos = await asyncio.to_thread(graficos.dibujar, foto, anterior, carpeta, ahora.strftime("%Y%m%d-%H%M"),
                                       c.qhawana_avisos_resaltar)
    h = huella(foto)
    mid = await chat.publicar_sistema({
        "canal_id": canal["id"], "entidad": ENTIDAD,
        "texto": mensaje(foto, cambio, motivo, ultimo["creado_en"] if ultimo else None, c.qhawana_avisos_resaltar),
        "acciones": [{"texto": "Abrir el Observatorio", "ruta": RUTA_FISCAL}],
        "tarjeta": {"estilo": "mensaje", "firma": "Observatorio", "observatorio": {"huella": h, "foto": foto}},
        "adjuntos": [{"nombre": p.name, "ruta": str(p)} for p in archivos],
    })
    try:
        limpiar(carpeta, ahora)
    except OSError:
        log.exception("No se pudieron borrar los gráficos viejos de los avisos")
    log.info("Observatorio: aviso «%s» en %s (mensaje %s, huella %s)", motivo, canal.get("nombre"), mid, h)
    return {"estado": "publicado", "motivo": motivo, "mensaje": mid, "huella": h, "archivos": [str(p) for p in archivos]}


async def bucle(_anfitrion=None) -> None:
    """La tarea del módulo: tras arrancar, una pasada cada `QHAWANA_AVISOS_HORAS`; se apaga con QHAWANA_AVISOS=0."""
    c = cfg.config
    if not c.qhawana_avisos:
        log.info("Avisos del Observatorio apagados (QHAWANA_AVISOS=0).")
        return
    await asyncio.sleep(c.qhawana_avisos_espera)
    while True:
        try:
            await pasada()
        except Exception:  # noqa: BLE001 — un dato roto no detiene el bucle
            log.exception("La pasada de los avisos del Observatorio falló")
        await asyncio.sleep(max(600.0, c.qhawana_avisos_horas * 3600))


# ── la simulación ───────────────────────────────────────────────────────────────────────────────────────────────────

def _principal(argv: list[str]) -> int:
    import argparse

    from qhawana import graficos

    p = argparse.ArgumentParser(prog="python -m qhawana.avisos",
                                description="Simula el aviso del Observatorio: su texto y sus gráficos (no publica).")
    p.add_argument("--salida", type=Path, help="dónde dejar los gráficos (por omisión, <QHAWANA_DIR>/avisos/simulacion)")
    p.add_argument("--anterior", type=Path, help="una foto anterior (JSON) para ver los cambios")
    a = p.parse_args(argv)
    datos = cfg.carpeta_datos()
    if datos is None:
        print("Falta QHAWANA_DIR (la carpeta de los datos del observatorio).", file=sys.stderr)
        return 1
    foto = extraer(*leer(datos))
    if foto is None:
        print("Los datos no traen la ejecución presupuestal.", file=sys.stderr)
        return 1
    anterior = json.loads(a.anterior.read_text(encoding="utf-8")) if a.anterior else None
    ahora = datetime.now(timezone.utc)
    motivo, c = decidir({"foto": anterior, "huella": None, "creado_en": ahora} if anterior else None, foto, ahora, 0)
    salida = a.salida or cfg.carpeta_avisos() / "simulacion"
    archivos = graficos.dibujar(foto, anterior, salida, "simulacion", cfg.config.qhawana_avisos_resaltar)
    print(mensaje(foto, c, motivo or "periodico", None, cfg.config.qhawana_avisos_resaltar))
    print(f"\n(simulación: motivo «{motivo or 'ninguno'}», huella {huella(foto)}; gráficos en {', '.join(map(str, archivos))})")
    return 0


if __name__ == "__main__":
    raise SystemExit(_principal(sys.argv[1:]))
