import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Registro permanente: nunca TTL, borrado ni reciclaje silencioso. */
const schema = new Schema({
  environment: { type: String, enum: ["testecf", "certecf", "production"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true, match: /^(\d{9}|\d{11})$/ },
  type: { type: String, enum: ["E31", "E32", "E33", "E34"], required: true, immutable: true },
  rangeId: { type: Schema.Types.ObjectId, ref: "FiscalSequenceRange", required: true, immutable: true },
  sequenceNumber: { type: Number, required: true, min: 1, max: 9999999999, immutable: true },
  encf: { type: String, required: true, match: /^E(31|32|33|34)\d{10}$/, immutable: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: "FiscalInvoice", required: true, immutable: true },
  operationKey: { type: String, required: true, immutable: true, maxlength: 200 },
  snapshotHash: { type: String, required: true, immutable: true, match: /^[a-f\d]{64}$/ },
  requestId: { type: String, required: true, immutable: true, maxlength: 120 },
  state: { type: String, enum: ["reserved", "signed", "submitted", "unknown", "consumed", "blocked", "voided"], default: "reserved", required: true },
  signedXmlSha256: { type: String, match: /^[a-f\d]{64}$/ },
  firstSubmittedAt: Date,
  sequenceUsedByDgii: Boolean,
  createdBy: { type: String, required: true, immutable: true, maxlength: 120 },
}, { timestamps: true, strict: "throw" });
schema.index({ environment: 1, issuerTaxId: 1, type: 1, sequenceNumber: 1 }, { unique: true });
schema.index({ environment: 1, issuerTaxId: 1, encf: 1 }, { unique: true });
schema.index({ environment: 1, issuerTaxId: 1, operationKey: 1 }, { unique: true });
schema.index({ invoiceId: 1 }, { unique: true });
// Reutilizar requestId con otra operación no debe reservar otro número.
schema.index({ environment: 1, issuerTaxId: 1, requestId: 1 }, { unique: true });
schema.index({ rangeId: 1, createdAt: -1 });
schema.pre(["replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("SEQUENCE_RESERVATION_APPEND_ONLY");
});
schema.pre("bulkWrite", function () { throw new Error("SEQUENCE_RESERVATION_BULK_FORBIDDEN"); });
export type FiscalSequenceReservationRecord = InferSchemaType<typeof schema>;
export const FiscalSequenceReservation: Model<FiscalSequenceReservationRecord> = mongoose.models.FiscalSequenceReservation || mongoose.model("FiscalSequenceReservation", schema);
