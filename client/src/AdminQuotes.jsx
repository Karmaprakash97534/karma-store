import { useState } from "react";

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");
const API = API_BASE + "/api/v1/quotes";
const NEXT_STATUSES = {
  Pending: ["Contacted", "Declined"],
  Contacted: ["Quoted", "Declined"],
  Quoted: ["Accepted", "Declined"],
  Accepted: [],
  Declined: [],
};

export default function AdminQuotes() {
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("All");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [prices, setPrices] = useState({});
  const [notes, setNotes] = useState({});

  async function call(url, options = {}, auth = token) {
    const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth, ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.message || "Request failed.");
    return data;
  }
  async function load(auth = token, selected = status) {
    setBusy(true); setError("");
    try { const suffix = selected === "All" ? "" : "?status=" + encodeURIComponent(selected); const data = await call(API + "/admin" + suffix, {}, auth); setItems(data.requests || []); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function login(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { const response = await fetch(API_BASE + "/api/v1/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }); const data = await response.json(); if (!response.ok || !data.success || !data.accessToken) throw new Error(data.message || "Login failed."); setToken(data.accessToken); setPassword(""); await load(data.accessToken); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function update(item, nextStatus) {
    setBusy(true); setError(""); setNotice("");
    try { const body = { status: nextStatus, sellerNote: notes[item._id] || item.sellerNote || "", quotedUnitPrice: prices[item._id] ?? item.quotedUnitPrice }; const data = await call(API + "/admin/" + item._id, { method: "PATCH", body: JSON.stringify(body) }); setNotice(data.message || "Saved."); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <main style={{ maxWidth: 1100, margin: "30px auto", padding: 20, fontFamily: "Arial,sans-serif", color: "#172033" }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}><div><a href="/" style={{ fontWeight: 800, fontSize: 24, color: "#172033", textDecoration: "none" }}>KARVIO.</a><p>BUSINESS MARKETPLACE</p><h1>Bulk quotation requests</h1></div><nav><a href="/admin/products">Product catalogue</a> <a href="/admin">Order dashboard</a></nav></header>
    {!token ? <form onSubmit={login} style={{ maxWidth: 420, display: "grid", gap: 12, padding: 20, border: "1px solid #ddd", borderRadius: 12 }}><h2>Admin sign in</h2><label>Admin password<input type="password" required value={password} onChange={e => setPassword(e.target.value)} style={{ display: "block", width: "100%", padding: 10, marginTop: 6 }} /></label><button disabled={busy}> {busy ? "Signing in..." : "Sign in"} </button></form> : <>
      <section style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "20px 0" }}><label>Filter <select value={status} onChange={e => { setStatus(e.target.value); load(token, e.target.value); }}><option>All</option><option>Pending</option><option>Contacted</option><option>Quoted</option><option>Accepted</option><option>Declined</option></select></label><button onClick={() => load() } disabled={busy}>Refresh</button><button onClick={() => { setToken(""); setItems([]); }}>Logout</button><span>{items.length} request(s)</span></section>
      {items.length === 0 && !busy ? <p>No quotation requests found.</p> : items.map(item => <article key={item._id} style={{ border: "1px solid #dce2eb", borderRadius: 12, padding: 18, margin: "12px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}><h2 style={{ margin: 0 }}>{item.productName}</h2><strong>{item.status}</strong></div>
        <p><b>Buyer:</b> {item.buyerName} · {item.buyerEmail} · {item.buyerPhone}</p><p><b>Business:</b> {item.businessName || "Not provided"} · <b>Quantity:</b> {item.requestedQuantity}</p><p><b>GSTIN:</b> {item.buyerGstin || "Not provided"} · <b>PO reference:</b> {item.purchaseOrderReference || "Not provided"}</p>
        {item.quoteBatchId && <p><b>Company quote batch:</b> {String(item.quoteBatchId)}</p>}<p><b>Request:</b> {item.message || "No additional details"}</p><p><small>Received: {new Date(item.createdAt).toLocaleString("en-IN")}</small></p>
        {Array.isArray(item.statusHistory) && item.statusHistory.length > 0 && <section aria-label="Quotation status history" style={{ margin: "12px 0", padding: 12, background: "#f7f9fc", borderRadius: 8 }}><h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Status history</h3><ol style={{ margin: 0, paddingLeft: 20 }}>{item.statusHistory.map((entry, index) => <li key={index} style={{ margin: "6px 0" }}><b>{entry.fromStatus} → {entry.toStatus}</b> · <small>{entry.changedAt ? new Date(entry.changedAt).toLocaleString("en-IN") : "Time unavailable"}</small><div><small>Admin ID: {entry.changedByAdminId || "Unavailable"}</small></div>{entry.note && <div>{entry.note}</div>}{entry.quotedUnitPrice !== null && entry.quotedUnitPrice !== undefined && <small>Issued unit price: ₹{Number(entry.quotedUnitPrice).toLocaleString("en-IN")}</small>}</li>)}</ol></section>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}><label>Quoted unit price (₹)<input type="number" min="0" step="0.01" value={prices[item._id] ?? item.quotedUnitPrice ?? ""} onChange={e => setPrices(v => ({ ...v, [item._id]: e.target.value }))} style={{ display: "block", width: "100%", padding: 9 }} /></label><label>Admin / seller note<textarea rows="2" value={notes[item._id] ?? item.sellerNote ?? ""} onChange={e => setNotes(v => ({ ...v, [item._id]: e.target.value }))} style={{ display: "block", width: "100%", padding: 9 }} /></label></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>{(NEXT_STATUSES[item.status] || []).map(value => <button key={value} disabled={busy} onClick={() => update(item, value)}>{value}</button>)}</div>
      </article>)}
    </>}
    {busy && <p>Loading...</p>}{error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}{notice && <p role="status">{notice}</p>}
  </main>;
}