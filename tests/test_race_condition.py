"""
NFR-02: Race Condition Verification Script
Tests:
1. Parallel measurement submission for the same balita on the same date -> only 1 succeeds (201), others get 409 Conflict.
2. Parallel consultation confirmation with the same version -> only 1 succeeds (200), others get 409 Conflict.
"""
import concurrent.futures
from datetime import date
import os
import requests

BASE_URL = os.getenv("GATEWAY_URL", "http://localhost:8000")


def login(email: str, password: str = "Password123!") -> str:
    r = requests.post(f"{BASE_URL}/api/v1/auth/login", json={"email": email, "password": password}, timeout=5)
    r.raise_for_status()
    return r.json()["data"]["access_token"]


def test_parallel_measurement():
    token = login("kader1@posyandu.id")
    headers = {"Authorization": f"Bearer {token}"}
    balita_list = requests.get(f"{BASE_URL}/api/v1/master/balita", headers=headers, timeout=5).json()["data"]
    balita_uuid = balita_list[0]["uuid"]
    today_str = date.today().isoformat()

    payload = {
        "balita_uuid": balita_uuid,
        "tanggal_ukur": today_str,
        "berat_badan_kg": 11.2,
        "tinggi_badan_cm": 84.0,
        "cara_ukur": "berdiri",
    }

    def send_measure(_):
        return requests.post(f"{BASE_URL}/api/v1/measurements", json=payload, headers=headers, timeout=10).status_code

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        statuses = list(ex.map(send_measure, range(5)))

    print("[NFR-02 Measurement Race Test] Statuses:", statuses)
    assert statuses.count(201) <= 1, "At most 1 measurement should succeed!"
    assert 409 in statuses, "Concurrent requests must return 409 Conflict!"


def test_parallel_consultation_confirm():
    kader_token = login("kader1@posyandu.id")
    pkm_token = login("puskesmas1@posyandu.id")

    balita_list = requests.get(
        f"{BASE_URL}/api/v1/master/balita",
        headers={"Authorization": f"Bearer {kader_token}"},
        timeout=5,
    ).json()["data"]
    balita_uuid = balita_list[0]["uuid"]

    created = requests.post(
        f"{BASE_URL}/api/v1/consultations",
        json={"balita_uuid": balita_uuid, "keluhan_utama": "Uji race condition konfirmasi tiket"},
        headers={"Authorization": f"Bearer {kader_token}"},
        timeout=5,
    ).json()["data"]

    tiket_uuid = created["uuid"]
    confirm_payload = {
        "version": created["version"],
        "jadwal_konsultasi": "2026-12-20T09:00:00Z",
        "metode_konsultasi": "daring",
        "catatan_konfirmasi": "Konfirmasi paralel",
    }

    def send_confirm(_):
        return requests.patch(
            f"{BASE_URL}/api/v1/consultations/{tiket_uuid}/confirm",
            json=confirm_payload,
            headers={"Authorization": f"Bearer {pkm_token}"},
            timeout=10,
        ).status_code

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        statuses = list(ex.map(send_confirm, range(5)))

    print("[NFR-02 Consultation Optimistic Lock Test] Statuses:", statuses)
    assert statuses.count(200) == 1, "Exactly 1 confirmation should succeed!"
    assert statuses.count(409) == 4, "Remaining 4 confirmations must get 409 Conflict!"


if __name__ == "__main__":
    test_parallel_measurement()
    test_parallel_consultation_confirm()
    print("ALL NFR-02 RACE CONDITION TESTS PASSED!")
