from fastapi.testclient import TestClient

from agent_runtime.app import create_app
from agent_runtime.config import Settings


TOKEN = "test-service-token-with-more-than-32-chars"


def make_client():
    return TestClient(create_app(Settings(
        app_env="test",
        agent_provider="mock",
        agent_model="test-model",
        agent_service_token=TOKEN,
    )))


def test_support_requires_internal_service_authentication():
    response = make_client().post("/internal/v1/support/answer", json={"message": "Where is my order?"})
    assert response.status_code == 401


def test_order_status_answer_does_not_disclose_private_order_data():
    response = make_client().post(
        "/internal/v1/support/answer",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json={"message": "Where is my order status?"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["intent"] == "order_status"
    assert "My Orders" in body["answer"]
    assert "cannot access or disclose" in body["answer"]


def test_refund_and_return_questions_are_escalated_without_policy_promises():
    response = make_client().post(
        "/internal/v1/support/answer",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json={"message": "Can I get a refund for my return?"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["intent"] == "returns"
    assert body["escalation_required"] is True
    assert "will not guess a return window" in body["answer"]


def test_payment_dispute_warns_against_sharing_secrets():
    response = make_client().post(
        "/internal/v1/support/answer",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json={"message": "I see an unauthorized payment"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["intent"] == "payment_dispute"
    assert body["escalation_required"] is True
    assert "OTP" in body["answer"]


def test_support_rejects_unexpected_fields_and_oversized_input():
    client = make_client()
    headers = {"Authorization": f"Bearer {TOKEN}"}
    assert client.post("/internal/v1/support/answer", headers=headers,
                       json={"message": "Need help", "customer_id": "other-user"}).status_code == 422
    assert client.post("/internal/v1/support/answer", headers=headers,
                       json={"message": "x" * 1001}).status_code == 422
