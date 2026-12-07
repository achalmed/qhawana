"""qhawana/graficos.py — los gráficos de los avisos del Observatorio, en PNG con Pillow (2026-11-09): los que suben debajo del
aviso en el tema «Observatorio» de Telegram. Dos, sobrios, con los tokens de la web (el modo claro de la paleta de Qillqa,
`frontend/src/paleta.ts`, y las series de `web/src/componentes/observatorio/graficos.tsx`):

- `avance_niveles`: el avance de la ejecución (devengado sobre PIM) por nivel de gobierno, cada barra sobre su 100 %, con la
  marca del último aviso y su diferencia, y la línea del año transcurrido (una referencia del calendario, no una meta);
- `avance_departamentos`: el avance de cada departamento, de mayor a menor, con la línea del Perú y, si hay aviso anterior,
  cuánto se movió cada uno.

Y uno a pedido (2026-11-10), el de «observatorio.v1» (`qhawana/contrato.py`, `grafico`):

- `serie`: la serie de un indicador en el tiempo, con su eje de marcas redondas, su último punto con su cifra y su fuente;
  devuelve los bytes del PNG (no escribe en disco) o None si no hay dos puntos que unir. Su parte fija
  (`disponer_serie`: título, subtítulo y ejes) la comparte el video de la serie (`qhawana/video.py`), que por eso mide lo
  mismo con otro ancho (`Lienzo(alto, ancho)`).

Se dibuja al doble y se reduce (Pillow no suaviza los bordes de las figuras). La letra es Inter si está; si no, DejaVu.
Lo que se muestra no interpreta: cifras, puestos y diferencias.
"""
from __future__ import annotations

import io
import math
import re
from datetime import date
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from qhawana.apa import CURSIVA

# Los tokens (modo claro): paleta.ts de Qillqa (neutros de macOS, la tinta como acento) y las series del Observatorio.
TOKENS = {
    "fondo": "#FFFFFF", "marco": "#F5F5F7", "borde": "#E5E5EA", "pista": "#EFEFF1",
    "texto": "#1D1D1F", "secundario": "#515154", "tenue": "#86868B",
    "serie": "#2F5DA8", "peru": "#3F3F46", "atencion": "#9A7A3C", "exito": "#4F8A5B", "error": "#B5484D",
}
ANCHO = 1200
ESCALA = 2
MARGEN = 64
# El título de una referencia APA va en cursiva: quien arma la fuente lo marca con estos dos caracteres (`CURSIVA`, el
# mismo par que `apa.texto` recibe para el chat), y el pie lo escribe con la letra cursiva.
ALTO_LINEA_PIE = 25
LETRAS = {
    "cursiva": ("/usr/share/fonts/opentype/inter/Inter-Italic.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
    "regular": ("/usr/share/fonts/opentype/inter/Inter-Regular.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    "media": ("/usr/share/fonts/opentype/inter/Inter-Medium.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    "fuerte": ("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
}
NIVELES = (("todos", "Todos los niveles"), ("nacional", "Gobierno nacional"), ("regional", "Gobiernos regionales"),
           ("local", "Gobiernos locales"))
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre",
         "diciembre")
_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def letra(peso: str, tam: int):
    """La letra de un peso y un tamaño lógico (ya escalado)."""
    clave = (peso, tam)
    if clave not in _CACHE:
        for ruta in LETRAS[peso]:
            if Path(ruta).is_file():
                _CACHE[clave] = ImageFont.truetype(ruta, tam * ESCALA)
                break
        else:
            _CACHE[clave] = ImageFont.load_default(tam * ESCALA)
    return _CACHE[clave]


def cifra(v: float, dec: int = 1) -> str:
    return f"{v:,.{dec}f}"


def puntos(d: float) -> str:
    return f"{'+' if d >= 0 else '−'}{abs(d):.1f} pp"


def fecha_larga(iso: str | None) -> str:
    if not iso:
        return ""
    f = date.fromisoformat(iso[:10])
    return f"{f.day} de {MESES[f.month - 1]} de {f.year}"


def anio_transcurrido(iso: str | None) -> float | None:
    """El % del año que pasó hasta el corte (una referencia del calendario): el 30 de setiembre, 74.8 %."""
    if not iso:
        return None
    f = date.fromisoformat(iso[:10])
    dias = (date(f.year + 1, 1, 1) - date(f.year, 1, 1)).days
    return 100 * f.timetuple().tm_yday / dias


def segmentos(texto: str) -> list[tuple[str, bool]]:
    """Las palabras de una fuente con su estilo: [(palabra, en cursiva)]. Lo que va entre `CURSIVA` es el título. Puro."""
    salida: list[tuple[str, bool]] = []
    cursiva = False
    for i, trozo in enumerate(str(texto or "").replace(CURSIVA[1], CURSIVA[0]).split(CURSIVA[0])):
        cursiva = i % 2 == 1
        salida += [(p, cursiva) for p in trozo.split()]
    return salida


def lineas_pie(fuente: str, ancho_util: float, tam: int = 19) -> list[list[tuple[str, bool]]]:
    """La fuente del pie («Fuente: » y la referencia APA) partida en renglones que caben en `ancho_util`, sin cortar nada
    (2026-11-16, Edison: «las fuentes en las imágenes deben ser estrictamente en sistema APA»): si no cabe, más renglones."""
    palabras = [("Fuente:", False)] + segmentos(fuente)
    espacio = letra("regular", tam).getlength(" ") / ESCALA
    renglones: list[list[tuple[str, bool]]] = [[]]
    ancho = 0.0
    trozos: list[tuple[str, bool]] = []
    for palabra, cursiva in palabras:       # una URL más ancha que el renglón se parte tras sus «/» (no pisa la marca)
        f = letra("cursiva" if cursiva else "regular", tam)
        if f.getlength(palabra) / ESCALA <= ancho_util:
            trozos.append((palabra, cursiva))
            continue
        actual = ""
        for pedazo in re.split(r"(?<=[/?&=-])", palabra):
            if actual and f.getlength(actual + pedazo) / ESCALA > ancho_util:
                trozos.append((actual, cursiva))
                actual = ""
            actual += pedazo
        if actual:
            trozos.append((actual, cursiva))
    for palabra, cursiva in trozos:
        w = letra("cursiva" if cursiva else "regular", tam).getlength(palabra) / ESCALA
        if renglones[-1] and ancho + espacio + w > ancho_util:
            renglones.append([])
            ancho = 0.0
        ancho += (espacio if renglones[-1] else 0) + w
        renglones[-1].append((palabra, cursiva))
    return renglones


def ancho_util_pie(anchura: int, hoy: date | None = None) -> float:
    """Lo que la fuente tiene de ancho: el del lienzo menos los márgenes y la marca de la derecha."""
    return anchura - 2 * MARGEN - letra("media", 19).getlength(marca(hoy)) / ESCALA - 32


def extra_pie(fuente: str, anchura: int = ANCHO) -> int:
    """Cuánto crece la imagen (o se achica el gráfico, en el video) para que la fuente entera quepa en el pie."""
    return (len(lineas_pie(fuente, ancho_util_pie(anchura))) - 1) * ALTO_LINEA_PIE


def marca(hoy: date | None = None) -> str:
    """La marca de una imagen del Observatorio (la regla de Qillqa: todo lo que el sistema genera lleva su marca, sutil)."""
    return f"Qillqa · {(hoy or date.today()):%d/%m/%Y}"


class Lienzo:
    """Un lienzo en coordenadas lógicas (las del PNG final); dibuja al doble. `ancho` cambia solo para el video
    (`qhawana/video.py`, 1280 × 720): los gráficos fijos miden `ANCHO`."""

    def __init__(self, alto: int, ancho: int = ANCHO) -> None:
        self.alto, self.anchura = alto, ancho
        self.img = Image.new("RGB", (ancho * ESCALA, alto * ESCALA), TOKENS["fondo"])
        self.d = ImageDraw.Draw(self.img)
        self.extra_pie = 0   # lo que la fuente pide de más al pie (`extra_pie`); el gráfico de la serie se lo descuenta

    @staticmethod
    def _e(*v: float) -> list[float]:
        return [x * ESCALA for x in v]

    def texto(self, x: float, y: float, t: str, peso: str = "regular", tam: int = 24, color: str = "texto",
              ancla: str = "la", halo: bool = False) -> float:
        """Escribe y devuelve el ancho lógico del texto. Con `halo`, un fondo del color del lienzo lo separa de las líneas."""
        f = letra(peso, tam)
        if halo:
            x0, y0, x1, y1 = self.d.textbbox(self._e(x, y), t, font=f, anchor=ancla)
            self.d.rectangle((x0 - 3 * ESCALA, y0 - 3 * ESCALA, x1 + 3 * ESCALA, y1 + 3 * ESCALA), fill=TOKENS["fondo"])
        self.d.text(self._e(x, y), t, font=f, fill=TOKENS.get(color, color), anchor=ancla)
        return self.ancho(t, peso, tam)

    def ancho(self, t: str, peso: str = "regular", tam: int = 24) -> float:
        return self.d.textlength(t, font=letra(peso, tam)) / ESCALA

    def barra(self, x0: float, y0: float, x1: float, y1: float, color: str, radio: float | None = None) -> None:
        if x1 - x0 < 0.5:
            return
        r = (y1 - y0) / 2 if radio is None else radio
        self.d.rounded_rectangle(self._e(x0, y0, x1, y1), radius=min(r, (x1 - x0) / 2) * ESCALA, fill=TOKENS.get(color, color))

    def linea(self, x0: float, y0: float, x1: float, y1: float, color: str, grosor: float = 1, discontinua: bool = False) -> None:
        c = TOKENS.get(color, color)
        if not discontinua:
            self.d.line(self._e(x0, y0, x1, y1), fill=c, width=max(1, round(grosor * ESCALA)))
            return
        largo, paso = 6, 10
        if x0 == x1:
            y = y0
            while y < y1:
                self.d.line(self._e(x0, y, x1, min(y + largo, y1)), fill=c, width=max(1, round(grosor * ESCALA)))
                y += paso
        else:
            x = x0
            while x < x1:
                self.d.line(self._e(x, y0, min(x + largo, x1), y1), fill=c, width=max(1, round(grosor * ESCALA)))
                x += paso

    def trazo(self, puntos: list[tuple[float, float]], color: str, grosor: float = 3) -> None:
        """Una línea que pasa por varios puntos, con las uniones redondeadas."""
        if len(puntos) >= 2:
            self.d.line([c * ESCALA for p in puntos for c in p], fill=TOKENS.get(color, color),
                        width=max(1, round(grosor * ESCALA)), joint="curve")

    def punto(self, x: float, y: float, radio: float, color: str) -> None:
        """Un punto con su borde del color del lienzo (se separa de la línea que lo cruza)."""
        self.d.ellipse(self._e(x - radio, y - radio, x + radio, y + radio), fill=TOKENS.get(color, color),
                       outline=TOKENS["fondo"], width=2 * ESCALA)

    def recortar(self, t: str, peso: str, tam: int, ancho: float) -> str:
        """El texto que cabe en `ancho`, con «…» si hubo que cortarlo."""
        if self.ancho(t, peso, tam) <= ancho:
            return t
        while len(t) > 1 and self.ancho(t + "…", peso, tam) > ancho:
            t = t[:-1].rstrip()
        return t + "…"

    def partir(self, t: str, peso: str, tam: int, ancho: float, lineas: int = 2) -> list[str]:
        """El texto en renglones que caben en `ancho`; lo que pasa de `lineas` se corta con «…»."""
        renglones, actual = [], ""
        for palabra in t.split():
            prueba = f"{actual} {palabra}".strip()
            if not actual or self.ancho(prueba, peso, tam) <= ancho:
                actual = prueba
            else:
                renglones.append(actual)
                actual = palabra
        renglones.append(actual)
        if len(renglones) > lineas:
            renglones = renglones[:lineas - 1] + [" ".join(renglones[lineas - 1:])]
        return [self.recortar(r, peso, tam, ancho) for r in renglones]

    def cabecera(self, titulo: str, subtitulo: str) -> float:
        self.texto(MARGEN, MARGEN, titulo, "fuerte", 40)
        self.texto(MARGEN, MARGEN + 58, subtitulo, "regular", 24, "secundario")
        return MARGEN + 120

    def pie(self, fuente: str, hoy: date | None = None) -> None:
        """La fuente a la izquierda y la marca a la derecha (2026-11-16, Edison: «pon la marca en las imágenes de Telegram…
        las del Observatorio»): «Qillqa · fecha», pequeña y gris, en el lugar que ya tenía el
        nombre del Observatorio (corta: la fuente necesita el sitio); la fuente cede lo que la marca ocupa."""
        y = self.alto - MARGEN + 8
        derecha = marca(hoy)
        renglones = lineas_pie(fuente, ancho_util_pie(self.anchura, hoy))
        y0 = y - (len(renglones) - 1) * ALTO_LINEA_PIE
        self.linea(MARGEN, y0 - 28, self.anchura - MARGEN, y0 - 28, "borde")
        # La referencia APA entera, renglón por renglón, con el título en cursiva (nunca se corta con «…»).
        espacio = self.ancho(" ", "regular", 19)
        for k, renglon in enumerate(renglones):
            x = MARGEN
            for i, (palabra, cursiva) in enumerate(renglon):
                x += (espacio if i else 0)
                x += self.texto(x, y0 + k * ALTO_LINEA_PIE, palabra, "cursiva" if cursiva else "regular", 19, "tenue", "ls")
        self.texto(self.anchura - MARGEN, y, derecha, "media", 19, "secundario", "rs")

    def guardar(self, ruta: Path) -> Path:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        self.img.resize((self.anchura, self.alto), Image.LANCZOS).save(ruta, "PNG", optimize=True)
        return ruta

    def png(self) -> bytes:
        """El PNG en memoria (para quien lo adjunta sin pasar por el disco)."""
        salida = io.BytesIO()
        self.img.resize((self.anchura, self.alto), Image.LANCZOS).save(salida, "PNG", optimize=True)
        return salida.getvalue()


def fuente_de(foto: dict) -> str:
    """La fuente de los gráficos de avance: la referencia APA 7 con el título marcado (`cita_imagen`, de los avisos); una
    foto vieja sin ella, su `cita` APA o, en último caso, la fuente pasada por el formateador APA."""
    if foto.get("cita_imagen"):
        return foto["cita_imagen"]
    if foto.get("cita"):
        return foto["cita"]
    from qhawana.apa import referencia

    return referencia(foto.get("fuente") or "MEF", "", str(foto.get("corte") or foto.get("anio") or "")[:4] or None)


def _subtitulo(foto: dict, que: str) -> str:
    corte = f"al {fecha_larga(foto['corte'])}" if foto.get("corte") else f"cierre de {foto['anio']}"
    return f"{que}, {corte}"


def avance_niveles(foto: dict, anterior: dict | None, ruta: Path) -> Path:
    """El avance por nivel de gobierno: barras sobre su 100 %, la marca del aviso anterior y la línea del año transcurrido."""
    filas = [(k, n, foto["niveles"].get(k, {}).get("avance")) for k, n in NIVELES]
    filas = [f for f in filas if f[2] is not None]
    alto_fila = 112
    alto = MARGEN + 120 + 40 + alto_fila * len(filas) + 56 + 64 + MARGEN + extra_pie(fuente_de(foto))
    lz = Lienzo(alto)
    y = lz.cabecera(f"Avance de la ejecución del gasto, {foto['anio']}",
                    _subtitulo(foto, "Devengado sobre PIM por nivel de gobierno"))
    x0, x1 = MARGEN, ANCHO - MARGEN
    escala = lambda v: x0 + (x1 - x0) * max(0.0, min(100.0, v)) / 100  # noqa: E731
    calendario = anio_transcurrido(foto.get("corte"))
    y += 40
    arriba = y
    for k, n, av in filas:
        lz.texto(x0, y, n, "media" if k != "todos" else "fuerte", 26)
        valor = f"{cifra(av)} %"
        ancho_valor = lz.texto(x1, y - 2, valor, "fuerte", 30, ancla="ra")
        previo = ((anterior or {}).get("niveles") or {}).get(k, {}).get("avance")
        if previo is not None and abs(av - previo) >= 0.05:
            d = av - previo
            lz.texto(x1 - ancho_valor - 16, y + 3, puntos(d), "media", 22, "exito" if d > 0 else "error", "ra")
        yb = y + 48
        lz.barra(x0, yb, x1, yb + 26, "pista")
        lz.barra(x0, yb, escala(av), yb + 26, "texto" if k == "todos" else "serie")
        if previo is not None and abs(av - previo) >= 0.05:
            xp = escala(previo)
            lz.linea(xp, yb - 6, xp, yb + 32, "tenue", 2)
        y += alto_fila
    if calendario is not None:
        xc = escala(calendario)
        lz.linea(xc, arriba + 40, xc, y, "atencion", 1.5, discontinua=True)
        etiqueta = f"{cifra(calendario)} % del año transcurrido"
        tope = x1 - lz.ancho("100 % del PIM", "regular", 19) - 20 - lz.ancho(etiqueta, "media", 19) / 2
        lz.texto(min(xc, tope), y + 4, etiqueta, "media", 19, "atencion", "ma")
    lz.texto(x0, y + 4, "0 %", "regular", 19, "tenue")
    lz.texto(x1, y + 4, "100 % del PIM", "regular", 19, "tenue", "ra")
    if anterior:
        lz.linea(x0 + 64, y + 2, x0 + 64, y + 26, "tenue", 2)
        lz.texto(x0 + 76, y + 4, "el último aviso", "regular", 19, "tenue")
    lz.pie(fuente_de(foto))
    return lz.guardar(ruta)


def avance_departamentos(foto: dict, anterior: dict | None, ruta: Path, resaltar: str = "") -> Path:
    """El avance de cada departamento (todos los niveles), de mayor a menor, con la línea del Perú y su variación."""
    deps = sorted(foto["departamentos"].items(), key=lambda kv: (-kv[1]["avance"], kv[1]["n"]))
    previos = (anterior or {}).get("departamentos") or {}
    alto_fila = 38
    alto = MARGEN + 120 + 56 + alto_fila * len(deps) + 40 + 64 + MARGEN + extra_pie(fuente_de(foto))
    lz = Lienzo(alto)
    y = lz.cabecera(f"Avance por departamento, {foto['anio']}",
                    _subtitulo(foto, "Devengado sobre PIM de todos los niveles de gobierno"))
    columna = max([lz.ancho(d["n"], "fuerte", 22) for _k, d in deps] + [120]) + 16
    x0 = MARGEN + columna
    x1 = ANCHO - MARGEN - (170 if previos else 110)
    escala = lambda v: x0 + (x1 - x0) * max(0.0, min(100.0, v)) / 100  # noqa: E731
    y += 40
    for marca in (0, 25, 50, 75, 100):
        xm = escala(marca)
        lz.linea(xm, y, xm, y + alto_fila * len(deps), "borde")
        lz.texto(xm, y - 8, f"{marca} %", "regular", 18, "tenue", "ms")
    peru = foto["niveles"].get("todos", {}).get("avance")
    arriba = y
    if peru is not None:   # primero la línea del Perú: las barras y las cifras van encima
        xp = escala(peru)
        lz.linea(xp, arriba, xp, y + alto_fila * len(deps), "peru", 1.5, discontinua=True)
        lz.texto(xp, y + alto_fila * len(deps) + 10, f"Perú {cifra(peru)} %", "fuerte", 20, "peru", "ma")
    for k, d in deps:
        destacado = k == resaltar
        yc = y + alto_fila / 2
        lz.texto(x0 - 16, yc, d["n"], "fuerte" if destacado else "regular", 22, "texto" if destacado else "secundario", "rm")
        lz.barra(x0, yc - 10, escala(d["avance"]), yc + 10, "texto" if destacado else "serie", radio=4)
        lz.texto(escala(d["avance"]) + 10, yc, f"{cifra(d['avance'])} %", "fuerte" if destacado else "media", 20, ancla="lm",
                 halo=True)
        previo = (previos.get(k) or {}).get("avance")
        if previo is not None:
            delta = d["avance"] - previo
            color = "tenue" if abs(delta) < 0.05 else "exito" if delta > 0 else "error"
            lz.texto(ANCHO - MARGEN, yc, puntos(delta) if abs(delta) >= 0.05 else "=", "media", 20, color, "rm")
        y += alto_fila
    if previos:
        lz.texto(ANCHO - MARGEN, arriba - 8, "cambio", "regular", 18, "tenue", "rs")
    lz.pie(fuente_de(foto))
    return lz.guardar(ruta)


def dibujar(foto: dict, anterior: dict | None, carpeta: Path, sello: str, resaltar: str = "") -> list[Path]:
    """Los dos gráficos del aviso en `carpeta`, con `sello` en el nombre (la fecha y la hora). → sus rutas."""
    salida = [avance_niveles(foto, anterior, carpeta / f"observatorio-{sello}-avance-por-nivel.png")]
    if len(foto.get("departamentos") or {}) >= 2:
        salida.append(avance_departamentos(foto, anterior, carpeta / f"observatorio-{sello}-avance-por-departamento.png",
                                           resaltar))
    return salida


# ── la serie de un indicador (a pedido, «observatorio.v1») ─────────────────────────────────────────────────────────

def paso_redondo(amplitud: float, divisiones: int = 4) -> float:
    """El paso de un eje con marcas redondas: 1, 2, 2.5 o 5 por una potencia de diez."""
    crudo = amplitud / divisiones
    base = 10 ** math.floor(math.log10(crudo))
    return next(m * base for m in (1, 2, 2.5, 5, 10) if crudo <= m * base * (1 + 1e-9))


def _decimales(paso: float) -> int:
    """Cuántos decimales hacen falta para escribir las marcas de un eje sin que dos se lean igual."""
    return next((k for k in range(5) if abs(paso * 10 ** k - round(paso * 10 ** k)) < 1e-9), 4)


def limpiar_serie(puntos: list[tuple[str, float]], posiciones: list[float] | None = None
                  ) -> tuple[list[tuple[str, float]], list[float]]:
    """Los puntos que son números que se pueden dibujar, y el lugar de cada uno en el eje del tiempo (el año con su
    fracción); si las posiciones no sirven, repartidos por igual."""
    puntos = [(str(p), float(v)) for p, v in puntos if isinstance(v, (int, float)) and not isinstance(v, bool)
              and math.isfinite(v)]
    if not posiciones or len(posiciones) != len(puntos) or posiciones[-1] <= posiciones[0]:
        posiciones = [float(i) for i in range(len(puntos))]
    return puntos, posiciones


def disponer_serie(lz: Lienzo, puntos: list[tuple[str, float]], posiciones: list[float], titulo: str,
                   subtitulo: str, rango: tuple[float, float] | None = None, derecha: float = 0) -> dict:
    """Lo fijo del gráfico de una serie (el título, el subtítulo, el eje de los valores con marcas redondas y el del
    tiempo), sin la línea ni el pie: lo comparten el PNG (`serie`) y el video (`qhawana/video.py`). `rango` fija los
    valores que el eje encierra (varias líneas en un eje: las piezas) y `derecha` deja sitio a los nombres al final.
    → {arriba, abajo, x0, x1, trazo: [(x, y) de cada punto], en_x, en_y}."""
    ancho_total = lz.anchura
    y = MARGEN
    for renglon in lz.partir(titulo, "fuerte", 34, ancho_total - 2 * MARGEN):
        lz.texto(MARGEN, y, renglon, "fuerte", 34)
        y += 44
    lz.texto(MARGEN, y + 6, lz.recortar(subtitulo, "regular", 22, ancho_total - 2 * MARGEN), "regular", 22, "secundario")
    arriba, abajo = y + 6 + 22 + 44, lz.alto - MARGEN - 20 - 56 - lz.extra_pie

    # El eje de los valores: marcas redondas que encierran la serie (no se fuerza el cero: es una línea, no una barra).
    valores = [v for _p, v in puntos]
    vmin, vmax = rango or (min(valores), max(valores))
    if vmax - vmin < 1e-12:
        holgura = abs(vmin) * 0.1 or 1.0
        vmin, vmax = vmin - holgura, vmax + holgura
    paso = paso_redondo(vmax - vmin)
    piso, techo = math.floor(vmin / paso + 1e-9) * paso, math.ceil(vmax / paso - 1e-9) * paso
    dec_eje = _decimales(paso)
    marcas = [piso + i * paso for i in range(round((techo - piso) / paso) + 1)]
    rotulos = [cifra(m + 0.0 if abs(m) > 1e-12 else 0.0, dec_eje) for m in marcas]
    x0 = MARGEN + max(lz.ancho(r, "regular", 18) for r in rotulos) + 14
    x1 = ancho_total - MARGEN - 12 - derecha
    en_y = lambda v: abajo - (abajo - arriba) * (v - piso) / (techo - piso)  # noqa: E731
    en_x = lambda t: x0 + (x1 - x0) * (t - posiciones[0]) / (posiciones[-1] - posiciones[0])  # noqa: E731
    for m, r in zip(marcas, rotulos):
        cero = abs(m) < 1e-12 and piso < 0 < techo
        lz.linea(x0, en_y(m), x1, en_y(m), "tenue" if cero else "borde", 1.5 if cero else 1)
        lz.texto(x0 - 14, en_y(m), r, "regular", 18, "tenue", "rm")

    # El eje del tiempo: el primero, el último y los de en medio que quepan sin pisarse.
    n = len(puntos)
    candidatos = sorted({round(i * (n - 1) / 5) for i in range(6)})
    ocupados: list[tuple[float, float]] = []
    for i in [candidatos[0], candidatos[-1], *candidatos[1:-1]]:
        rotulo = lz.recortar(puntos[i][0], "regular", 18, 220)
        ancho = lz.ancho(rotulo, "regular", 18)
        centro = min(max(en_x(posiciones[i]), MARGEN + ancho / 2), ancho_total - MARGEN - ancho / 2)
        caja = (centro - ancho / 2 - 12, centro + ancho / 2 + 12)
        if any(caja[0] < b and a < caja[1] for a, b in ocupados):
            continue
        ocupados.append(caja)
        lz.linea(en_x(posiciones[i]), abajo, en_x(posiciones[i]), abajo + 6, "borde")
        lz.texto(centro, abajo + 14, rotulo, "regular", 18, "tenue", "ma")
    return {"arriba": arriba, "abajo": abajo, "x0": x0, "x1": x1,
            "trazo": [(en_x(t), en_y(v)) for t, (_p, v) in zip(posiciones, puntos)], "en_x": en_x, "en_y": en_y}


def etiqueta_punto(lz: Lienzo, x: float, y: float, arriba: float, texto: str, tam: int = 24, peso: str = "fuerte",
                   color: str = "texto") -> None:
    """La cifra de un punto a su izquierda, encima de él si cabe bajo la cabecera; si no, debajo."""
    if y - 14 - 30 >= arriba - 34:
        lz.texto(x - 12, y - 14, texto, peso, tam, color, ancla="rs", halo=True)
    else:
        lz.texto(x - 12, y + 14, texto, peso, tam, color, ancla="ra", halo=True)


def etiqueta_ultimo(lz: Lienzo, puntos: list[tuple[str, float]], dec: int, tam: int = 24) -> str:
    """«40.1 (2024)»: la cifra del último punto con su periodo, con la regla de decimales de la web."""
    ultimo = puntos[-1][1]
    return f"{cifra(ultimo, max(0, min(4, min(dec, 1) if abs(ultimo) >= 1000 else dec)))} ({lz.recortar(puntos[-1][0], 'fuerte', tam, 200)})"


def serie(puntos: list[tuple[str, float]], titulo: str, subtitulo: str, fuente: str, dec: int = 1,
          posiciones: list[float] | None = None) -> bytes | None:
    """La serie de un indicador: una línea en el tiempo, su eje de marcas redondas, el último punto con su cifra y la
    fuente al pie. `puntos` son (periodo, valor) en orden; `posiciones`, el lugar de cada uno en el eje del tiempo (el
    año con su fracción) o None para repartirlos por igual. → los bytes del PNG, o None si no hay dos puntos que unir."""
    puntos, posiciones = limpiar_serie(puntos, posiciones)
    if len(puntos) < 2:
        return None
    extra = extra_pie(fuente)
    lz = Lienzo(675 + extra)
    lz.extra_pie = extra
    caja = disponer_serie(lz, puntos, posiciones, titulo, subtitulo)
    trazo = caja["trazo"]
    lz.trazo(trazo, "serie", 3)
    xu, yu = trazo[-1]
    lz.punto(xu, yu, 7, "serie")
    etiqueta_punto(lz, xu, yu, caja["arriba"], etiqueta_ultimo(lz, puntos, dec))
    lz.pie(fuente)
    return lz.png()
