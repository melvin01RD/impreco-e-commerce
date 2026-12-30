/** H1-C/C-2 — aprobación administrativa OFFLINE basada en evidencias revisadas.
 * No valida la autorización ante DGII, no importa registros automáticamente.
 * El activador sólo puede operar en TesteCF con doble intervención.
 */
const HASH = /^[a-f0-9]{64}$/;
const ENV = 'testecf';
const TYPES = ['E31','E32','E33','E34'];
function fail(code){throw new Error('H1_REVIEW_'+code)}
export function assertReviewEvidence(evidence) {
  if (!evidence || !HASH.test(evidence.authorizationSha256??'') || !HASH.test(evidence.ownershipSha256??'') ||
      !HASH.test(evidence.reconciliationSha256??'')) fail('EVIDENCIAS_INVALIDAS');
  if (evidence.attestation !== 'CONFIRMO_CONCILIACION_COMPLETA_Y_AUTORIZACION_DGII') fail('DECLARACION_REQUERIDA');
  if (evidence.externalSystemsReviewed !== true || evidence.dgiiRangeVerified !== true || evidence.exclusiveOwnershipConfirmed !== true) fail('REVISION_EXTERNA_INCOMPLETA');
  if (typeof evidence.reviewerId !== 'string' || !evidence.reviewerId.trim() || evidence.reviewerId.length>120) fail('REVISOR_REQUERIDO');
  return evidence;
}
/**
 * Contrato del planificador para los servicios TypeScript; sus colecciones
 * opcionales son arrays de registros, no `never[]`. No cambia la validación.
 * @param {{
 * issuer: { environment: string, issuerTaxId: string, status: string, verifiedBy?: string|null, verifiedAt?: Date|null, createdBy?: string } | null,
 * range: { _id: unknown, environment: string, issuerTaxId: string, type: string, state: string, startNumber: number, endNumber: number, nextNumber: number, validFrom?: string|null, expiresOn?: string|null, createdBy?: string, authorizationEvidenceSha256?: string, authorizationReference?: string } | null,
 * control: { environment: string, issuerTaxId: string, type: string, state: string } | null,
 * otherRanges?: Array<{ _id: unknown, environment: string, issuerTaxId: string, type: string, startNumber: number, endNumber: number }>,
 * history?: Array<{ environment: string, issuerTaxId: string, type: string, sequenceNumber: number, encf: string }>,
 * reservations?: Array<{ environment: string, issuerTaxId: string, type: string, sequenceNumber: number, encf: string }>,
 * linkedEncfs?: string[],
 * evidence: { authorizationSha256: string, ownershipSha256: string, reconciliationSha256: string, attestation: string, externalSystemsReviewed: boolean, dgiiRangeVerified: boolean, exclusiveOwnershipConfirmed: boolean, reviewerId: string },
 * todayIso: string
 * }} input
 */
export function planRangeActivation({issuer,range,control,otherRanges=[],history=[],reservations=[],linkedEncfs=[],evidence,todayIso}){
  assertReviewEvidence(evidence);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso??'')) fail('FECHA_SERVIDOR_INVALIDA');
  if (!issuer || !range || !control || issuer.environment!==ENV || range.environment!==ENV || control.environment!==ENV ||
      issuer.issuerTaxId!==range.issuerTaxId || control.issuerTaxId!==range.issuerTaxId || control.type!==range.type || !TYPES.includes(range.type)) fail('IDENTIDAD_NO_COINCIDE');
  if (issuer.status!=='verified' || !issuer.verifiedBy || !issuer.verifiedAt) fail('EMISOR_NO_VERIFICADO');
  if (range.state!=='draft' || !['frozen','ready'].includes(control.state)) fail('ESTADO_NO_APROBABLE');
  if (range.createdBy===evidence.reviewerId || issuer.createdBy===evidence.reviewerId) fail('SEGREGACION_DE_FUNCIONES');
  if (range.authorizationEvidenceSha256!==evidence.authorizationSha256 || !range.authorizationReference || range.authorizationReference.length<8) fail('AUTORIZACION_NO_COINCIDE');
  if (!Number.isSafeInteger(range.startNumber)||!Number.isSafeInteger(range.endNumber)||range.startNumber<1||range.endNumber>9999999999||range.startNumber>range.endNumber) fail('INTERVALO_INVALIDO');
  if (!range.expiresOn || !range.validFrom || todayIso<range.validFrom || todayIso>range.expiresOn) fail('VIGENCIA_NO_VERIFICADA');
  if (otherRanges.some(r=>String(r._id)!==String(range._id) && r.environment===range.environment && r.issuerTaxId===range.issuerTaxId && r.type===range.type && r.startNumber<=range.endNumber && r.endNumber>=range.startNumber)) fail('RANGO_SUPERPUESTO');
  const active = [...history,...reservations];
  for(const r of active){
    if (r.environment!==ENV || r.issuerTaxId!==range.issuerTaxId || r.type!==range.type || !Number.isSafeInteger(r.sequenceNumber))fail('HISTORICO_INCONSISTENTE');
    if(r.sequenceNumber>=range.startNumber && r.sequenceNumber<=range.endNumber){
      const expected=`${range.type}${String(r.sequenceNumber).padStart(10,'0')}`;
      if(r.encf!==expected)fail('HISTORICO_NUMERO_INVALIDO');
    }
  }
  for(const encf of linkedEncfs){
    if(typeof encf!=='string'||!new RegExp(`^${range.type}\\d{10}$`).test(encf))fail('LINK_FISCAL_INVALIDO');
    const num=Number(encf.slice(3));
    if(num>=range.startNumber && num<=range.endNumber && !active.some(a=>a.encf===encf))fail('LINK_NO_CONCILIADO');
  }
  const seen=new Set();
  for (const entry of active){
    if(seen.has(entry.encf)) fail('HISTORICO_DUPLICADO');
    seen.add(entry.encf);
  }
  const largest=active.filter(a=>a.sequenceNumber>=range.startNumber && a.sequenceNumber<=range.endNumber).reduce((n,r)=>Math.max(n,r.sequenceNumber),range.startNumber-1);
  const nextNumber=Math.max(range.startNumber,range.nextNumber,largest+1);
  if(nextNumber>range.endNumber) fail('RANGO_SIN_DISPONIBILIDAD');
  return Object.freeze({nextNumber,environment:ENV,issuerTaxId:range.issuerTaxId,type:range.type,
    rangeId:String(range._id),reviewerId:evidence.reviewerId, historyCount:history.length, reservationCount:reservations.length});
}
/** Los históricos que se importan son registros ya consultados; NO se deduce la disponibilidad siguiente. */
export function validateExternalHistoryBatch({environment,issuerTaxId,type,records,source,evidenceSha256}){
 if(environment!==ENV||!/^\d{9}(?:\d{2})?$/.test(issuerTaxId??'')||!TYPES.includes(type))fail('IDENTIDAD_HISTORICO');
 if(!HASH.test(evidenceSha256??'')||!['previous-system','dgii-confirmed','manual-evidence'].includes(source))fail('EVIDENCIA_HISTORICO');
 if(!Array.isArray(records)||records.length===0||records.length>500)fail('LOTE_HISTORICO_INVALIDO');
 const nums=new Set();
 return records.map(encf=>{
   if(typeof encf!=='string'||!new RegExp(`^${type}\\d{10}$`).test(encf))fail('ENCF_HISTORICO_INVALIDO');
   const sequenceNumber=Number(encf.slice(3));if(!Number.isSafeInteger(sequenceNumber)||sequenceNumber===0||nums.has(encf))fail('ENCF_HISTORICO_DUPLICADO');
   nums.add(encf);return {environment,issuerTaxId,type,encf,sequenceNumber,source,evidenceSha256};
 });
}
export function approvalEnabled(env){return env.nodeEnv==='development' && env.dbName==='storify_catalina_dev' && env.flag==='true' && env.dgiiTransmit==='false' && env.network!=='true';}
