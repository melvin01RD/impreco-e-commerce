/** H1-C: projection of an administrative read-only summary. No Mongo, no DGII. */
const TYPES = ['E31', 'E32', 'E33', 'E34'];
const STATES = new Set(['draft', 'active', 'suspended', 'expired', 'exhausted']);
const safeInt = v => Number.isSafeInteger(v) && v >= 0;
const key = r => `${r.environment}|${r.issuerTaxId}|${r.type}`;
export function computeFiscalAdminReport({ issuers = [], ranges = [], reservations = [], controls = [], history = [] }) {
  const warnings = [];
  const issuersByKey = new Map(issuers.map(i => [`${i.environment}|${i.issuerTaxId}`, i]));
  const controlsByKey = new Map(controls.map(c => [key(c), c]));
  const groups = new Map();
  for (const range of ranges) {
    const k = key(range);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(range);
  }
  const reservedByKey = new Map();
  const seen = new Set();
  for (const r of reservations) {
    const k = key(r);
    reservedByKey.set(k, (reservedByKey.get(k) || 0) + 1);
    const identifier = `${k}|${r.encf}`;
    if (seen.has(identifier)) warnings.push({code:'NUMERO_DUPLICADO', key:k});
    seen.add(identifier);
  }
  const historySet = new Set(history.map(h => `${key(h)}|${h.encf}`));
  for (const r of reservations) if (historySet.has(`${key(r)}|${r.encf}`)) warnings.push({code:'RESERVA_Y_HISTORICO', key:key(r)});
  const rows = [];
  for (const [k, group] of [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))) {
    const [environment, issuerTaxId, type] = k.split('|');
    const issuer = issuersByKey.get(`${environment}|${issuerTaxId}`);
    const control = controlsByKey.get(k);
    if (!issuer) warnings.push({code:'EMISOR_AUSENTE',key:k});
    if (!control) warnings.push({code:'CONTROL_AUSENTE',key:k});
    const sorted = [...group].sort((a,b)=>a.startNumber-b.startNumber);
    let available = 0;
    for (let i=0;i<sorted.length;i++) {
      const r = sorted[i];
      if (!STATES.has(r.state)) warnings.push({code:'ESTADO_RANGO_DESCONOCIDO',key:k});
      if (![r.startNumber,r.endNumber,r.nextNumber].every(safeInt) || r.startNumber < 1 || r.startNumber > r.endNumber || r.nextNumber < r.startNumber || r.nextNumber > r.endNumber+1) {
        warnings.push({code:'LIMITE_RANGO_INVALIDO',key:k});
      } else if (r.state === 'active') {
        available += Math.max(0, r.endNumber - r.nextNumber + 1);
      }
      if (i && sorted[i-1].endNumber >= r.startNumber) warnings.push({code:'RANGOS_SUPERPUESTOS',key:k});
      if (r.state === 'active' && !(r.authorizationVerified && r.exclusiveOwnershipVerified && r.reconciled && r.reviewedBy && r.reviewedAt)) warnings.push({code:'RANGO_ACTIVO_NO_VERIFICADO',key:k});
    }
    rows.push({environment,issuerTaxId,type, issuerStatus:issuer?.status ?? 'missing',controlState:control?.state ?? 'missing',ranges:sorted.length,activeRanges:sorted.filter(r=>r.state==='active').length,availableByCounter:available,reservations:reservedByKey.get(k)||0,historyRecords:history.filter(h=>key(h)===k).length});
  }
  for (const issuer of issuers) {
    for (const type of TYPES) {
      const k = `${issuer.environment}|${issuer.issuerTaxId}|${type}`;
      if (!groups.has(k)) rows.push({environment:issuer.environment,issuerTaxId:issuer.issuerTaxId,type,issuerStatus:issuer.status,controlState:controlsByKey.get(k)?.state ?? 'missing',ranges:0,activeRanges:0,availableByCounter:0,reservations:reservedByKey.get(k)||0,historyRecords:history.filter(h=>key(h)===k).length});
    }
  }
  rows.sort((a,b) => a.environment.localeCompare(b.environment)||a.issuerTaxId.localeCompare(b.issuerTaxId)||a.type.localeCompare(b.type));
  return {summary:{issuers:issuers.length,ranges:ranges.length,reservations:reservations.length,historyRecords:history.length,warnings:warnings.length},rows,warnings};
}
