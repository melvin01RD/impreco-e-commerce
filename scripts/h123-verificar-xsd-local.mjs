/** Verifica forma E31/E32 en XSD local con Signature de MARCADOR.
 * NO comprueba XMLDSig ni aceptación DGII, y NO transmite a red.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {buildUnsignedSalesEcf} from '../lib/fiscal/issuance/ecf-sales-core.mjs';
const issuer={taxId:'999999999',legalName:'EMISOR SINTETICO - SIN VALOR FISCAL'};
const buyer={taxId:'888888888',legalName:'COMPRADOR SINTETICO - SIN VALOR FISCAL'};
const common={currency:'DOP',source:{kind:'order',id:'qa-sintetico'},issuer,buyer};
const opts=(type)=>({encf:`${type}0000000001`,issuerAddress:'CALLE SINTETICA 1',issuedOn:'2026-12-06',signedAt:'06-12-2026 13:14:00',paymentType:'1'});
const item=(amount,rate,tax)=>({id:'qa-item',description:'SERVICIO SINTETICO',quantity:'1',unitPrice:amount,discount:'0.00',priceIncludesTax:false,treatment:'taxable',rate,base:amount,tax,total:(Number(amount)+Number(tax)).toFixed(2)});
const basic=item('100.00','18','18.00');
const large=item('250000.00','0','0.00');
const cases=[
 {label:'E31 completo / forma',type:'E31',lines:[basic],totals:{base:'100.00',tax:'18.00',total:'118.00',nonBillable:'0.00'},channel:'ECF'},
 {label:'E32 menor a umbral / forma',type:'E32',lines:[basic],totals:{base:'100.00',tax:'18.00',total:'118.00',nonBillable:'0.00'},channel:'RFCE'},
 {label:'E32 en umbral / forma',type:'E32',lines:[large],totals:{base:'250000.00',tax:'0.00',total:'250000.00',nonBillable:'0.00'},channel:'ECF'},
];
const python=process.env.FISCAL_XSD_PYTHON || (process.platform==='win32'?'python':'python3');
for(const c of cases){
 const built=buildUnsignedSalesEcf({...common,type:c.type,lines:c.lines,totals:c.totals},opts(c.type));
 assert.equal(built.channel,c.channel);
 const xml=built.xml.replace(/<\/ECF>\s*$/,'<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></ECF>');
 const validator=spawnSync(python,[resolve('scripts/validate-ecf-xsd.py'),resolve('resources/dgii/xsd/ecf-v1.0-2025-10-16.xsd')],{input:xml,encoding:'utf8',timeout:15000});
 if(validator.error)throw new Error(`Validador Python no disponible: ${validator.error.message}`);
 if(validator.status!==0)throw new Error(`${c.label}: ${(validator.stderr||validator.stdout).slice(0,700)}`);
 console.log('OK_XSD_ESTRUCTURAL:',c.label);
}
console.log('H123_XSD_ESTRUCTURA_3_3: esquema de e-CF verificado con Signature MARCADOR; no firma ni envío DGII.');
