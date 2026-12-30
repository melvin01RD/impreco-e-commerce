/**
 * H2 — motor E31/E32 de ventas, OFFLINE y sin asignación de secuencia.
 * XML completo para el subconjunto comercial DOP admitido: ITBIS 18/16/0,
 * exento, descuentos por línea, precio con/sin impuesto y pago contado/crédito.
 * No afirma conformidad DGII: una validación XSD y de negocio es obligatoria.
 * Comprobantes E33/E34, cargos globales, impuestos adicionales y otras monedas
 * se rechazan hasta implementar sus reglas, nunca se representan parcialmente.
 */
const MONEY = /^(0|[1-9]\d{0,13})\.\d{2}$/;
const ID = /^E(31|32)\d{10}$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const SIGNED = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/;
const SOURCE = Object.freeze({ taxable: 'taxable', exempt: 'exempt' });
const B = n => BigInt(n);
function fail(c) { throw new Error(`H2_${c}`); }
function requireText(value, limit, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) fail(label);
  return value.trim();
}
function money(value) { if (typeof value !== 'string' || !MONEY.test(value)) fail('MONEDA_INVALIDA'); return B(value.replace('.', '')); }
function decimal(value, dp, label) {
  if (typeof value !== 'string' || !new RegExp(`^(0|[1-9]\\d{0,13})(?:\\.\\d{1,${dp}})?$`).test(value)) fail(label);
  return value;
}
function xml(t) { return String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])); }
const tag = (n, value) => `<${n}>${xml(value)}</${n}>`;
function localDate(value) {
  const m = String(value).match(ISO); if (!m) fail('FECHA_INVALIDA');
  const [y,mo,d] = m.slice(1).map(Number);
  const dt = new Date(Date.UTC(y,mo-1,d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) fail('FECHA_INVALIDA');
  return `${m[3]}-${m[2]}-${m[1]}`;
}
function signatureDate(value) {
  const m = String(value).match(SIGNED); if (!m) fail('FIRMA_FECHA_INVALIDA');
  localDate(`${m[3]}-${m[2]}-${m[1]}`);
  if (Number(m[4])>23 || Number(m[5])>59 || Number(m[6])>59) fail('FIRMA_FECHA_INVALIDA');
  return value;
}
function printMoney(c) {
  if (c < B(0)) fail('MONTO_NEGATIVO');
  const digits=c.toString().padStart(3,'0');return digits.slice(0,-2)+'.'+digits.slice(-2);
}
function taxIndicator(line) {
  if (line.treatment === SOURCE.exempt && money(line.tax) === B(0) && (line.rate === '0' || line.rate === '0.00')) return '4';
  if (line.treatment !== SOURCE.taxable) fail('TRATAMIENTO_NO_IMPLEMENTADO');
  if (line.rate === '18' || line.rate === '18.00') return '1';
  if (line.rate === '16' || line.rate === '16.00') return '2';
  if (line.rate === '0' || line.rate === '0.00') return '3';
  fail('TASA_NO_IMPLEMENTADA');
}
function checkLine(line) {
  if (!line || typeof line !== 'object') fail('LINEA_INVALIDA');
  requireText(line.description,80,'ITEM_NOMBRE_INVALIDO');
  decimal(line.quantity,2,'CANTIDAD_NO_ADMITIDA_POR_XSD');
  if (B(line.quantity.replace('.',''))===B(0)) fail('CANTIDAD_CERO');
  decimal(line.unitPrice,4,'PRECIO_NO_ADMITIDO_POR_XSD');
  const base=money(line.base),tax=money(line.tax),total=money(line.total),discount=money(line.discount);
  if (base+tax !== total) fail('DESCUADRE_LINEA');
  const indicator=taxIndicator(line);
  const expected=line.priceIncludesTax? total:base;
  if(![true,false].includes(line.priceIncludesTax))fail('PRECIO_IMPUESTO_SIN_POLITICA');
  const scaled=x=>{const [whole,fraction='']=x.split('.');return B(whole+fraction.padEnd(4,'0'));};
  const gross=(scaled(line.quantity)*scaled(line.unitPrice)+B(500000))/B(1000000);
  if(gross-discount!==expected)fail('DESCUADRE_PRECIO_UNITARIO');
  if(!line.priceIncludesTax&&indicator!=='4'&&tax!==(base*B(indicator==='1'?18:indicator==='2'?16:0)+B(50))/B(100))fail('DESCUADRE_ITBIS');
  if (indicator==='4' && tax!==B(0)) fail('EXENTO_CON_ITBIS');
  if (indicator==='3' && tax!==B(0)) fail('TASA_CERO_CON_ITBIS');
  // El snapshot se valida por separado contra el calculador fiscal exacto.
  if (discount > B(0) && (line.priceIncludesTax !== true && line.priceIncludesTax !== false)) fail('DESCUENTO_SIN_POLITICA');
  return {base,tax,total,discount,indicator};
}
export function buildUnsignedSalesEcf(s, data) {
  if (!s || !data || (s.type!=='E31' && s.type!=='E32') || s.currency!=='DOP') fail('TIPO_O_MONEDA_NO_SOPORTADOS');
  if (!ID.test(data.encf) || data.encf.slice(0,3) !== s.type) fail('ENCF_INCORRECTO');
  if (s.source?.kind !== 'order' || !Array.isArray(s.lines) || s.lines.length===0 || s.lines.length>1000) fail('ORIGEN_INVALIDO');
  const issuer = s.issuer || {}, buyer = s.buyer || {};
  if (!/^\d{9}$/.test(issuer.taxId ?? '') || !issuer.legalName) fail('EMISOR_INVALIDO');
  const issuedOn=localDate(data.issuedOn), signedAt=signatureDate(data.signedAt);
  const issuerAddress=requireText(data.issuerAddress,100,'DIRECCION_EMISOR_REQUERIDA');
  const issuerName=requireText(issuer.legalName,150,'RAZON_SOCIAL_EMISOR');
  if (!['1','2'].includes(data.paymentType)) fail('TIPO_PAGO_INVALIDO');
  const dueOn = data.paymentType==='2' ? localDate(data.dueOn) : '';
  if (dueOn && data.dueOn < data.issuedOn) fail('VENCIMIENTO_ANTERIOR');
  if (data.paymentType === '1' && data.dueOn) fail('VENCIMIENTO_INESPERADO');
  const incomeType=data.incomeType ?? '01';
  if (!['01','02','03','04','05','06'].includes(incomeType)) fail('TIPO_INGRESOS');
  const amount=money(s.totals?.total);
  if (!amount) fail('IMPORTE_CERO');
  const threshold = B(25000000);
  if (s.type === 'E31' || amount >= threshold) {
    if (!/^\d{9}$|^\d{11}$/.test(buyer.taxId ?? '') || !buyer.legalName) fail('COMPRADOR_FISCAL_REQUERIDO');
  }
  if (buyer.taxId && !/^(\d{9}|\d{11})$/.test(buyer.taxId)) fail('IDENTIFICACION_COMPRADOR_INVALIDA');
  if (buyer.foreignId && (buyer.taxId || buyer.foreignId.length > 20)) fail('IDENTIFICACION_COMPRADOR_INVALIDA');
  if (buyer.legalName && buyer.legalName.length > 150) fail('NOMBRE_COMPRADOR_INVALIDO');
  if (money(s.totals?.nonBillable) !== B(0)) fail('NO_FACTURABLE_PENDIENTE');
  if (new Set(s.lines.map(l=>l.id)).size!==s.lines.length) fail('LINEAS_DUPLICADAS');
  const allIncludesTax = new Set(s.lines.map(l=>l.priceIncludesTax));
  if (allIncludesTax.size!==1 || ![true,false].includes(s.lines[0].priceIncludesTax)) fail('MEZCLA_IMPUESTO_INCLUIDO');
  const groups={'1':{base:B(0),tax:B(0)},'2':{base:B(0),tax:B(0)},'3':{base:B(0),tax:B(0)},'4':{base:B(0),tax:B(0)}};
  const items=[];let baseSum=B(0),taxSum=B(0),totalSum=B(0);
  for (const [index,line] of s.lines.entries()) {
    const checked=checkLine(line);const g=groups[checked.indicator];g.base+=checked.base;g.tax+=checked.tax;
    baseSum+=checked.base;taxSum+=checked.tax;totalSum+=checked.total;
    const itemKind=data.itemKindByLine?.[line.id]??'1';if(itemKind!=='1'&&itemKind!=='2')fail('TIPO_ITEM_INVALIDO');
    items.push(`<Item>${tag('NumeroLinea',index+1)}${tag('IndicadorFacturacion',checked.indicator)}${tag('NombreItem',line.description)}${tag('IndicadorBienoServicio',itemKind)}${tag('CantidadItem',line.quantity)}${tag('PrecioUnitarioItem',line.unitPrice)}${checked.discount?tag('DescuentoMonto',line.discount):''}${tag('MontoItem',line.base)}</Item>`);
  }
  if (baseSum!==money(s.totals.base) || taxSum!==money(s.totals.tax) || totalSum!==amount) fail('DESCUADRE_TOTAL');
  const gravado=groups['1'].base+groups['2'].base+groups['3'].base;
  const taxBlock=[
    gravado> B(0)?tag('MontoGravadoTotal',printMoney(gravado)):'',
    ...(['1','2','3'].map((indicator)=>groups[indicator].base>B(0)?tag(`MontoGravadoI${indicator}`,printMoney(groups[indicator].base)):'')),
    groups['4'].base>B(0)?tag('MontoExento',printMoney(groups['4'].base)):'',
    ...(['1','2','3'].map((indicator)=>groups[indicator].base>B(0)?tag(`ITBIS${indicator}`,indicator==='1'?'18':indicator==='2'?'16':'0'):'')),
    taxSum>B(0)?tag('TotalITBIS',printMoney(taxSum)):'',
    ...(['1','2','3'].map((indicator)=>groups[indicator].tax>B(0)?tag(`TotalITBIS${indicator}`,printMoney(groups[indicator].tax)):'')),
    tag('MontoTotal',printMoney(amount))
  ].join('');
  const buyerBlock=`<Comprador>${buyer.taxId?tag('RNCComprador',buyer.taxId):''}${buyer.foreignId?tag('IdentificadorExtranjero',buyer.foreignId):''}${buyer.legalName?tag('RazonSocialComprador',buyer.legalName):''}</Comprador>`;
  const xmlText=`<?xml version="1.0" encoding="UTF-8"?><ECF><Encabezado>${tag('Version','1.0')}<IdDoc>${tag('TipoeCF',s.type.slice(1))}${tag('eNCF',data.encf)}${tag('IndicadorMontoGravado',s.lines[0].priceIncludesTax?'1':'0')}${tag('TipoIngresos',incomeType)}${tag('TipoPago',data.paymentType)}${dueOn?tag('FechaLimitePago',dueOn):''}</IdDoc><Emisor>${tag('RNCEmisor',issuer.taxId)}${tag('RazonSocialEmisor',issuerName)}${tag('DireccionEmisor',issuerAddress)}${tag('FechaEmision',issuedOn)}</Emisor>${buyerBlock}<Totales>${taxBlock}</Totales></Encabezado><DetallesItems>${items.join('')}</DetallesItems>${tag('FechaHoraFirma',signedAt)}</ECF>`;
  return Object.freeze({xml:xmlText, encf:data.encf, type:s.type, total:printMoney(amount), channel:s.type==='E32'&&amount<threshold?'RFCE':'ECF', signedAt, issuedOn});
}
