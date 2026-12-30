import { ORDER_STATUS, PAYMENT_STATUS } from "@/config/app.config";

/**
 * Payment by bank transfer or cash deposit into the store's own account.
 *
 * The order is written unpaid, the shopper is shown where to send the money,
 * may attach the bank's receipt, and an admin confirms the payment after
 * checking the bank. Nothing here ever marks an order paid.
 *
 * Free of server imports: the settings screen, the checkout and the routes
 * share these rules.
 */

/** The same id the admin's manual orders already use for a transfer. */
export const BANK_TRANSFER_METHOD = "bank_transfer";

export const BANK_ACCOUNT_TYPES = ["checking", "savings"] as const;
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number];

export interface BankTransferAccount {
  bankName: string;
  accountType: BankAccountType;
  accountNumber: string;
  holderName: string;
  /** RNC or cédula of the holder, which some banks ask the payer for. */
  holderId?: string;
}

export interface BankTransferSettings {
  enabled?: boolean;
  accounts?: BankTransferAccount[];
  instructions?: string;
  /** Hours an order waits for its payment; 0 waits for ever. */
  expiryHours?: number;
}

export const MAX_BANK_ACCOUNTS = 10;
export const MAX_BANK_INSTRUCTIONS = 1000;
export const DEFAULT_BANK_TRANSFER_EXPIRY_HOURS = 48;
export const MAX_BANK_TRANSFER_EXPIRY_HOURS = 720;

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

/** Why an account cannot be offered to shoppers, or null when it can. */
export function bankAccountProblem(
  account: Partial<BankTransferAccount> | null | undefined,
): "bankName" | "accountNumber" | "holderName" | null {
  if (!text(account?.bankName)) return "bankName";
  if (!/\d{4,}/.test(text(account?.accountNumber).replace(/[\s-]/g, ""))) {
    return "accountNumber";
  }
  if (!text(account?.holderName)) return "holderName";
  return null;
}

/** The accounts a shopper can pay into, clean. Incomplete ones are left out. */
export function usableBankAccounts(
  settings: BankTransferSettings | null | undefined,
): BankTransferAccount[] {
  return (settings?.accounts ?? [])
    .filter((account) => bankAccountProblem(account) === null)
    .map((account) => ({
      bankName: text(account.bankName),
      accountType: account.accountType === "savings" ? "savings" : "checking",
      accountNumber: text(account.accountNumber),
      holderName: text(account.holderName),
      ...(text(account.holderId) ? { holderId: text(account.holderId) } : {}),
    }));
}

/** Switched on, and with somewhere to send the money. */
export function isBankTransferReady(
  settings: BankTransferSettings | null | undefined,
): boolean {
  return Boolean(settings?.enabled) && usableBankAccounts(settings).length > 0;
}

export function bankTransferExpiryHours(
  settings: BankTransferSettings | null | undefined,
): number {
  const hours = settings?.expiryHours;
  return typeof hours === "number" && Number.isFinite(hours) && hours >= 0
    ? Math.min(hours, MAX_BANK_TRANSFER_EXPIRY_HOURS)
    : DEFAULT_BANK_TRANSFER_EXPIRY_HOURS;
}

/** When an order placed `from` stops waiting; undefined when it never does. */
export function bankTransferDueAt(
  settings: BankTransferSettings | null | undefined,
  from: Date = new Date(),
): Date | undefined {
  const hours = bankTransferExpiryHours(settings);
  return hours > 0 ? new Date(from.getTime() + hours * 3_600_000) : undefined;
}

/** What the order remembers about its transfer. */
export interface OrderBankTransfer {
  dueAt?: Date | string;
  receipt?: {
    key: string;
    filename: string;
    mimeType: string;
    size: number;
    uploadedAt: Date | string;
  };
}

type BankTransferOrder = {
  status?: string;
  paymentStatus?: string;
  paymentMethod?: string | null;
  bankTransfer?: OrderBankTransfer | null;
};

/** A storefront order still waiting for an admin to confirm its transfer. */
export function isAwaitingBankTransfer(order: BankTransferOrder): boolean {
  return (
    order.paymentMethod === BANK_TRANSFER_METHOD &&
    Boolean(order.bankTransfer) &&
    order.paymentStatus === PAYMENT_STATUS.PENDING &&
    order.status !== ORDER_STATUS.CANCELLED
  );
}

export const BANK_RECEIPT_KEY_PREFIX = "bank-transfer-receipts/";
export const BANK_RECEIPT_MAX_SIZE_MB = 10;
export const BANK_RECEIPT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export const BANK_RECEIPT_ACCEPT = BANK_RECEIPT_MIME_TYPES.join(",");

/**
 * What a file really is, read from its first bytes. A guest may send one, so
 * the type the browser claims is not taken on trust.
 */
export function detectReceiptType(
  bytes: Uint8Array,
): (typeof BANK_RECEIPT_MIME_TYPES)[number] | null {
  const starts = (signature: number[], at = 0) =>
    signature.every((byte, index) => bytes[at + index] === byte);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}
