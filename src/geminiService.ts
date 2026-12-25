import type {
  BodyProfile,
  DailyData,
  DailyNutritionLog,
  MealType,
  OnboardingOverview,
  RichDailySummary,
  TomorrowPlan,
} from './contracts';
import { createLocalOnboardingOverview, MEAL_META, summarizeNutritionDay } from './nutrition';
import { createLocalFallbackPlan, fetchOrCreateSparkPlan } from './n8nPlan';

const STORAGE_KEY_1 = 'habithive-gemini-key-1';
const STORAGE_KEY_2 = 'habithive-gemini-key-2';

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-2.5-flash'] as const;

const keyCooldownUntil = new Map<string, number>();
let roundRobinCounter = 0;

export function resetGeminiKeyStateForTests(): void {
  keyCooldownUntil.clear();
  roundRobinCounter = 0;
}

function getCooldownMsForStatus(status: number): number {
  if (status === 401 || status === 403) {
    return 10 * 60_000; // Invalid/unauthorized key -> 10 min cooldown
  }
  if (status === 429) {
    return 90_000; // Quota / RPM limit -> 90 s cooldown
  }
  if (status === 503 || status === 504 || status === 500 || status === 408) {
    return 45_000; // High traffic / transient overload -> 45 s cooldown
  }
  return 0;
}

function shouldSwitchKeyImmediately(status: number): boolean {
  return (
    status === 401 ||
    status === 403 ||
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

export function selectOrderedKeysForRequest(keys: string[], now = Date.now()): string[] {
  const unique = Array.from(new Set(keys.filter((k) => k.length > 10)));
  if (unique.length <= 1) {
    return unique;
  }

  const startIdx = roundRobinCounter % unique.length;
  roundRobinCounter = (roundRobinCounter + 1) % unique.length;
  const rotated = [...unique.slice(startIdx), ...unique.slice(0, startIdx)];

  const healthy = rotated.filter((k) => (keyCooldownUntil.get(k) ?? 0) <= now);
  const cooling = rotated
    .filter((k) => (keyCooldownUntil.get(k) ?? 0) > now)
    .sort((a, b) => (keyCooldownUntil.get(a) ?? 0) - (keyCooldownUntil.get(b) ?? 0));

  return [...healthy, ...cooling];
}

export interface AnalyzedFoodResult {
  ad: string;
  porsiyon: string;
  kalori: number;
  karb: number;
  protein: number;
  yag: number;
  lif: number;
  saglikPuani: number;
  degerlendirme: string;
  detectedBarcode?: string;
}

export function getStoredGeminiKeys(): { key1: string; key2: string } {
  let stored1 = '';
  let stored2 = '';
  try {
    stored1 = window.localStorage.getItem(STORAGE_KEY_1)?.trim() ?? '';
    stored2 = window.localStorage.getItem(STORAGE_KEY_2)?.trim() ?? '';
  } catch {
    // Ignore storage read errors.
  }
  const env1 = import.meta.env.VITE_GEMINI_API_KEY?.trim() ?? '';
  const env2 = import.meta.env.VITE_GEMINI_API_KEY_2?.trim() ?? '';

  return {
    key1: stored1 || env1,
    key2: stored2 || env2,
  };
}

export function saveGeminiKeys(key1: string, key2: string): void {
  try {
    const clean1 = key1.trim();
    const clean2 = key2.trim();
    if (clean1) {
      window.localStorage.setItem(STORAGE_KEY_1, clean1);
    } else {
      window.localStorage.removeItem(STORAGE_KEY_1);
    }
    if (clean2) {
      window.localStorage.setItem(STORAGE_KEY_2, clean2);
    } else {
      window.localStorage.removeItem(STORAGE_KEY_2);
    }
  } catch {
    // Ignore storage write errors.
  }
}

export function getActiveGeminiKeyCount(): number {
  const { key1, key2 } = getStoredGeminiKeys();
  return [key1, key2].filter((k) => k.length > 10).length;
}

function getOrderedKeys(): string[] {
  const { key1, key2 } = getStoredGeminiKeys();
  return selectOrderedKeysForRequest([key1, key2]);
}

export async function callGeminiStructured<T>(params: {
  systemInstruction: string;
  parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  >;
  schema: Record<string, unknown>;
  timeoutMs?: number;
  keysOverride?: string[];
  fetchImpl?: typeof fetch;
}): Promise<T> {
  const keys = params.keysOverride
    ? selectOrderedKeysForRequest(params.keysOverride)
    : getOrderedKeys();
  if (keys.length === 0) {
    throw new Error('Gemini API anahtarı yapılandırılmamış.');
  }

  const fetchFn = params.fetchImpl ?? fetch;
  let lastError: Error = new Error('Gemini isteği başarısız oldu.');

  for (const apiKey of keys) {
    for (const model of GEMINI_MODELS) {
      try {
        const response = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: params.systemInstruction }],
              },
              contents: [
                {
                  role: 'user',
                  parts: params.parts,
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseJsonSchema: params.schema,
              },
            }),
            signal: AbortSignal.timeout(params.timeoutMs ?? 20_000),
          },
        );

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          lastError = new Error(`Gemini HTTP ${response.status}: ${errText.slice(0, 120)}`);
          const cooldown = getCooldownMsForStatus(response.status);
          if (cooldown > 0) {
            keyCooldownUntil.set(apiKey, Date.now() + cooldown);
          }
          if (shouldSwitchKeyImmediately(response.status)) {
            break;
          }
          continue;
        }

        // Key succeeded -> clear any prior cooldown
        keyCooldownUntil.delete(apiKey);

        const payload = (await response.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          lastError = new Error('Gemini boş yanıt döndürdü.');
          continue;
        }

        return JSON.parse(rawText) as T;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Gemini bağlantı hatası.');
        keyCooldownUntil.set(apiKey, Date.now() + 20_000);
        // On timeout or network failure, fail over to the next key immediately.
        break;
      }
    }
  }

  throw lastError;
}

export async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.readAsDataURL(file);
  });
  const [header, base64] = dataUrl.split(',', 2);
  const mimeMatch = header.match(/data:([^;]+);base64/);
  return {
    base64: base64 ?? '',
    mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
  };
}

export async function analyzeFoodWithGemini(params: {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
  mealType: MealType;
}): Promise<AnalyzedFoodResult> {
  const mealLabel = MEAL_META[params.mealType].label;
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (params.imageBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || 'image/jpeg',
        data: params.imageBase64,
      },
    });
  }

  const userPrompt = params.text?.trim()
    ? `Öğün: ${mealLabel}. Kullanıcının girdisi: "${params.text.trim()}". Besin değerlerini ve porsiyonu Türkçe analiz et.`
    : `Öğün: ${mealLabel}. Bu fotoğraftaki yiyecek veya besin etiketi / barkodu analiz et ve toplam kalori ile makro besinleri Türkçe tahmin et.`;

  parts.push({ text: userPrompt });

  const schema = {
    type: 'object',
    properties: {
      ad: { type: 'string', description: 'Yemeğin kısa ve net Türkçe adı' },
      porsiyon: { type: 'string', description: 'Tahmini porsiyon (ör. 1 tabak ~280 g)' },
      kalori: { type: 'number', description: 'Toplam kcal değeri' },
      karb: { type: 'number', description: 'Karbonhidrat gramı' },
      protein: { type: 'number', description: 'Protein gramı' },
      yag: { type: 'number', description: 'Yağ gramı' },
      lif: { type: 'number', description: 'Lif gramı' },
      saglikPuani: { type: 'integer', description: '1 ile 5 arası besin dengesi puanı' },
      degerlendirme: { type: 'string', description: '1 cümlelik Türkçe besin yorumu' },
      detectedBarcode: { type: 'string', description: 'Görselde barkod numarası varsa sadece rakamlar, yoksa boş string' },
    },
    required: ['ad', 'porsiyon', 'kalori', 'karb', 'protein', 'yag', 'lif', 'saglikPuani', 'degerlendirme'],
  };

  const result = await callGeminiStructured<AnalyzedFoodResult>({
    systemInstruction:
      'Sen HabitHive uygulamasının nazik ve bilimsel temelli Türkçe beslenme analistisin. Tıbbi teşhis koyma. Porsiyon, kalori ve makroları gerçekçi tahmin et.',
    parts,
    schema,
  });

  return {
    ad: result.ad?.trim() || 'Öğün Kaydı',
    porsiyon: result.porsiyon?.trim() || '1 porsiyon',
    kalori: Math.max(0, Math.round(result.kalori || 0)),
    karb: Math.max(0, Math.round(result.karb || 0)),
    protein: Math.max(0, Math.round(result.protein || 0)),
    yag: Math.max(0, Math.round(result.yag || 0)),
    lif: Math.max(0, Math.round(result.lif || 0)),
    saglikPuani: Math.min(5, Math.max(1, Math.round(result.saglikPuani || 3))),
    degerlendirme: result.degerlendirme?.trim() || 'Dengeli bir öğün için porsiyonuna dikkat et.',
    detectedBarcode: result.detectedBarcode?.replace(/[^0-9]/g, '') || undefined,
  };
}

export async function generateOnboardingOverviewWithGemini(params: {
  name: string;
  age: number;
  gender: string;
  bodyProfile: BodyProfile;
}): Promise<OnboardingOverview> {
  const localFallback = createLocalOnboardingOverview({
    name: params.name,
    age: params.age,
    bodyProfile: params.bodyProfile,
  });

  if (getOrderedKeys().length === 0) {
    return localFallback;
  }

  try {
    const schema = {
      type: 'object',
      properties: {
        baslik: { type: 'string' },
        vkiYorumu: { type: 'string' },
        kaloriStratejisi: { type: 'string' },
        ilkAdimlar: { type: 'array', items: { type: 'string' } },
        motivasyon: { type: 'string' },
      },
      required: ['baslik', 'vkiYorumu', 'kaloriStratejisi', 'ilkAdimlar', 'motivasyon'],
    };

    const prompt = [
      `Kullanıcı adı: ${params.name}, Yaş: ${params.age}, Cinsiyet: ${params.gender}.`,
      `Boy: ${params.bodyProfile.boyCm} cm, Mevcut Kilo: ${params.bodyProfile.kiloKg} kg, Hedef Kilo: ${params.bodyProfile.hedefKiloKg} kg.`,
      `VKİ: ${params.bodyProfile.vki} (${params.bodyProfile.vkiKategori}).`,
      `Hedef tipi: ${params.bodyProfile.hedefTipi}, Haftalık hız: ${params.bodyProfile.haftalikHizKg} kg, Aktivite: ${params.bodyProfile.aktiviteDuzeyi}.`,
      `Hesaplanan günlük kalori hedefi: ${params.bodyProfile.gunlukKaloriHedefi} kcal.`,
      `Makrolar: ${params.bodyProfile.makroHedefleri.protein}g protein, ${params.bodyProfile.makroHedefleri.karb}g karbonhidrat, ${params.bodyProfile.makroHedefleri.yag}g yağ.`,
      'Bu kullanıcıya kayıt olur olmaz gösterilecek sıcak, motive edici, kişiye özel 1 bakış özeti hazırla. Tıbbi tavsiye verme, baskıcı dil kullanma.',
    ].join('\n');

    const ai = await callGeminiStructured<Omit<OnboardingOverview, 'kaynak'>>({
      systemInstruction:
        'Sen HabitHive sağlıklı yaşam ve beslenme koçusun. Yanıtın Türkçe, destekleyici, net ve anlaşılır olmalı.',
      parts: [{ text: prompt }],
      schema,
      timeoutMs: 15_000,
    });

    return {
      baslik: ai.baslik?.trim() || localFallback.baslik,
      vkiYorumu: ai.vkiYorumu?.trim() || localFallback.vkiYorumu,
      kaloriStratejisi: ai.kaloriStratejisi?.trim() || localFallback.kaloriStratejisi,
      ilkAdimlar:
        Array.isArray(ai.ilkAdimlar) && ai.ilkAdimlar.length > 0
          ? ai.ilkAdimlar.slice(0, 3)
          : localFallback.ilkAdimlar,
      motivasyon: ai.motivasyon?.trim() || localFallback.motivasyon,
      kaynak: 'gemini',
    };
  } catch {
    return localFallback;
  }
}

export async function generateRichDailySummary(params: {
  uid: string;
  dayKey: string;
  nextDayKey: string;
  name: string;
  age: number;
  habits: DailyData;
  nutrition: DailyNutritionLog;
  bodyProfile: BodyProfile;
  score: number;
}): Promise<RichDailySummary> {
  const nutSummary = summarizeNutritionDay(
    params.nutrition,
    params.habits.adim,
    params.bodyProfile.gunlukKaloriHedefi,
  );

  const baseCalories = {
    hedef: params.bodyProfile.gunlukKaloriHedefi,
    alinan: nutSummary.consumedKcal,
    yakilan: nutSummary.burnedKcal,
    kalan: nutSummary.remainingKcal,
  };
  const baseMacros = {
    karb: nutSummary.carbsG,
    protein: nutSummary.proteinG,
    yag: nutSummary.fatG,
  };

  if (getOrderedKeys().length > 0) {
    try {
      const schema = {
        type: 'object',
        properties: {
          gununAnalizi: { type: 'string' },
          gucluYanlar: { type: 'array', items: { type: 'string' } },
          gelisimOnerisi: { type: 'string' },
          plan: {
            type: 'object',
            properties: {
              ozet: { type: 'string' },
              yarinSpor: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    ad: { type: 'string' },
                    sure: { type: 'string' },
                    aciklama: { type: 'string' },
                  },
                  required: ['ad', 'sure', 'aciklama'],
                },
              },
              beslenme: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    ad: { type: 'string' },
                    aciklama: { type: 'string' },
                  },
                  required: ['ad', 'aciklama'],
                },
              },
              suOnerisi: { type: 'string' },
              motivasyon: { type: 'string' },
              uyari: { type: 'string' },
            },
            required: ['ozet', 'yarinSpor', 'beslenme', 'suOnerisi', 'motivasyon', 'uyari'],
          },
        },
        required: ['gununAnalizi', 'gucluYanlar', 'gelisimOnerisi', 'plan'],
      };

      const mealLines = params.nutrition.yemekler.map(
        (m) => `${MEAL_META[m.ogun].label}: ${m.ad} (${m.kalori} kcal, P:${m.protein}g K:${m.karb}g Y:${m.yag}g)`,
      );

      const prompt = [
        `Kullanıcı: ${params.name} (${params.age} yaş), VKİ: ${params.bodyProfile.vki}, Hedef: ${params.bodyProfile.hedefTipi}.`,
        `Gün: ${params.dayKey}, Skor: ${params.score}/100.`,
        `Kalori: Alınan ${nutSummary.consumedKcal} kcal / Hedef ${params.bodyProfile.gunlukKaloriHedefi} kcal / Yakılan ${nutSummary.burnedKcal} kcal / Kalan ${nutSummary.remainingKcal} kcal.`,
        `Makrolar: Protein ${nutSummary.proteinG}/${params.bodyProfile.makroHedefleri.protein}g, Karb ${nutSummary.carbsG}/${params.bodyProfile.makroHedefleri.karb}g, Yağ ${nutSummary.fatG}/${params.bodyProfile.makroHedefleri.yag}g.`,
        `Alışkanlıklar: ${params.habits.adim} adım, ${params.habits.su} bardak su, ${params.nutrition.sebzePorsiyon} sebze, ${params.nutrition.meyvePorsiyon} meyve.`,
        `Öğünler: ${mealLines.length > 0 ? mealLines.join(' | ') : 'Bugün henüz öğün detayı girilmedi.'}`,
        'Bu verilere göre samimi, somut ve dolu bir gün sonu analizi + yarının Sabah/Öğle/Akşam öğün önerilerini de içeren kapsamlı bir yarın planı üret. beslenme dizisinde 3 öğün (Kahvaltı, Öğle, Akşam) önerisi olsun. Tıbbi tavsiye olmadığını uyari alanında belirt.',
      ].join('\n');

      const ai = await callGeminiStructured<{
        gununAnalizi: string;
        gucluYanlar: string[];
        gelisimOnerisi: string;
        plan: TomorrowPlan;
      }>({
        systemInstruction:
          'Sen HabitHive AI beslenme ve yaşam koçusun. Yanıtın Türkçe, sıcak, uygulanabilir ve gerçek verilere dayalı olmalı.',
        parts: [{ text: prompt }],
        schema,
        timeoutMs: 22_000,
      });

      return {
        gunKey: params.dayKey,
        yarinGun: params.nextDayKey,
        skor: params.score,
        kaloriOzeti: baseCalories,
        makroOzeti: baseMacros,
        gununAnalizi: ai.gununAnalizi,
        gucluYanlar: ai.gucluYanlar?.slice(0, 3) ?? [],
        gelisimOnerisi: ai.gelisimOnerisi,
        plan: ai.plan,
        kaynak: 'gemini',
      };
    } catch {
      // Fall through to n8n / safe local plan
    }
  }

  const n8nPlan = await fetchOrCreateSparkPlan({
    uid: params.uid,
    dayKey: params.dayKey,
    age: params.age,
    today: params.habits,
    goals: { adim: 8_000, su: 8, ogun: 3 },
    score: params.score,
  }).catch(() => ({
    gunKey: params.dayKey,
    yarinGun: params.nextDayKey,
    plan: createLocalFallbackPlan(params.age, params.habits, params.score),
    kaynak: 'sablon' as const,
    durum: 'hazir' as const,
  }));

  const proteinDiff = params.bodyProfile.makroHedefleri.protein - nutSummary.proteinG;
  return {
    gunKey: params.dayKey,
    yarinGun: params.nextDayKey,
    skor: params.score,
    kaloriOzeti: baseCalories,
    makroOzeti: baseMacros,
    gununAnalizi:
      nutSummary.consumedKcal > 0
        ? `Bugün ${nutSummary.consumedKcal.toLocaleString('tr-TR')} kcal aldın ve ${nutSummary.burnedKcal} kcal yaktın. ${nutSummary.remainingKcal >= 0 ? `Bütçende ${nutSummary.remainingKcal} kcal alan kaldı.` : `Hedefin ${Math.abs(nutSummary.remainingKcal)} kcal üzerine çıktın.`}`
        : `Bugün ${params.habits.adim.toLocaleString('tr-TR')} adım ve ${params.habits.su} bardak su ile ritmini korudun.`,
    gucluYanlar: [
      params.habits.su >= 6 ? `Su tüketimin çok iyi (${params.habits.su} bardak).` : 'Günü kaydederek serini sürdürdün.',
      nutSummary.proteinG >= params.bodyProfile.makroHedefleri.protein * 0.8
        ? `Protein hedefine güçlü yaklaştın (${nutSummary.proteinG} g).`
        : `${params.habits.adim.toLocaleString('tr-TR')} adım ile hareketini destekledin.`,
    ],
    gelisimOnerisi:
      proteinDiff > 15
        ? `Yarın tokluğu artırmak için öğünlerine yaklaşık ${proteinDiff} g daha fazla protein (yumurta, yoğurt, tavuk veya baklagil) eklemeyi deneyebilirsin.`
        : 'Sebze ve su dengesini gün içine yayarak enerjini sabit tutabilirsin.',
    plan: n8nPlan.plan,
    kaynak: n8nPlan.kaynak === 'n8n' ? 'n8n' : 'sablon',
  };
}
