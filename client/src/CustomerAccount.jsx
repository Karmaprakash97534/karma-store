import { useEffect, useState } from "react";
import "./CustomerAccount.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const CUSTOMER_API = `${API_BASE_URL}/api/v1/customers`;
const TOKEN_KEY = "karvioCustomerToken";

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function money(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

export default function CustomerAccount() {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || "");
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loadingAccount, setLoadingAccount] = useState(Boolean(sessionStorage.getItem(TOKEN_KEY)));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    async function loadAccount() {
      setError("");
      const headers = { authorization: `Bearer ${token}` };
      try {
        const profileResponse = await fetch(`${CUSTOMER_API}/me`, { headers });
        const profile = await profileResponse.json().catch(() => ({}));
        if (!profileResponse.ok || !profile.success) {
          const message = profile.message || "Your account profile could not be loaded.";
          if (profileResponse.status === 401 || profileResponse.status === 403) {
            sessionStorage.removeItem(TOKEN_KEY);
            if (!cancelled) {
              setToken("");
              setCustomer(null);
              setOrders([]);
            }
          }
          throw new Error(message);
        }
        if (cancelled) return;
        setCustomer(profile.customer);
      } catch (profileError) {
        if (!cancelled) {
          setError(profileError.message || "Account profile could not be loaded.");
          setLoadingAccount(false);
        }
        return;
      }

      try {
        const ordersResponse = await fetch(`${CUSTOMER_API}/orders?page=${page}&limit=10`, { headers });
        const history = await ordersResponse.json().catch(() => ({}));
        if (!ordersResponse.ok || !history.success) {
          throw new Error(history.message || "Order history could not be loaded.");
        }
        if (!cancelled) {
          setOrders(Array.isArray(history.orders) ? history.orders : []);
          setPagination(history.pagination || null);
        }
      } catch (historyError) {
        // Order-history outages must not revoke a valid customer session.
        if (!cancelled) setError(historyError.message || "Order history could not be loaded.");
      } finally {
        if (!cancelled) setLoadingAccount(false);
      }
    }
    loadAccount();
    return () => { cancelled = true; };
  }, [token, page]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submitAuth(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const endpoint = mode === "register" ? "register" : "login";
      const payload = mode === "register"
        ? { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password }
        : { email: form.email.trim(), password: form.password };
      const response = await fetch(`${CUSTOMER_API}/${endpoint}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.token) {
        throw new Error(result.message || "Authentication could not be completed.");
      }
      sessionStorage.setItem(TOKEN_KEY, result.token);
      setLoadingAccount(true);
      setCustomer(result.customer || null);
      setToken(result.token);
      setPage(1);
      setNotice(mode === "register" ? "Your KARVIO account is ready." : "Welcome back to KARVIO.");
      setForm({ name: "", email: "", phone: "", password: "" });
    } catch (authError) {
      setError(authError.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const activeToken = token;
    let revoked = false;
    try {
      const response = await fetch(`${CUSTOMER_API}/logout`, {
        method: "POST",
        headers: { authorization: `Bearer ${activeToken}` },
      });
      revoked = response.ok;
    } catch {
      // Always clear this browser session locally, even if the network is unavailable.
    } finally {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken("");
      setLoadingAccount(false);
      setCustomer(null);
      setOrders([]);
      setPagination(null);
      setPage(1);
      setMode("login");
      setError("");
      setNotice(revoked
        ? "You have securely signed out."
        : "Signed out on this device. Server-side session revocation could not be confirmed.");
    }
  }

  return (
    <main className="customer-account-page">
      <header className="customer-account-header">
        <a className="customer-account-brand" href="/">KARVIO<span>.</span></a>
        <a className="customer-back-link" href="/">Continue shopping</a>
      </header>

      <section className="customer-account-shell">
        {loadingAccount ? (
          <div className="customer-account-loading" role="status">Loading your KARVIO account…</div>
        ) : customer ? (
          <>
            <div className="customer-welcome">
              <div>
                <p className="customer-eyebrow">YOUR KARVIO ACCOUNT</p>
                <h1>Welcome, {customer.name}</h1>
                <p>{customer.email} · {customer.phone}</p>
              </div>
              <button type="button" className="customer-secondary-button" onClick={signOut}>Sign out</button>
            </div>
            <section className="customer-orders-card" aria-labelledby="customer-orders-title">
              <div className="customer-orders-heading">
                <div><p className="customer-eyebrow">YOUR PURCHASES</p><h2 id="customer-orders-title">Order history</h2></div>
                <span>{pagination?.total ?? orders.length} orders</span>
              </div>
              {error && <p className="customer-form-error" role="alert">{error}</p>}
              {orders.length === 0 ? (
                <div className="customer-empty-orders"><strong>No orders yet</strong><p>Your orders placed while signed in will appear here.</p><a href="/">Explore products</a></div>
              ) : (
                <div className="customer-order-list">
                  {orders.map((order) => (
                    <article className="customer-order" key={order._id}>
                      <div className="customer-order-top">
                        <div><span>ORDER PLACED</span><strong>{formatDate(order.createdAt)}</strong></div>
                        <div><span>ORDER TOTAL</span><strong>{money(order.total)}</strong></div>
                        <div><span>STATUS</span><strong className="customer-order-status">{order.status || "Pending"}</strong></div>
                      </div>
                      <div className="customer-order-products">
                        {(order.items || []).map((item, index) => (
                          <div className="customer-order-product" key={`${order._id}-${item.productId || index}`}>
                            {item.image ? <img src={item.image} alt="" loading="lazy" /> : <span className="customer-order-image-placeholder">K</span>}
                            <div><strong>{item.name}</strong><span>Size: {item.size || "—"} · Qty: {item.quantity || 1}</span><span>{money(item.price)}</span></div>
                          </div>
                        ))}
                      </div>
                      <div className="customer-order-bottom"><span>Payment: {order.paymentMethod || "COD"} · {order.paymentStatus || "PENDING"}</span><span>Order #{String(order._id).slice(-8).toUpperCase()}</span></div>
                    </article>
                  ))}
                </div>
              )}
              {pagination && pagination.pages > 1 && (
                <div className="customer-pagination">
                  <button type="button" disabled={page <= 1} onClick={() => { setLoadingAccount(true); setPage((current) => Math.max(1, current - 1)); }}>Previous</button>
                  <span>Page {pagination.page} of {pagination.pages}</span>
                  <button type="button" disabled={page >= pagination.pages} onClick={() => { setLoadingAccount(true); setPage((current) => Math.min(pagination.pages, current + 1)); }}>Next</button>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="customer-auth-card">
            <div className="customer-auth-intro">
              <p className="customer-eyebrow">SHOP WITH CONFIDENCE</p>
              <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
              <p>Sign in to view your KARVIO orders and keep your shopping organised.</p>
            </div>
            <div className="customer-auth-tabs" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
            </div>
            <form className="customer-auth-form" onSubmit={submitAuth}>
              {mode === "register" && <>
                <label htmlFor="account-name">Full name</label>
                <input id="account-name" name="name" autoComplete="name" value={form.name} onChange={updateField} maxLength={100} required />
              </>}
              <label htmlFor="account-email">Email address</label>
              <input id="account-email" name="email" type="email" autoComplete="email" value={form.email} onChange={updateField} maxLength={254} required />
              {mode === "register" && <>
                <label htmlFor="account-phone">Indian mobile number</label>
                <input id="account-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" pattern="[6-9][0-9]{9}" maxLength={10} placeholder="10-digit mobile number" value={form.phone} onChange={updateField} required />
              </>}
              <label htmlFor="account-password">Password</label>
              <input id="account-password" name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 12 : 1} maxLength={128} value={form.password} onChange={updateField} required />
              {mode === "register" && <small className="customer-password-hint">Use 12–128 characters. Keep your password private.</small>}\n              {mode === "login" && <a className="customer-back-link customer-forgot-link" href="/forgot-password">Forgot password?</a>}
              {error && <p className="customer-form-error" role="alert">{error}</p>}
              {notice && <p className="customer-form-notice" role="status">{notice}</p>}
              <button className="customer-primary-button" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create KARVIO account" : "Sign in securely"}</button>
            </form>
            <p className="customer-auth-footnote">Your sign-in token is kept for this browser session. Use Forgot password? if you need to reset your sign-in credentials.</p>
          </section>
        )}
        {notice && customer && <p className="customer-form-notice" role="status">{notice}</p>}
      </section>
    </main>
  );
}
