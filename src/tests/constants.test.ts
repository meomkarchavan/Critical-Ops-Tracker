import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeHeadshotPct,
  computeKd,
  computeKda,
  computeWinRate,
  formatDecimal,
  formatDurationSeconds,
  formatNumber,
  getFactionName,
  getGameModeName,
  getMapName,
  getRankLabel,
} from '../lib/constants.ts';

test('constants: getMapName and getGameModeName resolve known IDs and fallback cleanly', () => {
  assert.equal(getMapName(613), 'Canals');
  assert.equal(getMapName(615), 'Plaza');
  assert.ok(getMapName(999999).includes('999999'));

  assert.equal(getGameModeName(15847), 'Tournament Mode');
  assert.equal(getGameModeName(15773), 'Defuse');
  assert.ok(getGameModeName(888888).length > 0);
});

test('constants: getRankLabel handles placements, unranked, and named ranks', () => {
  assert.equal(getRankLabel(0, 5), 'Unranked');
  assert.equal(getRankLabel(0, 0), 'Unranked');
  assert.equal(getRankLabel(1, 0), 'Iron');
  assert.equal(getRankLabel(9, 0), 'Elite Ops');
});

test('constants: combat math helpers handle zero denominators safely', () => {
  assert.equal(computeKd(10, 0), 10);
  assert.equal(computeKd(0, 0), 0);
  assert.equal(computeKd(15, 10), 1.5);

  assert.equal(computeKda(10, 5, 0), 15);
  assert.equal(computeKda(10, 5, 5), 3);

  assert.equal(computeWinRate(0, 0), 0);
  assert.equal(computeWinRate(3, 1), 75);

  assert.equal(computeHeadshotPct(0, 0), 0);
  assert.equal(computeHeadshotPct(5, 20), 25);
});

test('constants: formatting helpers handle nullish values and durations', () => {
  assert.equal(formatNumber(null), '—');
  assert.equal(formatNumber(undefined), '—');
  assert.equal(formatNumber(12345), '12,345');

  assert.equal(formatDecimal(null), '—');
  assert.equal(formatDecimal(1.236, 2), '1.24');

  assert.equal(formatDurationSeconds(100, 165), '1m 05s');
  assert.equal(formatDurationSeconds(200, 100), '0m 00s');

  assert.ok(getFactionName(undefined, 0).length > 0);
  assert.ok(getFactionName(undefined, 1).length > 0);
});
