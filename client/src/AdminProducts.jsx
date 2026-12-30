import { useState } from "react";
import "./AdminProducts.css";

const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");
const API = `${API_BASE}/api/v1/products`;
const categoryOptions = ["Fashion","Electronics","Home & Kitchen","Beauty","Sports","Toys & Baby","Books","Grocery","Stationery","Housekeeping","IT & Office","Mobile Phones","Laptops","Packaging","Office Furniture","Industrial Safety","Corporate Gifting"];\nconst emptyForm = { name: "", brand: "", category: "Fashion", description: "", price: "", stock: "0", wholesaleEnabled: false, wholesalePrice: "", minimumOrderQuantity: "1", gstRate: "0", hsnCode: "", image: "", images: "", material: "", fit: "", features: "", styleCode: "", sourceUrl: "", sizes: "S, M, L, XL", active: true };
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const curatedBrandProducts = [
  {
    name: "PUMA Class Men's Full-Zip Fleece Hoodie", brand: "PUMA", category: "Hoodies",
    description: "Official PUMA India listing. Fleece main material; regular fit; adjustable drawcord hood; full-zip front; kangaroo pocket; ribbed cuffs and hem. PUMA states the product is made with at least 50% recycled materials.",
    price: 2599, stock: 0, image: "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod01/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
    images: [
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod01/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod02/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie",
      "https://images.puma.com/image/upload/f_auto,q_auto,b_rgb:fafafa,w_600,h_600/global/694709/01/mod03/fnd/IND/fmt/png/PUMA-Class-Men's-Full-Zip-Fleece-Hoodie"
    ],
    material: "Fleece; at least 50% recycled materials (PUMA product listing)", fit: "Regular fit",
    features: ["Adjustable drawcord hood", "Full-zip front", "Kangaroo pocket", "Ribbed cuffs and hem", "Long sleeves"],
    styleCode: "694709_01", sourceUrl: "https://in.puma.com/in/en/pd/puma-class-mens-full-zip-fleece-hoodie/694709",
    sizes: ["S", "M", "L", "XL"], active: true
  },
  {
    name: "Nike Dri-FIT Primary Men's Training T-Shirt", brand: "Nike", category: "T-Shirts",
    description: "Nike India listing. Soft sweat-wicking training top with underarm ventilation. Listed by Nykaa Fashion Ltd; Nike India Private Limited is named as manufacturer/importer.",
    price: 2376, stock: 0,
    image: "https://adn-static1.nykaa.com/nykdesignstudio-images/pub/media/catalog/product/a/d/ad22b92Nike-DV9832-010_1.jpg?rnd=20200526195200&tr=w-256",
    images: ["https://adn-static1.nykaa.com/nykdesignstudio-images/pub/media/catalog/product/a/d/ad22b92Nike-DV9832-010_1.jpg?rnd=20200526195200&tr=w-256"],
    material: "Material composition not specified in the captured India listing.",
    fit: "Training top; fit details not specified in the captured listing.",
    features: ["Dri-FIT sweat-wicking technology", "Underarm ventilation", "Soft training fabric", "Black colour"],
    styleCode: "DV9832-010", sourceUrl: "https://www.nike.in/nike-dri-fit-primary-men-s-training-t-shirt/p/24810378?skuId=24810136",
    sizes: ["S", "M", "L", "XL", "2XL"], active: true
  },
  {
    name: "Levi's Men's Logo Boxy Fit T-Shirt", brand: "Levi's", category: "T-Shirts",
    description: "Official Levi's India product listing. Black knitted cotton-blend T-shirt with standard crew neck and half sleeves. The captured listing showed all sizes unavailable; KARVIO stock remains zero until supplier inventory is confirmed.",
    price: 1099, stock: 0,
    image: "https://levi.in/cdn/shop/files/0061C0003_01_Styleshot.jpg?v=1785758965&width=1100",
    images: [
      "https://levi.in/cdn/shop/files/0061C0003_01_Styleshot.jpg?v=1785758965&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_02_Front.jpg?v=1785758968&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_03_Back.jpg?v=1785758972&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_04_detail_20.jpg?v=1785758976&width=1100",
      "https://levi.in/cdn/shop/files/0061C0003_05_Side.jpg?v=1785758980&width=1100"
    ],
    material: "56% cotton, 44% polyester", fit: "Boxy fit",
    features: ["Knitted cotton-blend fabric", "Crew neck", "Half sleeves", "Machine wash cold; wash inside out"],
    styleCode: "0061C0003", sourceUrl: "https://levi.in/collections/tees-polos-for-men/products/mens-knitted-boxy-fit-t-shirt-0061c0003",
    sizes: ["XS", "S", "M", "L", "XL", "XXL", "3XL"], active: true
  },
  {
    name: "adidas PrimeLift Graphic 1/4 Zip", brand: "adidas", category: "Sweatshirts",
    description: "Official adidas India Performance sweatshirt listing. Quarter-zip training layer in grey; listed at ₹2,000 against ₹4,999 MRP when checked. adidas category filters identify recycled polyester for this product group; exact garment composition and fit should be confirmed on the product label before sale. Official listing indicates no exchange or returns on the offer.",
    price: 2000, stock: 0,
    image: "https://assets.adidas.com/images/w_383,h_383,f_auto,q_auto,fl_lossy,c_fill,g_auto/8e31385b880640f092fcc5a36a4d45e0_9366/PrimeLift_Graphic_1-4_Zip_Grey_JX1800_000_plp_model.jpg",
    images: ["https://assets.adidas.com/images/w_383,h_383,f_auto,q_auto,fl_lossy,c_fill,g_auto/8e31385b880640f092fcc5a36a4d45e0_9366/PrimeLift_Graphic_1-4_Zip_Grey_JX1800_000_plp_model.jpg"],
    material: "Recycled polyester is shown in the adidas category material filter; exact product composition not confirmed.",
    fit: "Fit details not confirmed on the accessible product listing.",
    features: ["Men's Performance collection", "Quarter-zip neckline", "Grey colour", "Training / gym layering"],
    styleCode: "JX1800", sourceUrl: "https://www.adidas.co.in/primelift-graphic-1-4-zip/JX1800.html",
    sizes: ["XS", "S", "M", "L", "XL", "2XL"], active: true
  }
];

export default function AdminProducts() {
  const [password, setPassword] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [products, setProducts] = useState([]);
  const [reviewQueue, setReviewQueue] = useState([]);
  const [reviewingId, setReviewingId] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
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
        setReviewQueue([]);
      }
      throw new Error(result.message || "Request failed.");
    }
    return result;
  }

  async function loadProducts(token = adminToken) {
    setLoading(true); setError("");
    try {
      const [result, moderation] = await Promise.all([
        request(`${API}/admin`, {}, token),
        request(`${API}/admin/review-queue`, {}, token),
      ]);
      setProducts(result.products || []);
      setReviewQueue(moderation.products || []);
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  }

  async function reviewSellerProduct(product, decision) {
    if (decision === "rejected" && !window.confirm(`Reject "${product.name}" and keep it hidden from shoppers?`)) return;
    setReviewingId(product._id);
    setError("");
    setMessage("");
    try {
      const result = await request(`${API}/admin/${product._id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ decision }),
      });
      setMessage(result.message || "Product review saved.");
      await loadProducts();
    } catch (err) {
      setError(err.message || "Seller product review failed.");
    } finally {
      setReviewingId("");
    }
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

  async function importCuratedProducts() {
    setImporting(true); setError(""); setMessage("");
    let imported = 0;
    let skipped = 0;
    try {
      const existingNames = new Set(products.map((product) => String(product.name || "").trim().toLowerCase()));
      for (const product of curatedBrandProducts) {
        if (existingNames.has(product.name.toLowerCase())) { skipped += 1; continue; }
        await request(API, { method: "POST", body: JSON.stringify({ ...product, active: false }) });
        imported += 1;
        existingNames.add(product.name.toLowerCase());
      }
      setMessage("Brand catalogue import complete: " + imported + " added, " + skipped + " already present. Imported listings remain hidden until supplier inventory is verified and you activate them.");
      await loadProducts();
    } catch (err) {
      setError("Import stopped after " + imported + " product(s): " + err.message);
      await loadProducts();
    } finally {
      setImporting(false);
    }
  }

  function editProduct(product) {
    setEditingId(product._id);
    setForm({
      name: product.name || "", brand: product.brand || "", category: product.category || "Fashion",
      description: product.description || "", price: String(product.price ?? ""),
      stock: String(product.stock ?? 0), wholesaleEnabled: product.wholesaleEnabled === true, wholesalePrice: product.wholesalePrice == null ? "" : String(product.wholesalePrice), minimumOrderQuantity: String(product.minimumOrderQuantity ?? 1), gstRate: String(product.gstRate ?? 0), hsnCode: product.hsnCode || "", image: product.image || "",
      images: (product.images || []).join("\n"), material: product.material || "",
      fit: product.fit || "", features: (product.features || []).join("\n"),
      styleCode: product.styleCode || "", sourceUrl: product.sourceUrl || "",
      sizes: (product.sizes || []).join(", "), active: product.active !== false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() { setForm(emptyForm); setEditingId(""); }

  async function saveProduct(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const payload = {
      ...form,
      price: Number(form.price),
      stock: Number(form.stock),
      wholesaleEnabled: form.wholesaleEnabled,
      wholesalePrice: form.wholesalePrice === "" ? null : Number(form.wholesalePrice),
      minimumOrderQuantity: Number(form.minimumOrderQuantity),
      gstRate: Number(form.gstRate),
      hsnCode: form.hsnCode.trim(),
      sizes: form.sizes.split(",").map((size) => size.trim()).filter(Boolean),
      images: form.images.split(/\r?\n+/).map((url) => url.trim()).filter(Boolean),
      features: form.features.split(/\r?\n+/).map((feature) => feature.trim()).filter(Boolean),
    };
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

  return (
    <main className="catalog-admin">
      <header className="catalog-admin-header">
        <div><a href="/" className="catalog-brand">KARVIO<span>.</span></a><p>STORE MANAGEMENT</p><h1>Product catalogue</h1><small>Add products, update pricing and manage stock.</small></div>
        <nav><a href="/admin">Order dashboard</a><a href="/admin/quotes">Bulk quotations</a><a href="/">View store</a></nav>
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
          <div className="catalog-toolbar"><div><strong>{products.length} products</strong><span>{products.filter((p) => p.active).length} active in store</span></div><div className="catalog-toolbar-actions"><button className="catalog-import" onClick={importCuratedProducts} disabled={importing || loading}>{importing ? "Importing…" : "Import 4 branded products"}</button><button className="catalog-logout" onClick={logout}>Logout</button></div></div>
          <section className="catalog-editor">
            <div className="catalog-section-title"><div><p>{editingId ? "EDIT LISTING" : "NEW LISTING"}</p><h2>{editingId ? "Update product" : "Add a product"}</h2></div>{editingId && <button className="catalog-cancel" type="button" onClick={resetForm}>Cancel edit</button>}</div>
            <form onSubmit={saveProduct}>
              <div className="catalog-form-grid">
                <label>Product name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} required /></label>
                <label>Brand<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} maxLength={80} placeholder="e.g. Samsung, Nike, or your own brand" /></label>
                <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required>\n                <option value="Fashion">Fashion</option>
                <option value="Electronics">Electronics</option>
                <option value="Home & Kitchen">Home & Kitchen</option>
                <option value="Beauty">Beauty</option>
                <option value="Sports">Sports</option>
                <option value="Toys & Baby">Toys & Baby</option>
                <option value="Books">Books</option>
                <option value="Grocery">Grocery</option>
                <option value="Stationery">Stationery</option>
                <option value="Housekeeping">Housekeeping</option>
                <option value="IT & Office">IT & Office</option>
                <option value="Mobile Phones">Mobile Phones</option>
                <option value="Laptops">Laptops</option>
                <option value="Packaging">Packaging</option>
                <option value="Office Furniture">Office Furniture</option>
                <option value="Industrial Safety">Industrial Safety</option>
                <option value="Corporate Gifting">Corporate Gifting</option>\n                </select></label>
                <label>Price (₹)<input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
                <label>Available stock<input type="number" min="0" step="1" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required /></label>
                <div className="catalog-wide" style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: 14 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <input type="checkbox" checked={form.wholesaleEnabled} onChange={(e) => setForm({ ...form, wholesaleEnabled: e.target.checked })} />
                    Enable B2B wholesale pricing
                  </label>
                  <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: 12 }}>Offer a separate bulk price to business buyers. Keep this disabled until supplier pricing is confirmed.</p>
                </div>
                {form.wholesaleEnabled && <>
                  <label>Wholesale price (₹)<input type="number" min="0" max={form.price || undefined} step="0.01" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} required /></label>
                  <label>Minimum wholesale quantity (MOQ)<input type="number" min="1" step="1" value={form.minimumOrderQuantity} onChange={(e) => setForm({ ...form, minimumOrderQuantity: e.target.value })} required /></label>
                </>}
                <label>GST rate (%)<select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })}><option value="0">Not specified / 0%</option><option value="5">5%</option><option value="12">12%</option><option value="18">18%</option><option value="28">28%</option></select></label>
                <label>HSN code<input inputMode="numeric" pattern="[0-9]{4,8}" maxLength="8" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value.replace(/\\D/g, "") })} placeholder="4–8 digit code" /></label>
                <label className="catalog-wide">Main product image URL<input type="url" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://…" /></label>
                <label className="catalog-wide">Gallery image URLs (one per line)<textarea rows="3" value={form.images} onChange={(e) => setForm({ ...form, images: e.target.value })} placeholder="https://…" /></label>
                <label>Material / composition<input value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} maxLength={160} placeholder="e.g. 100% cotton" /></label>
                <label>Fit<input value={form.fit} onChange={(e) => setForm({ ...form, fit: e.target.value })} maxLength={80} placeholder="e.g. Regular / Slim / Boxy" /></label>
                <label>Style / SKU code<input value={form.styleCode} onChange={(e) => setForm({ ...form, styleCode: e.target.value })} maxLength={60} /></label>
                <label className="catalog-wide">Product source URL<input type="url" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="Official brand product page" /></label>
                <label className="catalog-wide">Key features (one per line)<textarea rows="3" value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} placeholder="Fabric / technology / pockets / care details" /></label>
                <label className="catalog-wide">Description<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                <label className="catalog-wide">Sizes (comma separated)<input value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} placeholder="S, M, L, XL" /></label>
              </div>
              <button className="catalog-save" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Publish product"}</button>
            </form>
          </section>

          {error && <p className="catalog-error" role="alert">{error}</p>}
          {message && <p className="catalog-success" role="status">{message}</p>}
          <section className="catalog-review-queue">
            <div className="catalog-section-title">
              <div><p>SELLER QUALITY CONTROL</p><h2>Pending seller products</h2><small>Seller listings stay hidden until an admin approves them.</small></div>
              <strong>{reviewQueue.length} pending</strong>
            </div>
            {reviewQueue.length === 0 ? (
              <p className="catalog-empty">No seller products waiting for review.</p>
            ) : reviewQueue.map((product) => (
              <article className="catalog-review-card" key={product._id}>
                <div className="catalog-product-image">{product.image ? <img src={product.image} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span>NO IMAGE</span>}</div>
                <div className="catalog-review-info">
                  <strong>{product.name}</strong>
                  <span>{[product.brand, product.category].filter(Boolean).join(" · ") || "Uncategorised"} · {money(product.price)} · Stock: {product.stock}{product.wholesaleEnabled && product.wholesalePrice != null ? ` · Bulk: ${money(product.wholesalePrice)} (MOQ ${product.minimumOrderQuantity || 1})` : ""}</span>
                  <small>Seller ID: {product.sellerId}</small>
                  <small>{product.description || "No description provided."}</small>
                  <small>Submitted: {product.createdAt ? new Date(product.createdAt).toLocaleString("en-IN") : "Date unavailable"}</small>
                </div>
                <div className="catalog-review-actions">
                  <button type="button" disabled={reviewingId === product._id} onClick={() => reviewSellerProduct(product, "approved")}>{reviewingId === product._id ? "Saving…" : "Approve & publish"}</button>
                  <button type="button" className="catalog-review-reject" disabled={reviewingId === product._id} onClick={() => reviewSellerProduct(product, "rejected")}>Reject</button>
                </div>
              </article>
            ))}
          </section>

          <section className="catalog-list">
            <div className="catalog-section-title"><div><p>INVENTORY</p><h2>All products</h2></div><button className="catalog-refresh" onClick={loadProducts} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></div>
            {products.length === 0 ? <p className="catalog-empty">No products found. Add your first product above.</p> : products.map((product) => (
              <article className={`catalog-product ${product.active ? "" : "is-archived"}`} key={product._id}>
                <div className="catalog-product-image">{product.image ? <img src={product.image} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : <span>NO IMAGE</span>}</div>
                <div className="catalog-product-info"><strong>{product.name}</strong><span>{[product.brand, product.category].filter(Boolean).join(" · ")} · {money(product.price)} · Stock: {product.stock}</span><small>{product.active ? "Visible in store" : "Hidden from store"}</small></div>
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
