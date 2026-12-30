import { NextResponse } from "next/server";
import { withApi } from "@/lib/api/handler";
import { isValidObjectId } from "@/lib/api/validate";
import { notFoundResponse } from "@/lib/api/response";
import { STAFF_PERMISSIONS } from "@/config/permissions.config";
import {
  buildStaffOrderScopeFilter,
  mergeScopeFilter,
} from "@/lib/access/staff-scope";
import { getStorageService } from "@/lib/storage";
import { Order } from "@/models";
import {
  BANK_RECEIPT_KEY_PREFIX,
  type OrderBankTransfer,
} from "@/lib/payments/bank-transfer";

/**
 * GET /api/admin/orders/[id]/bank-transfer-receipt
 *
 * Shows the transfer receipt a shopper attached, to whoever may see the order.
 */
export const GET = withApi<{ id: string }>(
  {
    auth: "admin-or-staff",
    staffPermissions: [STAFF_PERMISSIONS.VIEW_ORDERS],
    rateLimit: { action: "admin:orders:transfer-receipt", preset: "lenient" },
  },
  async ({ params, staff }) => {
    if (!isValidObjectId(params.id)) return notFoundResponse("Order");
    const order = await Order.findOne(
      mergeScopeFilter({ _id: params.id }, buildStaffOrderScopeFilter(staff?.scope)),
    )
      .select("bankTransfer")
      .lean<{ bankTransfer?: OrderBankTransfer } | null>();
    const receipt = order?.bankTransfer?.receipt;
    if (!receipt?.key.startsWith(BANK_RECEIPT_KEY_PREFIX)) {
      return notFoundResponse("Receipt");
    }

    let download;
    try {
      const storage = await getStorageService();
      download = await storage.getPrivateDownload(receipt.key, {
        expiresInSeconds: 300,
        filename: receipt.filename,
        disposition: "inline",
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return notFoundResponse("Receipt");
      }
      throw error;
    }
    if (download.kind === "redirect") {
      return NextResponse.redirect(download.url, 302);
    }

    return new Response(download.body, {
      headers: {
        // The type read from the file's own bytes when it was stored.
        "Content-Type": receipt.mimeType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(receipt.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  },
);
