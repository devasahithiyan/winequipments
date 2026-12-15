/* Enquiry selection sheet (assets/js/sheet.mjs): parsing, conservative rounding, no sheet outside the catalogue. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wantsSheet, size, render, fromQuery, query} from '../src/site/assets/js/sheet.mjs';
// built by src/site/build.py (sheet_data)
const D = JSON.parse(readFileSync(new URL('../public/js/sheet-data.json', import.meta.url)));
const pick = (eq, text) => { const v = wantsSheet(eq, text); return v && size(v, D); };
test('300 CFM at 7 bar and 40 °C needs a WRD 400 T, not the 300 T', () => {
  const s = pick('Refrigerated Air Dryers', '300 CFM compressor at 7 bar, plant at 40 °C');
  assert.equal(s.dryer.model, 'WRD 400 T'); assert.equal(s.under.model, 'WRD 300 T');
  assert.equal(s.filter.model, 'WMF 047'); assert.equal(s.drain.model, 'WDV H12'); assert.deepEqual(s.assumed, ['inlet']);
});
test('rating conditions select the exact model', () => {
  assert.equal(pick('Refrigerated Air Dryers', 'Compressor flow: 300 CFM. Inlet temperature: 45 °C. Ambient temperature: 35 °C. Inlet pressure: 7 bar g').dryer.model, 'WRD 300 T');
});
test('off-table values round toward the larger dryer', () => {
  const s = pick('Not sure / need advice', '650cfm, 8 kg/cm2, ambient 38 deg C, inlet 45 C');
  assert.equal(s.used.amb, 40); assert.equal(s.dryer.model, 'WRD 750 T');
  assert.equal(pick('Refrigerated Air Dryers', '1200 cfm 10 bar 42C').used.bar, 9);
});
test('no sheet for desiccant, chillers, missing CFM or flows above the range', () => {
  assert.equal(wantsSheet('Desiccant Air Dryers', '300 cfm -40 dew point'), null);
  assert.equal(wantsSheet('Not sure / need advice', '300 cfm at -40°C dew point'), null);
  assert.equal(wantsSheet('Industrial Process Chillers', '5 TR at 15 °C'), null);
  assert.equal(wantsSheet('Refrigerated Air Dryers', 'please call me'), null);
  assert.equal(pick('Refrigerated Air Dryers', '5000 CFM 7 bar'), null);
});
test('query round-trips and the sheet escapes the reference', () => {
  const v = wantsSheet('Refrigerated Air Dryers', '300 CFM 7 bar 40 °C');
  assert.deepEqual(fromQuery('?' + query(v)), v);
  assert.match(render(v, D, 'WE-ABC123'), /Ref WE-ABC123/);
  assert.doesNotMatch(render(v, D, '<script>'), /<script>/);
});
