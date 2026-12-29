from dataclasses import dataclass


@dataclass(frozen=True)
class SupportReply:
    intent: str
    answer: str
    escalation_required: bool
    source: str


_KEYWORDS = {
    "order_status": ("order status", "track order", "where is my order", "delivery status", "track my order"),
    "returns": ("return", "exchange", "replace", "refund"),
    "shipping": ("shipping", "delivery", "deliver", "shipping charge"),
    "payment": ("payment", "paid", "charged", "transaction", "upi", "card"),
    "account": ("login", "password", "account", "sign in"),
}


def answer_support_question(message: str) -> SupportReply:
    """Return policy-safe guidance; never invent order or commercial policy facts."""
    normalized = " ".join(message.casefold().split())

    if any(term in normalized for term in ("fraud", "scam", "unauthorized", "not my payment", "charged twice")):
        return SupportReply(
            intent="payment_dispute",
            answer=("This may need a secure payment investigation. Please contact KARVIO support "
                    "through the official support channel and do not share OTPs, passwords, CVV or full card details here."),
            escalation_required=True,
            source="safety_policy",
        )

    for intent, phrases in _KEYWORDS.items():
        if any(phrase in normalized for phrase in phrases):
            if intent == "order_status":
                answer = ("For a private order update, sign in and open My Orders to view the latest status. "
                          "I cannot access or disclose an order from this public support assistant.")
                escalate = False
            elif intent == "returns":
                answer = ("Return and refund eligibility depends on the product and the order details. "
                          "Please review the return information shown for your order or contact support for a case-specific decision. "
                          "I will not guess a return window or promise a refund.")
                escalate = True
            elif intent == "shipping":
                answer = ("Delivery availability, charges and estimated dates can vary by address and order. "
                          "Please check the delivery details on the product page and the latest update in My Orders.")
                escalate = False
            elif intent == "payment":
                answer = ("Please check the payment status in My Orders and your payment provider's transaction history. "
                          "For a failed, pending or disputed payment, contact support; never share OTP, CVV or full card details here.")
                escalate = True
            else:
                answer = ("Use the account sign-in and password-recovery options on the KARVIO website. "
                          "Never share your password or one-time verification code in chat.")
                escalate = False
            return SupportReply(intent, answer, escalate, "support_safety_and_navigation")

    return SupportReply(
        intent="general",
        answer=("I can help with order navigation, delivery, returns, payments and account access. "
                "Please describe the issue without sharing passwords, OTPs or payment credentials. "
                "For a case-specific decision, contact KARVIO support."),
        escalation_required=False,
        source="support_scope",
    )
