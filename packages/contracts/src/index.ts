/** Contracts mirror the existing Express product model and response envelope. */
export interface Product {
  _id: string;
  name: string;
  slug: string;
  category: string;
  brand: string;
  description: string;
  price: number;
  image: string;
  sizes: string[];
  stock: number;
  active: boolean;
  sellerId: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductListResponse {
  success: true;
  count: number;
  products: Product[];
}

export interface ProductDetailResponse {
  success: true;
  product: Product;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
}

export interface ProductSuggestionResponse {
  success: true;
  suggestions: string[];
}

/** Public search inputs; server-side validation remains authoritative. */
export interface ProductSearchQuery {
  q?: string;
  limit?: number;
}
