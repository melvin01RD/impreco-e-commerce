/** Domains reserved for examples (RFC 2606): no inbox can exist there. */
const EXAMPLE_ADDRESS = /@(?:[a-z0-9-]+\.)*example(?:\.(?:com|net|org))?$/i;

/**
 * The store's email address, or "" while it is still the one the template
 * ships with (`store@example.com`). The panel keeps showing the stored value;
 * the storefront neither prints that address nor sends mail to it.
 *
 * Client-safe: no server-only imports.
 */
export function publishedStoreEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim() : "";
  return EXAMPLE_ADDRESS.test(email) ? "" : email;
}
