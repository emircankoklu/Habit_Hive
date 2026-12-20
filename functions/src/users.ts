import { GoogleGenAI } from '@google/genai';
import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin';
import { calculateBadgeProgress, type BadgeDay, type BadgeProgress } from './badges';
import { createFallbackPlan, parseTomorrowPlan, type DailyMetrics, type TomorrowPlan } from './plans';
import { calculateNextStreak, getDayKeyForTime, type StreakState } from './streak';
import { requireInteger, requirePasswordAccount, requireRecord, requireText } from './validation';

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const defaultStreak: StreakState = {
  güncel: 0,
  enUzun: 0,
  sonKayitGunu: null,
};
const genders = new Set(['kadın', 'erkek', 'belirtmek istemiyorum']);
const goals: DailyMetrics = { adim: 8_000, su: 8, ogun: 3 };
const planResponseSchema = {
  type: 'object',
  properties: {
    ozet: { type: 'string' },
    yarinSpor: {
      type: 'array',
      minItems: 2,
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          ad: { type: 'string' },
          sure: { type: 'string' },
          aciklama: { type: 'string' },
        },
        required: ['ad', 'sure', 'aciklama'],
        additionalProperties: false,
      },
    },
    beslenme: {
      type: 'array',
      minItems: 2,
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          ad: { type: 'string' },
          aciklama: { type: 'string' },
        },
        required: ['ad', 'aciklama'],
        additionalProperties: false,
      },
    },
    suOnerisi: { type: 'string' },
    motivasyon: { type: 'string' },
    uyari: { type: 'string' },
  },
  required: ['ozet', 'yarinSpor', 'beslenme', 'suOnerisi', 'motivasyon', 'uyari'],
  additionalProperties: false,
};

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

function makePrompt(
  profile: { yas: number; cinsiyet: string },
  today: DailyMetrics,
  recentDays: BadgeDay[],
): string {
  const gentle = profile.yas < 18 || today.adim < 2_000 || today.su < 2 || today.ogun === 0;
  const summary = recentDays.map(({ gunKey, adim, su, ogun }) => ({ gunKey, adim, su, ogun }));
  return [
    'HabitHive için Türkçe, kısa ve cesaretlendirici bir sonraki gün planı oluştur.',
    'Yalnızca istenen JSON şemasına uyan JSON döndür; Markdown kullanma.',
    'Küçük ilerlemeleri kutla; yargılayan, utandıran, baskı kuran, ceza veren dil kullanma.',
    'Kalori veya kilo hedefi, aç kalma, takviye, teşhis ya da tıbbi tavsiye verme.',
    'Spor 2-3 madde, beslenme 2-3 madde olsun. Öneriler kısa ve genel iyi yaşam önerileri olmalı.',
    'suOnerisi alanında sıvı tüketimini güne yaymayı öner; kişiye özel tıbbi miktar belirleme.',
    'uyari alanında bunun tıbbi tavsiye olmadığını açıkça belirt.',
    gentle
      ? 'Kullanıcı reşit değil veya bugünkü verileri çok düşük: hareketi özellikle hafif ve isteğe bağlı tut; yoğun egzersiz önermeme.'
      : 'Hareket önerilerini hafif-orta düzeyde ve isteğe bağlı tut.',
    `Kullanıcı yaşı: ${profile.yas}; cinsiyeti: ${profile.cinsiyet}.`,
    `Bugünkü değerler: ${JSON.stringify(today)}; hedefler: ${JSON.stringify(goals)}.`,
    `Son 3 günün özeti: ${JSON.stringify(summary)}.`,
  ].join('\n');
}

async function requestGeminiPlan(
  apiKey: string,
  age: number,
  profile: { yas: number; cinsiyet: string },
  today: DailyMetrics,
  recentDays: BadgeDay[],
): Promise<TomorrowPlan> {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash',
    contents: makePrompt(profile, today, recentDays),
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: planResponseSchema,
      maxOutputTokens: 900,
      temperature: 0.4,
      automaticContinuation: false,
      abortSignal: AbortSignal.timeout(10_000),
    },
  });
  const text = response.text;
  if (!text) {
    throw new Error('Gemini yanıtı boş döndü.');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(text);
  } catch {
    throw new Error('Gemini yanıtı geçerli JSON değil.');
  }
  const plan = parseTomorrowPlan(decoded, age);
  if (!plan) {
    throw new Error('Gemini yanıtı güvenli plan şemasına uymuyor.');
  }
  return plan;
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
): { plan: TomorrowPlan; source: 'gemini' | 'sablon' } {
  if (!data) {
    return { plan: fallback, source: 'sablon' };
  }
  const plan = parseTomorrowPlan(data.plan, age) ?? fallback;
  return {
    plan,
    source: data.kaynak === 'gemini' ? 'gemini' : 'sablon',
  };
}

async function createOrReadPlan(
  uid: string,
  dayKey: string,
  profile: { yas: number; cinsiyet: string },
  today: DailyMetrics,
): Promise<{ plan: TomorrowPlan; source: 'gemini' | 'sablon' }> {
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
  let source: 'gemini' | 'sablon' = 'sablon';
  try {
    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY gizli değişkeni tanımlı değil.');
    }
    const recentDays = await loadRecentDays(uid);
    plan = await requestGeminiPlan(apiKey, profile.yas, profile, today, recentDays);
    source = 'gemini';
  } catch (error) {
    console.error('Gemini planı üretilemedi; güvenli şablon plan kullanılacak.', error);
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
  { region: 'europe-west1', timeoutSeconds: 30, secrets: [GEMINI_API_KEY] },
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
      cinsiyet:
        typeof profileSnapshot.get('cinsiyet') === 'string'
          ? profileSnapshot.get('cinsiyet')
          : 'belirtmek istemiyorum',
    };
    const today: DailyMetrics = { adim, su, ogun };
    const [{ plan, source }, { badges, newlyEarned }] = await Promise.all([
      createOrReadPlan(uid, gunKey, profile, today),
      updateBadges(uid, gunKey, streakResult),
    ]);

    return {
      ok: true,
      gunKey,
      streak: streakResult,
      plan,
      planKaynak: source,
      yeniRozetler: newlyEarned,
      rozetler: badges,
    };
  },
);
