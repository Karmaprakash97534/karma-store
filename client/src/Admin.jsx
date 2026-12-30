import { useState } from "react";
import "./Admin.css";
import "./AdminReviews.css";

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
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");
  const [applications, setApplications] = useState([]);
  const [sellerAccounts, setSellerAccounts] = useState([]);
  const [payoutRequests, setPayoutRequests] = useState([]);
  const [returnRequests, setReturnRequests] = useState([]);
  const [brandRegistry, setBrandRegistry] = useState([]);
  const [brandAudit, setBrandAudit] = useState({});
  const [loadingBrandAudit, setLoadingBrandAudit] = useState("");
  const [commissionDrafts, setCommissionDrafts] = useState({});
  const [savingCommissionId, setSavingCommissionId] = useState("");
  const [reviewingId, setReviewingId] = useState("");
  const [productReviews, setProductReviews] = useState([]);
  const [reviewFilter, setReviewFilter] = useState("pending");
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
        setProductReviews([]);
      }
      throw new Error(result.message || `Request failed (HTTP ${response.status}).`);
    }

    return result;
  }

  async function loadProductReviews(status = reviewFilter, token = adminToken) {
    try {
      const result = await apiRequest(`${API_ROOT}/products/admin/reviews?status=${encodeURIComponent(status)}`, {}, token);
      setProductReviews(Array.isArray(result.reviews) ? result.reviews : []);
    } catch (err) {
      setError(err.message || "Product reviews could not be loaded.");
    }
  }

  async function moderateProductReview(id, status) {
    setReviewingId(id);
    setError("");
    setMessage("");
    try {
      await apiRequest(`${API_ROOT}/products/admin/reviews/${encodeURIComponent(id)}`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      setMessage(`Review ${status}.`);
      await loadProductReviews(reviewFilter);
    } catch (err) {
      setError(err.message || "Review moderation failed.");
    } finally {
      setReviewingId("");
    }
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

  async function loadSellerAccounts(token = adminToken) {
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/admin/accounts`, {}, token);
      const accounts = Array.isArray(result.sellers) ? result.sellers : [];
      setSellerAccounts(accounts);
      setCommissionDrafts(Object.fromEntries(accounts.map((seller) => [
        seller._id,
        seller.commissionRatePercent == null ? "" : String(seller.commissionRatePercent),
      ])));
    } catch (err) {
      setError(err.message || "Seller accounts load nahi hue.");
    }
  }

  async function loadPayouts(token = adminToken) {
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/admin/payouts`, {}, token);
      setPayoutRequests(Array.isArray(result.payouts) ? result.payouts : []);
    } catch (err) {
      setError(err.message || "Payout requests load nahi hui.");
    }
  }

  async function loadBrandRegistry(token = adminToken) {
    try {
      const result = await apiRequest(`${API_ROOT}/products/admin/brands`, {}, token);
      setBrandRegistry(Array.isArray(result.brands) ? result.brands : []);
    } catch (err) {
      setError(err.message || "Brand verification queue could not be loaded.");
    }
  }

  async function loadBrandAudit(slug) {
    setLoadingBrandAudit(slug);
    setError("");
    try {
      const result = await apiRequest(`${API_ROOT}/products/admin/brands/${encodeURIComponent(slug)}/audit`);
      setBrandAudit((current) => ({ ...current, [slug]: Array.isArray(result.audit) ? result.audit : [] }));
    } catch (err) {
      setError(err.message || "Brand audit history could not be loaded.");
    } finally {
      setLoadingBrandAudit("");
    }
  }

  async function updateBrandVerification(brand, status) {
    let evidenceUrl = "";
    if (status === "verified") {
      evidenceUrl = window.prompt("Enter the HTTP/HTTPS evidence URL reviewed for this brand:");
      if (!evidenceUrl?.trim()) return;
    }
    const note = status === "verified"
      ? window.prompt("Review note (optional):") || ""
      : status === "rejected"
        ? window.prompt("Explain why the submitted brand evidence was rejected:")
        : window.prompt("Reason for resetting this brand to unverified (optional):") || "";
    if (status === "rejected" && !note?.trim()) return;
    setUpdatingId(`brand:${brand.slug}`);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${API_ROOT}/products/admin/brands/${encodeURIComponent(brand.slug)}/verification`, {
        method: "PATCH",
        body: JSON.stringify({ status, evidenceUrl: evidenceUrl.trim(), note: note.trim() }),
      });
      setBrandRegistry((current) => current.map((item) => item.slug === brand.slug
        ? { ...item, ...result.brand }
        : item));
      setMessage(result.message || `Brand status updated to ${status}.`);
    } catch (err) {
      setError(err.message || "Brand verification could not be saved.");
    } finally {
      setUpdatingId("");
    }
  }

  async function loadReturnRequests(token = adminToken) {
    try {
      const result = await apiRequest(`${ORDERS_URL}/admin/returns`, {}, token);
      setReturnRequests(Array.isArray(result.returns) ? result.returns : []);
    } catch (err) {
      setError(err.message || "Return requests load nahi hui.");
    }
  }

  async function updateReturnRequest(returnId, status) {
    const payload = { status };
    if (status === "Received") {
      const restockChoice = window.prompt("Inspection ke baad item resellable hai? yes/no enter karein:");
      if (!restockChoice || !["yes", "no"].includes(restockChoice.trim().toLowerCase())) return;
      payload.restockable = restockChoice.trim().toLowerCase() === "yes";
      payload.inspectionNote = window.prompt("Inspection note (optional):") || "";
    }
    if (status === "Refunded") {
      const reference = window.prompt("Actual external refund transfer ka UTR/payment reference enter karein:");
      if (!reference?.trim()) return;
      payload.externalRefundReference = reference.trim();
    }
    payload.adminNote = window.prompt("Admin note (optional):") || "";
    setUpdatingId(returnId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${ORDERS_URL}/admin/returns/${returnId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setReturnRequests((current) => current.map((item) => item._id === returnId ? { ...item, ...result.returnRequest } : item));
      setMessage(result.message || `Return request ${status.toLowerCase()}.`);
    } catch (err) {
      setError(err.message || "Return request update nahi hui.");
    } finally {
      setUpdatingId("");
    }
  }

  async function confirmCodCollection(orderId) {
    if (!window.confirm("Kya courier/customer se COD amount actual mein collect ho chuka hai? Sirf confirmation ke baad seller wallet credit hoga.")) return;
    setUpdatingId(orderId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/admin/orders/${orderId}/confirm-cod`, { method: "POST" });
      setOrders((current) => current.map((order) => order._id === orderId
        ? { ...order, codCollectedAt: new Date().toISOString() }
        : order));
      setMessage(result.message || "COD collection confirmed and seller ledger credited.");
    } catch (err) {
      setError(err.message || "COD collection confirm nahi hui.");
    } finally {
      setUpdatingId("");
    }
  }

  async function confirmStandaloneCodCollection(orderId) {
    if (!window.confirm("Kya COD cash actual mein receive ho chuka hai? Confirm karne ke baad customer return request kar sakta hai.")) return;
    setUpdatingId(orderId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${ORDERS_URL}/admin/${orderId}/confirm-cod`, { method: "POST" });
      setOrders((current) => current.map((order) => order._id === orderId
        ? { ...order, codCollectedAt: result.order?.codCollectedAt || new Date().toISOString() }
        : order));
      setMessage(result.message || "COD collection recorded.");
    } catch (err) {
      setError(err.message || "COD collection record nahi hui.");
    } finally {
      setUpdatingId("");
    }
  }

  async function updatePayout(payoutId, status) {
    const paymentReference = status === "Paid"
      ? window.prompt("External bank/UPI transfer ka UTR ya payment reference enter karein:")
      : "";
    if (status === "Paid" && !paymentReference?.trim()) return;
    setUpdatingId(payoutId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/admin/payouts/${payoutId}`, {
        method: "PATCH",
        body: JSON.stringify({ status, paymentReference: paymentReference?.trim() || "" }),
      });
      setPayoutRequests((current) => current.map((item) => item._id === payoutId ? { ...item, ...result.payout } : item));
      setMessage(result.message || `Payout ${status.toLowerCase()}.`);
    } catch (err) {
      setError(err.message || "Payout update nahi hui.");
    } finally {
      setUpdatingId("");
    }
  }

  async function saveCommission(sellerId) {
    const raw = commissionDrafts[sellerId];
    if (raw === "" || !Number.isFinite(Number(raw)) || Number(raw) < 0 || Number(raw) > 100 || Math.round(Number(raw) * 100) !== Number(raw) * 100) {
      setError("Commission 0 se 100% ke beech, maximum 2 decimal places mein enter karein.");
      return;
    }
    setSavingCommissionId(sellerId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/admin/${sellerId}/commission`, {
        method: "PATCH",
        body: JSON.stringify({ commissionRatePercent: Number(raw) }),
      });
      setSellerAccounts((current) => current.map((seller) => seller._id === sellerId ? result.seller : seller));
      setCommissionDrafts((current) => ({ ...current, [sellerId]: String(result.seller.commissionRatePercent) }));
      setMessage(`Commission policy saved: ${result.seller.businessName} — ${result.seller.commissionRatePercent}%.`);
    } catch (err) {
      setError(err.message || "Commission policy save nahi hui.");
    } finally {
      setSavingCommissionId("");
    }
  }

  async function reviewApplication(applicationId, status) {
    if (status === "rejected" && !window.confirm("Is seller application ko reject karna hai?")) return;
    setReviewingId(applicationId);
    setError("");
    setMessage("");
    setActivationDetails(null);
    try {
      const result = await apiRequest(`${API_ROOT}/sellers/applications/${applicationId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setApplications((current) => current.map((item) =>
        item._id === applicationId ? { ...item, status: result.application?.status || status, reviewedAt: result.application?.reviewedAt || new Date().toISOString() } : item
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
      await Promise.all([loadOrders(token), loadApplications(token), loadSellerAccounts(token), loadPayouts(token), loadReturnRequests(token), loadBrandRegistry(token), loadProductReviews("pending", token)]);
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
    setSellerAccounts([]);
    setPayoutRequests([]);
    setReturnRequests([]);
    setProductReviews([]);
    setReviewFilter("pending");
    setCommissionDrafts({});
    setActivationDetails(null);
    setError("");
    setMessage("");
  }

  const normalizedOrderSearch = orderSearch.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => {
    const searchable = [
      order._id,
      order.customer?.name,
      order.customer?.phone,
      ...(order.items || []).map((item) => item.name),
    ].filter(Boolean).join(" ").toLowerCase();
    return searchable.includes(normalizedOrderSearch) &&
      (orderStatusFilter === "All" || order.status === orderStatusFilter);
  });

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
          <section className="admin-seller-applications admin-payout-section">
            <div className="admin-seller-heading">
              <div><p className="admin-eyebrow">CUSTOMER TRUST</p><h2>Product review moderation</h2><p>Only approved reviews are visible on customer product pages.</p></div>
              <div className="admin-toolbar-actions">
                <select aria-label="Review moderation filter" value={reviewFilter} onChange={(event) => { setReviewFilter(event.target.value); loadProductReviews(event.target.value); }}>
                  <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
                </select>
                <button type="button" onClick={() => loadProductReviews()} disabled={loading}>Refresh reviews</button>
              </div>
            </div>
            {productReviews.length === 0 ? <div className="admin-seller-empty">No {reviewFilter} reviews.</div> : (
              <div className="admin-seller-list">
                {productReviews.map((review) => (
                  <article className="admin-seller-card" key={review._id}>
                    <div className="admin-seller-card-top"><div><h3>{review.productId?.name || "Product"}</h3><span>{review.status}</span></div><strong>{review.rating}/5 ★</strong></div>
                    <p><strong>Customer:</strong> {review.customerName} · <strong>Order:</strong> {review.orderId}</p>
                    {review.title && <h4>{review.title}</h4>}<p>{review.comment}</p>
                    <div className="admin-payout-actions">
                      {review.status === "pending" && <>
                        <button type="button" disabled={reviewingId === review._id} onClick={() => moderateProductReview(review._id, "approved")}>Approve review</button>
                        <button type="button" className="admin-seller-reject" disabled={reviewingId === review._id} onClick={() => moderateProductReview(review._id, "rejected")}>Reject review</button>
                      </>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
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
                    ) : <p className="admin-seller-reviewed">Reviewed: {application.reviewedAt ? new Date(application.reviewedAt).toLocaleString("en-IN") : application.status}</p>}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="admin-seller-applications admin-commission-section">
            <div className="admin-seller-heading">
              <div>
                <p className="admin-eyebrow">SELLER COMMERCIAL POLICY</p>
                <h2>Seller Commission Settings</h2>
                <p>Set an approved rate for each active seller. No default rate is applied; changes affect new orders only.</p>
              </div>
              <button type="button" onClick={() => loadSellerAccounts()} disabled={loading}>Refresh sellers</button>
            </div>
            {sellerAccounts.length === 0 ? (
              <div className="admin-seller-empty">No active seller accounts found.</div>
            ) : (
              <div className="admin-seller-list">
                {sellerAccounts.map((seller) => (
                  <article className="admin-seller-card" key={seller._id}>
                    <div className="admin-seller-card-top">
                      <div><h3>{seller.businessName}</h3><span>{seller.status}</span></div>
                      <small>{seller.email}</small>
                    </div>
                    <div className="admin-commission-controls">
                      <label htmlFor={`commission-${seller._id}`}>Commission rate (%)</label>
                      <input
                        id={`commission-${seller._id}`}
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="e.g. 8.50"
                        value={commissionDrafts[seller._id] ?? ""}
                        onChange={(event) => setCommissionDrafts((current) => ({ ...current, [seller._id]: event.target.value }))}
                      />
                      <button type="button" disabled={savingCommissionId === seller._id} onClick={() => saveCommission(seller._id)}>
                        {savingCommissionId === seller._id ? "Saving..." : "Save approved rate"}
                      </button>
                      <small>{seller.commissionRatePercent == null ? "No commission policy configured" : `Current approved rate: ${seller.commissionRatePercent}%`}</small>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="admin-seller-applications admin-brand-verification-section">
            <div className="admin-seller-heading">
              <div>
                <p className="admin-eyebrow">TRUST & CATALOGUE QUALITY</p>
                <h2>Brand Verification</h2>
                <p>Review evidence before marking a catalogue brand verified. This is a KARVIO review status, not a trademark or authorization certificate.</p>
              </div>
              <button type="button" onClick={() => loadBrandRegistry()} disabled={loading}>Refresh brands</button>
            </div>
            {brandRegistry.length === 0 ? (
              <div className="admin-seller-empty">No active approved catalogue brands found.</div>
            ) : (
              <div className="admin-seller-list">
                {brandRegistry.map((brand) => (
                  <article className="admin-seller-card" key={brand.slug}>
                    <div className="admin-seller-card-top">
                      <div><h3>{brand.name}</h3><span>{brand.verificationStatus}</span></div>
                      <strong>{brand.productCount} products</strong>
                    </div>
                    <p>Categories: {(brand.categories || []).join(", ") || "—"}</p>
                    {brand.evidenceUrl && <p>Evidence: <a href={brand.evidenceUrl} target="_blank" rel="noreferrer">Open reviewed evidence</a></p>}
                    {brand.adminNote && <p>Review note: {brand.adminNote}</p>}
                    {brand.reviewedAt && <small>Last reviewed: {new Date(brand.reviewedAt).toLocaleString("en-IN")}</small>}
                    <div className="admin-payout-actions">
                      <button type="button" disabled={loadingBrandAudit === brand.slug} onClick={() => loadBrandAudit(brand.slug)}>
                        {loadingBrandAudit === brand.slug ? "Loading audit..." : brandAudit[brand.slug] ? "Refresh audit history" : "View audit history"}
                      </button>
                      <button type="button" disabled={updatingId === `brand:${brand.slug}` || brand.verificationStatus === "verified"} onClick={() => updateBrandVerification(brand, "verified")}>
                        {updatingId === `brand:${brand.slug}` ? "Saving..." : "Verify with evidence"}
                      </button>
                      <button type="button" className="admin-seller-reject" disabled={updatingId === `brand:${brand.slug}` || brand.verificationStatus === "rejected"} onClick={() => updateBrandVerification(brand, "rejected")}>Reject claim</button>
                      {brand.verificationStatus !== "unverified" && <button type="button" disabled={updatingId === `brand:${brand.slug}`} onClick={() => updateBrandVerification(brand, "unverified")}>Reset to unverified</button>}
                    </div>
                    {Object.prototype.hasOwnProperty.call(brandAudit, brand.slug) && (
                      <div className="admin-seller-details" aria-live="polite">
                        <h4>Verification audit history</h4>
                        {brandAudit[brand.slug].length === 0 ? (
                          <p>No audit events recorded for this brand.</p>
                        ) : brandAudit[brand.slug].map((event) => (
                          <article className="admin-seller-card" key={event._id}>
                            <p><strong>{event.previousStatus}</strong> → <strong>{event.newStatus}</strong></p>
                            <p>{event.createdAt ? new Date(event.createdAt).toLocaleString("en-IN") : "Date unavailable"} · Admin: {event.adminId || "—"}</p>
                            {event.note && <p>Note: {event.note}</p>}
                            {event.evidenceUrl && <p>Evidence: <a href={event.evidenceUrl} target="_blank" rel="noreferrer">Open evidence</a></p>}
                          </article>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="admin-seller-applications admin-return-section">
            <div className="admin-seller-heading">
              <div>
                <p className="admin-eyebrow">CUSTOMER CARE</p>
                <h2>Returns & Refunds</h2>
                <p>Review requests, record physical inspection, and enter a payment reference only after an external refund is actually sent.</p>
              </div>
              <button type="button" onClick={() => loadReturnRequests()} disabled={loading}>Refresh returns</button>
            </div>
            {returnRequests.length === 0 ? (
              <div className="admin-seller-empty">No return requests yet.</div>
            ) : (
              <div className="admin-seller-list">
                {returnRequests.map((item) => (
                  <article className="admin-seller-card" key={item._id}>
                    <div className="admin-seller-card-top">
                      <div><h3>{item.productName} · Size {item.size}</h3><span>{item.status}</span></div>
                      <strong>{money(item.refundAmount)}</strong>
                    </div>
                    <div className="admin-seller-details">
                      <p><strong>Order:</strong> {item.orderId}</p>
                      <p><strong>Item index:</strong> {item.itemIndex} · <strong>Quantity:</strong> {item.requestedQuantity}</p>
                      <p><strong>Reason:</strong> {item.reason}</p>
                      <p><strong>Customer note:</strong> {item.customerNote || "—"}</p>
                      <p><strong>Created:</strong> {item.createdAt ? new Date(item.createdAt).toLocaleString("en-IN") : "—"}</p>
                      {item.inspectionNote && <p><strong>Inspection:</strong> {item.inspectionNote}</p>}
                      {item.restockable !== null && <p><strong>Resellable:</strong> {item.restockable ? "Yes" : "No"} (inventory is not adjusted automatically)</p>}
                      {item.externalRefundReference && <p><strong>External refund reference:</strong> {item.externalRefundReference}</p>}
                    </div>
                    <div className="admin-payout-actions">
                      {item.status === "Requested" && <>
                        <button type="button" disabled={updatingId === item._id} onClick={() => updateReturnRequest(item._id, "Approved")}>Approve return</button>
                        <button type="button" className="admin-seller-reject" disabled={updatingId === item._id} onClick={() => updateReturnRequest(item._id, "Rejected")}>Reject return</button>
                      </>}
                      {item.status === "Approved" && <button type="button" disabled={updatingId === item._id} onClick={() => updateReturnRequest(item._id, "Received")}>Record received & inspected</button>}
                      {item.status === "Received" && <button type="button" disabled={updatingId === item._id} onClick={() => updateReturnRequest(item._id, "Refunded")}>Record external refund</button>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="admin-seller-applications admin-payout-section">
            <div className="admin-seller-heading">
              <div>
                <p className="admin-eyebrow">SELLER PAYOUT CONTROL</p>
                <h2>Payout Requests</h2>
                <p>Approve or reject requests. Mark Paid only after an external transfer and verified reference.</p>
              </div>
              <button type="button" onClick={() => loadPayouts()} disabled={loading}>Refresh payouts</button>
            </div>
            {payoutRequests.length === 0 ? (
              <div className="admin-seller-empty">No payout requests yet.</div>
            ) : (
              <div className="admin-seller-list">
                {payoutRequests.map((payout) => (
                  <article className="admin-seller-card" key={payout._id}>
                    <div className="admin-seller-card-top">
                      <div><h3>{payout.sellerId?.businessName || "Seller account"}</h3><span>{payout.status}</span></div>
                      <strong>{money(payout.amount)}</strong>
                    </div>
                    <p>{payout.sellerId?.email || ""}</p>
                    {payout.sellerNote && <p>Seller note: {payout.sellerNote}</p>}
                    {payout.paymentReference && <p>Payment reference: {payout.paymentReference}</p>}
                    <div className="admin-payout-actions">
                      {payout.status === "Requested" && <>
                        <button type="button" disabled={updatingId === payout._id} onClick={() => updatePayout(payout._id, "Approved")}>Approve</button>
                        <button type="button" className="admin-seller-reject" disabled={updatingId === payout._id} onClick={() => updatePayout(payout._id, "Rejected")}>Reject & release reserve</button>
                      </>}
                      {payout.status === "Approved" && <button type="button" disabled={updatingId === payout._id} onClick={() => updatePayout(payout._id, "Paid")}>Record external payment</button>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {orders.length > 0 && (
            <section className="admin-order-filters" aria-label="Filter orders">
              <label>
                Search orders
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(event) => setOrderSearch(event.target.value)}
                  placeholder="Order ID, customer, mobile, or product"
                />
              </label>
              <label>
                Order status
                <select value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value)}>
                  <option value="All">All statuses</option>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
              <p role="status">Showing {filteredOrders.length} of {orders.length} orders</p>
              {(orderSearch || orderStatusFilter !== "All") && (
                <button type="button" onClick={() => { setOrderSearch(""); setOrderStatusFilter("All"); }}>
                  Clear filters
                </button>
              )}
            </section>
          )}
          {orders.length === 0 ? (
            <section className="admin-empty">
              <h3>Abhi koi order nahi hai</h3>
              <p>Customer ka order aane par yahan dikhai dega.</p>
            </section>
          ) : filteredOrders.length === 0 ? (
            <section className="admin-empty">
              <h3>No matching orders</h3>
              <p>Try a different order ID, customer name, mobile number, or status.</p>
            </section>
          ) : (
            <section className="admin-orders">
              {filteredOrders.map((order) => (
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

                  {order.paymentMethod === "COD" && order.status === "Delivered" && !order.codCollectedAt && (order.items || []).some((item) => item.sellerId) && (order.items || []).filter((item) => item.sellerId).every((item) => item.fulfillmentStatus === "Delivered") && (
                    <div className="admin-cod-confirm">
                      <p>All seller items are delivered. Confirm only after COD cash is actually collected.</p>
                      <button type="button" disabled={updatingId === order._id} onClick={() => confirmCodCollection(order._id)}>
                        {updatingId === order._id ? "Confirming..." : "Confirm COD collected"}
                      </button>
                    </div>
                  )}
                  {order.paymentMethod === "COD" && order.status === "Delivered" && !order.codCollectedAt && !(order.items || []).some((item) => item.sellerId) && (
                    <div className="admin-cod-confirm">
                      <p>Confirm COD cash only after it has actually been collected.</p>
                      <button type="button" disabled={updatingId === order._id} onClick={() => confirmStandaloneCodCollection(order._id)}>
                        {updatingId === order._id ? "Confirming..." : "Record COD collected"}
                      </button>
                    </div>
                  )}
                  {order.codCollectedAt && <p className="admin-cod-collected">COD collected and seller ledger credited · {new Date(order.codCollectedAt).toLocaleString("en-IN")}</p>}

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
