// Only paths of THIS site are accepted ("/checkout"). Anything else
// ("https://evil.com", "//evil.com", "/\evil.com", a locale prefix, or the
// login/register pages themselves) is ignored.
export const getSafeRedirect = (
  value: string | null | undefined
): string | null => {
  if (!value) return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//") || value.includes("\\")) return null;
  if (/^\/(ar|en|fr)(\/|$)/.test(value)) return null;
  if (/^\/(login|register)(\/|\?|$)/.test(value)) return null;
  return value;
};
