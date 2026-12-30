import { useEffect, useMemo, useState } from "react";
import { getProductImage } from "./productImages";
const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000" : "https://karma-store-api-9z8m.onrender.com")).replace(/\/+$/, "");
const CATEGORIES = ["All", "IT & Office", "Electronics", "Mobile Phones", "Laptops", "Stationery", "Housekeeping & Cleaning", "Packaging", "Office Furniture", "Industrial Safety", "Corporate Gifting"];

export default function CompanyBuyer() {
  const [products, setProducts] = useState([]);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        setLoading(true);
        setError("");
        const response = await fetch(API_BASE + "/api/v1/products", { signal: controller.signal });
        if (!response.ok) throw new Error("Business catalogue is temporarily unavailable.");
        const result = await response.json();
        const rows = Array.isArray(result) ? result : Array.isArray(result.products) ? result.products : Array.isArray(result.data) ? result.data : [];
        setProducts(rows.filter((item) => item.active !== false && item.wholesaleEnabled === true));
      } catch (err) {
        if (err.name !== "AbortError") setError(err.message || "Unable to load business products.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, []);

  const filtered = useMemo(() => products.filter((item) => {
    const matchesCategory = category === "All" || String(item.category || "").toLowerCase().includes(category.toLowerCase());
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [item.name, item.brand, item.category, item.description].some((value) => String(value || "").toLowerCase().includes(term));
    return matchesCategory && matchesSearch;
  }), [products, category, search]);

  return <main style={{ minHeight: "100vh", background: "#f6f7f9", color: "#172033", fontFamily: "inherit" }}>
    <header style={{ padding: "16px clamp(20px,6vw,80px)", background: "#172033", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
      <a href="/" style={{ color: "inherit", textDecoration: "none", fontWeight: 800, letterSpacing: 1 }}>KARVIO <span style={{ color: "#ff9b54" }}>BUSINESS</span></a>
      <a href="/" style={{ color: "#fff" }}>Shop all products</a>
    </header>
    <section style={{ padding: "54px clamp(20px,8vw,110px)", background: "linear-gradient(120deg,#172033,#263d58)", color: "#fff" }}>
      <p style={{ color: "#ffb477", textTransform: "uppercase", letterSpacing: 2, fontSize: 12, fontWeight: 700 }}>B2B procurement</p>
      <h1 style={{ maxWidth: 720, fontSize: "clamp(32px,5vw,54px)", lineHeight: 1.08, margin: "12px 0" }}>Business supplies, sourced for your team.</h1>
      <p style={{ maxWidth: 650, color: "#d9e2ed", lineHeight: 1.7 }}>Explore bulk-enabled office, IT, facility and corporate supply listings. Open a product to send a quotation request with your required quantity.</p>
      <a href="#business-catalogue" style={{ display: "inline-block", marginTop: 14, padding: "13px 20px", background: "#ff9b54", color: "#172033", textDecoration: "none", fontWeight: 800, borderRadius: 6 }}>Explore business catalogue</a>
    </section>
    <section style={{ padding: "30px clamp(20px,6vw,80px)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
        {[["Bulk pricing","Wholesale price shown where configured"],["Quantity-led requests","MOQ is displayed on each listing"],["Quotation workflow","Submit requests from product details"],["GST details","HSN and GST fields shown when supplied"]].map(([heading,body]) => <article key={heading} style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: 10, padding: 17 }}><strong>{heading}</strong><p style={{ color: "#667085", fontSize: 13, lineHeight: 1.5, marginBottom: 0 }}>{body}</p></article>)}
      </div>
    </section>
    <section id="business-catalogue" style={{ padding: "10px clamp(20px,6vw,80px) 70px" }}>
      <h2 style={{ fontSize: 28, marginBottom: 8 }}>Business catalogue</h2>
      <p style={{ color: "#667085", marginTop: 0 }}>Only listings marked for wholesale are shown here. Prices are indicative; confirm supplier stock, final price, GST and delivery terms before placing a purchase order.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "18px 0" }}>
        <input aria-label="Search business products" placeholder="Search products or brands" value={search} onChange={(event) => setSearch(event.target.value)} style={{ flex: "1 1 220px", padding: 12, border: "1px solid #cfd6df", borderRadius: 7 }} />
        <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)} style={{ flex: "1 1 190px", padding: 12, border: "1px solid #cfd6df", borderRadius: 7, background: "#fff" }}>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
      </div>
      {loading && <p role="status">Loading business catalogue…</p>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {!loading && !error && filtered.length === 0 && <p style={{ padding: 24, background: "#fff", borderRadius: 8 }}>No wholesale-enabled products match this filter yet. Check another category or return later.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 18 }}>
        {filtered.map((item) => <article key={item._id || item.slug} style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: 10, overflow: "hidden" }}>
          <img src={getProductImage(item)} alt={item.name} loading="lazy" style={{ width: "100%", height: 175, objectFit: "cover", background: "#edf0f3" }} />
          <div style={{ padding: 15 }}>
            <small style={{ color: "#667085" }}>{item.category || "Business supplies"}</small>
            <h3 style={{ fontSize: 16, margin: "7px 0" }}>{item.name}</h3>
            {item.wholesalePrice !== null && item.wholesalePrice !== undefined && item.wholesalePrice !== "" ? <p style={{ fontWeight: 800, margin: "8px 0" }}>₹{Number(item.wholesalePrice).toLocaleString("en-IN")} <small style={{ color: "#667085", fontWeight: 400 }}>per unit (indicative)</small></p> : <p style={{ fontWeight: 700, margin: "8px 0", color: "#b54708" }}>Price on request</p>}
            <p style={{ color: "#667085", fontSize: 12 }}>Minimum order: {Math.max(1, Number(item.minimumOrderQuantity) || 1)} units</p>
            <p style={{ color: Number(item.stock) > 0 ? "#067647" : "#b54708", fontSize: 12, fontWeight: 700 }}>{Number(item.stock) > 0 ? `Seller stock reported: ${Number(item.stock)} units` : "Supplier stock confirmation required"}</p>
            <a href={"/product/" + encodeURIComponent(item.slug || item._id)} style={{ display: "block", textAlign: "center", padding: 11, background: "#172033", color: "#fff", textDecoration: "none", borderRadius: 6, fontWeight: 700 }}>View details & request quote</a>
          </div>
        </article>)}
      </div>
      <p style={{ color: "#667085", fontSize: 12, marginTop: 22 }}>Prices, availability, tax treatment, certifications and delivery terms must be confirmed by the seller before purchase. Listings with zero stock are not available for checkout.</p>
    </section>
  </main>;
}
