# GoTaungoo — Production Deployment Guide

This guide covers deploying **GoTaungoo** (FastAPI + PostgreSQL + React + WebSockets) safely to production.

---

## 1. Environment Variables Checklist

### Backend (`backend/.env` — copy from `backend/.env.production.example`)
- `ENVIRONMENT=production`
- `SEED_DEMO_DATA=false` (**Required** — prevents seeding demo accounts in production; only `vehicle_types` are ensured)
- `ENABLE_DOCS=false` (recommended in production; set `true` only behind VPN/auth)
- `FORCE_HTTPS_HEADERS=true` (enables HSTS `Strict-Transport-Security`)
- `JWT_SECRET_KEY` — generate a 64-char random hex secret (`python -c "import secrets; print(secrets.token_hex(32))"`)
- `DATABASE_URL` — dedicated least-privilege PostgreSQL user & strong password
- `CORS_ORIGINS` — exact production frontend origins only (e.g., `https://gotaungoo.com,https://www.gotaungoo.com`)

### Frontend (`frontend/.env.production` — copy from `frontend/.env.production.example`)
- `VITE_API_BASE_URL=https://api.gotaungoo.com/api`
  *(WebSocket URL `wss://api.gotaungoo.com/api/ws` is derived automatically from `VITE_API_BASE_URL`.)*

---

## 2. Database Setup & Migrations

Run SQL migrations in order before starting the backend:
```bash
psql "$DATABASE_URL" -f backend/migrations/001_phase1_booking_and_security.sql
```

### Create Initial Production Admin Account
Because `SEED_DEMO_DATA=false` in production, create your first real Admin account once:
```bash
cd backend
python -c "
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import User, UserRole
db = SessionLocal()
db.add(User(full_name='Admin', email='admin@yourdomain.com', phone='09xxxxxxxxx', password_hash=hash_password('CHANGE_ME_STRONG'), role=UserRole.admin, is_active=True))
db.commit()
db.close()
"
```

---

## 3. Private Document Storage Security

- **Public photos** (`profile_*`, `vehicle_photo_*`) are stored in `backend/uploads/` and served via `/uploads/`.
- **Private documents** (`license_front_*`, `license_back_*`, `vehicle_doc_*`) are stored outside `/uploads/` in `backend/private_uploads/` and served **only** via `GET /api/documents/{filename}` with JWT authentication + RBAC:
  - `admin`: can view all driver documents for verification.
  - `driver`: can view only their own documents.
  - `customer` / unauthenticated: denied (`401` / `403`).
- Back up `backend/private_uploads/` and `backend/uploads/` regularly alongside PostgreSQL.

---

## 4. Backend Production Run (Uvicorn)

```bash
cd backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips="*"
```
> **Note on WebSockets:** With the in-memory `ConnectionManager`, run `--workers 1` (single async worker handles thousands of concurrent WebSockets cleanly). If scaling to multiple workers later, add Redis Pub/Sub to `ws_manager.py`.

---

## 5. Frontend Production Build

```bash
cd frontend
npm ci
npm run build
# Static files are generated in frontend/dist/
```

---

## 6. Nginx HTTPS Reverse Proxy (with WebSocket Support)

```nginx
server {
    listen 443 ssl http2;
    server_name gotaungoo.com www.gotaungoo.com;

    ssl_certificate /etc/letsencrypt/live/gotaungoo.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/gotaungoo.com/privkey.pem;

    # Frontend SPA
    root /var/www/gotaungoo/frontend/dist;
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Backend API + WebSockets
    location /api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }

    # Public avatars & vehicle photos only
    location /uploads/ {
        proxy_pass http://127.0.0.1:8000/uploads/;
    }
}
```

---

## 7. PostgreSQL Backup & Restore

### Windows PowerShell
```powershell
# Create timestamped backup in backups/
.\scripts\backup_db.ps1

# Restore from a backup dump
.\scripts\restore_db.ps1 -BackupFile ".\backups\gotaungoo_20261214_143000.dump"
```

### Linux Cron (Daily at 02:00 AM)
```cron
0 2 * * * pg_dump -Fc -h 127.0.0.1 -U gotaungoo_user gotaungoo > /var/backups/gotaungoo/gotaungoo_$(date +\%F).dump
```
