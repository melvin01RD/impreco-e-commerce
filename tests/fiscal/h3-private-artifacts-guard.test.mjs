import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const from=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const route=from('../../app/api/admin/fiscal/documents/[id]/artifacts/[kind]/route.ts');
const store=from('../../lib/fiscal/artifacts/private-store.ts');
test('H3-SEC01: descarga exclusiva GET, admin autenticado y rate-limit',()=>{
 assert.match(route,/export const GET=withApi/);assert.match(route,/auth:'admin'/);
 assert.match(route,/rateLimit:/);assert.doesNotMatch(route,/export const (POST|PUT|DELETE|PATCH)/);
});
test('H3-SEC02: fail-closed si producción, red o transmisión habilitadas',()=>{
 for(const flag of ['FISCAL_H3_DOCUMENTS_ENABLED','FISCAL_DGII_TRANSMIT','FISCAL_DGII_NETWORK'])assert.ok(route.includes(flag));
 assert.match(route,/process\.env\.NODE_ENV!=='development'/);
});
test('H3-SEC03: descarga solo clave recuperada por factura vinculada y reserva signed',()=>{
 assert.match(route,/FiscalInvoice\.findById\(params\.id\)/);
 assert.match(route,/FiscalSequenceReservation\.findOne/);assert.match(route,/reservation\.state!=='signed'/);
 assert.match(route,/readPrivateArtifact\(key\)/);
 assert.doesNotMatch(route,/searchParams\.get\('key'\)|request\.json\(\)/);
});
test('H3-SEC04: headers no-cache, nosniff y attachment',()=>{
 for(const item of ['no-store','nosniff','attachment; filename','Referrer-Policy'])assert.ok(route.includes(item));
});
test('H3-SEC05: almacén exige ruta absoluta, fuera del repositorio, sin enlaces',()=>{
 for(const item of ['isAbsolute','H3_ALMACEN_DENTRO_DEL_REPOSITORIO','isSymbolicLink','realpath','O_NOFOLLOW'])assert.ok(store.includes(item));
});
test('H3-SEC06: escritura exclusiva atómica y SHA en lectura',()=>{
 for(const item of ["open(temp,'wx'",'link(temp,final)','H3_ALMACEN_CORRUPTO','hashOf(bytes)'])assert.ok(store.includes(item));
});
