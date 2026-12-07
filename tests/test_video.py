"""tests/test_video.py — el video corto de una serie (2026-11-10, `qhawana/video.py`): las palabras del cierre, los
cuadros (cuántos, de qué tamaño, qué muestran en cada tramo y que sean siempre los mismos), la orden de ffmpeg, la caché
por huella y lo que pasa si ffmpeg falla o se traba. Solo la última prueba llama a ffmpeg de verdad (se salta sin él)."""
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

import pytest

pytest.importorskip("PIL")

from qhawana import graficos as g  # noqa: E402
from qhawana import video  # noqa: E402

PUNTOS = [(str(a), v) for a, v in zip(range(2015, 2026), (40.72, 37.46, 35.61, 37.46, 39.36, 46.37, 36.02, 40.49, 39.40,
                                                          32.76, 33.68))]
POSICIONES = [float(p) for p, _v in PUNTOS]


def _cuadros(fps=video.FPS, puntos=PUNTOS):
    return list(video.cuadros(puntos, "Incidencia de la pobreza", "Ayacucho · % de personas · 2015 a 2025", "INEI (2026)",
                              2, "% de personas", "Ayacucho", POSICIONES[: len(puntos)], fps))


def _azules(img, caja=None):
    """Cuántos píxeles tienen el color de la serie (con la tolerancia del suavizado)."""
    objetivo = tuple(int(g.TOKENS["serie"][i:i + 2], 16) for i in (1, 3, 5))
    zona = img.crop(caja) if caja else img
    crudo = zona.tobytes()
    return sum(1 for i in range(0, len(crudo), 3) if all(abs(crudo[i + k] - objetivo[k]) <= 24 for k in range(3)))


# ── las palabras ────────────────────────────────────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("puntos, unidad, dec, texto", [
    ([("2024", 32.7634), ("2025", 33.6777)], "% de personas", 2, "0.92 puntos porcentuales más que en 2024 (32.76 %)"),
    ([("2024", 40.0), ("2025", 39.0)], "%", 0, "1 punto porcentual menos que en 2024 (40 %)"),
    ([("2024", 1800.0), ("2025", 1834.5)], "S/", 0, "S/ 35 más que en 2024 (+1.9 %)"),
    ([("2024", 120.0), ("2025", 90.0)], "millones de soles", 1, "30.0 millones de soles menos que en 2024 (−25.0 %)"),
    ([("2024", 5.04), ("2025", 5.01)], "%", 1, "Igual que en 2024"),
    ([("2025", 5.0)], "%", 1, ""),
])
def test_la_variacion_en_palabras_cuadra_con_las_cifras_que_se_leen(puntos, unidad, dec, texto):
    assert video.variacion(puntos, unidad, dec) == texto


def test_la_cifra_con_su_unidad():
    assert video.con_unidad("33.68", "% de personas") == "33.68 %"
    assert video.con_unidad("1,834", "S/") == "S/ 1,834"
    assert video.con_unidad("12.5", "millones de soles") == "12.5 millones de soles"
    assert video.con_unidad("7", "") == "7"


def test_la_fuente_breve_y_sin_el_calculo_propio():
    largo = ("INEI (2026). Perú: evolución de la pobreza monetaria 2016-2025. Informe técnico, y su anexo estadístico "
             "(cuadros I.1, I.15), contra el que se validó 2016-2025")
    assert video.fuente_breve(largo) == "INEI (2026). Perú: evolución de la pobreza monetaria 2016-2025"
    assert video.fuente_breve("Cálculo propio sobre microdatos INEI (ENAHO 2024)") == "INEI (ENAHO 2024)"
    assert video.fuente_breve("") == "Observatorio de datos"


def test_el_nombre_y_la_huella():
    a = video.huella({"puntos": PUNTOS})
    assert a == video.huella({"puntos": list(PUNTOS)}) and len(a) == 16
    assert a != video.huella({"puntos": PUNTOS[:-1]})
    assert video.nombre_archivo("vb80c4a80a2", "05", "", a) == f"vb80c4a80a2-05-serie-{a}.mp4"
    assert video.nombre_archivo("v1", "", "Minería / Agro", a) == f"v1-peru-mineria-agro-{a}.mp4"


# ── los cuadros ─────────────────────────────────────────────────────────────────────────────────────────────────────

def test_los_cuadros_duran_doce_segundos_y_medio_y_miden_1280_por_720():
    cuadros = _cuadros()
    assert len(cuadros) == 375 and video.duracion() == 12.5
    assert all(c.size == (1280, 720) and c.mode == "RGB" for c in cuadros)
    assert cuadros[0] is cuadros[14]                    # la entrada no se redibuja
    assert cuadros[-1] is cuadros[-120]                 # el cierre fijo, tampoco
    assert cuadros[-121] is not cuadros[-120]           # y dura 4 s (Edison, 2026-11-14: leer el dato con calma)


def test_solo_el_cierre_se_alarga():
    tramos = dict(video.TRAMOS)
    assert tramos["cierre"] == 4.0
    assert sum(d for n, d in video.TRAMOS if n != "cierre") == pytest.approx(8.5)   # lo demás, como antes


def test_la_linea_avanza_de_izquierda_a_derecha_y_al_final_destaca_y_cierra():
    cuadros = _cuadros()
    entrada, dibujo, destaque = cuadros[0], cuadros[15:201], cuadros[201:246]
    # La línea crece: cada vez más píxeles de la serie y, a la mitad, la derecha aún vacía.
    cuentas = [_azules(c) for c in (entrada, dibujo[40], dibujo[93], dibujo[150], dibujo[-1])]
    assert cuentas == sorted(cuentas) and cuentas[0] < cuentas[-1] / 10
    assert _azules(dibujo[60], (900, 150, 1240, 600)) == 0
    # El último punto (a la derecha) crece con su halo: más color alrededor que al terminar el dibujo.
    derecha = (1150, 150, 1240, 600)
    assert _azules(destaque[-1], derecha) >= _azules(dibujo[-1], derecha)
    # El cierre atenúa el gráfico: casi nada del color de la serie, y el título y el pie siguen iguales.
    cierre = cuadros[-1]
    assert _azules(cierre) < _azules(dibujo[-1]) / 20
    assert cierre.crop((0, 0, 1280, 140)).tobytes() == dibujo[-1].crop((0, 0, 1280, 140)).tobytes()
    assert cierre.crop((0, 650, 1280, 720)).tobytes() == dibujo[-1].crop((0, 650, 1280, 720)).tobytes()


def test_los_mismos_datos_dan_los_mismos_cuadros():
    def huellas():
        cuadros = _cuadros()
        return [hashlib.sha256(cuadros[i].tobytes()).hexdigest() for i in (0, 120, 230, 299)]
    assert huellas() == huellas()


def test_sin_dos_puntos_no_hay_cuadros():
    with pytest.raises(ValueError):
        _cuadros(puntos=PUNTOS[:1])


# ── ffmpeg ──────────────────────────────────────────────────────────────────────────────────────────────────────────

def test_la_orden_de_ffmpeg():
    orden = video.argumentos_ffmpeg("/usr/bin/ffmpeg", Path("/tmp/x.mp4"))
    texto = " ".join(orden)
    assert orden[0] == "/usr/bin/ffmpeg" and orden[-1] == "/tmp/x.mp4"
    for trozo in ("-f rawvideo -pix_fmt rgb24 -s 1280x720 -r 30 -i -", "-an", "-c:v libx264", "-pix_fmt yuv420p",
                  "-movflags +faststart", "-profile:v high"):
        assert trozo in texto


def _falso_ensamblar(llamadas):
    def ensamblar(cuadros, destino, ejecutable, fps=video.FPS, limite=video.LIMITE_SEGUNDOS):
        llamadas.append(destino.name)
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(b"mp4 falso")
        return destino
    return ensamblar


def _hacer(carpeta, puntos=PUNTOS, ejecutable="ffmpeg-falso"):
    return video.hacer(carpeta, "vb80c4a80a2", "05", "", puntos, "Pobreza", "Ayacucho", "INEI", 2, "%", "Ayacucho",
                       POSICIONES[: len(puntos)], ejecutable)


def test_la_cache_por_huella_y_las_versiones_viejas_se_borran(tmp_path, monkeypatch):
    llamadas = []
    monkeypatch.setattr(video, "ensamblar", _falso_ensamblar(llamadas))
    primero = _hacer(tmp_path)
    assert primero.parent == tmp_path and primero.name.startswith("vb80c4a80a2-05-serie-") and len(llamadas) == 1
    assert _hacer(tmp_path) == primero and len(llamadas) == 1                       # de la caché
    nuevo = _hacer(tmp_path, PUNTOS[:-1] + [("2025", 34.0)])
    assert nuevo != primero and len(llamadas) == 2
    assert sorted(p.name for p in tmp_path.iterdir()) == [nuevo.name]                # la versión vieja se fue


def test_sin_tres_puntos_o_sin_ffmpeg_no_hay_video(tmp_path, monkeypatch):
    llamadas = []
    monkeypatch.setattr(video, "ensamblar", _falso_ensamblar(llamadas))
    assert _hacer(tmp_path, PUNTOS[:2]) is None
    monkeypatch.setattr(video, "ffmpeg", lambda: None)
    assert _hacer(tmp_path, ejecutable=None) is None
    assert llamadas == [] and not any(tmp_path.iterdir())


def test_podar_deja_los_mas_recientes(tmp_path):
    import os
    for i in range(5):
        p = tmp_path / f"v{i}-00-serie-{i:016d}.mp4"
        p.write_bytes(b"x")
        os.utime(p, (1000 + i, 1000 + i))
    assert video.podar(tmp_path, "ninguno-", tmp_path / "v4-00-serie-0000000000000004.mp4", tope=2) == 3
    assert sorted(p.name[:2] for p in tmp_path.iterdir()) == ["v3", "v4"]


def test_si_ffmpeg_falla_se_dice_y_no_queda_nada(tmp_path):
    falso = shutil.which("false")
    if not falso:
        pytest.skip("sin «false»")
    cuadros = _cuadros(fps=2)
    with pytest.raises(ValueError, match="No se pudo armar el video"):
        video.ensamblar(iter(cuadros), tmp_path / "x.mp4", falso, orden=[falso])
    assert list(tmp_path.iterdir()) == []


def test_si_ffmpeg_se_traba_el_vigilante_lo_corta(tmp_path):
    dormir = shutil.which("sleep")
    if not dormir:
        pytest.skip("sin «sleep»")
    cuadros = _cuadros(fps=2)                                  # «sleep» no lee: la tubería se llena y se traba
    with pytest.raises(ValueError, match="tardó demasiado"):
        video.ensamblar(iter(cuadros), tmp_path / "x.mp4", dormir, limite=0.5, orden=[dormir, "30"])
    assert list(tmp_path.iterdir()) == []


def test_con_ffmpeg_de_verdad_sale_un_mp4_que_el_celular_reproduce(tmp_path):
    ejecutable, sonda = video.ffmpeg(), shutil.which("ffprobe")
    if not ejecutable or not sonda:
        pytest.skip("sin ffmpeg")
    ruta = _hacer(tmp_path, ejecutable=ejecutable)
    datos = json.loads(subprocess.run([sonda, "-v", "error", "-print_format", "json", "-show_streams", "-show_format",
                                       str(ruta)], capture_output=True, text=True, timeout=30, check=True).stdout)
    corriente = datos["streams"][0]
    assert len(datos["streams"]) == 1                                         # sin audio
    assert (corriente["codec_name"], corriente["pix_fmt"], corriente["width"], corriente["height"]) == \
        ("h264", "yuv420p", 1280, 720)
    assert 12.4 <= float(datos["format"]["duration"]) <= 12.6
    assert ruta.stat().st_size < 5 * 1024 * 1024
    assert not list(tmp_path.glob(".video-*"))                               # el temporal se renombró
