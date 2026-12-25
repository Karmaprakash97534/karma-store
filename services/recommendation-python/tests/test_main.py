from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_recommend_filters_out_of_stock_and_over_budget():
    response = client.post("/recommend", json={
        "preferred_categories": ["electronics"],
        "max_price": 1000,
        "products": [
            {"id": "a", "title": "Phone", "category": "Electronics", "price": 900, "rating": 4.5, "in_stock": True},
            {"id": "b", "title": "Laptop", "category": "Electronics", "price": 5000, "rating": 5, "in_stock": True},
            {"id": "c", "title": "Cable", "category": "Electronics", "price": 200, "rating": 5, "in_stock": False},
        ],
    })
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 1
    assert body["recommendations"][0]["product"]["id"] == "a"


def test_empty_catalogue():
    response = client.post("/recommend", json={"products": []})
    assert response.status_code == 200
    assert response.json() == {"count": 0, "recommendations": []}
