import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSalesDocumentType } from "@/lib/fiscal/core/document-resolver";
import { validateSalesBuyer } from "@/lib/fiscal/core/fiscal-validator";
import { CheckoutSchema } from "@/lib/validations";
import { FiscalInvoiceRequestSchema } from "@/lib/validations/fiscal-invoice-request";

const request = { taxId: "0-00-00000-0", legalName: " Empresa Ficticia SRL " };

test("an RNC or a cédula is kept as bare digits, and the name trimmed", () => {
  assert.deepEqual(FiscalInvoiceRequestSchema.parse(request), {
    taxId: "000000000",
    legalName: "Empresa Ficticia SRL",
  });
  assert.equal(
    FiscalInvoiceRequestSchema.parse({ ...request, taxId: "000-0000000-0" }).taxId,
    "00000000000",
  );
});

test("other lengths, letters and a missing name are refused", () => {
  for (const taxId of ["", "12345678", "1234567890", "123456789012", "12345678A"]) {
    assert.equal(FiscalInvoiceRequestSchema.safeParse({ ...request, taxId }).success, false, taxId);
  }
  assert.equal(FiscalInvoiceRequestSchema.safeParse({ ...request, legalName: " " }).success, false);
});

test("what checkout accepts can go on an E31", () => {
  const buyer = FiscalInvoiceRequestSchema.parse(request);
  assert.doesNotThrow(() => validateSalesBuyer(resolveSalesDocumentType("E31"), "118.00", buyer));
});

test("the request is optional at checkout and never taken half-filled", () => {
  assert.equal(CheckoutSchema.parse({ paymentMethod: "cod" }).fiscalInvoiceRequest, undefined);
  assert.equal(
    CheckoutSchema.safeParse({ paymentMethod: "cod", fiscalInvoiceRequest: { taxId: "000000000" } }).success,
    false,
  );
});
