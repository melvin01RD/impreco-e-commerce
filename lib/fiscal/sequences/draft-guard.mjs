/** H1-C/C: guardias puras para altas de BORRADORES. Sin acceso a DB ni DGII. */
export const MAX_DRAFT_BODY = 4096;

export function draftEnabled(config = {}) {
  return config.nodeEnv !== 'production' && config.flag === 'true' &&
    config.dbName === 'storify_catalina_dev' && config.dgiiTransmit !== 'true';
}

export function draftSameOrigin(origin, requestOrigin) {
  if (!origin || !requestOrigin) return false;
  try {
    const submitted = new URL(origin);
    const expected = new URL(requestOrigin);
    return (submitted.protocol === 'http:' || submitted.protocol === 'https:') &&
      submitted.origin === expected.origin && !submitted.username && !submitted.password;
  } catch {
    return false;
  }
}

export function parseDraftEnvelope(jsonText) {
  if (typeof jsonText !== 'string' || jsonText.length > MAX_DRAFT_BODY) throw new Error('H1C_C_BODY_INVALIDO');
  let parsed;
  try { parsed = JSON.parse(jsonText); } catch { throw new Error('H1C_C_JSON_INVALIDO'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      Object.keys(parsed).length !== 2 || !Object.hasOwn(parsed,'action') || !Object.hasOwn(parsed,'input') ||
      !['issuerDraft','rangeDraft'].includes(parsed.action) ||
      !parsed.input || typeof parsed.input !== 'object' || Array.isArray(parsed.input)) {
    throw new Error('H1C_C_OPERACION_INVALIDA');
  }
  return parsed;
}
