import "server-only";
import * as z from "zod";
import { connectDB } from "@/lib/db";
import { runTransaction, TransactionOutcomeUnknownError } from "@/lib/db-transaction";
import { FiscalIssuer } from "@/models/fiscal-issuer.model";
import { FiscalSequenceControl } from "@/models/fiscal-sequence-control.model";
import { FiscalSequenceRange } from "@/models/fiscal-sequence-range.model";
import { validateRangeDefinition } from "./rules.mjs";

/**
 * H1-A: solo registro de borradores sin autorización de consumo.
 * AÚN no hay route HTTP que invoque esta función.
 * La activación y la reserva se desarrollan después de migrar FiscalInvoice
 * y de conciliar Odoo + TesteCF (H1-B). Nunca llamar DGII aquí.
 */
const issuerDraftSchema = z.object({
  environment: z.literal("testecf"),
  issuerTaxId: z.string().regex(/^(\d{9}|\d{11})$/),
  legalName: z.string().trim().min(2).max(200),
  authorizationReference: z.string().trim().min(8).max(250).optional(),
}).strict();

export async function registerIssuerDraft(raw: unknown, actorId: string) {
  if (!actorId || actorId.length > 120) throw new Error("ACTOR_FISCAL_REQUERIDO");
  const data = issuerDraftSchema.parse(raw);
  await connectDB();
  const existing = await FiscalIssuer.findOne({ environment: data.environment, issuerTaxId: data.issuerTaxId }).lean();
  if (existing) {
    if (existing.legalName !== data.legalName) throw new Error("EMISOR_EXISTE_CON_OTRO_NOMBRE");
    return { id: String(existing._id), status: existing.status, replayed: true };
  }
  try {
    const created = await FiscalIssuer.create({ ...data, createdBy: actorId, status: "draft" });
    return { id: String(created._id), status: "draft" as const, replayed: false };
  } catch (error) {
    if ((error as { code?: number } | null)?.code === 11000) {
      const replay = await FiscalIssuer.findOne({ environment: data.environment, issuerTaxId: data.issuerTaxId }).lean();
      if (replay && replay.legalName === data.legalName) return { id: String(replay._id), status: replay.status, replayed: true };
    }
    throw error;
  }
}

const draftSchema = z.object({
  environment: z.literal("testecf"),
  issuerTaxId: z.string().regex(/^(\d{9}|\d{11})$/),
  type: z.enum(["E31", "E32", "E33", "E34"]),
  startNumber: z.number().int().min(1).max(9999999999),
  endNumber: z.number().int().min(1).max(9999999999),
  validFrom: z.iso.date().nullable().optional(),
  expiresOn: z.iso.date().nullable().optional(),
  authorizationReference: z.string().trim().min(8).max(250),
  authorizationEvidenceSha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export async function registerSequenceRangeDraft(raw: unknown, actorId: string) {
  if (!actorId || actorId.length > 120) throw new Error("ACTOR_FISCAL_REQUERIDO");
  const parsed = draftSchema.parse(raw);
  const rules = validateRangeDefinition(parsed);
  // Zod ya validó los discriminantes; rules.mjs valida reglas adicionales
  // pero su declaración JS infiere string genérico en vez de los literales.
  const identity = { environment: parsed.environment, issuerTaxId: rules.issuerTaxId, type: parsed.type };
  const rangeKey = { ...identity, startNumber: rules.startNumber, endNumber: rules.endNumber };
  await connectDB();

  const readReplay = async () => {
    const existing = await FiscalSequenceRange.findOne(rangeKey).lean();
    if (!existing) return null;
    if (existing.authorizationReference !== parsed.authorizationReference ||
      existing.authorizationEvidenceSha256 !== parsed.authorizationEvidenceSha256) {
      throw new Error("RANGO_EXISTE_CON_EVIDENCIA_DIFERENTE");
    }
    return { id: String(existing._id), state: existing.state, replayed: true };
  };
  const found = await readReplay();
  if (found) return found;
  try {
    return await runTransaction("fiscal.sequence.draft", async session => {
      const issuer = await FiscalIssuer.findOne({ environment: identity.environment, issuerTaxId: identity.issuerTaxId }).session(session).lean();
      if (!issuer || issuer.status === "suspended") throw new Error("EMISOR_NO_CONFIGURADO");

      // Contención de todos los cambios de rangos del mismo RNC/tipo/ambiente.
      const control = await FiscalSequenceControl.findOne(identity).session(session).lean();
      if (control) {
        const claimed = await FiscalSequenceControl.updateOne({ ...identity, version: control.version }, { $inc: { version: 1 } }, { session });
        if (claimed.modifiedCount !== 1) throw new Error("CONTENCION_DE_CONTROL_DE_RANGO");
      } else {
        await FiscalSequenceControl.create([{ ...identity, version: 0, state: "frozen" }], { session });
      }

      // Incluso rangos suspendidos/agotados no pueden redefinirse con solapamiento.
      const overlap = await FiscalSequenceRange.exists({
        ...identity,
        startNumber: { $lte: rules.endNumber },
        endNumber: { $gte: rules.startNumber },
      }).session(session);
      if (overlap) throw new Error("RANGOS_SUPERPUESTOS");

      const [created] = await FiscalSequenceRange.create([{
        ...rules, environment: parsed.environment, type: parsed.type,
        authorizationReference: parsed.authorizationReference,
        authorizationEvidenceSha256: parsed.authorizationEvidenceSha256,
        state: "draft", authorizationVerified: false,
        exclusiveOwnershipVerified: false, reconciled: false,
        createdBy: actorId,
      }], { session });
      return { id: String(created._id), state: "draft" as const, replayed: false };
    });
  } catch (error) {
    if (error instanceof TransactionOutcomeUnknownError ||
      (error as { code?: number } | null)?.code === 11000) {
      const replay = await readReplay();
      if (replay) return replay;
    }
    throw error;
  }
}
