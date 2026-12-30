import { createHash } from "node:crypto";
import * as z from "zod";
import { withApi } from "@/lib/api/handler";
import { ValidationError } from "@/lib/api/errors";
import { objectIdSchema } from "@/lib/fiscal/manual/contracts";
import { getCaseDetail } from "@/lib/fiscal/manual/service";
import { readManualJson } from "@/lib/fiscal/manual/http";
import { buildE32ForSigning } from "@/lib/fiscal/issuance/e32-unsigned";

const input = z.object({
  encf: z.string().regex(/^E32\d{10}$/),
  itemKind: z.enum(["1", "2"]),
  issuerAddress: z.string().trim().min(5).max(100),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentType: z.enum(["1", "2"]),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict();

/** Sólo prepara XML SIN FIRMA para validación + firma EXTERNAS.
 * NO registra e-NCF como emitido, no cambia estado, NO envía a DGII.
 */
export const POST = withApi<{ id: string }>({ auth: "admin", demo: "block-mutations", rateLimit: { action: "fiscal:prefirma-e32", preset: "moderate" } }, async ({ params, request }) => {
  const id = objectIdSchema.parse(params.id);
  const form = input.parse(await readManualJson(request));
  const detail = await getCaseDetail(id);
  if (detail.type !== "E32" || detail.state !== "PENDIENTE_EMISION" || detail.encf) throw new ValidationError("EXPEDIENTE_NO_APTO_PARA_PREFIRMA");
  const hash = createHash("sha256").update(JSON.stringify(detail.snapshot)).digest("hex");
  if (hash !== detail.snapshotHash) throw new ValidationError("INTEGRIDAD_EXPEDIENTE_INVALIDA");
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santo_Domingo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const get = (type: string) => date.find(p => p.type === type)?.value ?? "00";
  const signedAt = `${get("day")}-${get("month")}-${get("year")} ${get("hour")}:${get("minute")}:${get("second")}`;
  let xml: string;
  try { xml = buildE32ForSigning(detail.snapshot, { ...form, signedAt }); }
  catch (e) { throw new ValidationError((e as Error).message); }
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="E32_${form.encf}_PREFIRMA_NO_EMITIDO.xml"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
});
