"""
Regression tests for cross-portal count, role-breakdown, pagination, and metric consistency.
"""

import pytest
from bson import ObjectId
from datetime import datetime, timezone
from httpx import ASGITransport, AsyncClient

from backend.app.main import app
from backend.app.core.security import create_access_token
from backend.tests.mock_db import MockCollection, MockDatabase
from backend.app.db.mongodb import db_instance, get_database


class _InAwareMockCollection(MockCollection):
    def _matches(self, rec, query):
        # Support MongoDB $in queries on user_id/_id without mutating shared mock_db.py
        if any(k in ("_id", "user_id") and isinstance(v, dict) for k, v in query.items()):
            remaining = {}
            for k, v in query.items():
                if k in ("_id", "user_id") and isinstance(v, dict):
                    rec_val = rec.get(k)
                    candidates = [str(item) for item in v.get("$in", [])]
                    if "$in" in v and str(rec_val) not in candidates and rec_val not in v["$in"]:
                        return False
                else:
                    remaining[k] = v
            return super()._matches(rec, remaining)
        return super()._matches(rec, query)


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def setup_counts_env():
    mock_db = MockDatabase()
    mock_db.predictions = _InAwareMockCollection()
    db_instance.db = mock_db
    app.dependency_overrides[get_database] = lambda: mock_db

    admin_id = ObjectId()
    farmer_id = ObjectId()
    provider_id = ObjectId()
    legacy_tester_id = ObjectId()
    legacy_researcher_id = ObjectId()
    second_farmer_id = ObjectId()

    await mock_db.users.insert_many([
        {"_id": admin_id, "id": str(admin_id), "name": "Admin One", "email": "admin@test.com", "role": "admin", "farm_profile_completed": True},
        {"_id": farmer_id, "id": str(farmer_id), "name": "Farmer One", "email": "f1@test.com", "role": "farmer", "farm_profile_completed": True},
        {"_id": second_farmer_id, "id": str(second_farmer_id), "name": "Farmer Two", "email": "f2@test.com", "role": "farmer", "farm_profile_completed": False},
        {"_id": provider_id, "id": str(provider_id), "name": "Provider One", "email": "p1@test.com", "role": "provider", "farm_profile_completed": True},
        {"_id": legacy_tester_id, "id": str(legacy_tester_id), "name": "Old Tester", "email": "t1@test.com", "role": "tester", "farm_profile_completed": False},
        {"_id": legacy_researcher_id, "id": str(legacy_researcher_id), "name": "Old Researcher", "email": "r1@test.com", "role": "researcher", "farm_profile_completed": False},
    ])

    # Insert 12 predictions for farmer_id (8 healthy, 4 diseased, 1 marked retraining)
    preds = []
    for i in range(12):
        is_healthy = i < 8
        preds.append({
            "_id": ObjectId(),
            "user_id": str(farmer_id),
            "crop_name": "Tomato",
            "disease_name": "Healthy Tomato Leaf" if is_healthy else "Early Blight",
            "prediction_status": "healthy" if is_healthy else "diseased",
            "confidence": 0.92 if i != 11 else 0.55,
            "image_path": f"/uploads/sample_{i}.jpg",
            "prediction_date": "2026-12-06",
            "prediction_time": "14:00:00",
            "is_overridden": i == 11,
            "flagged_for_retraining": i == 11,
            "created_at": datetime.now(timezone.utc),
        })
    await mock_db.predictions.insert_many(preds)

    # Insert notification with both read: False and is_read: False to verify unread count clears cleanly
    notif_id = ObjectId()
    await mock_db.notifications.insert_one({
        "_id": notif_id,
        "user_id": str(farmer_id),
        "title": "Outbreak Alert",
        "message": "Check tomato crops",
        "category": "disease",
        "priority": "High",
        "read": False,
        "is_read": False,
        "created_at": datetime.now(timezone.utc),
    })

    yield {
        "db": mock_db,
        "admin_token": create_access_token(subject=str(admin_id), role="admin"),
        "farmer_token": create_access_token(subject=str(farmer_id), role="farmer"),
        "farmer_id": str(farmer_id),
        "notif_id": str(notif_id),
    }

    app.dependency_overrides.pop(get_database, None)


@pytest.mark.anyio
async def test_admin_users_returns_global_role_counts_across_filters(setup_counts_env):
    headers = {"Authorization": f"Bearer {setup_counts_env['admin_token']}"}
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        res_all = await ac.get("/api/admin/users?limit=25", headers=headers)
        assert res_all.status_code == 200
        d_all = res_all.json()
        assert d_all["total"] == 6
        rc = d_all["role_counts"]
        assert rc["total"] == 6
        assert rc["admin"] == 1
        assert rc["farmer"] == 2
        assert rc["equipment_provider"] == 1
        assert rc["legacy"] == 2
        assert rc["admin"] + rc["farmer"] + rc["equipment_provider"] + rc["legacy"] == rc["total"]

        # Filtering by farmer must keep role_counts global & unchanged
        res_f = await ac.get("/api/admin/users?limit=25&role_filter=farmer", headers=headers)
        assert res_f.status_code == 200
        d_f = res_f.json()
        assert d_f["total"] == 2
        assert d_f["role_counts"]["total"] == 6
        assert d_f["role_counts"]["admin"] == 1
        assert d_f["role_counts"]["equipment_provider"] == 1
        assert d_f["role_counts"]["legacy"] == 2

        # Filtering by legacy isolates the 2 deprecated-role users
        res_leg = await ac.get("/api/admin/users?limit=25&role_filter=legacy", headers=headers)
        assert res_leg.status_code == 200
        assert res_leg.json()["total"] == 2


@pytest.mark.anyio
async def test_admin_scans_returns_total_all_separate_from_filtered_total(setup_counts_env):
    headers = {"Authorization": f"Bearer {setup_counts_env['admin_token']}"}
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        res = await ac.get("/api/admin/scans?status=retraining", headers=headers)
        assert res.status_code == 200
        body = res.json()
        assert body["total"] == 1
        assert body["total_all"] == 12
        assert body["healthy_count"] == 8
        assert body["diseased_count"] == 4


@pytest.mark.anyio
async def test_history_returns_collection_total_and_health_breakdown_even_with_limit(setup_counts_env):
    headers = {"Authorization": f"Bearer {setup_counts_env['farmer_token']}"}
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        res = await ac.get("/api/history?limit=5", headers=headers)
        assert res.status_code == 200
        data = res.json()
        assert len(data["predictions"]) == 5
        assert data["total"] == 12
        assert data["healthy_count"] == 8
        assert data["diseased_count"] == 4


@pytest.mark.anyio
async def test_notification_unread_count_clears_when_marked_read(setup_counts_env):
    headers = {"Authorization": f"Bearer {setup_counts_env['farmer_token']}"}
    notif_id = setup_counts_env["notif_id"]
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        r1 = await ac.get("/api/notifications/count", headers=headers)
        assert r1.status_code == 200
        assert r1.json()["unread_count"] == 1

        rm = await ac.put(f"/api/notifications/{notif_id}/read", headers=headers)
        assert rm.status_code == 200

        r2 = await ac.get("/api/notifications/count", headers=headers)
        assert r2.status_code == 200
        assert r2.json()["unread_count"] == 0
