import { createHash } from "node:crypto";
import { withApi } from "@/lib/api/handler";
import { ValidationError } from "@/lib/api/errors";
import { objectIdSchema } from "@/lib/fiscal/manual/contracts";
import { getCaseDetail } from "@/lib/fiscal/manual/service";
import { buildE32DraftXml } from "@/lib/fiscal/manual/ecf32-draft";

/** Read-only download. This endpoint NEVER signs, issues, reserves e-NCF, or calls DGII. */
export const GET = withApi<{ id: string }>({ auth: "admin" }, async ({ params }) => {
  const id = objectIdSchema.parse(params.id);
  const detail = await getCaseDetail(id);
  if (detail.type !== "E32") throw new ValidationError("SOLO_E32_ADMITIDO_EN_BORRADOR");
  const actualHash = createHash("sha256").update(JSON.stringify(detail.snapshot)).digest("hex");
  if (actualHash !== detail.snapshotHash) throw new ValidationError("INTEGRIDAD_EXPEDIENTE_INVALIDA");
  const xml = buildE32DraftXml(detail.snapshot);
  const ref = String(detail.orderReference).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60);
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="E32_${ref}_BORRADOR_NO_EMITIDO.xml"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
