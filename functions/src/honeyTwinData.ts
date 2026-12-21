import { FieldPath } from 'firebase-admin/firestore';
import { db } from './admin';
import type { BehaviorDay } from './behavior';

export interface StoredDailyRecord extends Record<string, unknown> {
  adim: number;
  su: number;
  ogun: number;
  kaydedildi: true;
}

function shiftDay(dayKey: string, offset: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

export function isValidDayKey(dayKey: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    return false;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === dayKey;
}

export function isValidDailyRecord(value: Record<string, unknown>): value is StoredDailyRecord {
  return (
    value.kaydedildi === true &&
    typeof value.adim === 'number' &&
    Number.isSafeInteger(value.adim) &&
    value.adim >= 0 &&
    value.adim <= 100_000 &&
    typeof value.su === 'number' &&
    Number.isSafeInteger(value.su) &&
    value.su >= 0 &&
    value.su <= 30 &&
    typeof value.ogun === 'number' &&
    Number.isSafeInteger(value.ogun) &&
    value.ogun >= 0 &&
    value.ogun <= 6
  );
}

export async function loadBehaviorHistory(
  uid: string,
  todayKey: string,
): Promise<{ records: BehaviorDay[]; invalidRecordCount: number }> {
  const firstDay = shiftDay(todayKey, -29);
  const daySnapshot = await db
    .collection('users')
    .doc(uid)
    .collection('days')
    .where(FieldPath.documentId(), '>=', firstDay)
    .where(FieldPath.documentId(), '<=', todayKey)
    .get();
  const records: BehaviorDay[] = [];
  let invalidRecordCount = 0;
  for (const day of daySnapshot.docs) {
    const value = day.data();
    if (value.kaydedildi !== true) {
      continue;
    }
    if (!isValidDayKey(day.id) || !isValidDailyRecord(value)) {
      invalidRecordCount += 1;
      continue;
    }
    records.push({
      dayKey: day.id,
      adim: value.adim,
      su: value.su,
      ogun: value.ogun,
    });
  }
  return { records, invalidRecordCount };
}
