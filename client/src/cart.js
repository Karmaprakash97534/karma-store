export function normalizeCartItems(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const productId = String(raw.productId || "").trim();
    const name = String(raw.name || "").trim();
    const quantity = Math.floor(Number(raw.quantity));
    const price = Number(raw.price);
    if (!productId || !name || !Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0) return [];
    const size = String(raw.size || "One Size");
    const stockValue = Number(raw.stock);
    const stock = Number.isFinite(stockValue) && stockValue >= 0 ? stockValue : quantity;
    if (stock < 1) return [];
    return [{
      ...raw,
      key: String(raw.key || `${productId}-${size}`),
      productId,
      name,
      price,
      size,
      stock,
      quantity: Math.min(quantity, stock),
    }];
  });
}

export function addCartItem(cart, product, size = "One Size", quantity = 1) {
  const current = normalizeCartItems(cart);
  if (!product || !product._id || !product.name) return { items: current, added: false, reason: "invalid-product" };
  const stock = Number(product.stock);
  const price = Number(product.price);
  const amount = Math.floor(Number(quantity));
  if (!Number.isFinite(stock) || stock <= 0) return { items: current, added: false, reason: "out-of-stock" };
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(amount) || amount < 1) return { items: current, added: false, reason: "invalid-quantity" };
  const safeSize = String(size || "One Size");
  const key = `${product._id}-${safeSize}`;
  const existing = current.find((item) => item.key === key);
  const nextQuantity = Number(existing?.quantity || 0) + amount;
  if (nextQuantity > stock) return { items: current, added: false, reason: "stock-limit" };
  const entry = {
    key,
    productId: String(product._id),
    name: String(product.name),
    price,
    image: String(product.image || product.imageUrl || ""),
    size: safeSize,
    stock,
    quantity: nextQuantity,
  };
  return {
    items: existing
      ? current.map((item) => item.key === key ? { ...item, ...entry } : item)
      : [...current, entry],
    added: true,
    reason: "",
  };
}

export function updateCartQuantity(cart, key, delta) {
  const current = normalizeCartItems(cart);
  return current.flatMap((item) => {
    if (item.key !== key) return [item];
    const next = item.quantity + Math.sign(Number(delta) || 0);
    if (next <= 0) return [];
    if (next > item.stock) return [item];
    return [{ ...item, quantity: next }];
  });
}
