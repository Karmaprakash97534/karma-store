const productImageBySlug = {
  "black-zip-hoodie": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=1000&q=90",
  "minimalist-backpack": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=90",
  "classic-leather-belt": "https://images.unsplash.com/photo-1624222247344-550fb8e07a6e?auto=format&fit=crop&w=1000&q=90",
  "classic-sports-shoes": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=90",
  "black-running-shoes": "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1000&q=90",
  "white-casual-sneakers": "https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=1000&q=90",
  "womens-casual-dress": "https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=1000&q=90",
  "womens-denim-jacket": "https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&w=1000&q=90",
  "womens-black-leggings": "https://images.unsplash.com/photo-1506629905607-d9b297d0d3a6?auto=format&fit=crop&w=1000&q=90",
  "womens-floral-top": "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1000&q=90",
  "mens-track-pants": "https://images.unsplash.com/photo-1552902865-b72c031ac5ea?auto=format&fit=crop&w=1000&q=90",
  "mens-polo-tshirt": "https://images.unsplash.com/photo-1586790170083-2f9ceadc732d?auto=format&fit=crop&w=1000&q=90",
  "mens-casual-jacket": "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=1000&q=90",
  "navy-sweatshirt": "https://loopwheeler.jp/cdn/shop/files/LW250_LW-NVY_1.webp?v=1741739715",
  "beige-chino-trousers": "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=1000&q=90",
  "grey-denim-jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=1000&q=90",
  "black-slim-jeans": "https://lsco.scene7.com/is/image/lsco/045111907-front-gstk?fit=crop%2C0&fmt=jpeg&hei=1852&op_usm=0.6%2C0.6%2C8&qlt=70&resMode=bisharp&wid=2000",
  "checked-cotton-shirt": "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=1000&q=90",
  "black-slim-fit-shirt": "https://assets.digitalcontent.marksandspencer.app/images/w_2560%2Cq_auto%2Cf_auto/MS_10_T08_1074S_Y0_X_EC_90/Slim-Fit-Cotton-Rich-Stretch-Shirt",
  "sky-blue-casual-shirt": "https://shop.colbo.nyc/cdn/shop/files/LOOK_05_Regular_Collar_Shirt_Sky_blue_4177141_2048x2048.jpg?v=1710536392",
  "oversized-graphic-t-shirt": "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=1000&q=90",
  "olive-green-t-shirt": "https://images.unsplash.com/photo-1503341504253-dff4815485f1?auto=format&fit=crop&w=1000&q=90",
  "navy-blue-t-shirt": "https://shootify.us/wp-content/uploads/2024/09/product-photography-miami-fl-2-500x563.jpg",
  "premium-white-t-shirt": "https://images.unsplash.com/photo-1722310752951-4d459d28c678?auto=format&fit=crop&w=1000&q=90",
  "premium-white-shirt": "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=90",
  "blue-denim-jeans": "https://images.unsplash.com/photo-1714143136367-7bb68f3f0669?auto=format&fit=crop&w=1000&q=90",
  "casual-grey-hoodie": "https://shop.heddels.com/cdn/shop/products/house-of-blanks-grey-hoodie-flat_b6181686-54ed-4937-b4ce-9e3bb79eac3c.jpg?v=1677860813&width=1445",
  "classic-black-t-shirt": "https://cdn11.bigcommerce.com/s-ycdesmekc9/images/stencil/2000w/products/293/7067/5026_CLASSIC_TEE_BLACK__59824.1761609202.jpg?c=1"
};

function fallbackImage(category = "") {
  const value = String(category).toLowerCase();
  if (value.includes("elect")) return "/images/electronics-product.svg";
  if (value.includes("home") || value.includes("kitchen")) return "/images/home-product.svg";
  if (value.includes("beauty")) return "/images/beauty-product.svg";
  if (value.includes("sport") || value.includes("fitness")) return "/images/sports-product.svg";
  return "/images/fashion-product.svg";
}

export function getProductImage(product = {}) {
  const safeProduct = product && typeof product === "object" ? product : {};
  const existing = safeProduct.image || safeProduct.imageUrl || "";
  const isPlaceholder = /placehold\.co|placeholder\.com|via\.placeholder/i.test(existing);
  if (isPlaceholder || !existing) {
    return productImageBySlug[String(safeProduct.slug || "").toLowerCase()] || fallbackImage(safeProduct.category);
  }
  return existing;
}

export { productImageBySlug };
