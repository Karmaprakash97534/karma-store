import { useState } from "react";
import "./TrackOrder.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const ORDER_API = `${API_BASE_URL}/api/v1/orders`;
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const ORDER_STEPS = ["Pending", "Confirmed", "Shipped", "Delivered"];
const STATUS_COPY = {
  Pending: "Your order has been received and is waiting for confirmation.",
  Confirmed: "Your order has been confirmed and is being prepared.",
  Shipped: "Your order is on its way.",
  Delivered: "Your order has been delivered. Thank you for shopping with KARVIO!",
  Cancelled: "This order has been cancelled. If you need help, please contact customer support.",
};

function TrackOrder() {
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function findOrder(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setOrder(null);
    setCopied(false);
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

  async function copyOrderId() {
    if (!order?._id || !navigator.clipboard?.writeText) {
      setError("Order ID copy nahi ho paayi. Please manually select the ID.");
      return;
    }
    try {
      await navigator.clipboard.writeText(order._id);
      setCopied(true);
    } catch {
      setError("Order ID copy nahi ho paayi. Please manually select the ID.");
    }
  }

  const currentStep = ORDER_STEPS.indexOf(order?.status);
  const isCancelled = order?.status === "Cancelled";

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
          <input id="track-order-id" value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="Paste your complete order ID" autoComplete="off" required aria-describedby="track-order-help" />
          <small id="track-order-help" className="track-help">You can find this ID in your order confirmation.</small>
          <label htmlFor="track-phone">Mobile Number</label>
          <input id="track-phone" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile number" maxLength={10} autoComplete="tel" required />
          {error && <p className="track-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading}>{loading ? "Checking order..." : "Track Order"}</button>
        </form>
        {order && (
          <section className="track-result" aria-live="polite">
            <div className="track-result-heading">
              <div><span>Order status</span><h2>{order.status}</h2></div>
              <span className={`track-status-pill ${isCancelled ? "cancelled" : ""}`}>{order.status}</span>
            </div>
            <p className="track-status-copy">{STATUS_COPY[order.status] || "Your order status has been updated."}</p>
            {!isCancelled && (
              <ol className="track-timeline" aria-label="Order progress">
                {ORDER_STEPS.map((step, index) => {
                  const complete = currentStep >= index;
                  const active = currentStep === index;
                  return (
                    <li className={`track-step ${complete ? "complete" : ""} ${active ? "current" : ""}`} key={step}>
                      <span className="track-step-marker" aria-hidden="true">{complete ? "✓" : index + 1}</span>
                      <span className="track-step-label">{step}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="track-order-id-row">
              <div><span>Order ID</span><strong>{order._id}</strong></div>
              <button type="button" onClick={copyOrderId} className="track-copy-button">{copied ? "Copied" : "Copy ID"}</button>
            </div>
            <p className="track-date">Placed on {order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN") : "—"}</p>
            <h3 className="track-items-title">Items in this order</h3>
            <div className="track-items">
              {(order.items || []).map((item, index) => (
                <div className="track-item" key={`${order._id}-${index}`}>
                  <span>{item.name} · {item.size} × {item.quantity}</span>
                  <strong>{money(item.price * item.quantity)}</strong>
                </div>
              ))}
            </div>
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
