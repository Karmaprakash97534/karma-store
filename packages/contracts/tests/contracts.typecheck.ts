import type {
  ApiErrorResponse,
  Product,
  ProductDetailResponse,
  ProductListResponse,
  ProductSuggestionResponse,
} from "../src/index.js";

const product: Product = {
  _id: "507f1f77bcf86cd799439011",
  name: "KARVIO Classic Shirt",
  slug: "karvio-classic-shirt",
  category: "Fashion",
  brand: "KARVIO",
  description: "Everyday cotton shirt",
  price: 899,
  image: "https://example.com/shirt.jpg",
  sizes: ["M", "L"],
  stock: 12,
  active: true,
  sellerId: null,
};

const list: ProductListResponse = { success: true, count: 1, products: [product] };
const detail: ProductDetailResponse = { success: true, product };
const suggestions: ProductSuggestionResponse = { success: true, suggestions: ["Classic Shirt"] };
const error: ApiErrorResponse = { success: false, message: "Product not found" };

void [list, detail, suggestions, error];
