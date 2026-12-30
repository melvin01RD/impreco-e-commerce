import { test } from 'node:test';
import assert from 'node:assert/strict';
import {assertReservationContext, assertInvoiceReservable, assertReplayCompatible, selectReservationCandidate, assertDbIndexes, hasExactUniqueIndex} from '../../lib/fiscal/sequences/reservation-core.mjs';
const env={environment:'testecf',issuerTaxId:'000000000',type:'E32'};
const snapshot='a'.repeat(64);
const invoice={...env,environment:'sandbox',transmission:'prepared',fiscalStatus:'unverified',operationKey:'order:OP100',snapshotHash:snapshot};
const active=(overrides={})=>({_id:'677111111111111111111111',...env, state:'active',startNumber:1000,endNumber:1002,nextNumber:1000,
  authorizationVerified:true, exclusiveOwnershipVerified:true,reconciled:true, validFrom:null,expiresOn:null,...overrides});
const want={...env,invoiceId:'677222222222222222222222',operationKey:'order:OP100',snapshotHash:snapshot,requestId:'request-1'};
const prior={...want,_id:'677333333333333333333333', rangeId:'677111111111111111111111',encf:'E320000001000',sequenceNumber:1000,state:'reserved'};
const indexes={controls:[{key:{environment:1,issuerTaxId:1,type:1},unique:true}],history:[{key:{environment:1,issuerTaxId:1,encf:1},unique:true}],reservations:[
 {key:{environment:1,issuerTaxId:1,type:1,sequenceNumber:1},unique:true},
 {key:{environment:1,issuerTaxId:1,encf:1},unique:true},
 {key:{environment:1,issuerTaxId:1,operationKey:1},unique:true},
 {key:{environment:1,issuerTaxId:1,requestId:1},unique:true},
 {key:{invoiceId:1},unique:true},
]};
test('H1B-01: solamente testecf y fecha válida',()=>{
  assert.doesNotThrow(()=>assertReservationContext({...env,todayIso:'2026-12-06'}));
  assert.throws(()=>assertReservationContext({...env,environment:'production',todayIso:'2026-12-06'}));
  assert.throws(()=>assertReservationContext({...env,todayIso:'2026-02-30'}));
});
test('H1B-02: factura sandbox preparada, sin eNCF anterior',()=>assert.doesNotThrow(()=>assertInvoiceReservable(invoice,env)));
for(const [name,over] of [['produccion',{environment:'production'}],['aceptada',{fiscalStatus:'accepted'}],['enviada',{transmission:'sending'}],['numerada',{encf:'E320000001000'}],['otro RNC',{issuerTaxId:'999999999'}],['otro tipo',{type:'E31'}]]){
  test(`H1B: bloquea factura ${name}`,()=>assert.throws(()=>assertInvoiceReservable({...invoice,...over},env),/NO_RESERVABLE/));
}
test('H1B-03: una operación se recupera sin nueva numeración',()=>{
  const r=assertReplayCompatible(prior,want);assert.equal(r.encf,prior.encf);assert.equal(r.replayed,true);
});
test('H1B-04: otro requestId de misma factura devuelve reserva previa',()=>{
  assert.equal(assertReplayCompatible(prior,{...want,requestId:'another'}).encf,prior.encf);
});
for(const [name,change] of [['otra factura',{invoiceId:'677444444444444444444444'}],['otro snapshot',{snapshotHash:'b'.repeat(64)}],['otro emisor',{issuerTaxId:'999999999'}],['otra operacion',{operationKey:'order:OP101'}]]){
  test(`H1B: replay impide ${name}`,()=>assert.throws(()=>assertReplayCompatible(prior,{...want,...change}),/CONFLICTO/));
}
test('H1B-05: elige el rango autorizado cronológicamente',()=>{
  const c=selectReservationCandidate([active({startNumber:2000,nextNumber:2000,endNumber:2001,_id:'677555555555555555555555'}),active()],env,'2026-12-06');
  assert.equal(c.encf,'E320000001000');assert.equal(c.sequenceNumber,1000);
});
for(const [name,over] of [['borrador',{state:'draft'}],['sin autorizacion',{authorizationVerified:false}],['sin propiedad exclusiva',{exclusiveOwnershipVerified:false}],['sin conciliacion',{reconciled:false}],['agotado',{nextNumber:1003}],['vencido',{expiresOn:'2026-12-05'}]]){
  test(`H1B: no reserva rango ${name}`,()=>assert.throws(()=>selectReservationCandidate([active(over)],env,'2026-12-06'),/SIN_RANGO/));
}
test('H1B-06: índices únicos: todos presentes',()=>assert.doesNotThrow(()=>assertDbIndexes(indexes)));
test('H1B-07: índices existentes pero no únicos bloquean reserva',()=>{
  const bad=structuredClone(indexes);bad.reservations[2].unique=false;
  assert.throws(()=>assertDbIndexes(bad),/INDICES_UNICOS_NO_VERIFICADOS/);
});
test('H1B-08: índices parciales no sirven como identidad',()=>{
  assert.equal(hasExactUniqueIndex(indexes.reservations,{environment:1,issuerTaxId:1}),false);
});
test('H1B-09: no se usa el próximo número basándose en e-NCF histórico',()=>{
  const c=selectReservationCandidate([active()],env,'2026-12-06');
  assert.equal(c.sequenceNumber,1000);
  // La protección frente a históricos se confirma en Mongo (en reserva-service).
});
