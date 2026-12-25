import { useEffect, useState } from "react";
import "./SellerDashboard.css";

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");
const API = API_BASE + "/api/v1/sellers";
const emptyProduct = { name: "", brand: "", category: "Fashion", description: "", price: "", stock: "0", image: "", sizes: "S, M, L, XL" };

export default function SellerDashboard() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [activationToken, setActivationToken] = useState("");
  const [token, setToken] = useState(() => sessionStorage.getItem("karvioSellerToken") || "");
  const [seller, setSeller] = useState(null);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(emptyProduct);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function request(path, options = {}, accessToken = token) {
    const response = await fetch(API + path, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(accessToken ? { Authorization: "Bearer " + accessToken } : {}),
        ...(options.headers || {}),
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.message || "Request failed.");
    return result;
  }

  async function loadDashboard(accessToken = token) {
    const [profile, inventory] = await Promise.all([
      request("/me", {}, accessToken),
      request("/me/products", {}, accessToken),
    ]);
    setSeller(profile.seller);
    setProducts(Array.isArray(inventory.products) ? inventory.products : []);
  }

  useEffect(() => {
    if (!token) return;
    loadDashboard(token).catch((err) => {
      setError(err.message || "Seller session expired. Please log in again.");
      sessionStorage.removeItem("karvioSellerToken");
      setToken("");
    });
  }, []);

  async function authenticate(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      if (mode === "activate") {
        const result = await request("/activate", { method: "POST", body: JSON.stringify({ token: activationToken.trim(), password }) }, "");
        setMessage(result.message || "Account activated. Please sign in.");
        setMode("login"); setPassword(""); setActivationToken("");
        return;
      }
      const result = await request("/login", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password }) }, "");
      if (!result.accessToken) throw new Error("Seller session token was not returned.");
      sessionStorage.setItem("karvioSellerToken", result.accessToken);
      setToken(result.accessToken); setPassword("");
      await loadDashboard(result.accessToken);
    } catch (err) { setError(err.message || "Authentication failed."); }
    finally { setBusy(false); }
  }

  async function saveProduct(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const payload = { ...form, price: Number(form.price), stock: Number(form.stock), sizes: form.sizes.split(",").map((v) => v.trim()).filter(Boolean) };
      const result = await request(editingId ? "/me/products/" + editingId : "/me/products", {
        method: editingId ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      setMessage(result.message || "Product submitted for review.");
      setForm(emptyProduct); setEditingId("");
      await loadDashboard();
    } catch (err) { setError(err.message || "Product could not be saved."); }
    finally { setBusy(false); }
  }

  function editProduct(product) {
    setEditingId(product._id);
    setForm({
      name: product.name || "", brand: product.brand || "", category: product.category || "Fashion",
      description: product.description || "", price: String(product.price ?? ""),
      stock: String(product.stock ?? 0), image: product.image || "",
      sizes: Array.isArray(product.sizes) ? product.sizes.join(", ") : "One Size",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function archiveProduct(id) {
    if (!window.confirm("Hide this product from the storefront?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await request("/me/products/" + id, { method: "DELETE" });
      setMessage(result.message || "Product hidden.");
      await loadDashboard();
    } catch (err) { setError(err.message || "Could not hide product."); }
    finally { setBusy(false); }
  }

  function logout() {
    sessionStorage.removeItem("karvioSellerToken");
    setToken(""); setSeller(null); setProducts([]); setError(""); setMessage("");
  }

  if (!token) return (
    <main className="seller-dashboard-page">
      <section className="seller-dashboard-auth">
        <p className="seller-kicker">KARVIO PARTNER PORTAL</p>
        <h1>{mode === "activate" ? "Activate seller account" : "Seller sign in"}</h1>
        <p>Approved sellers can activate their account and manage product submissions here.</p>
        <form onSubmit={authenticate}>
          {mode === "activate" ? <>
            <label htmlFor="seller-activation">One-time activation token</label>
            <input id="seller-activation" value={activationToken} onChange={(e) => setActivationToken(e.target.value)} minLength={64} maxLength={64} required />
          </> : <>
            <label htmlFor="seller-login-email">Business email</label>
            <input id="seller-login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </>}
          <label htmlFor="seller-login-password">{mode === "activate" ? "Create password (12+ characters)" : "Password"}</label>
          <input id="seller-login-password" type="password" autoComplete={mode === "activate" ? "new-password" : "current-password"} minLength={mode === "activate" ? 12 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p className="seller-dashboard-error" role="alert">{error}</p>}
          {message && <p className="seller-dashboard-message" role="status">{message}</p>}
          <button disabled={busy}>{busy ? "Please wait..." : mode === "activate" ? "Activate account" : "Sign in"}</button>
        </form>
        <button className="seller-link-button" type="button" onClick={() => { setMode(mode === "activate" ? "login" : "activate"); setError(""); setMessage(""); }}>
          {mode === "activate" ? "Back to seller login" : "Have an activation token? Activate account"}
        </button>
        <a href="/sell">Apply to become a seller</a>
        <a href="/">← Back to store</a>
      </section>
    </main>
  );

  return (
    <main className="seller-dashboard-page">
      <header className="seller-dashboard-header">
        <div><p className="seller-kicker">KARVIO PARTNER PORTAL</p><h1>{seller?.businessName || "Seller dashboard"}</h1><p>{seller?.ownerName} · {seller?.email}</p></div>
        <button type="button" onClick={logout}>Sign out</button>
      </header>
      {error && <p className="seller-dashboard-error" role="alert">{error}</p>}
      {message && <p className="seller-dashboard-message" role="status">{message}</p>}
      <section className="seller-dashboard-card">
        <h2>{editingId ? "Edit product submission" : "Submit a product"}</h2>
        <p>New or edited products remain hidden until KARVIO admin approval.</p>
        <form className="seller-product-form" onSubmit={saveProduct}>
          <label>Product name<input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label>Brand<input value={form.brand} maxLength={80} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="e.g. Nike, Samsung, or your own brand" /></label>
          <label>Category<input value={form.category} maxLength={60} onChange={(e) => setForm({ ...form, category: e.target.value })} required /></label>
          <label>Description<textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label>Price (₹)<input type="number" min="0" max="10000000" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
          <label>Stock<input type="number" min="0" max="1000000" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required /></label>
          <label>Image URL (HTTPS recommended)<input type="url" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." /></label>
          <label>Sizes (comma separated)<input value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} /></label>
          <div className="seller-product-actions"><button disabled={busy}>{busy ? "Saving..." : editingId ? "Resubmit for review" : "Submit for approval"}</button>{editingId && <button type="button" className="seller-cancel-edit" onClick={() => { setEditingId(""); setForm(emptyProduct); }}>Cancel edit</button>}</div>
        </form>
      </section>
      <section className="seller-dashboard-card">
        <div className="seller-inventory-heading"><div><h2>Your product submissions</h2><p>{products.length} product(s)</p></div><button type="button" onClick={() => loadDashboard().catch((e) => setError(e.message))}>Refresh</button></div>
        {products.length === 0 ? <p>No products submitted yet.</p> : <div className="seller-inventory-list">
          {products.map((product) => <article className="seller-inventory-item" key={product._id}>
            <div>{product.image ? <img src={product.image} alt="" loading="lazy" /> : <div className="seller-image-placeholder">K</div>}</div>
            <div className="seller-inventory-info"><strong>{product.name}</strong><span>{product.category} · ₹{Number(product.price || 0).toLocaleString("en-IN")}</span><small>{product.active ? "Published" : "Pending review / hidden"} · Stock: {product.stock}</small></div>
            <div className="seller-inventory-actions"><button type="button" onClick={() => editProduct(product)}>Edit</button><button type="button" onClick={() => archiveProduct(product._id)} disabled={busy}>Hide</button></div>
          </article>)}
        </div>}
      </section>
      <footer><a href="/">← Back to KARVIO store</a></footer>
    </main>
  );
}
