import type {
  ActivityLevel,
  BodyProfile,
  DailyData,
  DailyNutritionLog,
  FoodEntry,
  Gender,
  GoalType,
  MacroRatios,
  MacroTargets,
  MealType,
  OnboardingOverview,
  WeeklyPaceKg,
} from './contracts';

export const DEFAULT_MACRO_RATIOS: MacroRatios = {
  karbPct: 45,
  proteinPct: 25,
  yagPct: 30,
};

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedanter: 1.2,
  hafif: 1.375,
  orta: 1.55,
  aktif: 1.725,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedanter: 'Az hareketli (masa başı)',
  hafif: 'Hafif aktif (haftada 1–3 gün)',
  orta: 'Orta aktif (haftada 3–5 gün)',
  aktif: 'Çok aktif (haftada 6–7 gün)',
};

export const GOAL_LABELS: Record<GoalType, string> = {
  kilo_ver: 'Sağlıklı Kilo Ver',
  koru: 'Formu Koru',
  kas_kazan: 'Dengeli Kas & Enerji',
};

export const MEAL_META: Record<MealType, { label: string; icon: string; hint: string }> = {
  sabah: { label: 'Kahvaltı', icon: '🌅', hint: 'Güne enerjik başla' },
  ogle: { label: 'Öğle', icon: '🥗', hint: 'Öğle dengeni kur' },
  aksam: { label: 'Akşam', icon: '🍽️', hint: 'Hafif ve besleyici bitir' },
  atistirmalik: { label: 'Atıştırmalık', icon: '🍏', hint: 'Ara öğün ve atıştırmalar' },
};

export const EMPTY_NUTRITION_LOG: DailyNutritionLog = {
  yemekler: [],
  egzersizler: [],
  sebzePorsiyon: 0,
  meyvePorsiyon: 0,
  kiloKg: null,
};

export function calculateBMI(weightKg: number, heightCm: number): {
  bmi: number;
  category: string;
  healthyMinKg: number;
  healthyMaxKg: number;
} {
  const safeWeight = Math.max(25, Math.min(300, weightKg));
  const safeHeightM = Math.max(1.0, Math.min(2.5, heightCm / 100));
  const rawBmi = safeWeight / (safeHeightM * safeHeightM);
  const bmi = Math.round(rawBmi * 10) / 10;

  let category = 'Normal';
  if (bmi < 18.5) {
    category = 'Zayıf';
  } else if (bmi < 25) {
    category = 'Normal';
  } else if (bmi < 30) {
    category = 'Fazla Kilolu';
  } else {
    category = 'Obez';
  }

  const healthyMinKg = Math.round(18.5 * safeHeightM * safeHeightM * 10) / 10;
  const healthyMaxKg = Math.round(24.9 * safeHeightM * safeHeightM * 10) / 10;

  return { bmi, category, healthyMinKg, healthyMaxKg };
}

export function calculateDailyCalorieGoal(params: {
  age: number;
  gender: Gender;
  weightKg: number;
  heightCm: number;
  activityLevel: ActivityLevel;
  goalType: GoalType;
  weeklyPaceKg: WeeklyPaceKg;
}): number {
  const sexOffset =
    params.gender === 'erkek' ? 5 : params.gender === 'kadın' ? -161 : -78;
  const bmr = 10 * params.weightKg + 6.25 * params.heightCm - 5 * params.age + sexOffset;
  const tdee = bmr * ACTIVITY_MULTIPLIERS[params.activityLevel];

  const dailyDelta = Math.round((params.weeklyPaceKg * 7700) / 7);
  let rawTarget = tdee;
  if (params.goalType === 'kilo_ver') {
    rawTarget = tdee - dailyDelta;
  } else if (params.goalType === 'kas_kazan') {
    rawTarget = tdee + Math.round(dailyDelta * 0.55);
  }

  const floor = params.gender === 'erkek' ? 1450 : 1200;
  return Math.max(floor, Math.min(4200, Math.round(rawTarget / 10) * 10));
}

export function calculateMacroTargets(
  calorieGoal: number,
  ratios: MacroRatios = DEFAULT_MACRO_RATIOS,
): MacroTargets {
  const total = ratios.karbPct + ratios.proteinPct + ratios.yagPct || 100;
  const karbPct = ratios.karbPct / total;
  const proteinPct = ratios.proteinPct / total;
  const yagPct = ratios.yagPct / total;

  return {
    karb: Math.max(20, Math.round((calorieGoal * karbPct) / 4)),
    protein: Math.max(20, Math.round((calorieGoal * proteinPct) / 4)),
    yag: Math.max(15, Math.round((calorieGoal * yagPct) / 9)),
  };
}

export function buildBodyProfile(params: {
  age: number;
  gender: Gender;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  goalType: GoalType;
  weeklyPaceKg: WeeklyPaceKg;
  activityLevel: ActivityLevel;
  macroRatios?: MacroRatios;
  overview?: OnboardingOverview | null;
}): BodyProfile {
  const { bmi, category } = calculateBMI(params.weightKg, params.heightCm);
  const ratios = params.macroRatios ?? DEFAULT_MACRO_RATIOS;
  const gunlukKaloriHedefi = calculateDailyCalorieGoal({
    age: params.age,
    gender: params.gender,
    weightKg: params.weightKg,
    heightCm: params.heightCm,
    activityLevel: params.activityLevel,
    goalType: params.goalType,
    weeklyPaceKg: params.weeklyPaceKg,
  });

  return {
    boyCm: Math.round(params.heightCm),
    kiloKg: Math.round(params.weightKg * 10) / 10,
    hedefKiloKg: Math.round(params.targetWeightKg * 10) / 10,
    hedefTipi: params.goalType,
    haftalikHizKg: params.weeklyPaceKg,
    aktiviteDuzeyi: params.activityLevel,
    gunlukKaloriHedefi,
    makroOranlari: ratios,
    makroHedefleri: calculateMacroTargets(gunlukKaloriHedefi, ratios),
    vki: bmi,
    vkiKategori: category,
    kisiyeBakisOzeti: params.overview ?? null,
  };
}

export function createLocalOnboardingOverview(params: {
  name: string;
  age: number;
  bodyProfile: BodyProfile;
}): OnboardingOverview {
  const { bmi, category, healthyMinKg, healthyMaxKg } = calculateBMI(
    params.bodyProfile.kiloKg,
    params.bodyProfile.boyCm,
  );
  const diff = Math.round((params.bodyProfile.kiloKg - params.bodyProfile.hedefKiloKg) * 10) / 10;
  const directionText =
    diff > 0
      ? `${diff} kg verme hedefin için haftada ${params.bodyProfile.haftalikHizKg} kg ritmiyle güvenli bir plan oluşturduk.`
      : diff < 0
        ? `${Math.abs(diff)} kg artış hedefin için dengeli enerji fazlası belirledik.`
        : 'Mevcut formunu koruyacak dengeli bir makro planı hazırladık.';

  return {
    baslik: `${params.name} için Kişisel Bakış Özeti`,
    vkiYorumu: `VKİ değerin ${bmi} (${category}). Boyuna göre sağlıklı referans aralığı ${healthyMinKg}–${healthyMaxKg} kg bandındadır.`,
    kaloriStratejisi: `${directionText} Günlük hedefin ${params.bodyProfile.gunlukKaloriHedefi.toLocaleString('tr-TR')} kcal (${params.bodyProfile.makroHedefleri.protein} g protein, ${params.bodyProfile.makroHedefleri.karb} g karbonhidrat, ${params.bodyProfile.makroHedefleri.yag} g yağ).`,
    ilkAdimlar: [
      'Her öğünü (Kahvaltı, Öğle, Akşam) anında ekleyerek günlük kalori dengeni görünür kıl.',
      `Günde en az ${params.bodyProfile.makroHedefleri.protein} g protein ve 8 bardak su hedefiyle tokluğu destekle.`,
      'Sebze, meyve ve yürüyüş trackerlarını kullanarak ekstra kalori bütçesi ve petek skoru kazan.',
    ],
    motivasyon: 'Sürdürülebilir küçük adımlar, kısa süreli katı diyetlerden her zaman daha kalıcı sonuç verir.',
    kaynak: 'yerel',
  };
}

export function summarizeNutritionDay(
  log: DailyNutritionLog,
  steps: number,
  calorieGoal: number,
): {
  consumedKcal: number;
  burnedKcal: number;
  stepBurnedKcal: number;
  exerciseBurnedKcal: number;
  remainingKcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  mealCalories: Record<MealType, number>;
  mealsByType: Record<MealType, FoodEntry[]>;
} {
  const mealsByType: Record<MealType, FoodEntry[]> = {
    sabah: [],
    ogle: [],
    aksam: [],
    atistirmalik: [],
  };
  const mealCalories: Record<MealType, number> = {
    sabah: 0,
    ogle: 0,
    aksam: 0,
    atistirmalik: 0,
  };

  let consumedKcal = 0;
  let carbsG = 0;
  let proteinG = 0;
  let fatG = 0;
  let fiberG = 0;

  for (const item of log.yemekler) {
    consumedKcal += item.kalori;
    carbsG += item.karb;
    proteinG += item.protein;
    fatG += item.yag;
    fiberG += item.lif;
    mealsByType[item.ogun].push(item);
    mealCalories[item.ogun] += item.kalori;
  }

  const exerciseBurnedKcal = log.egzersizler.reduce((sum, ex) => sum + ex.yakilanKcal, 0);
  const stepBurnedKcal = Math.round(Math.max(0, steps) * 0.04);
  const burnedKcal = exerciseBurnedKcal + stepBurnedKcal;
  const remainingKcal = calorieGoal + burnedKcal - Math.round(consumedKcal);

  return {
    consumedKcal: Math.round(consumedKcal),
    burnedKcal: Math.round(burnedKcal),
    stepBurnedKcal,
    exerciseBurnedKcal: Math.round(exerciseBurnedKcal),
    remainingKcal,
    carbsG: Math.round(carbsG),
    proteinG: Math.round(proteinG),
    fatG: Math.round(fatG),
    fiberG: Math.round(fiberG),
    mealCalories: {
      sabah: Math.round(mealCalories.sabah),
      ogle: Math.round(mealCalories.ogle),
      aksam: Math.round(mealCalories.aksam),
      atistirmalik: Math.round(mealCalories.atistirmalik),
    },
    mealsByType,
  };
}

export function calculateCombinedDailyScore(params: {
  habits: DailyData;
  log: DailyNutritionLog;
  calorieGoal: number;
  proteinGoal: number;
}): number {
  const stepProgress = Math.min(Math.max(params.habits.adim, 0), 8_000) / 8_000;
  const waterProgress = Math.min(Math.max(params.habits.su, 0), 8) / 8;
  const activeMealSlots = new Set(params.log.yemekler.map((item) => item.ogun)).size;
  const mealProgress = Math.min(Math.max(params.habits.ogun, activeMealSlots), 3) / 3;

  const summary = summarizeNutritionDay(params.log, params.habits.adim, params.calorieGoal);
  if (summary.consumedKcal === 0) {
    return Math.round(((stepProgress + waterProgress + mealProgress) / 3) * 100);
  }

  const targetBudget = params.calorieGoal + summary.burnedKcal;
  const calorieRatio = targetBudget > 0 ? summary.consumedKcal / targetBudget : 1;
  const calorieBalance = Math.max(0, 1 - Math.abs(1 - calorieRatio) * 1.4);
  const proteinProgress = Math.min(1, summary.proteinG / Math.max(1, params.proteinGoal));
  const veggieFruitProgress = Math.min(
    1,
    (params.log.sebzePorsiyon + params.log.meyvePorsiyon) / 4,
  );

  return Math.round(
    (stepProgress * 0.22 +
      waterProgress * 0.18 +
      mealProgress * 0.15 +
      calorieBalance * 0.22 +
      proteinProgress * 0.13 +
      veggieFruitProgress * 0.1) *
      100,
  );
}
