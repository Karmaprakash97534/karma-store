import { useState } from "react";

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");

export default function RequestQuote({ product }) {
  const minimum = Math.max(1, Number(product.minimumOrderQuantity) || 1);
  const [form, setForm] = useState({ buyerName: "", buyerEmail: "", buyerPhone: "", businessName: "", buyerGstin: "", purchaseOrderReference: "", quantity: String(minimum), message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  function change(event) { setForm(current => ({ ...current, [event.target.name]: event.target.value })); }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const quantity = Number(form.quantity);
    if (!Number.isInteger(quantity) || quantity < minimum) { setError("Please enter at least " + minimum + " units."); setBusy(false); return; }
    try {
      const response = await fetch(API_BASE + "/api/v1/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: product._id, buyerName: form.buyerName.trim(), buyerEmail: form.buyerEmail.trim(), buyerPhone: form.buyerPhone.trim(), businessName: form.businessName.trim(), buyerGstin: form.buyerGstin.trim().toUpperCase(), purchaseOrderReference: form.purchaseOrderReference.trim(), quantity, message: form.message.trim() }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to submit your quotation request.");
      setSuccess(data.message || "Your bulk quotation request has been submitted. KARVIO will contact you.");
      setForm({ buyerName: "", buyerEmail: "", buyerPhone: "", businessName: "", buyerGstin: "", purchaseOrderReference: "", quantity: String(minimum), message: "" });
    } catch (err) { setError(err.message || "Request failed. Please try again."); }
    finally { setBusy(false); }
  }
  return <section className="karvio-quote-request" style={{ marginTop: 18, padding: 16, border: "1px solid #dce5ef", borderRadius: 12 }}>
    <h2 style={{ marginTop: 0, fontSize: 19 }}>Request a business quotation</h2>
    <p style={{ color: "#526174", fontSize: 13 }}>For bulk orders of {minimum.toLocaleString("en-IN")} units or more. The seller will confirm availability, taxes and final pricing.</p>
    <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10 }}>
      <label>Name *<input name="buyerName" required maxLength="100" value={form.buyerName} onChange={change} /></label>
      <label>Email *<input name="buyerEmail" type="email" required maxLength="160" value={form.buyerEmail} onChange={change} /></label>
      <label>Mobile number *<input name="buyerPhone" type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" title="Enter a valid 10-digit Indian mobile number" required value={form.buyerPhone} onChange={change} /></label>
      <label>Business name<input name="businessName" maxLength="120" value={form.businessName} onChange={change} /></label>
      <label>GSTIN (optional)<input name="buyerGstin" maxLength="15" minLength="15" pattern="[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z]Z[0-9A-Za-z]" title="Enter a valid 15-character GSTIN" value={form.buyerGstin} onChange={change} style={{ textTransform: "uppercase" }} /></label>
      <label>PO reference (optional)<input name="purchaseOrderReference" maxLength="80" value={form.purchaseOrderReference} onChange={change} placeholder="Your internal PO number" /></label>
      <label>Required quantity *<input name="quantity" type="number" min={minimum} step="1" required value={form.quantity} onChange={change} /></label>
      <label style={{ gridColumn: "1 / -1" }}>Additional details<textarea name="message" rows="3" maxLength="1000" value={form.message} onChange={change} /></label>
      <button type="submit" disabled={busy} style={{ padding: "11px 16px", border: 0, borderRadius: 8, background: "#172033", color: "white", fontWeight: 700, cursor: busy ? "wait" : "pointer" }}>{busy ? "Submitting..." : "Submit quotation request"}</button>
    </form>
    {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}{success && <p role="status" style={{ color: "#167044" }}>{success}</p>}
  </section>;
}
