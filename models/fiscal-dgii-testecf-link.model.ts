import mongoose, { Schema } from "mongoose";

/** Verificación anexa al expediente manual; jamás lo convierte en emisión productiva. */
const schema = new Schema({
  caseId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  environment: { type: String, enum: ["testecf"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true },
  encf: { type: String, required: true, immutable: true, match: /^E32\d{10}$/ },
  securityCode: { type: String, required: true, immutable: true },
  snapshotHash: { type: String, required: true, immutable: true },
  signedEcfSha256: { type: String, required: true, immutable: true },
  status: { type: String, enum: ["Aceptado"], required: true, immutable: true },
  dgiiCode: { type: String, required: true, immutable: true },
  sequenceUsed: { type: Boolean, required: true, immutable: true },
  verifiedAt: { type: Date, required: true, immutable: true },
  actorId: { type: String, required: true, immutable: true },
}, { strict: "throw", timestamps: { createdAt: true, updatedAt: false } });
schema.index({ caseId: 1 }, { unique: true });
schema.index({ environment: 1, issuerTaxId: 1, encf: 1 }, { unique: true });
for (const method of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  schema.pre(method, function() { throw new Error("DGII_TESTECF_LINK_IMMUTABLE"); });
}
schema.pre("save", function () { if (!this.isNew) throw new Error("DGII_TESTECF_LINK_IMMUTABLE"); });
schema.pre("bulkWrite", function () { throw new Error("DGII_TESTECF_LINK_IMMUTABLE"); });
export const FiscalDgiiTestecfLink = mongoose.models.FiscalDgiiTestecfLink as mongoose.Model<mongoose.InferSchemaType<typeof schema>> || mongoose.model("FiscalDgiiTestecfLink", schema);
