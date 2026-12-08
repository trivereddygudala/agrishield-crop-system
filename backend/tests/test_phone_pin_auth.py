"""
Regression tests for Phone Number + 4-Digit Quick PIN registration & login (without OTP),
preserving existing username/email + password login compatibility.
"""

import pytest
from httpx import ASGITransport, AsyncClient

from backend.app.main import app
from backend.tests.mock_db import MockDatabase
from backend.app.db.mongodb import db_instance, get_database


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def setup_phone_pin_env():
    mock_db = MockDatabase()
    db_instance.db = mock_db
    app.dependency_overrides[get_database] = lambda: mock_db
    yield {"db": mock_db}
    app.dependency_overrides.pop(get_database, None)


@pytest.mark.anyio
async def test_register_with_phone_and_pin_then_login_by_phone_and_username(setup_phone_pin_env):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        reg_res = await ac.post(
            "/api/auth/register",
            json={
                "name": "Ramesh Reddy",
                "email": "ramesh_3210@agrishield.com",
                "password": "2580",
                "phone": "9876543210",
                "mobile": "9876543210",
                "role": "farmer",
                "farm_location": "Pasupugallu, Prakasam",
                "preferred_language": "te",
                "selected_crops": ["Tomato", "Chilli"],
            },
        )
        assert reg_res.status_code == 201, reg_res.text
        created = reg_res.json()
        assert created["phone"] == "9876543210"
        assert created["mobile"] == "9876543210"
        assert "password_hash" not in created

        # Login with raw 10-digit phone number + 4-digit PIN
        login_phone = await ac.post(
            "/api/auth/login",
            json={"email": "9876543210", "password": "2580"},
        )
        assert login_phone.status_code == 200, login_phone.text
        assert login_phone.json()["user"]["phone"] == "9876543210"

        # Login with +91 prefixed phone number + 4-digit PIN
        login_plus91 = await ac.post(
            "/api/auth/login",
            json={"email": "+91 9876543210", "password": "2580"},
        )
        assert login_plus91.status_code == 200, login_plus91.text

        # Existing username / email + PIN login pattern must still work
        login_user = await ac.post(
            "/api/auth/login",
            json={"email": "ramesh_3210", "password": "2580"},
        )
        assert login_user.status_code == 200, login_user.text

        # Wrong PIN rejects cleanly
        bad_pin = await ac.post(
            "/api/auth/login",
            json={"email": "9876543210", "password": "9999"},
        )
        assert bad_pin.status_code == 401


@pytest.mark.anyio
async def test_duplicate_phone_blocked_while_same_name_distinct_phones_allowed(setup_phone_pin_env):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        r1 = await ac.post(
            "/api/auth/register",
            json={
                "name": "Srinivas Rao",
                "email": "srinivas_1111@agrishield.com",
                "password": "4321",
                "phone": "9123451111",
                "role": "farmer",
            },
        )
        assert r1.status_code == 201, r1.text

        # Same 10-digit phone with +91 prefix must be rejected as duplicate phone
        r_dup_phone = await ac.post(
            "/api/auth/register",
            json={
                "name": "Another Farmer",
                "email": "another@agrishield.com",
                "password": "5555",
                "phone": "+919123451111",
                "role": "farmer",
            },
        )
        assert r_dup_phone.status_code == 400

        # Same full name with a DIFFERENT phone number & unique email succeeds
        r2 = await ac.post(
            "/api/auth/register",
            json={
                "name": "Srinivas Rao",
                "email": "srinivas_2222@agrishield.com",
                "password": "7788",
                "phone": "9123452222",
                "role": "farmer",
            },
        )
        assert r2.status_code == 201, r2.text


@pytest.mark.anyio
async def test_biometric_check_and_forgot_password_check_resolve_by_phone(setup_phone_pin_env):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        reg = await ac.post(
            "/api/auth/register",
            json={
                "name": "Lakshmi Devi",
                "email": "lakshmi_4455@agrishield.com",
                "password": "1357",
                "phone": "9988774455",
                "role": "farmer",
            },
        )
        assert reg.status_code == 201

        bio_res = await ac.get("/api/auth/biometric/check?account=9988774455")
        assert bio_res.status_code == 200
        assert bio_res.json()["exists"] is True

        fp_res = await ac.post(
            "/api/auth/forgot-password/check",
            json={"identifier": "9988774455", "contact_phone": "9988774455"},
        )
        assert fp_res.status_code == 200
        assert fp_res.json()["verified"] is True
        assert fp_res.json()["display_name"] == "Lakshmi Devi"
