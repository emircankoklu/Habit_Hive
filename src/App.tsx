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
  BadgeProgress,
  CompleteProfileInput,
  DailyData,
  Gender,
  ProfileData,
  SaveDayResult,
  StoredPlan,
} from './contracts';
import { completeProfile, saveDay } from './cloudFunctions';
import { compressPhoto, MAX_IMAGE_BYTES } from './image';
import {
  fetchOrCreateSparkPlan,
  isClientN8nConfigured,
  loadCachedSparkPlan,
} from './n8nPlan';

const WeekTwo = lazy(() => import('./WeekTwo'));
const HoneyTwin = lazy(() => import('./HoneyTwin'));

type TabKey = 'today' | 'hive' | 'whatif' | 'buzz' | 'badges' | 'practice' | 'profile';
type Theme = 'light' | 'dark';
type CounterKey = keyof DailyData;
type CounterSettings = Record<CounterKey, number>;

const EMPTY_DAY: DailyData = { adim: 0, su: 0, ogun: 0 };
const GOALS: DailyData = { adim: 8_000, su: 8, ogun: 3 };
const MAX_DAILY_MEALS = 6;
const MAX_DAILY_VALUES: DailyData = { adim: 100_000, su: 30, ogun: MAX_DAILY_MEALS };
const DEFAULT_COUNTER_SETTINGS: CounterSettings = { adim: 1_000, su: 1, ogun: 1 };
const COUNTER_SETTINGS_STORAGE_KEY = 'habithive-counter-step-';
const SCREEN_TIME_CONSENT_KEY_PREFIX = 'habithive-screen-time-consent-';

function calculateDailyScore(data: DailyData): number {
  const stepProgress = Math.min(Math.max(data.adim, 0), GOALS.adim) / GOALS.adim;
  const waterProgress = Math.min(Math.max(data.su, 0), GOALS.su) / GOALS.su;
  const mealProgress = Math.min(Math.max(data.ogun, 0), GOALS.ogun) / GOALS.ogun;
  return Math.round(((stepProgress + waterProgress + mealProgress) / 3) * 100);
}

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
  { key: 'today', label: 'Bugün', icon: '☀️' },
  { key: 'hive', label: 'Kovan', icon: '🐝' },
  { key: 'whatif', label: 'İkiz', icon: '🍯' },
  { key: 'buzz', label: 'Vızıltı', icon: '💬' },
  { key: 'badges', label: 'Rozetler', icon: '🏅' },
  { key: 'practice', label: 'Alıştırma', icon: '🧩' },
  { key: 'profile', label: 'Profil', icon: '👤' },
];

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
  onRegister,
  onAvatarSelected,
  onLogout,
}: {
  user: User | null;
  profile: ProfileData | null;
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
  onRegister: () => void;
  onAvatarSelected: (file: File) => void;
  onLogout: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [screenTimeDisclosureAccepted, setScreenTimeDisclosureAccepted] = useState(screenTimeConsent);
  const hasAccount = Boolean(user && !user.isAnonymous);
  const canUploadAvatar = Boolean(
    user && !user.isAnonymous && storageAvailable && !isPreview && !isSparkDemo,
  );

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

function filledCells(value: number, target: number): number {
  return Math.min(4, Math.floor((value / target) * 4));
}

function Honeycomb({ value, target, label }: { value: number; target: number; label: string }) {
  const filled = filledCells(value, target);
  return (
    <div className="honeycomb" role="img" aria-label={`${label}: dört petek hücresinden ${filled} tanesi dolu`}>
      {Array.from({ length: 4 }, (_, index) => (
        <span
          className={`hex-cell${index < filled ? ' is-filled' : ''}`}
          key={`${label}-${index}`}
        />
      ))}
    </div>
  );
}

function AnimatedBee() {
  return (
    <span className="metric-mascot" aria-hidden="true">
      <span className="metric-mascot__orbit" />
      <svg className="metric-mascot__bee" viewBox="0 0 48 48" focusable="false">
        <ellipse className="metric-mascot__wing metric-mascot__wing--left" cx="19" cy="15" rx="6" ry="9" />
        <ellipse className="metric-mascot__wing metric-mascot__wing--right" cx="29" cy="14" rx="6" ry="9" />
        <path d="M18 31 14 36m12-5 2 6" fill="none" stroke="#704716" strokeLinecap="round" strokeWidth="2" />
        <ellipse cx="22" cy="26" rx="12" ry="8" fill="#f7c64e" />
        <path d="M19 19v14m7-14v14" fill="none" stroke="#704716" strokeLinecap="round" strokeWidth="4" />
        <circle cx="34" cy="26" r="7" fill="#f7c64e" />
        <circle cx="36" cy="24.5" r="1" fill="#173a35" />
        <path d="M39 28c1.5 1 2.7.5 3.3-.7M31 19c.5-3 2-4.8 4-5" fill="none" stroke="#704716" strokeLinecap="round" strokeWidth="1.5" />
        <circle cx="38" cy="29" r="1.4" fill="#f18f7e" />
      </svg>
      <span className="metric-mascot__spark metric-mascot__spark--one">✦</span>
      <span className="metric-mascot__spark metric-mascot__spark--two">·</span>
    </span>
  );
}

function ProgressCard({
  iconImage,
  label,
  value,
  target,
  unit,
  maxValue,
  increment,
  onDecrease,
  onIncrease,
}: {
  iconImage: string;
  label: string;
  value: number;
  target: number;
  unit: string;
  maxValue: number;
  increment: number;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  const complete = value >= target;
  const atMaximum = value >= maxValue;
  const [interactionKey, setInteractionKey] = useState(0);
  const [mascotKey, setMascotKey] = useState(0);

  function increaseValue() {
    if (atMaximum) {
      return;
    }
    onIncrease();
    setInteractionKey((key) => key + 1);
    setMascotKey((key) => key + 1);
  }

  function decreaseValue() {
    onDecrease();
    setInteractionKey((key) => key + 1);
    setMascotKey((key) => key + 1);
  }

  return (
    <article className="progress-card">
      <div className="progress-heading">
        <span className="metric-icon" aria-hidden="true">
          <img src={iconImage} alt="" />
        </span>
        <div>
          <h3>{label}</h3>
          <p>
            {`Hedef: ${target.toLocaleString('tr-TR')} ${unit} · Üst sınır: ${maxValue.toLocaleString('tr-TR')} ${unit}`}
          </p>
        </div>
        <AnimatedBee key={mascotKey} />
        <span className={`goal-status${complete ? ' is-complete' : ''}`}>
          {complete ? 'Tamam' : `${Math.min(100, Math.round((value / target) * 100))}%`}
        </span>
      </div>
      <Honeycomb value={value} target={target} label={label} />
      <div className="progress-controls">
        <button
          className="step-button step-button--minus"
          type="button"
          onClick={decreaseValue}
          disabled={value <= 0}
          aria-label={value <= 0 ? `${label} sıfırda` : `${label} azalt (${increment.toLocaleString('tr-TR')} ${unit})`}
        >
          <span aria-hidden="true">−</span>
        </button>
        <div className="metric-value" aria-live="polite">
          <strong className="metric-count" key={interactionKey}>{value.toLocaleString('tr-TR')}</strong>
          <span>{unit}</span>
        </div>
        <button
          className="step-button step-button--plus"
          type="button"
          onClick={increaseValue}
          disabled={atMaximum}
          aria-label={atMaximum
            ? `${label} günlük üst sınırına ulaştı`
            : `${label} artır (${increment.toLocaleString('tr-TR')} ${unit})`}
          title={atMaximum ? `Günlük üst sınır: ${maxValue} ${unit}` : undefined}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
    </article>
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
  onSubmit: (data: CompleteProfileInput & { email: string; password: string }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('belirtmek istemiyorum');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedAge = Number(age);
    if (!name.trim() || parsedAge < 10 || parsedAge > 120 || !Number.isInteger(parsedAge)) {
      setFormError('Adını yaz ve yaşını 10 ile 120 arasında gir.');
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
        <p className="eyebrow">GÜNÜN SANA AİT KALSIN</p>
        <h2 id="registration-title">Kovanına hoş geldin</h2>
        <p className="dialog-intro">Günlük ilerlemeni saklamak için hesabını oluştur. Bugünkü verilerin hesabına taşınacak.</p>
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
              Yaş ve cinsiyet bilgilerim yalnızca spor ve beslenme önerilerini uygun hâle getirmek için kullanılacaktır.
              {isSparkDemo && !isClientN8nConfigured
                ? ' Ücretsiz demo sürümünde bilgilerim n8n hizmetine gönderilmez.'
                : ' Günü kaydettiğimde yaşım, günlük takip değerlerim ve son üç günün kısa özeti günlük skoru hesaplamak ve yarının planını hazırlamak için HabitHive tarafından yapılandırılan n8n hizmetine gönderilebilir.'}
            </span>
          </label>
          {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
          <button className="primary-button form-submit" disabled={busy || !consent} type="submit">
            {busy ? 'Hesabın hazırlanıyor…' : 'Onayla ve günü kaydet'}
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
  const [todayData, setTodayData] = useState<DailyData>(EMPTY_DAY);
  const [savedDayKeys, setSavedDayKeys] = useState<string[]>([]);
  const [todayPlan, setTodayPlan] = useState<StoredPlan | null>(null);
  const [badges, setBadges] = useState<BadgeProgress[]>([]);
  const [newBadges, setNewBadges] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [registerOpen, setRegisterOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [avatarPhoto, setAvatarPhoto] = useState<Blob | null>(null);
  const [avatarError, setAvatarError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [notice, setNotice] = useState('');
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
  const avatarUrl = useObjectUrl(avatarPhoto);
  const anonymousSignInStarted = useRef(false);
  const screenTimeRefreshInFlight = useRef(false);
  const lastScreenTimeSync = useRef<{ uid: string; dayKey: string; minutes: number } | null>(null);
  const timeZone = useMemo(getTimeZone, []);
  const [todayKey, setTodayKey] = useState(() => getLocalDayKey(new Date(), timeZone));
  const currentStreak = sparkDemoMode
    ? calculateLocalStreak(savedDayKeys, todayKey)
    : profile?.streak.güncel ?? 0;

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
      return;
    }
    setSavedDayKeys([]);
    return onSnapshot(
      collection(db, 'users', user.uid, 'days'),
      (snapshot) => {
        setSavedDayKeys(
          snapshot.docs
            .filter((day) => day.data().kaydedildi === true)
            .map((day) => day.id),
        );
      },
      (error) => setNotice(getErrorMessage(error)),
    );
  }, [authReady, user]);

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

  function changeValue(key: CounterKey, direction: 1 | -1) {
    const amount = counterSettings[key] * direction;
    setTodayData((current) => ({
      ...current,
      [key]: Math.min(MAX_DAILY_VALUES[key], Math.max(0, current[key] + amount)),
    }));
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

  async function saveCurrentDay(
    uidOverride?: string,
    ageOverride?: number,
  ): Promise<{ cloudResult: SaveDayResult | null; sparkPlan: StoredPlan | null }> {
    const normalizedDay: DailyData = {
      adim: Math.min(MAX_DAILY_VALUES.adim, Math.max(0, Math.trunc(todayData.adim))),
      su: Math.min(MAX_DAILY_VALUES.su, Math.max(0, Math.trunc(todayData.su))),
      ogun: Math.min(MAX_DAILY_VALUES.ogun, Math.max(0, Math.trunc(todayData.ogun))),
    };
    if (sparkDemoMode) {
      const targetUid = uidOverride ?? user?.uid;
      if (!db || !targetUid) {
        throw new Error('Oturum veya Firestore bağlantısı hazır değil.');
      }
      const dailyScore = calculateDailyScore(normalizedDay);
      await setDoc(doc(db, 'users', targetUid, 'days', todayKey), {
        ...normalizedDay,
        skor: dailyScore,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: timeZone,
      });
      setSavedDayKeys((current) =>
        current.includes(todayKey) ? current : [...current, todayKey],
      );
      const sparkPlan = await fetchOrCreateSparkPlan({
        uid: targetUid,
        dayKey: todayKey,
        age: ageOverride ?? profile?.yas ?? 25,
        today: normalizedDay,
        goals: GOALS,
        score: dailyScore,
      });
      return { cloudResult: null, sparkPlan };
    }
    const cloudResult = await saveDay({ ...normalizedDay, zamanDilimi: timeZone });
    return { cloudResult, sparkPlan: null };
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
      const { cloudResult, sparkPlan } = await saveCurrentDay();
      if (cloudResult) {
        setTodayPlan({
          gunKey: cloudResult.gunKey,
          yarinGun: getNextDayKey(cloudResult.gunKey),
          plan: cloudResult.plan,
          kaynak: cloudResult.planKaynak,
          durum: 'hazir',
        });
        setNewBadges(cloudResult.yeniRozetler);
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
        setNotice(
          sparkPlan?.kaynak === 'n8n'
            ? `Günün kaydedildi ve n8n planın hazır! Serin ${streak} gün oldu. 🌼`
            : `Günün hesabına kaydedildi! Serin ${streak} gün oldu. 🌼`,
        );
      }
    } catch (error) {
      setNotice(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleRegistration(
    data: CompleteProfileInput & { email: string; password: string },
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
      const { cloudResult, sparkPlan } = await saveCurrentDay(currentUser.uid, data.yas);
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
      setNotice(
        cloudResult
          ? cloudResult.yeniRozetler.length > 0
            ? `Hoş geldin, ${data.ad}! Yeni rozet: ${cloudResult.yeniRozetler.join(', ')} 🎉`
            : `Hoş geldin, ${data.ad}! Bugünün kaydedildi. 🐝`
          : sparkPlan?.kaynak === 'n8n'
            ? `Hoş geldin, ${data.ad}! Profilin, bugünün ve n8n planın kaydedildi. 🐝`
            : `Hoş geldin, ${data.ad}! Profilin ve bugünün kaydedildi. 🐝`,
      );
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

  if (!authReady && !authError) {
    return (
      <main className="loading-screen">
        <img src="/icons/hive.svg" alt="" />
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
        }}>
          <img src="/icons/hive.svg" alt="" />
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
            {isClientN8nConfigured
              ? 'Ücretsiz Firebase Spark + n8n Cloud · profil, günlük kayıtlar ve yarın planı aktif.'
              : 'Ücretsiz demo · profil ve günlük kayıtlar hesabına kaydedilir. Sunucu ve fotoğraf özellikleri şimdilik kapalı.'}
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
                <p>Bugün kendin için attığın her küçük adım değerli.</p>
              </div>
              <div className="welcome-art" aria-hidden="true">
                <span className="sun-orbit" />
                <span className="welcome-bee">🐝</span>
                <span className="welcome-flower">✿</span>
              </div>
            </section>

            <section className="daily-section" aria-labelledby="daily-title">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">KÜÇÜK ADIMLAR, GÜZEL ALIŞKANLIKLAR</p>
                  <h2 id="daily-title">Bugün nasıl gidiyor?</h2>
                </div>
                <span className="date-chip">📍 {timeZone}</span>
              </div>

              <div className="progress-list">
                <ProgressCard
                  iconImage="/images/steps-shoe.jpeg"
                  label="Adım"
                  value={todayData.adim}
                  target={GOALS.adim}
                  unit="adım"
                  maxValue={MAX_DAILY_VALUES.adim}
                  increment={counterSettings.adim}
                  onDecrease={() => changeValue('adim', -1)}
                  onIncrease={() => changeValue('adim', 1)}
                />
                <ProgressCard
                  iconImage="/images/water-drop.jpeg"
                  label="Su"
                  value={todayData.su}
                  target={GOALS.su}
                  unit="bardak"
                  maxValue={MAX_DAILY_VALUES.su}
                  increment={counterSettings.su}
                  onDecrease={() => changeValue('su', -1)}
                  onIncrease={() => changeValue('su', 1)}
                />
                <ProgressCard
                  iconImage="/images/meal-flower.jpeg"
                  label="Öğün"
                  value={todayData.ogun}
                  target={GOALS.ogun}
                  unit="öğün"
                  maxValue={MAX_DAILY_VALUES.ogun}
                  increment={counterSettings.ogun}
                  onDecrease={() => changeValue('ogun', -1)}
                  onIncrease={() => changeValue('ogun', 1)}
                />
              </div>

              <section className="daily-score-card" aria-label="Günlük skor">
                <div className="daily-score-card__heading">
                  <div>
                    <p className="eyebrow">BUGÜNÜN İLERLEMESİ</p>
                    <h3>Günlük skor</h3>
                  </div>
                  <strong>{calculateDailyScore(todayData)}<span>/100</span></strong>
                </div>
                <div
                  className="daily-score-meter"
                  role="progressbar"
                  aria-label="Günlük hedeflerin tamamlanma skoru"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={calculateDailyScore(todayData)}
                >
                  <span style={{ width: `${calculateDailyScore(todayData)}%` }} />
                </div>
                <p>Adım, su ve öğün hedeflerinin eşit ağırlıklı ortalaması.</p>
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
                <p><span aria-hidden="true">🌱</span> Kendi ritminde ilerle. Her gün yeni bir başlangıç.</p>
                <button className="primary-button save-button" disabled={saving || !authReady} onClick={() => void handleSaveDay()} type="button">
                  {saving ? 'Kaydediliyor…' : 'Günü kaydet'}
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
            onRegister={() => {
              setRegisterError('');
              setRegisterOpen(true);
            }}
            onAvatarSelected={(file) => void handleAvatarSelected(file)}
            onLogout={() => void handleLogout()}
          />
        ) : activeTab === 'whatif' ? (
          previewMode || sparkDemoMode ? (
            <section className="what-if-page">
              <div className="week-two-hero">
                <span className="week-two-hero__icon" aria-hidden="true">🐝</span>
                <div>
                  <p className="eyebrow">HONEYTWIN</p>
                  <h1>Alışkanlık ikizin</h1>
                  <p>HoneyTwin için Firebase Cloud Functions etkin olmalı.</p>
                </div>
              </div>
            </section>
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
              <HoneyTwin todayKey={todayKey} user={user} />
            </Suspense>
          )
        ) : sparkDemoMode ? (
          <SoonPage activeTab={activeTab} onBack={() => setActiveTab('today')} sparkDemoMode />
        ) : activeTab === 'badges' ? (
          <Suspense fallback={<div className="feature-note">Rozetlerin açılıyor…</div>}>
            <WeekTwo
              view="badges"
              badges={badges}
              currentDayKey={todayKey}
              newlyEarned={newBadges}
            />
          </Suspense>
        ) : activeTab === 'hive' || activeTab === 'buzz' ? (
          <Suspense fallback={<div className="feature-note">Kovan hazırlanıyor…</div>}>
            <WeekTwo
              view="hive"
              mode={activeTab}
              user={user}
              profile={profile}
              db={db}
              storage={storage}
              previewMode={previewMode}
              onNotice={setNotice}
              onOpenHive={() => setActiveTab('hive')}
            />
          </Suspense>
        ) : (
          <SoonPage activeTab="practice" onBack={() => setActiveTab('today')} />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Ana menü">
        {tabs.map((tab) => (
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
    </div>
  );
}

export default App;
