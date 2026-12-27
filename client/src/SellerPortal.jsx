import { useCallback, useEffect, useMemo, useState } from "react";
import "./SellerPortal.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const API_ROOT = `${API_BASE_URL}/api/v1/sellers`;
const TOKEN_KEY = "karvioSellerToken";

const EMPTY_PRODUCT = {
  name: "",
  category: "Fashion",
  description: "",
  price: "",
  stock: "0",
  image: "",
  sizes: "S, M, L, XL",
};

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const NEXT_ORDER_STATUS = { Pending: "Confirmed", Confirmed: "Processing", Processing: "Shipped", Shipped: "Delivered" };

async function request(path, { token, ...options } = {}) {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) {
    throw new Error(result.message || `Request failed (HTTP ${response.status}).`);
  }
  return result;
}

export default function SellerPortal() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || "");
  const [seller, setSeller] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [activation, setActivation] = useState({ token: "", password: "" });
  const [product, setProduct] = useState(EMPTY_PRODUCT);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showActivation, setShowActivation] = useState(false);

  const loadDashboard = useCallback(async (accessToken) => {
    const [profileResult, productResult, orderResult] = await Promise.all([
      request("/me", { token: accessToken }),
      request("/me/products", { token: accessToken }),
      request("/me/orders", { token: accessToken }),
    ]);
    setSeller(profileResult.seller);
    setProducts(Array.isArray(productResult.products) ? productResult.products : []);
    setOrders(Array.isArray(orderResult.orders) ? orderResult.orders : []);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      request("/me", { token }),
      request("/me/products", { token }),
      request("/me/orders", { token }),
    ])
      .then(([profileResult, productResult, orderResult]) => {
        if (cancelled) return;
        setSeller(profileResult.seller);
        setProducts(Array.isArray(productResult.products) ? productResult.products : []);
        setOrders(Array.isArray(orderResult.orders) ? orderResult.orders : []);
        setError("");
      })
      .catch((err) => {
        if (cancelled) return;
        sessionStorage.removeItem(TOKEN_KEY);
        setToken("");
        setSeller(null);
        setProducts([]);
        setOrders([]);
        setError(err.message || "Seller session expired. Please log in again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [token]);

  const stats = useMemo(() => ({
    total: products.length,
    live: products.filter((item) => item.active).length,
    review: products.filter((item) => item.approvalStatus === "pending" || (!item.approvalStatus && !item.active)).length,
    stock: products.reduce((sum, item) => sum + Number(item.stock || 0), 0),
  }), [products]);

  async function signIn(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await request("/login", {
        method: "POST",
        body: JSON.stringify(login),
      });
      if (!result.accessToken) throw new Error("Seller session token nahi mila.");
      sessionStorage.setItem(TOKEN_KEY, result.accessToken);
      setToken(result.accessToken);
      setLogin({ email: "", password: "" });
      setNotice("Login successful. Dashboard load ho raha hai.");
    } catch (err) {
      setError(err.message || "Login nahi ho saka.");
    } finally {
      setLoading(false);
    }
  }

  async function activateAccount(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await request("/activate", {
        method: "POST",
        body: JSON.stringify(activation),
      });
      setNotice(result.message || "Account activated. Ab seller login karein.");
      setActivation({ token: "", password: "" });
      setShowActivation(false);
    } catch (err) {
      setError(err.message || "Account activate nahi hua.");
    } finally {
      setSaving(false);
    }
  }

  async function submitProduct(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        ...product,
        price: Number(product.price),
        stock: Number(product.stock),
        sizes: product.sizes.split(",").map((value) => value.trim()).filter(Boolean),
      };
      const result = await request("/me/products", {
        token,
        method: "POST",
        body: JSON.stringify(payload),
      });
      setProducts((current) => [result.product, ...current]);
      setProduct(EMPTY_PRODUCT);
      setNotice(result.message || "Product review ke liye submit ho gaya.");
    } catch (err) {
      setError(err.message || "Product submit nahi hua.");
    } finally {
      setSaving(false);
    }
  }

  async function updateOrderStatus(orderId, status) {
    setError("");
    setNotice("");
    try {
      const result = await request(`/me/orders/${orderId}/status`, {
        token,
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setOrders((current) => current.map((entry) => {
        if (String(entry.orderId) !== String(orderId)) return entry;
        return { ...entry, sellerOrder: { ...entry.sellerOrder, ...result.sellerOrder } };
      }));
      setNotice(result.message || "Order status updated.");
    } catch (err) {
      setError(err.message || "Order status update nahi hua.");
    }
  }

  async function archiveProduct(productId) {
    if (!window.confirm("Is product ko storefront se hide karna hai?")) return;
    setError("");
    setNotice("");
    try {
      const result = await request(`/me/products/${productId}`, {
        token,
        method: "DELETE",
      });
      setProducts((current) => current.map((item) =>
        item._id === productId ? { ...item, active: false } : item
      ));
      setNotice(result.message || "Product storefront se hide kar diya.");
    } catch (err) {
      setError(err.message || "Product hide nahi hua.");
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken("");
    setSeller(null);
    setProducts([]);
    setOrders([]);
    setNotice("Aap logout ho gaye.");
    setError("");
  }

  if (!token) {
    return (
      <main className="seller-portal-page">
        <header className="seller-portal-top"><a href="/" className="seller-brand">KARVIO<span>.</span></a><a href="/sell">Become a seller</a></header>
        <section className="seller-auth-layout">
          <div className="seller-auth-copy">
            <p className="seller-portal-kicker">KARVIO PARTNER PORTAL</p>
            <h1>Your business.<br />Your marketplace.</h1>
            <p>Seller account se sign in karke products, stock aur listing review status manage karein.</p>
            <div className="seller-auth-points"><span>01 / Secure seller access</span><span>02 / Product inventory</span><span>03 / Listing approval tracking</span></div>
          </div>
          <div className="seller-auth-card">
            {showActivation ? (
              <form onSubmit={activateAccount}>
                <p className="seller-portal-kicker">FIRST-TIME SETUP</p>
                <h2>Activate seller account</h2>
                <p>Admin se mila one-time activation token aur 12+ character password enter karein.</p>
                <label htmlFor="activation-token">Activation token</label>
                <input id="activation-token" value={activation.token} onChange={(e) => setActivation((v) => ({ ...v, token: e.target.value.trim() }))} minLength={64} maxLength={64} required autoComplete="off" />
                <label htmlFor="activation-password">Create password</label>
                <input id="activation-password" type="password" value={activation.password} onChange={(e) => setActivation((v) => ({ ...v, password: e.target.value }))} minLength={12} maxLength={128} required autoComplete="new-password" />
                <button className="seller-primary-button" disabled={saving}>{saving ? "Activating..." : "Activate account"}</button>
                <button type="button" className="seller-text-button" onClick={() => setShowActivation(false)}>Back to login</button>
              </form>
            ) : (
              <form onSubmit={signIn}>
                <p className="seller-portal-kicker">WELCOME BACK</p>
                <h2>Seller login</h2>
                <p>Approved and activated seller account se login karein.</p>
                <label htmlFor="seller-login-email">Business email</label>
                <input id="seller-login-email" type="email" value={login.email} onChange={(e) => setLogin((v) => ({ ...v, email: e.target.value }))} autoComplete="username" required />
                <label htmlFor="seller-login-password">Password</label>
                <input id="seller-login-password" type="password" value={login.password} onChange={(e) => setLogin((v) => ({ ...v, password: e.target.value }))} autoComplete="current-password" required />
                <button className="seller-primary-button" disabled={loading}>{loading ? "Signing in..." : "Sign in to dashboard"}</button>
                <button type="button" className="seller-text-button" onClick={() => setShowActivation(true)}>Have an activation token? Activate account</button>
              </form>
            )}
            {error && <p className="seller-portal-alert error" role="alert">{error}</p>}
            {notice && <p className="seller-portal-alert success" role="status">{notice}</p>}
            <a className="seller-auth-back" href="/">← Back to KARVIO store</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="seller-portal-page">
      <header className="seller-portal-top">
        <a href="/" className="seller-brand">KARVIO<span>.</span></a>
        <div className="seller-top-actions"><span>Seller workspace</span><button onClick={logout}>Log out</button></div>
      </header>
      <div className="seller-dashboard">
        <aside className="seller-sidebar">
          <p className="seller-portal-kicker">PARTNER SPACE</p>
          <h2>{seller?.businessName || "Seller dashboard"}</h2>
          <p>{seller?.email || "Loading account..."}</p>
          <a href="#overview">Overview</a><a href="#orders">My orders</a><a href="#inventory">My inventory</a><a href="#add-product">Add product</a>
          <a href="/">Visit storefront ↗</a>
        </aside>
        <section className="seller-main">
          <div className="seller-welcome">
            <div><p className="seller-portal-kicker">SELLER DASHBOARD</p><h1>Good to see you, {seller?.ownerName?.split(" ")[0] || "Partner"}.</h1><p>Yahan se apni product listings aur stock manage karein.</p></div>
            <button className="seller-outline-button" onClick={() => loadDashboard(token).then(() => setNotice("Dashboard refreshed.")).catch((err) => setError(err.message))}>Refresh data</button>
          </div>
          {loading && <p className="seller-portal-alert">Dashboard data load ho raha hai...</p>}
          {error && <p className="seller-portal-alert error" role="alert">{error}</p>}
          {notice && <p className="seller-portal-alert success" role="status">{notice}</p>}
          <section className="seller-stat-grid" id="overview">
            <article><span>Total listings</span><strong>{stats.total}</strong><small>All submitted products</small></article>
            <article><span>Live listings</span><strong>{stats.live}</strong><small>Visible in the store</small></article>
            <article><span>Awaiting review</span><strong>{stats.review}</strong><small>Waiting for admin decision</small></article>
            <article><span>Units in stock</span><strong>{stats.stock.toLocaleString("en-IN")}</strong><small>Across your listings</small></article>
          </section>
          <section className="seller-panel" id="orders">
            <div className="seller-panel-heading"><div><p className="seller-portal-kicker">FULFILLMENT</p><h2>My orders</h2><p>Only order items assigned to your seller account are shown.</p></div><span>{orders.length} orders</span></div>
            {orders.length === 0 ? <div className="seller-empty-state"><strong>No seller orders yet</strong><p>Approved products ke orders yahan automatically dikhne lagenge.</p></div> : (
              <div className="seller-order-list">
                {orders.map(({ orderId, createdAt, customer, orderStatus, sellerOrder }) => {
                  const nextStatus = NEXT_ORDER_STATUS[sellerOrder.status];
                  return <article className="seller-order-card" key={`${orderId}-${sellerOrder._id || sellerOrder.sellerId}`}>
                    <div className="seller-order-head"><div><small>ORDER #{String(orderId).slice(-8).toUpperCase()}</small><strong>{new Date(createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</strong></div><span className={`seller-status ${sellerOrder.status === "Delivered" ? "live" : "review"}`}>{sellerOrder.status}</span></div>
                    <div className="seller-order-body">
                      <div><b>Customer</b><span>{customer?.name || "Customer"}</span><span>{customer?.phone || ""}</span><small>{[customer?.address, customer?.city, customer?.state, customer?.pincode].filter(Boolean).join(", ")}</small></div>
                      <div><b>Your items</b>{sellerOrder.items.map((item, index) => <span key={`${item.productId}-${index}`}>{item.name} · {item.size} × {item.quantity} · {money(item.price * item.quantity)}</span>)}<strong>Seller subtotal: {money(sellerOrder.subtotal)}</strong></div>
                    </div>
                    {orderStatus === "Cancelled" ? <div className="seller-order-actions"><small>This customer order was cancelled by admin. Fulfillment is stopped.</small></div> : nextStatus && <div className="seller-order-actions"><small>Next step: {nextStatus}</small><button className="seller-primary-button" onClick={() => updateOrderStatus(orderId, nextStatus)}>Mark as {nextStatus}</button></div>}
                  </article>;
                })}
              </div>
            )}
          </section>
          <section className="seller-panel" id="add-product">
            <div className="seller-panel-heading"><div><p className="seller-portal-kicker">NEW LISTING</p><h2>Submit a product</h2><p>New and edited listings admin approval tak storefront par live nahi hongi.</p></div></div>
            <form className="seller-product-form" onSubmit={submitProduct}>
              <label>Product name<input value={product.name} onChange={(e) => setProduct((v) => ({ ...v, name: e.target.value }))} maxLength={120} required /></label>
              <label>Category<select value={product.category} onChange={(e) => setProduct((v) => ({ ...v, category: e.target.value }))}>{["Fashion","Electronics","Home & Kitchen","Beauty","Sports","Toys & Baby","Books","Grocery","Other"].map((item) => <option key={item}>{item}</option>)}</select></label>
              <label>Price (₹)<input type="number" min="0" max="10000000" step="0.01" value={product.price} onChange={(e) => setProduct((v) => ({ ...v, price: e.target.value }))} required /></label>
              <label>Available stock<input type="number" min="0" max="1000000" step="1" value={product.stock} onChange={(e) => setProduct((v) => ({ ...v, stock: e.target.value }))} required /></label>
              <label className="seller-form-wide">Image URL (HTTPS)<input type="url" value={product.image} onChange={(e) => setProduct((v) => ({ ...v, image: e.target.value }))} placeholder="https://..." /></label>
              <label className="seller-form-wide">Description<textarea rows="3" maxLength={2000} value={product.description} onChange={(e) => setProduct((v) => ({ ...v, description: e.target.value }))} /></label>
              <label className="seller-form-wide">Sizes / variants (comma separated)<input value={product.sizes} onChange={(e) => setProduct((v) => ({ ...v, sizes: e.target.value }))} placeholder="S, M, L, XL or One Size" /></label>
              <div className="seller-form-wide seller-form-footer"><small>Stock and product information must be accurate. Admin approval is required before a listing becomes public.</small><button className="seller-primary-button" disabled={saving}>{saving ? "Submitting..." : "Submit for review"}</button></div>
            </form>
          </section>
          <section className="seller-panel" id="inventory">
            <div className="seller-panel-heading"><div><p className="seller-portal-kicker">YOUR CATALOGUE</p><h2>My inventory</h2><p>Only products connected to your seller account appear here.</p></div><span>{products.length} products</span></div>
            {products.length === 0 ? <div className="seller-empty-state"><strong>No products yet</strong><p>Apna first product upar wale form se submit karein.</p></div> : (
              <div className="seller-table-wrap"><table className="seller-inventory-table"><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Listing status</th><th>Action</th></tr></thead><tbody>
                {products.map((item) => <tr key={item._id}><td><div className="seller-product-cell">{item.image ? <img src={item.image} alt="" loading="lazy" /> : <span className="seller-product-placeholder">K</span>}<div><strong>{item.name}</strong><small>{item.category}</small></div></div></td><td>{money(item.price)}</td><td>{Number(item.stock || 0)}</td><td><span className={`seller-status ${item.active ? "live" : item.approvalStatus === "rejected" ? "rejected" : "review"}`}>{item.approvalStatus === "rejected" ? "Rejected" : item.approvalStatus === "pending" || (!item.approvalStatus && !item.active) ? "Awaiting review" : item.active ? "Live" : "Hidden by seller"}</span></td><td><button className="seller-row-action" disabled={!item.active} onClick={() => archiveProduct(item._id)}>Hide listing</button></td></tr>)}
              </tbody></table></div>
            )}
          </section>

        </section>
      </div>
    </main>
  );
}
