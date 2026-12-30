import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSequenceDashboard } from '../../lib/fiscal/sequences/admin-dashboard.mjs';
const todayIso='2026-12-06';
const issuer={_id:'issuer1',environment:'testecf',issuerTaxId:'999999999',legalName:'Empresa sintética',status:'verified',secret:'NEVER'};
const range={_id:'range1',environment:'testecf',issuerTaxId:'999999999',type:'E32',state:'active',startNumber:1,endNumber:51,nextNumber:10,
  validFrom:'2026-01-01',expiresOn:'2028-01-01',authorizationReference:'Ref prueba ficticia', authorizationVerified:true,
  exclusiveOwnershipVerified:true,reconciled:true,reviewedBy:'qa',reviewedAt:'2026-01-02'};
const control={environment:'testecf',issuerTaxId:'999999999',type:'E32',state:'ready'};
const input=()=>({issuers:[issuer],ranges:[range],controls:[control],reservationCounts:[{_id:'range1',count:9}],externalHistoryCount:1,todayIso});
const build=(overrides={})=>buildSequenceDashboard({...input(),...overrides});

test('H1C-B01: 42 restantes por contador y 9 reservas, no 9 aceptadas',()=>{const v=build();assert.equal(v.ranges[0].remaining,42);assert.equal(v.reservationCount,9);assert.equal(v.ranges[0].advanced,9)});
test('H1C-B02: E31/E33/E34 sin rango se muestran en matriz',()=>{const v=build();assert.deepEqual(v.matrix.map(x=>x.type),['E31','E32','E33','E34']);assert.equal(v.matrix[0].rangeCount,0)});
test('H1C-B03: no exponer secretos o evidencia privada',()=>{const v=build();assert.equal(JSON.stringify(v).includes('NEVER'),false);assert.equal('secret' in v.issuers[0],false)});
test('H1C-B04: registro no activo no cuenta como verificado',()=>{const v=build({ranges:[{...range,state:'draft'}]});assert.equal(v.ranges[0].basicChecks,false)});
test('H1C-B05: emisor suspendido bloquea comprobación básica',()=>{const v=build({issuers:[{...issuer,status:'suspended'}]});assert.equal(v.ranges[0].basicChecks,false)});
test('H1C-B06: control ausente genera alerta y no aprueba',()=>{const v=build({controls:[]});assert.equal(v.ranges[0].basicChecks,false);assert.equal(v.alerts.some(a=>a.code.includes('CONTROL_NO_ENCONTRADO')),true)});
test('H1C-B07: conciliación sin verificar rechaza condición básica',()=>{const v=build({ranges:[{...range,reconciled:false}]});assert.equal(v.ranges[0].basicChecks,false)});
test('H1C-B08: rango vencido no cumple',()=>{const v=build({ranges:[{...range,expiresOn:'2025-01-01'}]});assert.equal(v.ranges[0].basicChecks,false)});
test('H1C-B09: solapamiento detectado entre rangos',()=>{const other={...range,_id:'range2',startNumber:30,endNumber:90,nextNumber:30};const v=build({ranges:[range,other]});assert.equal(v.alerts.some(a=>a.code==='RANGOS_SUPERPUESTOS'),true);assert.equal(v.ranges.every(r=>!r.basicChecks),true)});
test('H1C-B10: rango corrupto nunca muestra disponibilidad negativa',()=>{const v=build({ranges:[{...range,nextNumber:999}]});assert.equal(v.ranges[0].remaining,0);assert.equal(v.ranges[0].basicChecks,false)});
test('H1C-B11: no muta los datos originales',()=>{const frozen=Object.freeze({...range});build({ranges:[frozen]});assert.equal(frozen.nextNumber,10)});
test('H1C-B12: marca respuesta truncada',()=>{assert.equal(build({truncated:true}).truncated,true)});
test('H1C-B13: GET administrativo sin endpoints mutadores',()=>{
 const text=readFileSync(new URL('../../app/api/admin/fiscal/sequences/route.ts',import.meta.url),'utf8');
 assert.match(text,/auth:\s*'admin'/);assert.match(text,/export const GET/);
 assert.doesNotMatch(text,/export const (POST|PUT|PATCH|DELETE)/);
});
test('H1C-B14: cliente no publica acciones de emisión',()=>{
 const text=readFileSync(new URL('../../components/admin/fiscal/sequence-admin-panel.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(text,/method:\s*['"]POST['"]|emitir ahora|Activar rango/);
});

test('H1C-B15: reserva huérfana se advierte, no se computa como rango libre',()=>{const v=build({reservationCounts:[{_id:'desconocido',count:4}]});assert.equal(v.alerts.some(a=>a.code==='RESERVAS_SIN_RANGO_VISIBLE'),true);assert.equal(v.reservationCount,0)});
