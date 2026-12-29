import { useState } from "react";
import "./AIShoppingAssistant.css";

const STARTER_QUESTIONS = [
  "Suggest products for everyday use",
  "Show me products under ₹500",
  "Help me find a gift",
];

export default function AIShoppingAssistant({ apiBaseUrl }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hi! I'm KARVIO's shopping assistant. Ask me about products, categories, prices or availability." },
  ]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);

  async function sendMessage(value = question) {
    const message = value.trim();
    if (!message || sending) return;
    setQuestion("");
    setMessages((current) => [...current, { role: "user", text: message }]);
    setSending(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/ai/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "The assistant is temporarily unavailable.");
      if (typeof result.answer !== "string" || !result.answer.trim()) {
        throw new Error("The assistant returned an empty response. Please try again.");
      }
      setMessages((current) => [...current, { role: "assistant", text: result.answer.trim() }]);
    } catch (error) {
      setMessages((current) => [...current, {
        role: "assistant",
        text: error.message || "I couldn't connect right now. Please try again.",
      }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="karvio-ai">
      {open && (
        <section className="karvio-ai-panel" role="dialog" aria-label="KARVIO AI shopping assistant">
          <header className="karvio-ai-header">
            <div><span className="karvio-ai-mark" aria-hidden="true">✦</span><div><strong>KARVIO AI</strong><small>Shopping assistant</small></div></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close AI assistant">×</button>
          </header>
          <div className="karvio-ai-messages" aria-live="polite">
            {messages.map((item, index) => (
              <p className={item.role === "user" ? "karvio-ai-message user" : "karvio-ai-message"} key={index}>{item.text}</p>
            ))}
            {sending && <p className="karvio-ai-message typing">Finding helpful information…</p>}
          </div>
          {messages.length === 1 && (
            <div className="karvio-ai-suggestions">
              {STARTER_QUESTIONS.map((item) => <button type="button" key={item} onClick={() => sendMessage(item)} disabled={sending}>{item}</button>)}
            </div>
          )}
          <form className="karvio-ai-form" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
            <label className="sr-only" htmlFor="karvio-ai-question">Ask KARVIO AI</label>
            <input id="karvio-ai-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1200} placeholder="Ask about products…" disabled={sending} />
            <button type="submit" disabled={sending || !question.trim()}>Send</button>
          </form>
          <small className="karvio-ai-disclaimer">AI answers may be imperfect. Confirm product details before ordering.</small>
        </section>
      )}
      <button className="karvio-ai-launcher" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Close KARVIO AI" : "Open KARVIO AI"}>
        <span aria-hidden="true">✦</span>{open ? "Close" : "Ask KARVIO AI"}
      </button>
    </div>
  );
}
