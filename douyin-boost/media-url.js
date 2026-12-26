// Site-provided media URLs can rotate across CDNs. Check the URL itself,
// not a list of vendor domains. This does not resolve DNS.
function isMediaUrl(raw) {
  if (typeof raw !== 'string' || !/^https:\/\//i.test(raw)) return false;
  try {
    const u = new URL(raw);
    if (u.username || u.password || !u.hostname) return false;
    const host = u.hostname.replace(/\.$/, '');
    if (host.startsWith('[')) {
      return !/^\[(?:0:|::|f[cd]|fe[89ab]|ff)/i.test(host);
    }
    if (!host.includes('.') || /(?:^|\.)(localhost|local|internal|home\.arpa)$/.test(host)) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b] = host.split('.').map(Number);
      return !(
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      );
    }
    return true;
  } catch {
    return false;
  }
}
