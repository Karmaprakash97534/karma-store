import { useState } from "react";
import "./TrackOrder.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const ORDER_API = `${API_BASE_URL}/api/v1/orders`;
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

function TrackOrder() {
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [returnItemIndex, setReturnItemIndex] = useState(null);
  const [returnReason, setReturnReason] = useState("Damaged");
  const [returnNote, setReturnNote] = useState("");
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [returnNotice, setReturnNotice] = useState("");

  async function findOrder(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setOrder(null);
    setReturnItemIndex(null);
    setReturnError("");
    setReturnNotice("");
    try {
      const id = orderId.trim();
      if (!/^[a-fA-F0-9]{24}$/.test(id)) throw new Error("Complete 24-character Order ID enter karein.");
      if (!/^[6-9]\d{9}$/.test(phone.trim())) throw new Error("Valid 10-digit mobile number enter karein.");
      const response = await fetch(`${ORDER_API}/track/${encodeURIComponent(id)}?phone=${encodeURIComponent(phone.trim())}`);
      const result = await response.json().catch(() => ({ success: false, message: "Invalid server response." }));
      if (!response.ok || !result.success) throw new Error(result.message || "Order nahi mila.");
      setOrder(result.order);
    } catch (err) {
      setError(err.message || "Order status check nahi ho paaya.");
    } finally {
      setLoading(false);
    }
  }

  async function submitReturn(event) {
    event.preventDefault();
    if (!order || returnItemIndex == null) return;
    setReturnSubmitting(true);
    setReturnError("");
    setReturnNotice("");
    try {
      const response = await fetch(`${ORDER_API}/${encodeURIComponent(order._id)}/returns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), itemIndex: returnItemIndex, quantity: order.items[returnItemIndex].quantity, reason: returnReason, note: returnNote }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || "Return request submit nahi hui.");
      setOrder((current) => ({
        ...current,
        returnRequests: [...(current.returnRequests || []), {
          _id: result.returnRequest.id,
          itemIndex: returnItemIndex,
          requestedQuantity: result.returnRequest.requestedQuantity,
          reason: returnReason,
          status: result.returnRequest.status,
          statusHistory: [{ status: "Requested", actor: "customer", note: returnNote, createdAt: new Date().toISOString() }],
          createdAt: new Date().toISOString(),
        }],
      }));
      setReturnNotice(result.message || "Return request submit ho gayi.");
      setReturnItemIndex(null);
      setReturnNote("");
    } catch (err) {
      setReturnError(err.message || "Return request submit nahi hui.");
    } finally {
      setReturnSubmitting(false);
    }
  }

  return (
    <main className="track-page">
      <header className="track-header">
        <a className="track-logo" href="/">KAR<span>V</span>IO.</a>
        <a className="track-back" href="/">← Back to shopping</a>
      </header>
      <section className="track-card">
        <p className="track-eyebrow">KARVIO ORDER SUPPORT</p>
        <h1>Track your order</h1>
        <p className="track-intro">Apna order ID aur checkout ke samay diya gaya mobile number enter karein.</p>
        <form className="track-form" onSubmit={findOrder}>
          <label htmlFor="track-order-id">Order ID</label>
          <input id="track-order-id" value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="Paste your complete order ID" autoComplete="off" required />
          <label htmlFor="track-phone">Mobile Number</label>
          <input id="track-phone" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile number" maxLength={10} required />
          {error && <p className="track-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading}>{loading ? "Checking order..." : "Track Order"}</button>
        </form>
        {order && (
          <section className="track-result" aria-live="polite">
            <div className="track-result-heading">
              <div><span>Order status</span><h2>{order.status}</h2></div>
              <span className="track-status-pill">{order.status}</span>
            </div>
            <p className="track-order-number">Order ID: {order._id}</p>
            <p className="track-date">Placed on {order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN") : "—"}</p>
            <div className="track-items">
              {(order.items || []).map((item, index) => (
                <div className="track-item-wrap" key={`${order._id}-${index}`}>
                  <div className="track-item">
                    <span>{item.name} · {item.size} × {item.quantity}</span>
                    <strong>{money(item.price * item.quantity)}</strong>
                  </div>
                  {(() => {
                    const existingReturn = (order.returnRequests || []).find((entry) => entry.itemIndex === index);
                    if (existingReturn) return (
                      <section className="track-return-timeline" aria-label="Return request progress">
                        <div className="track-return-summary">
                          <strong>Return: {existingReturn.status}</strong>
                          <span>Qty {existingReturn.requestedQuantity} · {existingReturn.reason}</span>
                        </div>
                        {(existingReturn.statusHistory || []).length > 0 ? (
                          <ol>
                            {existingReturn.statusHistory.map((event, eventIndex) => (
                              <li key={event.status + "-" + (event.createdAt || eventIndex)}>
                                <strong>{event.status}</strong>
                                <time>{event.createdAt ? new Date(event.createdAt).toLocaleString("en-IN") : "Date unavailable"}</time>
                                {event.note && <p>{event.note}</p>}
                                {event.inspectionNote && <p>Inspection: {event.inspectionNote}</p>}
                                {event.restockable !== null && event.restockable !== undefined && <p>Item resellable: {event.restockable ? "Yes" : "No"}</p>}
                                {event.externalRefundReference && <p>Refund reference: {event.externalRefundReference}</p>}
                              </li>
                            ))}
                          </ol>
                        ) : <p className="track-return-legacy">Detailed history is not available for this older request.</p>}
                      </section>
                    );
                    if (order.status !== "Delivered") return null;
                    if (!order.deliveredAt || Date.now() > new Date(order.deliveredAt).getTime() + 7 * 24 * 60 * 60 * 1000) {
                      return <p className="track-return-status">7-day return window has expired or delivery date is unavailable.</p>;
                    }
                    return (
                      <div className="track-return-action">
                        {returnItemIndex === index ? (
                          <form onSubmit={submitReturn} className="track-return-form">
                            <p className="track-return-quantity">Return quantity: {item.quantity} (full item line)</p>
                            <label>Reason
                              <select value={returnReason} onChange={(event) => setReturnReason(event.target.value)}>
                                <option value="Damaged">Damaged</option>
                                <option value="Wrong item">Wrong item</option>
                                <option value="Size or fit">Size or fit</option>
                                <option value="Not as described">Not as described</option>
                                <option value="Other">Other</option>
                              </select>
                            </label>
                            <label>Additional details (optional)<textarea maxLength={500} value={returnNote} onChange={(event) => setReturnNote(event.target.value)} /></label>
                            <div className="track-return-buttons">
                              <button type="submit" disabled={returnSubmitting}>{returnSubmitting ? "Submitting..." : "Submit return request"}</button>
                              <button type="button" className="track-return-cancel" onClick={() => { setReturnItemIndex(null); setReturnError(""); }}>Cancel</button>
                            </div>
                          </form>
                        ) : <button type="button" className="track-return-open" onClick={() => { setReturnItemIndex(index); setReturnError(""); }}>Request return</button>}
                      </div>
                    );
                  })()}
                </div>
              ))}
            </div>
            <div className="track-total">
              <span>Subtotal</span><strong>{money(order.subtotal)}</strong>
              <span>Shipping</span><strong>{money(order.shippingFee)}</strong>
              <span>Total</span><strong>{money(order.total)}</strong>
            </div>
            <p className="track-payment">Payment method: {order.paymentMethod || "COD"}</p>
            {order.status === "Delivered" && order.paymentMethod === "COD" && !order.codCollectedAt && <p className="track-return-policy-note">COD collection confirmation is pending. Return requests will be available after KARVIO records the cash collection.</p>}
            {returnError && <p className="track-error" role="alert">{returnError}</p>}
            {returnNotice && <p className="track-return-notice" role="status">{returnNotice}</p>}
            <p className="track-return-policy-note">Return window: 7 days from delivery. Requests are reviewed by KARVIO support. Refunds are recorded only after an actual external payment; shipping charges are not included in the item refund amount.</p>
          </section>
        )}
      </section>
      <footer className="track-footer">© {new Date().getFullYear()} KARVIO · Discover More. Shop Better.</footer>
    </main>
  );
}
export default TrackOrder;
