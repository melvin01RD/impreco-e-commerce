/**
 * Preparación sin E/S de la representación impresa TesteCF.
 * Fuente de verdad: snapshot fiscal sellado + metadatos del XML firmado.
 * El QR NO se acepta solo porque mencione dgii.gov.do: se reconstruye y
 * compara byte a byte con el timbre calculado desde la identidad fiscal.
 * Los XML E33/E34 siguen fuera de esta etapa.
 */
import {buildTestecfTimbre} from './timbre-core.mjs';
const MONEY=/^(0|[1-9]\d{0,13})\.\d{2}$/;
const ENCF=/^E(31|32)\d{10}$/;
const SHA=/^[A-F0-9]{64}$/;
function fail(code){throw new Error(`H3_PDF_${code}`)}
function cents(value){if(typeof value!=='string'||!MONEY.test(value))fail('IMPORTE_INVALIDO');return BigInt(value.replace('.',''))}
function print(value){const [whole,decimals]=value.split('.');return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')}.${decimals}`}
function isoToDmy(value){
 // El snapshot del XML firmado usa DD-MM-AAAA; las pruebas preparatorias
 // pueden entregar AAAA-MM-DD. Ambos se validan como fecha real.
 const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value??'');
 const dmy=/^(\d{2})-(\d{2})-(\d{4})$/.exec(value??'');
 if(!iso&&!dmy)fail('FECHA_INVALIDA');
 const y=Number(iso?iso[1]:dmy[3]),month=Number(iso?iso[2]:dmy[2]),day=Number(iso?iso[3]:dmy[1]);
 const check=new Date(Date.UTC(y,month-1,day));
 if(check.getUTCFullYear()!==y||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)fail('FECHA_INVALIDA');
 return `${String(day).padStart(2,'0')}-${String(month).padStart(2,'0')}-${y}`;
}
function textValue(value,max=200){
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))fail('TEXTO_INVALIDO');
 return value.trim();
}
/** Páginas estimadas para filas; react-pdf conserva wrap como salvaguarda. */
export function paginateFiscalRows(rows){
 if(!Array.isArray(rows)||rows.length===0||rows.length>1000)fail('LINEAS_INVALIDAS');
 const pages=[];let current=[],cost=0;
 for(const row of rows){
  // Descripciones largas no fuerzan un renglón de altura fija.
  const words=Math.max(1,Math.ceil(row.description.length/31));
  const height=18+Math.max(0,words-1)*11;
  const capacity=pages.length===0?325:500;
  if(current.length && cost+height>capacity){pages.push({rows:current,withSummary:false});current=[];cost=0;}
  current.push(row);cost+=height;
 }
 pages.push({rows:current,withSummary:cost<=(pages.length===0?105:275)});
 if(!pages[pages.length-1].withSummary)pages.push({rows:[],withSummary:true});
 return pages;
}
export function prepareTestecfPdf(snapshot,meta){
 if(!snapshot || !meta || !ENCF.test(meta.encf??'') || !['E31','E32'].includes(snapshot.type) || snapshot.type!==meta.encf.slice(0,3))fail('TIPO_INCORRECTO');
 if(snapshot.currency!=='DOP')fail('MONEDA_NO_SOPORTADA');
 if(!/^[0-9]{9}$/.test(snapshot.issuer?.taxId??'') || !textValue(snapshot.issuer?.legalName,150))fail('EMISOR_INVALIDO');
 if(!SHA.test(meta.certificateFingerprint??''))fail('FINGERPRINT_INVALIDO');
 if(!/^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(meta.signedAt??''))fail('FIRMA_FECHA_INVALIDA');
 const issuedOn=isoToDmy(meta.issuedOn);
 const expected=buildTestecfTimbre({environment:'testecf',encf:meta.encf,
   issuerTaxId:snapshot.issuer.taxId,buyerTaxId:snapshot.buyer?.taxId??'',total:snapshot.totals?.total,
   issuedOn,signedAt:meta.signedAt,securityCode:meta.securityCode});
 // Igualdad estricta impide hosts falsos, query params extra, códigos ajenos,
 // cambios de monto, duplicados y fragmentos incluso si el URL usa HTTPS.
 if(typeof meta.qrUrl!=='string'||meta.qrUrl!==expected.url)fail('QR_NO_TESTECF');
 if(!Array.isArray(snapshot.lines)||!snapshot.lines.length||snapshot.lines.length>1000)fail('LINEAS_INVALIDAS');
 let base=0n,tax=0n,total=0n,taxable=0n,exempt=0n,rate18=0n,rate16=0n;
 const rows=snapshot.lines.map((line,index)=>{
  const lineBase=cents(line.base),lineTax=cents(line.tax),lineTotal=cents(line.total);
  if(lineBase+lineTax!==lineTotal)fail('DESCUADRE_LINEA');
  if(!['taxable','exempt'].includes(line.treatment))fail('TRATAMIENTO_NO_SOPORTADO');
  if(line.treatment==='exempt' && lineTax!==0n)fail('EXENTO_CON_IMPUESTO');
  if(line.treatment==='taxable' && !['18','16','0'].includes(line.rate))fail('TASA_NO_SOPORTADA');
  if(line.treatment==='taxable'){taxable+=lineBase;if(line.rate==='18')rate18+=lineBase;if(line.rate==='16')rate16+=lineBase;}
  else exempt+=lineBase;
  base+=lineBase;tax+=lineTax;total+=lineTotal;
  return Object.freeze({index:index+1,description:textValue(line.description),
   quantity:textValue(line.quantity,25),unitPrice:print(textValue(line.unitPrice,30)),
   discount:print(line.discount??'0.00'),base:print(line.base),tax:print(line.tax),total:print(line.total)});
 });
 if(base!==cents(snapshot.totals?.base)||tax!==cents(snapshot.totals?.tax)||total!==cents(snapshot.totals?.total)||
    cents(snapshot.totals?.nonBillable??'0.00')!==0n)fail('DESCUADRE_TOTAL');
 const money=n=>print(`${n/100n}.${String(n%100n).padStart(2,'0')}`);
 const summary=Object.freeze({taxable:money(taxable),exempt:money(exempt),rate18:money(rate18),rate16:money(rate16),
   base:money(base),tax:money(tax),total:money(total)});
 const pages=paginateFiscalRows(rows);
 return Object.freeze({meta,summary,pages,rows,
   issuerName:textValue(snapshot.issuer.legalName,150),issuerTaxId:snapshot.issuer.taxId,
   buyerName:snapshot.buyer?.legalName?textValue(snapshot.buyer.legalName,150):'Consumidor final',
   buyerTaxId:snapshot.buyer?.taxId||'No informado',issuedOn,channel:expected.channel});
}
