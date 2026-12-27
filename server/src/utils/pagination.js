"use strict";

function parsePagination(query = {}) {
  const hasPagination = query.page !== undefined || query.limit !== undefined;
  if (!hasPagination) return { enabled: false };

  const rawPage = query.page === undefined ? "1" : String(query.page);
  const rawLimit = query.limit === undefined ? "24" : String(query.limit);

  if (!/^[1-9][0-9]*$/.test(rawPage) || !/^[1-9][0-9]*$/.test(rawLimit)) {
    return { error: "Page and limit must be positive whole numbers." };
  }

  const page = Number(rawPage);
  const requestedLimit = Number(rawLimit);
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(requestedLimit)) {
    return { error: "Page or limit is outside the supported range." };
  }

  return {
    enabled: true,
    value: {
      page,
      limit: Math.min(requestedLimit, 100),
      skip: (page - 1) * Math.min(requestedLimit, 100),
    },
  };
}

module.exports = { parsePagination };
