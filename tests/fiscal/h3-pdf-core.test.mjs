import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareTestecfPdf,paginateFiscalRows} from '../../lib/fiscal/representation/pdf-testecf-core.mjs';
import {buildTestecfTimbre} from '../../lib/fiscal/representation/timbre-core.mjs';
function fixture(type='E31',lines=1){
 const line=(i)=>({id:`l-${i}`,description:`SERVICIO DE PRUEBA ${i}`,quantity:'1',unitPrice:'100.00',
  discount:'0.00',base:'100.00',tax:'18.00',total:'118.00',treatment:'taxable',rate:'18'});
 const snapshot={type,currency:'DOP',issuer:{taxId:'999999999',legalName:'EMISOR DE PRUEBA'},
  buyer:{taxId:'888888888',legalName:'COMPRADOR DE PRUEBA'},lines:Array.from({length:lines},(_,i)=>line(i+1)),
  totals:{base:`${lines*100}.00`,tax:`${lines*18}.00`,total:`${lines*118}.00`,nonBillable:'0.00'}};
 const meta={encf:`${type}0000009001`,securityCode:'AB+123',issuedOn:'2026-12-06',signedAt:'06-12-2026 14:00:00',
   certificateFingerprint:'A'.repeat(64)};
 meta.qrUrl=buildTestecfTimbre({environment:'testecf',encf:meta.encf,issuerTaxId:snapshot.issuer.taxId,
  buyerTaxId:snapshot.buyer.taxId,total:snapshot.totals.total,securityCode:meta.securityCode,
  issuedOn:'06-12-2026',signedAt:meta.signedAt}).url;
 return {snapshot,meta};
}
test('H3-C01: E31 valida QR oficial exacto, datos y desglose',()=>{
 const {snapshot,meta}=fixture('E31');const v=prepareTestecfPdf(snapshot,meta);
 assert.equal(v.channel,'ECF');assert.equal(v.summary.taxable,'100.00');assert.equal(v.summary.exempt,'0.00');
 assert.equal(v.summary.tax,'18.00');assert.equal(v.pages.length,1);assert.equal(v.pages[0].withSummary,true);
});
test('H3-C02: E32 bajo umbral utiliza QR FC y no falsifica aceptación',()=>{
 const {snapshot,meta}=fixture('E32');const v=prepareTestecfPdf(snapshot,meta);
 assert.equal(v.channel,'RFCE');assert.match(meta.qrUrl,/fc\.dgii\.gov\.do\/testecf\/consultatimbrefc/);
});
test('H3-C03: prohíbe QR de host impostor',()=>{
 const {snapshot,meta}=fixture();meta.qrUrl='https://evil.example/?next='+encodeURIComponent(meta.qrUrl);
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_QR_NO_TESTECF/);
});
test('H3-C04: bloquea alteración de importe del QR',()=>{
 const {snapshot,meta}=fixture();meta.qrUrl=meta.qrUrl.replace('118.00','119.00');
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_QR_NO_TESTECF/);
});
test('H3-C05: bloquea e-NCF distinto',()=>{
 const {snapshot,meta}=fixture();meta.encf='E310000009002';
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_QR_NO_TESTECF/);
});
test('H3-C06: bloquea parámetros extra o duplicados',()=>{
 const {snapshot,meta}=fixture();meta.qrUrl+='&codigoseguridad=FAKE00';
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_QR_NO_TESTECF/);
});
test('H3-C07: rechaza documentos E33/E34 en PDF de ventas',()=>{
 const {snapshot,meta}=fixture();snapshot.type='E34';meta.encf='E340000009001';
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_TIPO_INCORRECTO/);
});
test('H3-C08: líneas mixtas, exentas y 18% calculan subtotales',()=>{
 const {snapshot,meta}=fixture('E31');snapshot.lines.push({id:'l2',description:'EXENTO',quantity:'1',unitPrice:'50.00',
  discount:'0.00',base:'50.00',tax:'0.00',total:'50.00',treatment:'exempt',rate:'0'});
 snapshot.totals={base:'150.00',tax:'18.00',total:'168.00',nonBillable:'0.00'};
 meta.qrUrl=buildTestecfTimbre({environment:'testecf',encf:meta.encf,issuerTaxId:snapshot.issuer.taxId,
 buyerTaxId:snapshot.buyer.taxId,total:'168.00',securityCode:meta.securityCode,issuedOn:'06-12-2026',signedAt:meta.signedAt}).url;
 const v=prepareTestecfPdf(snapshot,meta);assert.equal(v.summary.taxable,'100.00');assert.equal(v.summary.exempt,'50.00');
});
test('H3-C09: no permite totales inconsistentes',()=>{
 const {snapshot,meta}=fixture();snapshot.lines[0].tax='17.00';
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_DESCUADRE_LINEA/);
});
test('H3-C10: 1000 líneas no se pierden ni se duplican al paginar',()=>{
 const {snapshot,meta}=fixture('E31',1000);const v=prepareTestecfPdf(snapshot,meta);
 assert.ok(v.pages.length>3);const n=v.pages.reduce((sum,page)=>sum+page.rows.length,0);assert.equal(n,1000);
 assert.equal(v.pages.filter(page=>page.withSummary).length,1);assert.equal(v.pages.at(-1).withSummary,true);
});
test('H3-C11: texto largo y fecha imposible se rechazan',()=>{
 const {snapshot,meta}=fixture();snapshot.lines[0].description='X'.repeat(201);
 assert.throws(()=>prepareTestecfPdf(snapshot,meta),/H3_PDF_TEXTO_INVALIDO/);
 const x=fixture();x.meta.issuedOn='2026-02-30';
 assert.throws(()=>prepareTestecfPdf(x.snapshot,x.meta),/H3_PDF_FECHA_INVALIDA/);
});
test('H3-C12: paginación conserva orden y solo una página de resumen',()=>{
 const rows=Array.from({length:90},(_,i)=>({index:i+1,description:'C'.repeat(100)}));
 const pages=paginateFiscalRows(rows);assert.equal(pages.flatMap(p=>p.rows).map(x=>x.index).join(','),rows.map(x=>x.index).join(','));
 assert.equal(pages.filter(x=>x.withSummary).length,1);
});

test('H3-C13: Fecha de emision de XML firmado DD-MM-AAAA es aceptada',()=>{
 const {snapshot,meta}=fixture('E31');meta.issuedOn='06-12-2026';
 const view=prepareTestecfPdf(snapshot,meta);assert.equal(view.issuedOn,'06-12-2026');
});
test('H3-C14: Fingerprint falso y tasa exenta con ITBIS bloqueados',()=>{
 const a=fixture();a.meta.certificateFingerprint='';
 assert.throws(()=>prepareTestecfPdf(a.snapshot,a.meta),/H3_PDF_FINGERPRINT_INVALIDO/);
 const b=fixture();b.snapshot.lines[0].treatment='exempt';
 assert.throws(()=>prepareTestecfPdf(b.snapshot,b.meta),/H3_PDF_EXENTO_CON_IMPUESTO/);
});
