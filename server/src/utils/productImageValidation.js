const { isPlaceholderProductImageUrl } = require("./productImageUrl");

const PLACEHOLDER_HOSTS = [
  "placehold.co",
  "placehold.it",
  "placeholder.com",
  "dummyimage.com",
  "fakeimg.pl",
  "placekitten.com",
];

const REQUIRED_IMAGE_MESSAGE =
  "Add a genuine product image URL before publishing this listing.";
const INVALID_IMAGE_MESSAGE =
  "Product image must be an absolute HTTP or HTTPS URL.";
const PLACEHOLDER_IMAGE_MESSAGE =
  "Placeholder image URLs are not allowed. Add a genuine product photo URL.";

function validateProductImageUrl(value, { required = false } = {}) {
  const image = String(value || "").trim();
  if (!image) return required ? REQUIRED_IMAGE_MESSAGE : null;
  if (image.length > 2048) {
    return "Product image URL must be 2,048 characters or fewer.";
  }

  let url;
  try {
    url = new URL(image);
  } catch {
    return INVALID_IMAGE_MESSAGE;
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    return INVALID_IMAGE_MESSAGE;
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const isPlaceholderHost = PLACEHOLDER_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`)
  );
  if (isPlaceholderHost || isPlaceholderProductImageUrl(image)) return PLACEHOLDER_IMAGE_MESSAGE;

  return null;
}

function validateProductImageSet(product, { requirePrimary = true } = {}) {
  const primaryError = validateProductImageUrl(product.image, {
    required: requirePrimary,
  });
  if (primaryError) return primaryError;

  for (const image of product.images || []) {
    const imageError = validateProductImageUrl(image, { required: true });
    if (imageError) return imageError;
  }

  return null;
}

module.exports = {
  validateProductImageSet,
  validateProductImageUrl,
};
