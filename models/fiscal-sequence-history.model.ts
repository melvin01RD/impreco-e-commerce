import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** e-NCF consumidos fuera de Impreco (Odoo, pruebas previas, etc.), con evidencia. */
const schema = new Schema({
  environment: { type: String, enum: ["testecf", "certecf", "production"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true, match: /^(\d{9}|\d{11})$/ },
  type: { type: String, enum: ["E31", "E32", "E33", "E34"], required: true, immutable: true },
  encf: { type: String, required: true, immutable: true, match: /^E(31|32|33|34)\d{10}$/ },
  sequenceNumber: { type: Number, required: true, immutable: true, min: 1, max: 9999999999 },
  source: { type: String, enum: ["previous-system", "dgii-confirmed", "manual-evidence"], required: true, immutable: true },
  evidenceSha256: { type: String, required: true, immutable: true, match: /^[a-f\d]{64}$/ },
  recordedBy: { type: String, required: true, immutable: true, maxlength: 120 },
  recordedAt: { type: Date, default: Date.now, immutable: true },
}, { strict: "throw" });
schema.index({ environment: 1, issuerTaxId: 1, encf: 1 }, { unique: true });
schema.index({ environment: 1, issuerTaxId: 1, type: 1, sequenceNumber: 1 }, { unique: true });
schema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("SEQUENCE_HISTORY_APPEND_ONLY");
});
schema.pre("bulkWrite", function () { throw new Error("SEQUENCE_HISTORY_BULK_FORBIDDEN"); });
export type FiscalSequenceHistoryRecord = InferSchemaType<typeof schema>;
export const FiscalSequenceHistory: Model<FiscalSequenceHistoryRecord> = mongoose.models.FiscalSequenceHistory || mongoose.model("FiscalSequenceHistory", schema);
