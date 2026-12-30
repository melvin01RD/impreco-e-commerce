import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Información fiscal pública/configuración, NUNCA material P12 ni claves. */
const schema = new Schema({
  environment: { type: String, enum: ["testecf", "certecf", "production"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true, match: /^(\d{9}|\d{11})$/ },
  legalName: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
  status: { type: String, enum: ["draft", "verified", "suspended"], default: "draft", required: true },
  authorizationReference: { type: String, maxlength: 250 },
  createdBy: { type: String, required: true, immutable: true, maxlength: 120 },
  verifiedBy: { type: String, maxlength: 120 },
  verifiedAt: Date,
}, { timestamps: true, strict: "throw" });
schema.index({ environment: 1, issuerTaxId: 1 }, { unique: true });
schema.index({ status: 1, updatedAt: -1 });
export type FiscalIssuerRecord = InferSchemaType<typeof schema>;
export const FiscalIssuer: Model<FiscalIssuerRecord> = mongoose.models.FiscalIssuer || mongoose.model("FiscalIssuer", schema);
