"""tests/test_marca.py — la marca de Qillqa en las imágenes del Observatorio que salen a Telegram (2026-11-16)."""
from datetime import date

from qhawana import graficos


def test_la_marca_dice_qillqa_y_la_fecha():
    assert graficos.marca(date(2026, 11, 16)) == "Qillqa · 16/11/2026"


def test_la_serie_se_dibuja_con_la_marca_al_pie():
    png = graficos.serie([("2022", 3.1), ("2023", 2.4), ("2024", 3.3), ("2025", 3.0)], "PBI real", "Variación anual, Perú",
                         "INEI (2026). Informe técnico de producción nacional, con una fuente larga que tiene que ceder sitio a la marca")
    assert png and png[:8] == b"\x89PNG\r\n\x1a\n"


def test_el_pie_lleva_la_referencia_apa_entera_con_el_titulo_en_cursiva():
    from qhawana import apa

    ref = apa.texto(apa.partes("MEF, Transparencia Económica: Consulta Amigable de Ejecución del Gasto",
                               "https://apps5.mineco.gob.pe/transparencia/Navegador/default.aspx", "2026"), apa.CURSIVA)
    palabras = graficos.segmentos(ref)
    texto = " ".join(p for p, _ in palabras)
    assert texto.startswith("Ministerio de Economía y Finanzas. (2026).") and texto.endswith("default.aspx")
    assert [p for p, c in palabras if c][0] == "Transparencia"          # el título, en cursiva
    renglones = graficos.lineas_pie(ref, graficos.ancho_util_pie(graficos.ANCHO))
    assert " ".join(p for r in renglones for p, _ in r) == "Fuente: " + texto   # nada se corta
    assert graficos.extra_pie(ref) == (len(renglones) - 1) * graficos.ALTO_LINEA_PIE
