from fastapi.testclient import TestClient
from app import app

client = TestClient(app)

def test_health_check():
    """Verify that the backend API is alive and responding."""
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "Railway Journey Planner"}
