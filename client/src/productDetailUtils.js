export function parseProductList(result) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.products)) return result.products;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.products)) return result.data.products;
  return [];
}

export function getAvailableStock(product) {
  const stock = Number(product?.stock);
  return Number.isFinite(stock) && stock > 0 ? stock : 0;
}

export function hasAvailableStock(product) {
  return getAvailableStock(product) > 0;
}


// A product change must start with clean, product-specific selection state.
export function getProductDetailSelection(product) {
  const sizes = Array.isArray(product?.sizes) && product.sizes.length
    ? product.sizes
    : ["One Size"];
  return {
    selectedSize: sizes[0],
    quantity: 1,
    selectedImage: "",
  };
}
