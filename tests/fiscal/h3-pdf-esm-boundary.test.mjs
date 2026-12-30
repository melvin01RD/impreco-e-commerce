import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const from=(name)=>readFileSync(new URL(name,import.meta.url),'utf8');
const wrapper=from('../../lib/fiscal/representation/pdf-testecf.ts');
const runtime=from('../../lib/fiscal/representation/pdf-testecf-runtime.mjs');
const core=from('../../lib/fiscal/representation/pdf-testecf-core.mjs');
const smoke=from('../../scripts/h3-comprobar-pdf-esm.mjs');
test('H3-PDF01: wrapper TypeScript mantiene import nativo ESM',()=>{
 assert.match(wrapper,/export async function renderTestecfFiscalPdf\(/);
 assert.match(wrapper,/Promise<Buffer>/);assert.doesNotMatch(wrapper,/from\s*['"]@react-pdf\/renderer['"]/);
 assert.match(wrapper,/import\('\.\/pdf-testecf-runtime\.mjs'\)/);
});
test('H3-PDF02: renderizador ESM y sin CommonJS',()=>{
 assert.match(runtime,/from\s*['"]@react-pdf\/renderer['"]/);
 assert.doesNotMatch(runtime,/require\s*\(\s*['"]@react-pdf\/renderer/);
 assert.match(runtime,/export async function renderTestecfFiscalPdfEsm\(/);
});
test('H3-PDF03: QR validado desde timbre fiscal, no por substring',()=>{
 assert.match(core,/H3_PDF_QR_NO_TESTECF|fail\('QR_NO_TESTECF'\)/);
 assert.match(core,/buildTestecfTimbre\(/);
 assert.match(runtime,/prepareTestecfPdf\(snapshot,meta\)/);
 assert.match(runtime,/QRCode\.toDataURL\(meta\.qrUrl/);
});
test('H3-PDF04: banner NO EMITIDO y sin estados aceptados ficticios',()=>{
 assert.match(runtime,/NO EMITIDO/);
 assert.match(runtime,/displayFiscalState\('unverified'\)/);
 assert.doesNotMatch(runtime,/fetch\s*\(/);
});
test('H3-PDF05: PDF largo y corto sin escritura ni red',()=>{
 assert.match(smoke,/\['E32',80\]/);
 assert.match(smoke,/H3_PDF_ESM_OK/);
 assert.doesNotMatch(smoke,/\bfetch\s*\(/);
 assert.doesNotMatch(smoke,/mongoose|connectDB|XMLHttpRequest/);
});
