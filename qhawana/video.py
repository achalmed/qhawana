"""qhawana/video.py — el video corto de la serie de un indicador (2026-11-10, Edison: «videos bien cortitos sobre el
comportamiento histórico o temporal de una variable… muy ejecutivo y elegante para el despacho»), el de
«observatorio.v1» (`qhawana/contrato.py`, `video`).

Doce segundos y medio en MP4 (1280 × 720, 30 cuadros por segundo, H.264 con yuv420p y `+faststart`, sin audio: lo reproducen
Telegram y cualquier celular), con el MISMO dibujo del PNG de la serie (`graficos.disponer_serie`: título, subtítulo,
ejes, colores, letra y márgenes de los avisos):

1. la entrada (0.5 s): el título, los ejes y la fuente;
2. el dibujo (6.2 s): la línea avanza de izquierda a derecha, periodo a periodo, con la cifra del último punto alcanzado;
3. el destaque (1.5 s): el último punto crece con un halo y su cifra se agranda;
4. el cierre (0.3 s de fundido y 4 s fijo): sobre el gráfico atenuado, la cifra final y, en palabras, su variación
   frente al periodo anterior. El título y la fuente no se mueven. Dura 4 s desde el 2026-11-14 (Edison: «la última
   particita donde sale el dato puntual, demorar un poquito más para que sea leída con detenimiento»; antes 1.5 s): el
   resto no se alarga.

En Telegram, un MP4 sin sonido se muestra como GIF (se repite solo): es el formato preferido de los avisos del tema
«Observatorio» (`qhawana/coyuntura.py`).

Determinista (los mismos datos dan los mismos cuadros), sin IA y sin música. Los cuadros los dibuja Pillow y ffmpeg los
une (por una tubería, a un temporal que se renombra al terminar, con tiempo límite). Lo que se muestra no interpreta:
cifras, periodos y diferencias, sin colores de «bien» o «mal».
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import os
import re
import shutil
import subprocess
import tempfile
import threading
from decimal import Decimal
from pathlib import Path
from typing import Iterator

from PIL import Image, ImageDraw

from qhawana import graficos as g
from qhawana.contrato import cifra, norm

log = logging.getLogger("qhawana.video")

VERSION = 2                       # cambia si cambia el dibujo: los videos guardados se rehacen (2: cierre de 4 s)
ANCHO, ALTO, FPS = 1280, 720, 30
TRAMOS = (("entrada", 0.5), ("dibujo", 6.2), ("destaque", 1.5), ("fundido", 0.3), ("cierre", 4.0))
MINIMO_PUNTOS = 3                 # con menos no hay comportamiento que contar
LIMITE_SEGUNDOS = 90              # para dibujar y unir todos los cuadros
GUARDAR_VIDEOS = 60               # los más recientes que se quedan en la carpeta
_UNO_A_LA_VEZ = threading.Lock()  # un video a la vez: el servidor no se queda sin CPU y dos pedidos iguales no chocan


# ── lo puro ─────────────────────────────────────────────────────────────────────────────────────────────────────────

def duracion(fps: int = FPS) -> float:
    return sum(round(d * fps) for _n, d in TRAMOS) / fps


def mezclar(a: str, b: str, t: float) -> str:
    """El color entre `a` y `b` («#RRGGBB» o un token): t = 0 es `a`; t = 1, `b`."""
    a, b = g.TOKENS.get(a, a), g.TOKENS.get(b, b)
    t = max(0.0, min(1.0, t))
    ca = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02X}" for x, y in zip(ca, cb))


def suave(t: float) -> float:
    """La curva de avance (entra y sale despacio)."""
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def salida(t: float) -> float:
    """Avanza rápido y se asienta (para lo que crece)."""
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def es_porcentaje(unidad: str) -> bool:
    return "%" in str(unidad or "")


def con_unidad(texto: str, unidad: str) -> str:
    """La cifra con su unidad, como se lee: «33.68 %», «S/ 1,834», «12.5 millones de soles»."""
    u = str(unidad or "").strip()
    if not u:
        return texto
    if u.startswith("%"):
        return f"{texto} %"
    if u.startswith("S/"):
        return f"S/ {texto}" + (f" {u[2:].strip()}" if u[2:].strip() else "")
    return f"{texto} {u}"


def _exacta(v: float, dec: int) -> Decimal:
    """La cifra como se muestra (la regla de la web), para que la diferencia cuadre con lo que se lee."""
    return Decimal(cifra(v, dec).replace(",", ""))


def variacion(puntos: list[tuple[str, float]], unidad: str, dec: int) -> str:
    """La variación del último punto frente al anterior, en palabras y sin interpretar: «0.91 puntos porcentuales más
    que en 2024 (32.76 %)», «S/ 34 menos que en 2024 (−1.9 %)», «Igual que en 2024». «» si no hay dos puntos."""
    if len(puntos) < 2:
        return ""
    (p_ant, v_ant), (_p, v_ult) = puntos[-2], puntos[-1]
    d = _exacta(v_ult, dec) - _exacta(v_ant, dec)
    antes = str(p_ant)
    if d == 0:
        return f"Igual que en {antes}"
    sentido = "más" if d > 0 else "menos"
    magnitud = format(abs(d), ",f")
    if es_porcentaje(unidad):
        palabra = "punto porcentual" if abs(d) == 1 and "." not in magnitud else "puntos porcentuales"
        return f"{magnitud} {palabra} {sentido} que en {antes} ({con_unidad(cifra(v_ant, dec), '%')})"
    relativa = ""
    if v_ant:
        r = (v_ult - v_ant) / abs(v_ant) * 100
        relativa = f" ({'+' if r >= 0 else '−'}{cifra(abs(r), 1)} %)"
    return f"{con_unidad(magnitud, unidad)} {sentido} que en {antes}{relativa}"


# «Cálculo propio sobre microdatos INEI (ENAHO 2024)» es cómo se trabajó el dato, no su fuente (la regla del chat).
_PROPIO = re.compile(r"^\s*(?:c[aá]lculo|elaboraci[oó]n|estimaci[oó]n)\s+propi[ao]\s*(?:(?:sobre|con|a\s+partir\s+de|de)\s+)?"
                     r"(?:(?:los\s+)?microdatos\s+(?:del?\s+)?)?", re.IGNORECASE)


def fuente_breve(texto: str, tope: int = 90) -> str:
    """La fuente para el pie: las primeras oraciones de la cita que caben en `tope` («INEI (2026). Perú: evolución de la
    pobreza monetaria 2016-2025»), sin el «cálculo propio sobre…»."""
    t = _PROPIO.sub("", " ".join(str(texto or "").split())).strip()
    if not t:
        return "Observatorio de datos"
    if len(t) <= tope:
        return t.rstrip(".")
    salida_, largo = [], 0
    for oracion in re.split(r"(?<=\.)\s+", t):
        if salida_ and largo + 1 + len(oracion) > tope:
            break
        salida_.append(oracion)
        largo += len(oracion) + 1
    return " ".join(salida_).rstrip(".")


def huella(datos: dict) -> str:
    """La huella de lo que se dibuja (la serie, los textos y la versión del dibujo): el nombre del video guardado."""
    crudo = json.dumps({"v": VERSION, **datos}, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()[:16]


def _trozo(texto: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", norm(texto)).strip("-")[:40] or "x"


def nombre_archivo(clave: str, territorio: str, componente: str, sello: str) -> str:
    return f"{_trozo(clave)}-{_trozo(territorio or 'peru')}-{_trozo(componente or 'serie')}-{sello}.mp4"


def argumentos_ffmpeg(ejecutable: str, destino: Path, ancho: int = ANCHO, alto: int = ALTO, fps: int = FPS) -> list[str]:
    """La orden de ffmpeg: cuadros RGB crudos por la entrada estándar → H.264 yuv420p (BT.709), sin audio, con el índice
    al principio (`+faststart`) para que el celular empiece a reproducir antes de bajarlo entero."""
    return [ejecutable, "-hide_banner", "-loglevel", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{ancho}x{alto}", "-r", str(fps), "-i", "-",
            "-an", "-c:v", "libx264", "-preset", "medium", "-tune", "animation", "-crf", "20",
            "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-profile:v", "high", "-level", "4.0", "-threads", "2", "-movflags", "+faststart",
            "-f", "mp4", str(destino)]


def ffmpeg() -> str | None:
    """La ruta de ffmpeg, o None si este servidor no lo tiene (el arranque automático puede no traer el PATH de siempre)."""
    return shutil.which("ffmpeg") or next((r for r in ("/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg") if Path(r).is_file()), None)


# ── los cuadros ─────────────────────────────────────────────────────────────────────────────────────────────────────

class _Escena:
    """Lo fijo, dibujado una vez al doble; cada cuadro es una copia con lo que se mueve encima."""

    def __init__(self, puntos, posiciones, titulo, subtitulo, fuente, dec, unidad, territorio, cambio=None):
        self.puntos, self.posiciones, self.dec, self.unidad, self.territorio = puntos, posiciones, dec, unidad, territorio
        self.cambio = cambio   # la variación ya dicha por quien llama (la coyuntura en escalones); None: la de siempre
        lz = g.Lienzo(ALTO, ANCHO)
        lz.extra_pie = g.extra_pie(fuente, ANCHO)
        self.caja = g.disponer_serie(lz, puntos, posiciones, titulo, subtitulo)
        lz.pie(fuente)
        self.base = lz.img
        self.trazo = self.caja["trazo"]
        self._final: Image.Image | None = None

    def _lienzo(self, img: Image.Image | None = None) -> g.Lienzo:
        lz = g.Lienzo.__new__(g.Lienzo)
        lz.alto, lz.anchura = ALTO, ANCHO
        lz.img = (img or self.base).copy()
        lz.d = ImageDraw.Draw(lz.img)
        return lz

    @staticmethod
    def _reducir(img: Image.Image) -> Image.Image:
        return img.reduce(g.ESCALA)

    def _etiqueta(self, i: int) -> str:
        periodo, valor = self.puntos[i]
        return f"{cifra(valor, self.dec)} ({periodo})"

    def _rotular(self, lz: g.Lienzo, i: int, tam: int, peso: str, color: str, aparte: float = 12) -> None:
        """La cifra del punto `i` a `aparte` de su izquierda, arriba o abajo: donde pise menos la línea hasta él."""
        x, y = self.trazo[i]
        texto = self._etiqueta(i)
        f = g.letra(peso, tam)
        tramo = self.trazo[: i + 1]
        muestras = [(ax + (bx - ax) * k / 12, ay + (by - ay) * k / 12)
                    for (ax, ay), (bx, by) in zip(tramo, tramo[1:]) for k in range(13)]
        mejor = None
        for orden_, (dy, ancla) in enumerate(((-14, "rs"), (14, "ra"), (-40, "rs"), (40, "ra"))):
            x0, y0, x1, y1 = (v / g.ESCALA for v in lz.d.textbbox(lz._e(x - aparte, y + dy), texto, font=f, anchor=ancla))
            if y0 < self.caja["arriba"] - 34 or y1 > self.caja["abajo"] - 4:
                continue
            pisa = sum(1 for mx, my in muestras if x0 - 6 <= mx <= x1 + 6 and y0 - 6 <= my <= y1 + 6)
            if mejor is None or pisa < mejor[0]:
                mejor = (pisa, orden_, dy, ancla)
        _p, _o, dy, ancla = mejor or (0, 0, -14, "rs")
        lz.texto(x - aparte, y + dy, texto, peso, tam, color, ancla=ancla, halo=True)

    def entrada(self) -> Image.Image:
        lz = self._lienzo()
        x, y = self.trazo[0]
        lz.punto(x, y, 6, "serie")
        return self._reducir(lz.img)

    def dibujo(self, avance: float) -> Image.Image:
        """La línea hasta `avance` (0 a 1 del eje del tiempo), con la cifra del último punto alcanzado."""
        x0, x1 = self.trazo[0][0], self.trazo[-1][0]
        xc = x0 + (x1 - x0) * max(0.0, min(1.0, avance))
        hechos = [p for p in self.trazo if p[0] <= xc + 1e-6]
        i = len(hechos) - 1
        cabeza = hechos[-1]
        if i + 1 < len(self.trazo) and xc > hechos[-1][0]:
            (ax, ay), (bx, by) = hechos[-1], self.trazo[i + 1]
            u = (xc - ax) / (bx - ax) if bx > ax else 1.0
            cabeza = (xc, ay + (by - ay) * u)
        lz = self._lienzo()
        lz.trazo(hechos + ([cabeza] if cabeza != hechos[-1] else []), "serie", 3)
        lz.punto(*cabeza, 6, "serie")
        self._rotular(lz, i, 20, "media", "secundario")
        return self._reducir(lz.img)

    def destaque(self, t: float) -> Image.Image:
        """El último punto crece con su halo y su cifra se agranda (t de 0 a 1)."""
        e = salida(t)
        lz = self._lienzo()
        lz.trazo(self.trazo, "serie", 3)
        xu, yu = self.trazo[-1]
        halo = 7 + 15 * e
        lz.d.ellipse(lz._e(xu - halo, yu - halo, xu + halo, yu + halo), fill=mezclar("serie", "fondo", 0.55 + 0.30 * e))
        lz.punto(xu, yu, 7 + 3 * e, "serie")
        self._rotular(lz, len(self.puntos) - 1, round(20 + 8 * e), "media" if e < 0.5 else "fuerte",
                      mezclar("secundario", "texto", e), aparte=12 + 12 * e)
        return self._reducir(lz.img)

    def cierre(self, t: float) -> Image.Image:
        """Sobre el gráfico atenuado, la cifra final y su variación; t de 0 a 1 es el fundido (1 = el cierre fijo)."""
        if self._final is None:
            lz = self._lienzo()
            lz.trazo(self.trazo, "serie", 3)
            xu, yu = self.trazo[-1]
            lz.punto(xu, yu, 10, "serie")
            self._final = lz.img
        e = suave(t)
        arriba = self.caja["arriba"] - 24
        abajo = ALTO - g.MARGEN + 8 - 28 - 6                      # justo encima de la raya del pie
        caja = tuple(round(v * g.ESCALA) for v in (0, arriba, ANCHO, abajo))
        img = self._final.copy()
        zona = img.crop(caja)
        img.paste(Image.blend(zona, Image.new("RGB", zona.size, g.TOKENS["fondo"]), 0.9 * e), caja[:2])
        lz = self._lienzo(img)
        periodo, valor = self.puntos[-1]
        centro_x, centro_y = ANCHO / 2, (arriba + abajo) / 2
        grande = con_unidad(cifra(valor, self.dec), self.unidad if es_porcentaje(self.unidad) or
                            str(self.unidad).startswith("S/") else "")
        lz.texto(centro_x, centro_y - 18, grande, "fuerte", 92, mezclar("fondo", "texto", e), "ms")
        # La unidad va una sola vez: si la cifra grande ya la lleva entera («S/ 3.406 por US$»), no se repite debajo;
        # «% de personas» sí, porque la cifra grande solo dice «%».
        repetida = str(self.unidad).strip() == "%" or str(self.unidad).strip().startswith("S/")
        donde = " · ".join(x for x in (self.territorio, str(periodo), "" if repetida else str(self.unidad)) if x)
        lz.texto(centro_x, centro_y + 18, lz.recortar(donde, "regular", 26, ANCHO - 2 * g.MARGEN), "regular", 26,
                 mezclar("fondo", "secundario", e), "ma")
        cambio = self.cambio if self.cambio is not None else variacion(self.puntos, self.unidad, self.dec)
        if cambio:
            lz.texto(centro_x, centro_y + 66, lz.recortar(cambio, "media", 28, ANCHO - 2 * g.MARGEN), "media", 28,
                     mezclar("fondo", "texto", e), "ma")
        return self._reducir(lz.img)


def cuadros(puntos: list[tuple[str, float]], titulo: str, subtitulo: str, fuente: str, dec: int = 1, unidad: str = "",
            territorio: str = "", posiciones: list[float] | None = None, fps: int = FPS,
            cambio: str | None = None) -> Iterator[Image.Image]:
    """Los cuadros del video, en orden (RGB, ANCHO × ALTO). Los que se repiten son el mismo objeto (no se redibujan)."""
    puntos, posiciones = g.limpiar_serie(puntos, posiciones)
    if len(puntos) < 2:
        raise ValueError("La serie no tiene dos puntos que unir.")
    escena = _Escena(puntos, posiciones, titulo, subtitulo, fuente, dec, unidad, territorio, cambio)
    for nombre, segundos in TRAMOS:
        n = round(segundos * fps)
        if nombre == "entrada":
            cuadro = escena.entrada()
            for _ in range(n):
                yield cuadro
        elif nombre == "dibujo":
            for k in range(n):
                yield escena.dibujo(suave((k + 1) / n))
        elif nombre == "destaque":
            crece = max(1, round(0.6 * fps))
            for k in range(n):
                if k < crece:
                    cuadro = escena.destaque((k + 1) / crece)
                yield cuadro
        elif nombre == "fundido":
            for k in range(n):
                yield escena.cierre((k + 1) / n)
        else:
            cuadro = escena.cierre(1.0)
            for _ in range(n):
                yield cuadro


# ── unir con ffmpeg ─────────────────────────────────────────────────────────────────────────────────────────────────

def ensamblar(serie_de_cuadros, destino: Path, ejecutable: str, fps: int = FPS, limite: float = LIMITE_SEGUNDOS,
              orden: list[str] | None = None) -> Path:
    """Los cuadros, por una tubería, a ffmpeg; el MP4 se escribe en un temporal junto a `destino` y se renombra solo si
    ffmpeg terminó bien dentro del `limite` (un vigilante lo mata si se pasa, aunque esté trabado sin leer). Rechaza con
    `ValueError` y deja el detalle en el registro. `orden` reemplaza la de ffmpeg (solo para las pruebas)."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    fd, nombre = tempfile.mkstemp(prefix=".video-", suffix=".mp4", dir=destino.parent)
    os.close(fd)
    temporal = Path(nombre)
    vencido = threading.Event()
    with tempfile.TemporaryFile() as errores:
        proceso = subprocess.Popen(orden or argumentos_ffmpeg(ejecutable, temporal, ANCHO, ALTO, fps),
                                   stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=errores)

        def vencer() -> None:
            vencido.set()
            proceso.kill()

        vigilante = threading.Timer(limite, vencer)
        vigilante.daemon = True
        vigilante.start()
        try:
            try:
                for cuadro in serie_de_cuadros:
                    if vencido.is_set():
                        break
                    proceso.stdin.write(cuadro.tobytes())
                proceso.stdin.close()
            except BrokenPipeError:    # ffmpeg se cerró (o lo cerró el vigilante)
                try:
                    proceso.stdin.close()
                except OSError:
                    pass
            codigo = proceso.wait()
        except BaseException:
            proceso.kill()
            proceso.wait()
            temporal.unlink(missing_ok=True)
            raise
        finally:
            vigilante.cancel()
        if vencido.is_set():
            temporal.unlink(missing_ok=True)
            log.warning("Video del Observatorio: ffmpeg pasó de %s s", limite)
            raise ValueError("El video tardó demasiado en armarse. Pruebe de nuevo en un momento.")
        if codigo != 0 or temporal.stat().st_size == 0:
            errores.seek(0)
            log.warning("Video del Observatorio: ffmpeg salió con %s: %s", codigo,
                        errores.read()[-600:].decode("utf-8", "replace").strip())
            temporal.unlink(missing_ok=True)
            raise ValueError("No se pudo armar el video de esta serie.")
    os.replace(temporal, destino)
    return destino


def podar(carpeta: Path, prefijo: str, conservar: Path, tope: int = GUARDAR_VIDEOS) -> int:
    """Borra las versiones viejas del mismo video (mismo indicador, territorio y curva) y, si hay más de `tope`, las
    más antiguas. → cuántos borró."""
    borrados = 0
    for p in carpeta.glob(f"{prefijo}*.mp4"):
        if p != conservar:
            p.unlink(missing_ok=True)
            borrados += 1
    resto = sorted(carpeta.glob("*.mp4"), key=lambda p: p.stat().st_mtime, reverse=True)
    for p in resto[tope:]:
        if p != conservar:
            p.unlink(missing_ok=True)
            borrados += 1
    return borrados


def hacer(carpeta: Path, clave: str, territorio: str, componente: str, puntos: list[tuple[str, float]], titulo: str,
          subtitulo: str, fuente: str, dec: int, unidad: str, territorio_nombre: str,
          posiciones: list[float] | None = None, ejecutable: str | None = None, fps: int = FPS,
          cambio: str | None = None) -> Path | None:
    """El video de una serie en `carpeta`, de la caché si ya se hizo con los mismos datos. → su ruta, o None si la
    serie tiene menos de `MINIMO_PUNTOS` o no hay ffmpeg."""
    limpios, posiciones = g.limpiar_serie(puntos, posiciones)
    if len(limpios) < MINIMO_PUNTOS:
        return None
    ejecutable = ejecutable or ffmpeg()
    if not ejecutable:
        return None
    # La fuente entera, en APA (2026-11-16): ya no se acorta con `fuente_breve`; el pie crece y el gráfico cede.
    sello = huella({"puntos": limpios, "posiciones": posiciones, "titulo": titulo, "subtitulo": subtitulo,
                    "fuente": fuente, "dec": dec, "unidad": unidad, "territorio": territorio_nombre, "fps": fps,
                    **({"cambio": cambio} if cambio is not None else {})})
    destino = carpeta / nombre_archivo(clave, territorio, componente, sello)
    prefijo = destino.name[: -len(f"{sello}.mp4")]
    with _UNO_A_LA_VEZ:
        if destino.is_file() and destino.stat().st_size > 0:
            return destino
        ensamblar(cuadros(limpios, titulo, subtitulo, fuente, dec, unidad, territorio_nombre, posiciones, fps, cambio),
                  destino, ejecutable, fps)
        podar(carpeta, prefijo, destino)
    return destino
