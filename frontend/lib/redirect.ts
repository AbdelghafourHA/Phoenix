// Only paths of THIS site are accepted ("/checkout"). Anything else
// ("https://evil.com", "//evil.com", "/\evil.com", "/<tab>/evil.com", a locale
// prefix, or the login/register pages themselves) is ignored.
export const getSafeRedirect = (
  value: string | null | undefined
): string | null => {
  if (!value) return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//") || value.includes("\\")) return null;
  // Browsers silently DELETE tabs and line breaks inside a URL, so
  // "/<tab>/evil.com" would become "//evil.com" (another website)
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;

  // Last proof: read it the way a browser does. It must stay on this site.
  try {
    const base = "http://same-site.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return null;
  } catch {
    return null;
  }

  if (/^\/(ar|en|fr)(\/|$)/.test(value)) return null;
  if (/^\/(login|register)(\/|\?|$)/.test(value)) return null;
  return value;
};
