import * as z from "zod";

/**
 * A shopper's request, at checkout, for an invoice they can use for tax
 * (e-CF type 31): whose name and tax id it must carry.
 *
 * Free of server imports, because the checkout form runs it in the browser.
 * Nothing is issued from it: it is what the store copies to DGII by hand.
 */
const DEFAULT_MESSAGES = {
  taxIdInvalid: "Enter a 9-digit RNC or an 11-digit cédula",
  legalNameRequired: "Enter the name or legal name for the invoice",
  tooLong: "Too long",
};
export type FiscalInvoiceRequestMessages = typeof DEFAULT_MESSAGES;

/**
 * The limits are those of `partySchema` (lib/fiscal/core/party.ts). Only the
 * shape of the number is checked: whether it is registered is DGII's to say.
 */
export function createFiscalInvoiceRequestSchema(
  messages: FiscalInvoiceRequestMessages = DEFAULT_MESSAGES,
) {
  return z.object({
    taxId: z
      .string()
      .max(30, messages.taxIdInvalid)
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^(\d{9}|\d{11})$/, messages.taxIdInvalid)),
    legalName: z
      .string()
      .trim()
      .min(1, messages.legalNameRequired)
      .max(150, messages.tooLong),
  });
}

export const FiscalInvoiceRequestSchema = createFiscalInvoiceRequestSchema();
export type FiscalInvoiceRequestInput = z.infer<typeof FiscalInvoiceRequestSchema>;

/**
 * As kept on the order. The email and address come from the shopper's company
 * profile, when the request is for that same company.
 */
export interface FiscalInvoiceRequest extends FiscalInvoiceRequestInput {
  email?: string;
  address?: string;
}
