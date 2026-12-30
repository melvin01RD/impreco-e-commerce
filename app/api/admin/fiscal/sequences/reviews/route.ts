import * as z from 'zod';
import {withApi} from '@/lib/api/handler';
import {successResponse,errorResponse} from '@/lib/api/response';
import {ApiError} from '@/lib/api/errors';
import {readManualBody} from '@/lib/fiscal/manual/http';
import {draftSameOrigin} from '@/lib/fiscal/sequences/draft-guard.mjs';
import {parseReviewEnvelope,MAX_REVIEW_BODY} from '@/lib/fiscal/sequences/review-guard.mjs';
import {approvalEnabled} from '@/lib/fiscal/sequences/approval-core.mjs';
import {reviewIssuerTestecf,importReviewedHistoryTestecf,activateReviewedRangeTestecf} from '@/lib/fiscal/sequences/approval-service';
export const runtime='nodejs';export const dynamic='force-dynamic';
const gate=()=>approvalEnabled({flag:process.env.FISCAL_H1_APPROVAL_ENABLED,nodeEnv:process.env.NODE_ENV,
 dbName:process.env.MONGODB_DB_NAME,dgiiTransmit:process.env.FISCAL_DGII_TRANSMIT,
 network:process.env.FISCAL_DGII_NETWORK});
export const GET=withApi({auth:'admin',db:false},async()=>successResponse({enabled:gate(),environment:'testecf',production:false,transmission:false}));
/** Acciones exclusivamente administrativas. Requieren DOS actores humanos y evidencia revisada.
 * Nunca envía, numera o firma XML; producción bloqueada incluso si el flag se configura por error.
 */
export const POST=withApi({auth:'admin',demo:'block-mutations',rateLimit:{action:'fiscal:sequence-review',preset:'strict'}},async({request,session})=>{
 if(!gate())return errorResponse('H1_REVIEW_DESACTIVADO',409);
 if(!draftSameOrigin(request.headers.get('origin'),request.nextUrl.origin))return errorResponse('H1_REVIEW_ORIGEN_INVALIDO',403);
 if(!(request.headers.get('content-type')??'').toLowerCase().startsWith('application/json'))return errorResponse('H1_REVIEW_JSON_REQUERIDO',415);
 let body:ReturnType<typeof parseReviewEnvelope>;
 try{body=parseReviewEnvelope((await readManualBody(request,MAX_REVIEW_BODY)).toString('utf8'))}catch(error){
  if(error instanceof ApiError && error.statusCode===413)return errorResponse('H1_REVIEW_TAMANO',413);
  return errorResponse('H1_REVIEW_SOLICITUD_INVALIDA',400);
 }
 try{
  const actor=session.user.id;
  const result=body.action==='issuerReview'?await reviewIssuerTestecf(body.input,actor):
   body.action==='importHistory'?await importReviewedHistoryTestecf(body.input,actor):
   await activateReviewedRangeTestecf(body.input,actor);
  return successResponse(result);
 }catch(error){
  if(error instanceof z.ZodError)return errorResponse('H1_REVIEW_DATOS_INVALIDOS',400);
  const code=error instanceof Error?error.message:'H1_REVIEW_ERROR';
  if(/^(H1_|H1_REVIEW_)/.test(code)&&!code.includes('database'))return errorResponse(code,409);
  return errorResponse('H1_REVIEW_RESULTADO_NO_CONFIRMADO_VERIFICAR_HISTORIAL',503);
 }
});
