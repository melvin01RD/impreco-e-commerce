import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PILOT_ENVIRONMENT, SEQUENCE_TYPES, formatEncf, parseEncf, assertPilotEnvironment,
  assertRnc, assertSequenceNumber, assertIsoDay, validateRangeDefinition,
  rangesOverlap, assertNoRangeOverlap, rangeAvailability, eligibleRanges,
} from '../../lib/fiscal/sequences/rules.mjs';

const base = { environment: 'testecf', issuerTaxId: '000000000', type: 'E32', startNumber: 800, endNumber: 900 };
const active = { ...base, nextNumber: 851, state: 'active', authorizationVerified: true, exclusiveOwnershipVerified: true, reconciled: true, validFrom: '2026-01-01', expiresOn: null };

test('H1-01: sólo TesteCF se habilita durante el piloto', () => {
  assert.equal(PILOT_ENVIRONMENT, 'testecf');
  assert.equal(assertPilotEnvironment('testecf'), 'testecf');
  for (const env of ['production', 'certecf', 'sandbox', '', null]) assert.throws(() => assertPilotEnvironment(env), /SOLO_TESTECF_H1/);
});
test('H1-02: formato e-NCF de 13 posiciones y 10 secuenciales', () => {
  for (const type of SEQUENCE_TYPES) {
    assert.equal(formatEncf(type, 1), `${type}0000000001`);
    assert.deepEqual(parseEncf(formatEncf(type, 1234)), { type, number: 1234 });
  }
  assert.equal(formatEncf('E32', 543210), 'E320000543210');
  assert.equal(formatEncf('E34', 9999999999), 'E349999999999');
});
test('H1-03: no admite tipos fiscales especiales sin implementación', () => {
  for (const type of ['E41', 'E43', 'E45', 'B01', 'E35', 'E3', null]) assert.throws(() => formatEncf(type, 1));
});
test('H1-04: no admite cero, negativos, fracciones, infinito ni fuera de 10 dígitos', () => {
  for (const n of [0,-1,0.5,Infinity,NaN,10000000000,'5',null]) assert.throws(() => assertSequenceNumber(n));
});
test('H1-05: valida estructura del e-NCF al interpretar la secuencia', () => {
  for (const value of ['E320000000000','E32000000001','E32000000001X','E350000543210', 'e320000543210']) assert.throws(() => parseEncf(value));
});
test('H1-06: emisor debe ser RNC de 9 u 11 dígitos', () => {
  assert.equal(assertRnc(base.issuerTaxId), base.issuerTaxId);
  assert.equal(assertRnc('00000000000'), '00000000000');
  for (const rnc of ['00000000', '0000000000','000.000.000',' 000000000 ',null]) assert.throws(() => assertRnc(rnc));
});
test('H1-07: fecha ISO válida; no acepta fechas inexistentes', () => {
  assert.equal(assertIsoDay('2026-12-06'), '2026-12-06');
  assert.equal(assertIsoDay(null), null);
  for (const date of ['2026-02-30','2026-13-01','06-12-2026','2026-2-6','']) assert.throws(() => assertIsoDay(date));
});
test('H1-08: rango inverso, nextNumber erróneo y vigencia inversa rechazan', () => {
  assert.throws(() => validateRangeDefinition({ ...base, startNumber: 901 }), /INICIO_MAYOR_QUE_FIN/);
  assert.throws(() => validateRangeDefinition({ ...base, nextNumber: 799 }), /SIGUIENTE_FUERA_DE_RANGO/);
  assert.throws(() => validateRangeDefinition({ ...base, nextNumber: 902 }), /SIGUIENTE_FUERA_DE_RANGO/);
  assert.throws(() => validateRangeDefinition({ ...base, validFrom: '2027-01-01', expiresOn: '2026-12-31' }), /VIGENCIA_INCONSISTENTE/);
});
test('H1-09: registro de rango no activo jamás asigna números', () => {
  const draft = { ...active, state: 'draft' };
  assert.deepEqual(rangeAvailability(draft, '2026-12-06'), { available: false, reason: 'RANGO_NO_ACTIVO' });
  assert.deepEqual(eligibleRanges([draft], 'testecf', base.issuerTaxId, 'E32', '2026-12-06'), []);
});
test('H1-10: faltan autorizaciones/conciliación: rango indisponible', () => {
  for (const key of ['authorizationVerified','exclusiveOwnershipVerified','reconciled']) {
    assert.equal(rangeAvailability({ ...active, [key]: false }, '2026-12-06').available, false);
  }
});
test('H1-11: vencimientos, fechas de inicio y agotamiento cierran el rango', () => {
  assert.equal(rangeAvailability({ ...active, expiresOn:'2026-12-05' }, '2026-12-06').reason, 'RANGO_VENCIDO');
  assert.equal(rangeAvailability({ ...active, validFrom:'2026-12-07' }, '2026-12-06').reason, 'RANGO_AUN_NO_VIGENTE');
  assert.equal(rangeAvailability({ ...active, nextNumber:901 }, '2026-12-06').reason, 'RANGO_AGOTADO');
});
test('H1-12: límites inclusivos del rango y día de vencimiento', () => {
  assert.equal(rangeAvailability({ ...active, expiresOn:'2026-12-06' }, '2026-12-06').available,true);
  assert.equal(validateRangeDefinition({ ...base, nextNumber: 901 }).nextNumber, 901);
});
test('H1-13: impide rangos superpuestos por RNC/tipo/ambiente', () => {
  const second={ ...base, startNumber:900, endNumber:1000 };
  assert.equal(rangesOverlap(base,second),true);
  assert.throws(() => assertNoRangeOverlap(second,[base]), /RANGOS_SUPERPUESTOS/);
  assert.equal(rangesOverlap(base,{...second, startNumber:901}),false);
});
test('H1-14: separación por emisor, tipo y ambiente', () => {
  for (const variation of [{ issuerTaxId:'131329617' },{ type:'E31' },{ environment:'certecf' }]) {
    assert.equal(rangesOverlap(base,{...base,...variation}),false);
  }
});
test('H1-15: selección determinista no cambia el contador', () => {
  const later={...active,startNumber:901,endNumber:1000,nextNumber:901};
  const before=JSON.stringify([later,active]);
  assert.deepEqual(eligibleRanges([later,active], 'testecf',base.issuerTaxId,'E32','2026-12-06').map(x=>x.startNumber),[800,901]);
  assert.equal(JSON.stringify([later,active]),before);
});
test('H1-16: un rango sin contador explícito no infiere próximos libres', () => {
  const checked=validateRangeDefinition({...base});
  assert.equal(checked.nextNumber,800);
  assert.notEqual(checked.nextNumber,851);
});
