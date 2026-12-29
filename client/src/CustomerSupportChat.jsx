import { useState } from "react";

const QUICK_PROMPTS = ["Where is my order?", "How do returns work?", "I have a payment issue"];

export default function CustomerSupportChat({ apiBaseUrl }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi! I’m KARVIO Support. I can guide you with orders, delivery, returns, payments and account access. Please don’t share passwords, OTPs or card details." },
  ]);
  const [sending, setSending] = useState(false);

  async function sendMessage(value = message) {
    const text = String(value || "").trim();
    if (text.length < 3 || text.length > 1000 || sending) return;
    setMessages((current) => [...current, { role: "user", text }]);
    setMessage("");
    setSending(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/ai/support/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || "Support is temporarily unavailable.");
      setMessages((current) => [...current, {
        role: "assistant",
        text: result.answer,
        escalated: result.escalation_required,
      }]);
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", text: error.message || "Please contact KARVIO support for help." }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="karvio-support" aria-live="polite">
      {open && <section className="karvio-support-panel" aria-label="KARVIO customer support chat">
        <header className="karvio-support-header">
          <div><strong>KARVIO Support</strong><small>Shopping help assistant</small></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close support chat">×</button>
        </header>
        <div className="karvio-support-messages" role="log" aria-label="Conversation">
          {messages.map((item, index) => <div key={index} className={`karvio-support-message ${item.role}`}>
            <p>{item.text}</p>
            {item.escalated && <small>Human support follow-up recommended</small>}
          </div>)}
          {sending && <div className="karvio-support-message assistant"><p>Checking your question…</p></div>}
        </div>
        {messages.length === 1 && <div className="karvio-support-prompts">
          {QUICK_PROMPTS.map((prompt) => <button key={prompt} type="button" disabled={sending} onClick={() => sendMessage(prompt)}>{prompt}</button>)}
        </div>}
        <form className="karvio-support-form" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
          <input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1000} minLength={3} placeholder="Ask KARVIO Support…" aria-label="Your support question" />
          <button type="submit" disabled={sending || message.trim().length < 3}>Send</button>
        </form>
        <small className="karvio-support-disclaimer">Do not share OTPs, passwords or payment credentials.</small>
      </section>}
      <button className="karvio-support-launcher" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Close KARVIO support" : "Open KARVIO support"}>
        <span aria-hidden="true">{open ? "×" : "✦"}</span>{open ? "Close" : "Help & Support"}
      </button>
    </div>
  );
}
