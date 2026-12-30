import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOrderInvoiceData,
  type OrderInvoiceSource,
} from "@/lib/orders/order-invoice";
import { splitWord } from "@/lib/pdf/hyphenation";

test("a label's words are never cut; only a very long code may be", () => {
  for (const word of ["vencimiento", "Aranceles", "importación", "Parcialmente"]) {
    assert.deepEqual(splitWord(word), [word]);
  }
  const address = "una.direccion.de.correo.muy.larga@ejemplo.com";
  assert.ok(splitWord(address).length > 1);
  assert.equal(splitWord(address).join(""), address);
});

test("a paid order's invoice has no due date; an unpaid one keeps it", () => {
  const invoice = (paymentStatus: string) =>
    buildOrderInvoiceData(
      {
        orderNumber: "ORD000001",
        createdAt: "2026-12-29T12:00:00.000Z",
        paymentStatus,
        paymentMethod: "bank_transfer",
        items: [],
        shippingAddress: {},
      } as unknown as OrderInvoiceSource,
      {},
    );
  assert.equal(invoice("paid").dueDate, undefined);
  assert.ok(invoice("pending").dueDate);
});
