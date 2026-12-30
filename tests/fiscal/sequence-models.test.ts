import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FiscalIssuer } from '../../models/fiscal-issuer.model';
import { FiscalSequenceControl } from '../../models/fiscal-sequence-control.model';
import { FiscalSequenceRange } from '../../models/fiscal-sequence-range.model';
import { FiscalSequenceReservation } from '../../models/fiscal-sequence-reservation.model';
import { FiscalSequenceHistory } from '../../models/fiscal-sequence-history.model';

const models = [FiscalIssuer, FiscalSequenceControl, FiscalSequenceRange, FiscalSequenceReservation, FiscalSequenceHistory];
const hasUnique = (model: (typeof models)[number], fields: string[]) => model.schema.indexes().some(([keys, opts]) =>
  opts.unique === true && fields.every(field => keys[field] === 1));

test('H1-17: cinco colecciones fiscales nuevas no dependen de conectarse a DGII', () => {
  assert.deepEqual(models.map(m=>m.modelName), ['FiscalIssuer','FiscalSequenceControl','FiscalSequenceRange','FiscalSequenceReservation','FiscalSequenceHistory']);
  assert.equal(new FiscalIssuer().status,'draft');
  assert.equal(new FiscalSequenceControl().state,'frozen');
  assert.equal(new FiscalSequenceRange().state,'draft');
  assert.equal(new FiscalSequenceReservation().state,'reserved');
});
test('H1-18: índices únicos para identidad, contador, e-NCF, operación y factura', () => {
  assert.ok(hasUnique(FiscalIssuer,['environment','issuerTaxId']));
  assert.ok(hasUnique(FiscalSequenceControl,['environment','issuerTaxId','type']));
  assert.ok(hasUnique(FiscalSequenceRange,['environment','issuerTaxId','type','startNumber','endNumber']));
  assert.ok(hasUnique(FiscalSequenceReservation,['environment','issuerTaxId','encf']));
  assert.ok(hasUnique(FiscalSequenceReservation,['environment','issuerTaxId','operationKey']));
  assert.ok(hasUnique(FiscalSequenceReservation,['environment','issuerTaxId','type','sequenceNumber']));
  assert.ok(hasUnique(FiscalSequenceReservation,['invoiceId']));
  assert.ok(hasUnique(FiscalSequenceHistory,['environment','issuerTaxId','encf']));
});
test('H1-19: no se borra historial por TTL ni se guardan secretos de P12', () => {
  for (const model of models) {
    assert.ok(!model.schema.indexes().some(([, options]) => options.expireAfterSeconds !== undefined));
    for (const path of Object.keys(model.schema.paths)) {
      assert.ok(!/password|privateKey|pfxBytes|p12Password|token/i.test(path), `${model.modelName}: ${path}`);
    }
  }
});
test('H1-20: el rango no se activa sin revisión de autorización y conciliación', async () => {
  const doc = new FiscalSequenceRange({
    environment:'testecf',issuerTaxId:'000000000',type:'E32',startNumber:800,endNumber:900,nextNumber:825,
    state:'active',createdBy:'operador',authorizationReference:'DGII-DEMO-123',authorizationEvidenceSha256:'a'.repeat(64),
  });
  await assert.rejects(doc.validate(), /SEQUENCE_RANGE_ACTIVE_WITHOUT_REVIEW/);
});
