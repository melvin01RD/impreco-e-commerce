import * as z from 'zod';
import { withApi } from '@/lib/api/handler';
import { successResponse, errorResponse } from '@/lib/api/response';
import { ApiError } from '@/lib/api/errors';
import { readManualBody } from '@/lib/fiscal/manual/http';
import { registerIssuerDraft, registerSequenceRangeDraft } from '@/lib/fiscal/sequences/draft-service';
import { draftEnabled, draftSameOrigin, parseDraftEnvelope, MAX_DRAFT_BODY } from '@/lib/fiscal/sequences/draft-guard.mjs';
import { FiscalIssuer } from '@/models/fiscal-issuer.model';
import { FiscalSequenceRange } from '@/models/fiscal-sequence-range.model';
import { FiscalSequenceControl } from '@/models/fiscal-sequence-control.model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function enabled() {
  return draftEnabled({
    flag: process.env.FISCAL_H1C_DRAFTS_ENABLED,
    nodeEnv: process.env.NODE_ENV,
    dbName: process.env.MONGODB_DB_NAME,
    dgiiTransmit: process.env.FISCAL_DGII_TRANSMIT,
  });
}

// El GET solo expone la capacidad del entorno, nunca secretos ni registros.
export const GET = withApi({ auth: 'admin', db: false }, async () => {
  return successResponse({ environment: 'testecf', enabled: enabled(), activationEnabled: false,
    transmissionEnabled: false });
});

// Alta exclusivamente de borradores: el administrador tiene que habilitarla
// de forma expresa. Nunca ofrece activar rangos, firmar, reservar ni enviar e-CF.
export const POST = withApi({ auth: 'admin', demo: 'block-mutations',
  rateLimit: { action: 'fiscal:sequence-draft-register', preset: 'moderate' } }, async ({request,session}) => {
  if (!enabled()) return errorResponse('H1C_C_BORRADORES_DESACTIVADOS', 409);
  // Cookie de sesión + validación estricta de origen para bloquear formularios cross-site.
  if (!draftSameOrigin(request.headers.get('origin'), request.nextUrl.origin)) {
    return errorResponse('H1C_C_ORIGEN_NO_AUTORIZADO', 403);
  }
  const mime = request.headers.get('content-type') ?? '';
  if (!mime.toLowerCase().startsWith('application/json')) return errorResponse('H1C_C_SOLO_JSON', 415);
  let body: ReturnType<typeof parseDraftEnvelope>;
  try {
    body = parseDraftEnvelope((await readManualBody(request, MAX_DRAFT_BODY)).toString('utf8'));
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 413) return errorResponse('H1C_C_BODY_DEMASIADO_GRANDE', 413);
    return errorResponse('H1C_C_SOLICITUD_INVALIDA', 400);
  }
  try {
    // Solo tras permiso, origen, formato y habilitación explícita.
    // Mongoose espera a que sus índices estén listos antes de permitir escrituras.
    await Promise.all([FiscalIssuer.init(), FiscalSequenceRange.init(), FiscalSequenceControl.init()]);
    if (body.action === 'issuerDraft') {
      const result = await registerIssuerDraft(body.input, session.user.id);
      return successResponse({ ...result, kind: 'issuer', environment: 'testecf' }, undefined, result.replayed ? 200 : 201);
    }
    const result = await registerSequenceRangeDraft(body.input, session.user.id);
    return successResponse({ ...result, kind: 'range', environment: 'testecf' }, undefined, result.replayed ? 200 : 201);
  } catch (error) {
    if (error instanceof z.ZodError) return errorResponse('H1C_C_DATOS_INVALIDOS', 400);
    const code = error instanceof Error ? error.message : '';
    if (['EMISOR_EXISTE_CON_OTRO_NOMBRE','RANGO_EXISTE_CON_EVIDENCIA_DIFERENTE',
      'CONTENCION_DE_CONTROL_DE_RANGO','RANGOS_SUPERPUESTOS','EMISOR_NO_CONFIGURADO'].includes(code)) {
      return errorResponse(code, 409);
    }
    if (['INICIO_MAYOR_QUE_FIN','SIGUIENTE_FUERA_DE_RANGO','FECHA_RANGO_INVALIDA',
      'VIGENCIA_INCONSISTENTE','RANGO_INVALIDO','SECUENCIA_INVALIDA'].includes(code)) {
      return errorResponse(code, 400);
    }
    // Resultado de commit desconocido o error de base: NO reintentar automáticamente.
    return errorResponse('H1C_C_RESULTADO_NO_CONFIRMADO_CONSULTAR_PANEL', 503);
  }
});
