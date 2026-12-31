export function paginateProducts(products, requestedPage = 1, pageSize = 12) {
  const safeProducts = Array.isArray(products) ? products : [];
  const safePageSize = Number.isFinite(Number(pageSize)) && Number(pageSize) > 0
    ? Math.floor(Number(pageSize))
    : 12;
  const totalPages = Math.max(1, Math.ceil(safeProducts.length / safePageSize));
  const numericPage = Number(requestedPage);
  const page = Number.isFinite(numericPage)
    ? Math.min(totalPages, Math.max(1, Math.floor(numericPage)))
    : 1;
  const pageStart = (page - 1) * safePageSize;
  const pageEnd = Math.min(pageStart + safePageSize, safeProducts.length);
  return { page, totalPages, pageStart, pageEnd, items: safeProducts.slice(pageStart, pageEnd) };
}
