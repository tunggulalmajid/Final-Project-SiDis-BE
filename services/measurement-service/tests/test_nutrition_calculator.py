from datetime import date
import pytest
from app.core.responses import AppError
from app.services.nutrition_calculator import (
    calculate_age_months,
    calculate_nutrition_status,
)


def test_calculate_age_months_exact():
    assert calculate_age_months(date(2024, 6, 15), date(2026, 12, 15)) == 30
    # Day before birthday month -> 29 months
    assert calculate_age_months(date(2024, 6, 15), date(2026, 12, 14)) == 29


def test_calculate_age_months_out_of_range():
    with pytest.raises(AppError):
        calculate_age_months(date(2020, 1, 1), date(2026, 12, 1))
    with pytest.raises(AppError):
        calculate_age_months(date(2026, 12, 2), date(2026, 12, 1))


def test_normal_boy_12_months():
    res = calculate_nutrition_status(
        jenis_kelamin="L",
        tanggal_lahir=date(2025, 12, 2),
        tanggal_ukur=date(2026, 12, 2),
        berat_badan_kg=9.6,
        tinggi_badan_cm=75.7,
    )
    assert res["usia_bulan"] == 12
    assert res["z_score_bb_u"] == 0.0
    assert res["z_score_tb_u"] == 0.0
    assert res["status_gizi_bb_u"] == "Berat Badan Normal"
    assert res["status_gizi_tb_u"] == "Normal"
    assert res["status_gizi_bb_tb"] == "Gizi Baik"
    assert res["is_alert"] is False


def test_stunted_child_triggers_alert():
    res = calculate_nutrition_status(
        jenis_kelamin="P",
        tanggal_lahir=date(2024, 12, 2),
        tanggal_ukur=date(2026, 12, 2),
        berat_badan_kg=9.5,
        tinggi_badan_cm=78.0,  # Well below -2 SD for 24-month girl (83.2)
    )
    assert res["usia_bulan"] == 24
    assert res["z_score_tb_u"] < -2.0
    assert res["status_gizi_tb_u"] in ("Pendek", "Sangat Pendek")
    assert res["is_alert"] is True
