import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInAnonymously,
  signOut,
  linkWithCredential,
  type User,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from './firebase';
import {
  androidScreenTime,
  MAX_SCREEN_TIME_MINUTES,
  supportsDeviceScreenTime,
} from './screenTime';
import type {
  ActivityLevel,
  BadgeProgress,
  BodyProfile,
  CompleteProfileInput,
  DailyData,
  DailyNutritionLog,
  ExerciseEntry,
  FoodEntry,
  Gender,
  GoalType,
  MacroRatios,
  MealType,
  OnboardingOverview,
  ProfileData,
  RichDailySummary,
  SaveDayResult,
  StoredPlan,
  WeeklyPaceKg,
} from './contracts';
import { completeProfile, saveDay } from './cloudFunctions';
import { compressPhoto, MAX_IMAGE_BYTES } from './image';
import {
  isClientN8nConfigured,
  loadCachedSparkPlan,
} from './n8nPlan';
import { NutritionDiary } from './NutritionDiary';
import { FoodLoggerModal } from './FoodLoggerModal';
import {
  DailySummaryModal,
  OnboardingOverviewModal,
  QuickActionSheet,
} from './CelebrationModals';
import { SparkCommunity } from './SparkCommunity';
import { ProgressTwin, type SavedDayHistoryItem } from './ProgressTwin';
import {
  ACTIVITY_LABELS,
  buildBodyProfile,
  calculateBMI,
  calculateCombinedDailyScore,
  calculateMacroTargets,
  DEFAULT_MACRO_RATIOS,
  EMPTY_NUTRITION_LOG,
  GOAL_LABELS,
  summarizeNutritionDay,
} from './nutrition';
import {
  generateOnboardingOverviewWithGemini,
  generateRichDailySummary,
  getActiveGeminiKeyCount,
  getStoredGeminiKeys,
  saveGeminiKeys,
} from './geminiService';
import { logWorkoutSession } from './workoutSession';
import { updateHabitHiveWidget } from './widget';
import {
  HabitHiveLogo,
  type LogoPulseEvent,
  type LogoPulseTarget,
} from './HabitHiveLogo';

const WeekTwo = lazy(() => import('./WeekTwo'));
const HoneyTwin = lazy(() => import('./HoneyTwin'));
const LiveWorkoutCenter = lazy(() =>
  import('./LiveWorkout').then((module) => ({ default: module.LiveWorkoutCenter }))
);

type TabKey = 'today' | 'hive' | 'whatif' | 'buzz' | 'badges' | 'practice' | 'profile';
type Theme = 'light' | 'dark';
type CounterKey = keyof DailyData;
type CounterSettings = Record<CounterKey, number>;

const EMPTY_DAY: DailyData = { adim: 0, su: 0, ogun: 0 };
const MAX_DAILY_MEALS = 6;
const MAX_DAILY_VALUES: DailyData = { adim: 100_000, su: 30, ogun: MAX_DAILY_MEALS };
const DEFAULT_COUNTER_SETTINGS: CounterSettings = { adim: 1_000, su: 1, ogun: 1 };
const COUNTER_SETTINGS_STORAGE_KEY = 'habithive-counter-step-';
const SCREEN_TIME_CONSENT_KEY_PREFIX = 'habithive-screen-time-consent-';

function loadCounterSettings(): CounterSettings {
  const loadStep = (key: CounterKey): number => {
    const saved = window.localStorage.getItem(`${COUNTER_SETTINGS_STORAGE_KEY}${key}`);
    const value = saved === null ? Number.NaN : Number(saved);
    return Number.isSafeInteger(value) && value >= 1 && value <= MAX_DAILY_VALUES[key]
      ? value
      : DEFAULT_COUNTER_SETTINGS[key];
  };
  return {
    adim: loadStep('adim'),
    su: loadStep('su'),
    ogun: loadStep('ogun'),
  };
}

const previewMode = import.meta.env.VITE_PREVIEW_MODE === 'true';
const sparkDemoMode = import.meta.env.VITE_SPARK_MODE !== 'false';
const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: 'today', label: 'Günlük', icon: '☀️' },
  { key: 'whatif', label: 'İlerleme', icon: '📈' },
  { key: 'hive', label: 'Kovan', icon: '🐝' },
  { key: 'buzz', label: 'Vızıltı', icon: '💬' },
  { key: 'badges', label: 'Rozetler', icon: '🏅' },
  { key: 'practice', label: 'Pratik', icon: '🏋️' },
  { key: 'profile', label: 'Profil', icon: '👤' },
];

const DEFAULT_BODY_PROFILE: BodyProfile = buildBodyProfile({
  age: 26,
  gender: 'belirtmek istemiyorum',
  heightCm: 170,
  weightKg: 70,
  targetWeightKg: 66,
  goalType: 'kilo_ver',
  weeklyPaceKg: 0.5,
  activityLevel: 'hafif',
});

function toNutritionLog(data: DocumentData | undefined): DailyNutritionLog {
  if (!data) {
    return EMPTY_NUTRITION_LOG;
  }
  const yemekler = Array.isArray(data.yemekler)
    ? data.yemekler.filter(
        (item): item is FoodEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.id === 'string' &&
          typeof item.ad === 'string' &&
          typeof item.kalori === 'number',
      )
    : [];
  const egzersizler = Array.isArray(data.egzersizler)
    ? data.egzersizler.filter(
        (item): item is ExerciseEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.id === 'string' &&
          typeof item.ad === 'string' &&
          typeof item.yakilanKcal === 'number',
      )
    : [];
  return {
    yemekler,
    egzersizler,
    sebzePorsiyon: typeof data.sebzePorsiyon === 'number' ? data.sebzePorsiyon : 0,
    meyvePorsiyon: typeof data.meyvePorsiyon === 'number' ? data.meyvePorsiyon : 0,
    kiloKg: typeof data.kiloKg === 'number' ? data.kiloKg : null,
  };
}

function toBodyProfile(data: DocumentData | undefined): BodyProfile | null {
  if (!data || typeof data.boyCm !== 'number' || typeof data.kiloKg !== 'number') {
    return null;
  }
  const ratios =
    typeof data.makroOranlari === 'object' && data.makroOranlari !== null
      ? (data.makroOranlari as MacroRatios)
      : DEFAULT_MACRO_RATIOS;
  const kalori = typeof data.gunlukKaloriHedefi === 'number' ? data.gunlukKaloriHedefi : 2000;
  return {
    boyCm: data.boyCm,
    kiloKg: data.kiloKg,
    hedefKiloKg: typeof data.hedefKiloKg === 'number' ? data.hedefKiloKg : data.kiloKg,
    hedefTipi:
      data.hedefTipi === 'koru' || data.hedefTipi === 'kas_kazan' ? data.hedefTipi : 'kilo_ver',
    haftalikHizKg:
      data.haftalikHizKg === 0.25 || data.haftalikHizKg === 0.75 ? data.haftalikHizKg : 0.5,
    aktiviteDuzeyi:
      data.aktiviteDuzeyi === 'sedanter' ||
      data.aktiviteDuzeyi === 'orta' ||
      data.aktiviteDuzeyi === 'aktif'
        ? data.aktiviteDuzeyi
        : 'hafif',
    gunlukKaloriHedefi: kalori,
    makroOranlari: ratios,
    makroHedefleri: calculateMacroTargets(kalori, ratios),
    vki: typeof data.vki === 'number' ? data.vki : calculateBMI(data.kiloKg, data.boyCm).bmi,
    vkiKategori:
      typeof data.vkiKategori === 'string'
        ? data.vkiKategori
        : calculateBMI(data.kiloKg, data.boyCm).category,
    kisiyeBakisOzeti: (data.kisiyeBakisOzeti as OnboardingOverview | undefined) ?? null,
  };
}

function buildSparkBadges(params: {
  todayKey: string;
  streak: number;
  habits: DailyData;
  nutrition: DailyNutritionLog;
  bodyProfile: BodyProfile;
  savedCount: number;
}): BadgeProgress[] {
  const weekStart = getWeekStartKey(params.todayKey);
  const monthKey = params.todayKey.slice(0, 7);
  const summary = summarizeNutritionDay(
    params.nutrition,
    params.habits.adim,
    params.bodyProfile.gunlukKaloriHedefi,
  );
  const produceCount = params.nutrition.sebzePorsiyon + params.nutrition.meyvePorsiyon;
  return [
    {
      id: `weekly-streak_${weekStart}`,
      donem: 'haftalik',
      donemAnahtari: weekStart,
      ad: 'Haftanın istikrarlısı',
      aciklama: '7 gün üst üste gününü kaydet.',
      ilerleme: Math.min(7, params.streak),
      hedef: 7,
      kazanildi: params.streak >= 7,
    },
    {
      id: `weekly-protein_${weekStart}`,
      donem: 'haftalik',
      donemAnahtari: weekStart,
      ad: 'Protein ustası',
      aciklama: `Bugün ${params.bodyProfile.makroHedefleri.protein} g protein hedefine ulaş.`,
      ilerleme: Math.min(params.bodyProfile.makroHedefleri.protein, summary.proteinG),
      hedef: params.bodyProfile.makroHedefleri.protein,
      kazanildi: summary.proteinG >= params.bodyProfile.makroHedefleri.protein,
    },
    {
      id: `weekly-water_${weekStart}`,
      donem: 'haftalik',
      donemAnahtari: weekStart,
      ad: 'Su dostu',
      aciklama: 'Bugün 8 bardak su hedefini tamamla.',
      ilerleme: Math.min(8, params.habits.su),
      hedef: 8,
      kazanildi: params.habits.su >= 8,
    },
    {
      id: `weekly-produce_${weekStart}`,
      donem: 'haftalik',
      donemAnahtari: weekStart,
      ad: 'Yeşil denge',
      aciklama: 'Günde 4 porsiyon sebze ve meyve tüket.',
      ilerleme: Math.min(4, produceCount),
      hedef: 4,
      kazanildi: produceCount >= 4,
    },
    {
      id: `monthly-steps_${monthKey}`,
      donem: 'aylik',
      donemAnahtari: monthKey,
      ad: 'Adım adım',
      aciklama: 'Günlük 8.000 adım hedefini tamamla.',
      ilerleme: Math.min(8000, params.habits.adim),
      hedef: 8000,
      kazanildi: params.habits.adim >= 8000,
    },
    {
      id: `monthly-streak_${monthKey}`,
      donem: 'aylik',
      donemAnahtari: monthKey,
      ad: 'Bir ayın ritmi',
      aciklama: 'Toplam 30 gün kayıt tamamla.',
      ilerleme: Math.min(30, Math.max(params.streak, params.savedCount)),
      hedef: 30,
      kazanildi: Math.max(params.streak, params.savedCount) >= 30,
    },
  ];
}

function getLocalDayKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get('year')}-${values.get('month')}-${values.get('day')}`;
}

function getTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Istanbul';
}

function calculateRepairBeeCount(dayKeys: string[]): number {
  const sorted = [...new Set(dayKeys)].sort();
  let run = 0;
  let previous: number | null = null;
  let earned = 0;
  for (const key of sorted) {
    const date = new Date(`${key}T12:00:00`);
    const timestamp = date.getTime();
    if (previous !== null && timestamp - previous === 86_400_000) {
      run += 1;
    } else {
      earned += Math.floor(run / 3);
      run = 1;
    }
    previous = timestamp;
  }
  earned += Math.floor(run / 3);
  return Math.min(2, earned);
}

function StreakCalendarDialog({
  month,
  savedDayKeys,
  repairBeeCount,
  onRepairDay,
  onMonthChange,
  onClose,
}: {
  month: string;
  savedDayKeys: string[];
  repairBeeCount: number;
  onRepairDay: (dayKey: string) => void;
  onMonthChange: (month: string) => void;
  onClose: () => void;
}) {
  const [year, monthNumber] = month.split('-').map(Number);
  const firstDay = new Date(year, monthNumber - 1, 1);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const firstWeekday = (firstDay.getDay() + 6) % 7;
  const saved = new Set(savedDayKeys);
  const changeMonth = (offset: number) => {
    const next = new Date(year, monthNumber - 1 + offset, 1);
    onMonthChange(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
  };
  return (
    <div className="dialog-backdrop streak-calendar-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="streak-calendar-dialog" role="dialog" aria-modal="true" aria-labelledby="streak-calendar-title">
        <div className="streak-calendar-dialog__head">
          <button type="button" onClick={() => changeMonth(-1)} aria-label="Önceki ay">‹</button>
          <h2 id="streak-calendar-title">
            {firstDay.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}
          </h2>
          <button type="button" onClick={() => changeMonth(1)} aria-label="Sonraki ay">›</button>
          <button className="dialog-close" type="button" onClick={onClose} aria-label="Takvimi kapat">×</button>
        </div>
        <div className="streak-calendar-grid" aria-label="Aylık veri giriş takvimi">
          {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((day) => <span key={day}>{day}</span>)}
          {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} />)}
          {Array.from({ length: daysInMonth }, (_, index) => {
            const day = index + 1;
            const key = `${month}-${String(day).padStart(2, '0')}`;
            return saved.has(key) ? (
              <span className="is-saved" key={key}>{day}</span>
            ) : (
              <button
                className="streak-calendar-missed"
                disabled={repairBeeCount <= 0}
                key={key}
                onClick={() => onRepairDay(key)}
                type="button"
              >
                {day}
              </button>
            );
          })}
        </div>
        <div className="streak-repair-bees">
          <span aria-hidden="true">🐝</span>
          <strong>{repairBeeCount} / 2 mühendis arı</strong>
          <p>Ardışık 3 günlük veri girişinde 1 mühendis arı kazanılır. En fazla 2 tutulabilir.</p>
        </div>
      </section>
    </div>
  );
}

function formatScreenTime(minutes: number | null): string {
  if (minutes === null) {
    return '—';
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours > 0 ? `${hours} sa ${remainingMinutes} dk` : `${remainingMinutes} dk`;
}

function getWeekStartKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
}

function getNextDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function getPreviousDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

function calculateLocalStreak(dayKeys: string[], todayKey: string): number {
  const savedDays = new Set(dayKeys);
  let dayKey = savedDays.has(todayKey) ? todayKey : getPreviousDayKey(todayKey);
  let streak = 0;
  while (savedDays.has(dayKey)) {
    streak += 1;
    dayKey = getPreviousDayKey(dayKey);
  }
  return streak;
}

function toDailyData(data: DocumentData | undefined): DailyData {
  if (!data) {
    return EMPTY_DAY;
  }
  return {
    adim: typeof data.adim === 'number' ? data.adim : 0,
    su: typeof data.su === 'number' ? data.su : 0,
    ogun: typeof data.ogun === 'number' ? data.ogun : 0,
  };
}

function toProfileData(data: DocumentData | undefined): ProfileData | null {
  if (!data) {
    return null;
  }
  const streak = data.streak;
  return {
    ad: typeof data.ad === 'string' ? data.ad : '',
    yas: typeof data.yas === 'number' ? data.yas : 0,
    cinsiyet:
      data.cinsiyet === 'kadın' || data.cinsiyet === 'erkek'
        ? data.cinsiyet
        : 'belirtmek istemiyorum',
    admin: data.admin === true,
    streak: {
      güncel: typeof streak?.güncel === 'number' ? streak.güncel : 0,
      enUzun: typeof streak?.enUzun === 'number' ? streak.enUzun : 0,
      sonKayitGunu:
        typeof streak?.sonKayitGunu === 'string' ? streak.sonKayitGunu : null,
    },
  };
}

function toStoredPlan(data: DocumentData | undefined): StoredPlan | null {
  if (
    !data ||
    typeof data.gunKey !== 'string' ||
    typeof data.yarinGun !== 'string' ||
    typeof data.plan !== 'object' ||
    data.plan === null ||
    Array.isArray(data.plan)
  ) {
    return null;
  }
  const plan = data.plan as Record<string, unknown>;
  if (
    typeof plan.ozet !== 'string' ||
    !Array.isArray(plan.yarinSpor) ||
    !Array.isArray(plan.beslenme) ||
    typeof plan.suOnerisi !== 'string' ||
    typeof plan.motivasyon !== 'string' ||
    typeof plan.uyari !== 'string'
  ) {
    return null;
  }
  return {
    gunKey: data.gunKey,
    yarinGun: data.yarinGun,
    plan: {
      ozet: plan.ozet,
      yarinSpor: plan.yarinSpor.filter(
        (item): item is { ad: string; sure?: string; aciklama: string } =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Record<string, unknown>).ad === 'string' &&
          typeof (item as Record<string, unknown>).aciklama === 'string',
      ),
      beslenme: plan.beslenme.filter(
        (item): item is { ad: string; sure?: string; aciklama: string } =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Record<string, unknown>).ad === 'string' &&
          typeof (item as Record<string, unknown>).aciklama === 'string',
      ),
      suOnerisi: plan.suOnerisi,
      motivasyon: plan.motivasyon,
      uyari: plan.uyari,
    },
    kaynak:
      data.kaynak === 'n8n' || data.kaynak === 'gemini' ? data.kaynak : 'sablon',
    durum: data.durum === 'olusturuluyor' ? 'olusturuluyor' : 'hazir',
  };
}

function toBadgeProgress(data: DocumentData, id: string): BadgeProgress | null {
  if (
    typeof data.donemAnahtari !== 'string' ||
    (data.donem !== 'haftalik' && data.donem !== 'aylik') ||
    typeof data.ad !== 'string' ||
    typeof data.aciklama !== 'string' ||
    typeof data.ilerleme !== 'number' ||
    typeof data.hedef !== 'number'
  ) {
    return null;
  }
  return {
    id,
    donem: data.donem,
    donemAnahtari: data.donemAnahtari,
    ad: data.ad,
    aciklama: data.aciklama,
    ilerleme: data.ilerleme,
    hedef: data.hedef,
    kazanildi: data.kazanildi === true,
  };
}

function getErrorMessage(error: unknown): string {
  if (!(error instanceof FirebaseError)) {
    return error instanceof Error ? error.message : 'Bir hata oluştu. Lütfen yeniden dene.';
  }

  const messages: Record<string, string> = {
    'auth/email-already-in-use': 'Bu e-posta adresi zaten kullanılıyor.',
    'auth/invalid-email': 'E-posta adresini kontrol et.',
    'auth/invalid-credential': 'E-posta veya şifre hatalı.',
    'auth/user-not-found': 'Bu e-posta ile kayıtlı bir hesap bulunamadı.',
    'auth/wrong-password': 'E-posta veya şifre hatalı.',
    'auth/too-many-requests': 'Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene.',
    'auth/operation-not-allowed': 'E-posta ve şifreyle giriş Firebase ayarlarında etkin değil.',
    'auth/weak-password': 'Daha güçlü bir şifre seç. En az 6 karakter kullan.',
    'auth/credential-already-in-use': 'Bu e-posta başka bir hesaba bağlı. Farklı bir e-posta dene.',
    'storage/bucket-not-found': 'Firebase Storage henüz etkinleştirilmemiş.',
    'storage/unauthorized': 'Fotoğraf erişimi reddedildi. Firebase Storage kurallarını kontrol et.',
    'functions/unauthenticated': 'Oturumun sona erdi. Sayfayı yenileyip yeniden dene.',
    'functions/failed-precondition': 'Önce hesap bilgilerini tamamlamalısın.',
    'functions/invalid-argument': 'Bilgilerinden biri geçersiz. Lütfen kontrol et.',
    'functions/unavailable': 'Sunucuya ulaşılamıyor. Bağlantını kontrol edip yeniden dene.',
    'permission-denied': 'Bu bilgiye erişim iznin yok.',
  };
  return messages[error.code] ?? 'İşlem tamamlanamadı. Bağlantını kontrol edip yeniden dene.';
}

function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  return url;
}

function ProfileAvatar({
  imageUrl,
  name,
  compact = false,
}: {
  imageUrl: string | null;
  name: string;
  compact?: boolean;
}) {
  const initial = name.trim().charAt(0).toLocaleUpperCase('tr-TR') || '🐝';
  return (
    <span className={`profile-avatar${compact ? ' profile-avatar--compact' : ''}`} aria-hidden="true">
      {imageUrl ? <img src={imageUrl} alt="" /> : initial}
    </span>
  );
}

function CounterSettingField({
  label,
  unit,
  value,
  maxValue,
  onSave,
}: {
  label: string;
  unit: string;
  value: number;
  maxValue: number;
  onSave: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState('');

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit() {
    const parsed = Number(draft);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maxValue) {
      setError(`1 ile ${maxValue.toLocaleString('tr-TR')} arasında bir tam sayı gir.`);
      setDraft(String(value));
      return;
    }
    setError('');
    const nextValue = parsed;
    setDraft(String(nextValue));
    if (nextValue !== value) {
      onSave(nextValue);
    }
  }

  return (
    <label className="counter-setting-field">
      <span>{label}</span>
      <span className="counter-setting-input">
        <input
          inputMode="numeric"
          max={maxValue}
          min="1"
          onBlur={commit}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          step="1"
          type="number"
          value={draft}
        />
        <span>{unit} / dokunuş</span>
      </span>
      <small>Günlük üst sınır: {maxValue.toLocaleString('tr-TR')} {unit}</small>
      {error && <small className="counter-setting-error" role="alert">{error}</small>}
    </label>
  );
}

function ScreenTimeCard({
  minutes,
  supported,
  consented,
  permissionGranted,
  busy,
  error,
  onOpenSettings,
  onRequestPermission,
}: {
  minutes: number | null;
  supported: boolean;
  consented: boolean;
  permissionGranted: boolean;
  busy: boolean;
  error: string;
  onOpenSettings: () => void;
  onRequestPermission: () => void;
}) {
  const progress = minutes === null
    ? 0
    : Math.min(100, (minutes / MAX_SCREEN_TIME_MINUTES) * 100);

  return (
    <section className="screen-time-card" aria-labelledby="screen-time-title">
      <img className="screen-time-card__image" src="/images/focus-timer.jpeg" alt="" />
      <div className="screen-time-card__copy">
        <p className="eyebrow">EKRAN SÜRESİ</p>
        <h3 id="screen-time-title">Günlük toplam</h3>
        <p>Uygulama adları saklanmadan yalnızca toplam süre kaydedilir.</p>
      </div>
      <div className="screen-time-card__summary">
        <strong>{consented ? formatScreenTime(minutes) : '—'}</strong>
        <div
          className="screen-time-meter"
          role="progressbar"
          aria-label="23 saatlik günlük ekran süresi üst sınırı"
          aria-valuemin={0}
          aria-valuemax={MAX_SCREEN_TIME_MINUTES}
          aria-valuenow={minutes ?? 0}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <small>Üst sınır: 23 saat</small>
      </div>
      <div className="screen-time-card__status">
        {!supported ? (
          <p>Telefonun sistem ekran süresi yalnızca Android APK’da okunabilir.</p>
        ) : !consented ? (
          <>
            <p>Ölçümü başlatmak ve günlük toplamı Firebase’e eşitlemek için Profil’de onay ver.</p>
            <button className="secondary-button" onClick={onOpenSettings} type="button">
              Profil ayarlarına git
            </button>
          </>
        ) : !permissionGranted ? (
          <>
            <p>Android Kullanım erişimi izni gerekiyor.</p>
            <button className="secondary-button" disabled={busy} onClick={onRequestPermission} type="button">
              {busy ? 'Ayarlar açılıyor…' : 'Android iznini ver'}
            </button>
          </>
        ) : (
          <p>{busy ? 'Günlük toplam güncelleniyor…' : 'Uygulama açıldığında güncellenir.'}</p>
        )}
      </div>
      {error && <p className="screen-time-card__error" role="alert">{error}</p>}
    </section>
  );
}

function ProfilePage({
  user,
  profile,
  bodyProfile,
  theme,
  avatarUrl,
  avatarError,
  avatarUploading,
  todayData,
  previewMode: isPreview,
  storageAvailable,
  sparkDemoMode: isSparkDemo,
  counterSettings,
  screenTimeConsent,
  screenTimePermissionGranted,
  screenTimeBusy,
  screenTimeError,
  onThemeChange,
  onCounterSettingChange,
  onEnableScreenTime,
  onDisableScreenTime,
  onSaveBodyProfile,
  onGeminiKeysUpdated,
  onRegister,
  onOpenTwin,
  widgetBadgeEarned,
  onWidgetAdded,
  onAvatarSelected,
  onLogout,
}: {
  user: User | null;
  profile: ProfileData | null;
  bodyProfile: BodyProfile | null;
  theme: Theme;
  avatarUrl: string | null;
  avatarError: string;
  avatarUploading: boolean;
  todayData: DailyData;
  previewMode: boolean;
  storageAvailable: boolean;
  sparkDemoMode: boolean;
  counterSettings: CounterSettings;
  screenTimeConsent: boolean;
  screenTimePermissionGranted: boolean;
  screenTimeBusy: boolean;
  screenTimeError: string;
  onThemeChange: (theme: Theme) => void;
  onCounterSettingChange: (key: CounterKey, value: number) => void;
  onEnableScreenTime: () => void;
  onDisableScreenTime: () => void;
  onSaveBodyProfile: (next: BodyProfile) => Promise<void>;
  onGeminiKeysUpdated: () => void;
  onRegister: () => void;
  onOpenTwin: () => void;
  widgetBadgeEarned: boolean;
  onWidgetAdded: () => void;
  onAvatarSelected: (file: File) => void;
  onLogout: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [screenTimeDisclosureAccepted, setScreenTimeDisclosureAccepted] = useState(screenTimeConsent);
  const [heightDraft, setHeightDraft] = useState(String(bodyProfile?.boyCm ?? 170));
  const [weightDraft, setWeightDraft] = useState(String(bodyProfile?.kiloKg ?? 70));
  const [targetWeightDraft, setTargetWeightDraft] = useState(String(bodyProfile?.hedefKiloKg ?? 66));
  const [goalDraft, setGoalDraft] = useState<GoalType>(bodyProfile?.hedefTipi ?? 'kilo_ver');
  const [activityDraft, setActivityDraft] = useState<ActivityLevel>(bodyProfile?.aktiviteDuzeyi ?? 'hafif');
  const [paceDraft, setPaceDraft] = useState<WeeklyPaceKg>(bodyProfile?.haftalikHizKg ?? 0.5);
  const [bodyBusy, setBodyBusy] = useState(false);
  const storedKeys = getStoredGeminiKeys();
  const [geminiKey1, setGeminiKey1] = useState(storedKeys.key1);
  const [geminiKey2, setGeminiKey2] = useState(storedKeys.key2);
  const [geminiSavedNote, setGeminiSavedNote] = useState('');
  const hasAccount = Boolean(user && !user.isAnonymous);
  const canUploadAvatar = Boolean(
    user && !user.isAnonymous && storageAvailable && !isPreview && !isSparkDemo,
  );

  useEffect(() => {
    if (bodyProfile) {
      setHeightDraft(String(bodyProfile.boyCm));
      setWeightDraft(String(bodyProfile.kiloKg));
      setTargetWeightDraft(String(bodyProfile.hedefKiloKg));
      setGoalDraft(bodyProfile.hedefTipi);
      setActivityDraft(bodyProfile.aktiviteDuzeyi);
      setPaceDraft(bodyProfile.haftalikHizKg);
    }
  }, [bodyProfile]);

  useEffect(() => {
    setScreenTimeDisclosureAccepted(screenTimeConsent);
  }, [screenTimeConsent]);

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError('');
    if (!auth || isPreview) {
      setLoginError('Giriş yapmak için Firebase bağlantısı gerekir.');
      return;
    }
    if (
      user?.isAnonymous &&
      (todayData.adim > 0 || todayData.su > 0 || todayData.ogun > 0) &&
      !window.confirm('Bu anonim oturumdaki bugünkü değerler mevcut hesaba aktarılmaz. Yine de giriş yapmak istiyor musun?')
    ) {
      return;
    }

    setLoginBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
    } catch (error) {
      setLoginError(getErrorMessage(error));
    } finally {
      setLoginBusy(false);
    }
  }

  return (
    <section className="profile-page" aria-labelledby="profile-title">
      <div className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">👤</span>
        <div>
          <p className="eyebrow">KOVANINDAKİ YERİN</p>
          <h1 id="profile-title">Profil</h1>
          <p>Hesabını, profil fotoğrafını ve görünümünü buradan yönet.</p>
        </div>
      </div>

      <article className="profile-card profile-identity">
        <ProfileAvatar imageUrl={avatarUrl} name={profile?.ad ?? ''} />
        <div className="profile-identity__copy">
          <p className="eyebrow">{hasAccount ? 'HESABIN' : 'MİSAFİR OTURUMU'}</p>
          <h2>{profile?.ad || (hasAccount ? 'Profilin yükleniyor…' : 'Arı dostu')}</h2>
          <p>{user?.email || 'İlerlemen bu cihazdaki anonim oturumda.'}</p>
        </div>
      </article>

      <section className="profile-card profile-photo-card" aria-labelledby="profile-photo-title">
        <div>
          <p className="eyebrow">SANA ÖZEL</p>
          <h2 id="profile-photo-title">Profil fotoğrafı</h2>
          <p>Bir görsel seç; fotoğrafın güvenli şekilde kendi hesabında saklansın.</p>
        </div>
        <label className={`secondary-button profile-photo-button${canUploadAvatar && !avatarUploading ? '' : ' is-disabled'}`}>
          {avatarUploading ? 'Yükleniyor…' : avatarUrl ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle'}
          <input
            accept="image/jpeg,image/png,image/webp"
            className="visually-hidden"
            disabled={!canUploadAvatar || avatarUploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) {
                onAvatarSelected(file);
              }
            }}
            type="file"
          />
        </label>
        <p className="profile-help">
          {!user || user.isAnonymous
            ? 'Fotoğraf eklemek için önce hesabını oluştur veya giriş yap.'
            : isSparkDemo
              ? 'Fotoğraf yükleme, ücretsiz demo sürümünde kapalı.'
            : !storageAvailable
              ? 'Fotoğraf yüklemek için Firebase Storage bağlantısı gerekir.'
              : 'JPEG, PNG veya WebP · en fazla 5 MB · yüklemeden önce küçültülür.'}
        </p>
        {avatarError && <p className="form-error" role="alert">{avatarError}</p>}
      </section>

      <section className="profile-card profile-body-card" aria-labelledby="profile-body-title">
        <div>
          <p className="eyebrow">VÜCUT & ZAYIFLAMA PROGRAMI</p>
          <h2 id="profile-body-title">Boy, Kilo ve Kalori Hedefin</h2>
          <p>
            VKİ: <strong>{bodyProfile?.vki ?? '—'}</strong> ({bodyProfile?.vkiKategori ?? 'Belirlenmedi'}) · Günlük hedef:{' '}
            <strong>{bodyProfile?.gunlukKaloriHedefi ?? 2000} kcal</strong>
          </p>
        </div>
        <div className="body-form-grid">
          <label>
            Boy (cm)
            <input type="number" min="100" max="250" value={heightDraft} onChange={(e) => setHeightDraft(e.target.value)} />
          </label>
          <label>
            Kilo (kg)
            <input type="number" step="0.1" min="25" max="300" value={weightDraft} onChange={(e) => setWeightDraft(e.target.value)} />
          </label>
          <label>
            Hedef Kilo (kg)
            <input type="number" step="0.1" min="25" max="300" value={targetWeightDraft} onChange={(e) => setTargetWeightDraft(e.target.value)} />
          </label>
          <label>
            Program Hedefi
            <select value={goalDraft} onChange={(e) => setGoalDraft(e.target.value as GoalType)}>
              {(Object.keys(GOAL_LABELS) as GoalType[]).map((k) => (
                <option key={k} value={k}>{GOAL_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <label>
            Aktivite Düzeyi
            <select value={activityDraft} onChange={(e) => setActivityDraft(e.target.value as ActivityLevel)}>
              {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => (
                <option key={k} value={k}>{ACTIVITY_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <label>
            Haftalık Hız
            <select value={paceDraft} onChange={(e) => setPaceDraft(Number(e.target.value) as WeeklyPaceKg)}>
              <option value={0.25}>0.25 kg / hafta (Sakin)</option>
              <option value={0.5}>0.50 kg / hafta (Dengeli)</option>
              <option value={0.75}>0.75 kg / hafta (Hızlı)</option>
            </select>
          </label>
        </div>
        <button
          className="primary-button compact-btn"
          type="button"
          disabled={bodyBusy}
          onClick={() => {
            const h = Number(heightDraft);
            const w = Number(weightDraft);
            const tw = Number(targetWeightDraft);
            if (!Number.isFinite(h) || h < 100 || h > 250 || !Number.isFinite(w) || w < 25 || w > 300) {
              return;
            }
            setBodyBusy(true);
            const nextProfile = buildBodyProfile({
              age: profile?.yas || 26,
              gender: profile?.cinsiyet ?? 'belirtmek istemiyorum',
              heightCm: h,
              weightKg: w,
              targetWeightKg: Number.isFinite(tw) && tw >= 25 && tw <= 300 ? tw : w,
              goalType: goalDraft,
              weeklyPaceKg: paceDraft,
              activityLevel: activityDraft,
              macroRatios: bodyProfile?.makroOranlari,
              overview: bodyProfile?.kisiyeBakisOzeti,
            });
            void onSaveBodyProfile(nextProfile).finally(() => setBodyBusy(false));
          }}
        >
          {bodyBusy ? 'Kaydediliyor…' : 'Vücut & Kalori Hedefini Güncelle'}
        </button>
        <button className="primary-button profile-twin-button" onClick={onOpenTwin} type="button">
          Dijital İkizim · HoneyTwin
        </button>
        <div className="profile-widget-card">
          <p className="eyebrow">ANA EKRAN WİDGET'I</p>
          <h2>HabitHive widget tasarımı</h2>
          <p>Android ana ekranında uzun basıp widget ekle. Seri, su, adım, öğün ve kalori özeti görünür.</p>
          <button
            className="secondary-button compact-btn"
            onClick={onWidgetAdded}
            type="button"
          >
            {widgetBadgeEarned ? 'Widget rozeti kazanıldı ✓' : 'Widget ekledim · Rozeti kazan'}
          </button>
        </div>
      </section>

      <section className="profile-card profile-gemini-card" aria-labelledby="profile-gemini-title">
        <div>
          <p className="eyebrow">YAPAY ZEKA MOTORU · ÇİFT ANAHTAR</p>
          <h2 id="profile-gemini-title">Gemini API Anahtarları ({getActiveGeminiKeyCount()} aktif)</h2>
          <p>
            Yemek fotoğrafı, doğal dil kalori analizi, VKİ özeti ve gün sonu akıllı planı için 2 adede kadar Gemini API anahtarı bağlayabilirsin. Anahtar 1 kota sınırına ulaşırsa otomatik olarak Anahtar 2 kullanılır.
          </p>
        </div>
        <div className="gemini-keys-grid">
          <label>
            Gemini API Key 1
            <input
              type="password"
              placeholder="AIza..."
              value={geminiKey1}
              onChange={(e) => setGeminiKey1(e.target.value)}
            />
          </label>
          <label>
            Gemini API Key 2 (Yedek)
            <input
              type="password"
              placeholder="AIza..."
              value={geminiKey2}
              onChange={(e) => setGeminiKey2(e.target.value)}
            />
          </label>
        </div>
        <div className="gemini-keys-actions">
          <button
            className="primary-button compact-btn"
            type="button"
            onClick={() => {
              saveGeminiKeys(geminiKey1, geminiKey2);
              onGeminiKeysUpdated();
              setGeminiSavedNote('Gemini API anahtarları bu cihaza kaydedildi.');
            }}
          >
            Anahtarları Kaydet
          </button>
          {geminiSavedNote && <span className="field-hint">{geminiSavedNote}</span>}
        </div>
      </section>

      <section className="profile-card profile-settings" aria-labelledby="profile-settings-title">
        <div>
          <p className="eyebrow">GÖRÜNÜM</p>
          <h2 id="profile-settings-title">Tema</h2>
          <p>Uygulamanın açık veya koyu görünümünü seç.</p>
        </div>
        <label className="theme-setting">
          <span>{theme === 'dark' ? 'Koyu tema açık' : 'Koyu tema kapalı'}</span>
          <input
            checked={theme === 'dark'}
            onChange={(event) => onThemeChange(event.target.checked ? 'dark' : 'light')}
            type="checkbox"
            aria-label="Koyu temayı aç veya kapat"
          />
        </label>
      </section>

      <section className="profile-card screen-time-settings" aria-labelledby="screen-time-settings-title">
        <div>
          <p className="eyebrow">İSTEĞE BAĞLI · ANDROID</p>
          <h2 id="screen-time-settings-title">Ekran süresi takibi</h2>
          <p>
            Android kullanım erişimiyle günlük toplamı oku. Yalnızca toplam dakika Firebase'e kaydedilir;
            uygulama adları saklanmaz ve telefon kullanımı engellenmez. Kayıt üst sınırı 23 saattir.
          </p>
        </div>
        {!supportsDeviceScreenTime ? (
          <p className="profile-help">
            Sistem ekran süresi yalnızca Android APK’da kullanılabilir. Web/PWA diğer uygulamaların kullanımını göremez.
          </p>
        ) : screenTimeConsent ? (
          <>
            <p className="screen-time-permission" role="status">
              {screenTimePermissionGranted
                ? 'Android kullanım izni açık.'
                : 'Android kullanım erişimi henüz verilmedi.'}
            </p>
            <button
              className="secondary-button screen-time-action"
              disabled={screenTimeBusy}
              onClick={screenTimePermissionGranted ? onDisableScreenTime : onEnableScreenTime}
              type="button"
            >
              {screenTimeBusy
                ? 'İzin kontrol ediliyor…'
                : screenTimePermissionGranted
                  ? 'Takibi durdur'
                  : 'Android kullanım iznini aç'}
            </button>
            {!screenTimePermissionGranted && (
              <button
                className="text-button screen-time-withdraw"
                disabled={screenTimeBusy}
                onClick={onDisableScreenTime}
                type="button"
              >
                Firebase eşitleme onayını geri al
              </button>
            )}
            <p className="profile-help">
              Takibi durdurunca yeni özetler eşitlenmez; daha önce Firebase’e kaydedilen özetler kalır.
              Android iznini ayrıca sistem ayarlarından kapatabilirsin.
            </p>
          </>
        ) : (
          <>
            <label className="consent-label screen-time-consent">
              <input
                checked={screenTimeDisclosureAccepted}
                onChange={(event) => setScreenTimeDisclosureAccepted(event.target.checked)}
                type="checkbox"
              />
              <span>
                Android’den günlük toplam ekran sürem okunmasını ve toplam dakika özetinin Firebase hesabıma kaydedilmesini kabul ediyorum.
                Uygulama adları kaydedilmez; ölçüm için Android Kullanım erişimi izni gerekir.
              </span>
            </label>
            <button
              className="primary-button screen-time-action"
              disabled={!screenTimeDisclosureAccepted || screenTimeBusy}
              onClick={onEnableScreenTime}
              type="button"
            >
              {screenTimeBusy ? 'Android ayarları açılıyor…' : 'Onayla ve Android iznini aç'}
            </button>
          </>
        )}
        {screenTimeError && <p className="form-error" role="alert">{screenTimeError}</p>}
      </section>

      <section className="profile-card counter-settings" aria-labelledby="counter-settings-title">
        <div>
          <p className="eyebrow">KİŞİSELLEŞTİR</p>
          <h2 id="counter-settings-title">Sayaç artışları</h2>
          <p>Artı ve eksi düğmeleri her dokunuşta seçtiğin miktarı değiştirir. Ayarlar bu cihazda saklanır.</p>
        </div>
        <div className="counter-settings-grid">
          <CounterSettingField
            label="Adım"
            unit="adım"
            value={counterSettings.adim}
            maxValue={MAX_DAILY_VALUES.adim}
            onSave={(value) => onCounterSettingChange('adim', value)}
          />
          <CounterSettingField
            label="Su"
            unit="bardak"
            value={counterSettings.su}
            maxValue={MAX_DAILY_VALUES.su}
            onSave={(value) => onCounterSettingChange('su', value)}
          />
          <CounterSettingField
            label="Öğün"
            unit="öğün"
            value={counterSettings.ogun}
            maxValue={MAX_DAILY_VALUES.ogun}
            onSave={(value) => onCounterSettingChange('ogun', value)}
          />
        </div>
      </section>

      {isPreview ? (
        <section className="profile-card profile-account">
          <h2>Giriş ve hesap</h2>
          <p>Önizleme modunda hesap işlemleri kapalı. Firebase yapılandırmalı sürümde giriş yapabilirsin.</p>
        </section>
      ) : hasAccount && profile ? (
        <section className="profile-card profile-account">
          <div>
            <p className="eyebrow">HESAP ERİŞİMİ</p>
            <h2>Hesabın bağlı</h2>
            <p>Günlük ilerlemen e-posta hesabınla eşleşiyor.</p>
          </div>
          <button
            className="text-button profile-logout"
            onClick={() => {
              const hasUnfinishedDay = todayData.adim > 0 || todayData.su > 0 || todayData.ogun > 0;
              if (
                hasUnfinishedDay &&
                !window.confirm('Bugünkü değerlerin bu hesaba henüz kaydedilmemiş olabilir. Oturumu kapatınca anonim oturuma aktarılmaz. Devam edilsin mi?')
              ) {
                return;
              }
              onLogout();
            }}
            type="button"
          >
            Oturumu kapat
          </button>
        </section>
      ) : hasAccount ? (
        <section className="profile-card profile-account">
          <div>
            <p className="eyebrow">HESABIN HAZIR</p>
            <h2>Profilini tamamla</h2>
            <p>Hesabın açılmış; profil bilgilerini ve bugünkü ilerlemeni tamamlayalım.</p>
          </div>
          <button className="primary-button profile-login-button" onClick={onRegister} type="button">
            Profil bilgilerini tamamla
          </button>
        </section>
      ) : (
        <section className="profile-card profile-account">
          <div>
            <p className="eyebrow">İLERLEMENİ KORU</p>
            <h2>Hesabına giriş yap</h2>
            <p>Mevcut hesabınla devam et veya yeni hesap oluşturup bugünkü ilerlemeni bağla.</p>
          </div>
          <form className="profile-login-form" onSubmit={(event) => void submitLogin(event)}>
            <label>
              E-posta
              <input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <label>
              Şifre
              <input
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            {loginError && <p className="form-error" role="alert">{loginError}</p>}
            <button className="primary-button profile-login-button" disabled={loginBusy} type="submit">
              {loginBusy ? 'Giriş yapılıyor…' : 'Giriş yap'}
            </button>
            <button className="secondary-button profile-register-button" onClick={onRegister} type="button">
              Yeni hesap oluştur
            </button>
          </form>
        </section>
      )}
    </section>
  );
}

function RegistrationDialog({
  busy,
  error,
  requireCredentials,
  sparkDemoMode: isSparkDemo,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string;
  requireCredentials: boolean;
  sparkDemoMode: boolean;
  onClose: () => void;
  onSubmit: (
    data: CompleteProfileInput & {
      email: string;
      password: string;
      heightCm: number;
      weightKg: number;
      targetWeightKg: number;
      goalType: GoalType;
      weeklyPaceKg: WeeklyPaceKg;
      activityLevel: ActivityLevel;
    },
  ) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('25');
  const [gender, setGender] = useState<Gender>('belirtmek istemiyorum');
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('70');
  const [targetWeightKg, setTargetWeightKg] = useState('65');
  const [goalType, setGoalType] = useState<GoalType>('kilo_ver');
  const [weeklyPaceKg, setWeeklyPaceKg] = useState<WeeklyPaceKg>(0.5);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('hafif');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState('');

  const previewHeight = Number(heightCm) || 170;
  const previewWeight = Number(weightKg) || 70;
  const previewBmi = calculateBMI(previewWeight, previewHeight);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAge = Number(age);
    const parsedHeight = Math.round(Number(heightCm));
    const parsedWeight = Number(weightKg);
    const parsedTargetWeight = Number(targetWeightKg);
    if (!name.trim() || parsedAge < 10 || parsedAge > 120 || !Number.isInteger(parsedAge)) {
      setFormError('Adını yaz ve yaşını 10 ile 120 arasında gir.');
      return;
    }
    if (!Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250) {
      setFormError('Boyunu 100 ile 250 cm arasında gir.');
      return;
    }
    if (
      !Number.isFinite(parsedWeight) ||
      parsedWeight < 25 ||
      parsedWeight > 300 ||
      !Number.isFinite(parsedTargetWeight) ||
      parsedTargetWeight < 25 ||
      parsedTargetWeight > 300
    ) {
      setFormError('Kilo ve hedef kilonu 25 ile 300 kg arasında gir.');
      return;
    }
    if (!consent) {
      setFormError('Hesap oluşturmak için onay kutusunu işaretlemelisin.');
      return;
    }
    setFormError('');
    await onSubmit({
      ad: name.trim(),
      yas: parsedAge,
      cinsiyet: gender,
      onaylandi: consent,
      email: email.trim(),
      password,
      heightCm: parsedHeight,
      weightKg: Math.round(parsedWeight * 10) / 10,
      targetWeightKg: Math.round(parsedTargetWeight * 10) / 10,
      goalType,
      weeklyPaceKg,
      activityLevel,
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) {
        onClose();
      }
    }}>
      <section className="registration-dialog" role="dialog" aria-modal="true" aria-labelledby="registration-title">
        <button className="dialog-close" type="button" onClick={onClose} disabled={busy} aria-label="Pencereyi kapat">
          ×
        </button>
        <span className="dialog-bee" aria-hidden="true">🐝</span>
        <p className="eyebrow">KİŞİYE BAKIŞ · SENİ TANITALIM</p>
        <h2 id="registration-title">Seni tanıyalım</h2>
        <p className="dialog-intro">Kısa bir tanışma turu: boy, kilo, hedef ve aktivite bilgilerinle VKİ analizini ve günlük kalori hedefini hazırlayalım.</p>
        <form className="registration-form" onSubmit={(event) => void submit(event)}>
          <label>
            Adın
            <input autoComplete="name" maxLength={80} onChange={(event) => setName(event.target.value)} required value={name} />
          </label>
          <div className="form-row">
            <label>
              Yaşın
              <input
                autoComplete="off"
                inputMode="numeric"
                max="120"
                min="10"
                onChange={(event) => setAge(event.target.value)}
                required
                type="number"
                value={age}
              />
            </label>
            <label>
              Cinsiyet
              <select onChange={(event) => setGender(event.target.value as Gender)} value={gender}>
                <option value="kadın">Kadın</option>
                <option value="erkek">Erkek</option>
                <option value="belirtmek istemiyorum">Belirtmek istemiyorum</option>
              </select>
            </label>
          </div>
          <div className="form-row form-row--three">
            <label>
              Boy (cm)
              <input
                inputMode="numeric"
                max="250"
                min="100"
                onChange={(event) => setHeightCm(event.target.value)}
                required
                type="number"
                value={heightCm}
              />
            </label>
            <label>
              Kilo (kg)
              <input
                inputMode="decimal"
                max="300"
                min="25"
                step="0.1"
                onChange={(event) => setWeightKg(event.target.value)}
                required
                type="number"
                value={weightKg}
              />
            </label>
            <label>
              Hedef (kg)
              <input
                inputMode="decimal"
                max="300"
                min="25"
                step="0.1"
                onChange={(event) => setTargetWeightKg(event.target.value)}
                required
                type="number"
                value={targetWeightKg}
              />
            </label>
          </div>
          <div className="form-row">
            <label>
              Hedefin
              <select onChange={(e) => setGoalType(e.target.value as GoalType)} value={goalType}>
                {(Object.keys(GOAL_LABELS) as GoalType[]).map((key) => (
                  <option key={key} value={key}>{GOAL_LABELS[key]}</option>
                ))}
              </select>
            </label>
            <label>
              Haftalık Hız
              <select onChange={(e) => setWeeklyPaceKg(Number(e.target.value) as WeeklyPaceKg)} value={weeklyPaceKg}>
                <option value={0.25}>0.25 kg / hafta</option>
                <option value={0.5}>0.50 kg / hafta</option>
                <option value={0.75}>0.75 kg / hafta</option>
              </select>
            </label>
          </div>
          <label>
            Aktivite Düzeyin
            <select onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)} value={activityLevel}>
              {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((key) => (
                <option key={key} value={key}>{ACTIVITY_LABELS[key]}</option>
              ))}
            </select>
          </label>
          <div className="reg-bmi-preview">
            <span>Anlık VKİ: <strong>{previewBmi.bmi}</strong> ({previewBmi.category})</span>
            <span>Sağlıklı aralık: {previewBmi.healthyMinKg}–{previewBmi.healthyMaxKg} kg</span>
          </div>
          {requireCredentials && (
            <>
              <label>
                E-posta
                <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
              </label>
              <label>
                Şifre
                <input
                  autoComplete="new-password"
                  minLength={6}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                <span className="field-hint">En az 6 karakter</span>
              </label>
            </>
          )}
          <label className="consent-label">
            <input checked={consent} onChange={(event) => setConsent(event.target.checked)} required type="checkbox" />
            <span>
              Bu uygulama bir hackathon kapsamında geliştirilmektedir ve girdiğim tüm veriler kaydedilecektir.
              Yaş, boy, kilo ve günlük beslenme bilgilerim yalnızca spor, kalori ve beslenme önerilerini uygun hâle getirmek için kullanılacaktır.
              {isSparkDemo && !isClientN8nConfigured
                ? ' Yapay zeka özetleri yapılandırılmış Gemini/n8n servisleriyle oluşturulabilir.'
                : ' Günü kaydettiğimde yaşım, günlük takip değerlerim ve öğün özetlerim günlük skoru hesaplamak ve yarının planını hazırlamak için Gemini / n8n servisine gönderilebilir.'}
            </span>
          </label>
          {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
          <button className="primary-button form-submit" disabled={busy || !consent} type="submit">
            {busy ? 'Hesabın ve VKİ özetin hazırlanıyor…' : 'Onayla, VKİ Özetimi Gör & Kaydet'}
          </button>
          <p className="privacy-note">İlerlemen güvenli bağlantıyla hesabına aktarılır.</p>
        </form>
      </section>
    </div>
  );
}

function SoonPage({
  activeTab,
  onBack,
  sparkDemoMode = false,
}: {
  activeTab: Exclude<TabKey, 'today' | 'profile'>;
  onBack: () => void;
  sparkDemoMode?: boolean;
}) {
  const tab = tabs.find((item) => item.key === activeTab);
  return (
    <section className="soon-page">
      <div className="soon-illustration" aria-hidden="true">
        <span className="soon-hex soon-hex--one" />
        <span className="soon-hex soon-hex--two" />
        <span className="soon-hex soon-hex--three">🐝</span>
      </div>
      <p className="eyebrow">KOVANIMIZ BÜYÜYOR</p>
      <h1>{tab?.label} yakında</h1>
      <p>
        {sparkDemoMode
          ? 'Bu özellik sunucu veya fotoğraf depolama gerektiriyor. Ücretsiz demo sürümünde profilin ve günlük takibin çalışıyor; diğer özellikleri daha sonra ekleyebiliriz.'
          : 'Bu alanı birlikte güzelleştireceğiz. Şimdilik bugün attığın küçük adımlara odaklan.'}
      </p>
      <button className="secondary-button" type="button" onClick={onBack}>
        Bugün'e dön
      </button>
    </section>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [bodyProfile, setBodyProfile] = useState<BodyProfile | null>(null);
  const [todayData, setTodayData] = useState<DailyData>(EMPTY_DAY);
  const [nutritionLog, setNutritionLog] = useState<DailyNutritionLog>(EMPTY_NUTRITION_LOG);
  const [savedDayKeys, setSavedDayKeys] = useState<string[]>([]);
  const [dayHistory, setDayHistory] = useState<SavedDayHistoryItem[]>([]);
  const [todayPlan, setTodayPlan] = useState<StoredPlan | null>(null);
  const [badges, setBadges] = useState<BadgeProgress[]>([]);
  const [newBadges, setNewBadges] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [registerOpen, setRegisterOpen] = useState(false);
  const [foodLogger, setFoodLogger] = useState<{
    open: boolean;
    meal: MealType;
    tab: 'ai' | 'ready' | 'quick' | 'barcode';
  }>({ open: false, meal: 'sabah', tab: 'ai' });
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [onboardingModal, setOnboardingModal] = useState<{
    name: string;
    bodyProfile: BodyProfile;
    overview: OnboardingOverview;
  } | null>(null);
  const [summaryModal, setSummaryModal] = useState<RichDailySummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [avatarPhoto, setAvatarPhoto] = useState<Blob | null>(null);
  const [avatarError, setAvatarError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [streakCalendarOpen, setStreakCalendarOpen] = useState(false);
  const [repairedDayKeys, setRepairedDayKeys] = useState<string[]>(() => {
    try {
      const value = JSON.parse(window.localStorage.getItem('habithive-repaired-days') ?? '[]');
      return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    } catch {
      return [];
    }
  });
  const [repairBeesUsed, setRepairBeesUsed] = useState(() =>
    Math.max(0, Number(window.localStorage.getItem('habithive-repair-bees-used') ?? 0) || 0),
  );
  const [logoPulse, setLogoPulse] = useState<LogoPulseEvent | null>(null);
  const [, setGeminiRefreshTick] = useState(0);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = window.localStorage.getItem('habithive-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [counterSettings, setCounterSettings] = useState<CounterSettings>(loadCounterSettings);
  const [screenTimeConsent, setScreenTimeConsent] = useState(false);
  const [screenTimePermissionGranted, setScreenTimePermissionGranted] = useState(false);
  const [screenTimeMinutes, setScreenTimeMinutes] = useState<number | null>(null);
  const [screenTimeBusy, setScreenTimeBusy] = useState(false);
  const [screenTimeError, setScreenTimeError] = useState('');
  const [screenTimeRefreshVersion, setScreenTimeRefreshVersion] = useState(0);
  const [widgetBadgeEarned, setWidgetBadgeEarned] = useState(
    () => window.localStorage.getItem('habithive-widget-badge') === 'earned',
  );
  const avatarUrl = useObjectUrl(avatarPhoto);
  const anonymousSignInStarted = useRef(false);
  const screenTimeRefreshInFlight = useRef(false);
  const lastScreenTimeSync = useRef<{ uid: string; dayKey: string; minutes: number } | null>(null);
  const timeZone = useMemo(getTimeZone, []);
  const [todayKey, setTodayKey] = useState(() => getLocalDayKey(new Date(), timeZone));
  const [calendarMonth, setCalendarMonth] = useState(todayKey.slice(0, 7));
  const effectiveSavedDayKeys = [...new Set([...savedDayKeys, ...repairedDayKeys])];
  const currentStreak = sparkDemoMode
    ? calculateLocalStreak(effectiveSavedDayKeys, todayKey)
    : profile?.streak.güncel ?? 0;
  const repairBeeCount = Math.max(
    0,
    Math.min(2, calculateRepairBeeCount(savedDayKeys)) - repairBeesUsed,
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('habithive-theme', theme);
    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }).catch((error: unknown) => {
        console.error('Durum çubuğu görünümü güncellenemedi.', error);
      });
    }
  }, [theme]);

  useEffect(() => {
    const calorieGoal = bodyProfile?.gunlukKaloriHedefi ?? 2000;
    const calorieSummary = summarizeNutritionDay(nutritionLog, todayData.adim, calorieGoal);
    void updateHabitHiveWidget({
      streak: currentStreak,
      calories: calorieSummary.consumedKcal,
      calorieGoal,
      water: todayData.su,
      waterGoal: 8,
      steps: todayData.adim,
      stepGoal: 8_000,
      meals: todayData.ogun,
      mealGoal: 3,
    });
  }, [
    bodyProfile?.gunlukKaloriHedefi,
    currentStreak,
    nutritionLog,
    todayData.adim,
    todayData.ogun,
    todayData.su,
  ]);

  useEffect(() => {
    const accepted = user
      ? window.localStorage.getItem(`${SCREEN_TIME_CONSENT_KEY_PREFIX}${user.uid}`) === 'true'
      : false;
    setScreenTimeConsent(accepted);
    setScreenTimePermissionGranted(false);
    setScreenTimeMinutes(null);
    setScreenTimeError('');
    lastScreenTimeSync.current = null;
  }, [user?.uid]);

  useEffect(() => {
    const firebaseAuth = auth;
    if (previewMode || !firebaseAuth) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(firebaseAuth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setAuthReady(true);
        setAuthError('');
        return;
      }

      if (anonymousSignInStarted.current) {
        return;
      }
      anonymousSignInStarted.current = true;
      void signInAnonymously(firebaseAuth)
        .catch((error: unknown) => {
          setAuthError(getErrorMessage(error));
          setAuthReady(true);
        })
        .finally(() => {
          anonymousSignInStarted.current = false;
        });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const updateDay = () => setTodayKey(getLocalDayKey(new Date(), timeZone));
    const timer = window.setInterval(updateDay, 30_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  useEffect(() => {
    if (!user || !authReady || !db) {
      setProfile(null);
      setBodyProfile(null);
      return;
    }
    setProfile(null);
    const profileRef = doc(db, 'users', user.uid);
    return onSnapshot(
      profileRef,
      (snapshot) => setProfile(toProfileData(snapshot.data())),
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, user]);

  useEffect(() => {
    if (!user || !authReady || !db || previewMode) {
      setBodyProfile(null);
      return;
    }
    const bodyRef = doc(db, 'users', user.uid, 'bodyProfile', 'main');
    return onSnapshot(
      bodyRef,
      (snapshot) => setBodyProfile(toBodyProfile(snapshot.data())),
      () => undefined,
    );
  }, [authReady, user]);

  useEffect(() => {
    let active = true;
    setAvatarPhoto(null);
    setAvatarError('');
    if (!user || user.isAnonymous || !storage || previewMode || sparkDemoMode) {
      return () => {
        active = false;
      };
    }

    void getBytes(ref(storage, `users/${user.uid}/avatar.jpg`), MAX_IMAGE_BYTES)
      .then((bytes) => {
        if (active) {
          setAvatarPhoto(new Blob([bytes], { type: 'image/jpeg' }));
        }
      })
      .catch((error: unknown) => {
        if (error instanceof FirebaseError && error.code === 'storage/object-not-found') {
          return;
        }
        if (active) {
          setAvatarError(`Profil fotoğrafı yüklenemedi: ${getErrorMessage(error)}`);
        }
      });

    return () => {
      active = false;
    };
  }, [sparkDemoMode, storage, user?.isAnonymous, user?.uid]);

  useEffect(() => {
    if (!user || !authReady || !db) {
      return;
    }
    setTodayData(EMPTY_DAY);
    const dayRef = doc(db, 'users', user.uid, 'days', todayKey);
    return onSnapshot(
      dayRef,
      (snapshot) => setTodayData(toDailyData(snapshot.data())),
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, todayKey, user]);

  useEffect(() => {
    if (!user || !authReady || !db) {
      setSavedDayKeys([]);
      setDayHistory([]);
      return;
    }
    setSavedDayKeys([]);
    setDayHistory([]);
    return onSnapshot(
      collection(db, 'users', user.uid, 'days'),
      (snapshot) => {
        const saved = snapshot.docs.filter((day) => day.data().kaydedildi === true);
        setSavedDayKeys(saved.map((day) => day.id));
        setDayHistory(
          saved.map((day) => {
            const d = day.data();
            return {
              dayKey: day.id,
              skor: typeof d.skor === 'number' ? d.skor : 0,
              adim: typeof d.adim === 'number' ? d.adim : 0,
              su: typeof d.su === 'number' ? d.su : 0,
            };
          }),
        );
      },
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, user]);

  useEffect(() => {
    if (!user || !authReady) {
      setNutritionLog(EMPTY_NUTRITION_LOG);
      return;
    }
    const localCacheKey = `habithive-nutrition-${user.uid}-${todayKey}`;
    try {
      const cachedRaw = window.localStorage.getItem(localCacheKey);
      if (cachedRaw) {
        setNutritionLog(toNutritionLog(JSON.parse(cachedRaw) as DocumentData));
      } else {
        setNutritionLog(EMPTY_NUTRITION_LOG);
      }
    } catch {
      setNutritionLog(EMPTY_NUTRITION_LOG);
    }

    if (!db || user.isAnonymous || previewMode) {
      return;
    }
    const nutRef = doc(db, 'users', user.uid, 'nutritionDays', todayKey);
    return onSnapshot(
      nutRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const parsed = toNutritionLog(snapshot.data());
          setNutritionLog(parsed);
          try {
            window.localStorage.setItem(localCacheKey, JSON.stringify(parsed));
          } catch {
            // Ignore local cache errors.
          }
        }
      },
      () => undefined,
    );
  }, [authReady, todayKey, user]);

  useEffect(() => {
    if (!user || !authReady || !db || !screenTimeConsent) {
      setScreenTimeMinutes(null);
      lastScreenTimeSync.current = null;
      return;
    }

    const screenTimeRef = doc(db, 'users', user.uid, 'screenTimes', todayKey);
    return onSnapshot(
      screenTimeRef,
      (snapshot) => {
        const savedMinutes = snapshot.data()?.ekranSuresiDakika;
        if (
          !snapshot.exists() ||
          typeof savedMinutes !== 'number' ||
          !Number.isSafeInteger(savedMinutes) ||
          savedMinutes < 0
        ) {
          setScreenTimeMinutes(null);
          lastScreenTimeSync.current = null;
          return;
        }

        const minutes = Math.min(MAX_SCREEN_TIME_MINUTES, savedMinutes);
        setScreenTimeMinutes(minutes);
        lastScreenTimeSync.current = { uid: user.uid, dayKey: todayKey, minutes };
      },
      (error) => setScreenTimeError(getErrorMessage(error)),
    );
  }, [authReady, screenTimeConsent, todayKey, user]);

  useEffect(() => {
    if (
      !supportsDeviceScreenTime ||
      !screenTimeConsent ||
      !authReady ||
      !user ||
      !db
    ) {
      return;
    }

    let active = true;
    const uid = user.uid;
    const firestore = db;

    async function refreshScreenTime() {
      if (!active || document.visibilityState === 'hidden' || screenTimeRefreshInFlight.current) {
        return;
      }

      screenTimeRefreshInFlight.current = true;
      setScreenTimeBusy(true);
      setScreenTimeError('');
      try {
        const permission = await androidScreenTime.checkUsageAccess();
        if (!active) {
          return;
        }
        setScreenTimePermissionGranted(permission.granted);
        if (!permission.granted) {
          return;
        }

        const result = await androidScreenTime.getTodayScreenTime();
        if (!Number.isSafeInteger(result.minutes) || result.minutes < 0) {
          throw new Error('Android geçerli bir günlük ekran süresi döndürmedi.');
        }

        const minutes = Math.min(MAX_SCREEN_TIME_MINUTES, result.minutes);
        setScreenTimeMinutes(minutes);
        const previous = lastScreenTimeSync.current;
        if (
          !previous ||
          previous.uid !== uid ||
          previous.dayKey !== todayKey ||
          Math.abs(minutes - previous.minutes) >= 5
        ) {
          await setDoc(doc(firestore, 'users', uid, 'screenTimes', todayKey), {
            ekranSuresiDakika: minutes,
            kayitZamani: serverTimestamp(),
            zamanDilimi: timeZone,
          });
          lastScreenTimeSync.current = { uid, dayKey: todayKey, minutes };
        }
      } catch (error) {
        if (active) {
          setScreenTimeError(`Ekran süresi güncellenemedi: ${getErrorMessage(error)}`);
        }
      } finally {
        screenTimeRefreshInFlight.current = false;
        if (active) {
          setScreenTimeBusy(false);
        }
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshScreenTime();
      }
    };

    void refreshScreenTime();
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
    };
  }, [
    authReady,
    screenTimeConsent,
    screenTimeRefreshVersion,
    timeZone,
    todayKey,
    user?.uid,
  ]);

  useEffect(() => {
    if (!user || !authReady || !db || previewMode) {
      setTodayPlan(null);
      return;
    }
    if (sparkDemoMode) {
      setTodayPlan(loadCachedSparkPlan(user.uid, todayKey));
      return;
    }
    const planRef = doc(db, 'users', user.uid, 'plans', todayKey);
    return onSnapshot(
      planRef,
      (snapshot) => setTodayPlan(toStoredPlan(snapshot.data())),
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, sparkDemoMode, todayKey, user]);

  useEffect(() => {
    if (!user || !authReady || !db || previewMode || sparkDemoMode) {
      setBadges([]);
      return;
    }
    const badgeQuery = query(
      collection(db, 'users', user.uid, 'badges'),
      where('donemAnahtari', 'in', [getWeekStartKey(todayKey), todayKey.slice(0, 7)]),
    );
    return onSnapshot(
      badgeQuery,
      (snapshot) => {
        setBadges(
          snapshot.docs.flatMap((item) => {
            const badge = toBadgeProgress(item.data(), item.id);
            return badge ? [badge] : [];
          }),
        );
      },
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, sparkDemoMode, todayKey, user]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timeout = window.setTimeout(() => setNotice(''), 4_500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function triggerLogoPulse(target: LogoPulseTarget) {
    setLogoPulse((curr) => ({ target, nonce: (curr?.nonce ?? 0) + 1 }));
  }

  function changeValue(key: CounterKey, direction: 1 | -1) {
    const amount = counterSettings[key] * direction;
    setTodayData((current) => ({
      ...current,
      [key]: Math.min(MAX_DAILY_VALUES[key], Math.max(0, current[key] + amount)),
    }));
    if (direction > 0) {
      triggerLogoPulse(key === 'su' ? 'water' : key === 'ogun' ? 'food' : 'steps');
    }
  }

  function updateCounterSetting(key: CounterKey, value: number) {
    setCounterSettings((current) => ({ ...current, [key]: value }));
    window.localStorage.setItem(`${COUNTER_SETTINGS_STORAGE_KEY}${key}`, String(value));
  }

  async function enableScreenTimeTracking() {
    if (!supportsDeviceScreenTime) {
      setScreenTimeError('Telefonun ekran süresi yalnızca Android APK’da okunabilir.');
      return;
    }
    if (!user || !db) {
      setScreenTimeError('Ekran süresini eşitlemek için oturum ve Firebase bağlantısı gerekir.');
      return;
    }

    setScreenTimeBusy(true);
    setScreenTimeError('');
    try {
      window.localStorage.setItem(`${SCREEN_TIME_CONSENT_KEY_PREFIX}${user.uid}`, 'true');
      setScreenTimeConsent(true);
      const permission = await androidScreenTime.requestUsageAccess();
      setScreenTimePermissionGranted(permission.granted);
      if (!permission.granted) {
        setScreenTimeError('Android Kullanım erişimi izni verilmedi. İstersen daha sonra yeniden deneyebilirsin.');
        return;
      }
      setScreenTimeRefreshVersion((version) => version + 1);
    } catch (error) {
      setScreenTimeError(`Ekran süresi izni açılamadı: ${getErrorMessage(error)}`);
    } finally {
      setScreenTimeBusy(false);
    }
  }

  function disableScreenTimeTracking() {
    if (!user) {
      setScreenTimeError('Oturum bulunamadığı için takip ayarı değiştirilemedi.');
      return;
    }
    try {
      window.localStorage.removeItem(`${SCREEN_TIME_CONSENT_KEY_PREFIX}${user.uid}`);
      setScreenTimeConsent(false);
      setScreenTimePermissionGranted(false);
      setScreenTimeMinutes(null);
      setScreenTimeError('');
      lastScreenTimeSync.current = null;
    } catch (error) {
      setScreenTimeError(`Ekran süresi onayı kaldırılamadı: ${getErrorMessage(error)}`);
    }
  }

  function persistNutritionLog(nextLog: DailyNutritionLog, uidOverride?: string) {
    setNutritionLog(nextLog);
    const activeMealSlots = Math.min(
      MAX_DAILY_VALUES.ogun,
      new Set(nextLog.yemekler.map((item) => item.ogun)).size,
    );
    setTodayData((curr) =>
      curr.ogun >= activeMealSlots ? curr : { ...curr, ogun: activeMealSlots },
    );

    const targetUid = uidOverride ?? user?.uid;
    if (!targetUid) {
      return;
    }
    try {
      window.localStorage.setItem(
        `habithive-nutrition-${targetUid}-${todayKey}`,
        JSON.stringify(nextLog),
      );
    } catch {
      // Ignore storage quota errors.
    }
    const currentAuthUser = auth?.currentUser;
    if (db && currentAuthUser && !currentAuthUser.isAnonymous && !previewMode) {
      void setDoc(doc(db, 'users', targetUid, 'nutritionDays', todayKey), {
        ...nextLog,
        guncellemeZamani: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  function handleAddFoodEntry(entry: FoodEntry) {
    const nextLog: DailyNutritionLog = {
      ...nutritionLog,
      yemekler: [...nutritionLog.yemekler, entry],
    };
    persistNutritionLog(nextLog);
    triggerLogoPulse('food');
    setNotice(`${entry.ad} (${entry.kalori} kcal) eklendi.`);
  }

  function handleRemoveFoodEntry(id: string) {
    persistNutritionLog({
      ...nutritionLog,
      yemekler: nutritionLog.yemekler.filter((item) => item.id !== id),
    });
  }

  function handleAddExerciseEntry(entry: ExerciseEntry) {
    persistNutritionLog({
      ...nutritionLog,
      egzersizler: [...nutritionLog.egzersizler, entry],
    });
    triggerLogoPulse('workout');
    setNotice(`${entry.ad} (−${entry.yakilanKcal} kcal) eklendi.`);
  }

  function handleRemoveExerciseEntry(id: string) {
    persistNutritionLog({
      ...nutritionLog,
      egzersizler: nutritionLog.egzersizler.filter((item) => item.id !== id),
    });
  }

  async function saveBodyProfileToCloud(nextBody: BodyProfile, uidOverride?: string) {
    setBodyProfile(nextBody);
    const targetUid = uidOverride ?? user?.uid;
    const currentAuthUser = auth?.currentUser;
    if (db && targetUid && currentAuthUser && !currentAuthUser.isAnonymous && !previewMode) {
      await setDoc(doc(db, 'users', targetUid, 'bodyProfile', 'main'), {
        ...nextBody,
        guncellemeZamani: serverTimestamp(),
      });
    }
    setNotice('Vücut ve kalori hedeflerin güncellendi.');
  }

  async function saveCurrentDay(
    uidOverride?: string,
    ageOverride?: number,
    nameOverride?: string,
    bodyProfileOverride?: BodyProfile,
  ): Promise<{
    cloudResult: SaveDayResult | null;
    sparkPlan: StoredPlan | null;
    richSummary: RichDailySummary | null;
  }> {
    const activeBody = bodyProfileOverride ?? bodyProfile ?? DEFAULT_BODY_PROFILE;
    const activeMealSlots = new Set(nutritionLog.yemekler.map((item) => item.ogun)).size;
    const normalizedDay: DailyData = {
      adim: Math.min(MAX_DAILY_VALUES.adim, Math.max(0, Math.trunc(todayData.adim))),
      su: Math.min(MAX_DAILY_VALUES.su, Math.max(0, Math.trunc(todayData.su))),
      ogun: Math.min(
        MAX_DAILY_VALUES.ogun,
        Math.max(0, Math.trunc(Math.max(todayData.ogun, activeMealSlots))),
      ),
    };
    if (sparkDemoMode) {
      const targetUid = uidOverride ?? user?.uid;
      if (!db || !targetUid) {
        throw new Error('Oturum veya Firestore bağlantısı hazır değil.');
      }
      const dailyScore = calculateCombinedDailyScore({
        habits: normalizedDay,
        log: nutritionLog,
        calorieGoal: activeBody.gunlukKaloriHedefi,
        proteinGoal: activeBody.makroHedefleri.protein,
      });
      await setDoc(doc(db, 'users', targetUid, 'days', todayKey), {
        ...normalizedDay,
        skor: dailyScore,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: timeZone,
      });
      await setDoc(doc(db, 'users', targetUid, 'nutritionDays', todayKey), {
        ...nutritionLog,
        guncellemeZamani: serverTimestamp(),
      });
      setSavedDayKeys((current) =>
        current.includes(todayKey) ? current : [...current, todayKey],
      );

      const richSummary = await generateRichDailySummary({
        uid: targetUid,
        dayKey: todayKey,
        nextDayKey: getNextDayKey(todayKey),
        name: nameOverride ?? profile?.ad ?? 'Arı dostu',
        age: ageOverride ?? profile?.yas ?? 26,
        habits: normalizedDay,
        nutrition: nutritionLog,
        bodyProfile: activeBody,
        score: dailyScore,
      });

      const sparkPlan: StoredPlan = {
        gunKey: todayKey,
        yarinGun: getNextDayKey(todayKey),
        plan: richSummary.plan,
        kaynak: richSummary.kaynak,
        durum: 'hazir',
      };
      return { cloudResult: null, sparkPlan, richSummary };
    }
    const cloudResult = await saveDay({ ...normalizedDay, zamanDilimi: timeZone });
    return { cloudResult, sparkPlan: null, richSummary: null };
  }

  async function handleSaveDay() {
    if (previewMode) {
      setNotice('Önizleme modunda giriş ve buluta kayıt kapalı.');
      return;
    }
    if (!user) {
      setNotice('Oturum hazırlanıyor. Birkaç saniye sonra yeniden dene.');
      return;
    }
    if (user.isAnonymous || !profile) {
      setRegisterError('');
      setRegisterOpen(true);
      return;
    }

    setSaving(true);
    try {
      const { cloudResult, sparkPlan, richSummary } = await saveCurrentDay();
      if (cloudResult) {
        setTodayPlan({
          gunKey: cloudResult.gunKey,
          yarinGun: getNextDayKey(cloudResult.gunKey),
          plan: cloudResult.plan,
          kaynak: cloudResult.planKaynak,
          durum: 'hazir',
        });
        setNewBadges(cloudResult.yeniRozetler);
        triggerLogoPulse('score');
        setNotice(
          cloudResult.yeniRozetler.length > 0
            ? `Günün kaydedildi! Yeni rozet: ${cloudResult.yeniRozetler.join(', ')} 🎉`
            : `Günün kaydedildi! Serin ${cloudResult.streak.güncel} gün oldu. 🌼`,
        );
      } else {
        const streak = calculateLocalStreak(
          savedDayKeys.includes(todayKey) ? savedDayKeys : [...savedDayKeys, todayKey],
          todayKey,
        );
        setTodayPlan(sparkPlan);
        setNewBadges([]);
        triggerLogoPulse('score');
        if (richSummary) {
          setSummaryModal(richSummary);
        }
        setNotice(`Günün ve beslenme özetin kaydedildi! Serin ${streak} gün oldu. 🌼`);
      }
    } catch (error) {
      setNotice(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleRegistration(
    data: CompleteProfileInput & {
      email: string;
      password: string;
      heightCm: number;
      weightKg: number;
      targetWeightKg: number;
      goalType: GoalType;
      weeklyPaceKg: WeeklyPaceKg;
      activityLevel: ActivityLevel;
    },
  ) {
    setSaving(true);
    setRegisterError('');
    try {
      if (!auth) {
        throw new Error('Firebase yapılandırması eksik. Lütfen uygulama ayarlarını kontrol et.');
      }
      let currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Oturum bulunamadı. Sayfayı yenileyip yeniden dene.');
      }
      if (currentUser.isAnonymous) {
        const credential = EmailAuthProvider.credential(data.email, data.password);
        const linked = await linkWithCredential(currentUser, credential);
        currentUser = linked.user;
        await currentUser.getIdToken(true);
      }

      if (!db) {
        throw new Error('Firestore bağlantısı hazır değil. Biraz sonra yeniden dene.');
      }
      const profileRef = doc(db, 'users', currentUser.uid);
      if (sparkDemoMode) {
        const existingProfile = await getDoc(profileRef);
        const profileFields = {
          ad: data.ad,
          yas: data.yas,
          cinsiyet: data.cinsiyet,
          onaylandi: data.onaylandi,
        };
        if (existingProfile.exists()) {
          await setDoc(profileRef, profileFields, { merge: true });
        } else {
          await setDoc(profileRef, {
            ...profileFields,
            onayTarihi: serverTimestamp(),
          });
        }
      } else {
        await completeProfile({
          ad: data.ad,
          yas: data.yas,
          cinsiyet: data.cinsiyet,
          onaylandi: data.onaylandi,
        });
      }

      const initialBody = buildBodyProfile({
        age: data.yas,
        gender: data.cinsiyet,
        heightCm: data.heightCm,
        weightKg: data.weightKg,
        targetWeightKg: data.targetWeightKg,
        goalType: data.goalType,
        weeklyPaceKg: data.weeklyPaceKg,
        activityLevel: data.activityLevel,
      });
      const overview = await generateOnboardingOverviewWithGemini({
        name: data.ad,
        age: data.yas,
        gender: data.cinsiyet,
        bodyProfile: initialBody,
      });
      const fullBody: BodyProfile = { ...initialBody, kisiyeBakisOzeti: overview };
      await saveBodyProfileToCloud(fullBody, currentUser.uid);

      const { cloudResult, sparkPlan } = await saveCurrentDay(
        currentUser.uid,
        data.yas,
        data.ad,
        fullBody,
      );
      setProfile({
        ad: data.ad,
        yas: data.yas,
        cinsiyet: data.cinsiyet,
        admin: false,
        streak: {
          güncel: calculateLocalStreak(
            savedDayKeys.includes(todayKey) ? savedDayKeys : [...savedDayKeys, todayKey],
            todayKey,
          ),
          enUzun: 0,
          sonKayitGunu: todayKey,
        },
      });
      if (cloudResult) {
        setTodayPlan({
          gunKey: cloudResult.gunKey,
          yarinGun: getNextDayKey(cloudResult.gunKey),
          plan: cloudResult.plan,
          kaynak: cloudResult.planKaynak,
          durum: 'hazir',
        });
        setNewBadges(cloudResult.yeniRozetler);
      } else {
        setTodayPlan(sparkPlan);
        setNewBadges([]);
      }
      setRegisterOpen(false);
      setOnboardingModal({
        name: data.ad,
        bodyProfile: fullBody,
        overview,
      });
      setNotice(`Hoş geldin, ${data.ad}! VKİ özetin ve günlük hedefin hazır. 🐝`);
    } catch (error) {
      setRegisterError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarSelected(file: File) {
    if (!user || user.isAnonymous || !storage || sparkDemoMode) {
      setAvatarError('Profil fotoğrafı yüklemek için giriş yapmalısın.');
      return;
    }

    setAvatarUploading(true);
    setAvatarError('');
    try {
      const compressed = await compressPhoto(file, 512);
      await uploadBytes(ref(storage, `users/${user.uid}/avatar.jpg`), compressed, {
        contentType: 'image/jpeg',
      });
      setAvatarPhoto(compressed);
      setNotice('Profil fotoğrafın güncellendi. 🐝');
    } catch (error) {
      setAvatarError(`Profil fotoğrafı yüklenemedi: ${getErrorMessage(error)}`);
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleLogout() {
    if (!auth) {
      setNotice('Oturum kapatılamadı. Firebase bağlantısını kontrol et.');
      return;
    }
    try {
      anonymousSignInStarted.current = false;
      await signOut(auth);
      setNotice('Oturum kapatıldı. Yeni anonim oturumun hazır.');
    } catch (error) {
      setNotice(`Oturum kapatılamadı: ${getErrorMessage(error)}`);
    }
  }

  const dateLabel = new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const activeBodyProfile = bodyProfile ?? DEFAULT_BODY_PROFILE;
  const combinedDailyScore = calculateCombinedDailyScore({
    habits: todayData,
    log: nutritionLog,
    calorieGoal: activeBodyProfile.gunlukKaloriHedefi,
    proteinGoal: activeBodyProfile.makroHedefleri.protein,
  });
  const sparkBadges = buildSparkBadges({
    todayKey,
    streak: currentStreak,
    habits: todayData,
    nutrition: nutritionLog,
    bodyProfile: activeBodyProfile,
    savedCount: savedDayKeys.length,
  });

  if (!authReady && !authError) {
    return (
      <main className="loading-screen">
        <HabitHiveLogo size="lg" animateIntro alt="HabitHive yükleniyor" />
        <p>Kovanın hazırlanıyor…</p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => {
          event.preventDefault();
          setActiveTab('today');
          triggerLogoPulse('score');
        }}>
          <HabitHiveLogo size="sm" animateIntro={false} pulseEvent={logoPulse} alt="" />
          <span>Habit<span className="brand-accent">Hive</span></span>
        </a>
        <div className="topbar-actions">
          <span className="streak-pill" title="Günlük serin">
            <span aria-hidden="true">🔥</span> {currentStreak} gün
          </span>
          <button
            className="top-avatar-button"
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Profili aç"
            title="Profil"
          >
            <ProfileAvatar imageUrl={avatarUrl} name={profile?.ad ?? ''} compact />
          </button>
        </div>
      </header>

      <main className="main-content">
        {previewMode && (
          <div className="connection-banner connection-banner--preview" role="status">
            Önizleme APK’sı · veriler kaydedilmez
          </div>
        )}
        {sparkDemoMode && !previewMode && (
          <div className="connection-banner connection-banner--preview" role="status">
            {getActiveGeminiKeyCount() > 0
              ? `Gemini AI (${getActiveGeminiKeyCount()} anahtar) + Firebase Spark + n8n aktif.`
              : 'Ücretsiz Firebase Spark · Profil sekmesinden Gemini API anahtarlarını ekleyerek AI analizini açabilirsin.'}
          </div>
        )}
        {authError && (
          <div className="connection-banner" role="alert">
            <span>{authError}</span>
            <button type="button" onClick={() => window.location.reload()}>Yenile</button>
          </div>
        )}

        {activeTab === 'today' ? (
          <>
            <section className="welcome-panel">
              <div className="welcome-copy">
                <p className="eyebrow">{dateLabel}</p>
                <h1>{profile?.ad ? `Merhaba, ${profile.ad}!` : 'Selam, arı dostum!'}</h1>
                <p>
                  {bodyProfile
                    ? `VKİ ${bodyProfile.vki} (${bodyProfile.vkiKategori}) · Hedef ${bodyProfile.gunlukKaloriHedefi.toLocaleString('tr-TR')} kcal`
                    : 'Kalori, makro ve günlük alışkanlıklarını tek ekranda takip et.'}
                </p>
              </div>
              <div className="welcome-art" aria-hidden="true">
                <span className="sun-orbit" />
                <HabitHiveLogo size="md" animateIntro pulseEvent={logoPulse} alt="" />
              </div>
            </section>

            <NutritionDiary
              bodyProfile={activeBodyProfile}
              habits={todayData}
              nutrition={nutritionLog}
              stepIncrement={counterSettings.adim}
              onOpenFoodLogger={(meal, initialTab = 'ai') =>
                setFoodLogger({ open: true, meal, tab: initialTab })
              }
              onRemoveFood={handleRemoveFoodEntry}
              onAddExercise={handleAddExerciseEntry}
              onRemoveExercise={handleRemoveExerciseEntry}
              onChangeSteps={(dir) => changeValue('adim', dir)}
              onSetWater={(glasses) => {
                const nextGlasses = Math.min(MAX_DAILY_VALUES.su, Math.max(0, glasses));
                if (nextGlasses > todayData.su) {
                  triggerLogoPulse('water');
                }
                setTodayData((curr) => ({
                  ...curr,
                  su: nextGlasses,
                }));
              }}
              onChangeVeggie={(delta) => {
                if (delta > 0) {
                  triggerLogoPulse('food');
                }
                persistNutritionLog({
                  ...nutritionLog,
                  sebzePorsiyon: Math.min(20, Math.max(0, nutritionLog.sebzePorsiyon + delta)),
                });
              }}
              onChangeFruit={(delta) => {
                if (delta > 0) {
                  triggerLogoPulse('food');
                }
                persistNutritionLog({
                  ...nutritionLog,
                  meyvePorsiyon: Math.min(20, Math.max(0, nutritionLog.meyvePorsiyon + delta)),
                });
              }}
              onUpdateWeight={(kg) => {
                persistNutritionLog({ ...nutritionLog, kiloKg: kg });
                if (bodyProfile) {
                  void saveBodyProfileToCloud(
                    buildBodyProfile({
                      age: profile?.yas || 26,
                      gender: profile?.cinsiyet ?? 'belirtmek istemiyorum',
                      heightCm: bodyProfile.boyCm,
                      weightKg: kg,
                      targetWeightKg: bodyProfile.hedefKiloKg,
                      goalType: bodyProfile.hedefTipi,
                      weeklyPaceKg: bodyProfile.haftalikHizKg,
                      activityLevel: bodyProfile.aktiviteDuzeyi,
                      macroRatios: bodyProfile.makroOranlari,
                      overview: bodyProfile.kisiyeBakisOzeti,
                    }),
                  );
                }
              }}
            />

            <section className="daily-section" aria-labelledby="daily-title">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">HABITHIVE SKORU</p>
                  <h2 id="daily-title">Günlük Denge & Kayıt</h2>
                </div>
                <span className="date-chip">📍 {timeZone}</span>
              </div>

              <section className="daily-score-card" aria-label="Günlük skor">
                <div className="daily-score-card__heading">
                  <div>
                    <p className="eyebrow">BUGÜNÜN İLERLEMESİ</p>
                    <h3>Birleşik Yaşam Skoru</h3>
                  </div>
                  <strong>{combinedDailyScore}<span>/100</span></strong>
                </div>
                <div
                  className="daily-score-meter"
                  role="progressbar"
                  aria-label="Günlük hedeflerin tamamlanma skoru"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={combinedDailyScore}
                >
                  <span style={{ width: `${combinedDailyScore}%` }} />
                </div>
                <p>Kalori dengesi, protein, sebze/meyve, adım ve su hedeflerinin ortak skoru.</p>
              </section>

              <ScreenTimeCard
                minutes={screenTimeMinutes}
                supported={supportsDeviceScreenTime}
                consented={screenTimeConsent}
                permissionGranted={screenTimePermissionGranted}
                busy={screenTimeBusy}
                error={screenTimeError}
                onOpenSettings={() => setActiveTab('profile')}
                onRequestPermission={() => void enableScreenTimeTracking()}
              />

              <div className="save-row">
                <p><span aria-hidden="true">🌱</span> Günü kaydettiğinde AI özetin ve yarının planı efektli pop-up ile açılır.</p>
                <button className="primary-button save-button" disabled={saving || !authReady} onClick={() => void handleSaveDay()} type="button">
                  {saving ? 'Analiz ediliyor…' : 'Günü kaydet'}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </section>

            <section className="streak-card">
              <div className="streak-emoji" aria-hidden="true">🌼</div>
              <div>
                <p className="eyebrow">SANA ÖZEL</p>
                <h2>{currentStreak > 0 ? `${currentStreak} günlük serin` : 'İlk günün bugün olabilir'}</h2>
                <p>{currentStreak > 0 ? 'Düzenli adımların için kendinle gurur duy.' : 'Bugününü kaydet, kendi ritmini oluşturmaya başla.'}</p>
              </div>
              <span className="streak-decoration" aria-hidden="true">✦</span>
              <button className="streak-calendar-button" onClick={() => setStreakCalendarOpen(true)} type="button">
                Takvimi aç · {repairBeeCount}/2 mühendis arı
              </button>
            </section>
            {todayPlan && (
              <Suspense fallback={<div className="feature-note">Yarının planı açılıyor…</div>}>
                <WeekTwo view="plan" storedPlan={todayPlan} />
              </Suspense>
            )}
          </>
        ) : activeTab === 'profile' ? (
          <ProfilePage
            user={user}
            profile={profile}
            bodyProfile={bodyProfile}
            theme={theme}
            avatarUrl={avatarUrl}
            avatarError={avatarError}
            avatarUploading={avatarUploading}
            todayData={todayData}
            previewMode={previewMode}
            storageAvailable={Boolean(storage) && !sparkDemoMode}
            sparkDemoMode={sparkDemoMode}
            counterSettings={counterSettings}
            screenTimeConsent={screenTimeConsent}
            screenTimePermissionGranted={screenTimePermissionGranted}
            screenTimeBusy={screenTimeBusy}
            screenTimeError={screenTimeError}
            onThemeChange={setTheme}
            onCounterSettingChange={updateCounterSetting}
            onEnableScreenTime={() => void enableScreenTimeTracking()}
            onDisableScreenTime={() => void disableScreenTimeTracking()}
            onSaveBodyProfile={(next) => saveBodyProfileToCloud(next)}
            onGeminiKeysUpdated={() => setGeminiRefreshTick((t) => t + 1)}
            onRegister={() => {
              setRegisterError('');
              setRegisterOpen(true);
            }}
            onOpenTwin={() => setActiveTab('whatif')}
            widgetBadgeEarned={widgetBadgeEarned}
            onWidgetAdded={() => {
              window.localStorage.setItem('habithive-widget-badge', 'earned');
              setWidgetBadgeEarned(true);
              setNotice('Widget rozetin kazanıldı! Ana ekranın artık HabitHive’a bağlı.');
            }}
            onAvatarSelected={(file) => void handleAvatarSelected(file)}
            onLogout={() => void handleLogout()}
          />
        ) : activeTab === 'whatif' ? (
          previewMode ? (
            <SoonPage activeTab="whatif" onBack={() => setActiveTab('today')} />
          ) : sparkDemoMode && (!user || user.isAnonymous) ? (
            <ProgressTwin
              bodyProfile={activeBodyProfile}
              nutrition={nutritionLog}
              steps={todayData.adim}
              history={dayHistory}
              onUpdateMacroRatios={(ratios) => {
                void saveBodyProfileToCloud({
                  ...activeBodyProfile,
                  makroOranlari: ratios,
                  makroHedefleri: calculateMacroTargets(
                    activeBodyProfile.gunlukKaloriHedefi,
                    ratios,
                  ),
                });
              }}
            />
          ) : !user || user.isAnonymous ? (
            <section className="what-if-page">
              <div className="what-if-card">
                <p className="eyebrow">HONEYTWIN</p>
                <h1>E-posta hesabınla devam et</h1>
                <p className="what-if-disclaimer">
                  Senaryoları güvenli biçimde hesabına kaydetmek için önce e-posta hesabı oluşturmalısın.
                </p>
                <button className="primary-button" onClick={() => setActiveTab('profile')} type="button">
                  Profili aç
                </button>
              </div>
            </section>
          ) : (
            <Suspense fallback={<div className="feature-note">What If? açılıyor…</div>}>
              <HoneyTwin
                todayKey={todayKey}
                user={user}
                history={dayHistory}
                sparkDemoMode={sparkDemoMode}
              />
            </Suspense>
          )
        ) : activeTab === 'badges' ? (
          <Suspense fallback={<div className="feature-note">Rozetlerin açılıyor…</div>}>
            <WeekTwo
              view="badges"
              badges={sparkDemoMode ? sparkBadges : badges}
              currentDayKey={todayKey}
              newlyEarned={newBadges}
            />
          </Suspense>
        ) : activeTab === 'hive' || activeTab === 'buzz' ? (
          sparkDemoMode ? (
            <SparkCommunity
              mode={activeTab}
              user={user}
              profile={profile}
              bodyProfile={bodyProfile}
              habits={todayData}
              nutrition={nutritionLog}
              streakDays={currentStreak}
              db={db}
              onNotice={(message) => {
                triggerLogoPulse('hive');
                setNotice(message);
              }}
              onSwitchMode={(nextMode) => setActiveTab(nextMode)}
            />
          ) : (
            <Suspense fallback={<div className="feature-note">Kovan hazırlanıyor…</div>}>
              <WeekTwo
                view="hive"
                mode={activeTab}
                user={user}
                profile={profile}
                db={db}
                storage={storage}
                previewMode={previewMode}
                onNotice={(message) => {
                  triggerLogoPulse('hive');
                  setNotice(message);
                }}
                onOpenHive={() => setActiveTab('hive')}
              />
            </Suspense>
          )
        ) : (
          <Suspense fallback={<div className="feature-note">Egzersiz ekranı yükleniyor…</div>}>
            <LiveWorkoutCenter
              userAge={profile?.yas ?? null}
              onSessionComplete={async (session) => {
                triggerLogoPulse('workout');
                if (user && db) {
                  try {
                    await logWorkoutSession(db, user.uid, session);
                    setNotice(`${session.exerciseName} tamamlandı! ${session.completedRepetitions} tekrar. Kaydedildi.`);
                  } catch (error) {
                    console.error('Antrenman kaydedilemedi:', error);
                    setNotice(`${session.exerciseName} tamamlandı! ${session.completedRepetitions} tekrar.`);
                  }
                } else {
                  setNotice(`${session.exerciseName} tamamlandı! ${session.completedRepetitions} tekrar.`);
                }
              }}
            />
          </Suspense>
        )}
      </main>

      <nav className="bottom-nav bottom-nav--lifesum" aria-label="Ana menü">
        {tabs.slice(0, 3).map((tab) => (
          <button
            aria-current={activeTab === tab.key ? 'page' : undefined}
            className={`nav-item${activeTab === tab.key ? ' is-active' : ''}`}
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            type="button"
          >
            <span className="nav-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}

        <button
          className="nav-fab"
          type="button"
          aria-label="Hızlı yemek veya takip ekle"
          onClick={() => setQuickSheetOpen(true)}
        >
          +
        </button>

        {tabs.slice(3).map((tab) => (
          <button
            aria-current={activeTab === tab.key ? 'page' : undefined}
            className={`nav-item${activeTab === tab.key ? ' is-active' : ''}`}
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            type="button"
          >
            <span className="nav-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {notice && <div className="toast" role="status">{notice}</div>}
      {registerOpen && (
        <RegistrationDialog
          busy={saving}
          error={registerError}
          requireCredentials={Boolean(!user || user.isAnonymous)}
          sparkDemoMode={sparkDemoMode}
          onClose={() => {
            if (!saving) {
              setRegisterOpen(false);
            }
          }}
          onSubmit={handleRegistration}
        />
      )}
      {foodLogger.open && (
        <FoodLoggerModal
          initialMeal={foodLogger.meal}
          initialTab={foodLogger.tab}
          onClose={() => setFoodLogger((curr) => ({ ...curr, open: false }))}
          onAddFood={handleAddFoodEntry}
          onOpenGeminiSettings={() => setActiveTab('profile')}
        />
      )}
      {quickSheetOpen && (
        <QuickActionSheet
          onClose={() => setQuickSheetOpen(false)}
          onSelectMeal={(meal) => setFoodLogger({ open: true, meal, tab: 'ai' })}
          onOpenBarcode={() => setFoodLogger({ open: true, meal: 'atistirmalik', tab: 'barcode' })}
          onQuickWater={() => {
            triggerLogoPulse('water');
            setTodayData((curr) => ({
              ...curr,
              su: Math.min(MAX_DAILY_VALUES.su, curr.su + 1),
            }));
            setNotice('+1 bardak su eklendi 💧');
          }}
        />
      )}
      {onboardingModal && (
        <OnboardingOverviewModal
          name={onboardingModal.name}
          bodyProfile={onboardingModal.bodyProfile}
          overview={onboardingModal.overview}
          onClose={() => setOnboardingModal(null)}
        />
      )}
      {summaryModal && (
        <DailySummaryModal
          summary={summaryModal}
          streakDays={currentStreak}
          onClose={() => setSummaryModal(null)}
        />
      )}
      {streakCalendarOpen && (
        <StreakCalendarDialog
          month={calendarMonth}
          savedDayKeys={effectiveSavedDayKeys}
          repairBeeCount={repairBeeCount}
          onRepairDay={(dayKey) => {
            if (repairBeeCount <= 0 || repairedDayKeys.includes(dayKey) || dayKey >= todayKey) {
              setNotice('Bu gün onarılamadı veya mühendis arı kalmadı.');
              return;
            }
            const nextRepaired = [...repairedDayKeys, dayKey];
            const nextUsed = repairBeesUsed + 1;
            setRepairedDayKeys(nextRepaired);
            setRepairBeesUsed(nextUsed);
            window.localStorage.setItem('habithive-repaired-days', JSON.stringify(nextRepaired));
            window.localStorage.setItem('habithive-repair-bees-used', String(nextUsed));
            setNotice(`${dayKey} günü mühendis arı ile onarıldı.`);
          }}
          onMonthChange={setCalendarMonth}
          onClose={() => setStreakCalendarOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
