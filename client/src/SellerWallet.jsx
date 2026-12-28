import { useCallback, useEffect, useState } from "react";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const API_ROOT = `${API_BASE_URL}/api/v1/sellers`;
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SellerWallet({ token }) {
  const [wallet, setWallet] = useState(null);
  const [payouts, setPayouts] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [amount, setAmount] = useState("");
  const [sellerNote, setSellerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fetchWallet = useCallback(async () => {
    const response = await fetch(`${API_ROOT}/me/wallet`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.message || "Wallet load nahi hua.");
    return { wallet: result.wallet, payouts: result.payouts || [], ledger: result.ledger || [] };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    fetchWallet()
      .then((data) => {
        if (cancelled) return;
        setWallet(data.wallet);
        setPayouts(data.payouts);
        setLedger(data.ledger);
      })
      .catch((err) => { if (!cancelled) setError(err.message || "Wallet load nahi hua."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetchWallet]);

  async function loadWallet() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchWallet();
      setWallet(data.wallet);
      setPayouts(data.payouts);
      setLedger(data.ledger);
    } catch (err) {
      setError(err.message || "Wallet load nahi hua.");
    } finally {
      setLoading(false);
    }
  }

  async function requestPayout(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_ROOT}/me/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: Number(amount), sellerNote }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success === false) throw new Error(result.message || "Payout request submit nahi hui.");
      setAmount("");
      setSellerNote("");
      setNotice("Payout request submit ho gayi. Admin review pending hai.");
      await loadWallet();
    } catch (err) {
      setError(err.message || "Payout request submit nahi hui.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="seller-panel seller-wallet-panel" id="wallet">
      <div className="seller-panel-heading">
        <div>
          <p className="seller-portal-kicker">SELLER FINANCE</p>
          <h2>Wallet & payout requests</h2>
          <p>Wallet credit tabhi aayega jab admin COD collection confirm karega.</p>
        </div>
        <button type="button" className="seller-outline-button" onClick={loadWallet} disabled={loading}>{loading ? "Refreshing..." : "Refresh wallet"}</button>
      </div>
      {error && <p className="seller-portal-alert error" role="alert">{error}</p>}
      {notice && <p className="seller-portal-alert success" role="status">{notice}</p>}
      <div className="seller-summary-grid seller-wallet-grid">
        <article><span>Wallet credited</span><strong>{loading ? "—" : money(wallet?.credited)}</strong></article>
        <article><span>Reserved for payouts</span><strong>{loading ? "—" : money(wallet?.reservedForPayouts)}</strong></article>
        <article><span>Available balance</span><strong>{loading ? "—" : money(wallet?.available)}</strong></article>
        <article><span>Paid out</span><strong>{loading ? "—" : money(wallet?.paidOut)}</strong></article>
      </div>
      <form className="seller-payout-form" onSubmit={requestPayout}>
        <label>Request amount (₹)<input type="number" min="0.01" step="0.01" max={wallet?.available || 0} value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
        <label>Note (optional)<input type="text" maxLength={300} value={sellerNote} onChange={(event) => setSellerNote(event.target.value)} placeholder="Optional note for admin" /></label>
        <button type="submit" className="seller-primary-button" disabled={submitting || loading || !(Number(wallet?.available) > 0)}>{submitting ? "Submitting..." : "Request payout"}</button>
      </form>
      <p className="seller-summary-note">Submitting a request reserves the amount. Rejected requests release the reserve. A payout is marked Paid only after admin records an external bank/payment reference. KARVIO does not transfer money through this screen.</p>
      <div className="seller-wallet-lists">
        <div>
          <h3>Payout history</h3>
          {payouts.length ? <div className="seller-wallet-list">{payouts.map((item) => <article key={item._id}><div><strong>{money(item.amount)}</strong><span>{new Date(item.createdAt).toLocaleString("en-IN")}</span></div><span className={`seller-status ${item.status === "Paid" ? "live" : "review"}`}>{item.status}</span></article>)}</div> : <p className="seller-empty-state">No payout requests yet.</p>}
        </div>
        <div>
          <h3>Wallet ledger</h3>
          {ledger.length ? <div className="seller-wallet-list">{ledger.map((item) => <article key={item._id}><div><strong>{money(item.netAmount)}</strong><span>Order {String(item.orderId).slice(-8)} · {new Date(item.createdAt).toLocaleString("en-IN")}</span></div><small>Gross {money(item.grossAmount)} · Commission {money(item.commissionAmount)}</small></article>)}</div> : <p className="seller-empty-state">No confirmed COD credits yet.</p>}
        </div>
      </div>
    </section>
  );
}
