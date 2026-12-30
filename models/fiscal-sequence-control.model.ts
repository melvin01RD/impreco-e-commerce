import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/** Mutex lógico: las modificaciones por RNC/tipo/ambiente compiten sobre UNA fila. */
const schema = new Schema({
  environment: { type: String, enum: ["testecf", "certecf", "production"], required: true, immutable: true },
  issuerTaxId: { type: String, required: true, immutable: true, match: /^(\d{9}|\d{11})$/ },
  type: { type: String, enum: ["E31", "E32", "E33", "E34"], required: true, immutable: true },
  version: { type: Number, required: true, default: 0, min: 0 },
  state: { type: String, enum: ["frozen", "ready"], default: "frozen", required: true },
}, { timestamps: true, strict: "throw" });
schema.index({ environment: 1, issuerTaxId: 1, type: 1 }, { unique: true });
export type FiscalSequenceControlRecord = InferSchemaType<typeof schema>;
export const FiscalSequenceControl: Model<FiscalSequenceControlRecord> = mongoose.models.FiscalSequenceControl || mongoose.model("FiscalSequenceControl", schema);
