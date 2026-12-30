import { withApi, type ApiSession } from "@/lib/api/handler";
import { ValidationError } from "@/lib/api/errors";
import { notFoundResponse, successResponse } from "@/lib/api/response";
import { readBankTransferToken } from "@/lib/payments/preorder-balance-link";
import {
  attachBankTransferReceipt,
  getBankTransferView,
  type BankTransferAccess,
} from "@/lib/orders/bank-transfer-order";

/**
 * Where to send an order's transfer (GET), and the receipt for it (POST).
 *
 * Open to the shopper the order belongs to, and to whoever holds the link
 * signed for it (`?token=`), which is all a guest has.
 */
function resolveAccess(
  request: Request,
  orderId: string,
  session: ApiSession | null,
): BankTransferAccess | null {
  const token = new URL(request.url).searchParams.get("token");
  if (readBankTransferToken(token) === orderId) return { orderId, viaLink: true };
  return session ? { orderId, customerId: session.user.id } : null;
}

export const GET = withApi<{ id: string }>(
  {
    auth: "optional",
    rateLimit: { action: "orders:bank-transfer:view", preset: "lenient" },
  },
  async ({ request, params, session }) => {
    const access = resolveAccess(request, params.id, session);
    const view = access && (await getBankTransferView(access));
    return view ? successResponse(view) : notFoundResponse("Order");
  },
);

export const POST = withApi<{ id: string }>(
  {
    auth: "optional",
    rateLimit: { action: "orders:bank-transfer:receipt", preset: "moderate" },
  },
  async ({ request, params, session }) => {
    const access = resolveAccess(request, params.id, session);
    if (!access || !(await getBankTransferView(access))) {
      return notFoundResponse("Order");
    }
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new ValidationError("No file provided");
    return successResponse(await attachBankTransferReceipt(access, file));
  },
);
