import { withApi } from "@/lib/api/handler";
import { objectIdSchema } from "@/lib/fiscal/manual/contracts";
import { manualResponse } from "@/lib/fiscal/manual/http";
import { getCaseSource } from "@/lib/fiscal/manual/requests";
export const GET = withApi({ auth: "admin" }, async ({ request }) => manualResponse(() =>
  getCaseSource(objectIdSchema.parse(request.nextUrl.searchParams.get("orderId")))));
