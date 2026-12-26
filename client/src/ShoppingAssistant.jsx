import { useEffect, useRef, useState } from "react";
import "./ShoppingAssistant.css";

const STARTER_MESSAGES = [
  {
    role: "assistant",
    content: "Namaste! Main KARVIO shopping assistant hoon. Aap budget, category ya kisi product ke baare mein pooch sakte hain.",
  },
];

const QUICK_PROMPTS = [
  "₹1,000 ke andar kya options hain?",
  "Fashion products suggest karo",
  "Do products compare karo",
];

export default function ShoppingAssistant({ apiBaseUrl, onFindProduct }) {
  const [open, setOpen] = useState(false);
  const [configured, setConfigured] = useState(null);
  const [messages, setMessages] = useState(STARTER_MESSAGES);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const endRef = useRef(null);

  useEffect(() => {
    if (!open || configured !== null) return;
    let cancelled = false;
    fetch(`${apiBaseUrl}/api/v1/assistant/status`)
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled) setConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (!cancelled) setConfigured(false);
      });
    return () => { cancelled = true; };
  }, [open, configured, apiBaseUrl]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function sendMessage(text = input) {
    const question = String(text || "").trim();
    if (!question || loading || !configured) return;
    const nextMessages = [...messages, { role: "user", content: question }];
    setMessages(nextMessages);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/assistant/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages.slice(-8) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.message || "Assistant response unavailable.");
      }
      setMessages((current) => [...current, { role: "assistant", content: data.answer }]);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch (requestError) {
      setError(requestError.message || "Connection error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="karvio-ai">
      {open && (
        <section className="karvio-ai-panel" role="dialog" aria-modal="false" aria-labelledby="karvio-ai-title">
          <header className="karvio-ai-header">
            <div className="karvio-ai-avatar" aria-hidden="true">✦</div>
            <div>
              <strong id="karvio-ai-title">KARVIO Assistant</strong>
              <small>{configured ? "Catalogue-aware shopping help" : "Setup status"}</small>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant">×</button>
          </header>

          {configured === null ? (
            <p className="karvio-ai-state">Assistant status check ho raha hai…</p>
          ) : !configured ? (
            <div className="karvio-ai-state" role="status">
              <strong>AI setup pending</strong>
              <p>Assistant ko activate karne ke liye backend par AI Gateway credentials configure karne honge. Abhi koi AI request ya charge nahi hua.</p>
            </div>
          ) : (
            <>
              <div className="karvio-ai-messages" aria-live="polite">
                {messages.map((message, index) => (
                  <p className={`karvio-ai-message ${message.role}`} key={`${message.role}-${index}`}>{message.content}</p>
                ))}
                {loading && <p className="karvio-ai-message assistant">Catalogue check kar raha hoon…</p>}
                {suggestions.length > 0 && (
                  <div className="karvio-ai-suggestions" aria-label="Matching products from KARVIO catalogue">
                    <strong>Matching products</strong>
                    {suggestions.map((product) => (
                      <article className="karvio-ai-product" key={product.id}>
                        <div className="karvio-ai-product-image">
                          {product.image ? <img src={product.image} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span aria-hidden="true">🛍️</span>}
                        </div>
                        <div className="karvio-ai-product-info">
                          <strong>{product.name}</strong>
                          <small>{product.brand || product.category}</small>
                          <b>₹{Number(product.price).toLocaleString("en-IN")}</b>
                          <button type="button" onClick={() => { onFindProduct?.(product.name); setOpen(false); }}>View in store</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <div ref={endRef} />
              </div>
              {messages.length === 1 && (
                <div className="karvio-ai-prompts">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button key={prompt} type="button" onClick={() => sendMessage(prompt)}>{prompt}</button>
                  ))}
                </div>
              )}
              {error && <p className="karvio-ai-error" role="alert">{error}</p>}
              <form className="karvio-ai-form" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
                <input value={input} onChange={(event) => setInput(event.target.value)} maxLength={800} placeholder="Ask about products…" aria-label="Ask the shopping assistant" />
                <button type="submit" disabled={!input.trim() || loading}>{loading ? "…" : "Send"}</button>
              </form>
            </>
          )}
          <p className="karvio-ai-disclaimer">Product details are based on the current catalogue. Please verify before ordering.</p>
        </section>
      )}
      <button className="karvio-ai-launcher" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Close KARVIO assistant" : "Open KARVIO shopping assistant"}>
        <span aria-hidden="true">✦</span> {open ? "Close" : "Ask KARVIO"}
      </button>
    </div>
  );
}
