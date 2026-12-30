/** Timbre de TesteCF derivado EXCLUSIVAMENTE del e-CF XML firmado/verificado. */
const ECF = /^E(31|32|33|34)\d{10}$/;
const MONEY = /^(0|[1-9]\d{0,13})\.\d{2}$/;
function fail(code){throw new Error(`H3_QR_${code}`)}
export function buildTestecfTimbre(m) {
  if(m.environment!=='testecf')fail('AMBIENTE_NO_PERMITIDO');
  if(!ECF.test(m.encf??'') || !/^\d{9}$/.test(m.issuerTaxId??'') || !MONEY.test(m.total??''))fail('IDENTIDAD_INVALIDA');
  if(!/^[a-zA-Z0-9+/]{6}$/.test(m.securityCode??''))fail('CODIGO_FIRMA_INVALIDO');
  const isFc=m.encf.startsWith('E32')&&BigInt(m.total.replace('.',''))<BigInt(25000000);
  const url=new URL(isFc?'https://fc.dgii.gov.do/testecf/consultatimbrefc':'https://ecf.dgii.gov.do/testecf/consultatimbre');
  url.searchParams.set('rncemisor',m.issuerTaxId);
  if(!isFc){
    if(!/^(\d{9}|\d{11})$/.test(m.buyerTaxId??''))fail('COMPRADOR_REQUERIDO');
    if(!/^\d{2}-\d{2}-\d{4}$/.test(m.issuedOn??'')|| !/^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(m.signedAt??''))fail('FECHAS_REQUERIDAS');
    url.searchParams.set('rnccomprador',m.buyerTaxId);
  }
  url.searchParams.set('encf',m.encf);
  if(!isFc)url.searchParams.set('fechaemision',m.issuedOn);
  url.searchParams.set('montototal',m.total);
  if(!isFc)url.searchParams.set('fechafirma',m.signedAt);
  url.searchParams.set('codigoseguridad',m.securityCode);
  return Object.freeze({url:url.toString(),channel:isFc?'RFCE':'ECF',securityCode:m.securityCode});
}
export function assertTimbreMatchesSignedSnapshot(timbre,snapshot,encf){
 if(!snapshot || snapshot.issuer?.taxId!==timbre.issuerTaxId || snapshot.type!==encf.slice(0,3) ||
    snapshot.totals?.total!==timbre.total || encf!==timbre.encf ||
    (snapshot.buyer?.taxId??'')!==(timbre.buyerTaxId??''))fail('SNAPSHOT_NO_COINCIDE');
 return true;
}
/** La factura NO cambia de estado por la mera existencia del QR. */
export function displayFiscalState(fiscalStatus){
 return fiscalStatus==='accepted'?'ACEPTADO EN DGII (VERIFICACIÓN DOCUMENTADA)':
   fiscalStatus==='conditionally_accepted'?'ACEPTACIÓN CONDICIONAL — VERIFICAR':
   'TESTECF / SIN ACEPTACIÓN CONFIRMADA — NO VÁLIDO PARA PRODUCCIÓN';
}
