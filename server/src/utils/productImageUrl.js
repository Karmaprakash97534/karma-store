const PLACEHOLDER_IMAGE_HOSTS = new Set([
  "placehold.co",
  "placeholder.com",
  "via.placeholder.com",
  "dummyimage.com",
  "placekitten.com",
  "placebear.com",
]);

function isPlaceholderProductImageUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (PLACEHOLDER_IMAGE_HOSTS.has(hostname)) return true;

    const pathname = decodeURIComponent(parsed.pathname).toLowerCase();
    if (/(^|\/)(placeholder|placeholders|no-image|noimage|image-not-found)([-_.\/]|$)/.test(pathname)) {
      return true;
    }
    return /placeholder/i.test(parsed.searchParams.get("text") || "");
  } catch {
    return false;
  }
}

module.exports = { isPlaceholderProductImageUrl };
