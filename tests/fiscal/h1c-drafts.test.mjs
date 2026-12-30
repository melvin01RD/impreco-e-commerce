import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { draftEnabled, draftSameOrigin, parseDraftEnvelope, MAX_DRAFT_BODY } from '../../lib/fiscal/sequences/draft-guard.mjs';
const text = path => readFileSync(new URL(path,import.meta.url),'utf8');
const dev = {nodeEnv:'development',flag:'true',dbName:'storify_catalina_dev',dgiiTransmit:'false'};

test('H1CC-01 habilitación solo desarrollo explícito',()=>assert.equal(draftEnabled(dev),true));
test('H1CC-02 producción bloqueada',()=>assert.equal(draftEnabled({...dev,nodeEnv:'production'}),false));
test('H1CC-03 BD no autorizada bloqueada',()=>assert.equal(draftEnabled({...dev,dbName:'impreco_h1b_qa_other'}),false));
test('H1CC-04 sin flag deshabilitado',()=>assert.equal(draftEnabled({...dev,flag:undefined}),false));
test('H1CC-05 transmisión DGII true deshabilita borradores',()=>assert.equal(draftEnabled({...dev,dgiiTransmit:'true'}),false));
test('H1CC-06 mismo origen exacto',()=>assert.equal(draftSameOrigin('http://localhost:3000','http://localhost:3000'),true));
test('H1CC-07 origen remoto no permitido',()=>assert.equal(draftSameOrigin('https://otro.test','http://localhost:3000'),false));
test('H1CC-08 puerto diferente no permitido',()=>assert.equal(draftSameOrigin('http://localhost:3001','http://localhost:3000'),false));
test('H1CC-09 origen ausente bloqueado',()=>assert.equal(draftSameOrigin(null,'http://localhost:3000'),false));
test('H1CC-10 JSON válido issuer',()=>assert.equal(parseDraftEnvelope(JSON.stringify({action:'issuerDraft',input:{environment:'testecf'}})).action,'issuerDraft'));
test('H1CC-11 JSON válido range',()=>assert.equal(parseDraftEnvelope(JSON.stringify({action:'rangeDraft',input:{environment:'testecf'}})).action,'rangeDraft'));
test('H1CC-12 acción de activación rechazada',()=>assert.throws(()=>parseDraftEnvelope(JSON.stringify({action:'activateRange',input:{}}))));
test('H1CC-13 campos de envelope adicionales rechazados',()=>assert.throws(()=>parseDraftEnvelope(JSON.stringify({action:'rangeDraft',input:{},state:'active'}))));
test('H1CC-14 cuerpo demasiado grande',()=>assert.throws(()=>parseDraftEnvelope('x'.repeat(MAX_DRAFT_BODY+1))));
test('H1CC-15 body no JSON bloqueado',()=>assert.throws(()=>parseDraftEnvelope('{')));
test('H1CC-16 body array bloqueado',()=>assert.throws(()=>parseDraftEnvelope('[]')));
test('H1CC-17 ruta requiere admin, origin y demo block',()=>{
 const route=text('../../app/api/admin/fiscal/sequences/drafts/route.ts');
 assert.match(route,/auth: 'admin'/);assert.match(route,/demo: 'block-mutations'/);
 assert.match(route,/draftSameOrigin/);assert.match(route,/registerIssuerDraft/);assert.match(route,/registerSequenceRangeDraft/);
});
test('H1CC-18 no hay endpoint de activación, transmisión o numeración',()=>{
 const route=text('../../app/api/admin/fiscal/sequences/drafts/route.ts');
 assert.doesNotMatch(route,/export const (PUT|PATCH|DELETE)/);
 assert.doesNotMatch(route,/reserveTestecfSequence|FISCAL_DGII_NETWORK=true|\.sign\(|\.transmit\(/);
});
test('H1CC-19 formulario no sube documento de autorización',()=>{
 const panel=text('../../components/admin/fiscal/sequence-draft-form.tsx');
 assert.match(panel,/crypto\.subtle\.digest/);
 assert.doesNotMatch(panel,/FormData\(|fileUploader|append\('file'/);
});
test('H1CC-20 pantalla conserva workbench, consulta y panel nativo',()=>{
 const page=text('../../app/[locale]/admin/fiscal/page.tsx');
 assert.match(page,/<SequenceAdminPanel \/>/);
 assert.match(page,/<SequenceDraftForm \/>/);
 assert.match(page,/<DgiiDirectTestPanel \/>/);
 assert.match(page,/<ManualWorkbench/);
});
