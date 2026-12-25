
import Admin from "./Admin";
import TrackOrder from "./TrackOrder";
import AdminProducts from "./AdminProducts";
import SellerApply from "./SellerApply";
import SellerDashboard from "./SellerDashboard";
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

const marketplaceCategories = [
  { name: "Fashion", icon: "👕", detail: "Clothing, shoes & accessories", matches: ["fashion", "t-shirts", "shirts", "jeans", "hoodies", "shoes", "watches", "bags"] },
  { name: "Electronics", icon: "🎧", detail: "Mobiles, audio & gadgets", matches: ["electronics", "mobiles", "audio", "computers", "accessories"] },
  { name: "Home & Kitchen", icon: "🏠", detail: "Home, decor & appliances", matches: ["home & kitchen", "home", "kitchen", "furniture", "appliances", "decor"] },
  { name: "Beauty", icon: "✨", detail: "Skincare & personal care", matches: ["beauty", "skincare", "makeup", "personal care"] },
  { name: "Sports", icon: "🏃", detail: "Fitness & outdoor gear", matches: ["sports", "fitness", "outdoor"] },
  { name: "Toys & Baby", icon: "🧸", detail: "Toys, baby & learning", matches: ["toys & baby", "toys", "baby", "kids"] },
  { name: "Books", icon: "📚", detail: "Books & stationery", matches: ["books", "stationery"] },
  { name: "Grocery", icon: "🛒", detail: "Daily essentials", matches: ["grocery", "groceries", "daily essentials"] },
];

function StoreApp() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSizes, setSelectedSizes] = useState({});
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("featured");
  const [selectedBrand, setSelectedBrand] = useState("All");
  const [brandOptions, setBrandOptions] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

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
      return Array.isArray(parsedCart) ? parsedCart : [];
    } catch (err) {
      console.error("Saved cart load nahi hua:", err);
      return [];
    }
  });

  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");

  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
  });

  const [accountToken, setAccountToken] = useState(() => sessionStorage.getItem("karvioCustomerToken") || "");
  const [account, setAccount] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountMode, setAccountMode] = useState("login");
  const [accountForm, setAccountForm] = useState({ name: "", email: "", password: "" });
  const [accountMessage, setAccountMessage] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [myOrders, setMyOrders] = useState([]);
  const [productReviews, setProductReviews] = useState({ reviews: [], summary: { averageRating: 0, reviewCount: 0 } });
  const [reviewForm, setReviewForm] = useState({ rating: "5", title: "", comment: "", orderId: "" });
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length < 2) {
      setSearchSuggestions([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `${API_URL}/suggestions?q=${encodeURIComponent(query)}&limit=6`,
          { signal: controller.signal }
        );
        if (!response.ok) return;
        const result = await response.json();
        setSearchSuggestions(Array.isArray(result.suggestions) ? result.suggestions : []);
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Search suggestions load error:", err);
          setSearchSuggestions([]);
        }
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchTerm]);

  useEffect(() => {
    if (!accountToken) { setAccount(null); return; }
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/v1/customers/me`, { headers: { Authorization: `Bearer ${accountToken}` } })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Session expired");
        if (!cancelled) setAccount(result.customer);
      })
      .catch(() => {
        if (!cancelled) {
          sessionStorage.removeItem("karvioCustomerToken");
          setAccountToken("");
          setAccount(null);
        }
      });
    return () => { cancelled = true; };
  }, [accountToken]);

  useEffect(() => {
    if (!accountToken || !account) return;
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/v1/customers/me/orders`, { headers: { Authorization: `Bearer ${accountToken}` } })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Could not load orders");
        if (!cancelled) setMyOrders(Array.isArray(result.orders) ? result.orders : []);
      })
      .catch((error) => { if (!cancelled) setAccountMessage(error.message); });
    return () => { cancelled = true; };
  }, [accountToken, account]);

  useEffect(() => {
    if (!selectedProduct?._id) {
      setProductReviews({ reviews: [], summary: { averageRating: 0, reviewCount: 0 } });
      return;
    }

    // Clear previous-product data immediately while the new review request loads.
    setProductReviews({ reviews: [], summary: { averageRating: 0, reviewCount: 0 } });
    setReviewMessage("");
    setReviewForm({ rating: "5", title: "", comment: "", orderId: "" });

    let cancelled = false;
    fetch(`${API_BASE_URL}/api/v1/reviews/product/${encodeURIComponent(selectedProduct._id)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Could not load reviews");
        if (!cancelled) setProductReviews({
          reviews: Array.isArray(result.reviews) ? result.reviews : [],
          summary: result.summary || { averageRating: 0, reviewCount: 0 },
        });
      })
      .catch((error) => {
        if (!cancelled) setReviewMessage(error.message || "Reviews could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [selectedProduct?._id]);

  // Load the requested catalogue page from the backend.
  useEffect(() => {
    let cancelled = false;

    async function fetchProducts() {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({ page: String(page), limit: "24" });
        if (debouncedSearch) params.set("q", debouncedSearch);
        if (selectedBrand !== "All") params.set("brand", selectedBrand);
        if (minPrice !== "") params.set("minPrice", minPrice);
        if (maxPrice !== "") params.set("maxPrice", maxPrice);
        const sortMap = { featured: "newest", "price-low": "price-asc", "price-high": "price-desc", name: "name-asc" };
        params.set("sort", sortMap[sortBy] || "newest");
        if (selectedCategory !== "All") params.set("category", selectedCategory);
        const response = await fetch(`${API_URL}?${params.toString()}`);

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
          setProducts(productList.filter((product) => product.active !== false));
          setBrandOptions(Array.isArray(result.brands) ? result.brands : []);
          setPagination(result.pagination || null);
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
  }, [page, debouncedSearch, selectedCategory, selectedBrand, sortBy, minPrice, maxPrice]);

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

  const wishlistCount = wishlist.length;
  const availableBrands = brandOptions.length
    ? brandOptions
    : [...new Set(products.map((product) => String(product.brand || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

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
  const categories = ["All", ...new Set([...marketplaceCategories.map((category) => category.name), ...products.map((product) => product.category).filter(Boolean)])];
  const filteredProducts = products
    .filter((product) => {
      const selectedMarketCategory = marketplaceCategories.find((category) => category.name === selectedCategory);
      const matchesCategory = selectedCategory === "All" || (selectedMarketCategory ? selectedMarketCategory.matches.includes(String(product.category || "").toLowerCase()) || selectedMarketCategory.name.toLowerCase() === String(product.category || "").toLowerCase() : product.category === selectedCategory);
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch = Boolean(pagination) || !query || [product.name, product.brand, product.category, product.description]
        .some((value) => String(value || "").toLowerCase().includes(query));
      const matchesBrand = Boolean(pagination) || selectedBrand === "All" || String(product.brand || "").trim() === selectedBrand;
      const matchesWishlist = !showWishlistOnly || wishlist.includes(String(product._id || product.slug));
      return matchesCategory && matchesSearch && matchesBrand && matchesWishlist;
    })
    .sort((a, b) => {
      if (pagination || sortBy === "featured") return 0;
      if (sortBy === "price-low") return Number(a.price) - Number(b.price);
      if (sortBy === "price-high") return Number(b.price) - Number(a.price);
      if (sortBy === "name") return String(a.name).localeCompare(String(b.name));
      return 0;
    });
  const grandTotal = cartTotal + shippingFee;

  function addToCart(product) {
    const sizes =
      Array.isArray(product.sizes) && product.sizes.length > 0
        ? product.sizes
        : ["One Size"];

    const size = selectedSizes[product._id] || sizes[0];
    const stock = Number(product.stock || 0);
    const key = `${product._id}-${size}`;
    const existingItem = cart.find((item) => item.key === key);

    if (stock <= 0) {
      alert("Yeh product abhi out of stock hai.");
      return;
    }

    if (existingItem && existingItem.quantity >= stock) {
      alert("Stock mein isse zyada quantity available nahi hai.");
      return;
    }

    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.key === key);

      if (existing) {
        return currentCart.map((item) =>
          item.key === key
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [
        ...currentCart,
        {
          key,
          productId: product._id,
          name: product.name,
          price: Number(product.price),
          image: product.image || "",
          size,
          stock,
          quantity: 1,
        },
      ];
    });

    setCartOpen(true);
  }

  function changeQuantity(item, change) {
    const newQuantity = item.quantity + change;

    if (newQuantity <= 0) {
      setCart((currentCart) =>
        currentCart.filter((cartItem) => cartItem.key !== item.key)
      );
      return;
    }

    if (newQuantity > item.stock) {
      alert("Itna stock available nahi hai.");
      return;
    }

    setCart((currentCart) =>
      currentCart.map((cartItem) =>
        cartItem.key === item.key
          ? { ...cartItem, quantity: newQuantity }
          : cartItem
      )
    );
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

  async function submitAccount(event) {
    event.preventDefault();
    setAccountBusy(true);
    setAccountMessage("");
    try {
      const endpoint = accountMode === "register" ? "register" : "login";
      const response = await fetch(`${API_BASE_URL}/api/v1/customers/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(accountForm),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Account request failed");
      sessionStorage.setItem("karvioCustomerToken", result.accessToken);
      setAccountToken(result.accessToken);
      setAccount(result.customer);
      setAccountForm({ name: "", email: "", password: "" });
      setAccountMessage(result.notice || "You are signed in.");
      setMyOrders([]);
    } catch (error) {
      setAccountMessage(error.message || "Could not complete account request.");
    } finally {
      setAccountBusy(false);
    }
  }

  async function submitProductReview(event) {
    event.preventDefault();
    if (!accountToken || !selectedProduct?._id) {
      setReviewMessage("Sign in before submitting a review.");
      return;
    }
    setReviewBusy(true);
    setReviewMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountToken}` },
        body: JSON.stringify({
          orderId: reviewForm.orderId,
          productId: selectedProduct._id,
          rating: Number(reviewForm.rating),
          title: reviewForm.title,
          comment: reviewForm.comment,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Review could not be submitted.");
      setReviewMessage(result.message || "Review submitted for moderation.");
      setReviewForm({ rating: "5", title: "", comment: "", orderId: "" });
    } catch (error) {
      setReviewMessage(error.message || "Review could not be submitted.");
    } finally {
      setReviewBusy(false);
    }
  }

  function signOutCustomer() {
    sessionStorage.removeItem("karvioCustomerToken");
    setAccountToken("");
    setAccount(null);
    setMyOrders([]);
    setAccountMessage("You have signed out.");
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
      const response = await fetch(ORDERS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accountToken ? { Authorization: `Bearer ${accountToken}` } : {}),
        },
        body: JSON.stringify({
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
        }),
      });

      const result = await response.json().catch(() => ({
        success: false,
        message: "Backend ne valid JSON response nahi diya.",
      }));

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Order place nahi ho saka."
        );
      }

      const order = result.order || {};
      const orderId = String(order.id || order._id || "CONFIRMED");

      const finalAmount = Number(order.total ?? grandTotal);

      // Clear the cart after a confirmed order
      setCart([]);
      setCheckoutOpen(false);
      setCartOpen(false);
      localStorage.removeItem(CART_KEY);

      alert(
        `Order successfully placed!
` +
          `Order ID: ${orderId}
` +
          `Total: ₹${finalAmount.toLocaleString("en-IN")}
` +
          "Payment: Cash on Delivery"
      );

      setCustomer({
        name: "",
        phone: "",
        address: "",
        city: "",
        state: "",
        pincode: "",
      });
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
          KAR<span>V</span>IO<span className="logo-dot">.</span>
        </a>
        <div className="header-search-wrap">
          <label className="header-search">
            <span className="sr-only">Search the KARVIO catalogue</span>
            <input type="search" value={searchTerm}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => setTimeout(() => setSuggestionsOpen(false), 140)}
              onChange={(event) => { setPage(1); setSearchTerm(event.target.value); setSuggestionsOpen(true); }}
              placeholder="Search for products, brands and more" />
            <span aria-hidden="true">⌕</span>
          </label>
          {suggestionsOpen && searchSuggestions.length > 0 && (
            <div className="search-suggestions" role="listbox" aria-label="Product suggestions">
              {searchSuggestions.map((suggestion) => (
                <button key={suggestion} type="button" role="option"
                  aria-selected="false"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setPage(1); setSearchTerm(suggestion); setSuggestionsOpen(false); }}>
                  <span aria-hidden="true">⌕</span>{suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
        <nav>
          <a href="#categories">Categories</a>
          <a href="#products">Deals</a>
          <a href="/sell">Become a seller</a>\n          <a href="/seller">Seller login</a>
        </nav>
        <div className="nav-actions">
          <button className="account-button" type="button" onClick={() => { setAccountMessage(""); setAccountOpen(true); }}>{account ? `Hi, ${account.name.split(" ")[0]}` : "Sign in"}</button>
          <button className={showWishlistOnly ? "wishlist-button active" : "wishlist-button"} type="button" onClick={() => {
            setShowWishlistOnly((current) => !current);
            setPage(1);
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

        <section className="products-section" id="products">
          <div className="section-heading">
            <div>
              <p className="eyebrow">ONE STORE. MANY DISCOVERIES.</p>
              <h2>Shop by Category</h2>
            </div>

            <span>Everything you need, in one place</span>
          </div>

          <div className="market-category-grid" id="categories">
            <button className={selectedCategory === "All" ? "market-category active" : "market-category"} onClick={() => { setPage(1); setSelectedCategory("All"); }} type="button"><span>🛍️</span><strong>All Products</strong><small>Explore everything</small></button>
            {marketplaceCategories.map((category) => <button key={category.name} className={selectedCategory === category.name ? "market-category active" : "market-category"} onClick={() => { setPage(1); setSelectedCategory(category.name); }} type="button"><span>{category.icon}</span><strong>{category.name}</strong><small>{category.detail}</small></button>)}
          </div>

          {availableBrands.length > 0 && <section className="brand-discovery" aria-label="Shop by brand">
            <div className="brand-heading"><div><p className="eyebrow">BRANDS IN OUR CATALOGUE</p><h2>Shop by Brand</h2></div><span>Browse listed brands</span></div>
            <div className="brand-chip-list">
              <button type="button" className={selectedBrand === "All" ? "brand-chip active" : "brand-chip"} onClick={() => { setPage(1); setSelectedBrand("All"); }}>All brands</button>
              {availableBrands.map((brand) => <button type="button" key={brand} className={selectedBrand === brand ? "brand-chip active" : "brand-chip"} onClick={() => { setPage(1); setSelectedBrand(brand); }}>{brand}</button>)}
            </div>
          </section>}

          <div className="section-heading marketplace-list-heading">
            <div><p className="eyebrow">FIND YOUR NEXT FAVOURITE</p><h2>Explore Products</h2></div>
            <span aria-live="polite" aria-atomic="true">Showing {pagination ? pagination.total : filteredProducts.length} products · Page {pagination?.page || page} of {pagination?.totalPages || 1}</span>
          </div>

          <div className="shop-tools" role="search" aria-label="Find products">
            <label className="search-field">
              <span className="sr-only">Search products</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => { setPage(1); setSearchTerm(event.target.value); }}
                placeholder="Search products, styles..."
              />
            </label>
            <label className="filter-field">
              <span className="sr-only">Filter by brand</span>
              <select value={selectedBrand} onChange={(event) => { setPage(1); setSelectedBrand(event.target.value); }}>
                <option value="All">All brands</option>
                {availableBrands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
              </select>
            </label>
            <label className="filter-field">
              <span className="sr-only">Minimum price in rupees</span>
              <input type="number" min="0" step="1" inputMode="numeric" value={minPrice} onChange={(event) => { setPage(1); setMinPrice(event.target.value); }} placeholder="Min price ₹" />
            </label>
            <label className="filter-field">
              <span className="sr-only">Maximum price in rupees</span>
              <input type="number" min="0" step="1" inputMode="numeric" value={maxPrice} onChange={(event) => { setPage(1); setMaxPrice(event.target.value); }} placeholder="Max price ₹" />
            </label>
            <label className="filter-field">
              <span className="sr-only">Filter by category</span>
              <select value={selectedCategory} onChange={(event) => { setPage(1); setSelectedCategory(event.target.value); }}>
                {categories.map((category) => <option key={category} value={category}>{category === "All" ? "All categories" : category}</option>)}
              </select>
            </label>
            <label className="filter-field">
              <span className="sr-only">Sort products</span>
              <select value={sortBy} onChange={(event) => { setPage(1); setSortBy(event.target.value); }}>
                <option value="featured">Featured</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="name">Name: A to Z</option>
              </select>
            </label>
          </div>

          {loading && (
            <p className="load-message">
              Products load ho rahe hain...
            </p>
          )}

          {!loading && error && (
            <p className="load-message" role="alert">
              {error}
            </p>
          )}

          {!loading && !error && products.length === 0 && (
            <p className="load-message">
              Abhi koi product available nahi hai.
            </p>
          )}

          {!loading && !error && products.length > 0 && filteredProducts.length === 0 && (
            <p className="load-message">No products match your search. Try another keyword or category.</p>
          )}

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
                      <button className={wishlist.includes(String(product._id || product.slug)) ? "product-wishlist saved" : "product-wishlist"}
                        type="button" onClick={() => toggleWishlist(product)}
                        aria-label={wishlist.includes(String(product._id || product.slug)) ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
                        aria-pressed={wishlist.includes(String(product._id || product.slug))}>
                        {wishlist.includes(String(product._id || product.slug)) ? "♥" : "♡"}
                      </button>
                      <img
                        src={
                          product.image ||
                          product.imageUrl ||
                          (String(product.category || "").toLowerCase().includes("elect") ? "/images/electronics-product.svg" : String(product.category || "").toLowerCase().includes("home") || String(product.category || "").toLowerCase().includes("kitchen") ? "/images/home-product.svg" : String(product.category || "").toLowerCase().includes("beauty") ? "/images/beauty-product.svg" : String(product.category || "").toLowerCase().includes("sport") ? "/images/sports-product.svg" : "/images/fashion-product.svg")
                        }
                        alt={product.name}
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80";
                        }}
                      />
                    </div>

                    <p className="product-category">
                      {product.category}
                    </p>

                    <h3><button type="button" className="product-title-button" onClick={() => setSelectedProduct(product)}>{product.name}</button></h3>
                    <button type="button" className="product-details-link" onClick={() => setSelectedProduct(product)}>View product details →</button>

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

          {!loading && !error && pagination && pagination.totalPages > 1 && (
            <nav className="catalog-pagination" aria-label="Product pages">
              <button type="button" disabled={!pagination.hasPreviousPage} onClick={() => { setPage((current) => Math.max(1, current - 1)); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>Previous</button>
              <span aria-live="polite">Page {pagination.page} of {pagination.totalPages}</span>
              <button type="button" disabled={!pagination.hasNextPage} onClick={() => { setPage((current) => current + 1); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>Next</button>
            </nav>
          )}
        </section>
      </main>

      <footer>
        <a className="logo" href="#home">
          KAR<span>V</span>IO<span className="logo-dot">.</span>
        </a>

        <p>Discover More. Shop Better. Your everyday marketplace for fashion, tech, home and more.</p>

        <small>© {new Date().getFullYear()} KARVIO</small>
        <a className="footer-track-link" href="/track">Track your order</a>
        <a className="footer-track-link" href="/sell">Become a seller</a>\n        <a className="footer-track-link" href="/seller">Seller portal</a>
      </footer>

      {accountOpen && (
        <div className="cart-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountOpen(false); }}>
          <section className="checkout-panel account-panel" role="dialog" aria-modal="true" aria-labelledby="account-title">
            <div className="cart-header"><h2 id="account-title">KARVIO Account</h2><button className="cart-close" type="button" onClick={() => setAccountOpen(false)} aria-label="Close account">✕</button></div>
            {account ? (
              <div className="account-content">
                <p>Welcome, <strong>{account.name}</strong></p>
                <p>{account.email}</p>
                {!account.emailVerified && <p className="account-notice">Email verification is not enabled yet. Keep your account email accurate.</p>}
                <h3>My Orders</h3>
                {myOrders.length ? myOrders.map((order) => (
                  <article className="account-order" key={order._id}>
                    <strong>Order #{String(order._id).slice(-8).toUpperCase()}</strong>
                    <span>{order.status}</span>
                    <small>{new Date(order.createdAt).toLocaleDateString("en-IN")} · ₹{Number(order.total).toLocaleString("en-IN")}</small>
                    <p>{(order.items || []).map((item) => `${item.name} × ${item.quantity}`).join(", ")}</p>
                  </article>
                )) : <p>No account-linked orders yet. Orders placed while signed in will appear here.</p>}
                <button className="continue-button" type="button" onClick={signOutCustomer}>Sign out</button>
              </div>
            ) : (
              <form className="checkout-form" onSubmit={submitAccount}>
                <div className="account-mode-switch">
                  <button type="button" className={accountMode === "login" ? "active" : ""} onClick={() => { setAccountMode("login"); setAccountMessage(""); }}>Sign in</button>
                  <button type="button" className={accountMode === "register" ? "active" : ""} onClick={() => { setAccountMode("register"); setAccountMessage(""); }}>Create account</button>
                </div>
                {accountMode === "register" && <><label htmlFor="account-name">Full name</label><input id="account-name" autoComplete="name" maxLength={100} value={accountForm.name} onChange={(event) => setAccountForm((form) => ({ ...form, name: event.target.value }))} required /></>}
                <label htmlFor="account-email">Email</label>
                <input id="account-email" type="email" autoComplete="email" maxLength={254} value={accountForm.email} onChange={(event) => setAccountForm((form) => ({ ...form, email: event.target.value }))} required />
                <label htmlFor="account-password">Password (minimum 12 characters)</label>
                <input id="account-password" type="password" autoComplete={accountMode === "login" ? "current-password" : "new-password"} minLength={accountMode === "register" ? 12 : 1} maxLength={128} value={accountForm.password} onChange={(event) => setAccountForm((form) => ({ ...form, password: event.target.value }))} required />
                {accountMessage && <p className="order-error" role="status">{accountMessage}</p>}
                <button className="place-order-button" type="submit" disabled={accountBusy}>{accountBusy ? "Please wait..." : accountMode === "register" ? "Create account" : "Sign in"}</button>
                <p className="account-notice">Account orders are linked only when you are signed in during checkout. Email verification and password reset are not available yet.</p>
              </form>
            )}
            {account && accountMessage && <p className="account-notice" role="status">{accountMessage}</p>}
          </section>
        </div>
      )}

      {/* Product details modal */}
      {selectedProduct && (
        <div className="cart-backdrop product-details-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedProduct(null); }}>
          <section className="product-details-panel" role="dialog" aria-modal="true" aria-labelledby="product-details-title">
            <div className="cart-header"><h2 id="product-details-title">Product details</h2><button className="cart-close" type="button" onClick={() => setSelectedProduct(null)} aria-label="Close product details">✕</button></div>
            <div className="product-details-content">
              <img src={selectedProduct.image || selectedProduct.imageUrl || "/images/fashion-product.svg"} alt={selectedProduct.name} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/images/fashion-product.svg"; }} />
              <div className="product-details-copy">
                <p className="product-category">{selectedProduct.category}</p><h3>{selectedProduct.name}</h3>
                {selectedProduct.brand && <p><strong>Brand:</strong> {selectedProduct.brand}</p>}
                <p>{selectedProduct.description || "Product details will be updated by the seller."}</p>
                <strong className="product-details-price">₹{Number(selectedProduct.price).toLocaleString("en-IN")}</strong>
                <p className={Number(selectedProduct.stock) > 0 ? "product-details-stock" : "product-details-stock unavailable"}>{Number(selectedProduct.stock) > 0 ? `${selectedProduct.stock} available in stock` : "Currently out of stock"}</p>
                <label className="size-label" htmlFor={"detail-size-" + selectedProduct._id}>Select option</label>
                <select id={"detail-size-" + selectedProduct._id} className="size-select" value={selectedSizes[selectedProduct._id] || (Array.isArray(selectedProduct.sizes) && selectedProduct.sizes.length ? selectedProduct.sizes[0] : "One Size")} onChange={(event) => setSelectedSizes((current) => ({ ...current, [selectedProduct._id]: event.target.value }))}>
                  {(Array.isArray(selectedProduct.sizes) && selectedProduct.sizes.length ? selectedProduct.sizes : ["One Size"]).map((size) => <option value={size} key={size}>{size}</option>)}
                </select>
                <button className="product-details-add" type="button" disabled={Number(selectedProduct.stock) <= 0} onClick={() => { addToCart(selectedProduct); setSelectedProduct(null); }}>{Number(selectedProduct.stock) > 0 ? "Add to Cart" : "Out of Stock"}</button>
              </div>
            </div>
            <section className="product-reviews" aria-label="Customer reviews">
              <h3>Customer reviews</h3>
              <p className="review-summary">
                {Number(productReviews.summary.averageRating || 0).toFixed(1)} / 5 · {productReviews.summary.reviewCount || 0} approved reviews
              </p>
              {productReviews.reviews.length ? productReviews.reviews.map((review) => (
                <article className="product-review" key={review.id}>
                  <strong>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)} · {review.title}</strong>
                  <p>{review.comment}</p>
                  <small>{review.reviewer} · Verified purchase</small>
                </article>
              )) : <p className="account-notice">No approved reviews yet. Be the first eligible buyer to share feedback.</p>}
              {account && (
                <form className="review-form" onSubmit={submitProductReview}>
                  <h4>Write a review</h4>
                  <label htmlFor="review-order">Delivered order</label>
                  <select id="review-order" value={reviewForm.orderId} onChange={(event) => setReviewForm((form) => ({ ...form, orderId: event.target.value }))} required>
                    <option value="">Choose a delivered order</option>
                    {myOrders.filter((order) => order.status === "Delivered" && (order.items || []).some((item) => String(item.productId) === String(selectedProduct._id))).map((order) => (
                      <option key={order._id} value={order._id}>Order #{String(order._id).slice(-8).toUpperCase()}</option>
                    ))}
                  </select>
                  <label htmlFor="review-rating">Rating</label>
                  <select id="review-rating" value={reviewForm.rating} onChange={(event) => setReviewForm((form) => ({ ...form, rating: event.target.value }))}>
                    <option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Poor</option><option value="1">1 - Very poor</option>
                  </select>
                  <label htmlFor="review-title">Review title</label>
                  <input id="review-title" maxLength={100} value={reviewForm.title} onChange={(event) => setReviewForm((form) => ({ ...form, title: event.target.value }))} required />
                  <label htmlFor="review-comment">Your review</label>
                  <textarea id="review-comment" maxLength={2000} rows={4} value={reviewForm.comment} onChange={(event) => setReviewForm((form) => ({ ...form, comment: event.target.value }))} required />
                  <button className="place-order-button" type="submit" disabled={reviewBusy || !reviewForm.orderId}>{reviewBusy ? "Submitting..." : "Submit review"}</button>
                </form>
              )}
              {reviewMessage && <p className="account-notice" role="status">{reviewMessage}</p>}
            </section>
            {products.filter((item) => String(item._id) !== String(selectedProduct._id) && String(item.category || "").toLowerCase() === String(selectedProduct.category || "").toLowerCase()).length > 0 && (
              <section className="related-products" aria-label="Recommended products">
                <h3>You may also like</h3>
                <div className="related-products-grid">
                  {products.filter((item) => String(item._id) !== String(selectedProduct._id) && String(item.category || "").toLowerCase() === String(selectedProduct.category || "").toLowerCase()).slice(0, 4).map((item) => (
                    <button type="button" className="related-product-card" key={item._id || item.slug} onClick={() => setSelectedProduct(item)}>
                      <img src={item.image || item.imageUrl || "/images/fashion-product.svg"} alt="" loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/images/fashion-product.svg"; }} />
                      <span>{item.name}</span><strong>₹{Number(item.price).toLocaleString("en-IN")}</strong>
                    </button>
                  ))}
                </div>
                <p className="related-products-note">Suggestions are based on products in this catalogue page and the same category.</p>
              </section>
            )}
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
                        src={
                          item.image ||
                          "https://placehold.co/100x120?text=Product"
                        }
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

              <p className="cod-note">
                Payment Method: Cash on Delivery (COD)
              </p>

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
                {placingOrder ? "Placing Order..." : "Place COD Order"}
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
    return <SellerDashboard />;
  }

  if (path === "/admin/products") {
    return <AdminProducts />;
  }

  return <StoreApp />;
}

export default App;
