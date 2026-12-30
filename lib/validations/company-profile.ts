import * as z from "zod";

/**
 * Who a customer buys as: a person, or a private company with its own RNC.
 *
 * Its own module, free of the barrel's imports, because the register form in
 * the storefront header runs it in the browser (see `./auth`).
 *
 * State entities are left out on purpose: they are a later sprint, and nothing
 * here decides a tax treatment or a kind of fiscal receipt.
 */
export const ACCOUNT_TYPES = ["individual", "company"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

const DEFAULT_MESSAGES = {
  legalNameRequired: "Enter the company's legal name",
  rncInvalid: "The RNC has 9 digits",
  emailInvalid: "Invalid email address",
  addressRequired: "Enter the company's address",
  tooLong: "Too long",
};
export type CompanyProfileMessages = typeof DEFAULT_MESSAGES;

/**
 * The limits are those of `partySchema` (lib/fiscal/core/party.ts), so what is
 * saved here can go on a fiscal document as it is.
 *
 * The RNC is stored as bare digits, however it was typed. Only its shape is
 * checked: whether it exists and is active is DGII's to say.
 */
export function createCompanyProfileSchema(
  messages: CompanyProfileMessages = DEFAULT_MESSAGES,
) {
  return z.object({
    legalName: z
      .string()
      .trim()
      .min(1, messages.legalNameRequired)
      .max(150, messages.tooLong),
    rnc: z
      .string()
      .max(30, messages.rncInvalid)
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^\d{9}$/, messages.rncInvalid)),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(255, messages.tooLong)
      .pipe(z.email(messages.emailInvalid)),
    address: z
      .string()
      .trim()
      .min(1, messages.addressRequired)
      .max(100, messages.tooLong),
  });
}

export const CompanyProfileSchema = createCompanyProfileSchema();
export type CompanyProfile = z.infer<typeof CompanyProfileSchema>;

/** What the browser sends, at sign-up and from the account page. */
export const AccountProfileSchema = z.discriminatedUnion("accountType", [
  z.object({ accountType: z.literal("individual") }),
  z.object({
    accountType: z.literal("company"),
    company: CompanyProfileSchema,
  }),
]);
export type AccountProfileInput = z.infer<typeof AccountProfileSchema>;

/** The shape both forms hold while they are being filled in. */
export interface AccountProfileFormValues {
  accountType: AccountType;
  company: CompanyProfile;
}

export const EMPTY_COMPANY_PROFILE: CompanyProfile = {
  legalName: "",
  rnc: "",
  email: "",
  address: "",
};
