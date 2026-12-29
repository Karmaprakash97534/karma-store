import { useState } from "react";
import "./AiShoppingAssistant.css";

export default function AiShoppingAssistant({ apiBaseUrl, onApplySearch }) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState([]);
  const [answer, setAnswer] = useState("");
  const [rankingSource, setRankingSource] = useState("catalogue");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const normalized = query.trim();
    if (normalized.length < 2 || normalized.length > 80) {
      setError("Enter a search phrase between 2 and 80 characters.");
      return;
    }

    setBusy(true);
    setError("");
    setSearched(false);
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/ai/shopping/recommend`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: normalized, limit: 6 }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || "Shopping search is temporarily unavailable.");
      }
      setProducts(Array.isArray(result.products) ? result.products : []);
      setAnswer(typeof result.answer === "string" ? result.answer : "Here are the matching catalogue products.");
      setRankingSource(result.ranking_source === "model_ranked" ? "AI-assisted relevance ranking" : "Catalogue relevance order");
      setSearched(true);
    } catch (requestError) {
      setProducts([]);
      setAnswer("");
      setRankingSource("catalogue");
      setError(requestError.message || "Could not reach the shopping assistant.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ai-shopping" aria-labelledby="ai-shopping-title">
      <div className="ai-shopping-intro">
        <span className="ai-shopping-kicker">KARVIO SMART DISCOVERY</span>
        <h2 id="ai-shopping-title">Find the right product, faster.</h2>
        <p>Describe what you are looking for. We will search the live KARVIO catalogue.</p>
      </div>
      <form className="ai-shopping-form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="ai-shopping-query">Describe the product you want</label>
        <input
          id="ai-shopping-query"
          type="search"
          value={query}
          maxLength={80}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Try “blue cotton shirt” or “kitchen storage”"
          disabled={busy}
        />
        <button type="submit" disabled={busy || query.trim().length < 2}>
          {busy ? "Searching…" : "Find products"}
        </button>
      </form>
      <p className="ai-shopping-note">Results are retrieved from published catalogue listings. Price and stock come from KARVIO.</p>
      {error && <p className="ai-shopping-error" role="alert">{error}</p>}
      {searched && (
        <div className="ai-shopping-results" aria-live="polite">
          <p className="ai-shopping-answer">{answer}</p>
          <p className="ai-shopping-ranking-source">{rankingSource}. Product facts, prices and availability are always taken from KARVIO catalogue records.</p>
          <div className="ai-shopping-results-heading">
            <strong>{products.length ? `${products.length} matching products` : "No matching products found"}</strong>
            {products.length > 0 && <button type="button" onClick={() => onApplySearch(query.trim())}>See in catalogue</button>}
          </div>
          {products.length > 0 && (
            <div className="ai-shopping-product-grid">
              {products.map((product) => (
                <article className="ai-shopping-product" key={product.id}>
                  <span>{product.brand || product.category || "KARVIO catalogue"}</span>
                  <strong>{product.name}</strong>
                  <b>{Number.isFinite(Number(product.price)) ? `₹${Number(product.price).toLocaleString("en-IN")}` : "Price unavailable"}</b>
                  <small>{Number(product.stock) > 0 ? "In stock" : "Currently out of stock"}</small>
                  <button type="button" onClick={() => onApplySearch(product.name)}>Find this product</button>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
