import { connectDB } from "@/lib/db";
import { ensureCustomerProfile } from "@/lib/customers/customer";
import type { AccountProfileInput } from "@/lib/validations/company-profile";
import { CustomerProfile } from "@/models";

/**
 * Save who a customer buys as. Going back to an individual drops the company's
 * data: nothing should bill a company the customer says they no longer are.
 */
export async function saveAccountProfile(
  userId: string,
  input: AccountProfileInput,
): Promise<void> {
  await connectDB();
  await ensureCustomerProfile(userId);
  await CustomerProfile.updateOne(
    { userId },
    input.accountType === "company"
      ? { $set: { accountType: "company", company: input.company } }
      : { $set: { accountType: "individual" }, $unset: { company: 1 } },
    { runValidators: true },
  );
}
