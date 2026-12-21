import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin';
import { calculateBehavioralProfile } from './behavior';
import { loadBehaviorHistory } from './honeyTwinData';
import { getDayKeyForTime } from './streak';
import { requirePasswordAccount, requireRecord } from './validation';

const region = 'europe-west1';
const defaultTimeZone = 'Europe/Istanbul';

function readCurrentStreak(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const streak = (value as Record<string, unknown>).güncel;
  return typeof streak === 'number' && Number.isSafeInteger(streak) && streak >= 0
    ? streak
    : null;
}

export const analyzeBehavior = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  if (Object.keys(data).length > 0) {
    throw new HttpsError('invalid-argument', 'Davranış analizi girdi kabul etmez.');
  }

  const userRef = db.collection('users').doc(uid);
  const userSnapshot = await userRef.get();
  if (!userSnapshot.exists) {
    throw new HttpsError('failed-precondition', 'Önce profilini tamamlamalısın.');
  }

  const timeZone = userSnapshot.get('zamanDilimi');
  const safeTimeZone = typeof timeZone === 'string' ? timeZone : defaultTimeZone;
  let todayKey: string;
  try {
    todayKey = getDayKeyForTime(new Date(), safeTimeZone);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new HttpsError('data-loss', 'Kayıtlı saat dilimi geçersiz.');
    }
    throw error;
  }

  const { records, invalidRecordCount } = await loadBehaviorHistory(uid, todayKey);

  const profile = calculateBehavioralProfile(
    todayKey,
    records,
    readCurrentStreak(userSnapshot.get('streak')),
    invalidRecordCount,
  );

  await userRef.collection('honeyTwin').doc('profile').set({
    ...profile,
    analizZamani: FieldValue.serverTimestamp(),
  });
  return profile;
});
