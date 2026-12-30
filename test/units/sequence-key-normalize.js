'use strict';


var assert = require('assert');
var yaml   = require('../../');


// Mirrors the bounds applied by the loader when a sequence is used as a key.
var MAX_SEQ_KEY_ITEMS = 20;
var MAX_SEQ_KEY_LENGTH = 256;


function repeat(str, count) {
  var result = '', index;

  for (index = 0; index < count; index += 1) {
    result += str;
  }

  return result;
}

function aliasList(name, count) {
  var items = [], index;

  for (index = 0; index < count; index += 1) {
    items.push('*' + name);
  }

  return items.join(', ');
}

function onlyKey(object) {
  var keys = Object.keys(object);

  assert.strictEqual(keys.length, 1);
  return keys[0];
}

function assertLoadError(source, message) {
  assert.throws(function () {
    yaml.safeLoad(source);
  }, function (err) {
    return err instanceof yaml.YAMLException && err.message.indexOf(message) === 0;
  });
}


suite('Sequence keys normalization', function () {

  test('should stringify a plain sequence key', function () {
    assert.deepEqual(yaml.safeLoad('? [ a, b ]\n: v\n'), { 'a,b': 'v' });
    assert.deepEqual(yaml.safeLoad('[ a, 1, true ]: v\n'), { 'a,1,true': 'v' });
  });

  test('should stringify mapping and null items like the sequence toString', function () {
    assert.deepEqual(yaml.safeLoad('? [ { x: 1 } ]\n: v\n'), { '[object Object]': 'v' });
    assert.deepEqual(yaml.safeLoad('? [ ~, a, ~ ]\n: v\n'), { ',a,': 'v' });
    assert.deepEqual(yaml.safeLoad('? []\n: v\n'), { '': 'v' });
  });

  test('should truncate a sequence key with too many items', function () {
    var items = [], expected = [], index;

    for (index = 0; index < 30; index += 1) {
      items.push('a' + index);
      if (index < MAX_SEQ_KEY_ITEMS) expected.push('a' + index);
    }

    assert.deepEqual(
      yaml.safeLoad('? [ ' + items.join(', ') + ' ]\n: v\n'),
      { 'a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16,a17,a18,a19...': 'v' }
    );
    assert.deepEqual(
      yaml.safeLoad('? [ ' + expected.join(', ') + ' ]\n: v\n'),
      { 'a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16,a17,a18,a19': 'v' }
    );
  });

  test('should truncate a sequence key that is too long', function () {
    var chunk = repeat('x', 100),
        result = yaml.safeLoad('s: &s ' + chunk + '\n? [ *s, *s, *s, *s ]\n: v\n');

    assert.deepEqual(Object.keys(result), [ 's', chunk + ',' + chunk + ',' + repeat('x', 54) + '...' ]);
    assert.strictEqual(Object.keys(result)[1].length, MAX_SEQ_KEY_LENGTH + 3);

    // Exactly at the limit: kept as is, and the next item is cut off.
    assert.strictEqual(
      onlyKey(yaml.safeLoad('? [ ' + repeat('y', MAX_SEQ_KEY_LENGTH) + ' ]\n: v\n')),
      repeat('y', MAX_SEQ_KEY_LENGTH)
    );
    assert.strictEqual(
      onlyKey(yaml.safeLoad('? [ ' + repeat('y', MAX_SEQ_KEY_LENGTH) + ', z ]\n: v\n')),
      repeat('y', MAX_SEQ_KEY_LENGTH) + '...'
    );
  });

  test('should bound sequence keys expanded through aliases', function () {
    // A small document where every key is a sequence of aliases to a long
    // scalar: without bounds each key stringifies to ~200KB, reused 200 times.
    var lines = [ 's: &s ' + repeat('x', 1000), 'k: &k [ ' + aliasList('s', 200) + ' ]', 'list:' ],
        expected = repeat('x', MAX_SEQ_KEY_LENGTH) + '...',
        result, index;

    for (index = 0; index < 200; index += 1) {
      lines.push('  - { *k : ' + index + ' }');
    }

    result = yaml.safeLoad(lines.join('\n') + '\n');

    assert.strictEqual(result.list.length, 200);

    for (index = 0; index < 200; index += 1) {
      assert.strictEqual(onlyKey(result.list[index]), expected);
      assert.strictEqual(result.list[index][expected], index);
    }
  });

  test('should replace binary items in a sequence key', function () {
    var data = repeat('AAAA', 1000), expected = [], result, index;

    assert.deepEqual(yaml.safeLoad('? [ !!binary "AAAA", a ]\n: v\n'), { '[Binary],a': 'v' });

    for (index = 0; index < MAX_SEQ_KEY_ITEMS; index += 1) expected.push('[Binary]');

    result = yaml.safeLoad('b: &b !!binary ' + data + '\nk: &k [ ' + aliasList('b', 100) + ' ]\nm:\n  ? *k\n  : v\n');
    assert.strictEqual(onlyKey(result.m), expected.join(',') + '...');
  });

  test('should reject nested arrays inside keys', function () {
    assertLoadError('? [ [ a ] ]\n: v\n', 'nested arrays are not supported inside keys');
    assertLoadError('a: &a [ x ]\n? [ b, *a ]\n: v\n', 'nested arrays are not supported inside keys');
    assertLoadError('a: &a [ x ]\nb: &b [ *a, *a ]\n? *b\n: v\n', 'nested arrays are not supported inside keys');
  });

  test('should reject binary keys', function () {
    assertLoadError('? !!binary "AAAA"\n: v\n', 'binary keys are not supported');
    assertLoadError('b: &b !!binary ' + repeat('AAAA', 1000) + '\nm:\n  ? *b\n  : v\n', 'binary keys are not supported');
    assertLoadError('{ !!binary "AAAA" : v }\n', 'binary keys are not supported');
  });

  test('should keep scalar and mapping keys working', function () {
    assert.deepEqual(yaml.safeLoad('1: a\ntrue: b\n~: c\n'), { 1: 'a', 'true': 'b', 'null': 'c' });
    assert.deepEqual(yaml.safeLoad('? { x: 1 }\n: v\n'), { '[object Object]': 'v' });
  });
});
