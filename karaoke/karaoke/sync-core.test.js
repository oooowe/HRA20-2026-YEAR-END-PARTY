const test = require('node:test');
const assert = require('node:assert/strict');
const SyncCore = require('./sync-core.js');

test('starts are recorded in order; last line default end = start+3, earlier line ends at next start', () => {
  const s = SyncCore.create(3);
  s.recordStart(1.5);
  s.recordStart(10);
  assert.equal(s.count(), 2);
  assert.deepEqual(s.state().lines[0], { start: 1.5, end: 10 });
  assert.deepEqual(s.state().lines[1], { start: 10, end: 13 });
});

test('previous end clamped to next start', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordStart(2.5);
  assert.deepEqual(s.state().lines[0], { start: 1, end: 2.5 });
});

test('Enter overrides end of last started line', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordEnd(1.8);
  assert.equal(s.state().lines[0].end, 1.8);
  s.recordStart(20);
  assert.equal(s.state().lines[0].end, 1.8); // not extended
});

test('recordEnd with no started line is ignored', () => {
  const s = SyncCore.create(3);
  s.recordEnd(5);
  assert.equal(s.count(), 0);
});

test('undo removes last start and restores clamped end', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordStart(2.5);
  s.undo();
  assert.equal(s.count(), 1);
  assert.deepEqual(s.state().lines[0], { start: 1, end: 4 });
});

test('undo of Enter-end restores default end', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordEnd(2);
  s.undo();
  assert.equal(s.count(), 1);
  assert.deepEqual(s.state().lines[0], { start: 1, end: 4 });
  s.undo();
  assert.equal(s.count(), 0);
  s.undo(); // no-op
  assert.equal(s.count(), 0);
});

test('recording beyond line count is ignored', () => {
  const s = SyncCore.create(2);
  s.recordStart(1);
  s.recordStart(5);
  s.recordStart(9);
  assert.equal(s.count(), 2);
  assert.equal(s.isComplete(), true);
});

test('toJSON rounds to 2 decimals and includes audioDuration', () => {
  const s = SyncCore.create(2);
  s.recordStart(1.23456);
  s.recordStart(7.8999);
  const j = s.toJSON(167.4567);
  assert.equal(j.audioDuration, 167.46);
  assert.deepEqual(j.lines, [{ start: 1.23, end: 7.9 }, { start: 7.9, end: 10.9 }]);
});

test('undo after double Enter restores default end step by step', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordEnd(2);
  s.recordEnd(2.5);
  s.undo();
  assert.equal(s.state().lines[0].end, 2);
  s.undo();
  assert.deepEqual(s.state().lines[0], { start: 1, end: 4 });
  s.recordStart(2.2);
  s.undo();
  assert.deepEqual(s.state().lines[0], { start: 1, end: 4 });
});

test('undo of start restores an Enter-set end of the previous line', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordEnd(5);
  s.recordStart(3);
  assert.equal(s.state().lines[0].end, 3);
  s.undo();
  assert.deepEqual(s.state().lines[0], { start: 1, end: 5 });
  s.recordStart(9); // end stays Enter-set (5), not re-defaulted
  assert.equal(s.state().lines[0].end, 5);
});

test('no Enter: previous end becomes the next start (no false interlude)', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordStart(12);
  assert.equal(s.state().lines[0].end, 12);
});

test('Enter-set end is kept when next start comes later', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordEnd(5);
  s.recordStart(12);
  assert.equal(s.state().lines[0].end, 5);
});

test('undo of a start restores the default end of the previous line', () => {
  const s = SyncCore.create(3);
  s.recordStart(1);
  s.recordStart(12);
  s.undo();
  assert.equal(s.state().lines[0].end, 4);
});
