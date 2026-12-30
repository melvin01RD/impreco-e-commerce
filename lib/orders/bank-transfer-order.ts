import "server-only";

import { Types } from "mongoose";
import { Order } from "@/models";
import { getSettingsLean } from "@/models/settings.model";
import { NotFoundError, ValidationError } from "@/lib/api/errors";
import { ORDER_STATUS, PAYMENT_STATUS } from "@/config/app.config";
import { quantizeToCurrency } from "@/lib/intl/money";
import { getStorageConfig, getStorageService } from "@/lib/storage";
import { isStorageConfigured } from "@/lib/storage/storage-readiness";
import { createSystemAuditContext } from "@/lib/audit";
import { cancelOrderForCustomer } from "@/lib/orders/customer-cancel";
import {
  notifyAdminsPaymentAnomaly,
  notifyOrderStatus,
} from "@/lib/notifications/notifications";
import {
  BANK_RECEIPT_KEY_PREFIX,
  BANK_RECEIPT_MAX_SIZE_MB,
  BANK_TRANSFER_METHOD,
  detectReceiptType,
  isAwaitingBankTransfer,
  usableBankAccounts,
  type BankTransferAccount,
  type OrderBankTransfer,
} from "@/lib/payments/bank-transfer";

/** An order's transfer as its shopper sees it. Never names an address or items. */
export interface BankTransferView {
  orderId: string;
  orderNumber: string;
  state: "awaiting" | "paid" | "cancelled";
  amount: number;
  currency: string;
  dueAt?: string;
  accounts: BankTransferAccount[];
  instructions?: string;
  receipt?: { filename: string; uploadedAt: string };
  /** False while the store has no file storage to keep a receipt in. */
  canUploadReceipt: boolean;
}

type TransferOrder = {
  _id: Types.ObjectId;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  currency?: string;
  storeCredit?: { applied?: number } | null;
  bankTransfer?: OrderBankTransfer | null;
};

const FIELDS =
  "orderNumber status paymentStatus paymentMethod total currency storeCredit.applied bankTransfer";

const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * Who is asking, already proven: the holder of a link signed for this order,
 * or the signed-in shopper it belongs to.
 */
export type BankTransferAccess =
  | { orderId: string; viaLink: true }
  | { orderId: string; customerId: string };

function accessFilter(access: BankTransferAccess): Record<string, unknown> {
  return {
    _id: access.orderId,
    paymentMethod: BANK_TRANSFER_METHOD,
    bankTransfer: { $exists: true },
    ...("customerId" in access ? { customerId: access.customerId } : {}),
  };
}

async function toView(order: TransferOrder): Promise<BankTransferView> {
  const settings = await getSettingsLean();
  const transfer = settings.payment?.bank_transfer;
  const currency = order.currency || settings.general?.defaultCurrency || "USD";
  const awaiting = isAwaitingBankTransfer(order);
  const receipt = order.bankTransfer?.receipt;
  const storage = await getStorageConfig();
  return {
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    state: awaiting
      ? "awaiting"
      : order.status === ORDER_STATUS.CANCELLED
        ? "cancelled"
        : "paid",
    amount: quantizeToCurrency(
      Math.max(0, order.total - Number(order.storeCredit?.applied || 0)),
      currency,
    ),
    currency,
    dueAt: order.bankTransfer?.dueAt ? iso(order.bankTransfer.dueAt) : undefined,
    // Today's accounts, so one the store closed is never shown. Switching the
    // method off stops new orders, not the ones already waiting to pay.
    accounts: awaiting ? usableBankAccounts(transfer) : [],
    instructions: awaiting ? transfer?.instructions?.trim() || undefined : undefined,
    receipt: receipt
      ? { filename: receipt.filename, uploadedAt: iso(receipt.uploadedAt) }
      : undefined,
    canUploadReceipt:
      awaiting &&
      isStorageConfigured(storage.provider, (field) => Boolean(storage[field])),
  };
}

export async function getBankTransferView(
  access: BankTransferAccess,
): Promise<BankTransferView | null> {
  if (!Types.ObjectId.isValid(access.orderId)) return null;
  const order = await Order.findOne(accessFilter(access))
    .select(FIELDS)
    .lean<TransferOrder | null>();
  return order ? toView(order) : null;
}

/**
 * Attach the bank's receipt, replacing an earlier one. It proves nothing by
 * itself: an admin still checks the bank before marking the order paid.
 */
export async function attachBankTransferReceipt(
  access: BankTransferAccess,
  file: File,
): Promise<BankTransferView> {
  if (file.size === 0 || file.size > BANK_RECEIPT_MAX_SIZE_MB * 1024 * 1024) {
    throw new ValidationError(
      `The receipt must be a file of up to ${BANK_RECEIPT_MAX_SIZE_MB} MB`,
    );
  }
  const before = await Order.findOne(accessFilter(access))
    .select(FIELDS)
    .lean<TransferOrder | null>();
  if (!before) throw new NotFoundError("Order");
  if (!isAwaitingBankTransfer(before)) {
    throw new ValidationError("This order is not waiting for a transfer");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = detectReceiptType(buffer);
  if (!mimeType) throw new ValidationError("Use a PDF, PNG, JPG or WebP file");

  const storage = await getStorageService();
  const stored = await storage.uploadPrivateFile(buffer, {
    fileName: file.name,
    contentType: mimeType,
    fileSize: buffer.length,
    customPath: BANK_RECEIPT_KEY_PREFIX,
    metadata: { orderId: String(before._id), purpose: "bank-transfer-receipt" },
  });

  // Written only while it still waits: the payment may have been confirmed,
  // or the order cancelled, during the upload.
  const order = await Order.findOneAndUpdate(
    {
      ...accessFilter(access),
      paymentStatus: PAYMENT_STATUS.PENDING,
      status: { $ne: ORDER_STATUS.CANCELLED },
    },
    {
      $set: {
        "bankTransfer.receipt": {
          key: stored.key,
          filename: file.name.slice(0, 200) || "receipt",
          mimeType,
          size: buffer.length,
          uploadedAt: new Date(),
        },
      },
    },
    { returnDocument: "after" },
  )
    .select(FIELDS)
    .lean<TransferOrder | null>();

  const unused = order ? before.bankTransfer?.receipt?.key : stored.key;
  if (unused) {
    await storage
      .deletePrivateFile(unused)
      .catch((error) => console.error("Failed to delete an unused receipt:", error));
  }
  if (!order) {
    throw new ValidationError("This order is not waiting for a transfer");
  }

  await notifyAdminsPaymentAnomaly({
    title: "Transfer receipt to review",
    message: `The customer attached a transfer receipt to order #${order.orderNumber}. Check the bank, then mark the order as paid.`,
    link: `/admin/orders/${String(order._id)}`,
    // Once per order: replacing the file is not a second notice.
    dedupeKey: `bank-transfer-receipt:${String(order._id)}`,
  });
  return toView(order);
}

/**
 * Cancel the orders whose time to pay ran out, giving their stock back.
 *
 * An order with a receipt is never cancelled here: the money may be in the
 * bank already, so a person decides.
 */
export async function cancelOverdueBankTransfers(
  { limit = 50, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<{ cancelled: number; failed: number }> {
  const overdue = {
    paymentMethod: BANK_TRANSFER_METHOD,
    status: ORDER_STATUS.PENDING,
    paymentStatus: PAYMENT_STATUS.PENDING,
    "bankTransfer.dueAt": { $lt: now },
    "bankTransfer.receipt": { $exists: false },
  };
  const orders = await Order.find(overdue)
    .sort({ "bankTransfer.dueAt": 1 })
    .limit(limit)
    .select("_id")
    .lean<Array<{ _id: Types.ObjectId }>>();

  let cancelled = 0;
  let failed = 0;
  for (const { _id } of orders) {
    try {
      // The whole condition again: a receipt or a payment that arrived since
      // the read makes this match nothing.
      const result = await cancelOrderForCustomer({
        orderFilter: { ...overdue, _id },
        auditContext: createSystemAuditContext(),
        reason: "The bank transfer was not received in time",
        by: "system",
        allowedStatuses: [ORDER_STATUS.PENDING],
      });
      if (!result) continue;
      cancelled += 1;
      await notifyOrderStatus({
        orderId: String(_id),
        status: ORDER_STATUS.CANCELLED,
      }).catch((error) =>
        console.error("Failed to tell a customer their order expired:", error),
      );
    } catch (error) {
      failed += 1;
      console.error("Failed to cancel an overdue transfer order:", error);
    }
  }
  return { cancelled, failed };
}
