import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bankTransferDueAt,
  detectReceiptType,
  isAwaitingBankTransfer,
  isBankTransferReady,
  usableBankAccounts,
} from "@/lib/payments/bank-transfer";
import { getFulfillmentPaymentBlock } from "@/lib/orders/fulfillment-payment-gate";

const account = {
  bankName: " Banco Ficticio ",
  accountType: "savings" as const,
  accountNumber: "000-000000-1",
  holderName: "Empresa Ficticia SRL",
};

test("the method needs its switch and a complete account", () => {
  assert.equal(isBankTransferReady({ enabled: true, accounts: [account] }), true);
  assert.equal(isBankTransferReady({ enabled: false, accounts: [account] }), false);
  assert.equal(isBankTransferReady({ enabled: true, accounts: [] }), false);
  for (const missing of ["bankName", "accountNumber", "holderName"]) {
    const accounts = [{ ...account, [missing]: " " }];
    assert.equal(isBankTransferReady({ enabled: true, accounts }), false, missing);
  }
  assert.equal(usableBankAccounts({ accounts: [account] })[0].bankName, "Banco Ficticio");
});

test("an order waits 48 hours unless the store says otherwise", () => {
  const from = new Date("2026-01-01T00:00:00Z");
  assert.equal(bankTransferDueAt({}, from)?.toISOString(), "2026-01-03T00:00:00.000Z");
  assert.equal(bankTransferDueAt({ expiryHours: 0 }, from), undefined);
});

test("a receipt is what its bytes say, not its name", () => {
  assert.equal(detectReceiptType(Buffer.from("%PDF-1.7")), "application/pdf");
  assert.equal(detectReceiptType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(detectReceiptType(Buffer.from("<html><script>")), null);
  assert.equal(detectReceiptType(Buffer.from("")), null);
});

test("a storefront transfer ships only once it is paid", () => {
  const order = {
    status: "pending",
    paymentStatus: "pending",
    paymentMethod: "bank_transfer",
    bankTransfer: {},
  };
  assert.equal(isAwaitingBankTransfer(order), true);
  assert.ok(getFulfillmentPaymentBlock(order, null));
  assert.equal(getFulfillmentPaymentBlock({ ...order, paymentStatus: "paid" }, null), null);
  // An order the store recorded by hand stays its own call.
  assert.equal(getFulfillmentPaymentBlock({ ...order, bankTransfer: undefined }, null), null);
});
