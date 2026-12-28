
import Admin from "./Admin";
import TrackOrder from "./TrackOrder";
import AdminProducts from "./AdminProducts";
import SellerApply from "./SellerApply";
import SellerPortal from "./SellerPortal";
import ProductDetail from "./ProductDetail";
import { getProductImage } from "./productImages";
import { addCartItem, normalizeCartItems, updateCartQuantity } from "./cart";
import { getAvailableBrands, normalizeBrand } from "./brandFilters";
import { useEffect, useState } from "react";
import "./App.css";
const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://localhost:5000"
    : "https://karma-store-api-9z8m.onrender.com")
).replace(/\/+$/, "");

const API_URL = `${API_BASE_URL}/api/v1/products`;
const ORDERS_URL = `${API_BASE_URL}/api/v1/orders`;
const CART_KEY = "karvioCart";
const RAZORPAY_ATTEMPT_STORAGE_KEY = "karvioRazorpayCheckoutAttempt";

function getRazorpayAttemptKey(payload) {
  const fingerprint = JSON.stringify(payload);
  try {
    const saved = JSON.parse(sessionStorage.getItem(RAZORPAY_ATTEMPT_STORAGE_KEY) || "null");
    if (saved?.fingerprint === fingerprint && typeof saved.key === "string" && saved.key) {
      return saved.key;
    }
  } catch {
    // A fresh key is generated if browser storage is unavailable or corrupted.
  }
  const key = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `karvio-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    sessionStorage.setItem(RAZORPAY_ATTEMPT_STORAGE_KEY, JSON.stringify({ fingerprint, key }));
  } catch {
    // The current request still has a stable key for this page lifetime.
  }
  return key;
}

function clearRazorpayAttemptKey() {
  try {
    sessionStorage.removeItem(RAZORPAY_ATTEMPT_STORAGE_KEY);
  } catch {
    // Ignore unavailable browser storage.
  }
}

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout]');
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => reject(new Error("Razorpay checkout could not be loaded.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.razorpayCheckout = "true";
    script.onload = () => window.Razorpay ? resolve(true) : reject(new Error("Razorpay checkout is unavailable."));
    script.onerror = () => reject(new Error("Razorpay checkout could not be loaded. Please try again."));
    document.body.appendChild(script);
  });
}

function getProductFallbackImage(category = "") {
  const value = String(category).toLowerCase();
  if (value.includes("elect")) return "/images/electronics-product.svg";
  if (value.includes("home") || value.includes("kitchen")) return "/images/home-product.svg";
  if (value.includes("beauty")) return "/images/beauty-product.svg";
  if (value.includes("sport") || value.includes("fitness")) return "/images/sports-product.svg";
  return "/images/fashion-product.svg";
}

const marketplaceCategories = [
  { name: "Fashion", icon: "👕", detail: "Clothing, shoes & accessories", matches: ["fashion", "women's fashion", "men's fashion", "t-shirts", "shirts", "jeans", "hoodies", "sweatshirts", "trousers", "shoes", "accessories", "watches", "bags"] },
  { name: "Electronics", icon: "🎧", detail: "Mobiles, audio & gadgets", matches: ["electronics", "mobiles", "audio", "computers", "accessories"] },
  { name: "Home & Kitchen", icon: "🏠", detail: "Home, decor & appliances", matches: ["home & kitchen", "home", "kitchen", "furniture", "appliances", "decor"] },
  { name: "Beauty", icon: "✨", detail: "Skincare & personal care", matches: ["beauty", "skincare", "makeup", "personal care"] },
  { name: "Sports", icon: "🏃", detail: "Fitness & outdoor gear", matches: ["sports", "fitness", "outdoor"] },
  { name: "Toys & Baby", icon: "🧸", detail: "Toys, baby & learning", matches: ["toys & baby", "toys", "baby", "kids"] },
  { name: "Books", icon: "📚", detail: "Books & stationery", matches: ["books", "stationery"] },
  { name: "Grocery", icon: "🛒", detail: "Daily essentials", matches: ["grocery", "groceries", "daily essentials"] },
];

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

function StoreApp() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSizes, setSelectedSizes] = useState({});
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("featured");
  const [selectedBrand, setSelectedBrand] = useState("All");
  const [brandDirectory, setBrandDirectory] = useState([]);
  const [maxPrice, setMaxPrice] = useState(50000);
  const [minRating, setMinRating] = useState(0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Load saved cart during initial state setup
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("karvioWishlist") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });

  const [cart, setCart] = useState(() => {
    try {
      const savedCart = localStorage.getItem(CART_KEY);

      if (!savedCart) return [];

      const parsedCart = JSON.parse(savedCart);
      return normalizeCartItems(parsedCart);
    } catch (err) {
      console.error("Saved cart load nahi hua:", err);
      return [];
    }
  });

  const [cartOpen, setCartOpen] = useState(() => new URLSearchParams(window.location.search).get("cart") === "open");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cod");

  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
  });

  // Load products from backend
  useEffect(() => {
    let cancelled = false;

    async function fetchProducts() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(API_URL);

        if (!response.ok) {
          throw new Error(`Server error: ${response.status}`);
        }

        const result = await response.json().catch(() => {
          throw new Error("Backend ne valid JSON response nahi diya.");
        });

        const productList = Array.isArray(result)
          ? result
          : Array.isArray(result.products)
            ? result.products
            : Array.isArray(result.data)
              ? result.data
              : Array.isArray(result.data?.products)
                ? result.data.products
                : [];

        if (!cancelled) {
          setProducts(
            productList.filter((product) => product.active !== false)
          );
        }
      } catch (err) {
        console.error("Products load error:", err);

        if (!cancelled) {
          setError(
            "Products load nahi ho rahe. Production par VITE_API_URL mein deployed backend URL set karein; local development par backend aur MongoDB start karein."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem("karvioWishlist", JSON.stringify(wishlist)); }
    catch (err) { console.error("Wishlist save nahi hui:", err); }
  }, [wishlist]);

  // Save cart to browser storage
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (err) {
      console.error("Cart save nahi hua:", err);
    }
  }, [cart]);

  useEffect(() => {
    let cancelled = false;
    async function fetchBrandDirectory() {
      try {
        const response = await fetch(`${API_URL}/brands`);
        if (!response.ok) return;
        const result = await response.json();
        const names = Array.isArray(result.brands)
          ? result.brands.map((brand) => String(brand.name || "").trim()).filter(Boolean)
          : [];
        if (!cancelled) setBrandDirectory(names);
      } catch (err) {
        // Product-derived brands remain available as a graceful fallback.
        console.warn("Brand directory unavailable; using catalogue brands.", err);
      }
    }
    fetchBrandDirectory();
    return () => { cancelled = true; };
  }, []);

  const wishlistCount = wishlist.length;
  const availableBrands = getAvailableBrands(brandDirectory, products);

  function toggleWishlist(product) {
    const id = String(product._id || product.slug);
    setWishlist((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  }

  const cartCount = cart.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  );

  const cartTotal = cart.reduce(
    (total, item) =>
      total + Number(item.price || 0) * Number(item.quantity || 0),
    0
  );

  const shippingFee = cartTotal >= 1999 || cartTotal === 0 ? 0 : 99;
  const filteredProducts = products
    .filter((product) => {
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch = !query || [product.name, product.brand, product.category, product.description]
        .some((value) => String(value || "").toLowerCase().includes(query));
      const matchesBrand = selectedBrand === "All" || normalizeBrand(product.brand) === normalizeBrand(selectedBrand);
      const matchesPrice = Number(product.price || 0) <= maxPrice;
      const ratingData = getProductRating(product);
      const matchesRating = minRating === 0 || (ratingData && ratingData.value >= minRating);
      const matchesStock = !inStockOnly || Number(product.stock) > 0;
      const selectedMarketCategory = marketplaceCategories.find((category) => category.name === selectedCategory);
      const matchesCategory = selectedCategory === "All" || (selectedMarketCategory ? selectedMarketCategory.matches.includes(String(product.category || "").toLowerCase()) || selectedMarketCategory.name.toLowerCase() === String(product.category || "").toLowerCase() : product.category === selectedCategory);
      const matchesWishlist = !showWishlistOnly || wishlist.includes(String(product._id || product.slug));
      return matchesSearch && matchesCategory && matchesBrand && matchesWishlist && matchesPrice && matchesRating && matchesStock;
    })
    .sort((a, b) => {
      if (sortBy === "price-low") return Number(a.price) - Number(b.price);
      if (sortBy === "price-high") return Number(b.price) - Number(a.price);
      if (sortBy === "name") return String(a.name).localeCompare(String(b.name));
      return 0;
    });
  const grandTotal = cartTotal + shippingFee;

  function addToCart(product) {
    const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ["One Size"];
    const size = selectedSizes[product._id] || sizes[0];
    const outcome = addCartItem(cart, { ...product, image: getProductImage(product) }, size, 1);
    if (!outcome.added) {
      const message = outcome.reason === "out-of-stock"
        ? "Yeh product abhi out of stock hai."
        : outcome.reason === "stock-limit"
          ? "Stock mein isse zyada quantity available nahi hai."
          : "Product cart mein add nahi ho saka.";
      alert(message);
      return;
    }
    setCart(outcome.items);
    setCartOpen(true);
  }

  function changeQuantity(item, change) {
    setCart((currentCart) => updateCartQuantity(currentCart, item.key, change));
  }

  function removeFromCart(key) {
    setCart((currentCart) =>
      currentCart.filter((item) => item.key !== key)
    );
  }

  function updateCustomer(field, value) {
    setCustomer((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function placeOrder(event) {
    event.preventDefault();

    if (cart.length === 0) {
      setOrderMessage("Aapka cart khaali hai.");
      return;
    }

    setPlacingOrder(true);
    setOrderMessage("");

    try {
      const checkoutPayload = {
        customerName: customer.name.trim(),
        phone: customer.phone.trim(),
        shippingAddress: customer.address.trim(),
        city: customer.city.trim(),
        state: customer.state.trim(),
        pincode: customer.pincode.trim(),
        items: cart.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          size: item.size,
        })),
      };

      if (paymentMethod === "razorpay") {
        await loadRazorpayCheckout();
        const idempotencyKey = getRazorpayAttemptKey(checkoutPayload);
        const createResponse = await fetch(`${API_BASE_URL}/api/v1/payments/razorpay/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
          body: JSON.stringify(checkoutPayload),
        });
        const created = await createResponse.json().catch(() => ({ success: false, message: "Backend ne valid JSON response nahi diya." }));
        if (!createResponse.ok || !created.success || !created.payment) {
          // Rotate only after the API confirms the prior attempt is terminal.
          // Ambiguous failures must retain the idempotency key.
          if (created.code === "CHECKOUT_ATTEMPT_NOT_PAYABLE") {
            clearRazorpayAttemptKey();
          }
          throw new Error(created.message || "Online payment start nahi ho saka.");
        }

        const options = {
          key: created.payment.keyId,
          amount: created.payment.amount,
          currency: created.payment.currency,
          name: "KARVIO",
          description: "Secure order payment",
          order_id: created.payment.orderId,
          prefill: { name: customer.name.trim(), contact: customer.phone.trim() },
          notes: { karvioOrderId: String(created.order?.id || "") },
          theme: { color: "#171717" },
          handler: async (paymentResponse) => {
            try {
              const verifyResponse = await fetch(`${API_BASE_URL}/api/v1/payments/razorpay/verify`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(paymentResponse),
              });
              const verified = await verifyResponse.json().catch(() => ({ success: false }));
              if (!verifyResponse.ok || !verified.success || verified.status !== "CAPTURED") {
                throw new Error(verified.message || "Payment confirmation is pending. Please do not pay again.");
              }
              const paidOrderId = String(verified.orderId || created.order?.id || "CONFIRMED");
              clearRazorpayAttemptKey();
              setCart([]);
              setCheckoutOpen(false);
              setCartOpen(false);
              localStorage.removeItem(CART_KEY);
              setCustomer({ name: "", phone: "", address: "", city: "", state: "", pincode: "" });
              alert(`Payment verified successfully!\nOrder ID: ${paidOrderId}\nTotal: ₹${Number(created.order?.total ?? grandTotal).toLocaleString("en-IN")}`);
            } catch (verificationError) {
              setOrderMessage(`Payment may have been received, but confirmation is pending. Do not retry payment. ${verificationError.message}`);
            } finally {
              setPlacingOrder(false);
            }
          },
          modal: {
            ondismiss: () => {
              setOrderMessage("Payment window closed. If money was deducted, do not retry; contact support with your payment reference.");
              setPlacingOrder(false);
            },
          },
        };
        const checkout = new window.Razorpay(options);
        checkout.on("payment.failed", (failure) => {
          // A failed payment attempt does not necessarily close the Razorpay order.
          // Keep the same idempotency key so checkout can safely retry that order.
          setOrderMessage(failure?.error?.description || "Payment failed. If money was deducted, wait for verification before retrying.");
          setPlacingOrder(false);
        });
        checkout.open();
        return;
      }

      const response = await fetch(ORDERS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkoutPayload),
      });
      const result = await response.json().catch(() => ({
        success: false,
        message: "Backend ne valid JSON response nahi diya.",
      }));
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Order place nahi ho saka.");
      }

      const order = result.order || {};
      const orderId = String(order.id || order._id || "CONFIRMED");
      const finalAmount = Number(order.total ?? grandTotal);
      setCart([]);
      setCheckoutOpen(false);
      setCartOpen(false);
      localStorage.removeItem(CART_KEY);
      alert(
        `Order successfully placed!\nOrder ID: ${orderId}\nTotal: ₹${finalAmount.toLocaleString("en-IN")}\nPayment: Cash on Delivery`
      );
      setCustomer({ name: "", phone: "", address: "", city: "", state: "", pincode: "" });
    } catch (err) {
      console.error("Order error:", err);
      setOrderMessage(
        err.message || "Server se connection nahi ho raha."
      );
    } finally {
      setPlacingOrder(false);
    }
  }

  return (
    <div className="store">
      <div className="announcement">
        <span>BIG SAVINGS, BETTER FINDS</span>
        <span>Free delivery on orders above ₹1,999</span>
        <a href="/track">Track your order ↗</a>
      </div>

      <header className="navbar">
        <a className="logo" href="#home" aria-label="KARVIO home">
          <span className="brand-symbol" aria-hidden="true"><svg viewBox="0 0 40 40" focusable="false"><path d="M8 6h7v12L27 6h9L22 20l14 14H26L15 23v11H8z" fill="currentColor"/><path d="M29 28h7v6h-7z" fill="#ff7a1a"/></svg></span>
          <span className="brand-word">KARVIO<span className="logo-dot">.</span><small>DISCOVER MORE. SHOP BETTER.</small></span>
        </a>
        <label className="header-search">
          <span className="sr-only">Search the KARVIO catalogue</span>
          <input type="search" value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search for products, brands and more" />
          <span aria-hidden="true">⌕</span>
        </label>
        <button
          className="mobile-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileMenuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">{mobileMenuOpen ? "×" : "☰"}</span>
          <span className="mobile-menu-label">{mobileMenuOpen ? "Close" : "Menu"}</span>
        </button>
        <nav id="primary-navigation" className={mobileMenuOpen ? "primary-nav is-open" : "primary-nav"}>
          <a href="#categories" onClick={() => setMobileMenuOpen(false)}>Categories</a>
          <a href="#products" onClick={() => setMobileMenuOpen(false)}>Deals</a>
          <a href="/sell" onClick={() => setMobileMenuOpen(false)}>Become a seller</a>
          <a href="/seller" onClick={() => setMobileMenuOpen(false)}>Seller login</a>
        </nav>
        <div className="nav-actions">
          <button className={showWishlistOnly ? "wishlist-button active" : "wishlist-button"} type="button" onClick={() => {
            setShowWishlistOnly((current) => !current);
            setSelectedCategory("All");
            setSearchTerm("");
            document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
          }} aria-label={`Wishlist has ${wishlistCount} saved products. Toggle wishlist view.`} aria-pressed={showWishlistOnly}>
            ♡ <span>Wishlist</span> <small>{wishlistCount}</small>
          </button>
          <button className="cart-button" type="button" onClick={() => setCartOpen(true)}>
            🛍 <span>Cart</span> ({cartCount})
          </button>
        </div>
      </header>

      <div className="category-ribbon" aria-label="Shop categories">
        <a href="#categories">All categories</a>
        {marketplaceCategories.slice(0, 6).map((category) => (
          <button key={category.name} type="button" onClick={() => {
            setSelectedCategory(category.name);
            document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
          }}>{category.name}</button>
        ))}
        <a href="/sell">Sell on KARVIO</a>
        <a href="/seller">Seller login</a>
      </div>

      <main>
        <section className="shopping-benefits" aria-label="Shopping benefits">
          <div><span>✓</span><strong>Easy shopping</strong><small>Simple checkout experience</small></div>
          <div><span>↗</span><strong>Great value</strong><small>Explore products across categories</small></div>
          <div><span>⌂</span><strong>Delivery updates</strong><small>Track your order online</small></div>
          <div><span>♡</span><strong>Seller marketplace</strong><small>Discover independent sellers</small></div>
        </section>

        <section className="hero" id="home">
          <div className="hero-content">
            <p className="eyebrow">WELCOME TO KARVIO</p>

            <h1>Discover More. Shop Better.</h1>

            <p>
              Shop fashion, electronics, home essentials and more—all in one place.
              Discover more with KARVIO.
            </p>

            <a className="shop-button" href="#products">
              SHOP COLLECTION →
            </a>
          </div>
        </section>

        <section className="promo-showcase" aria-label="KARVIO promotional collections">
          <div className="promo-heading"><p className="eyebrow">THE KARVIO EDIT</p><h2>Fresh Finds. Better Choices.</h2><p>Explore collections across everyday essentials and standout styles.</p></div>
          <div className="promo-grid">
            <button type="button" className="promo-card promo-fashion" onClick={() => { setSelectedCategory("Fashion"); setSelectedBrand("All"); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}><span>STYLE YOUR WAY</span><strong>Fashion Finds</strong><small>Explore the collection →</small></button>
            <button type="button" className="promo-card promo-tech" onClick={() => { setSelectedCategory("Electronics"); setSelectedBrand("All"); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}><span>SMARTER EVERYDAY</span><strong>Tech & Gadgets</strong><small>Explore the collection →</small></button>
            <button type="button" className="promo-card promo-home" onClick={() => { setSelectedCategory("Home & Kitchen"); setSelectedBrand("All"); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}><span>MAKE ROOM FOR MORE</span><strong>Home Essentials</strong><small>Explore the collection →</small></button>
          </div>
        </section>

        <section className="home-kitchen-discovery" aria-label="Home and kitchen collections">
          <div className="home-kitchen-heading">
            <div><p className="eyebrow">MAKE YOUR SPACE YOURS</p><h2>Home & Kitchen</h2><p>Explore useful finds for every corner of your home.</p></div>
            <button type="button" onClick={() => { setSelectedCategory("Home & Kitchen"); setSearchTerm(""); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>Shop Home & Kitchen →</button>
          </div>
          <div className="home-kitchen-tiles">
            {[
              { title: "Kitchen & Dining", subtitle: "Cookware, bottles & tableware", icon: "🍳", term: "kitchen" },
              { title: "Home Decor", subtitle: "Make every room feel special", icon: "🪴", term: "decor" },
              { title: "Storage & Organisation", subtitle: "Smart everyday organisation", icon: "🧺", term: "storage" },
              { title: "Furniture & Lighting", subtitle: "Comfort and finishing touches", icon: "💡", term: "furniture" },
            ].map((tile) => <button type="button" className="home-kitchen-tile" key={tile.title} onClick={() => { setSelectedCategory("Home & Kitchen"); setSearchTerm(tile.term); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>
              <span className="home-kitchen-icon" aria-hidden="true">{tile.icon}</span><strong>{tile.title}</strong><small>{tile.subtitle}</small><span className="home-kitchen-link">Explore →</span>
            </button>)}
          </div>
        </section>

        {products.some((product) => Number(product.stock) > 0 && Number(product.price) > 0 && Number(product.price) <= 299) && (
          <section className="budget-picks" aria-label="Budget friendly products">
            <div className="budget-picks-heading">
              <div><p className="eyebrow">SMART FINDS FOR EVERY BUDGET</p><h2>Shop products under ₹299</h2><p>Everyday picks from the products currently available in KARVIO.</p></div>
              <button type="button" onClick={() => { setSelectedCategory("All"); setMaxPrice(299); setSearchTerm(""); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>View all →</button>
            </div>
            <div className="budget-picks-grid">
              {products.filter((product) => Number(product.stock) > 0 && Number(product.price) > 0 && Number(product.price) <= 299).sort((a,b) => Number(a.price)-Number(b.price)).slice(0,4).map((product) => (
                <a className="budget-pick-card" key={product._id || product.slug} href={`/product/${encodeURIComponent(product.slug || product._id)}`}>
                  <img src={getProductImage(product)} alt={product.name} loading="lazy" decoding="async" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = getProductFallbackImage(product.category); }}/>
                  <span className="budget-pick-category">{product.category || "KARVIO find"}</span>
                  <strong>{product.name}</strong>
                  <span className="budget-pick-price">₹{Number(product.price).toLocaleString("en-IN")}</span>
                  <span className="budget-pick-cta">View product →</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <section className="products-section" id="products">
          <div className="section-heading">
            <div>
              <p className="eyebrow">ONE STORE. MANY DISCOVERIES.</p>
              <h2>Shop by Category</h2>
            </div>

            <span>Everything you need, in one place</span>
          </div>

          <div className="market-category-grid" id="categories">
            <button className={selectedCategory === "All" ? "market-category active" : "market-category"} onClick={() => setSelectedCategory("All")} type="button"><span>🛍️</span><strong>All Products</strong><small>Explore everything</small></button>
            {marketplaceCategories.map((category) => <button key={category.name} className={selectedCategory === category.name ? "market-category active" : "market-category"} onClick={() => setSelectedCategory(category.name)} type="button"><span>{category.icon}</span><strong>{category.name}</strong><small>{category.detail}</small></button>)}
          </div>

          {availableBrands.length > 0 && <section className="brand-discovery" aria-label="Shop by brand">
            <div className="brand-heading"><div><p className="eyebrow">BRANDS IN OUR CATALOGUE</p><h2>Shop by Brand</h2></div><span>Browse listed brands</span></div>
            <div className="brand-chip-list">
              <button type="button" className={selectedBrand === "All" ? "brand-chip active" : "brand-chip"} onClick={() => setSelectedBrand("All")}>All brands</button>
              {availableBrands.map((brand) => <button type="button" key={brand} className={selectedBrand === brand ? "brand-chip active" : "brand-chip"} onClick={() => setSelectedBrand(brand)}>{brand}</button>)}
            </div>
          </section>}

          <div className="section-heading marketplace-list-heading">
            <div><p className="eyebrow">FIND YOUR NEXT FAVOURITE</p><h2>Explore Products</h2></div>
            <span aria-live="polite" aria-atomic="true">Showing {filteredProducts.length} of {products.length} products</span>
          </div>

          <div className="marketplace-layout">
            <aside className="marketplace-sidebar" aria-label="Filter products">
              <div className="sidebar-heading"><strong>Filter by</strong><button type="button" onClick={() => { setSelectedCategory("All"); setSelectedBrand("All"); setMaxPrice(50000); setMinRating(0); setInStockOnly(false); setSearchTerm(""); }}>Clear all</button></div>
              <section className="sidebar-filter"><h3>Category</h3>
                <button className={selectedCategory === "All" ? "sidebar-choice active" : "sidebar-choice"} type="button" onClick={() => setSelectedCategory("All")}>All products <span>{products.length}</span></button>
                {marketplaceCategories.map((category) => { const count = products.filter((product) => category.matches.includes(String(product.category || "").toLowerCase()) || category.name.toLowerCase() === String(product.category || "").toLowerCase()).length; return <button key={category.name} className={selectedCategory === category.name ? "sidebar-choice active" : "sidebar-choice"} type="button" onClick={() => setSelectedCategory(category.name)}>{category.name}<span>{count}</span></button>; })}
              </section>
              <section className="sidebar-filter"><h3>Brand</h3>
                <button className={selectedBrand === "All" ? "sidebar-choice active" : "sidebar-choice"} type="button" onClick={() => setSelectedBrand("All")}>All brands</button>
                {availableBrands.map((brand) => <button key={brand} className={selectedBrand === brand ? "sidebar-choice active" : "sidebar-choice"} type="button" onClick={() => setSelectedBrand(brand)}>{brand}</button>)}
              </section>
              <section className="sidebar-filter"><h3>Price</h3><label className="price-filter-label">Up to ₹{maxPrice.toLocaleString("en-IN")}</label><input aria-label="Maximum price" type="range" min="100" max="50000" step="100" value={maxPrice} onChange={(event) => setMaxPrice(Number(event.target.value))}/><div className="price-range-labels"><span>₹100</span><span>₹50,000+</span></div></section>
              <section className="sidebar-filter"><h3>Customer Reviews</h3>{[4,3,2,1].map((rating) => <button key={rating} type="button" className={minRating === rating ? "sidebar-choice active" : "sidebar-choice"} onClick={() => setMinRating(minRating === rating ? 0 : rating)}><span className="sidebar-stars">{"★".repeat(rating)}{"☆".repeat(5-rating)}</span><span>& up</span></button>)}</section>
              <section className="sidebar-filter"><h3>Availability</h3><label className="sidebar-check"><input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)}/> In stock only</label></section>
            </aside>
            <div className="marketplace-results">
              <div className="listing-toolbar"><div><p className="listing-eyebrow">KARVIO MARKETPLACE</p><h2>Products</h2><span>Showing {filteredProducts.length} of {products.length} products</span></div><label className="sort-control"><span>Sort by:</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="featured">Featured</option><option value="price-low">Price: Low to High</option><option value="price-high">Price: High to Low</option><option value="name">Name: A to Z</option></select></label></div>
              <div className="shop-tools listing-search" role="search" aria-label="Find products"><label className="search-field"><span className="sr-only">Search products</span><input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search KARVIO products, brands and more..."/></label></div>
              {(searchTerm.trim() || selectedCategory !== "All" || selectedBrand !== "All" || maxPrice < 50000 || minRating > 0 || inStockOnly || showWishlistOnly) && (
                <div className="active-filter-bar" aria-label="Active filters">
                  <div className="active-filter-summary"><strong>Active filters</strong><span>{[searchTerm.trim(), selectedCategory !== "All", selectedBrand !== "All", maxPrice < 50000, minRating > 0, inStockOnly, showWishlistOnly].filter(Boolean).length} applied</span></div>
                  <div className="active-filter-chips">
                    {searchTerm.trim() && <button type="button" className="active-filter-chip" onClick={() => setSearchTerm("")}>Search: “{searchTerm.trim()}” <span aria-hidden="true">×</span></button>}
                    {selectedCategory !== "All" && <button type="button" className="active-filter-chip" onClick={() => setSelectedCategory("All")}>Category: {selectedCategory} <span aria-hidden="true">×</span></button>}
                    {selectedBrand !== "All" && <button type="button" className="active-filter-chip" onClick={() => setSelectedBrand("All")}>Brand: {selectedBrand} <span aria-hidden="true">×</span></button>}
                    {maxPrice < 50000 && <button type="button" className="active-filter-chip" onClick={() => setMaxPrice(50000)}>Up to ₹{maxPrice.toLocaleString("en-IN")} <span aria-hidden="true">×</span></button>}
                    {minRating > 0 && <button type="button" className="active-filter-chip" onClick={() => setMinRating(0)}>{minRating}+ stars <span aria-hidden="true">×</span></button>}
                    {inStockOnly && <button type="button" className="active-filter-chip" onClick={() => setInStockOnly(false)}>In stock <span aria-hidden="true">×</span></button>}
                    {showWishlistOnly && <button type="button" className="active-filter-chip" onClick={() => setShowWishlistOnly(false)}>Wishlist <span aria-hidden="true">×</span></button>}
                  </div>
                  <button type="button" className="active-filter-clear" onClick={() => { setSearchTerm(""); setSelectedCategory("All"); setSelectedBrand("All"); setMaxPrice(50000); setMinRating(0); setInStockOnly(false); setShowWishlistOnly(false); }}>Clear all filters</button>
                </div>
              )}
              {loading && <p className="load-message">Products load ho rahe hain...</p>}
              {!loading && error && <p className="load-message" role="alert">{error}</p>}
              {!loading && !error && products.length === 0 && <p className="load-message">Abhi koi product available nahi hai.</p>}
              {!loading && !error && products.length > 0 && filteredProducts.length === 0 && <p className="load-message">No products match your filters. Try changing the filters or clear all.</p>}
          {!loading && !error && filteredProducts.length > 0 && (
            <div className="product-grid">
              {filteredProducts.map((product) => {
                const sizes =
                  Array.isArray(product.sizes) &&
                  product.sizes.length > 0
                    ? product.sizes
                    : ["One Size"];

                return (
                  <article
                    className="product-card"
                    key={product._id || product.slug}
                  >
                    <div className="product-image">
                      <span className="product-stock-label">{Number(product.stock) <= 0 ? "Out of stock" : Number(product.stock) <= 5 ? `Only ${product.stock} left` : "Available now"}</span>
                      <button className="product-quick-view" type="button" onClick={() => setQuickViewProduct(product)}>Quick view</button>
                      <button className={wishlist.includes(String(product._id || product.slug)) ? "product-wishlist saved" : "product-wishlist"}
                        type="button" onClick={() => toggleWishlist(product)}
                        aria-label={wishlist.includes(String(product._id || product.slug)) ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
                        aria-pressed={wishlist.includes(String(product._id || product.slug))}>
                        {wishlist.includes(String(product._id || product.slug)) ? "♥" : "♡"}
                      </button>
                      <img
                        src={getProductImage(product)}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = getProductFallbackImage(product.category);
                        }}
                      />
                    </div>

                    {product.brand && <p className="product-brand">{product.brand}</p>}
                    <p className="product-category">
                      {product.category}
                    </p>
                    <ProductRating product={product} />

                    <h3><a className="product-title-link" href={`/product/${encodeURIComponent(product.slug || product._id)}`}>{product.name}</a></h3>
                    <a className="product-details-link" href={`/product/${encodeURIComponent(product.slug || product._id)}`}>View product details →</a>

                    <p className="product-description">{product.description}</p>
                    <p className="product-availability">
                      <span className="availability-dot" />
                      {Number(product.stock) > 0 ? "In stock and ready to order" : "Currently unavailable"}
                    </p>

                    <label
                      className="size-label"
                      htmlFor={`size-${product._id}`}
                    >
                      Select Option
                    </label>

                    <select
                      id={`size-${product._id}`}
                      className="size-select"
                      value={selectedSizes[product._id] || sizes[0]}
                      onChange={(event) =>
                        setSelectedSizes((current) => ({
                          ...current,
                          [product._id]: event.target.value,
                        }))
                      }
                    >
                      {sizes.map((size) => (
                        <option value={size} key={size}>
                          {size}
                        </option>
                      ))}
                    </select>

                    <div className="product-bottom">
                      <strong>
                        ₹{Number(product.price).toLocaleString("en-IN")}
                      </strong>

                      <button
                        type="button"
                        disabled={Number(product.stock) <= 0}
                        onClick={() => addToCart(product)}
                        aria-label={`Add ${product.name} to cart`}
                      >
                        {Number(product.stock) <= 0
                          ? "Out of Stock"
                          : "Add +"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
            </div>
          </div>
        </section>
      </main>

      <footer className="brand-footer">
        <div className="footer-brand-lockup">
          <a className="logo" href="#home" aria-label="KARVIO home">
            <span className="brand-symbol" aria-hidden="true"><svg viewBox="0 0 40 40" focusable="false"><path d="M8 6h7v12L27 6h9L22 20l14 14H26L15 23v11H8z" fill="currentColor"/><path d="M29 28h7v6h-7z" fill="#ff7a1a"/></svg></span>
            <span className="brand-word">KARVIO<span className="logo-dot">.</span><small>DISCOVER MORE. SHOP BETTER.</small></span>
          </a>
          <p>One destination for everyday discoveries—fashion, technology, home and more.</p>
        </div>
        <div className="footer-links"><strong>SHOP KARVIO</strong><a className="footer-track-link" href="#categories">Explore categories</a><a className="footer-track-link" href="/track">Track your order</a><a className="footer-track-link" href="/sell">Become a seller</a><a className="footer-track-link" href="/seller">Seller login</a></div>
        <div className="footer-signoff"><small>© {new Date().getFullYear()} KARVIO. All rights reserved.</small><span>Made for better everyday shopping.</span></div>
      </footer>

      {quickViewProduct && (
        <div className="quick-view-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuickViewProduct(null); }}>
          <section className="quick-view-panel" role="dialog" aria-modal="true" aria-labelledby="quick-view-title">
            <button className="quick-view-close" type="button" onClick={() => setQuickViewProduct(null)} aria-label="Close quick view">×</button>
            <img src={getProductImage(quickViewProduct)} alt={quickViewProduct.name} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = getProductFallbackImage(quickViewProduct.category); }} />
            <div className="quick-view-info">
              <p className="product-category">{quickViewProduct.category || "KARVIO MARKETPLACE"}</p>
              {quickViewProduct.brand && <p className="product-brand">{quickViewProduct.brand}</p>}
              <h2 id="quick-view-title">{quickViewProduct.name}</h2>
              <ProductRating product={quickViewProduct} />
              <strong className="quick-view-price">₹{Number(quickViewProduct.price || 0).toLocaleString("en-IN")}</strong>
              <p>{quickViewProduct.description || "Product details are available on the product page."}</p>
              <p className={Number(quickViewProduct.stock) > 0 ? "quick-view-stock" : "quick-view-stock unavailable"}>{Number(quickViewProduct.stock) > 0 ? `${quickViewProduct.stock} in stock` : "Currently out of stock"}</p>
              <div className="quick-view-actions">
                <button type="button" disabled={Number(quickViewProduct.stock) <= 0} onClick={() => { addToCart(quickViewProduct); setQuickViewProduct(null); }}>Add to cart</button>
                <a href={"/product/" + encodeURIComponent(quickViewProduct.slug || quickViewProduct._id)}>Full details →</a>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Shopping cart modal */}
      {cartOpen && (
        <div className="cart-backdrop">
          <section
            className="cart-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-title"
          >
            <div className="cart-header">
              <h2 id="cart-title">Your Shopping Cart</h2>

              <button
                className="cart-close"
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
              >
                ✕
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="cart-empty">
                <p>Your cart is empty.</p>

                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                >
                  Continue Shopping
                </button>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cart.map((item) => (
                    <article
                      className="cart-item"
                      key={item.key}
                    >
                      <img
                        src={(() => {
                          const linkedProduct = products.find((product) => String(product._id) === String(item.productId));
                          if (linkedProduct) return getProductImage(linkedProduct);
                          return item.image && !/placehold\.co|placeholder\.com/i.test(item.image)
                            ? item.image
                            : getProductFallbackImage("");
                        })()}
                        alt={item.name}
                      />

                      <div className="cart-item-info">
                        <h3>{item.name}</h3>

                        <p>Size: {item.size}</p>

                        <strong>
                          ₹
                          {(item.price * item.quantity).toLocaleString(
                            "en-IN"
                          )}
                        </strong>

                        <div className="quantity-controls">
                          <button
                            type="button"
                            onClick={() => changeQuantity(item, -1)}
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>

                          <span>{item.quantity}</span>

                          <button
                            type="button"
                            disabled={item.quantity >= item.stock}
                            onClick={() => changeQuantity(item, 1)}
                            aria-label="Increase quantity"
                          >
                            +
                          </button>

                          <button
                            className="remove-button"
                            type="button"
                            onClick={() => removeFromCart(item.key)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="cart-summary">
                  <div>
                    <span>Subtotal</span>
                    <strong>
                      ₹{cartTotal.toLocaleString("en-IN")}
                    </strong>
                  </div>

                  <p>
                    Shipping aur final total checkout par calculate honge.
                  </p>

                  <button
                    className="continue-button"
                    type="button"
                    disabled={cart.length === 0}
                    onClick={() => {
                      setOrderMessage("");
                      setCartOpen(false);
                      setCheckoutOpen(true);
                    }}
                  >
                    Proceed to Checkout
                  </button>

                  <button
                    className="continue-button"
                    type="button"
                    onClick={() => setCartOpen(false)}
                  >
                    Continue Shopping
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Checkout modal - separate from the cart modal */}
      {checkoutOpen && (
        <div className="cart-backdrop">
          <section
            className="checkout-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
          >
            <div className="cart-header">
              <h2 id="checkout-title">Checkout</h2>

              <button
                className="cart-close"
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Close checkout"
              >
                ✕
              </button>
            </div>

            <form className="checkout-form" onSubmit={placeOrder}>
              <label htmlFor="customer-name">Full Name</label>

              <input
                id="customer-name"
                type="text"
                autoComplete="name"
                value={customer.name}
                onChange={(event) =>
                  updateCustomer("name", event.target.value)
                }
                required
              />

              <label htmlFor="customer-phone">Mobile Number</label>

              <input
                id="customer-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                pattern="[6-9][0-9]{9}"
                maxLength={10}
                placeholder="10-digit mobile number"
                value={customer.phone}
                onChange={(event) =>
                  updateCustomer("phone", event.target.value)
                }
                required
              />

              <label htmlFor="customer-address">
                Full Delivery Address
              </label>

              <textarea
                id="customer-address"
                autoComplete="street-address"
                rows={3}
                value={customer.address}
                onChange={(event) =>
                  updateCustomer("address", event.target.value)
                }
                required
              />

              <div className="checkout-two-columns">
                <div>
                  <label htmlFor="customer-city">City</label>

                  <input
                    id="customer-city"
                    autoComplete="address-level2"
                    value={customer.city}
                    onChange={(event) =>
                      updateCustomer("city", event.target.value)
                    }
                    required
                  />
                </div>

                <div>
                  <label htmlFor="customer-state">State</label>

                  <input
                    id="customer-state"
                    autoComplete="address-level1"
                    value={customer.state}
                    onChange={(event) =>
                      updateCustomer("state", event.target.value)
                    }
                    required
                  />
                </div>
              </div>

              <label htmlFor="customer-pincode">PIN Code</label>

              <input
                id="customer-pincode"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={customer.pincode}
                onChange={(event) =>
                  updateCustomer("pincode", event.target.value)
                }
                required
              />

              <div className="checkout-total">
                <div>
                  <span>Subtotal</span>
                  <strong>
                    ₹{cartTotal.toLocaleString("en-IN")}
                  </strong>
                </div>

                <div>
                  <span>Shipping</span>
                  <strong>
                    {shippingFee === 0
                      ? "Free"
                      : `₹${shippingFee.toLocaleString("en-IN")}`}
                  </strong>
                </div>

                <div className="checkout-grand-total">
                  <span>Total to Pay</span>
                  <strong>
                    ₹{grandTotal.toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>

              <fieldset className="payment-methods">
                <legend>Choose Payment Method</legend>
                <label className="payment-method-option">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="cod"
                    checked={paymentMethod === "cod"}
                    onChange={() => setPaymentMethod("cod")}
                  />
                  <span><strong>Cash on Delivery</strong><small>Pay when your order arrives</small></span>
                </label>
                <label className="payment-method-option">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="razorpay"
                    checked={paymentMethod === "razorpay"}
                    onChange={() => setPaymentMethod("razorpay")}
                  />
                  <span><strong>Pay Online with Razorpay</strong><small>UPI, cards and supported payment methods · Test mode</small></span>
                </label>
              </fieldset>

              {orderMessage && (
                <p className="order-error" role="alert">
                  {orderMessage}
                </p>
              )}

              <button
                className="place-order-button"
                type="submit"
                disabled={placingOrder || cart.length === 0}
              >
                {placingOrder ? "Processing..." : paymentMethod === "razorpay" ? "Continue to Secure Payment" : "Place COD Order"}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function App() {
  const path = window.location.pathname.replace(/\/+$/, "");

  if (path.startsWith("/product/")) {
    return <ProductDetail />;
  }

  if (path === "/admin") {
    return <Admin />;
  }

  if (path === "/track") {
    return <TrackOrder />;
  }

  if (path === "/sell") {
    return <SellerApply />;
  }

  if (path === "/seller") {
    return <SellerPortal />;
  }

  if (path === "/admin/products") {
    return <AdminProducts />;
  }

  return <StoreApp />;
}

export default App;
