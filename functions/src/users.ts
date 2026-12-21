import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin';
import { calculateBadgeProgress, type BadgeDay, type BadgeProgress } from './badges';
import { requestN8nPlan } from './n8n';
import {
  calculateDailyScore,
  createFallbackPlan,
  parseTomorrowPlan,
  type DailyMetrics,
  type TomorrowPlan,
} from './plans';
import { calculateNextStreak, getDayKeyForTime, type StreakState } from './streak';
import { requireInteger, requirePasswordAccount, requireRecord, requireText } from './validation';

const N8N_WEBHOOK_URL = defineSecret('N8N_WEBHOOK_URL');
const N8N_WEBHOOK_SECRET = defineSecret('N8N_WEBHOOK_SECRET');
const defaultStreak: StreakState = {
  güncel: 0,
  enUzun: 0,
  sonKayitGunu: null,
};
const genders = new Set(['kadın', 'erkek', 'belirtmek istemiyorum']);
const goals: DailyMetrics = { adim: 8_000, su: 8, ogun: 3 };
function nextDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  return date.toISOString().slice(0, 10);
}

function asStreak(value: unknown): StreakState | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.güncel !== 'number' ||
    typeof candidate.enUzun !== 'number' ||
    (typeof candidate.sonKayitGunu !== 'string' && candidate.sonKayitGunu !== null)
  ) {
    return undefined;
  }
  return {
    güncel: candidate.güncel,
    enUzun: candidate.enUzun,
    sonKayitGunu: candidate.sonKayitGunu,
  };
}

async function loadRecentDays(uid: string): Promise<BadgeDay[]> {
  const snapshot = await db
    .collection('users')
    .doc(uid)
    .collection('days')
    .orderBy('kayitZamani', 'desc')
    .limit(3)
    .get();
  return snapshot.docs.map((day) => ({
    gunKey: day.id,
    adim: typeof day.get('adim') === 'number' ? day.get('adim') : 0,
    su: typeof day.get('su') === 'number' ? day.get('su') : 0,
    ogun: typeof day.get('ogun') === 'number' ? day.get('ogun') : 0,
  }));
}

function existingPlan(
  data: Record<string, unknown> | undefined,
  age: number,
  fallback: TomorrowPlan,
): { plan: TomorrowPlan; source: 'n8n' | 'gemini' | 'sablon' } {
  if (!data) {
    return { plan: fallback, source: 'sablon' };
  }
  const plan = parseTomorrowPlan(data.plan, age) ?? fallback;
  return {
    plan,
    source:
      data.kaynak === 'n8n' ? 'n8n' : data.kaynak === 'gemini' ? 'gemini' : 'sablon',
  };
}

async function createOrReadPlan(
  uid: string,
  dayKey: string,
  profile: { yas: number },
  today: DailyMetrics,
): Promise<{ plan: TomorrowPlan; source: 'n8n' | 'gemini' | 'sablon' }> {
  const planRef = db.collection('users').doc(uid).collection('plans').doc(dayKey);
  const fallback = createFallbackPlan(profile.yas, today);
  const claim = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(planRef);
    if (snapshot.exists) {
      const current = snapshot.data() ?? {};
      const lease = current.leaseSonu;
      const leaseExpired =
        current.durum === 'olusturuluyor' &&
        (!(lease instanceof Timestamp) || lease.toMillis() <= Date.now());
      if (!leaseExpired) {
        return { shouldGenerate: false, data: current };
      }
      transaction.set(
        planRef,
        {
          durum: 'olusturuluyor',
          leaseSonu: Timestamp.fromMillis(Date.now() + 20_000),
        },
        { merge: true },
      );
      return { shouldGenerate: true, data: undefined };
    }

    transaction.create(planRef, {
      gunKey: dayKey,
      yarinGun: nextDayKey(dayKey),
      plan: fallback,
      kaynak: 'sablon',
      durum: 'olusturuluyor',
      leaseSonu: Timestamp.fromMillis(Date.now() + 20_000),
      olusturmaZamani: FieldValue.serverTimestamp(),
    });
    return { shouldGenerate: true, data: undefined };
  });

  if (!claim.shouldGenerate) {
    return existingPlan(claim.data, profile.yas, fallback);
  }

  let plan = fallback;
  let source: 'n8n' | 'sablon' = 'sablon';
  try {
    const webhookUrl = N8N_WEBHOOK_URL.value();
    const webhookSecret = N8N_WEBHOOK_SECRET.value();
    if (!webhookUrl || !webhookSecret) {
      throw new Error('n8n webhook adresi veya gizli anahtarı tanımlı değil.');
    }
    const recentDays = await loadRecentDays(uid);
    const score = calculateDailyScore(today);
    const result = await requestN8nPlan(webhookUrl, webhookSecret, {
      dayKey,
      age: profile.yas,
      today,
      goals,
      score,
      recentDays: recentDays.map(({ gunKey, adim, su, ogun }) => ({
        dayKey: gunKey,
        adim,
        su,
        ogun,
      })),
    });
    plan = result.plan;
    source = 'n8n';
  } catch (error) {
    console.error('n8n planı üretilemedi; güvenli şablon plan kullanılacak.', error);
  }

  await planRef.set(
    {
      plan,
      kaynak: source,
      durum: 'hazir',
      leaseSonu: FieldValue.delete(),
      guncellemeZamani: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return { plan, source };
}

async function updateBadges(
  uid: string,
  dayKey: string,
  streak: StreakState,
): Promise<{ badges: BadgeProgress[]; newlyEarned: string[] }> {
  const weekStart = new Date(`${dayKey}T00:00:00.000Z`);
  const weekday = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - weekday);
  const weekStartKey = weekStart.toISOString().slice(0, 10);
  const monthStartKey = `${dayKey.slice(0, 7)}-01`;
  const fromKey = weekStartKey < monthStartKey ? weekStartKey : monthStartKey;
  const dayCollection = db.collection('users').doc(uid).collection('days');
  const snapshots = await dayCollection
    .where(FieldPath.documentId(), '>=', fromKey)
    .where(FieldPath.documentId(), '<=', dayKey)
    .get();
  const records = snapshots.docs.map((day) => ({
    gunKey: day.id,
    adim: typeof day.get('adim') === 'number' ? day.get('adim') : 0,
    su: typeof day.get('su') === 'number' ? day.get('su') : 0,
    ogun: typeof day.get('ogun') === 'number' ? day.get('ogun') : 0,
  }));
  const badges = calculateBadgeProgress(dayKey, records, streak.güncel);
  const refs = badges.map((badge) =>
    db.collection('users').doc(uid).collection('badges').doc(badge.id),
  );
  const previousEarned: boolean[] = [];

  await db.runTransaction(async (transaction) => {
    const snapshots = [];
    for (const ref of refs) {
      snapshots.push(await transaction.get(ref));
    }
    snapshots.forEach((snapshot, index) => {
      const wasEarned = snapshot.exists && snapshot.get('kazanildi') === true;
      previousEarned[index] = wasEarned;
      const badge = { ...badges[index], kazanildi: badges[index].kazanildi || wasEarned };
      transaction.set(
        refs[index],
        {
          ...badge,
          kazanmaZamani: wasEarned
            ? snapshot.get('kazanmaZamani')
            : badge.kazanildi
              ? FieldValue.serverTimestamp()
              : null,
          guncellemeZamani: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    });
  });

  const savedBadges = badges.map((badge, index) => ({
    ...badge,
    kazanildi: badge.kazanildi || previousEarned[index],
  }));
  return {
    badges: savedBadges,
    newlyEarned: savedBadges
      .filter((badge, index) => badge.kazanildi && !previousEarned[index])
      .map((badge) => badge.ad),
  };
}

export const completeProfile = onCall({ region: 'europe-west1' }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const ad = requireText(data, 'ad', 80);
  const yas = requireInteger(data, 'yas', 10, 120);
  const cinsiyet = requireText(data, 'cinsiyet', 40);

  if (!genders.has(cinsiyet) || data.onaylandi !== true) {
    throw new HttpsError('invalid-argument', 'Profil bilgilerini ve zorunlu onayı kontrol et.');
  }

  const userRef = db.collection('users').doc(uid);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(userRef);
    const previous = snapshot.data();
    transaction.set(
      userRef,
      {
        ad,
        yas,
        cinsiyet,
        onayTarihi: previous?.onayTarihi ?? FieldValue.serverTimestamp(),
        admin: previous?.admin === true,
        streak: asStreak(previous?.streak) ?? defaultStreak,
      },
      { merge: true },
    );
  });

  return { ok: true };
});

export const saveDay = onCall(
  {
    region: 'europe-west1',
    timeoutSeconds: 30,
    secrets: [N8N_WEBHOOK_URL, N8N_WEBHOOK_SECRET],
  },
  async (request) => {
    const uid = requirePasswordAccount(request);
    const data = requireRecord(request.data);
    const adim = requireInteger(data, 'adim', 0, 100_000);
    const su = requireInteger(data, 'su', 0, 30);
    const ogun = requireInteger(data, 'ogun', 0, 6);
    const timeZone =
      data.zamanDilimi === undefined
        ? 'Europe/Istanbul'
        : requireText(data, 'zamanDilimi', 100);

    let gunKey: string;
    try {
      gunKey = getDayKeyForTime(new Date(), timeZone);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new HttpsError('invalid-argument', 'Saat dilimi tanınmadı.');
      }
      throw error;
    }

    const userRef = db.collection('users').doc(uid);
    const dayRef = userRef.collection('days').doc(gunKey);
    const today: DailyMetrics = { adim, su, ogun };
    const dailyScore = calculateDailyScore(today);
    let streakResult = defaultStreak;

    await db.runTransaction(async (transaction) => {
      const userSnapshot = await transaction.get(userRef);
      if (!userSnapshot.exists) {
        throw new HttpsError('failed-precondition', 'Önce profilini tamamlamalısın.');
      }

      streakResult = calculateNextStreak(asStreak(userSnapshot.get('streak')), gunKey);
      transaction.set(
        dayRef,
        {
          adim,
          su,
          ogun,
          skor: dailyScore,
          kaydedildi: true,
          kayitZamani: FieldValue.serverTimestamp(),
          zamanDilimi: timeZone,
        },
        { merge: true },
      );
      transaction.set(userRef, { streak: streakResult, zamanDilimi: timeZone }, { merge: true });
    });

    const profileSnapshot = await userRef.get();
    const profile = {
      yas: typeof profileSnapshot.get('yas') === 'number' ? profileSnapshot.get('yas') : 18,
    };
    const [{ plan, source }, { badges, newlyEarned }] = await Promise.all([
      createOrReadPlan(uid, gunKey, profile, today),
      updateBadges(uid, gunKey, streakResult),
    ]);

    return {
      ok: true,
      gunKey,
      streak: streakResult,
      gunlukSkor: dailyScore,
      plan,
      planKaynak: source,
      yeniRozetler: newlyEarned,
      rozetler: badges,
    };
  },
);
