import { useCallback, useEffect, useState } from "react";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const API_ROOT = `${API_BASE_URL}/api/v1/sellers`;

const NEXT_STATUS = {
  Pending: "Processing",
  Processing: "Shipped",
  Shipped: "Delivered",
};

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

async function sellerRequest(path, token, options = {}) {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) {
    throw new Error(result.message || `Request failed (HTTP ${response.status}).`);
  }
  return result;
}

export default function SellerOrders({ token }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fetchOrders = useCallback(async () => {
    const result = await sellerRequest("/me/orders", token);
    return Array.isArray(result.orders) ? result.orders : [];
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    fetchOrders()
      .then((nextOrders) => {
        if (!cancelled) setOrders(nextOrders);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Seller orders could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [fetchOrders]);

  async function loadOrders() {
    setLoading(true);
    setError("");
    try {
      setOrders(await fetchOrders());
    } catch (err) {
      setError(err.message || "Seller orders could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  async function advanceOrder(orderId, status) {
    setSavingId(orderId);
    setError("");
    setNotice("");
    try {
      const result = await sellerRequest(`/me/orders/${orderId}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(result.message || "Fulfillment status updated.");
      await loadOrders();
    } catch (err) {
      setError(err.message || "Order status could not be updated.");
    } finally {
      setSavingId("");
    }
  }

  return (
    <section className="seller-panel seller-orders-panel" id="orders">
      <div className="seller-panel-heading">
        <div>
          <p className="seller-portal-kicker">FULFILLMENT</p>
          <h2>My orders</h2>
          <p>Only items assigned to your seller account are shown here.</p>
        </div>
        <button type="button" className="seller-outline-button" onClick={loadOrders} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh orders"}
        </button>
      </div>

      {error && <p className="seller-portal-alert error" role="alert">{error}</p>}
      {notice && <p className="seller-portal-alert success" role="status">{notice}</p>}
      {loading ? (
        <div className="seller-empty-state">Loading seller orders...</div>
      ) : orders.length === 0 ? (
        <div className="seller-empty-state">
          <strong>No seller orders yet</strong>
          <p>Orders containing your approved products will appear here.</p>
        </div>
      ) : (
        <div className="seller-order-list">
          {orders.map((order) => {
            const status = order.items?.[0]?.fulfillmentStatus || "Pending";
            const nextStatus = NEXT_STATUS[status];
            return (
              <article className="seller-order-card" key={order._id}>
                <div className="seller-order-heading">
                  <div>
                    <strong>Order #{String(order._id).slice(-8).toUpperCase()}</strong>
                    <small>{order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN") : "Date unavailable"}</small>
                  </div>
                  <span className={`seller-status ${status === "Delivered" ? "live" : "review"}`}>{status}</span>
                </div>
                <div className="seller-order-customer">
                  <strong>{order.customer?.name || "Customer"}</strong>
                  <span>{order.customer?.phone || ""}</span>
                  <small>{[order.customer?.address, order.customer?.city, order.customer?.state, order.customer?.pincode].filter(Boolean).join(", ")}</small>
                  <small>Payment: {order.paymentMethod || "COD"}</small>
                </div>
                <div className="seller-order-items">
                  {order.items.map((item, index) => (
                    <div className="seller-order-item" key={`${item.productId}-${item.size}-${index}`}>
                      <div><strong>{item.name}</strong><small>Size: {item.size} · Qty: {item.quantity}</small></div>
                      <strong>{money(item.price * item.quantity)}</strong>
                    </div>
                  ))}
                </div>
                {nextStatus && (
                  <div className="seller-order-actions">
                    <button
                      type="button"
                      className="seller-primary-button"
                      disabled={savingId === order._id}
                      onClick={() => advanceOrder(order._id, nextStatus)}
                    >
                      {savingId === order._id ? "Updating..." : `Mark as ${nextStatus}`}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
