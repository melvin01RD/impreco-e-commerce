/**
 * H3 cierre: QA sin .env, sin certificado, BD, archivos ni llamadas DGII.
 * Prueba E31 (1 línea) y E32 (80 líneas) y cuenta objetos /Type /Page.
 * Uso: node --require ./scripts/lib/finance-cli.cjs --import tsx scripts/h3-comprobar-pdf-esm.mjs
 */
import assert from 'node:assert/strict';
import {buildTestecfTimbre} from '../lib/fiscal/representation/timbre-core.mjs';
const fixture=(type,count)=>{
 const line=(i)=>({id:`qa-${i}`,description:`SERVICIO SINTÉTICO DE PRUEBA ${i} — detalle largo para validar paginación`,
  quantity:'1',unitPrice:'100.00',discount:'0.00',base:'100.00',tax:'18.00',total:'118.00',
  treatment:'taxable',rate:'18',priceIncludesTax:false,classificationReference:'QA'});
 const snapshot={version:1,type,source:{kind:'order',id:`QA-${type}`,reference:`QA-${type}`},currency:'DOP',
  issuer:{taxId:'999999999',legalName:'EMISOR SINTÉTICO DE PRUEBAS'},
  buyer:{taxId:'888888888',legalName:'COMPRADOR SINTÉTICO DE PRUEBAS'},
  lines:Array.from({length:count},(_,i)=>line(i+1)),
  totals:{base:`${count*100}.00`,tax:`${count*18}.00`,total:`${count*118}.00`,nonBillable:'0.00'}};
 const meta={encf:`${type}0000009001`,issuedOn:'06-12-2026',signedAt:'06-12-2026 12:00:00',
  securityCode:'ABC123',certificateFingerprint:'0'.repeat(64)};
 meta.qrUrl=buildTestecfTimbre({environment:'testecf',encf:meta.encf,issuerTaxId:snapshot.issuer.taxId,
  buyerTaxId:snapshot.buyer.taxId,total:snapshot.totals.total,issuedOn:meta.issuedOn,
  signedAt:meta.signedAt,securityCode:meta.securityCode}).url;
 return {snapshot,meta};
};
try{
 assert.notEqual(process.env.NODE_ENV,'production','QA nunca se ejecuta en producción');
 const {renderTestecfFiscalPdf}=await import('../lib/fiscal/representation/pdf-testecf.ts');
 for(const [type,n] of [['E31',1],['E32',80]]){
  const {snapshot,meta}=fixture(type,n);
  const pdf=await renderTestecfFiscalPdf(snapshot,meta);
  assert.equal(pdf.subarray(0,5).toString('ascii'),'%PDF-');
  const count=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
  assert.ok(count>=(n>1?2:1),`PDF ${type} no tiene las páginas esperadas`);
  assert.ok(pdf.byteLength>1000,`PDF ${type} vacío`);
  console.log(`H3_PDF_ESM_OK: ${type}, ${n} líneas, ${count} páginas, ${pdf.length} bytes, sin escrituras ni DGII`);
 }
}catch(error){console.error('H3_PDF_ESM_ERROR:',error instanceof Error?error.stack:String(error));process.exitCode=1;}
