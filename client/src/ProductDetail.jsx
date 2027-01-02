import { useCallback, useEffect, useRef, useState } from "react";
import "./ProductDetail.css";
import { getProductImage } from "./productImages";
import { getAvailableStock, getProductDetailSelection, hasAvailableStock, parseProductList } from "./productDetailUtils";
import { addCartItem, normalizeCartItems } from "./cart";
import RequestQuote from "./RequestQuote";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");
const PRODUCTS_URL = `${API_BASE_URL}/api/v1/products`;
const CART_KEY = "karvioCart";

function fallbackImage(category = "") {
  const value = String(category).toLowerCase();
  if (value.includes("elect")) return "/images/electronics-product.svg";
  if (value.includes("home") || value.includes("kitchen")) return "/images/home-product.svg";
  if (value.includes("beauty")) return "/images/beauty-product.svg";
  if (value.includes("sport") || value.includes("fitness")) return "/images/sports-product.svg";
  return "/images/fashion-product.svg";
}

function getProductRating(product) {
  const rawRating = product.averageRating ?? product.rating?.average ?? product.rating;
  const rating = Number(typeof rawRating === "object" ? rawRating?.value : rawRating);
  const count = Number(product.numReviews ?? product.reviewCount ?? product.rating?.count ?? 0);
  return Number.isFinite(rating) && rating > 0 && count > 0 ? { value: Math.min(5, rating), count } : null;
}

function ProductRating({ product }) {
  const rating = getProductRating(product);
  if (!rating) return <p className="product-rating-empty">☆ No ratings yet</p>;
  const rounded = Math.round(rating.value);
  return <div className="product-rating" aria-label={"Rated " + rating.value.toFixed(1) + " out of 5 from " + rating.count + " reviews"}>
    <span className="product-rating-stars" aria-hidden="true">{Array.from({ length: 5 }, (_, index) => index < rounded ? "★" : "☆").join("")}</span>
    <strong>{rating.value.toFixed(1)}</strong>
    <span>({rating.count.toLocaleString("en-IN")} reviews)</span>
  </div>;
}

function ProductDetail() {
  const slug = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).pop() || "");
  const [loadedProduct, setLoadedProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState("");
  const [selectedImage, setSelectedImage] = useState("");
  const [zoomState, setZoomState] = useState({ slug: "", open: false });
  const zoomOpen = zoomState.slug === slug && zoomState.open;
  const setZoomOpen = useCallback((open) => setZoomState({ slug, open }), [slug]);
  const zoomTriggerRef = useRef(null);
  const zoomDialogRef = useRef(null);

  useEffect(() => {
    if (!zoomOpen) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    const triggerElement = zoomTriggerRef.current;
    document.body.style.overflow = "hidden";
    const closeButton = zoomDialogRef.current?.querySelector(".product-image-zoom-close");
    closeButton?.focus();

    function handleZoomKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setZoomOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = zoomDialogRef.current?.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) {
        event.preventDefault();
        zoomDialogRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleZoomKeyDown);
    return () => {
      window.removeEventListener("keydown", handleZoomKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      triggerElement?.focus();
    };
  }, [zoomOpen, setZoomOpen]);

  useEffect(() => {
    let cancelled = false;
    async function loadProduct() {
      try {
        const response = await fetch(PRODUCTS_URL);
        if (!response.ok) throw new Error(`Product service returned ${response.status}`);
        const result = await response.json();
        const list = parseProductList(result);
        const found = list.find((item) => String(item.slug || item._id) === slug || String(item._id) === slug);
        if (!found) throw new Error("This product is not available or may have been removed.");
        if (!cancelled) {
          const selection = getProductDetailSelection(found);
          setLoadedProduct(found);
          setSelectedSize(selection.selectedSize);
          setQuantity(selection.quantity);
          setSelectedImage(selection.selectedImage);
          setNotice("");
          setZoomOpen(false);
          setRelated(list.filter((item) => item._id !== found._id && item.category === found.category).slice(0, 4));
        }
      } catch (loadError) {
        if (!cancelled) setLoadError({ slug, message: loadError.message || "Unable to load this product." });
      }
    }
    loadProduct();
    return () => { cancelled = true; };
  }, [slug, setZoomOpen]);

  function addToCart(redirectToCart = false) {
    if (!product) return;
    const saved = (() => {
      try { return normalizeCartItems(JSON.parse(localStorage.getItem(CART_KEY) || "[]")); }
      catch { return []; }
    })();
    const outcome = addCartItem(saved, { ...product, image: getProductImage(product) }, selectedSize, quantity);
    if (!outcome.added) {
      setNotice(outcome.reason === "out-of-stock"
        ? "This product is currently out of stock."
        : outcome.reason === "stock-limit"
          ? `Only ${Number(product.stock)} item(s) are currently available.`
          : "This product could not be added to your cart.");
      return;
    }
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(outcome.items));
    } catch {
      setNotice("Your cart could not be saved. Please check browser storage and try again.");
      return;
    }
    setNotice(`${product.name} added to your cart.`);
    if (redirectToCart) window.location.assign("/?cart=open");
  }

  const product = loadedProduct && (String(loadedProduct.slug || loadedProduct._id) === slug || String(loadedProduct._id) === slug) ? loadedProduct : null;
  const error = loadError?.slug === slug ? loadError.message : "";
  const loading = !product && !error;

  const sizes = Array.isArray(product?.sizes) && product.sizes.length ? product.sizes : ["One Size"];
  const availableStock = getAvailableStock(product);
  const hasStock = hasAvailableStock(product);
  const productImages = product ? [...new Set([...(Array.isArray(product.images) ? product.images : []).map((entry) => typeof entry === "string" ? entry : entry?.url || entry?.src).filter((url) => typeof url === "string" && url.trim() && !/placehold\.co|placeholder\.com/i.test(url)), getProductImage(product)].filter(Boolean))] : [];
  const image = selectedImage || productImages[0] || getProductImage(product);

  return (
    <div className="product-detail-page">
      <div className="product-detail-topbar">
        <a className="product-detail-logo" href="/">KAR<span>V</span>IO<span className="product-detail-dot">.</span></a>
        <a className="product-detail-cart-link" href="/?cart=open">View cart →</a>
      </div>
      <main className="product-detail-shell">
        <nav className="product-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a><span>/</span><a href="/#products">Products</a><span>/</span><span>{product?.name || "Product details"}</span>
        </nav>
        {loading && <p className="product-detail-message">Loading product details…</p>}
        {!loading && error && <section className="product-detail-message product-detail-error" role="alert"><h1>Product unavailable</h1><p>{error}</p><a href="/">← Back to shopping</a></section>}
        {!loading && product && (
          <>
            <section className="product-detail-layout">
              <div className="product-detail-gallery">
                <div className="product-detail-main-image">
                  <button ref={zoomTriggerRef} className="product-detail-zoom-trigger" type="button" onClick={() => setZoomOpen(true)} aria-label="Zoom product image">
                    <img src={image} alt={product.name} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage(product.category); }} />
                  </button>
                  <span className="product-detail-zoom-hint">Click image to zoom</span>
                  {!hasStock && <span className="product-detail-out">Out of stock</span>}
                </div>
                {productImages.length > 1 && <div className="product-detail-thumbnails" aria-label="More product images">{productImages.map((photo, index) => <button type="button" key={photo} className={image === photo ? "active" : ""} onClick={() => setSelectedImage(photo)} aria-label={"Show product image " + (index + 1)} aria-pressed={image === photo}><img src={photo} alt="" loading="lazy" /></button>)}</div>}
              </div>
              <section className="product-detail-info">
                <p className="product-detail-category">{product.category || "KARVIO COLLECTION"}</p>
                {product.brand && <p className="product-detail-brand">{product.brand}</p>}
                <h1>{product.name}</h1>
                <ProductRating product={product} />
                <div className="product-detail-price">₹{Number(product.price || 0).toLocaleString("en-IN")}</div>
                {product.wholesaleEnabled && Number.isFinite(Number(product.wholesalePrice)) && product.wholesalePrice !== null && (
                  <div className="product-wholesale-offer" style={{ margin: "10px 0", padding: "12px 14px", border: "1px solid #c9ddf8", borderRadius: 10, background: "#f2f7ff" }}>
                    <strong>Business / bulk price: ₹{Number(product.wholesalePrice).toLocaleString("en-IN")} per unit</strong>
                    <p style={{ margin: "5px 0 0", fontSize: 13, color: "#526174" }}>Minimum order: {Number(product.minimumOrderQuantity || 1).toLocaleString("en-IN")} units. Contact the seller to confirm bulk availability and final quotation.</p>
                  </div>
                )}
                {product.wholesaleEnabled && <RequestQuote product={product} />}
                <p className={hasStock ? "product-detail-stock in-stock" : "product-detail-stock out-stock"}>
                  {hasStock ? `✓ In stock · ${product.stock} available` : "Currently out of stock"}
                </p>
                <p className="product-detail-description">{product.description || "Explore this product from the KARVIO marketplace."}</p>
                <div className="product-detail-divider" />
                <label className="product-detail-label" htmlFor="detail-size">Choose size / option</label>
                <select id="detail-size" className="product-detail-select" value={selectedSize} onChange={(event) => setSelectedSize(event.target.value)}>
                  {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
                <label className="product-detail-label" htmlFor="detail-quantity">Quantity</label>
                <div className="product-quantity-picker">
                  <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity">−</button>
                  <output id="detail-quantity">{quantity}</output>
                  <button type="button" onClick={() => setQuantity((value) => Math.min(availableStock || 1, value + 1))} aria-label="Increase quantity" disabled={!hasStock || quantity >= availableStock}>+</button>
                </div>
                <div className="product-detail-actions">
                  <button type="button" className="detail-add-button" disabled={!hasStock} onClick={() => addToCart(false)}>Add to cart</button>
                  <button type="button" className="detail-buy-button" disabled={!hasStock} onClick={() => addToCart(true)}>Buy now</button>
                </div>
                {notice && <p className="product-detail-notice" role="status">{notice}</p>}
                <div className="product-detail-promises">
                  <div><span>↗</span><p><strong>Delivery information</strong><small>Shipping is calculated at checkout. Free delivery above ₹1,999.</small></p></div>
                  <div><span>⌂</span><p><strong>Order updates</strong><small>Track your order from the KARVIO website.</small></p></div>
                  <div><span>♡</span><p><strong>Need help?</strong><small>Review product details before placing your order.</small></p></div>
                </div>
              </section>
            </section>
            <section className="product-detail-description-panel">
              <p className="product-detail-kicker">PRODUCT INFORMATION</p><h2>About this product</h2>
              <p>{product.description || "No additional description has been provided for this product yet."}</p>
              {(product.material || product.fit || (Array.isArray(product.features) && product.features.length > 0)) && (
                <section className="product-quality-specs" aria-label="Product quality and specifications">
                  <h3>Quality & specifications</h3>
                  {product.material && <p><strong>Material:</strong> {product.material}</p>}
                  {product.fit && <p><strong>Fit:</strong> {product.fit}</p>}
                  {Array.isArray(product.features) && product.features.length > 0 && (
                    <ul>{product.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
                  )}
                  {product.styleCode && <p><strong>Style code:</strong> {product.styleCode}</p>}
                  {product.sourceUrl && <a href={product.sourceUrl} target="_blank" rel="noreferrer">View brand product listing ↗</a>}
                </section>
              )}
              <dl><div><dt>Category</dt><dd>{product.category || "—"}</dd></div><div><dt>Brand</dt><dd>{product.brand || "Not specified"}</dd></div><div><dt>Availability</dt><dd>{hasStock ? "In stock" : "Out of stock"}</dd></div><div><dt>GST rate</dt><dd>{Number(product.gstRate || 0)}%</dd></div>{product.hsnCode && <div><dt>HSN code</dt><dd>{product.hsnCode}</dd></div>}</dl>
            </section>
            {related.length > 0 && <section className="related-products"><div className="related-heading"><div><p className="product-detail-kicker">MORE TO DISCOVER</p><h2>Similar products</h2></div><a href="/#products">View all products →</a></div><div className="related-product-grid">{related.map((item) => <a className="related-product-card" key={item._id} href={`/product/${encodeURIComponent(item.slug || item._id)}`}><img src={getProductImage(item)} alt={item.name} loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage(item.category); }} /><span>{item.category}</span><strong>{item.name}</strong><b>₹{Number(item.price || 0).toLocaleString("en-IN")}</b></a>)}</div></section>}
          </>
        )}
      </main>
      {zoomOpen && product && (
        <div ref={zoomDialogRef} className="product-image-zoom" role="dialog" aria-modal="true" aria-label={product.name + " image viewer"} tabIndex={-1} onMouseDown={(event) => { if (event.target === event.currentTarget) setZoomOpen(false); }}>
          <button type="button" className="product-image-zoom-close" onClick={() => setZoomOpen(false)} aria-label="Close image zoom">×</button>
          <img src={image} alt={product.name + " enlarged"} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage(product.category); }} />
          {productImages.length > 1 && <div className="product-image-zoom-controls"><button type="button" onClick={() => { const index = productImages.indexOf(image); setSelectedImage(productImages[(index - 1 + productImages.length) % productImages.length]); }}>Previous</button><span>{productImages.indexOf(image) + 1} / {productImages.length}</span><button type="button" onClick={() => { const index = productImages.indexOf(image); setSelectedImage(productImages[(index + 1) % productImages.length]); }}>Next</button></div>}
        </div>
      )}
      <footer className="product-detail-footer"><a href="/">KARVIO</a><span>Discover More. Shop Better.</span><a href="/track">Track your order</a></footer>
    </div>
  );
}

export default ProductDetail;
