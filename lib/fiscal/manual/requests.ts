import "server-only";
import { ORDER_STATUS } from "@/config/app.config";
import { NotFoundError } from "@/lib/api/errors";
import { placedOrderMatch } from "@/lib/orders/order-payment-status";
import type { FiscalInvoiceRequest } from "@/lib/validations/fiscal-invoice-request";
import { FiscalCase } from "@/models/fiscal-case.model";
import { Order } from "@/models/order.model";

/** The order a fiscal case is prepared from, and what its shopper asked for. */
export interface CaseSource {
  _id: string;
  orderNumber: string;
  currency?: string;
  status: string;
  items: { name: string; price: number; quantity: number }[];
  subtotal: number;
  discount: number;
  tax: number;
  shippingCost: number;
  total: number;
  fiscalInvoiceRequest?: FiscalInvoiceRequest;
}

export async function getCaseSource(orderId: string): Promise<CaseSource> {
  const order = await Order.findById(orderId)
    .select("orderNumber currency status items.name items.price items.quantity subtotal discount tax shippingCost total fiscalInvoiceRequest")
    .lean();
  if (!order) throw new NotFoundError("Pedido");
  return JSON.parse(JSON.stringify(order));
}

export interface PendingFiscalRequest {
  _id: string;
  orderNumber: string;
  createdAt: string;
  currency?: string;
  total: number;
  paymentStatus: string;
  fiscalInvoiceRequest: FiscalInvoiceRequest;
}

export const PENDING_REQUESTS_LIMIT = 50;

/** Orders whose shopper asked for a fiscal invoice and that have no case yet, oldest first. */
export async function listPendingFiscalRequests(): Promise<PendingFiscalRequest[]> {
  const orders = await Order.find({
    "fiscalInvoiceRequest.taxId": { $exists: true },
    status: { $ne: ORDER_STATUS.CANCELLED },
    _id: { $nin: await FiscalCase.distinct("orderId") },
    ...placedOrderMatch(),
  })
    .select("orderNumber createdAt currency total paymentStatus fiscalInvoiceRequest")
    .sort({ createdAt: 1 })
    .limit(PENDING_REQUESTS_LIMIT)
    .lean();
  return JSON.parse(JSON.stringify(orders));
}
