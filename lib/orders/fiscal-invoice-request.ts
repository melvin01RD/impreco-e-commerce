import "server-only";
import { CustomerProfile } from "@/models";
import type {
  FiscalInvoiceRequest,
  FiscalInvoiceRequestInput,
} from "@/lib/validations/fiscal-invoice-request";

/**
 * What the order keeps of a fiscal invoice request: a copy, so editing the
 * profile later does not change an order already placed.
 *
 * `userId` is the signed-in shopper only. A guest whose email matches an
 * account must not be given that account's company details.
 */
export async function resolveFiscalInvoiceRequest(
  input: FiscalInvoiceRequestInput | undefined,
  userId: string | undefined,
): Promise<FiscalInvoiceRequest | undefined> {
  if (!input) return undefined;
  const profile = userId
    ? await CustomerProfile.findOne({ userId }, { accountType: 1, company: 1 }).lean()
    : null;
  const company = profile?.accountType === "company" ? profile.company : undefined;
  return company?.rnc === input.taxId
    ? { ...input, email: company.email, address: company.address }
    : { ...input };
}
