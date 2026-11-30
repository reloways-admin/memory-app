/**
 * The product's own home page (site/index.html, hosted on its own), where anyone can make a
 * place of their own. When PRODUCT_URL is set, each place's door page links to it.
 */
export function productUrl(): string | null {
  const value = process.env.PRODUCT_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
