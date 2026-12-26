import { useState } from "react";
import "./AdminProducts.css";

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");
const API = `${API_BASE}/api/v1/products`;
const emptyForm = { name: "", brand: "", category: "Clothing", description: "", price: "", stock: "0", image: "", images: "", sizes: "S, M, L, XL", active: true };
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const isPlaceholderImage = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "placehold.co" || host === "via.placeholder.com" || host === "placeholder.com" || host === "dummyimage.com";
  } catch { return false; }
};

export default function AdminProducts() {
  const [password, setPassword] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function request(url, options = {}, token = adminToken) {
    const response = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
    const result = await response.json().catch(() => ({ success: false, message: "Invalid server response." }));
    if (!response.ok || !result.success) {
      if (response.status === 401) {
        setAdminToken("");
        setProducts([]);
      }
      throw new Error(result.message || "Request failed.");
    }
    return result;
  }

  async function loadProducts(token = adminToken) {
    setLoading(true); setError("");
    try {
      const result = await request(`${API}/admin`, {}, token);
      setProducts(result.products || []);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  }

  async function signIn(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/api/v1/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = await response.json().catch(() => ({ success: false, message: "Invalid server response." }));
      if (!response.ok || !result.success || !result.accessToken) {
        throw new Error(result.message || "Admin sign in failed.");
      }
      setPassword("");
      setAdminToken(result.accessToken);
      await loadProducts(result.accessToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function editProduct(product) {
    setEditingId(product._id);
    setForm({
      name: product.name || "", brand: product.brand || "", category: product.category || "Clothing",
      description: product.description || "", price: String(product.price ?? ""),
      stock: String(product.stock ?? 0), image: product.image || "",
      images: (product.images || []).join("\n"),
      sizes: (product.sizes || []).join(", "), active: product.active !== false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() { setForm(emptyForm); setEditingId(""); }

  async function saveProduct(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const payload = { ...form, price: Number(form.price), stock: Number(form.stock), images: form.images.split(/\r?\n/).map((url) => url.trim()).filter(Boolean), sizes: form.sizes.split(",").map((size) => size.trim()).filter(Boolean) };
    try {
      const result = await request(editingId ? `${API}/${editingId}` : API, {
        method: editingId ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      setMessage(result.message); resetForm(); await loadProducts();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function archiveProduct(product) {
    if (!window.confirm(`Hide "${product.name}" from the storefront?`)) return;
    setError(""); setMessage("");
    try {
      const result = await request(`${API}/${product._id}`, { method: "DELETE" });
      setMessage(result.message); await loadProducts();
    } catch (err) { setError(err.message); }
  }

  async function restoreProduct(product) {
    setError(""); setMessage("");
    try {
      const result = await request(`${API}/${product._id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...product, active: true }),
      });
      setMessage(result.message); await loadProducts();
    } catch (err) { setError(err.message); }
  }

  function logout() {
    setPassword(""); setAdminToken(""); setProducts([]); resetForm(); setMessage(""); setError("");
  }

  const galleryInputUrls = [form.image.trim(), ...form.images.split(/\r?\n/).map((url) => url.trim())].filter(Boolean);
  const galleryUniqueUrls = [...new Set(galleryInputUrls)];
  const galleryPreview = galleryUniqueUrls.slice(0, 8);
  const galleryOverflow = Math.max(0, galleryUniqueUrls.length - 8);
  const galleryInvalidCount = galleryUniqueUrls.filter((url) => {
    try {
      const parsed = new URL(url);
      return !["http:", "https:"].includes(parsed.protocol);
    } catch { return true; }
  }).length;
  const galleryPlaceholderCount = galleryPreview.filter(isPlaceholderImage).length;
  const galleryCanSave = galleryOverflow === 0 && galleryInvalidCount === 0;

  return (
    <main className="catalog-admin">
      <header className="catalog-admin-header">
        <div><a href="/" className="catalog-brand">KARVIO<span>.</span></a><p>STORE MANAGEMENT</p><h1>Product catalogue</h1><small>Add products, update pricing and manage stock.</small></div>
        <nav><a href="/admin">Order dashboard</a><a href="/">View store</a></nav>
      </header>

      {!adminToken ? (
        <form className="catalog-login" onSubmit={signIn}>
          <h2>Admin access</h2><p>Sign in with your backend admin password. Your session uses a short-lived secure token.</p>
          <label htmlFor="catalog-password">Admin password</label>
          <input id="catalog-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          {error && <p className="catalog-error" role="alert">{error}</p>}
          <button disabled={loading}>{loading ? "Checking…" : "Open catalogue"}</button>
        </form>
      ) : (
        <>
          <div className="catalog-toolbar"><div><strong>{products.length} products</strong><span>{products.filter((p) => p.active).length} active in store</span></div><button className="catalog-logout" onClick={logout}>Logout</button></div>
          <section className="catalog-editor">
            <div className="catalog-section-title"><div><p>{editingId ? "EDIT LISTING" : "NEW LISTING"}</p><h2>{editingId ? "Update product" : "Add a product"}</h2></div>{editingId && <button className="catalog-cancel" type="button" onClick={resetForm}>Cancel edit</button>}</div>
            <form onSubmit={saveProduct}>
              <div className="catalog-form-grid">
                <label>Product name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} required /></label>
                <label>Brand<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} maxLength={80} placeholder="e.g. Samsung, Nike, or your own brand" /></label>
                <label>Category<input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} maxLength={60} required /></label>
                <label>Price (₹)<input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
                <label>Available stock<input type="number" min="0" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required /></label>
                <label className="catalog-wide">Main product image URL<input type="url" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://… (primary listing photo)" /></label>
                <label className="catalog-wide">Additional gallery image URLs (one per line, up to 7)<textarea rows="4" value={form.images} onChange={(e) => setForm({ ...form, images: e.target.value })} placeholder={"https://… (front view)\nhttps://… (back view)\nhttps://… (detail view)"} /></label>
                <label className="catalog-wide">Description<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                <label className="catalog-wide">Sizes (comma separated)<input value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} placeholder="S, M, L, XL" /></label>
              </div>
              <section className="catalog-gallery-preview" aria-label="Product image gallery preview">
                <div className="catalog-gallery-preview-heading"><strong>Gallery preview</strong><span>{galleryPreview.length}/8 images</span></div>
                {galleryOverflow > 0 && <p className="catalog-gallery-warning" role="alert">Remove {galleryOverflow} extra unique URL(s). Maximum is 8 images including the main photo.</p>}
                {galleryInvalidCount > 0 && <p className="catalog-gallery-warning" role="alert">{galleryInvalidCount} image URL(s) are invalid. Use complete HTTP or HTTPS image links.</p>}
                {galleryPlaceholderCount > 0 && <p className="catalog-gallery-warning">{galleryPlaceholderCount} placeholder image(s) detected. Replace these with real, authorized product photos before publishing.</p>}
                {galleryPreview.length ? <div className="catalog-gallery-preview-grid">{galleryPreview.map((url, index) => <figure key={url} className={isPlaceholderImage(url) ? "image-placeholder" : ""}><img src={url} alt={(form.name || "Product") + " gallery image " + (index + 1)} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement.classList.add("image-load-failed"); }} /><figcaption>{isPlaceholderImage(url) ? "PLACEHOLDER" : index === 0 ? "MAIN" : "IMAGE " + (index + 1)}</figcaption></figure>)}</div> : <p className="catalog-gallery-empty">Add image URLs to preview this product gallery.</p>}
              </section>
              <button className="catalog-save" disabled={saving || !galleryCanSave}>{saving ? "Saving…" : editingId ? "Save changes" : "Publish product"}</button>
            </form>
          </section>

          {error && <p className="catalog-error" role="alert">{error}</p>}
          {message && <p className="catalog-success" role="status">{message}</p>}
          <section className="catalog-list">
            <div className="catalog-section-title"><div><p>INVENTORY</p><h2>All products</h2></div><button className="catalog-refresh" onClick={loadProducts} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></div>
            {products.length === 0 ? <p className="catalog-empty">No products found. Add your first product above.</p> : products.map((product) => (
              <article className={`catalog-product ${product.active ? "" : "is-archived"}`} key={product._id}>
                <div className="catalog-product-image">{product.image ? <img src={product.image} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <span>NO IMAGE</span>}</div>
                <div className="catalog-product-info"><strong>{product.name}</strong><span>{[product.brand, product.category].filter(Boolean).join(" · ")} · {money(product.price)} · Stock: {product.stock} · {(product.images || []).length + (product.image ? 1 : 0)} image(s)</span><small>{product.active ? "Visible in store" : "Hidden from store"}</small></div>
                <div className="catalog-product-actions"><button onClick={() => editProduct(product)}>Edit</button>{product.active ? <button className="catalog-hide" onClick={() => archiveProduct(product)}>Hide</button> : <button className="catalog-restore" onClick={() => restoreProduct(product)}>Restore</button>}</div>
              </article>
            ))}
          </section>
        </>
      )}
      <footer className="catalog-admin-footer">KARVIO · Product operations</footer>
    </main>
  );
}
