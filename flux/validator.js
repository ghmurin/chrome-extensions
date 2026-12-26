// Prefer a strong entity tag. If no ETag exists, only accept a stable
// Last-Modified timestamp well before the response's own Date.
function rangeValidator(get) {
  const tag = get('etag');
  if (tag != null) return /^"[^"]+"$/.test(tag) ? tag : null;
  const modified = get('last-modified');
  const date = get('date');
  if (!modified || !date || new Date(modified).toUTCString() !== modified) return null;
  return Date.parse(date) - Date.parse(modified) >= 60000 ? modified : null;
}
