import 'server-only';
import type { FiscalSnapshot } from '../core/snapshot';
import { validateSnapshotAmounts } from '../core/fiscal-validator';
import { buildUnsignedSalesEcf } from './ecf-sales-core.mjs';
export type SalesEcfSigningData = {encf:string;issuerAddress:string;issuedOn:string;signedAt:string;paymentType:'1'|'2';dueOn?:string;incomeType?:'01'|'02'|'03'|'04'|'05'|'06';itemKindByLine?:Record<string,'1'|'2'>};
/** Siempre revalidar el snapshot sellado antes de generar un XML. Sin E33/E34. */
export function prepareUnsignedSalesEcf(snapshot:FiscalSnapshot, data:SalesEcfSigningData) {
  validateSnapshotAmounts(snapshot);
  return buildUnsignedSalesEcf(snapshot,data) as {xml:string;encf:string;type:'E31'|'E32';total:string;channel:'RFCE'|'ECF';signedAt:string;issuedOn:string};
}
