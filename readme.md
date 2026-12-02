# Posyandu Terintegrasi — Distributed Microservices Backend

Backend sistem terdistribusi untuk **Sistem Informasi Pelayanan dan Pemantauan Tumbuh Kembang Posyandu Terintegrasi**, dirancang untuk terintegrasi dengan frontend **Vue.js** melalui **API Gateway (`http://localhost:8000`)**.

## Arsitektur & Teknologi
- **API Gateway (`gateway/`, Port `8000`):** Node.js + Express + `http-proxy-middleware` + JWT Verification + Anti-spoofing RBAC Header Injection + **Swagger UI (`/api-docs`)**.
- **`auth-master-service` (`services/auth-master-service/`, HTTP `3001`, gRPC `50051`):** Node.js + Express + gRPC Server (`MasterDataService`) — FR-01, FR-02, FR-03.
- **`measurement-service` (`services/measurement-service/`, HTTP `3002` x2 replika, gRPC `50052`):** Python + FastAPI + Redis Distributed Lock + Kalkulator Z-Score WHO/Permenkes No. 2/2020 + RabbitMQ Publisher + gRPC Client/Server (`MeasurementLookupService`) — FR-04, FR-05, FR-06, FR-07.
- **`consultation-service` (`services/consultation-service/`, HTTP `3003`):** Node.js + Express + Optimistic Locking (`version`) + gRPC Clients + RabbitMQ Publisher — FR-08, FR-09, FR-13.
- **`content-notif-service` (`services/content-notif-service/`, HTTP `3004`):** Python + FastAPI + RabbitMQ Idempotent Consumer (`processed_events`) — FR-10, FR-11, FR-12.
- **Infrastruktur:** MySQL 8.0 (`db_posyandu`, 12 tabel sesuai `docs/ERD.md`), Redis 7, RabbitMQ 3 (`posyandu.events`), HashiCorp Consul (`8500`), Nginx Load Balancer (Round Robin untuk `measurement-service-1` & `measurement-service-2`).

## Menjalankan Sistem (Docker Compose)
```bash
cp .env.example .env
docker compose up -d --build
```

## Dokumentasi API (Swagger UI & OpenAPI)
Setelah stack berjalan:
- **Swagger UI:** `http://localhost:8000/api-docs`
- **OpenAPI JSON:** `http://localhost:8000/api-docs.json`
- **File Spesifikasi:** `docs/api/openapi.yaml`
- **Consul UI:** `http://localhost:8500`
- **RabbitMQ Management UI:** `http://localhost:15672` (`posyandu_mq` / `posyandu_mq_secret`)

## Akun Demo (Password: `Password123!`)
- **Admin:** `admin@posyandu.id`
- **Petugas Puskesmas:** `puskesmas1@posyandu.id`
- **Kader Posyandu:** `kader1@posyandu.id`
- **Masyarakat (Orang Tua):** `ortu1@posyandu.id`

## Pengujian
```bash
# Unit test kalkulator antropometri WHO
pytest services/measurement-service/tests/

# End-to-End API test (FR-01 .. FR-13)
python tests/test_e2e_api.py

# Non-Functional Tests (NFR-02, NFR-03, NFR-04)
python tests/test_race_condition.py
python tests/test_async_resilience.py
k6 run tests/load_test_k6.js
```
