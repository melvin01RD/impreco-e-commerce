import assert from "node:assert/strict";
import { test } from "node:test";
import { buildE32ForSigning, type E32SigningData } from "../../lib/fiscal/issuance/e32-unsigned";
import type { FiscalSnapshot } from "../../lib/fiscal/core/snapshot";
const snapshot: FiscalSnapshot = {
  version:1, type:"E32", source:{kind:"order",id:"feedface00000000000000a1",reference:"QA-SYNTH-XML-A"},
  issuer:{taxId:"000000000",legalName:"EMISOR SINTETICO"}, buyer:{}, currency:"DOP",
  lines:[{id:"1",description:"Artículo & \"QA\"",quantity:"1",unitPrice:"123.00",treatment:"taxable",rate:"18",priceIncludesTax:false,discount:"0.00",base:"123.00",tax:"22.14",total:"145.14",classificationReference:"ITBIS 18%"}],
  totals:{base:"123.00",tax:"22.14",total:"145.14",nonBillable:"0.00"},ruleVersion:"dev"
};
const data:E32SigningData={encf:"E320000000001", issuerAddress:"Calle Principal 1, Santo Domingo", issuedOn:"2026-12-04",paymentType:"1",signedAt:"04-12-2026 19:12:01"};
test("E32 prefirma: campos esenciales, totales, escaping, tasa sin ITBIS incluido",()=>{
 const xml=buildE32ForSigning(snapshot,data);
 for(const field of ["<TipoeCF>32</TipoeCF>","<eNCF>E320000000001</eNCF>","<IndicadorMontoGravado>0</IndicadorMontoGravado>","<TipoIngresos>01</TipoIngresos>","<TipoPago>1</TipoPago>","<DireccionEmisor>","<FechaEmision>04-12-2026</FechaEmision>","<MontoGravadoI1>123.00</MontoGravadoI1>","<ITBIS1>18</ITBIS1>","<TotalITBIS1>22.14</TotalITBIS1>","<FechaHoraFirma>04-12-2026 19:12:01</FechaHoraFirma>","Artículo &amp; &quot;QA&quot;"]) assert.ok(xml.includes(field),field);
 assert.ok(!xml.includes("<Signature>"));
});
test("rechaza encf invalido",()=>assert.throws(()=>buildE32ForSigning(snapshot,{...data,encf:"E310000000001"}),/ENCF_E32_INVALIDO/));
test("rechaza XML no compatible con piloto",()=>assert.throws(()=>buildE32ForSigning({...snapshot, lines:[{...snapshot.lines[0],discount:"5.00"}]},data),/OPERACION_NO_SOPORTADA/));
test("rechaza desajuste de ITBIS",()=>assert.throws(()=>buildE32ForSigning({...snapshot,lines:[{...snapshot.lines[0],tax:"22.13"}]},data),/DESCUADRE_LINEA_FISCAL/));
test("rechaza fecha invalida",()=>assert.throws(()=>buildE32ForSigning(snapshot,{...data,issuedOn:"2026-02-30"}),/FECHA_INVALIDA/));
test("rechaza credito sin vencimiento",()=>assert.throws(()=>buildE32ForSigning(snapshot,{...data,paymentType:"2"}),/FECHA_PAGO_REQUERIDA/));
test("rechaza >=250000 en flujo de resumen",()=>assert.throws(()=>buildE32ForSigning({...snapshot,totals:{...snapshot.totals,total:"250000.00"}},data),/E32_MAYOR_IGUAL/));
