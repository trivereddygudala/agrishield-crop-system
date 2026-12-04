try:
    import pytest
except ModuleNotFoundError:
    class _PytestShim:
        class mark:
            @staticmethod
            def anyio(fn):
                return fn
        @staticmethod
        def fixture(*args, **kwargs):
            def _dec(fn):
                return fn
            return _dec
    pytest = _PytestShim()

from httpx import ASGITransport, AsyncClient
from bson import ObjectId

from backend.app.main import app
from backend.app.db.mongodb import db_instance, get_database
from backend.app.core.security import create_access_token
from backend.tests.mock_db import MockDatabase
import backend.app.routers.provider.equipment as eq_module

mock_db = MockDatabase()
db_instance.db = mock_db


async def override_get_database():
    return mock_db


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@pytest.fixture(autouse=True)
async def setup_env():
    db_instance.db = mock_db
    app.dependency_overrides[get_database] = override_get_database
    mock_db.users.records = []
    mock_db.equipment_bookings.records = []
    mock_db.equipment_catalog.records = []
    eq_module._in_memory_bookings = []
    eq_module._in_memory_catalog = []
    eq_module._provider_ops_store = {}
    yield
    mock_db.users.records = []
    mock_db.equipment_bookings.records = []
    mock_db.equipment_catalog.records = []
    eq_module._in_memory_bookings = []
    eq_module._in_memory_catalog = []
    eq_module._provider_ops_store = {}


@pytest.mark.anyio
async def test_provider_operations_and_upi_persistence():
    prov_oid = ObjectId()
    mock_db.users.records.append({
        "_id": prov_oid,
        "id": str(prov_oid),
        "email": "prov@agrishield.test",
        "role": "equipment_provider",
        "name": "Test Hub",
    })
    token = create_access_token(subject=str(prov_oid), role="equipment_provider")
    headers = {"Authorization": f"Bearer {token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        put_res = await client.put(
            "/api/v1/equipment/provider/operations",
            headers=headers,
            json={
                "duesMap": {"BK-1": {"bookingId": "BK-1", "balanceDue": 500, "isSettled": False}},
                "jobExpensesMap": {"BK-1": {"dieselCost": 470, "netProfit": 1130}},
                "calendarBlocks": {"eq-1_2026-12-10": {"reason": "Maintenance"}},
                "providerUpiId": "testhub@upi",
            },
        )
        assert put_res.status_code == 200, f"PUT operations failed: {put_res.status_code} {put_res.text}"
        data = put_res.json()
        assert data["duesMap"]["BK-1"]["balanceDue"] == 500
        assert data["providerUpiId"] == "testhub@upi"

        get_res = await client.get("/api/v1/equipment/provider/operations", headers=headers)
        assert get_res.status_code == 200
        assert get_res.json()["jobExpensesMap"]["BK-1"]["dieselCost"] == 470

        upi_res = await client.patch("/api/v1/equipment/provider/upi", headers=headers, json={"upiId": "newupi@ybl"})
        assert upi_res.status_code == 200
        assert upi_res.json()["providerUpiId"] == "newupi@ybl"


@pytest.mark.anyio
async def test_booking_edit_otp_review_and_admin_kyc():
    farmer_oid = ObjectId()
    prov_oid = ObjectId()
    admin_oid = ObjectId()

    mock_db.users.records.extend([
        {"_id": farmer_oid, "id": str(farmer_oid), "role": "farmer", "phone": "9000000001", "name": "Ravi"},
        {"_id": prov_oid, "id": str(prov_oid), "role": "equipment_provider", "phone": "9000000002", "name": "Srinivasa Hub"},
        {"_id": admin_oid, "id": str(admin_oid), "role": "admin", "email": "admin@agrishield.test"},
    ])
    mock_db.equipment_catalog.records.append({
        "id": "eq-tractor-1",
        "title": "John Deere 5050D",
        "providerId": str(prov_oid),
        "available": True,
        "rating": 0,
    })
    mock_db.equipment_bookings.records.append({
        "id": "BK-OTP-1",
        "bookingId": "BK-OTP-1",
        "userId": str(farmer_oid),
        "farmerPhone": "9000000001",
        "equipmentId": "eq-tractor-1",
        "providerId": str(prov_oid),
        "status": "pending",
        "acres": 2,
        "totalCost": 1600,
        "bookingDate": "2026-12-12",
        "timeSlot": "Early Morning (6 AM - 10 AM)",
    })

    farmer_hdr = {"Authorization": f"Bearer {create_access_token(subject=str(farmer_oid), role='farmer')}"}
    prov_hdr = {"Authorization": f"Bearer {create_access_token(subject=str(prov_oid), role='equipment_provider')}"}
    admin_hdr = {"Authorization": f"Bearer {create_access_token(subject=str(admin_oid), role='admin')}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Modify pending booking
        edit_res = await client.patch(
            "/api/v1/equipment/bookings/BK-OTP-1",
            headers=farmer_hdr,
            json={"acres": 4, "totalCost": 3200, "bookingDate": "2026-12-14"},
        )
        assert edit_res.status_code == 200
        assert edit_res.json()["booking"]["acres"] == 4

        # 2. Provider accepts with exact service time window (e.g. 14:00 - 16:00 -> 2:00 PM - 4:00 PM)
        conf_res = await client.patch(
            "/api/v1/equipment/bookings/BK-OTP-1/status",
            headers=prov_hdr,
            json={
                "status": "confirmed",
                "startTime": "14:00",
                "endTime": "16:00",
                "confirmedTimeWindow": "2:00 PM - 4:00 PM",
            },
        )
        assert conf_res.status_code == 200
        assert conf_res.json()["booking"]["confirmedTimeWindow"] == "2:00 PM - 4:00 PM"

        # 2b. Adjust time window via /schedule endpoint
        sched_res = await client.patch(
            "/api/v1/equipment/bookings/BK-OTP-1/schedule",
            headers=prov_hdr,
            json={"startTime": "14:30", "endTime": "16:30"},
        )
        assert sched_res.status_code == 200
        assert "2:30 PM - 4:30 PM" in sched_res.json()["booking"]["confirmedTimeWindow"]

        # 2c. Farmer cannot report payment BEFORE Provider taps Finish Work
        early_pay_res = await client.post(
            "/api/v1/equipment/bookings/BK-OTP-1/farmer-payment-notify",
            headers=farmer_hdr,
            json={"paymentMode": "Paid via UPI", "amount": 2400},
        )
        assert early_pay_res.status_code == 409

        # 2d. Provider taps Finish Work -> status transitions to work_finished and unlocks payment
        fin_res = await client.patch(
            "/api/v1/equipment/bookings/BK-OTP-1/status",
            headers=prov_hdr,
            json={"status": "work_finished", "providerUpiId": "prov@ybl"},
        )
        assert fin_res.status_code == 200
        assert fin_res.json()["booking"]["status"] == "work_finished"
        assert fin_res.json()["booking"]["paymentStatus"] == "awaiting_payment"

        # 2e. Farmer can now submit post-finish payment details (UPI / Cash)
        farmer_pay_res = await client.post(
            "/api/v1/equipment/bookings/BK-OTP-1/farmer-payment-notify",
            headers=farmer_hdr,
            json={"paymentMode": "Paid via UPI", "amount": 2400},
        )
        assert farmer_pay_res.status_code == 200
        assert farmer_pay_res.json()["booking"]["paymentStatus"] == "farmer_paid_pending_confirm"

        # 3. Complete booking & submit verified farmer review
        comp_res = await client.patch(
            "/api/v1/equipment/bookings/BK-OTP-1/status",
            headers=prov_hdr,
            json={"status": "completed", "paymentMode": "Paid via Online UPI", "settlementType": "upi", "settledAmount": 2400, "balanceDue": 0},
        )
        assert comp_res.status_code == 200

        rev_res = await client.post("/api/v1/equipment/bookings/BK-OTP-1/review", headers=farmer_hdr, json={"rating": 5, "comment": "On-time work"})
        assert rev_res.status_code == 200
        assert rev_res.json()["farmerReview"]["rating"] == 5

        # 3b. Drone per-tank booking unit & machineSpecs preservation
        drone_res = await client.post(
            "/api/v1/equipment/bookings",
            headers=farmer_hdr,
            json={
                "id": "BK-DRONE-1",
                "equipmentId": "EQ-DRONE-1",
                "providerId": str(prov_oid),
                "category": "drone",
                "unitMode": "tank",
                "quantity": 6,
                "unitLabel": "Tanks",
                "machineSpecs": {
                    "tankCapacity": "16 Litres Tank",
                    "sprayMaterial": "Nano Urea / Foliar Micronutrients",
                    "waterSource": "Farmer Provides Clean Water at Plot",
                },
                "date": "2026-12-21",
                "timeSlot": "Early Morning (6:00 AM - 10:00 AM)",
                "totalCost": 2700,
            },
        )
        assert drone_res.status_code == 200
        assert drone_res.json()["booking"]["unitMode"] == "tank"
        assert drone_res.json()["booking"]["quantity"] == 6
        assert drone_res.json()["booking"]["paymentStatus"] == "unpaid"
        assert drone_res.json()["booking"]["machineSpecs"]["tankCapacity"] == "16 Litres Tank"

        # 4. Admin KYC approval
        kyc_res = await client.patch(f"/api/admin/users/{str(prov_oid)}/kyc", headers=admin_hdr, json={"kyc_status": "verified"})
        assert kyc_res.status_code == 200
        assert kyc_res.json()["kyc_status"] == "verified"


if __name__ == "__main__":
    import asyncio
    async def _run_all():
        db_instance.db = mock_db
        app.dependency_overrides[get_database] = override_get_database
        await test_provider_operations_and_upi_persistence()
        mock_db.users.records = []
        mock_db.equipment_bookings.records = []
        mock_db.equipment_catalog.records = []
        eq_module._in_memory_bookings = []
        eq_module._in_memory_catalog = []
        eq_module._provider_ops_store = {}
        await test_booking_edit_otp_review_and_admin_kyc()
        print("BACKEND_UPGRADE_TESTS_PASSED")
    asyncio.run(_run_all())
