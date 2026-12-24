import type { DailyData, StoredPlan, TomorrowPlan } from './contracts';

const PLAN_CACHE_PREFIX = 'habithive-spark-plan-';
const N8N_WEBHOOK_URL = import.meta.env.VITE_N8N_WEBHOOK_URL?.trim() ?? '';
const N8N_WEBHOOK_SECRET = import.meta.env.VITE_N8N_WEBHOOK_SECRET?.trim() ?? '';

export const isClientN8nConfigured = Boolean(N8N_WEBHOOK_URL);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getNextDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function parsePlanItems(
  value: unknown,
  requireDuration: boolean,
): Array<{ ad: string; sure?: string; aciklama: string }> | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const items: Array<{ ad: string; sure?: string; aciklama: string }> = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.ad !== 'string' || typeof item.aciklama !== 'string') {
      return null;
    }
    const ad = item.ad.trim();
    const aciklama = item.aciklama.trim();
    const sure = typeof item.sure === 'string' ? item.sure.trim() : undefined;
    if (!ad || !aciklama || (requireDuration && !sure)) {
      return null;
    }
    items.push(sure ? { ad, sure, aciklama } : { ad, aciklama });
  }
  return items;
}

function parseTomorrowPlan(value: unknown): TomorrowPlan | null {
  if (!isRecord(value)) {
    return null;
  }
  const yarinSpor = parsePlanItems(value.yarinSpor, true);
  const beslenme = parsePlanItems(value.beslenme, false);
  if (
    typeof value.ozet !== 'string' ||
    !yarinSpor ||
    !beslenme ||
    typeof value.suOnerisi !== 'string' ||
    typeof value.motivasyon !== 'string' ||
    typeof value.uyari !== 'string'
  ) {
    return null;
  }
  const ozet = value.ozet.trim();
  const suOnerisi = value.suOnerisi.trim();
  const motivasyon = value.motivasyon.trim();
  const uyari = value.uyari.trim();
  if (!ozet || !suOnerisi || !motivasyon || !uyari) {
    return null;
  }
  return { ozet, yarinSpor, beslenme, suOnerisi, motivasyon, uyari };
}

export function createLocalFallbackPlan(age: number, today: DailyData, score: number): TomorrowPlan {
  const gentle = age < 18 || today.adim < 2_000 || today.su < 2 || today.ogun === 0;
  const uyari =
    age < 18
      ? 'Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir. Kendini iyi hissetmediğinde güvendiğin bir yetişkine danış.'
      : 'Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir. Kendini iyi hissetmediğinde bir sağlık uzmanına danış.';

  return {
    ozet:
      score >= 70
        ? 'Yarın da kendi ritminde, küçük adımlarla devam edebilirsin.'
        : 'Yarın için küçük ve sürdürülebilir adımlar yeterli.',
    yarinSpor: gentle
      ? [
          {
            ad: 'Rahat yürüyüş',
            sure: '10–15 dakika',
            aciklama: 'Kendini iyi hissettiğin tempoda, kısa bir yürüyüş yap.',
          },
          {
            ad: 'Esneme molası',
            sure: '5 dakika',
            aciklama: 'Zorlamadan, rahat hissettiğin birkaç esneme hareketi seç.',
          },
        ]
      : [
          {
            ad: 'Keyifli yürüyüş',
            sure: '15–20 dakika',
            aciklama: 'Konuşabilecek kadar rahat bir tempoda hareket et.',
          },
          {
            ad: 'Hareket molası',
            sure: '5–10 dakika',
            aciklama: 'Gün içinde oturmaya kısa bir hareket molası ekle.',
          },
        ],
    beslenme: [
      {
        ad: 'Renkli tabak',
        aciklama: 'Öğünlerine sevdiğin sebze veya meyvelerden eklemeyi deneyebilirsin.',
      },
      {
        ad: 'Düzenli öğün',
        aciklama: 'Gün içinde sana iyi gelen, dengeli öğünler seç.',
      },
    ],
    suOnerisi: 'Suyu gün içine yayarak, susadıkça içmeyi hatırla.',
    motivasyon:
      score >= 70
        ? 'Bugünkü istikrarın yarın için güzel bir başlangıç.'
        : 'Bugün yaptığın küçük bir şey bile ilerlemedir. Yarın kendi ritminde devam edebilirsin.',
    uyari,
  };
}

export function loadCachedSparkPlan(uid: string, dayKey: string): StoredPlan | null {
  try {
    const raw = window.localStorage.getItem(`${PLAN_CACHE_PREFIX}${uid}-${dayKey}`);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.gunKey !== dayKey || typeof parsed.yarinGun !== 'string') {
      return null;
    }
    const plan = parseTomorrowPlan(parsed.plan);
    if (!plan) {
      return null;
    }
    return {
      gunKey: dayKey,
      yarinGun: parsed.yarinGun,
      plan,
      kaynak: parsed.kaynak === 'n8n' ? 'n8n' : 'sablon',
      durum: 'hazir',
    };
  } catch {
    return null;
  }
}

function saveCachedSparkPlan(uid: string, storedPlan: StoredPlan): void {
  try {
    window.localStorage.setItem(
      `${PLAN_CACHE_PREFIX}${uid}-${storedPlan.gunKey}`,
      JSON.stringify(storedPlan),
    );
  } catch {
    // Ignore storage quota errors in browser cache.
  }
}

export async function fetchOrCreateSparkPlan(params: {
  uid: string;
  dayKey: string;
  age: number;
  today: DailyData;
  goals: DailyData;
  score: number;
}): Promise<StoredPlan> {
  const cached = loadCachedSparkPlan(params.uid, params.dayKey);
  if (cached && cached.kaynak === 'n8n') {
    return cached;
  }

  let plan = createLocalFallbackPlan(params.age, params.today, params.score);
  let kaynak: 'n8n' | 'sablon' = 'sablon';

  if (N8N_WEBHOOK_URL) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (N8N_WEBHOOK_SECRET) {
        headers['X-HabitHive-Secret'] = N8N_WEBHOOK_SECRET;
      }
      const response = await fetch(N8N_WEBHOOK_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          dayKey: params.dayKey,
          age: params.age,
          today: params.today,
          goals: params.goals,
          score: params.score,
          recentDays: [],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        const body: unknown = await response.json();
        if (isRecord(body) && body.score === params.score) {
          const parsedPlan = parseTomorrowPlan(body.plan);
          if (parsedPlan) {
            plan = parsedPlan;
            kaynak = 'n8n';
          }
        }
      }
    } catch {
      // Fall back to safe local template plan when n8n is unreachable.
    }
  }

  const storedPlan: StoredPlan = {
    gunKey: params.dayKey,
    yarinGun: getNextDayKey(params.dayKey),
    plan,
    kaynak,
    durum: 'hazir',
  };
  saveCachedSparkPlan(params.uid, storedPlan);
  return storedPlan;
}
