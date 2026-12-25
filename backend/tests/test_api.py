from concurrent.futures import ThreadPoolExecutor
import uuid

from fastapi.testclient import TestClient

from app.main import app


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def unique_suffix() -> str:
    return uuid.uuid4().hex[:8]


def register_user(client: TestClient, role: str, name: str):
    sfx = unique_suffix()
    payload = {
        "full_name": name,
        "email": f"{role}_{sfx}@test.gotaungoo.com",
        "phone": f"099{int(sfx, 16) % 100000000:08d}",
        "password": "password123",
        "role": role,
    }
    if role == "driver":
        payload["license_number"] = f"LIC-{sfx.upper()}"
    res = client.post("/api/auth/register", json=payload)
    assert res.status_code == 201, res.text
    return res.json()


def login_admin(client: TestClient) -> str:
    res = client.post(
        "/api/auth/login",
        json={"identifier": "admin@gotaungoo.com", "password": "admin123"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_health_and_docs():
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.json()["database"] == "connected"

        docs = client.get("/docs")
        assert docs.status_code == 200

        vt_res = client.get("/api/customer/vehicle-types")
        assert vt_res.status_code == 200
        codes = {vt["code"] for vt in vt_res.json()}
        assert {"taxi", "motorcycle", "three_wheeler"}.issubset(codes)


def test_rbac_and_unapproved_driver_restrictions():
    with TestClient(app) as client:
        cust = register_user(client, "customer", "Test Customer")
        drv = register_user(client, "driver", "Pending Driver")

        # Customer cannot access admin stats
        res = client.get("/api/admin/stats", headers=auth_headers(cust["access_token"]))
        assert res.status_code == 403

        # Unapproved driver cannot go online
        res = client.patch(
            "/api/driver/status",
            json={"is_online": True},
            headers=auth_headers(drv["access_token"]),
        )
        assert res.status_code == 403


def test_manual_booking_lifecycle_active_limit_and_review():
    with TestClient(app) as client:
        admin_token = login_admin(client)
        cust = register_user(client, "customer", "Manual Rider")
        drv = register_user(client, "driver", "Approved Manual Driver")
        driver_id = drv["user"]["driver_id"]

        vts = client.get("/api/customer/vehicle-types").json()
        taxi_id = next(v["id"] for v in vts if v["code"] == "taxi")

        # Driver registers vehicle
        sfx = unique_suffix().upper()
        v_res = client.put(
            "/api/driver/vehicle",
            json={
                "vehicle_type_id": taxi_id,
                "plate_number": f"TGO-{sfx}",
                "brand": "Toyota",
                "model": "Vitz",
                "color": "White",
                "year": 2020,
            },
            headers=auth_headers(drv["access_token"]),
        )
        assert v_res.status_code == 200, v_res.text

        # Admin approves driver
        ap_res = client.patch(
            f"/api/admin/drivers/{driver_id}/approval",
            json={"approval_status": "approved"},
            headers=auth_headers(admin_token),
        )
        assert ap_res.status_code == 200
        assert ap_res.json()["approval_status"] == "approved"

        # Driver goes online & sets location near Taungoo center
        st_res = client.patch(
            "/api/driver/status",
            json={"is_online": True},
            headers=auth_headers(drv["access_token"]),
        )
        assert st_res.status_code == 200
        assert st_res.json()["is_online"] is True

        loc_res = client.put(
            "/api/driver/location",
            json={"latitude": 18.9430, "longitude": 96.4340},
            headers=auth_headers(drv["access_token"]),
        )
        assert loc_res.status_code == 200

        # Customer creates manual booking
        b1 = client.post(
            "/api/bookings/manual",
            json={
                "vehicle_type_id": taxi_id,
                "driver_id": driver_id,
                "pickup_address": "Taungoo Clock Tower",
                "pickup_lat": 18.9432,
                "pickup_lng": 96.4342,
                "destination_address": "Taungoo University",
                "destination_lat": 18.9250,
                "destination_lng": 96.4500,
                "payment_method": "cash",
            },
            headers=auth_headers(cust["access_token"]),
        )
        assert b1.status_code == 201, b1.text
        booking_data = b1.json()
        assert booking_data["status"] == "pending"
        assert booking_data["driver_id"] is None

        # Driver sees incoming request and accepts it
        reqs = client.get("/api/driver/requests", headers=auth_headers(drv["access_token"])).json()
        req = next(r for r in reqs if r["booking_id"] == booking_data["id"])
        acc = client.post(
            f"/api/driver/requests/{req['id']}/accept",
            headers=auth_headers(drv["access_token"]),
        )
        assert acc.status_code == 200, acc.text
        assert acc.json()["status"] == "accepted"
        assert acc.json()["driver_id"] == driver_id

        # Second manual booking to same busy driver MUST be rejected
        b2 = client.post(
            "/api/bookings/manual",
            json={
                "vehicle_type_id": taxi_id,
                "driver_id": driver_id,
                "pickup_address": "Myoma Market",
                "pickup_lat": 18.9440,
                "pickup_lng": 96.4350,
                "destination_address": "Railway Station",
                "destination_lat": 18.9395,
                "destination_lng": 96.4302,
                "payment_method": "cash",
            },
            headers=auth_headers(cust["access_token"]),
        )
        assert b2.status_code == 409

        # Progress trip: driver_arrived -> in_progress -> completed
        for next_st in ("driver_arrived", "in_progress", "completed"):
            upd = client.patch(
                f"/api/driver/trips/{booking_data['id']}/status",
                json={"status": next_st},
                headers=auth_headers(drv["access_token"]),
            )
            assert upd.status_code == 200, upd.text
            assert upd.json()["status"] == next_st

        # Verify payment marked paid
        detail = client.get(
            f"/api/bookings/{booking_data['id']}",
            headers=auth_headers(cust["access_token"]),
        ).json()
        assert detail["payment"]["status"] == "paid"

        # Customer submits review
        rev = client.post(
            f"/api/bookings/{booking_data['id']}/review",
            json={"rating": 5, "comment": "Very polite and safe driver!"},
            headers=auth_headers(cust["access_token"]),
        )
        assert rev.status_code == 201
        assert rev.json()["review"]["rating"] == 5

        # Clean up driver offline so other tests stay clean
        client.patch(
            "/api/driver/status",
            json={"is_online": False},
            headers=auth_headers(drv["access_token"]),
        )


def test_smart_booking_concurrent_accept_transaction():
    with TestClient(app) as client:
        admin_token = login_admin(client)
        cust = register_user(client, "customer", "Smart Rider")
        d1 = register_user(client, "driver", "Smart Driver 1")
        d2 = register_user(client, "driver", "Smart Driver 2")

        vts = client.get("/api/customer/vehicle-types").json()
        moto_id = next(v["id"] for v in vts if v["code"] == "motorcycle")

        for drv, coords in [(d1, (18.9431, 96.4341)), (d2, (18.9433, 96.4343))]:
            sfx = unique_suffix().upper()
            client.put(
                "/api/driver/vehicle",
                json={
                    "vehicle_type_id": moto_id,
                    "plate_number": f"MOTO-{sfx}",
                    "brand": "Honda",
                    "model": "Click",
                    "color": "Black",
                    "year": 2023,
                },
                headers=auth_headers(drv["access_token"]),
            )
            client.patch(
                f"/api/admin/drivers/{drv['user']['driver_id']}/approval",
                json={"approval_status": "approved"},
                headers=auth_headers(admin_token),
            )
            client.put(
                "/api/driver/location",
                json={"latitude": coords[0], "longitude": coords[1]},
                headers=auth_headers(drv["access_token"]),
            )
            client.patch(
                "/api/driver/status",
                json={"is_online": True},
                headers=auth_headers(drv["access_token"]),
            )

        # Create smart booking right next to d1 and d2
        sb = client.post(
            "/api/bookings/smart",
            json={
                "vehicle_type_id": moto_id,
                "pickup_address": "Taungoo Center",
                "pickup_lat": 18.9430,
                "pickup_lng": 96.4340,
                "destination_address": "Shwesandaw Pagoda",
                "destination_lat": 18.9482,
                "destination_lng": 96.4388,
                "payment_method": "kbzpay",
            },
            headers=auth_headers(cust["access_token"]),
        )
        assert sb.status_code == 201, sb.text
        booking_id = sb.json()["id"]

        r1 = next(
            r for r in client.get("/api/driver/requests", headers=auth_headers(d1["access_token"])).json()
            if r["booking_id"] == booking_id
        )
        r2 = next(
            r for r in client.get("/api/driver/requests", headers=auth_headers(d2["access_token"])).json()
            if r["booking_id"] == booking_id
        )

        # Both drivers race to accept simultaneously
        def attempt_accept(token: str, req_id: int) -> int:
            with TestClient(app) as c:
                resp = c.post(
                    f"/api/driver/requests/{req_id}/accept",
                    headers=auth_headers(token),
                )
                return resp.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(attempt_accept, d1["access_token"], r1["id"])
            f2 = pool.submit(attempt_accept, d2["access_token"], r2["id"])
            codes = sorted([f1.result(), f2.result()])

        # Strictly ONE driver gets 200 OK, the other gets 409 Conflict!
        assert codes == [200, 409], f"Expected [200, 409], got {codes}"

        # Verify Admin stats work
        stats = client.get("/api/admin/stats", headers=auth_headers(admin_token))
        assert stats.status_code == 200
        assert stats.json()["total_bookings"] >= 1


def test_driver_3step_multipart_registration():
    with TestClient(app) as client:
        vts = client.get("/api/customer/vehicle-types").json()
        taxi_id = next(v["id"] for v in vts if v["code"] == "taxi")
        sfx = unique_suffix()
        fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"

        res = client.post(
            "/api/auth/register-driver",
            data={
                "full_name": "Ko Zaw Lin",
                "phone": f"097{int(sfx, 16) % 100000000:08d}",
                "password": "password123",
                "address": "Myoma Ward, Taungoo",
                "license_type": "B (Private / Taxi)",
                "license_number": f"BGO-{sfx.upper()}",
                "license_issue_date": "2022-01-15",
                "license_expiry_date": "2028-01-15",
                "vehicle_type_id": str(taxi_id),
                "vehicle_model": "Toyota Probox",
                "plate_number": f"BGO-{sfx[:4].upper()}",
            },
            files={
                "profile_photo": ("profile.png", fake_png, "image/png"),
                "license_front_photo": ("lic_front.png", fake_png, "image/png"),
                "license_back_photo": ("lic_back.png", fake_png, "image/png"),
                "vehicle_registration_doc": ("reg.pdf", b"%PDF-1.4 test", "application/pdf"),
                "vehicle_photo": ("car.png", fake_png, "image/png"),
            },
        )
        assert res.status_code == 201, res.text
        token = res.json()["access_token"]
        assert res.json()["user"]["email"] is None
        assert res.json()["user"]["profile_photo_url"].startswith("/uploads/")

        prof = client.get("/api/driver/profile", headers=auth_headers(token))
        assert prof.status_code == 200, prof.text
        p = prof.json()
        assert p["license_type"] == "B (Private / Taxi)"
        assert p["license_front_photo_url"].startswith("/uploads/")
        assert p["license_back_photo_url"].startswith("/uploads/")
        assert p["vehicle"]["registration_doc_url"].startswith("/uploads/")
        assert p["vehicle"]["vehicle_photo_url"].startswith("/uploads/")

        # Verify uploaded file is publicly served via /uploads
        img_res = client.get(p["profile_photo_url"])
        assert img_res.status_code == 200

