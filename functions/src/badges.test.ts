import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateBadgeProgress, getMonthKey, getWeekStartKey, type BadgeDay } from './badges';

const day = (gunKey: string, values: Partial<BadgeDay> = {}): BadgeDay => ({
  gunKey,
  adim: 8_000,
  su: 8,
  ogun: 3,
  ...values,
});

test('hafta pazartesiden başlar ve yıl/ay sınırını doğru taşır', () => {
  assert.equal(getWeekStartKey('2026-01-01'), '2025-12-29');
  assert.equal(getMonthKey('2026-02-01'), '2026-02');
});

test('haftalık rozetleri yalnızca gerekli gün sayısında kazanır', () => {
  const records = [
    day('2026-07-13'),
    day('2026-07-14'),
    day('2026-07-15', { su: 3 }),
    day('2026-07-16'),
    day('2026-07-17'),
  ];
  const badges = calculateBadgeProgress('2026-07-17', records, 5);

  assert.equal(badges.find((badge) => badge.id.startsWith('weekly-streak'))?.ilerleme, 5);
  assert.equal(badges.find((badge) => badge.id.startsWith('weekly-water'))?.ilerleme, 4);
  assert.equal(badges.find((badge) => badge.id.startsWith('weekly-steps'))?.kazanildi, true);
});

test('aylık petek rozeti ay içindeki tam hedef günlerini sayar', () => {
  const records = Array.from({ length: 20 }, (_, index) =>
    day(`2026-02-${String(index + 1).padStart(2, '0')}`),
  );
  records.push(day('2026-01-31'));
  const badges = calculateBadgeProgress('2026-02-20', records, 30);

  assert.equal(badges.find((badge) => badge.id.startsWith('monthly-streak'))?.kazanildi, true);
  assert.equal(badges.find((badge) => badge.id.startsWith('monthly-full-hive'))?.ilerleme, 20);
  assert.equal(badges.find((badge) => badge.id.startsWith('monthly-full-hive'))?.kazanildi, true);
});

test('haftalık seride boş gün zinciri keser ve farklı aya ait gün sayılmaz', () => {
  const records = [
    day('2026-01-31'),
    day('2026-02-01', { adim: 0 }),
    day('2026-02-03'),
    day('2026-02-04'),
  ];
  const badges = calculateBadgeProgress('2026-02-04', records, 3);

  assert.equal(badges.find((badge) => badge.id.startsWith('weekly-streak'))?.ilerleme, 2);
  assert.equal(badges.find((badge) => badge.id.startsWith('monthly-full-hive'))?.ilerleme, 2);
});
