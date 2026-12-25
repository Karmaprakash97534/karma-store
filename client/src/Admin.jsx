import { useState } from "react";
import "./Admin.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");

const API_ROOT = `${API_BASE_URL}/api/v1`;
const ORDERS_URL = `${API_ROOT}/orders`;
const LOGIN_URL = `${API_ROOT}/admin/login`;

const statuses = [
  "Pending",
  "Confirmed",
  "Shipped",
  "Delivered",
  "Cancelled",
];

function money(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function Admin() {
  const [password, setPassword] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [orders, setOrders] = useState([]);
  const [reviewQueue, setReviewQueue] = useState([]);
  const [reviewLoading, setReviewLoading] = useState(false);\n  const [sellerApplications, setSellerApplications] = useState([]);\n  const [sellerActivationToken, setSellerActivationToken] = useState("");\n  const [sellerQueueLoading, setSellerQueueLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function apiRequest(url, options = {}, token = adminToken) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    const result = await response.json().catch(() => ({
      success: false,
      message: "Backend ne valid JSON response nahi diya.",
    }));

    if (!response.ok || result.success === false) {
      if (response.status === 401) {
        setAdminToken("");
        setOrders([]);
      }
      throw new Error(result.message || `Request failed (HTTP ${response.status}).`);
    }

    return result;
  }

  async function loadOrders(token = adminToken) {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(ORDERS_URL, {}, token);
      setOrders(Array.isArray(result.orders) ? result.orders : []);
      setMessage(`${result.count ?? result.orders?.length ?? 0} orders mil gaye.`);
    } catch (err) {
      setError(err.message || "Orders load nahi hue.");
    } finally {
      setLoading(false);
    }
  }

  async function loadReviews(token = adminToken) {
    setReviewLoading(true);
    try {
      const result = await apiRequest(`${API_ROOT}/reviews/admin?status=pending`, {}, token);
      setReviewQueue(Array.isArray(result.reviews) ? result.reviews : []);
    } catch (err) {
      setError(err.message || "Review moderation queue could not be loaded.");
    } finally {
      setReviewLoading(false);
    }
  }

  async function moderateReview(reviewId, status) {
    try {
      await apiRequest(`${API_ROOT}/reviews/${reviewId}/moderation`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      setReviewQueue((current) => current.filter((review) => review._id !== reviewId));
      setMessage(`Review ${status}.`);
    } catch (err) {
      setError(err.message || "Review moderation failed.");
    }
  }

  async function loadSellerApplications(token = adminToken) {
    setSellerQueueLoading(true);
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/applications`, {}, token);
      setSellerApplications(Array.isArray(result.applications) ? result.applications : []);
    } catch (err) { setError(err.message || "Seller applications could not be loaded."); }
    finally { setSellerQueueLoading(false); }
  }

  async function reviewSellerApplication(id, status) {
    setError(""); setMessage(""); setSellerActivationToken("");
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/applications/${id}/status`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      if (result.activationToken) setSellerActivationToken(result.activationToken);
      setSellerApplications((current) => current.map((item) => item._id === id ? { ...item, status } : item));
      setMessage(result.message || "Seller application updated.");
    } catch (err) { setError(err.message || "Seller application could not be updated."); }
  }

  async function signIn(event) {
    event.preventDefault();
    if (!password) {
      setError("Admin password enter karein.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(LOGIN_URL, {
        method: "POST",
        body: JSON.stringify({ password }),
      }, "");

      if (!result.accessToken) {
        throw new Error("Backend ne admin session token nahi diya. Render deployment aur JWT configuration check karein.");
      }

      const token = result.accessToken;
      setAdminToken(token);
      setPassword("");
      await loadOrders(token);
      await loadReviews(token);\n      await loadSellerApplications(token);
    } catch (err) {
      setError(err.message || "Admin login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(orderId, status) {
    setUpdatingId(orderId);
    setError("");
    setMessage("");

    try {
      const result = await apiRequest(`${ORDERS_URL}/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order._id === orderId
            ? { ...order, status: result.order?.status || status }
            : order
        )
      );

      setMessage(`Order status ${status} ho gaya.`);
    } catch (err) {
      setError(err.message || "Status update nahi hua.");
    } finally {
      setUpdatingId("");
    }
  }

  function logout() {
    setPassword("");
    setAdminToken("");
    setOrders([]);
    setReviewQueue([]);
    setError("");
    setMessage("");
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <p className="admin-eyebrow">KARVIO STORE</p>
          <h1>Admin Panel</h1>
          <p>Orders aur delivery status manage karein.</p>
        </div>

        <div className="admin-toolbar-actions">
          <a className="admin-store-link" href="/admin/products">Manage Products →</a>
          <a className="admin-store-link" href="/">← Back to Store</a>
        </div>
      </header>

      {!adminToken && (
        <form className="admin-login" onSubmit={signIn}>
          <h2>Admin Login</h2>
          <p>Apna ADMIN_PASSWORD enter karein. Login ke baad secure, short-lived session token use hoga.</p>

          <label htmlFor="admin-password">Admin Password</label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />

          {error && <p className="admin-error" role="alert">{error}</p>}

          <button type="submit" disabled={loading}>
            {loading ? "Checking..." : "Login and View Orders"}
          </button>
        </form>
      )}

      {adminToken && (
        <>
          <section className="admin-toolbar">
            <div>
              <h2>Customer Orders</h2>
              <p>Total shown: {orders.length}</p>
            </div>

            <div className="admin-toolbar-actions">
              <button
                type="button"
                onClick={() => loadOrders()}
                disabled={loading}
              >
                {loading ? "Refreshing..." : "Refresh Orders"}
              </button>

              <button type="button" className="admin-logout" onClick={logout}>
                Logout
              </button>
            </div>
          </section>

          {error && <p className="admin-error" role="alert">{error}</p>}
          {message && <p className="admin-message" role="status">{message}</p>}

          {orders.length === 0 ? (
            <section className="admin-empty">
              <h3>Abhi koi order nahi hai</h3>
              <p>Customer ka order aane par yahan dikhai dega.</p>
            </section>
          ) : (
            <section className="admin-orders">
              {orders.map((order) => (
                <article className="admin-order-card" key={order._id}>
                  <div className="admin-order-heading">
                    <div>
                      <span className="admin-muted">Order ID</span>
                      <strong>{order._id}</strong>
                      <span className="admin-muted">
                        {order.createdAt
                          ? new Date(order.createdAt).toLocaleString("en-IN")
                          : ""}
                      </span>
                    </div>

                    <span className="admin-status">{order.status}</span>
                  </div>

                  <div className="admin-order-grid">
                    <div>
                      <h3>Customer Details</h3>
                      <p><strong>Name:</strong> {order.customer?.name}</p>
                      <p><strong>Mobile:</strong> {order.customer?.phone}</p>
                      <p>
                        <strong>Address:</strong>{" "}
                        {[
                          order.customer?.address,
                          order.customer?.city,
                          order.customer?.state,
                          order.customer?.pincode,
                        ].filter(Boolean).join(", ")}
                      </p>
                    </div>

                    <div>
                      <h3>Order Summary</h3>

                      {(order.items || []).map((item, index) => (
                        <p key={`${order._id}-${index}`}>
                          {item.name} — Size {item.size} × {item.quantity}
                          {" · "}{money(item.price * item.quantity)}
                        </p>
                      ))}

                      <p>Subtotal: <strong>{money(order.subtotal)}</strong></p>
                      <p>Shipping: <strong>{money(order.shippingFee)}</strong></p>
                      <p className="admin-total">
                        Total: <strong>{money(order.total)}</strong>
                      </p>
                      <p>Payment: {order.paymentMethod || "COD"}</p>
                    </div>
                  </div>

                  <div className="admin-status-controls">
                    <label htmlFor={`status-${order._id}`}>
                      Update Order Status
                    </label>

                    <select
                      id={`status-${order._id}`}
                      value={order.status}
                      disabled={updatingId === order._id}
                      onChange={(event) =>
                        updateStatus(order._id, event.target.value)
                      }
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    {updatingId === order._id && (
                      <span>Saving...</span>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      {adminToken && (
        <section className="admin-review-section">
          <div className="admin-toolbar">
            <div><h2>Verified-buyer review moderation</h2><p>{reviewQueue.length} pending review(s)</p></div>
            <button type="button" onClick={() => loadReviews()} disabled={reviewLoading}>{reviewLoading ? "Refreshing..." : "Refresh reviews"}</button>
          </div>
          {reviewQueue.length === 0 ? (
            <p className="admin-empty">No pending reviews. New customer reviews will appear here after submission.</p>
          ) : reviewQueue.map((review) => (
            <article className="admin-review-card" key={review._id}>
              <div><strong>{review.productId?.name || "Product"}</strong> · {review.customerId?.name || "Customer"} ({review.customerId?.email || "—"})</div>
              <p><strong>{review.rating}/5 · {review.title}</strong></p>
              <p>{review.comment}</p>
              <small>Order: {review.orderId}</small>
              <div className="admin-review-actions">
                <button type="button" onClick={() => moderateReview(review._id, "approved")}>Approve</button>
                <button type="button" className="admin-logout" onClick={() => moderateReview(review._id, "rejected")}>Reject</button>
              </div>
            </article>
          ))}
        </section>
      )}

      <footer className="admin-footer">
        KARVIO Admin · Keep customer information private
      </footer>
    </main>
  );
}

export default Admin;
