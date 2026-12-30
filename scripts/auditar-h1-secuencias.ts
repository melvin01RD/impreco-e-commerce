/** Inspección local de esquemas; cero conexiones a Mongo, cero mutaciones. */
import { FiscalIssuer } from "../models/fiscal-issuer.model";
import { FiscalSequenceControl } from "../models/fiscal-sequence-control.model";
import { FiscalSequenceRange } from "../models/fiscal-sequence-range.model";
import { FiscalSequenceReservation } from "../models/fiscal-sequence-reservation.model";
import { FiscalSequenceHistory } from "../models/fiscal-sequence-history.model";

const models = [FiscalIssuer, FiscalSequenceControl, FiscalSequenceRange, FiscalSequenceReservation, FiscalSequenceHistory];
for (const model of models) {
  const indexes = model.schema.indexes();
  const unique = indexes.filter(([, options]) => options.unique).length;
  if (indexes.some(([, options]) => options.expireAfterSeconds !== undefined)) throw new Error("H1_TTL_PROHIBIDO");
  console.log(`${model.modelName}: ${indexes.length} índices declarados (${unique} únicos), sin TTL`);
}
if (new FiscalSequenceRange().state !== "draft") {
  throw new Error("H1_RANGO_NO_BLOQUEADO_POR_DEFECTO");
}
console.log("H1_AUDITORIA_ESTRUCTURAL_OK | SOLO LECTURA | índices aún no creados en MongoDB");
