import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FiscalSequenceReservation} from '../../models/fiscal-sequence-reservation.model';
import {FiscalEvent} from '../../models/fiscal-event.model';
const indexes = FiscalSequenceReservation.schema.indexes();
function hasUnique(keys:string[]) {
  return indexes.some(([key,opts]) => opts.unique === true && keys.every(k => key[k] === 1) && Object.keys(key).length === keys.length);
}
test('H1B-M01: idempotencia por requestId, operación e invoiceId',()=>{
  assert.ok(hasUnique(['environment','issuerTaxId','requestId']));
  assert.ok(hasUnique(['environment','issuerTaxId','operationKey']));
  assert.ok(hasUnique(['invoiceId']));
});
test('H1B-M02: número único por emisor/tipo/ambiente y sin TTL',()=>{
  assert.ok(hasUnique(['environment','issuerTaxId','type','sequenceNumber']));
  assert.ok(hasUnique(['environment','issuerTaxId','encf']));
  assert.ok(!indexes.some(([,opts]) => opts.expireAfterSeconds !== undefined));
});
test('H1B-M03: evento de reserva fiscal auditable',()=>{
  const schema = FiscalEvent.schema.path('action');
  assert.ok('enumValues' in schema && (schema as {enumValues:string[]}).enumValues.includes('sequence_reserved'));
});
