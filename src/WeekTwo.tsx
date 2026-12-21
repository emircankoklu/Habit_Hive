import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getBytes, ref, uploadBytes, type FirebaseStorage } from 'firebase/storage';
import {
  createHive,
  deleteHive,
  deleteHiveMessage,
  getHiveDetails,
  joinHive,
  leaveHive,
  updateHiveMinimum,
} from './cloudFunctions';
import { compressPhoto, MAX_IMAGE_BYTES } from './image';
import type {
  BadgeProgress,
  HiveDetails,
  HiveMessage,
  HiveSummary,
  ProfileData,
  StoredPlan,
} from './contracts';

function getWeekStartKey(dayKey: string): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
}

function errorText(error: unknown): string {
  if (error instanceof FirebaseError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'İşlem tamamlanamadı. Lütfen yeniden dene.';
}

function ProgressHexagons({ value }: { value: number }) {
  return (
    <span className="member-hexagons" aria-label={`${value} / 4 petek hücresi dolu`}>
      {Array.from({ length: 4 }, (_, index) => (
        <span className={index < value ? 'is-filled' : ''} key={index} />
      ))}
    </span>
  );
}

export function TomorrowPlanCard({ storedPlan }: { storedPlan: StoredPlan | null }) {
  if (!storedPlan) {
    return null;
  }

  return (
    <section className="tomorrow-card" aria-labelledby="tomorrow-plan-title">
      <div className="week-two-heading">
        <div>
          <p className="eyebrow">KÜÇÜK ADIMLAR, GÜZEL ALIŞKANLIKLAR</p>
          <h2 id="tomorrow-plan-title">Yarının planı</h2>
        </div>
        <span className="plan-source">
          {storedPlan.durum === 'olusturuluyor'
            ? 'Plan hazırlanıyor…'
            : storedPlan.kaynak === 'n8n'
              ? 'n8n ile hazırlandı'
              : storedPlan.kaynak === 'gemini'
                ? 'Sana özel'
                : 'Hazır plan'}
        </span>
      </div>
      <p className="tomorrow-summary">{storedPlan.plan.ozet}</p>
      <div className="plan-columns">
        <div className="plan-group">
          <h3>Hareket</h3>
          {storedPlan.plan.yarinSpor.map((item) => (
            <article className="plan-item" key={`${item.ad}-${item.sure}`}>
              <strong>{item.ad}</strong>
              {item.sure && <span>{item.sure}</span>}
              <p>{item.aciklama}</p>
            </article>
          ))}
        </div>
        <div className="plan-group">
          <h3>Beslenme</h3>
          {storedPlan.plan.beslenme.map((item) => (
            <article className="plan-item" key={item.ad}>
              <strong>{item.ad}</strong>
              <p>{item.aciklama}</p>
            </article>
          ))}
        </div>
      </div>
      <div className="plan-footer">
        <p><strong>Su:</strong> {storedPlan.plan.suOnerisi}</p>
        <p><strong>Bir not:</strong> {storedPlan.plan.motivasyon}</p>
      </div>
      <p className="plan-warning">{storedPlan.plan.uyari}</p>
    </section>
  );
}

const badgeBlueprints = [
  {
    prefix: 'weekly-streak',
    period: 'haftalik' as const,
    title: 'Haftanın istikrarlısı',
    description: 'Pazartesiden pazara 7 gün üst üste kayıt yap.',
    target: 7,
  },
  {
    prefix: 'weekly-water',
    period: 'haftalik' as const,
    title: 'Su dostu',
    description: 'Bu hafta 5 gün su hedefini tamamla.',
    target: 5,
  },
  {
    prefix: 'weekly-steps',
    period: 'haftalik' as const,
    title: 'Adım adım',
    description: 'Bu hafta 5 gün adım hedefini tamamla.',
    target: 5,
  },
  {
    prefix: 'monthly-streak',
    period: 'aylik' as const,
    title: 'Bir ayın ritmi',
    description: '30 günlük seriye ulaş.',
    target: 30,
  },
  {
    prefix: 'monthly-full-hive',
    period: 'aylik' as const,
    title: 'Petek ustası',
    description: 'Bu ay 20 gün 12 petek hücresinin tamamını doldur.',
    target: 20,
  },
];

export function BadgesPage({
  badges,
  currentDayKey,
  newlyEarned,
}: {
  badges: BadgeProgress[];
  currentDayKey: string;
  newlyEarned: string[];
}) {
  const weekKey = getWeekStartKey(currentDayKey);
  const monthKey = currentDayKey.slice(0, 7);
  const visibleBadges = badgeBlueprints.map((blueprint) => {
    const periodKey = blueprint.period === 'haftalik' ? weekKey : monthKey;
    return (
      badges.find((badge) => badge.id === `${blueprint.prefix}_${periodKey}`) ?? {
        id: `${blueprint.prefix}_${periodKey}`,
        donem: blueprint.period,
        donemAnahtari: periodKey,
        ad: blueprint.title,
        aciklama: blueprint.description,
        ilerleme: 0,
        hedef: blueprint.target,
        kazanildi: false,
      }
    );
  });

  return (
    <section className="week-two-page badges-page">
      <div className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">🏅</span>
        <div>
          <p className="eyebrow">KÜÇÜK ADIMLARIN BİRİKİYOR</p>
          <h1>Rozetler</h1>
          <p>Her rozet kendi ritminde ilerlediğinin küçük bir hatırlatıcısı.</p>
        </div>
      </div>

      <div className="badge-period">
        <p className="eyebrow">BU HAFTANIN ROZETLERİ</p>
        <div className="badge-grid">
          {visibleBadges
            .filter((badge) => badge.donem === 'haftalik')
            .map((badge) => (
              <BadgeCard
                badge={badge}
                celebrated={newlyEarned.includes(badge.ad)}
                key={badge.id}
              />
            ))}
        </div>
      </div>

      <div className="badge-period">
        <p className="eyebrow">BU AYIN ROZETLERİ</p>
        <div className="badge-grid">
          {visibleBadges
            .filter((badge) => badge.donem === 'aylik')
            .map((badge) => (
              <BadgeCard
                badge={badge}
                celebrated={newlyEarned.includes(badge.ad)}
                key={badge.id}
              />
            ))}
        </div>
      </div>
    </section>
  );
}

function BadgeCard({
  badge,
  celebrated,
}: {
  badge: BadgeProgress;
  celebrated: boolean;
}) {
  const progress = Math.min(100, Math.round((badge.ilerleme / badge.hedef) * 100));
  return (
    <article
      className={`badge-card${badge.kazanildi ? ' is-earned' : ''}${celebrated ? ' is-new' : ''}`}
      aria-label={`${badge.ad}: ${badge.ilerleme} / ${badge.hedef}${badge.kazanildi ? ', kazanıldı' : ', kilitli'}`}
    >
      <div className="badge-card__top">
        <span className="badge-emblem" aria-hidden="true">{badge.kazanildi ? '✦' : '◇'}</span>
        {celebrated && <span className="badge-new-label">Yeni!</span>}
        {!badge.kazanildi && <span className="badge-lock">Kilitli</span>}
      </div>
      <h2>{badge.ad}</h2>
      <p>{badge.aciklama}</p>
      <div className="badge-progress" aria-label={`${badge.ilerleme} / ${badge.hedef}`}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <p className="badge-count">{badge.ilerleme} / {badge.hedef}</p>
    </article>
  );
}

function toHiveSummary(id: string, value: Record<string, unknown>): HiveSummary | null {
  if (
    typeof value.ad !== 'string' ||
    typeof value.kurucuUid !== 'string' ||
    typeof value.minStreak !== 'number' ||
    !Array.isArray(value.uyeler) ||
    !value.uyeler.every((member) => typeof member === 'string') ||
    typeof value.davetKodu !== 'string'
  ) {
    return null;
  }
  return {
    id,
    ad: value.ad,
    kurucuUid: value.kurucuUid,
    minStreak: value.minStreak,
    uyeler: value.uyeler,
    davetKodu: value.davetKodu,
  };
}

function toHiveMessage(
  id: string,
  value: Record<string, unknown>,
): HiveMessage | null {
  if (
    typeof value.senderUid !== 'string' ||
    typeof value.senderName !== 'string' ||
    typeof value.text !== 'string' ||
    (typeof value.fotoYolu !== 'string' && value.fotoYolu !== null)
  ) {
    return null;
  }
  const createdAt =
    value.createdAt instanceof Timestamp
      ? value.createdAt.toDate()
      : value.createdAt instanceof Date
        ? value.createdAt
        : null;
  return {
    id,
    senderUid: value.senderUid,
    senderName: value.senderName,
    text: value.text,
    fotoYolu: value.fotoYolu,
    createdAt,
  };
}

function HiveMessagePhoto({
  storage,
  path,
}: {
  storage: FirebaseStorage;
  path: string;
}) {
  const [imageUrl, setImageUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let currentUrl = '';
    async function loadPhoto() {
      try {
        const bytes = await getBytes(ref(storage, path), MAX_IMAGE_BYTES);
        const image = new Blob([bytes], { type: 'image/jpeg' });
        currentUrl = URL.createObjectURL(image);
        if (active) {
          setImageUrl(currentUrl);
          setFailed(false);
        } else {
          URL.revokeObjectURL(currentUrl);
        }
      } catch (error) {
        console.error('Kovan fotoğrafı okunamadı.', error);
        if (active) {
          setFailed(true);
        }
      }
    }
    void loadPhoto();
    return () => {
      active = false;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [path, storage]);

  if (failed) {
    return <p className="chat-photo-error">Fotoğraf şu anda görüntülenemiyor.</p>;
  }
  return imageUrl ? <img className="chat-photo" src={imageUrl} alt="Kovan sohbetinde paylaşılan görsel" /> : <p className="chat-photo-loading">Fotoğraf yükleniyor…</p>;
}

export function HiveWorkspace({
  mode,
  user,
  profile,
  db,
  storage,
  previewMode,
  onNotice,
  onOpenHive,
}: {
  mode: 'hive' | 'buzz';
  user: User | null;
  profile: ProfileData | null;
  db: Firestore | null;
  storage: FirebaseStorage | null;
  previewMode: boolean;
  onNotice: (message: string) => void;
  onOpenHive: () => void;
}) {
  const [hives, setHives] = useState<HiveSummary[]>([]);
  const [selectedHiveId, setSelectedHiveId] = useState('');
  const [details, setDetails] = useState<HiveDetails | null>(null);
  const [messages, setMessages] = useState<HiveMessage[]>([]);
  const [name, setName] = useState('');
  const [minStreak, setMinStreak] = useState('7');
  const [minStreakDraft, setMinStreakDraft] = useState('0');
  const [inviteCode, setInviteCode] = useState('');
  const [messageText, setMessageText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const registered = Boolean(user && !user.isAnonymous && profile);
  const selectedHive = hives.find((hive) => hive.id === selectedHiveId) ?? null;
  const canCreateHive = Boolean(profile?.admin || (profile && profile.streak.güncel >= 7));

  useEffect(() => {
    if (!db || !user || previewMode) {
      setHives([]);
      return;
    }
    const hivesQuery = query(
      collection(db, 'hives'),
      where('uyeler', 'array-contains', user.uid),
      where('siliniyor', '==', false),
    );
    return onSnapshot(
      hivesQuery,
      (snapshot) => {
        const loaded = snapshot.docs.flatMap((item) => {
          const hive = toHiveSummary(item.id, item.data());
          return hive ? [hive] : [];
        });
        setHives(loaded);
        setSelectedHiveId((current) =>
          loaded.some((hive) => hive.id === current) ? current : loaded[0]?.id ?? '',
        );
      },
      (error) => onNotice(`Kovanlar yüklenemedi: ${errorText(error)}`),
    );
  }, [db, onNotice, previewMode, user]);

  useEffect(() => {
    setDetails(null);
    if (!selectedHiveId) {
      return;
    }
    let active = true;
    async function refreshDetails() {
      try {
        const loaded = await getHiveDetails(selectedHiveId);
        if (active) {
          setDetails(loaded);
          setMinStreakDraft(String(loaded.hive.minStreak));
        }
      } catch (error) {
        if (active) {
          onNotice(`Kovan bilgileri yüklenemedi: ${errorText(error)}`);
        }
      }
    }
    void refreshDetails();
    const timer = window.setInterval(() => void refreshDetails(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [onNotice, selectedHiveId]);

  useEffect(() => {
    if (!db || !user || !selectedHiveId || mode !== 'buzz' || previewMode) {
      setMessages([]);
      return;
    }
    const messagesQuery = query(
      collection(db, 'hives', selectedHiveId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    return onSnapshot(
      messagesQuery,
      (snapshot) => {
        setMessages(
          snapshot.docs
            .map((item) => toHiveMessage(item.id, item.data()))
            .filter((item): item is HiveMessage => item !== null)
            .reverse(),
        );
      },
      (error) => onNotice(`Sohbet yüklenemedi: ${errorText(error)}`),
    );
  }, [db, mode, onNotice, previewMode, selectedHiveId, user]);

  async function createNewHive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedMinStreak = Number(minStreak);
    if (!Number.isSafeInteger(parsedMinStreak) || parsedMinStreak < 0) {
      onNotice('Minimum seri gününü 0 veya daha büyük tam sayı olarak gir.');
      return;
    }
    setBusy(true);
    try {
      const created = await createHive({ ad: name.trim(), minStreak: parsedMinStreak });
      setName('');
      setSelectedHiveId(created.hiveId);
      onNotice(`“${name.trim()}” kovanın hazır! Davet kodu: ${created.davetKodu}`);
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function joinWithCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await joinHive(inviteCode.trim());
      setInviteCode('');
      onNotice('Kovana katıldın. Hoş geldin! 🐝');
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function leaveSelectedHive() {
    if (!selectedHive) {
      return;
    }
    setBusy(true);
    try {
      await leaveHive(selectedHive.id);
      onNotice('Kovandan ayrıldın.');
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelectedHive() {
    if (!selectedHive || !window.confirm('Kovan ve sohbet geçmişi kalıcı olarak silinsin mi?')) {
      return;
    }
    setBusy(true);
    try {
      await deleteHive(selectedHive.id);
      onNotice('Kovan silindi.');
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveMinimumStreak(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedHive) {
      return;
    }
    const parsedMinStreak = Number(minStreakDraft);
    if (!Number.isSafeInteger(parsedMinStreak) || parsedMinStreak < 0) {
      onNotice('Minimum seri gününü 0 veya daha büyük tam sayı olarak gir.');
      return;
    }
    setBusy(true);
    try {
      await updateHiveMinimum(selectedHive.id, parsedMinStreak);
      onNotice('Katılım için gereken seri güncellendi.');
    } catch (error) {
      onNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function copyInviteCode() {
    if (!selectedHive) {
      return;
    }
    try {
      await navigator.clipboard.writeText(selectedHive.davetKodu);
      onNotice('Davet kodu kopyalandı.');
    } catch (error) {
      console.error('Davet kodu panoya kopyalanamadı.', error);
      onNotice('Kopyalanamadı. Davet kodunu ekrandan paylaşabilirsin.');
    }
  }

  async function reportMessage(messageId: string) {
    if (!db || !selectedHive || !user) {
      return;
    }
    try {
      await addDoc(collection(db, 'hives', selectedHive.id, 'reports'), {
        mesajId: messageId,
        bildirenUid: user.uid,
        olusturmaZamani: serverTimestamp(),
      });
      onNotice('Mesaj bildirildi. Teşekkür ederiz.');
    } catch (error) {
      onNotice(`Mesaj bildirilemedi: ${errorText(error)}`);
    }
  }

  async function removeMessage(messageId: string) {
    if (!selectedHive || !window.confirm('Bu mesaj silinsin mi?')) {
      return;
    }
    try {
      await deleteHiveMessage(selectedHive.id, messageId);
      onNotice('Mesaj silindi.');
    } catch (error) {
      onNotice(errorText(error));
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !storage || !user || !selectedHive) {
      onNotice('Sohbet için kovan ve bağlantı hazır olmalı.');
      return;
    }
    const text = messageText.trim();
    if (!text && !photo) {
      return;
    }
    if (text.length > 500) {
      onNotice('Mesaj en fazla 500 karakter olabilir.');
      return;
    }

    setBusy(true);
    let messageId = '';
    try {
      const compressed = photo ? await compressPhoto(photo) : null;
      messageId = doc(collection(db, 'hives', selectedHive.id, 'messages')).id;
      const fotoYolu = compressed
        ? `hives/${selectedHive.id}/messages/${messageId}/photo.jpg`
        : null;
      await setDoc(doc(db, 'hives', selectedHive.id, 'messages', messageId), {
        senderUid: user.uid,
        senderName: profile?.ad || 'Arı dostu',
        text,
        fotoYolu,
        createdAt: serverTimestamp(),
      });
      if (compressed && fotoYolu) {
        await uploadBytes(ref(storage, fotoYolu), compressed, { contentType: 'image/jpeg' });
      }
      setMessageText('');
      setPhoto(null);
      if (fileInput.current) {
        fileInput.current.value = '';
      }
    } catch (error) {
      if (messageId) {
        try {
          await deleteHiveMessage(selectedHive.id, messageId);
        } catch (cleanupError) {
          console.error('Başarısız gönderimin mesajı temizlenemedi.', cleanupError);
        }
      }
      onNotice(`Mesaj gönderilemedi: ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
  }

  if (previewMode || !db || !storage) {
    return (
      <section className="week-two-page feature-placeholder">
        <div className="week-two-hero">
          <span className="week-two-hero__icon" aria-hidden="true">{mode === 'hive' ? '🐝' : '💬'}</span>
          <div>
            <p className="eyebrow">HABITHIVE KOVANI</p>
            <h1>{mode === 'hive' ? 'Kovanlar' : 'Vızıltı'}</h1>
            <p>Bu özellik için Firebase bağlantılı uygulama gerekir. Önizleme sürümünde bulut kapalı.</p>
          </div>
        </div>
      </section>
    );
  }

  if (mode === 'hive') {
    return (
      <section className="week-two-page hive-page">
        <div className="week-two-hero">
          <span className="week-two-hero__icon" aria-hidden="true">🐝</span>
          <div>
            <p className="eyebrow">BİRLİKTE DAHA GÜÇLÜ</p>
            <h1>Kovanın</h1>
            <p>İlerlemeyi paylaş, birbirinize nazikçe destek olun.</p>
          </div>
        </div>

        {!registered && (
          <p className="feature-note">Kovan kurmak veya katılmak için önce “Günü kaydet” ile hesabını oluştur.</p>
        )}

        <div className="hive-forms">
          <form className="feature-form" onSubmit={(event) => void createNewHive(event)}>
            <div>
              <p className="eyebrow">YENİ BİR TOPLULUK</p>
              <h2>Kovan kur</h2>
            </div>
            <label>
              Kovan adı
              <input
                maxLength={40}
                minLength={2}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
            <label>
              Katılmak için gereken seri günü
              <input
                inputMode="numeric"
                min="0"
                onChange={(event) => setMinStreak(event.target.value)}
                required
                type="number"
                value={minStreak}
              />
            </label>
            {!canCreateHive && (
              <p className="field-hint">Kovan kurmak için 7 günlük seri gerekir. Yöneticiler bu koşuldan muaftır.</p>
            )}
            <button className="primary-button" disabled={busy || !registered || !canCreateHive} type="submit">
              {busy ? 'Hazırlanıyor…' : 'Kovan kur'}
            </button>
          </form>

          <form className="feature-form" onSubmit={(event) => void joinWithCode(event)}>
            <div>
              <p className="eyebrow">DAVET KODUN VAR MI?</p>
              <h2>Kovana katıl</h2>
            </div>
            <label>
              Davet kodu
              <input
                autoCapitalize="none"
                maxLength={128}
                onChange={(event) => setInviteCode(event.target.value)}
                required
                value={inviteCode}
              />
            </label>
            <p className="field-hint">Kovanın belirlediği seri koşulu sunucuda kontrol edilir.</p>
            <button className="secondary-button" disabled={busy || !registered} type="submit">
              Katıl
            </button>
          </form>
        </div>

        {hives.length > 0 && (
          <div className="hive-content">
            <label className="hive-picker">
              Kovan seç
              <select onChange={(event) => setSelectedHiveId(event.target.value)} value={selectedHiveId}>
                {hives.map((hive) => (
                  <option key={hive.id} value={hive.id}>{hive.ad}</option>
                ))}
              </select>
            </label>
            {selectedHive && (
              <section className="hive-detail-card">
                <div className="hive-detail-heading">
                  <div>
                    <p className="eyebrow">{details?.uyeler.length ?? selectedHive.uyeler.length} / 15 ARI</p>
                    <h2>{selectedHive.ad}</h2>
                  </div>
                  <span className="hive-icon" aria-hidden="true">🍯</span>
                </div>
                <div className="honey-meter">
                  <div className="honey-meter__label">
                    <strong>Ortak bal</strong>
                    <span>{details?.ortakBalYuzdesi ?? 0}%</span>
                  </div>
                  <div className="honey-meter__track">
                    <span style={{ width: `${details?.ortakBalYuzdesi ?? 0}%` }} />
                  </div>
                  <p>Üyelerin bugünkü peteklerinin ortalama doluluğu</p>
                </div>

                <div className="hive-member-list">
                  {(details?.uyeler ?? []).map((member) => (
                    <article className="hive-member" key={member.uid}>
                      <div className="member-avatar" aria-hidden="true">{member.ad.slice(0, 1).toLocaleUpperCase('tr-TR')}</div>
                      <div className="member-main">
                        <strong>{member.ad}{member.uid === selectedHive.kurucuUid ? ' · Kurucu' : ''}</strong>
                        <span>{member.streak} günlük seri</span>
                      </div>
                      <div className="member-progress">
                        <span>Adım</span><ProgressHexagons value={member.hucreler.adim} />
                        <span>Su</span><ProgressHexagons value={member.hucreler.su} />
                        <span>Öğün</span><ProgressHexagons value={member.hucreler.ogun} />
                      </div>
                    </article>
                  ))}
                  {!details && <p className="feature-note">Üye ilerlemeleri yükleniyor…</p>}
                </div>

                <div className="invite-panel">
                  <div>
                    <p className="eyebrow">KOVAN DAVET KODU</p>
                    <strong>{selectedHive.davetKodu}</strong>
                  </div>
                  <button className="secondary-button" onClick={() => void copyInviteCode()} type="button">
                    Kopyala
                  </button>
                </div>

                {(selectedHive.kurucuUid === user?.uid || profile?.admin) && (
                  <form className="minimum-form" onSubmit={(event) => void saveMinimumStreak(event)}>
                    <label>
                      Katılım için gereken seri günü
                      <input
                        inputMode="numeric"
                        min="0"
                        onChange={(event) => setMinStreakDraft(event.target.value)}
                        type="number"
                        value={minStreakDraft}
                      />
                    </label>
                    <button className="secondary-button" disabled={busy} type="submit">Güncelle</button>
                  </form>
                )}

                <div className="hive-actions">
                  <button className="secondary-button" onClick={onOpenHive} type="button">
                    Vızıltı'ya geç
                  </button>
                  {selectedHive.kurucuUid === user?.uid || profile?.admin ? (
                    <button className="danger-button" disabled={busy} onClick={() => void deleteSelectedHive()} type="button">
                      Kovanı sil
                    </button>
                  ) : (
                    <button className="danger-button" disabled={busy} onClick={() => void leaveSelectedHive()} type="button">
                      Kovandan ayrıl
                    </button>
                  )}
                  {selectedHive.kurucuUid === user?.uid && selectedHive.uyeler.length > 1 && (
                    <button className="text-button" disabled={busy} onClick={() => void leaveSelectedHive()} type="button">
                      Kurucu olarak ayrıl
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
        {hives.length === 0 && registered && (
          <div className="empty-feature">
            <span aria-hidden="true">🍯</span>
            <h2>Henüz bir kovanın yok</h2>
            <p>Yeni bir kovan kurabilir veya bir arkadaşının davet koduyla katılabilirsin.</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="week-two-page buzz-page">
      <div className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">💬</span>
        <div>
          <p className="eyebrow">KOVANINLA BAĞ KUR</p>
          <h1>Vızıltı</h1>
          <p>Kısa notlar ve güvenli görsel paylaşımları.</p>
        </div>
      </div>
      {!selectedHive ? (
        <div className="empty-feature">
          <span aria-hidden="true">🐝</span>
          <h2>Sohbet için bir kovana katıl</h2>
          <p>Kovan sohbetleri yalnızca aynı kovanın üyelerine açıktır.</p>
          <button className="primary-button" onClick={onOpenHive} type="button">Kovanları aç</button>
        </div>
      ) : (
        <section className="chat-card" aria-label={`${selectedHive.ad} sohbeti`}>
          <div className="chat-heading">
            <div>
              <p className="eyebrow">KOVAN SOHBETİ</p>
              <h2>{selectedHive.ad}</h2>
            </div>
            {hives.length > 1 && (
              <label>
                <span className="visually-hidden">Sohbet kovasını seç</span>
                <select onChange={(event) => setSelectedHiveId(event.target.value)} value={selectedHiveId}>
                  {hives.map((hive) => <option key={hive.id} value={hive.id}>{hive.ad}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="chat-messages" aria-live="polite">
            {messages.map((message) => (
              <article className={`chat-message${message.senderUid === user?.uid ? ' is-mine' : ''}`} key={message.id}>
                <div className="chat-message__meta">
                  <strong>{message.senderName}</strong>
                  <time>
                    {message.createdAt
                      ? new Intl.DateTimeFormat('tr-TR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(message.createdAt)
                      : 'şimdi'}
                  </time>
                </div>
                {message.text && <p>{message.text}</p>}
                {message.fotoYolu && storage && (
                  <HiveMessagePhoto storage={storage} path={message.fotoYolu} />
                )}
                <div className="chat-message__actions">
                  <button onClick={() => void reportMessage(message.id)} type="button">Bildir</button>
                  {(message.senderUid === user?.uid ||
                    selectedHive.kurucuUid === user?.uid ||
                    profile?.admin) && (
                    <button onClick={() => void removeMessage(message.id)} type="button">Sil</button>
                  )}
                </div>
              </article>
            ))}
            {messages.length === 0 && (
              <p className="chat-empty">İlk vızıltıyı sen başlatabilirsin. Nazik bir selam yeterli.</p>
            )}
          </div>
          <form className="chat-composer" onSubmit={(event) => void sendMessage(event)}>
            <label className="chat-message-label">
              <span className="visually-hidden">Mesajın</span>
              <textarea
                maxLength={500}
                onChange={(event) => setMessageText(event.target.value)}
                placeholder="Kovana nazik bir not bırak…"
                rows={2}
                value={messageText}
              />
              <span className="chat-char-count">{messageText.length} / 500</span>
            </label>
            {photo && (
              <div className="selected-photo">
                <span>{photo.name} · {(photo.size / 1024 / 1024).toFixed(1)} MB</span>
                <button onClick={() => setPhoto(null)} type="button">Kaldır</button>
              </div>
            )}
            <div className="chat-composer__actions">
              <input
                accept="image/*"
                className="visually-hidden"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  if (selected && selected.size > MAX_IMAGE_BYTES) {
                    onNotice('Fotoğrafın boyutu 5 MB sınırını aşamaz.');
                    event.target.value = '';
                    return;
                  }
                  setPhoto(selected);
                }}
                ref={fileInput}
                type="file"
              />
              <button
                className="secondary-button"
                onClick={() => fileInput.current?.click()}
                type="button"
              >
                Fotoğraf ekle
              </button>
              <button
                className="primary-button"
                disabled={busy || (!messageText.trim() && !photo)}
                type="submit"
              >
                {busy ? 'Gönderiliyor…' : 'Gönder'}
              </button>
            </div>
            <p className="chat-privacy-note">Görseller gönderilmeden önce 1280 px’e küçültülür. En fazla 5 MB.</p>
          </form>
        </section>
      )}
    </section>
  );
}

type WeekTwoProps =
  | { view: 'plan'; storedPlan: StoredPlan }
  | {
      view: 'badges';
      badges: BadgeProgress[];
      currentDayKey: string;
      newlyEarned: string[];
    }
  | {
      view: 'hive';
      mode: 'hive' | 'buzz';
      user: User | null;
      profile: ProfileData | null;
      db: Firestore | null;
      storage: FirebaseStorage | null;
      previewMode: boolean;
      onNotice: (message: string) => void;
      onOpenHive: () => void;
    };

export default function WeekTwo(props: WeekTwoProps) {
  if (props.view === 'plan') {
    return <TomorrowPlanCard storedPlan={props.storedPlan} />;
  }
  if (props.view === 'badges') {
    return (
      <BadgesPage
        badges={props.badges}
        currentDayKey={props.currentDayKey}
        newlyEarned={props.newlyEarned}
      />
    );
  }
  return (
    <HiveWorkspace
      mode={props.mode}
      user={props.user}
      profile={props.profile}
      db={props.db}
      storage={props.storage}
      previewMode={props.previewMode}
      onNotice={props.onNotice}
      onOpenHive={props.onOpenHive}
    />
  );
}
