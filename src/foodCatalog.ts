import type { FoodEntry, MealType } from './contracts';

export interface ReadyMealItem {
  id: string;
  ad: string;
  ogun: MealType;
  kategori: string;
  porsiyon: string;
  hazirlikDk: number;
  kalori: number;
  karb: number;
  protein: number;
  yag: number;
  lif: number;
  malzemeler: string[];
  etiketler: string[];
}

export interface ExerciseTemplate {
  id: string;
  ad: string;
  ikon: string;
  met: number;
  varsayilanDk: number;
}

export const READY_MEALS: ReadyMealItem[] = [
  // SABAH (KAHVALTI)
  {
    id: 'breakfast-avocado-toast',
    ad: 'Avokadolu Tam Buğday Tost & Poşe Yumurta',
    ogun: 'sabah',
    kategori: 'Protein Kahvaltı',
    porsiyon: '1 porsiyon (220 g)',
    hazirlikDk: 10,
    kalori: 365,
    karb: 28,
    protein: 18,
    yag: 20,
    lif: 8,
    malzemeler: ['2 dilim tam buğday ekmeği', '1/2 olgun avokado', '1 adet yumurta', 'Limon suyu & pul biber'],
    etiketler: ['Lif Zengini', 'Doyurucu'],
  },
  {
    id: 'breakfast-oats-banana',
    ad: 'Tarçınlı Yulaf Ezmesi & Chia Kasesi',
    ogun: 'sabah',
    kategori: 'Dengeli Enerji',
    porsiyon: '1 kase (280 g)',
    hazirlikDk: 8,
    kalori: 340,
    karb: 52,
    protein: 14,
    yag: 9,
    lif: 9,
    malzemeler: ['45 g yulaf ezmesi', '200 ml yarım yağlı süt veya badem sütü', '1/2 muz', '1 tatlı kaşığı chia tohumu'],
    etiketler: ['Yavaş Salınımlı', 'Lif'],
  },
  {
    id: 'breakfast-menemen-lor',
    ad: 'Lor Peynirli Sebzeli Menemen',
    ogun: 'sabah',
    kategori: 'Türk Mutfağı',
    porsiyon: '1 porsiyon (260 g)',
    hazirlikDk: 12,
    kalori: 295,
    karb: 12,
    protein: 23,
    yag: 17,
    lif: 3,
    malzemeler: ['2 yumurta', '60 g az yağlı lor peyniri', '2 domates', '2 yeşil biber', '1 tatlı kaşığı zeytinyağı'],
    etiketler: ['Yüksek Protein', 'Düşük Karb'],
  },
  {
    id: 'breakfast-turkish-fit',
    ad: 'Klasik Fit Türk Kahvaltı Tabağı',
    ogun: 'sabah',
    kategori: 'Türk Mutfağı',
    porsiyon: '1 tabak (300 g)',
    hazirlikDk: 7,
    kalori: 410,
    karb: 30,
    protein: 22,
    yag: 22,
    lif: 5,
    malzemeler: ['2 haşlanmış yumurta', '40 g beyaz peynir', '6 zeytin', 'Domates, salatalık, roka', '1 dilim çavdar ekmeği'],
    etiketler: ['Geleneksel', 'Dengeli'],
  },
  {
    id: 'breakfast-omelet-spinach',
    ad: 'Ispanaklı & Beyaz Peynirli Omlet',
    ogun: 'sabah',
    kategori: 'Ketojenik / Düşük Karb',
    porsiyon: '1 porsiyon (210 g)',
    hazirlikDk: 10,
    kalori: 310,
    karb: 5,
    protein: 24,
    yag: 21,
    lif: 2,
    malzemeler: ['2 yumurta', '1 avuç taze ıspanak', '30 g az yağlı beyaz peynir', '1 çay kaşığı zeytinyağı'],
    etiketler: ['Düşük Karb', 'Yüksek Protein'],
  },
  {
    id: 'breakfast-smoothie-berry',
    ad: 'Orman Meyveli Protein Smoothie',
    ogun: 'sabah',
    kategori: 'Hızlı Kahvaltı',
    porsiyon: '1 büyük bardak (350 ml)',
    hazirlikDk: 5,
    kalori: 270,
    karb: 34,
    protein: 20,
    yag: 6,
    lif: 6,
    malzemeler: ['150 g süzme yoğurt', '100 g yaban mersini/çilek', '150 ml süt', '1 tatlı kaşığı keten tohumu'],
    etiketler: ['Hızlı', 'Antioksidan'],
  },

  // ÖĞLE
  {
    id: 'lunch-grilled-chicken-quinoa',
    ad: 'Izgara Tavuklu Kinoalı Akdeniz Kasesi',
    ogun: 'ogle',
    kategori: 'Fit Kase',
    porsiyon: '1 kase (380 g)',
    hazirlikDk: 20,
    kalori: 465,
    karb: 40,
    protein: 42,
    yag: 14,
    lif: 8,
    malzemeler: ['150 g ızgara tavuk göğsü', '60 g haşlanmış kinoa', 'Roka, cherry domates, salatalık', '1 tatlı kaşığı zeytinyağı & limon'],
    etiketler: ['Yüksek Protein', 'Tok Tutan'],
  },
  {
    id: 'lunch-lentil-soup-salad',
    ad: 'Kırmızı Mercimek Çorbası & Mevsim Salata',
    ogun: 'ogle',
    kategori: 'Ev Yemeği',
    porsiyon: '1 kase çorba + salata',
    hazirlikDk: 25,
    kalori: 350,
    karb: 48,
    protein: 16,
    yag: 9,
    lif: 11,
    malzemeler: ['1 kase mercimek çorbası', '1 dilim tam buğday ekmek', 'Bol yeşillikli nar ekşili salata'],
    etiketler: ['Bitkisel Protein', 'Lif Deposu'],
  },
  {
    id: 'lunch-tuna-salad',
    ad: 'Zeytinyağlı Ton Balıklı Yeşil Salata',
    ogun: 'ogle',
    kategori: 'Hafif & Hızlı',
    porsiyon: '1 büyük kase (320 g)',
    hazirlikDk: 8,
    kalori: 340,
    karb: 14,
    protein: 34,
    yag: 15,
    lif: 5,
    malzemeler: ['120 g süzülmüş ton balığı', 'Marul, roka, köz biber, mısır', 'Limon ve 1 tatlı kaşığı zeytinyağı'],
    etiketler: ['Omega-3', 'Hızlı'],
  },
  {
    id: 'lunch-kurufasulye-bulgur',
    ad: 'Zeytinyağlı Kuru Fasulye & Bulgur Pilavı',
    ogun: 'ogle',
    kategori: 'Türk Mutfağı',
    porsiyon: '1 porsiyon (340 g)',
    hazirlikDk: 30,
    kalori: 485,
    karb: 68,
    protein: 21,
    yag: 12,
    lif: 14,
    malzemeler: ['1 kepçe etsiz kuru fasulye', '4 yemek kaşığı bulgur pilavı', '1 kase cacık'],
    etiketler: ['Yüksek Lif', 'Klasik'],
  },
  {
    id: 'lunch-turkey-wrap',
    ad: 'Tam Buğday Lavaşta Izgara Hindi Wrap',
    ogun: 'ogle',
    kategori: 'Pratik Öğle',
    porsiyon: '1 adet (250 g)',
    hazirlikDk: 12,
    kalori: 390,
    karb: 36,
    protein: 32,
    yag: 12,
    lif: 6,
    malzemeler: ['1 tam buğday lavaş', '120 g ızgara hindi füme/göğüs', '2 yemek kaşığı süzme yoğurt sos', 'Marul ve kapya biber'],
    etiketler: ['Pratik', 'Yüksek Protein'],
  },
  {
    id: 'lunch-nohut-bowl',
    ad: 'Baharatlı Fırın Nohut & Humus Kasesi',
    ogun: 'ogle',
    kategori: 'Vegan / Bitkisel',
    porsiyon: '1 kase (330 g)',
    hazirlikDk: 20,
    kalori: 430,
    karb: 54,
    protein: 18,
    yag: 15,
    lif: 13,
    malzemeler: ['120 g haşlanmış/fırınlanmış nohut', '40 g humus', 'Kırmızı lahana, havuç, semizotu', 'Limon sos'],
    etiketler: ['Vegan', 'Yüksek Lif'],
  },

  // AKŞAM
  {
    id: 'dinner-salmon-veggies',
    ad: 'Fırın Somon & Buharda Brokoli Kuşkonmaz',
    ogun: 'aksam',
    kategori: 'Hafif Akşam',
    porsiyon: '1 porsiyon (320 g)',
    hazirlikDk: 22,
    kalori: 445,
    karb: 14,
    protein: 38,
    yag: 26,
    lif: 6,
    malzemeler: ['160 g fırın somon fileto', '150 g brokoli & kabak', 'Sarımsak, dereotu, limon'],
    etiketler: ['Omega-3', 'Düşük Karb'],
  },
  {
    id: 'dinner-izgara-kofte-cacik',
    ad: 'Izgara Köfte, Köz Sebze & Naneli Cacık',
    ogun: 'aksam',
    kategori: 'Türk Mutfağı',
    porsiyon: '4 köfte + garnitür',
    hazirlikDk: 20,
    kalori: 470,
    karb: 24,
    protein: 34,
    yag: 25,
    lif: 5,
    malzemeler: ['140 g yağsız dana köfte', 'Köz patlıcan & kapya biber', '1 kase salatalıklı cacık'],
    etiketler: ['Yüksek Protein', 'Doyurucu'],
  },
  {
    id: 'dinner-zeytinyagli-kabak',
    ad: 'Yoğurtlu Dereotlu Zeytinyağlı Kabak Sote',
    ogun: 'aksam',
    kategori: 'Hafif Akşam',
    porsiyon: '1 tabak (300 g)',
    hazirlikDk: 15,
    kalori: 245,
    karb: 18,
    protein: 11,
    yag: 14,
    lif: 5,
    malzemeler: ['2 orta boy kabak', '1 yemek kaşığı zeytinyağı', '150 g sarımsaklı süzme yoğurt', 'Dereotu'],
    etiketler: ['Düşük Kalori', 'Hafif'],
  },
  {
    id: 'dinner-chicken-stirfry',
    ad: 'Wok Tava Tavuk & Renkli Sebzeler',
    ogun: 'aksam',
    kategori: 'Dengeli Akşam',
    porsiyon: '1 porsiyon (340 g)',
    hazirlikDk: 18,
    kalori: 385,
    karb: 22,
    protein: 40,
    yag: 14,
    lif: 6,
    malzemeler: ['150 g tavuk göğsü', 'Kabak, mantar, renkli biberler', '1 tatlı kaşığı susam yağı & az tuzlu soya'],
    etiketler: ['Yüksek Protein', 'Düşük Yağ'],
  },
  {
    id: 'dinner-sea-bass-salad',
    ad: 'Fırın Levrek & Roka Soğan Salatası',
    ogun: 'aksam',
    kategori: 'Akdeniz',
    porsiyon: '1 fileto + salata',
    hazirlikDk: 25,
    kalori: 360,
    karb: 10,
    protein: 37,
    yag: 18,
    lif: 4,
    malzemeler: ['180 g fırın levrek', 'Bol roka, kırmızı soğan, limon', 'Haşlanmış 1 küçük patates'],
    etiketler: ['Temiz Protein', 'Hafif'],
  },
  {
    id: 'dinner-yogurt-soup-chicken',
    ad: 'Naneli Yayla Çorbası & Tavuk Şiş',
    ogun: 'aksam',
    kategori: 'Türk Mutfağı',
    porsiyon: '1 kase + 1 şiş (310 g)',
    hazirlikDk: 20,
    kalori: 395,
    karb: 28,
    protein: 35,
    yag: 15,
    lif: 3,
    malzemeler: ['1 kase yayla çorbası', '120 g tavuk şiş', 'Izgara domates ve biber'],
    etiketler: ['Dengeli', 'Rahatlatıcı'],
  },

  // ATIŞTIRMALIK
  {
    id: 'snack-yogurt-berries',
    ad: 'Bademli & Yaban Mersinli Süzme Yoğurt',
    ogun: 'atistirmalik',
    kategori: 'Tatlı İsteğine',
    porsiyon: '1 kase (180 g)',
    hazirlikDk: 3,
    kalori: 195,
    karb: 14,
    protein: 14,
    yag: 9,
    lif: 3,
    malzemeler: ['150 g süzme yoğurt', '10 adet çiğ badem', '1 avuç yaban mersini'],
    etiketler: ['Protein', 'Şekersiz'],
  },
  {
    id: 'snack-apple-peanut',
    ad: 'Yeşil Elma & Şekersiz Fıstık Ezmesi',
    ogun: 'atistirmalik',
    kategori: 'Enerji Ara Öğünü',
    porsiyon: '1 elma + 1 tatlı kaşığı',
    hazirlikDk: 2,
    kalori: 185,
    karb: 25,
    protein: 5,
    yag: 8,
    lif: 5,
    malzemeler: ['1 orta boy yeşil elma', '15 g %100 fıstık ezmesi', 'Tarçın'],
    etiketler: ['Doğal', 'Hızlı'],
  },
  {
    id: 'snack-kefir-walnut',
    ad: 'Sade Kefir & 3 Tam Ceviz',
    ogun: 'atistirmalik',
    kategori: 'Probiyotik',
    porsiyon: '1 bardak (220 ml) + 15 g',
    hazirlikDk: 1,
    kalori: 205,
    karb: 11,
    protein: 9,
    yag: 14,
    lif: 1,
    malzemeler: ['200 ml sade kefir', '3 tam ceviz içi'],
    etiketler: ['Bağırsak Dostu', 'Sağlıklı Yağ'],
  },
  {
    id: 'snack-roasted-chickpeas',
    ad: 'Sarı Leblebi & Kuru Kayısı',
    ogun: 'atistirmalik',
    kategori: 'Pratik Ara Öğün',
    porsiyon: '1 avuç (45 g)',
    hazirlikDk: 1,
    kalori: 165,
    karb: 28,
    protein: 7,
    yag: 2,
    lif: 6,
    malzemeler: ['30 g sarı leblebi', '2 adet gün kurusu kayısı'],
    etiketler: ['Düşük Yağ', 'Taşınabilir'],
  },
];

export const EXERCISE_CATALOG: ExerciseTemplate[] = [
  { id: 'walk-brisk', ad: 'Tempolu Yürüyüş', ikon: '🚶', met: 4.3, varsayilanDk: 30 },
  { id: 'run-light', ad: 'Hafif Koşu', ikon: '🏃', met: 8.3, varsayilanDk: 25 },
  { id: 'cycling', ad: 'Bisiklet', ikon: '🚴', met: 6.8, varsayilanDk: 30 },
  { id: 'home-hiit', ad: 'Evde Kardiyo / HIIT', ikon: '🔥', met: 7.5, varsayilanDk: 20 },
  { id: 'strength', ad: 'Ağırlık / Direnç', ikon: '🏋️', met: 5.0, varsayilanDk: 35 },
  { id: 'pilates-yoga', ad: 'Pilates / Yoga', ikon: '🧘', met: 3.2, varsayilanDk: 30 },
  { id: 'swimming', ad: 'Yüzme', ikon: '🏊', met: 7.0, varsayilanDk: 30 },
];

export function estimateExerciseBurnKcal(met: number, durationMin: number, weightKg: number): number {
  const safeWeight = Math.max(35, Math.min(200, weightKg));
  const safeDuration = Math.max(1, Math.min(360, durationMin));
  return Math.max(5, Math.round((met * 3.5 * safeWeight * safeDuration) / 200));
}

export function readyMealToFoodEntry(meal: ReadyMealItem, mealType: MealType, multiplier = 1): FoodEntry {
  const factor = Math.max(0.25, Math.min(4, multiplier));
  return {
    id: `${meal.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ad: factor === 1 ? meal.ad : `${meal.ad} (${factor}x)`,
    ogun: mealType,
    porsiyon: meal.porsiyon,
    kalori: Math.round(meal.kalori * factor),
    karb: Math.round(meal.karb * factor),
    protein: Math.round(meal.protein * factor),
    yag: Math.round(meal.yag * factor),
    lif: Math.round(meal.lif * factor),
    kaynak: 'hazir',
    saglikPuani: 5,
    degerlendirme: meal.etiketler.join(' · '),
    eklenmeZamani: Date.now(),
  };
}

export interface BarcodeProductResult {
  found: boolean;
  barcode: string;
  name: string;
  brand?: string;
  servingLabel: string;
  kalori: number;
  karb: number;
  protein: number;
  yag: number;
  lif: number;
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export async function lookupBarcode(barcodeRaw: string): Promise<BarcodeProductResult> {
  const barcode = barcodeRaw.replace(/[^0-9]/g, '').trim();
  if (barcode.length < 6) {
    return {
      found: false,
      barcode,
      name: '',
      servingLabel: '100 g',
      kalori: 0,
      karb: 0,
      protein: 0,
      yag: 0,
      lif: 0,
    };
  }

  const endpoints = [
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_tr,brands,serving_size,nutriments`,
    `https://world.openfoodfacts.net/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_tr,brands,serving_size,nutriments`,
    `https://us.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_tr,brands,serving_size,nutriments`,
  ];
  const settled = await Promise.allSettled(
    endpoints.map(async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(7_000) });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as {
        status?: number;
        product?: {
          product_name?: string;
          product_name_tr?: string;
          brands?: string;
          serving_size?: string;
          nutriments?: Record<string, unknown>;
        };
      };
    }),
  );
  const responses = settled
    .filter((entry): entry is PromiseFulfilledResult<{
      status?: number;
      product?: {
        product_name?: string;
        product_name_tr?: string;
        brands?: string;
        serving_size?: string;
        nutriments?: Record<string, unknown>;
      };
    }> => entry.status === 'fulfilled')
    .map((entry) => entry.value);
  const json = responses.find((entry) => entry.status === 1 && entry.product);
  if (!json) {
    if (responses.some((entry) => entry.status === 0 || entry.status === undefined)) {
      return {
        found: false,
        barcode,
        name: '',
        servingLabel: '100 g',
        kalori: 0,
        karb: 0,
        protein: 0,
        yag: 0,
        lif: 0,
      };
    }
    throw new Error('Barkod servisi zaman aşımına uğradı veya erişilemiyor. Tekrar dene veya etiket fotoğrafını AI ile okut.');
  }

  const parsed = json as {
    status?: number;
    product?: {
      product_name?: string;
      product_name_tr?: string;
      brands?: string;
      serving_size?: string;
      nutriments?: Record<string, unknown>;
    };
  };
  const p = parsed.product;
  if (!p) {
    throw new Error('Barkod yanıtı okunamadı.');
  }
  const n = p.nutriments ?? {};
  const kcalServing = asNumber(n['energy-kcal_serving']);
  const kcal100 = asNumber(n['energy-kcal_100g']);
  const useServing = kcalServing > 0;

  const kalori = Math.round(useServing ? kcalServing : kcal100);
  const karb = Math.round(
    useServing ? asNumber(n['carbohydrates_serving']) : asNumber(n['carbohydrates_100g']),
  );
  const protein = Math.round(
    useServing ? asNumber(n['proteins_serving']) : asNumber(n['proteins_100g']),
  );
  const yag = Math.round(useServing ? asNumber(n['fat_serving']) : asNumber(n['fat_100g']));
  const lif = Math.round(useServing ? asNumber(n['fiber_serving']) : asNumber(n['fiber_100g']));

  const name = (p.product_name_tr || p.product_name || `Barkod ${barcode}`).trim();
  return {
    found: true,
    barcode,
    name: p.brands ? `${p.brands} — ${name}` : name,
    brand: p.brands,
    servingLabel: useServing && p.serving_size ? p.serving_size : '100 g',
    kalori,
    karb,
    protein,
    yag,
    lif,
  };
}
