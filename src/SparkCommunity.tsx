import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { BodyProfile, DailyData, DailyNutritionLog, ProfileData } from './contracts';
import { summarizeNutritionDay } from './nutrition';

interface CommunityHive {
  id: string;
  ad: string;
  kurucuUid: string;
  davetKodu: string;
  uyeler: string[];
}

interface CommunityMemberSummary {
  uid: string;
  ad: string;
  streak: number;
  adim: number;
  su: number;
  kaloriAlinan: number;
  kaloriHedef: number;
  proteinG: number;
  vkiKategori: string;
}

interface CommunityMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: Date | null;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'HIVE';
  for (let i = 0; i < 4; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function SparkCommunity({
  mode,
  user,
  profile,
  bodyProfile,
  habits,
  nutrition,
  streakDays,
  db,
  onNotice,
  onSwitchMode,
}: {
  mode: 'hive' | 'buzz';
  user: User | null;
  profile: ProfileData | null;
  bodyProfile: BodyProfile | null;
  habits: DailyData;
  nutrition: DailyNutritionLog;
  streakDays: number;
  db: Firestore | null;
  onNotice: (message: string) => void;
  onSwitchMode: (mode: 'hive' | 'buzz') => void;
}) {
  const [hives, setHives] = useState<CommunityHive[]>([]);
  const [selectedHiveId, setSelectedHiveId] = useState('');
  const [members, setMembers] = useState<CommunityMemberSummary[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [newHiveName, setNewHiveName] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [messageText, setMessageText] = useState('');
  const [busy, setBusy] = useState(false);

  const registered = Boolean(user && !user.isAnonymous && profile);
  const selectedHive = hives.find((h) => h.id === selectedHiveId) ?? hives[0] ?? null;

  useEffect(() => {
    if (!db || !user || user.isAnonymous) {
      setHives([]);
      return;
    }
    const q = query(
      collection(db, 'communityHives'),
      where('uyeler', 'array-contains', user.uid),
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((item) => {
          const data = item.data();
          return {
            id: item.id,
            ad: typeof data.ad === 'string' ? data.ad : 'Kovan',
            kurucuUid: typeof data.kurucuUid === 'string' ? data.kurucuUid : '',
            davetKodu: typeof data.davetKodu === 'string' ? data.davetKodu : '',
            uyeler: Array.isArray(data.uyeler)
              ? data.uyeler.filter((u): u is string => typeof u === 'string')
              : [],
          };
        });
        setHives(list);
        setSelectedHiveId((curr) =>
          curr && list.some((h) => h.id === curr) ? curr : (list[0]?.id ?? ''),
        );
      },
      (err) => onNotice(`Kovanlar yüklenemedi: ${err.message}`),
    );
  }, [db, user, onNotice]);

  useEffect(() => {
    if (!db || !selectedHive || !user || user.isAnonymous || !profile) {
      setMembers([]);
      return;
    }
    const summary = summarizeNutritionDay(
      nutrition,
      habits.adim,
      bodyProfile?.gunlukKaloriHedefi ?? 2000,
    );
    void setDoc(doc(db, 'communityHives', selectedHive.id, 'members', user.uid), {
      uid: user.uid,
      ad: profile.ad || 'Arı dostu',
      streak: streakDays,
      adim: habits.adim,
      su: habits.su,
      kaloriAlinan: summary.consumedKcal,
      kaloriHedef: bodyProfile?.gunlukKaloriHedefi ?? 2000,
      proteinG: summary.proteinG,
      vkiKategori: bodyProfile?.vkiKategori ?? 'Normal',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);

    return onSnapshot(
      collection(db, 'communityHives', selectedHive.id, 'members'),
      (snapshot) => {
        setMembers(
          snapshot.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              ad: typeof data.ad === 'string' ? data.ad : 'Arı dostu',
              streak: typeof data.streak === 'number' ? data.streak : 0,
              adim: typeof data.adim === 'number' ? data.adim : 0,
              su: typeof data.su === 'number' ? data.su : 0,
              kaloriAlinan: typeof data.kaloriAlinan === 'number' ? data.kaloriAlinan : 0,
              kaloriHedef: typeof data.kaloriHedef === 'number' ? data.kaloriHedef : 2000,
              proteinG: typeof data.proteinG === 'number' ? data.proteinG : 0,
              vkiKategori: typeof data.vkiKategori === 'string' ? data.vkiKategori : 'Normal',
            };
          }),
        );
      },
    );
  }, [db, selectedHive?.id, user, profile, bodyProfile, habits, nutrition, streakDays]);

  useEffect(() => {
    if (!db || !selectedHive || mode !== 'buzz' || !user || user.isAnonymous) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'communityHives', selectedHive.id, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    return onSnapshot(
      q,
      (snapshot) => {
        setMessages(
          snapshot.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                senderUid: typeof data.senderUid === 'string' ? data.senderUid : '',
                senderName: typeof data.senderName === 'string' ? data.senderName : 'Arı dostu',
                text: typeof data.text === 'string' ? data.text : '',
                createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
              };
            })
            .reverse(),
        );
      },
      (err) => onNotice(`Vızıltı sohbeti yüklenemedi: ${err.message}`),
    );
  }, [db, selectedHive?.id, mode, user, onNotice]);

  async function handleCreateHive(event: FormEvent) {
    event.preventDefault();
    if (!db || !user || !registered || newHiveName.trim().length < 2) {
      return;
    }
    setBusy(true);
    try {
      const code = generateInviteCode();
      const created = await addDoc(collection(db, 'communityHives'), {
        ad: newHiveName.trim(),
        kurucuUid: user.uid,
        davetKodu: code,
        uyeler: [user.uid],
        createdAt: serverTimestamp(),
      });
      setNewHiveName('');
      setSelectedHiveId(created.id);
      onNotice(`“${newHiveName.trim()}” kovanın kuruldu! Davet kodu: ${code}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Kovan kurulamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinHive(event: FormEvent) {
    event.preventDefault();
    if (!db || !user || !registered || !inviteCodeInput.trim()) {
      return;
    }
    setBusy(true);
    try {
      const code = inviteCodeInput.trim().toUpperCase();
      const snap = await getDocs(
        query(collection(db, 'communityHives'), where('davetKodu', '==', code), limit(1)),
      );
      if (snap.empty) {
        onNotice('Bu davet koduna ait bir kovan bulunamadı.');
        return;
      }
      const target = snap.docs[0];
      await updateDoc(target.ref, {
        uyeler: arrayUnion(user.uid),
      });
      setInviteCodeInput('');
      setSelectedHiveId(target.id);
      onNotice('Kovana katıldın! Hoş geldin 🐝');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Kovana katılınamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveOrDeleteHive() {
    if (!db || !user || !selectedHive) {
      return;
    }
    setBusy(true);
    try {
      if (selectedHive.kurucuUid === user.uid) {
        if (!window.confirm('Kovan kalıcı olarak silinsin mi?')) {
          setBusy(false);
          return;
        }
        await deleteDoc(doc(db, 'communityHives', selectedHive.id));
        onNotice('Kovan silindi.');
      } else {
        await updateDoc(doc(db, 'communityHives', selectedHive.id), {
          uyeler: arrayRemove(user.uid),
        });
        onNotice('Kovandan ayrıldın.');
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function sendBuzzMessage(textToSend: string) {
    if (!db || !user || !selectedHive || !profile) {
      return;
    }
    const clean = textToSend.trim().slice(0, 500);
    if (!clean) {
      return;
    }
    setBusy(true);
    try {
      await addDoc(collection(db, 'communityHives', selectedHive.id, 'messages'), {
        senderUid: user.uid,
        senderName: profile.ad || 'Arı dostu',
        text: clean,
        createdAt: serverTimestamp(),
      });
      setMessageText('');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Mesaj gönderilemedi.');
    } finally {
      setBusy(false);
    }
  }

  function shareNutritionCard() {
    const nut = summarizeNutritionDay(
      nutrition,
      habits.adim,
      bodyProfile?.gunlukKaloriHedefi ?? 2000,
    );
    const cardText = `🥗 Bugünkü Dengem: ${nut.consumedKcal}/${bodyProfile?.gunlukKaloriHedefi ?? 2000} kcal · 💪 ${nut.proteinG}g Protein · 💧 ${habits.su} bardak su · 🚶 ${habits.adim.toLocaleString('tr-TR')} adım`;
    void sendBuzzMessage(cardText);
  }

  const averageHoneyPct =
    members.length > 0
      ? Math.round(
          members.reduce((sum, m) => {
            const calScore =
              m.kaloriHedef > 0
                ? Math.max(0, 1 - Math.abs(1 - m.kaloriAlinan / m.kaloriHedef))
                : 0;
            const stepScore = Math.min(1, m.adim / 8000);
            const waterScore = Math.min(1, m.su / 8);
            return sum + ((calScore + stepScore + waterScore) / 3) * 100;
          }, 0) / members.length,
        )
      : 0;

  if (mode === 'hive') {
    return (
      <section className="week-two-page hive-page">
        <div className="week-two-hero">
          <span className="week-two-hero__icon" aria-hidden="true">🐝</span>
          <div>
            <p className="eyebrow">BİRLİKTE DAHA GÜÇLÜ</p>
            <h1>Kovanın</h1>
            <p>Kalori dengeni, proteinini ve günlük alışkanlıklarını kovanınla paylaş.</p>
          </div>
        </div>

        {!registered && (
          <p className="feature-note">
            Kovan kurmak veya katılmak için önce Bugün sekmesinden “Günü kaydet” ile hesabını oluştur.
          </p>
        )}

        <div className="hive-forms">
          <form className="feature-form" onSubmit={(e) => void handleCreateHive(e)}>
            <div>
              <p className="eyebrow">YENİ TOPLULUK</p>
              <h2>Kovan kur</h2>
            </div>
            <label>
              Kovan adı
              <input
                maxLength={40}
                minLength={2}
                required
                placeholder="Örn: Fit Arılar"
                value={newHiveName}
                onChange={(e) => setNewHiveName(e.target.value)}
              />
            </label>
            <button className="primary-button" disabled={busy || !registered} type="submit">
              {busy ? 'Hazırlanıyor…' : 'Kovan kur'}
            </button>
          </form>

          <form className="feature-form" onSubmit={(e) => void handleJoinHive(e)}>
            <div>
              <p className="eyebrow">DAVET KODUN VAR MI?</p>
              <h2>Kovana katıl</h2>
            </div>
            <label>
              Davet kodu
              <input
                maxLength={20}
                required
                placeholder="Örn: HIVE7K2M"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              />
            </label>
            <button className="secondary-button" disabled={busy || !registered} type="submit">
              Katıl
            </button>
          </form>
        </div>

        {selectedHive && (
          <section className="hive-detail-card">
            <div className="hive-detail-heading">
              <div>
                <p className="eyebrow">{selectedHive.uyeler.length} / 15 ARI</p>
                <h2>{selectedHive.ad}</h2>
              </div>
              {hives.length > 1 && (
                <select value={selectedHive.id} onChange={(e) => setSelectedHiveId(e.target.value)}>
                  {hives.map((h) => (
                    <option key={h.id} value={h.id}>{h.ad}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="honey-meter">
              <div className="honey-meter__label">
                <strong>Ortak Kalori & Alışkanlık Balı</strong>
                <span>%{averageHoneyPct}</span>
              </div>
              <div className="honey-meter__track">
                <span style={{ width: `${averageHoneyPct}%` }} />
              </div>
            </div>

            <div className="hive-member-list">
              {members.map((m) => (
                <article className="hive-member" key={m.uid}>
                  <div className="member-avatar" aria-hidden="true">
                    {m.ad.slice(0, 1).toLocaleUpperCase('tr-TR')}
                  </div>
                  <div className="member-main">
                    <strong>{m.ad}{m.uid === selectedHive.kurucuUid ? ' · Kurucu' : ''}</strong>
                    <span>
                      🔥 {m.streak} gün · 🍽️ {m.kaloriAlinan}/{m.kaloriHedef} kcal · 💪 {m.proteinG}g
                    </span>
                  </div>
                  <div className="member-progress-pills">
                    <span>🚶 {m.adim}</span>
                    <span>💧 {m.su}/8</span>
                  </div>
                </article>
              ))}
            </div>

            <div className="invite-panel">
              <div>
                <p className="eyebrow">DAVET KODU</p>
                <strong>{selectedHive.davetKodu}</strong>
              </div>
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(selectedHive.davetKodu).then(() =>
                    onNotice('Davet kodu kopyalandı!'),
                  );
                }}
              >
                Kopyala
              </button>
            </div>

            <div className="hive-actions">
              <button className="primary-button" type="button" onClick={() => onSwitchMode('buzz')}>
                💬 Vızıltı’ya geç
              </button>
              <button className="danger-button" disabled={busy} type="button" onClick={() => void handleLeaveOrDeleteHive()}>
                {selectedHive.kurucuUid === user?.uid ? 'Kovanı sil' : 'Kovandan ayrıl'}
              </button>
            </div>
          </section>
        )}
      </section>
    );
  }

  return (
    <section className="week-two-page buzz-page">
      <div className="week-two-hero">
        <span className="week-two-hero__icon" aria-hidden="true">💬</span>
        <div>
          <p className="eyebrow">KOVAN SOHBETİ & BESLENME</p>
          <h1>Vızıltı</h1>
          <p>Öğünlerini, kalori dengeni ve günlük motivasyonunu kovanınla paylaş.</p>
        </div>
      </div>

      {!selectedHive ? (
        <div className="empty-feature">
          <span aria-hidden="true">🐝</span>
          <h2>Sohbet için önce bir kovana katıl</h2>
          <p>Kovan sekmesinden yeni bir kovan kurabilir veya davet koduyla katılabilirsin.</p>
          <button className="primary-button" type="button" onClick={() => onSwitchMode('hive')}>
            Kovanları aç
          </button>
        </div>
      ) : (
        <section className="chat-card">
          <div className="chat-heading">
            <div>
              <p className="eyebrow">AKTİF KOVAN</p>
              <h2>{selectedHive.ad}</h2>
            </div>
            <button className="secondary-button compact-btn" type="button" disabled={busy} onClick={shareNutritionCard}>
              🥗 Bugünkü Özetimi Paylaş
            </button>
          </div>

          <div className="chat-messages" aria-live="polite">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`chat-message${msg.senderUid === user?.uid ? ' is-mine' : ''}`}
              >
                <div className="chat-message__meta">
                  <strong>{msg.senderName}</strong>
                  <time>
                    {msg.createdAt
                      ? new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(msg.createdAt)
                      : 'şimdi'}
                  </time>
                </div>
                <p>{msg.text}</p>
              </article>
            ))}
            {messages.length === 0 && (
              <p className="chat-empty">İlk vızıltıyı sen başlat veya bugünkü kalori özetini paylaş!</p>
            )}
          </div>

          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void sendBuzzMessage(messageText);
            }}
          >
            <label className="chat-message-label">
              <span className="visually-hidden">Mesajın</span>
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Kovana mesaj bırak veya tarif paylaş…"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
              />
              <span className="chat-char-count">{messageText.length} / 500</span>
            </label>
            <div className="chat-composer__actions">
              <button className="primary-button" disabled={busy || !messageText.trim()} type="submit">
                {busy ? 'Gönderiliyor…' : 'Gönder'}
              </button>
            </div>
          </form>
        </section>
      )}
    </section>
  );
}
