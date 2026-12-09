import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptRoomCode, encryptRoomCode } from '../lib/roomCrypto.ts';

test('roomCrypto: encryptRoomCode and decryptRoomCode round-trip a room code', () => {
  const original = 'COPS-ALPHA-9942';
  const encrypted = encryptRoomCode(original);
  assert.ok(encrypted.length > 0);
  assert.equal(encrypted.split('.').length, 3);
  assert.notEqual(encrypted, original);
  assert.equal(decryptRoomCode(encrypted), original);
});

test('roomCrypto: produces unique ciphertext per call due to random IV', () => {
  const code = 'ROOM-7711';
  const a = encryptRoomCode(code);
  const b = encryptRoomCode(code);
  assert.notEqual(a, b);
  assert.equal(decryptRoomCode(a), code);
  assert.equal(decryptRoomCode(b), code);
});

test('roomCrypto: trims whitespace and caps room code to 64 characters', () => {
  const longCode = `   ${'X'.repeat(80)}   `;
  const encrypted = encryptRoomCode(longCode);
  const decrypted = decryptRoomCode(encrypted);
  assert.equal(decrypted, 'X'.repeat(64));
});

test('roomCrypto: returns empty string for blank input and null for invalid payloads', () => {
  assert.equal(encryptRoomCode('   '), '');
  assert.equal(decryptRoomCode(null), null);
  assert.equal(decryptRoomCode(undefined), null);
  assert.equal(decryptRoomCode(''), null);
  assert.equal(decryptRoomCode('not-three-parts'), null);
  assert.equal(decryptRoomCode('aa.bb.cc'), null);
});

test('roomCrypto: rejects tampered auth tag or ciphertext', () => {
  const encrypted = encryptRoomCode('SECRET-LOBBY');
  const [iv, tag, data] = encrypted.split('.');
  const tamperedTag = (tag[0] === 'a' ? 'b' : 'a') + tag.slice(1);
  const tamperedData = (data[0] === 'a' ? 'b' : 'a') + data.slice(1);

  assert.equal(decryptRoomCode(`${iv}.${tamperedTag}.${data}`), null);
  assert.equal(decryptRoomCode(`${iv}.${tag}.${tamperedData}`), null);
});
