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

  async function findOrder(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setOrder(null);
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
            {(order.statusHistory || []).length > 0 && (
              <section className="track-timeline" aria-label="Order status history">
                <h3>Order activity</h3>
                <ol>
                  {[...(order.statusHistory || [])].slice().reverse().map((event, index) => (
                    <li key={event._id || `history-${index}`}>
                      <span className="track-timeline-dot" />
                      <div>
                        <strong>{event.scope === "seller" ? `${event.sellerId?.businessName || "Seller"} · ${event.status}` : `Order · ${event.status}`}</strong>
                        <small>{event.createdAt ? new Date(event.createdAt).toLocaleString("en-IN") : "Status updated"}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            <div className="track-items">
              {(order.items || []).map((item, index) => (
                <div className="track-item" key={`${order._id}-${index}`}>
                  <span>{item.name} · {item.size} × {item.quantity}</span>
                  <strong>{money(item.price * item.quantity)}</strong>
                </div>
              ))}
            </div>
            {(order.sellerOrders || []).length > 0 && (
              <section className="track-seller-shipments" aria-label="Seller-wise shipment progress">
                <div className="track-section-heading">
                  <h3>Seller-wise delivery progress</h3>
                  <span>{order.sellerOrders.length} {order.sellerOrders.length === 1 ? "shipment" : "shipments"}</span>
                </div>
                {order.sellerOrders.map((sellerOrder, index) => (
                  <article className="track-seller-card" key={sellerOrder._id || `${order._id}-seller-${index}`}>
                    <div className="track-seller-heading">
                      <div><strong>{sellerOrder.sellerId?.businessName || "KARVIO seller"}</strong><small>Shipment {index + 1}</small></div>
                      <span className={`track-status-pill ${sellerOrder.status === "Delivered" ? "is-delivered" : ""}`}>{sellerOrder.status}</span>
                    </div>
                    <div className="track-seller-items">
                      {(sellerOrder.items || []).map((item, itemIndex) => (
                        <div className="track-item" key={sellerOrder._id || item.productId || itemIndex}>
                          <span>{item.name} · {item.size} × {item.quantity}</span>
                          <strong>{money(item.price * item.quantity)}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="track-seller-footer"><span>Seller subtotal</span><strong>{money(sellerOrder.subtotal)}</strong></div>
                  </article>
                ))}
              </section>
            )}
            <div className="track-total">
              <span>Subtotal</span><strong>{money(order.subtotal)}</strong>
              <span>Shipping</span><strong>{money(order.shippingFee)}</strong>
              <span>Total</span><strong>{money(order.total)}</strong>
            </div>
            <p className="track-payment">Payment method: {order.paymentMethod || "COD"}</p>
          </section>
        )}
      </section>
      <footer className="track-footer">© {new Date().getFullYear()} KARVIO · Discover More. Shop Better.</footer>
    </main>
  );
}
export default TrackOrder;
