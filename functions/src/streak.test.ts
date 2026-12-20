import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateNextStreak,
  getDayKeyForTime,
  type StreakState,
} from './streak';

const streak = (güncel: number, enUzun: number, sonKayitGunu: string): StreakState => ({
  güncel,
  enUzun,
  sonKayitGunu,
});

test('ilk kayıt seriyi birden başlatır', () => {
  assert.deepEqual(calculateNextStreak(undefined, '2026-02-10'), {
    güncel: 1,
    enUzun: 1,
    sonKayitGunu: '2026-02-10',
  });
});

test('ardışık günde seriyi artırır', () => {
  assert.deepEqual(
    calculateNextStreak(streak(3, 5, '2026-02-10'), '2026-02-11'),
    { güncel: 4, enUzun: 5, sonKayitGunu: '2026-02-11' },
  );
});

test('bir gün atlanınca seriyi yeniden başlatır ve rekoru korur', () => {
  assert.deepEqual(
    calculateNextStreak(streak(4, 6, '2026-02-10'), '2026-02-12'),
    { güncel: 1, enUzun: 6, sonKayitGunu: '2026-02-12' },
  );
});

test('aynı günde ikinci kayıt seriyi değiştirmez', () => {
  const before = streak(4, 6, '2026-02-10');
  assert.deepEqual(calculateNextStreak(before, '2026-02-10'), before);
});

test('ay ve yıl geçişinde ardışık günleri doğru sayar', () => {
  assert.deepEqual(
    calculateNextStreak(streak(7, 7, '2025-12-31'), '2026-01-01'),
    { güncel: 8, enUzun: 8, sonKayitGunu: '2026-01-01' },
  );
  assert.deepEqual(
    calculateNextStreak(streak(2, 8, '2026-01-31'), '2026-02-01'),
    { güncel: 3, enUzun: 8, sonKayitGunu: '2026-02-01' },
  );
});

test('gün sınırını seçilen saat dilimine göre belirler', () => {
  const justBeforeIstanbulMidnight = new Date('2026-07-14T20:59:59.000Z');
  const atIstanbulMidnight = new Date('2026-07-14T21:00:00.000Z');

  assert.equal(getDayKeyForTime(justBeforeIstanbulMidnight), '2026-07-14');
  assert.equal(getDayKeyForTime(atIstanbulMidnight), '2026-07-15');
  assert.equal(
    getDayKeyForTime(atIstanbulMidnight, 'America/Los_Angeles'),
    '2026-07-14',
  );
});

test('geçersiz saat dilimini sessizce kabul etmez', () => {
  assert.throws(() =>
    getDayKeyForTime(new Date('2026-07-14T21:00:00.000Z'), 'not-a-time-zone'),
  );
});
