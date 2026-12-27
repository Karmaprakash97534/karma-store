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
  const [applications, setApplications] = useState([]);
  const [reviewingId, setReviewingId] = useState("");
  const [activationDetails, setActivationDetails] = useState(null);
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
        setApplications([]);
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

  async function loadApplications(token = adminToken) {
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/applications`, {}, token);
      setApplications(Array.isArray(result.applications) ? result.applications : []);
    } catch (err) {
      setError(err.message || "Seller applications load nahi hui.");
    }
  }

  async function reviewApplication(applicationId, status) {
    const rejectionReason = status === "rejected"
      ? window.prompt("Seller ko rejection reason batayein (required, max 500 characters):")
      : "";
    if (status === "rejected" && (!rejectionReason || !rejectionReason.trim())) return;
    if (rejectionReason && rejectionReason.trim().length > 500) {
      setError("Rejection reason 500 characters se chhota hona chahiye.");
      return;
    }
    setReviewingId(applicationId);
    setError("");
    setMessage("");
    setActivationDetails(null);
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/applications/${applicationId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(status === "rejected" ? { rejectionReason: rejectionReason.trim() } : {}) }),
      });
      setApplications((current) => current.map((item) =>
        item._id === applicationId ? { ...item, status: result.application?.status || status, rejectionReason: result.application?.rejectionReason || "", reviewedAt: result.application?.reviewedAt || new Date().toISOString() } : item
      ));
      if (result.activationToken) {
        setActivationDetails({ email: result.application?.email || "", token: result.activationToken, expiresAt: result.activationExpiresAt || "" });
        setMessage("Application approved. One-time activation token is shown below; share it privately with the verified seller only.");
      } else {
        setMessage(`Seller application ${status}.`);
      }
    } catch (err) {
      setError(err.message || "Seller application update nahi hui.");
    } finally {
      setReviewingId("");
    }
  }

  async function copyActivationToken() {
    if (!activationDetails?.token) return;
    try {
      await navigator.clipboard.writeText(activationDetails.token);
      setMessage("Activation token copied. Send it only to the approved seller through a private channel.");
    } catch {
      setMessage("Clipboard access unavailable. Token ko manually select karke copy karein.");
    }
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
      await Promise.all([loadOrders(token), loadApplications(token)]);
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
    setApplications([]);
    setActivationDetails(null);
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

          <section className="admin-seller-applications">
            <div className="admin-seller-heading">
              <div><p className="admin-eyebrow">PARTNER ONBOARDING</p><h2>Seller Applications</h2><p>Review business details before granting seller access.</p></div>
              <span>{applications.filter((item) => item.status === "pending").length} pending</span>
            </div>
            {activationDetails && (
              <div className="admin-activation-token" role="status">
                <strong>One-time seller activation token</strong>
                <p>Approved seller: {activationDetails.email}</p>
                <code>{activationDetails.token}</code>
                <button type="button" onClick={copyActivationToken}>Copy token</button>
                <small>Show this token only to the approved seller via a trusted private channel. It expires {activationDetails.expiresAt ? new Date(activationDetails.expiresAt).toLocaleString("en-IN") : "in 24 hours"} and is displayed only in this response. Do not post it publicly.</small>
              </div>
            )}
            {applications.length === 0 ? (
              <div className="admin-seller-empty">No seller applications found.</div>
            ) : (
              <div className="admin-seller-list">
                {applications.map((application) => (
                  <article className="admin-seller-card" key={application._id}>
                    <div className="admin-seller-card-top">
                      <div><h3>{application.businessName}</h3><span>{application.status || "pending"}</span></div>
                      <small>{application.createdAt ? new Date(application.createdAt).toLocaleString("en-IN") : ""}</small>
                    </div>
                    <div className="admin-seller-details">
                      <p><strong>Owner:</strong> {application.ownerName}</p>
                      <p><strong>Email:</strong> {application.email}</p>
                      <p><strong>Phone:</strong> {application.phone}</p>
                      <p><strong>GSTIN:</strong> {application.gstin || "Not provided"}</p>
                      <p><strong>Address:</strong> {application.businessAddress}</p>
                    </div>
                    {application.status === "pending" ? (
                      <div className="admin-seller-actions">
                        <button type="button" disabled={reviewingId === application._id} onClick={() => reviewApplication(application._id, "approved")}>{reviewingId === application._id ? "Saving..." : "Approve & issue token"}</button>
                        <button type="button" className="admin-seller-reject" disabled={reviewingId === application._id} onClick={() => reviewApplication(application._id, "rejected")}>Reject</button>
                      </div>
                    ) : <><p className="admin-seller-reviewed">Reviewed: {application.reviewedAt ? new Date(application.reviewedAt).toLocaleString("en-IN") : application.status}</p>{application.status === "rejected" && application.rejectionReason && <p className="admin-seller-reviewed"><strong>Rejection reason:</strong> {application.rejectionReason}</p>}</>}
                  </article>
                ))}
              </div>
            )}
          </section>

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

                  {(order.sellerOrders || []).length > 0 && (
                    <section className="admin-seller-fulfillment">
                      <div className="admin-seller-fulfillment-heading">
                        <h3>Seller-wise fulfillment</h3>
                        <span>{order.sellerOrders.length} seller {order.sellerOrders.length === 1 ? "order" : "orders"}</span>
                      </div>
                      {order.sellerOrders.map((sellerOrder, index) => (
                        <div className="admin-seller-fulfillment-row" key={sellerOrder._id || `${order._id}-seller-${index}`}>
                          <div>
                            <strong>{sellerOrder.sellerId?.businessName || "Seller account"}</strong>
                            <small>{sellerOrder.sellerId?.email || ""}</small>
                            {(sellerOrder.items || []).map((item, itemIndex) => (
                              <small key={`${sellerOrder._id}-item-${itemIndex}`}>{item.name} · {item.size} × {item.quantity}</small>
                            ))}
                          </div>
                          <div className="admin-seller-fulfillment-meta">
                            <span className="admin-status">{sellerOrder.status}</span>
                            <strong>{money(sellerOrder.subtotal)}</strong>
                          </div>
                        </div>
                      ))}
                    </section>
                  )}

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

      <footer className="admin-footer">
        KARVIO Admin · Keep customer information private
      </footer>
    </main>
  );
}

export default Admin;
