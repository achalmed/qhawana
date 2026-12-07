"""tests/test_apa_reexporta.py — `qhawana.apa` reexporta la regla común de Tiqsi (2026-11-16); sus casos, en tiqsi/tests."""
from qhawana import apa


def test_qhawana_apa_es_la_de_tiqsi():
    from tiqsi import apa as comun
    assert apa.referencia is comun.referencia and apa.CURSIVA == comun.CURSIVA
