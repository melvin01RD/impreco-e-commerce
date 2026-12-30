/** Envoltorio estricto para revisión administrativa TesteCF; nada que ver con DGII API. */
export const MAX_REVIEW_BODY=110*1024;
export function parseReviewEnvelope(text){
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>MAX_REVIEW_BODY)throw new Error('H1_REVIEW_BODY_INVALIDO');
 let body;try{body=JSON.parse(text)}catch{throw new Error('H1_REVIEW_JSON_INVALIDO')}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='action,input' ||
  !['issuerReview','importHistory','activateRange'].includes(body.action)||
  !body.input||typeof body.input!=='object'||Array.isArray(body.input))throw new Error('H1_REVIEW_ENVELOPE_INVALIDO');
 return body;
}
