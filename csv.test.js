const test = require('node:test');
const assert = require('node:assert/strict');
const { toCsv, cell } = require('../src/utils/csv');

test('quotes cells containing commas, quotes and newlines', () => {
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('line1\nline2'), '"line1\nline2"');
});

test('neutralises spreadsheet formula injection', () => {
  assert.equal(cell('=HYPERLINK("x")').startsWith("\"'="), true);
  assert.equal(cell('+1'), "'+1");
  assert.equal(cell('@SUM(A1)'), "'@SUM(A1)");
});

test('renders header and rows with CRLF endings', () => {
  const out = toCsv([{ header: 'Name', value: (r) => r.n }, { header: 'Stage', value: (r) => r.s }], [{ n: 'Ada', s: 'Offer' }]);
  assert.equal(out, 'Name,Stage\r\nAda,Offer\r\n');
});

test('null and undefined become empty cells', () => {
  assert.equal(cell(null), '');
  assert.equal(cell(undefined), '');
});
