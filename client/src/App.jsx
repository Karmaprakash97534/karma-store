
import Admin from "./Admin";
import TrackOrder from "./TrackOrder";
import AdminProducts from "./AdminProducts";
import SellerApply from "./SellerApply";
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
const PAYMENTS_URL = `${API_BASE_URL}/api/v1/payments/razorpay`;
const CART_KEY = "karvioCart";
const WISHLIST_KEY = "karvioWishlist";
const RAZORPAY_CHECKOUT_URL = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_URL;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Payment checkout load nahi hua. Dobara try karein."));
    document.body.appendChild(script);
  });
}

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
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("featured");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WISHLIST_KEY) || "[]");
      return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
    } catch (err) {
      console.error("Saved wishlist load nahi hui:", err);
      return [];
    }
  });

  // Load saved cart during initial state setup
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
  const [paymentMethod, setPaymentMethod] = useState("COD");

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

  // Save cart to browser storage
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (err) {
      console.error("Cart save nahi hua:", err);
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
    } catch (err) {
      console.error("Wishlist save nahi hui:", err);
    }
  }, [wishlist]);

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
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch = !query || [product.name, product.category, product.description]
        .some((value) => String(value || "").toLowerCase().includes(query));
      const selectedMarketCategory = marketplaceCategories.find((category) => category.name === selectedCategory);
      const matchesCategory = selectedCategory === "All" || (selectedMarketCategory ? selectedMarketCategory.matches.includes(String(product.category || "").toLowerCase()) || selectedMarketCategory.name.toLowerCase() === String(product.category || "").toLowerCase() : product.category === selectedCategory);
      const matchesWishlist = !wishlistOnly || wishlist.includes(String(product._id));
      return matchesSearch && matchesCategory && matchesWishlist;
    })
    .sort((a, b) => {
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

  function toggleWishlist(productId) {
    const id = String(productId);
    setWishlist((current) =>
      current.includes(id)
        ? current.filter((savedId) => savedId !== id)
        : [...current, id]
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
      const checkoutDetails = {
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

      let result;
      if (paymentMethod === "COD") {
        const response = await fetch(ORDERS_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(checkoutDetails),
        });
        result = await response.json().catch(() => ({
          success: false,
          message: "Backend ne valid JSON response nahi diya.",
        }));
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Order place nahi ho saka.");
        }
      } else {
        await loadRazorpayCheckout();
        const paymentOrderResponse = await fetch(`${PAYMENTS_URL}/order`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(checkoutDetails),
        });
        const paymentOrder = await paymentOrderResponse.json().catch(() => ({
          success: false,
          message: "Payment service ne valid response nahi diya.",
        }));
        if (!paymentOrderResponse.ok || !paymentOrder.success) {
          throw new Error(paymentOrder.message || "Online payment start nahi hua.");
        }

        const paymentResult = await new Promise((resolve, reject) => {
          const checkout = new window.Razorpay({
            key: paymentOrder.keyId,
            amount: paymentOrder.amount,
            currency: paymentOrder.currency,
            name: "KARVIO",
            description: "Marketplace order",
            order_id: paymentOrder.orderId,
            prefill: {
              name: customer.name.trim(),
              contact: customer.phone.trim(),
            },
            theme: { color: "#ff7a1a" },
            handler: resolve,
            modal: {
              ondismiss: () => reject(new Error("Payment cancel hua. Aap cart se dobara try kar sakte hain.")),
            },
          });
          checkout.on("payment.failed", (payment) => {
            reject(new Error(payment.error?.description || "Payment complete nahi ho saka."));
          });
          checkout.open();
        });

        const verificationResponse = await fetch(`${PAYMENTS_URL}/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(paymentResult),
        });
        result = await verificationResponse.json().catch(() => ({
          success: false,
          message: "Payment verification response valid nahi tha.",
        }));
        if (!verificationResponse.ok || !result.success) {
          throw new Error(result.message || "Payment verify nahi ho saka.");
        }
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
          `Payment: ${paymentMethod === "COD" ? "Cash on Delivery" : "Razorpay"}`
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
        KARVIO | Discover More. Shop Better.
      </div>

      <header className="navbar">
        <a className="logo" href="#home">
          KAR<span>V</span>IO<span className="logo-dot">.</span>
        </a>

        <nav className={mobileMenuOpen ? "mobile-open" : ""} onClick={() => setMobileMenuOpen(false)}>
          <a href="#home">Home</a>
          <a href="#products">Shop</a>
          <a href="#categories">Categories</a>
          <a href="#products">Deals</a>
          <a href="/track">Track Order</a>
          <a href="/sell">Sell on KARVIO</a>
          <a href="/admin">Admin</a>
        </nav>

        <button
          className="mobile-menu-button"
          type="button"
          onClick={() => setMobileMenuOpen((open) => !open)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {mobileMenuOpen ? "✕" : "☰"}
        </button>

        <button
          className="wishlist-button"
          type="button"
          onClick={() => {
            setWishlistOnly((current) => !current);
            document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
          }}
          aria-pressed={wishlistOnly}
        >
          ♡ Saved ({wishlist.length})
        </button>

        <button
          className="cart-button"
          type="button"
          onClick={() => setCartOpen(true)}
        >
          🛍 Cart ({cartCount})
        </button>
      </header>

      <main>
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

          <div className="section-heading marketplace-list-heading">
            <div><p className="eyebrow">FIND YOUR NEXT FAVOURITE</p><h2>Explore Products</h2></div>
            <div className="product-list-actions">
              <button
                type="button"
                className={wishlistOnly ? "saved-filter active" : "saved-filter"}
                onClick={() => setWishlistOnly((current) => !current)}
                aria-pressed={wishlistOnly}
              >
                ♡ {wishlistOnly ? "Show all products" : "Saved items"}
              </button>
              <span>{filteredProducts.length} products</span>
            </div>
          </div>

          <div className="shop-tools" role="search" aria-label="Find products">
            <label className="search-field">
              <span className="sr-only">Search products</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search products, styles..."
              />
            </label>
            <label className="filter-field">
              <span className="sr-only">Filter by category</span>
              <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
                {categories.map((category) => <option key={category} value={category}>{category === "All" ? "All categories" : category}</option>)}
              </select>
            </label>
            <label className="filter-field">
              <span className="sr-only">Sort products</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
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
            <p className="load-message">
              {wishlistOnly && wishlist.length === 0
                ? "You have not saved any products yet. Tap the heart on a product to keep it here."
                : "No products match your search. Try another keyword or category."}
            </p>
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
                      <img
                        src={
                          product.image ||
                          product.imageUrl ||
                          "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80"
                        }
                        alt={product.name}
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80";
                        }}
                      />
                      <button
                        type="button"
                        className={wishlist.includes(String(product._id)) ? "wishlist-toggle saved" : "wishlist-toggle"}
                        onClick={() => toggleWishlist(product._id)}
                        aria-label={`${wishlist.includes(String(product._id)) ? "Remove" : "Save"} ${product.name} ${wishlist.includes(String(product._id)) ? "from" : "to"} wishlist`}
                        aria-pressed={wishlist.includes(String(product._id))}
                      >
                        {wishlist.includes(String(product._id)) ? "♥" : "♡"}
                      </button>
                    </div>

                    <p className="product-category">
                      {product.category}
                    </p>

                    <h3>{product.name}</h3>

                    <p className="product-description">
                      {product.description}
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
        </section>
      </main>

      <footer>
        <a className="logo" href="#home">
          KAR<span>V</span>IO<span className="logo-dot">.</span>
        </a>

        <p>Discover More. Shop Better. Fashion, tech, home and everyday essentials.</p>

        <small>© {new Date().getFullYear()} KARVIO</small>
        <a className="footer-track-link" href="/track">Track your order</a>
        <a className="footer-track-link" href="/sell">Become a seller</a>
      </footer>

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

              <fieldset className="payment-methods">
                <legend>Payment Method</legend>
                <label>
                  <input
                    type="radio"
                    name="payment-method"
                    value="COD"
                    checked={paymentMethod === "COD"}
                    onChange={() => setPaymentMethod("COD")}
                  />
                  Cash on Delivery
                </label>
                <label>
                  <input
                    type="radio"
                    name="payment-method"
                    value="Razorpay"
                    checked={paymentMethod === "Razorpay"}
                    onChange={() => setPaymentMethod("Razorpay")}
                  />
                  Pay Online (UPI, Cards, Netbanking)
                </label>
              </fieldset>

              <p className="cod-note">
                Online payments open securely with Razorpay. Final price and stock are verified by the server.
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
                {placingOrder
                  ? paymentMethod === "COD" ? "Placing Order..." : "Opening Secure Checkout..."
                  : paymentMethod === "COD" ? "Place COD Order" : "Pay Securely"}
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

  if (path === "/admin/products") {
    return <AdminProducts />;
  }

  return <StoreApp />;
}

export default App;
