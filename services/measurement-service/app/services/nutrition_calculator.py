from datetime import date
from .who_standards import WFA_BOYS, WFA_GIRLS, HFA_BOYS, HFA_GIRLS, WFH_BOYS, WFH_GIRLS
from ..core.responses import AppError


def calculate_age_months(birth_date: date, measure_date: date) -> int:
    if measure_date < birth_date:
        raise AppError(422, "Tanggal pengukuran tidak boleh lebih awal dari tanggal lahir.", "INVALID_DATE")

    months = (measure_date.year - birth_date.year) * 12 + (measure_date.month - birth_date.month)
    if measure_date.day < birth_date.day:
        months -= 1

    if months < 0 or months > 60:
        raise AppError(
            422,
            f"Usia balita ({months} bulan) berada di luar rentang standar antropometri (0-60 bulan).",
            "AGE_OUT_OF_RANGE",
        )
    return months


def _interpolate_reference(table: list[tuple[float, float, float, float]], x: float) -> tuple[float, float, float]:
    if x <= table[0][0]:
        return table[0][1], table[0][2], table[0][3]
    if x >= table[-1][0]:
        return table[-1][1], table[-1][2], table[-1][3]

    for i in range(len(table) - 1):
        x0, m1_0, med_0, p1_0 = table[i]
        x1, m1_1, med_1, p1_1 = table[i + 1]
        if x0 <= x <= x1:
            ratio = (x - x0) / (x1 - x0)
            m1 = m1_0 + ratio * (m1_1 - m1_0)
            med = med_0 + ratio * (med_1 - med_0)
            p1 = p1_0 + ratio * (p1_1 - p1_0)
            return m1, med, p1

    return table[-1][1], table[-1][2], table[-1][3]


def _compute_z_score(value: float, minus_1sd: float, median: float, plus_1sd: float) -> float:
    """Permenkes No. 2 Tahun 2020 piecewise Z-score formula."""
    if value < median:
        denom = median - minus_1sd
    else:
        denom = plus_1sd - median
    if denom <= 0:
        return 0.0
    return round((value - median) / denom, 2)


def classify_bb_u(z: float) -> str:
    if z < -3.0:
        return "Berat Badan Sangat Kurang"
    if z < -2.0:
        return "Berat Badan Kurang"
    if z <= 1.0:
        return "Berat Badan Normal"
    return "Risiko Berat Badan Lebih"


def classify_tb_u(z: float) -> str:
    if z < -3.0:
        return "Sangat Pendek"
    if z < -2.0:
        return "Pendek"
    if z <= 3.0:
        return "Normal"
    return "Tinggi"


def classify_bb_tb(z: float) -> str:
    if z < -3.0:
        return "Gizi Buruk"
    if z < -2.0:
        return "Gizi Kurang"
    if z <= 1.0:
        return "Gizi Baik"
    if z <= 2.0:
        return "Berisiko Gizi Lebih"
    if z <= 3.0:
        return "Gizi Lebih"
    return "Obesitas"


def calculate_nutrition_status(
    jenis_kelamin: str,
    tanggal_lahir: date,
    tanggal_ukur: date,
    berat_badan_kg: float,
    tinggi_badan_cm: float,
) -> dict:
    if jenis_kelamin not in ("L", "P"):
        raise AppError(422, "jenis_kelamin harus 'L' atau 'P'.", "INVALID_GENDER")

    usia_bulan = calculate_age_months(tanggal_lahir, tanggal_ukur)

    wfa_table = WFA_BOYS if jenis_kelamin == "L" else WFA_GIRLS
    hfa_table = HFA_BOYS if jenis_kelamin == "L" else HFA_GIRLS
    wfh_table = WFH_BOYS if jenis_kelamin == "L" else WFH_GIRLS

    z_bb_u = _compute_z_score(berat_badan_kg, *_interpolate_reference(wfa_table, usia_bulan))
    z_tb_u = _compute_z_score(tinggi_badan_cm, *_interpolate_reference(hfa_table, usia_bulan))
    z_bb_tb = _compute_z_score(berat_badan_kg, *_interpolate_reference(wfh_table, tinggi_badan_cm))

    status_bb_u = classify_bb_u(z_bb_u)
    status_tb_u = classify_tb_u(z_tb_u)
    status_bb_tb = classify_bb_tb(z_bb_tb)

    is_alert = z_tb_u < -2.0 or z_bb_tb < -2.0 or z_bb_u < -2.0

    return {
        "usia_bulan": usia_bulan,
        "z_score_bb_u": z_bb_u,
        "z_score_tb_u": z_tb_u,
        "z_score_bb_tb": z_bb_tb,
        "status_gizi_bb_u": status_bb_u,
        "status_gizi_tb_u": status_tb_u,
        "status_gizi_bb_tb": status_bb_tb,
        "is_alert": is_alert,
    }
