import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scriptMode, scriptPolicy, validIntegrity } from '../../html-app/fragment-scripts.js';

test('script modes are explicit and nested policies can only narrow permission', () => {
  let owner = (value) => ({ hasAttribute: () => value !== null, getAttribute: () => value });
  assert.equal(scriptMode(null), 'none');
  assert.equal(scriptMode(' Integrity '), 'integrity');
  assert.equal(scriptPolicy(owner(null), 'unsafe'), 'unsafe');
  assert.equal(scriptPolicy(owner('none'), 'unsafe'), 'none');
  assert.equal(scriptPolicy(owner('integrity'), 'unsafe'), 'integrity');
  assert.equal(scriptPolicy(owner('unsafe')), 'unsafe');
  assert.throws(() => scriptMode('yes'), { code: 'INVALID_CONFIG' });
  assert.throws(() => scriptPolicy(owner('unsafe'), 'integrity'), { code: 'UNSAFE_TEMPLATE' });
  assert.throws(() => scriptPolicy(owner('integrity'), 'none'), { code: 'UNSAFE_TEMPLATE' });
});

test('integrity metadata must contain supported hashes with complete base64 digests', () => {
  let hashes = [256, 384, 512].map((bits) => 'sha' + bits + '-' + Buffer.alloc(bits / 8).toString('base64'));
  for (let hash of hashes) { assert.equal(validIntegrity(hash), true); }
  assert.equal(validIntegrity(hashes.join(' ')), true);
  for (let invalid of [null, '', 'sha1-AAAA', 'sha384-placeholder', 'sha384-!!!!', hashes[0] + ' unknown-AAAA']) {
    assert.equal(validIntegrity(invalid), false, String(invalid));
  }
});
