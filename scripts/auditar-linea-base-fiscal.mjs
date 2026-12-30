/**
 * Auditoría local ESTÁTICA, sin conexiones ni escritura de datos.
 * No lee .env, certificados, MongoDB ni archivos privados.
 * Se ejecuta en la raíz del proyecto Impreco.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = process.cwd();
const checks = [
  { id:'AUD-01', file:'lib/fiscal/core/document-types.ts', pattern:/ISSUANCE_BLOCKED/, finding:'El bloqueo explícito de emisión permanece en la capa de tipos' },
  { id:'AUD-02', file:'lib/fiscal/services/issuance.ts', pattern:/assertIssuanceImplemented/, finding:'La solicitud de emisión continúa pasando por guard de no implementación' },
  { id:'AUD-03', file:'models/fiscal-invoice.model.ts', pattern:/\[\s*["']sandbox["']\s*,\s*["']production["']\s*\]/, finding:'La identidad de ambiente fiscal sigue siendo sandbox|production' },
  { id:'AUD-04', file:'models/fiscal-outbox.model.ts', pattern:/default\s*:\s*["']blocked["']/, finding:'Outbox existe, pero arranca bloqueada' },
  { id:'AUD-05', file:'lib/fiscal/issuance/e32-unsigned.ts', pattern:/sin descuentos|E32_MAYOR_IGUAL_250000|18%/i, finding:'Generador E32 declara alcance limitado, aún no generalizable' },
  { id:'AUD-06', file:'lib/fiscal/providers/dgii/pkcs12-signer.ts', pattern:/SignedXml|signature|pkcs12|RSA/i, finding:'Existe un motor de firma PKCS12/XMLDSig nativo' },
  { id:'AUD-07', file:'lib/fiscal/providers/dgii/rfce-consult.ts', pattern:/consult|RFCE|timbre/i, finding:'Existe consulta RFCE separada de emisión' },
  { id:'AUD-08', file:'models/fiscal-dgii-testecf-link.model.ts', pattern:/testecf|accepted|Aceptado|encf/i, finding:'Existe modelo de evidencia histórica de vinculación TesteCF' },
];
let observed = 0;
console.log('AUDITORIA_ESTÁTICA_ECF: lectura de código fuente únicamente; no implica aprobación de producto.');
for (const item of checks) {
  const abs = join(root, item.file);
  if (!existsSync(abs)) {
    console.log(`${item.id} | NO_DISPONIBLE | ${item.file}`);
    continue;
  }
  const exists = item.pattern.test(readFileSync(abs, 'utf8'));
  if (exists) observed++;
  console.log(`${item.id} | ${exists ? 'OBSERVADO' : 'CAMBIÓ/REVISAR'} | ${item.finding}`);
}
for (const path of ['models/fiscal-sequence-range.model.ts','models/fiscal-sequence-reservation.model.ts']) {
  console.log(`NUEVO_COMPONENTE | ${existsSync(join(root,path)) ? 'PRESENTE_POR_INSPECCION_DE_RUTA' : 'AÚN_NO_PRESENTE'} | ${path}`);
}
console.log(`RESUMEN: ${observed}/${checks.length} evidencias estáticas observadas. NO se ejecutaron pruebas, ni se verificó comportamiento real ni autorización fiscal.`);
