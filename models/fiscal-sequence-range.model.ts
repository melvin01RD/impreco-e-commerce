import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Rango declarado con evidencia; al importar SIEMPRE se inicia en draft. */
const schema = new Schema({
  environment: { type: String, enum: ["testecf", "certecf", "production"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true, match: /^(\d{9}|\d{11})$/ },
  type: { type: String, enum: ["E31", "E32", "E33", "E34"], required: true, immutable: true },
  startNumber: { type: Number, required: true, immutable: true, min: 1, max: 9999999999, validate: Number.isSafeInteger },
  endNumber: { type: Number, required: true, immutable: true, min: 1, max: 9999999999, validate: Number.isSafeInteger },
  nextNumber: { type: Number, required: true, min: 1, max: 10000000000, validate: Number.isSafeInteger },
  validFrom: { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ },
  expiresOn: { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ },
  state: { type: String, enum: ["draft", "active", "suspended", "expired", "exhausted"], default: "draft", required: true },
  authorizationReference: { type: String, required: true, trim: true, minlength: 8, maxlength: 250, immutable: true },
  authorizationEvidenceSha256: { type: String, required: true, match: /^[a-f\d]{64}$/, immutable: true },
  reconciliationEvidenceSha256: { type: String, match: /^[a-f\d]{64}$/ },
  ownershipEvidenceSha256: { type: String, match: /^[a-f\d]{64}$/ },
  authorizationVerified: { type: Boolean, default: false, required: true },
  exclusiveOwnershipVerified: { type: Boolean, default: false, required: true },
  reconciled: { type: Boolean, default: false, required: true },
  createdBy: { type: String, required: true, immutable: true, maxlength: 120 },
  reviewedBy: { type: String, maxlength: 120 },
  reviewedAt: Date,
}, { timestamps: true, strict: "throw" });
schema.index({ environment: 1, issuerTaxId: 1, type: 1, startNumber: 1, endNumber: 1 }, { unique: true });
schema.index({ environment: 1, issuerTaxId: 1, type: 1, state: 1, startNumber: 1 });
schema.pre("validate", function () {
  if (this.startNumber > this.endNumber || this.nextNumber < this.startNumber || this.nextNumber > this.endNumber + 1) {
    throw new Error("SEQUENCE_RANGE_INVALID");
  }
  if (this.state === "active" && !(this.authorizationVerified && this.exclusiveOwnershipVerified && this.reconciled && this.reviewedBy && this.reviewedAt)) {
    throw new Error("SEQUENCE_RANGE_ACTIVE_WITHOUT_REVIEW");
  }
});
schema.pre(["replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"], function () {
  throw new Error("SEQUENCE_RANGE_IMMUTABLE_HISTORY");
});
schema.pre("bulkWrite", function () { throw new Error("SEQUENCE_RANGE_BULK_FORBIDDEN"); });
export type FiscalSequenceRangeRecord = InferSchemaType<typeof schema>;
export const FiscalSequenceRange: Model<FiscalSequenceRangeRecord> = mongoose.models.FiscalSequenceRange || mongoose.model("FiscalSequenceRange", schema);
