import 'server-only';
import type {FiscalSnapshot} from '../core/snapshot';

export type FiscalPdfMeta = {
  encf: string;
  qrUrl: string;
  securityCode: string;
  signedAt: string;
  issuedOn: string;
  certificateFingerprint: string;
};

/**
 * El aislamiento ESM evita que tsx/Node carguen React-PDF por require().
 * Los controles del QR, e-NCF y marca NO EMITIDO están en el renderizador.
 */
export async function renderTestecfFiscalPdf(snapshot: FiscalSnapshot, meta: FiscalPdfMeta): Promise<Buffer> {
  const {renderTestecfFiscalPdfEsm} = await import('./pdf-testecf-runtime.mjs');
  const result = await renderTestecfFiscalPdfEsm(snapshot, meta);
  return Buffer.from(result);
}
