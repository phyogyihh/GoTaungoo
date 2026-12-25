# GoTaungoo — Modern Transportation Booking Web Application

Full-stack transportation booking platform for **Taungoo**, supporting **Taxi**, **Motorcycle Taxi**, and **Three-Wheeler** rides with both **Manual Booking** and **Smart Matching**.

## Tech Stack
- **Frontend**: React.js, Vite, Tailwind CSS, React Router, Axios, Leaflet Map (`react-leaflet`)
- **Backend**: Python FastAPI, SQLAlchemy 2.0, JWT Authentication (`PyJWT`), `bcrypt` password hashing
- **Database**: PostgreSQL 18 (`gotaungoo`)

## Database Schema (9 PostgreSQL Tables)
- `users` — Customers, Drivers, Admins (with bcrypt password hash & role)
- `drivers` — Driver approval status (`pending`, `approved`, `rejected`), online toggle, ratings, trip counts
- `vehicles` — Driver vehicle details (plate number, brand, model, color, year)
- `vehicle_types` — Taxi, Motorcycle Taxi, Three-Wheeler pricing & capacity
- `driver_locations` — Live driver GPS coordinates in Taungoo
- `bookings` — Manual & Smart bookings with lifecycle timestamps & fares
- `booking_requests` — Targeted & smart-matched driver requests with transactional acceptance
- `payments` — Payment method (`cash`, `kbzpay`, `wavepay`) & payment status
- `reviews` — Post-trip customer ratings & comments

## Key Business Rules Enforced
1. **Password Security**: All passwords hashed with `bcrypt`.
2. **JWT + RBAC**: Role-based authorization for `customer`, `driver`, and `admin`.
3. **Admin Approval Gate**: Unapproved drivers cannot go online or accept bookings.
4. **Single Active Trip Rule**: A driver cannot hold more than 1 active booking (`accepted`, `driver_arrived`, `in_progress`).
5. **Race-Condition-Safe Acceptance**: PostgreSQL `SELECT ... FOR UPDATE` row-level locks on both `drivers` and `bookings` prevent two drivers from accepting the same booking simultaneously.

## Running Locally

### 1. Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 0.0.0.0 --port 8000
```
- API Health: `http://localhost:8000/api/health`
- Interactive Swagger Docs: `http://localhost:8000/docs`
- ReDoc API Docs: `http://localhost:8000/redoc`

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm run dev
```
- Web App: `http://localhost:5173`

### 3. Run Automated Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Demo Accounts (Pre-seeded)
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@gotaungoo.com` | `admin123` |
| **Customer** | `customer@gotaungoo.com` | `customer123` |
| **Driver (Approved Taxi)** | `driver1@gotaungoo.com` | `driver123` |
| **Driver (Approved Moto)** | `driver2@gotaungoo.com` | `driver123` |
| **Driver (Approved 3-Wheeler)** | `driver3@gotaungoo.com` | `driver123` |
| **Driver (Pending Approval)** | `driver4@gotaungoo.com` | `driver123` |
