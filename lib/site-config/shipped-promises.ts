/**
 * Offers the template writes into a new store's announcement bar. They name an
 * amount and a currency nobody chose, so left untouched they promise shoppers
 * something the store does not honour. The merchant's own message, in any
 * wording of theirs, always shows.
 */
const SHIPPED_SHIPPING_PROMISES = new Set([
  "Free shipping on orders over $50",
  "Complimentary shipping on all orders over $100",
]);

export function isShippedShippingPromise(text: unknown): boolean {
  return typeof text === "string" && SHIPPED_SHIPPING_PROMISES.has(text.trim());
}
