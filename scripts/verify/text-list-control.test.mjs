import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textListControlErrors } from './text-list-control.mjs';

const list = (control, defaultValue = []) => ({ id: 'app.list', defaultValue, control: { type: 'textList', ...control } });

test('accepts a bounded textList with string defaults', () => {
  assert.deepEqual(textListControlErrors(list({ maxItems: 20, maxLength: 280 }, ['alice'])), []);
  assert.deepEqual(textListControlErrors(list({ maxItems: 1, maxLength: 1 })), []);
});

test('ignores other control types', () => {
  assert.deepEqual(textListControlErrors({ control: { type: 'textarea' } }), []);
});

test('rejects missing or out-of-range bounds', () => {
  assert.equal(textListControlErrors(list({})).length, 2);
  assert.match(textListControlErrors(list({ maxItems: 21, maxLength: 64 }))[0], /maxItems/);
  assert.match(textListControlErrors(list({ maxItems: 0, maxLength: 64 }))[0], /maxItems/);
  assert.match(textListControlErrors(list({ maxItems: 5, maxLength: 281 }))[0], /maxLength/);
  assert.match(textListControlErrors(list({ maxItems: 5.5, maxLength: 64 }))[0], /maxItems/);
});

test('rejects defaults that are not bounded string arrays', () => {
  assert.match(textListControlErrors(list({ maxItems: 5, maxLength: 3 }, ['toolong']))[0], /defaultValue/);
  assert.match(textListControlErrors(list({ maxItems: 5, maxLength: 64 }, 'alice'))[0], /defaultValue/);
  assert.match(textListControlErrors(list({ maxItems: 5, maxLength: 64 }, [1]))[0], /defaultValue/);
});
