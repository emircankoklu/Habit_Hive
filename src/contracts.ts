export type Gender = 'kadın' | 'erkek' | 'belirtmek istemiyorum';

export interface DailyData {
  adim: number;
  su: number;
  ogun: number;
}

export type MealType = 'sabah' | 'ogle' | 'aksam' | 'atistirmalik';
export type GoalType = 'kilo_ver' | 'koru' | 'kas_kazan';
export type ActivityLevel = 'sedanter' | 'hafif' | 'orta' | 'aktif';
export type WeeklyPaceKg = 0.25 | 0.5 | 0.75;

export interface MacroTargets {
  karb: number;
  protein: number;
  yag: number;
}

export interface MacroRatios {
  karbPct: number;
  proteinPct: number;
  yagPct: number;
}

export interface BodyProfile {
  boyCm: number;
  kiloKg: number;
  hedefKiloKg: number;
  hedefTipi: GoalType;
  haftalikHizKg: WeeklyPaceKg;
  aktiviteDuzeyi: ActivityLevel;
  gunlukKaloriHedefi: number;
  makroOranlari: MacroRatios;
  makroHedefleri: MacroTargets;
  vki: number;
  vkiKategori: string;
  kisiyeBakisOzeti?: OnboardingOverview | null;
}

export interface OnboardingOverview {
  baslik: string;
  vkiYorumu: string;
  kaloriStratejisi: string;
  ilkAdimlar: string[];
  motivasyon: string;
  kaynak: 'gemini' | 'yerel';
}

export interface FoodEntry {
  id: string;
  ad: string;
  ogun: MealType;
  porsiyon: string;
  kalori: number;
  karb: number;
  protein: number;
  yag: number;
  lif: number;
  kaynak: 'ai' | 'barkod' | 'hazir' | 'hizli';
  saglikPuani?: number;
  degerlendirme?: string;
  barkod?: string;
  eklenmeZamani: number;
}

export interface ExerciseEntry {
  id: string;
  ad: string;
  sureDk: number;
  yakilanKcal: number;
  eklenmeZamani: number;
}

export interface DailyNutritionLog {
  yemekler: FoodEntry[];
  egzersizler: ExerciseEntry[];
  sebzePorsiyon: number;
  meyvePorsiyon: number;
  kiloKg: number | null;
}

export interface RichDailySummary {
  gunKey: string;
  yarinGun: string;
  skor: number;
  kaloriOzeti: {
    hedef: number;
    alinan: number;
    yakilan: number;
    kalan: number;
  };
  makroOzeti: {
    karb: number;
    protein: number;
    yag: number;
  };
  gununAnalizi: string;
  gucluYanlar: string[];
  gelisimOnerisi: string;
  plan: TomorrowPlan;
  kaynak: 'gemini' | 'n8n' | 'sablon';
}

export interface StreakData {
  güncel: number;
  enUzun: number;
  sonKayitGunu: string | null;
}

export interface ProfileData {
  ad: string;
  yas: number;
  cinsiyet: Gender;
  admin: boolean;
  streak: StreakData;
}

export interface CompleteProfileInput {
  ad: string;
  yas: number;
  cinsiyet: Gender;
  onaylandi: boolean;
}

export interface SaveDayInput extends DailyData {
  zamanDilimi: string;
}

export interface SaveDayResult {
  ok: boolean;
  gunKey: string;
  gunlukSkor: number;
  streak: StreakData;
  plan: TomorrowPlan;
  planKaynak: 'n8n' | 'gemini' | 'sablon';
  yeniRozetler: string[];
  rozetler: BadgeProgress[];
}

export interface BehavioralMetricAverages {
  adim: number | null;
  su: number | null;
  ogun: number | null;
}

export interface BehavioralWindow {
  kayitliGun: number;
  beklenenGun: number;
  eksikGun: number;
  kayitOrani: number;
  ortalama: BehavioralMetricAverages;
  hedefTamamlama: {
    adim: number | null;
    su: number | null;
    ogun: number | null;
    tumHedefler: number | null;
  };
}

export interface BehavioralProfile {
  schemaVersion: 1;
  analizGunu: string;
  yeterlilik: {
    durum: 'yeterli' | 'yetersiz';
    gerekli7Gun: number;
    gerekli30Gun: number;
    aciklama: string;
  };
  son7Gun: BehavioralWindow;
  son30Gun: BehavioralWindow;
  haftaIciHaftaSonu: {
    durum: 'yeterli' | 'yetersiz';
    haftaIciGun: number;
    haftaSonuGun: number;
    ortalamaFarki: BehavioralMetricAverages;
  };
  oncekiHaftaDegisimi: {
    durum: 'yeterli' | 'yetersiz';
    mevcutHaftaKayitliGun: number;
    oncekiHaftaKayitliGun: number;
    ortalamaFarki: BehavioralMetricAverages;
  };
  mevcutSeri: number | null;
  egzersizTakibi: {
    mevcut: false;
    aciklama: string;
  };
  gecersizKayitSayisi: number;
  gozlemler: string[];
}

export interface WhatIfOutcome {
  dayIndex: number;
  dayKey: string;
  stepCompleted: boolean;
  recordedAtMs: number;
}

export interface WhatIfExperiment {
  status: 'active';
  startDayKey: string;
  startedAtMs: number;
}

export interface WhatIfScenario {
  id: string;
  schemaVersion: 1;
  type: 'hypothetical_plan';
  createdAtMs: number;
  stepGoal: number;
  durationDays: 7 | 14;
  baseline: {
    stepGoal: number;
    averageSteps7d: number | null;
    recordedDays7d: number;
    historicalDaysAtCurrentGoal7d: number;
    historicalDaysAtScenarioGoal7d: number;
  };
  comparison: {
    dailyGoalDifference: number;
    currentPlanStepTotal: number;
    scenarioPlanStepTotal: number;
    planStepTotalDifference: number;
    scenarioGoalGapFromAverage: number | null;
  };
  planDays: Array<{ dayIndex: number; stepGoal: number }>;
  predictionStatus: 'not_available';
  experiment: WhatIfExperiment | null;
}

export interface WhatIfScenarioDetails extends WhatIfScenario {
  actualOutcomes: WhatIfOutcome[];
}

export interface PlanItem {
  ad: string;
  sure?: string;
  aciklama: string;
}

export interface TomorrowPlan {
  ozet: string;
  yarinSpor: PlanItem[];
  beslenme: PlanItem[];
  suOnerisi: string;
  motivasyon: string;
  uyari: string;
}

export interface StoredPlan {
  gunKey: string;
  yarinGun: string;
  plan: TomorrowPlan;
  kaynak: 'n8n' | 'gemini' | 'sablon';
  durum: 'olusturuluyor' | 'hazir';
}

export interface BadgeProgress {
  id: string;
  donem: 'haftalik' | 'aylik';
  donemAnahtari: string;
  ad: string;
  aciklama: string;
  ilerleme: number;
  hedef: number;
  kazanildi: boolean;
}

export interface HiveSummary {
  id: string;
  ad: string;
  kurucuUid: string;
  minStreak: number;
  uyeler: string[];
  davetKodu: string;
}

export interface HiveMember {
  uid: string;
  ad: string;
  streak: number;
  adim: number;
  su: number;
  ogun: number;
  hucreler: {
    adim: number;
    su: number;
    ogun: number;
  };
}

export interface HiveDetails {
  hive: HiveSummary;
  uyeler: HiveMember[];
  ortakBalYuzdesi: number;
}

export interface HiveMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  fotoYolu: string | null;
  createdAt: Date | null;
}
