import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { localizeEmailHtml, messageTranslatorFor } from "../lib/i18n/phrases/messages";
import { officePhraseFor } from "../lib/i18n/phrases/office";
import { localizeShippedCopy } from "../lib/i18n/phrases/shipped";
import { storePhraseFor } from "../lib/i18n/phrases/store";

const placeholders = (text: string) =>
  new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]));

test("a translation never asks for a value the English phrase does not give", () => {
  for (const name of ["store", "office", "server", "email", "shipped"]) {
    const catalogue: Record<string, string> = JSON.parse(
      readFileSync(new URL(`../lib/i18n/phrases/es.${name}.json`, import.meta.url), "utf8"),
    );
    for (const [english, spanish] of Object.entries(catalogue)) {
      const given = placeholders(english);
      for (const asked of placeholders(spanish)) {
        assert.ok(given.has(asked), `${name}: "${english}" has no {${asked}}`);
      }
    }
  }
});

test("phrases fill their values, and an unknown language keeps English", () => {
  assert.equal(storePhraseFor("es")("{remaining} left", { remaining: 2 }), "Quedan 2");
  assert.equal(storePhraseFor("fr")("{remaining} left", { remaining: 2 }), "2 left");
  assert.equal(officePhraseFor("es")("No such phrase"), "No such phrase");
});

test("server messages are recognised with their values filled in", () => {
  const translate = messageTranslatorFor("es");
  assert.equal(translate("Order #A-1 cancelled"), "Pedido #A-1 cancelado");
  assert.equal(translate("Order #A-1 status: Shipped"), "Estado del pedido #A-1: Enviado");
  assert.equal(translate("Hola, quiero un termo"), "Hola, quiero un termo");
  assert.equal(messageTranslatorFor("en")("Order not found"), "Order not found");
});

test("an email keeps its markup and what people typed", () => {
  const html = '<p class="a">Order Number</p><a href="/Total">View Order Details</a><p>Phone &lt;b&gt; Case</p>';
  assert.equal(
    localizeEmailHtml(html, "es"),
    '<p class="a">Número de pedido</p><a href="/Total">Ver detalles del pedido</a><p>Phone &lt;b&gt; Case</p>',
  );
});

test("shipped copy is translated; the merchant's own and links are not", () => {
  const footer = {
    title: "Help",
    links: [
      { label: "Track Order", href: "/track-order" },
      { label: "Termos de acero", href: "/x" },
    ],
  };
  assert.deepEqual(localizeShippedCopy(footer, "es"), {
    title: "Ayuda",
    links: [
      { label: "Seguir pedido", href: "/track-order" },
      { label: "Termos de acero", href: "/x" },
    ],
  });
  assert.equal(localizeShippedCopy(footer, "en"), footer);
  assert.deepEqual(
    localizeShippedCopy({ title: "Best", accent: "Selling", align: "center" }, "es"),
    { title: "Los más", accent: "vendidos", align: "center" },
  );
});
