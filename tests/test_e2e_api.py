"""
End-to-End API Smoke Test (FR-01 through FR-13) via API Gateway (http://localhost:8000).
"""
import os
import time
import requests

BASE_URL = os.getenv("GATEWAY_URL", "http://localhost:8000")


def login(email: str, password: str = "Password123!") -> dict:
    r = requests.post(f"{BASE_URL}/api/v1/auth/login", json={"email": email, "password": password}, timeout=5)
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    return r.json()["data"]


def main():
    # 1. Health & Swagger UI check
    assert requests.get(f"{BASE_URL}/health", timeout=5).status_code == 200
    assert requests.get(f"{BASE_URL}/api-docs.json", timeout=5).status_code == 200

    # 2. FR-01 Login across roles
    admin_auth = login("admin@posyandu.id")
    kader_auth = login("kader1@posyandu.id")
    pkm_auth = login("puskesmas1@posyandu.id")
    ortu_auth = login("ortu1@posyandu.id")

    # 3. FR-02 & FR-03 Master & Balita
    balita_res = requests.get(
        f"{BASE_URL}/api/v1/master/balita",
        headers={"Authorization": f"Bearer {kader_auth['access_token']}"},
        timeout=5,
    )
    assert balita_res.status_code == 200
    balita_uuid = balita_res.json()["data"][0]["uuid"]

    # 4. FR-06 Self-Assessment Calculator (Masyarakat)
    sim_res = requests.post(
        f"{BASE_URL}/api/v1/nutrition/calculate",
        json={
            "jenis_kelamin": "L",
            "tanggal_lahir": "2025-01-15",
            "tanggal_simulasi": "2026-12-02",
            "berat_badan_kg": 11.0,
            "tinggi_badan_cm": 85.0,
            "simpan_riwayat": True,
        },
        headers={"Authorization": f"Bearer {ortu_auth['access_token']}"},
        timeout=5,
    )
    assert sim_res.status_code == 200

    # 5. FR-07 KMS Digital
    kms_res = requests.get(
        f"{BASE_URL}/api/v1/measurements/balita/{balita_uuid}/kms",
        headers={"Authorization": f"Bearer {ortu_auth['access_token']}"},
        timeout=5,
    )
    assert kms_res.status_code == 200

    # 6. FR-08 & FR-09 Consultation + Follow-up
    c_res = requests.post(
        f"{BASE_URL}/api/v1/consultations",
        json={"balita_uuid": balita_uuid, "keluhan_utama": "Konsultasi e2e test berat badan"},
        headers={"Authorization": f"Bearer {ortu_auth['access_token']}"},
        timeout=5,
    )
    assert c_res.status_code == 201
    tiket = c_res.json()["data"]

    conf_res = requests.patch(
        f"{BASE_URL}/api/v1/consultations/{tiket['uuid']}/confirm",
        json={
            "version": tiket["version"],
            "jadwal_konsultasi": "2026-12-18T10:00:00Z",
            "metode_konsultasi": "kunjungan_puskesmas",
        },
        headers={"Authorization": f"Bearer {pkm_auth['access_token']}"},
        timeout=5,
    )
    assert conf_res.status_code == 200

    fu_res = requests.post(
        f"{BASE_URL}/api/v1/consultations/{tiket['uuid']}/follow-up",
        json={
            "diagnosis_ringkas": "Pertumbuhan baik, perlu pemantauan asupan protein",
            "rekomendasi_intervensi": "Lanjutkan MPASI seimbang",
            "pemberian_pmt_pemulihan": False,
            "perlu_rujukan_rs": False,
        },
        headers={"Authorization": f"Bearer {pkm_auth['access_token']}"},
        timeout=5,
    )
    assert fu_res.status_code == 201

    # 7. FR-10 & FR-11 Articles
    art_res = requests.get(f"{BASE_URL}/api/v1/articles", timeout=5)
    assert art_res.status_code == 200

    # 8. FR-12 Notifications (async)
    time.sleep(1.5)
    notif_res = requests.get(
        f"{BASE_URL}/api/v1/notifications",
        headers={"Authorization": f"Bearer {ortu_auth['access_token']}"},
        timeout=5,
    )
    assert notif_res.status_code == 200

    # 9. FR-13 Reports
    rep_res = requests.get(
        f"{BASE_URL}/api/v1/reports/summary",
        headers={"Authorization": f"Bearer {admin_auth['access_token']}"},
        timeout=5,
    )
    assert rep_res.status_code == 200
    print("ALL E2E API TESTS (FR-01 .. FR-13) PASSED!")


if __name__ == "__main__":
    main()
