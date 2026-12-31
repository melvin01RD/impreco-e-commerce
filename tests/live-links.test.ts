import assert from "node:assert/strict";
import test from "node:test";
import { isDeadLink, liveMenuItems } from "../lib/storefront/live-links";
import { isShippedShippingPromise } from "../lib/site-config/shipped-promises";
import { publishedStoreEmail } from "../lib/site-config/store-email";

const targets = {
  categories: new Set(["termos", "niños"]),
  collections: new Set(["verano"]),
  brands: true,
  multiVendor: false,
};

test("links to missing categories, collections and pages are dead", () => {
  for (const href of [
    "/products?category=phone",
    "/es/products?category=phone&sort=new",
    "/categories/phone",
    "/collections/new",
    "/careers",
    "careers",
    "/es/become-vendor",
    "/vendors",
  ]) {
    assert.equal(isDeadLink(href, targets), true, href);
  }
});

test("links that lead somewhere, or to another site, stay", () => {
  for (const href of [
    "/products",
    "/products?category=termos",
    "/products?category=phone,termos",
    "/es/categories/termos",
    "/categories/ni%C3%B1os",
    "/categories",
    "/collections/verano",
    "/products?search=azul",
    "/blog",
    "/",
    "",
    "#",
    "mailto:a@b.do",
    "https://otra.do/careers",
    "//otra.do/careers",
  ]) {
    assert.equal(isDeadLink(href, targets), false, href);
  }
  assert.equal(isDeadLink("/become-vendor", { ...targets, multiVendor: true }), false);
});

test("a listing with nothing in it is dead", () => {
  assert.equal(isDeadLink("/collections", targets), false);
  assert.equal(isDeadLink("/es/collections", { ...targets, collections: new Set() }), true);
  assert.equal(isDeadLink("/brands", targets), false);
  assert.equal(isDeadLink("/brands", { ...targets, brands: false }), true);
});

test("a menu loses its dead branches and keeps the live ones", () => {
  const leaf = (href: string) => ({ href, children: [] });
  assert.deepEqual(
    liveMenuItems(
      [
        {
          href: "/products?category=electronics",
          children: [
            { href: "/products?category=phone", children: [leaf("/products?search=iPhone")] },
          ],
        },
        { href: "/products?category=home", children: [leaf("/products?category=termos")] },
        { href: "#", children: [leaf("/careers")] },
        leaf("/products?search=azul"),
      ],
      targets,
    ),
    [
      { href: "/products?category=termos", children: [leaf("/products?category=termos")] },
      leaf("/products?search=azul"),
    ],
  );
});

test("the template's shipping promise is recognised, the merchant's is not", () => {
  assert.equal(isShippedShippingPromise("Free shipping on orders over $50"), true);
  assert.equal(isShippedShippingPromise("Envío gratis desde RD$3,000"), false);
});

test("the example address is never published", () => {
  assert.equal(publishedStoreEmail("store@example.com"), "");
  assert.equal(publishedStoreEmail(undefined), "");
  assert.equal(publishedStoreEmail(" ventas@tienda.do "), "ventas@tienda.do");
  assert.equal(publishedStoreEmail("hola@myexample.com"), "hola@myexample.com");
});
