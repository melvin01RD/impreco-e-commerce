import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {parseReviewEnvelope,MAX_REVIEW_BODY} from '../../lib/fiscal/sequences/review-guard.mjs';
const route=readFileSync(new URL('../../app/api/admin/fiscal/sequences/reviews/route.ts',import.meta.url),'utf8');
test('H1-RG01 envelope exacto',()=>assert.equal(parseReviewEnvelope(JSON.stringify({action:'issuerReview',input:{}})).action,'issuerReview'));
test('H1-RG02 rechaza mutación no permitida',()=>assert.throws(()=>parseReviewEnvelope(JSON.stringify({action:'transmit',input:{}}))));
test('H1-RG03 rechaza campos adicionales',()=>assert.throws(()=>parseReviewEnvelope(JSON.stringify({action:'activateRange',input:{},ignore:true}))));
test('H1-RG04 limita body',()=>assert.throws(()=>parseReviewEnvelope('x'.repeat(MAX_REVIEW_BODY+1))));
test('H1-RG05 ruta admin, origen y demo block',()=>{assert.match(route,/auth:'admin'/);assert.match(route,/demo:'block-mutations'/);assert.match(route,/draftSameOrigin/);assert.match(route,/approvalEnabled/)});
test('H1-RG06 no contiene llamadas de transmisión DGII',()=>assert.doesNotMatch(route,/createConfiguredSigner|FISCAL_DGII_NETWORK=true|dgiiClient\.transmit/));
