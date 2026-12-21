import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';

const projectId = 'demo-habithive';
let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/owner'), {
      ad: 'Deneme',
      admin: false,
      streak: { güncel: 1, enUzun: 1, sonKayitGunu: '2026-07-14' },
    });
    await setDoc(doc(db, 'users/friend'), { ad: 'Arı dostu', admin: false });
    await setDoc(doc(db, 'users/visitor'), { ad: 'Ziyaretçi', admin: false });
    await setDoc(doc(db, 'users/owner/days/2026-07-14'), {
      adim: 1000,
      su: 1,
      ogun: 1,
      kaydedildi: true,
    });
    await setDoc(doc(db, 'users/owner/screenTimes/2026-07-14'), {
      ekranSuresiDakika: 60,
      kayitZamani: new Date('2026-07-14T12:00:00.000Z'),
      zamanDilimi: 'Europe/Istanbul',
    });
    await setDoc(doc(db, 'users/owner/plans/2026-07-14'), {
      plan: { ozet: 'Yarın için küçük adımlar.' },
    });
    await setDoc(doc(db, 'users/owner/badges/weekly-water_2026-07-13'), {
      kazanildi: false,
    });
    await setDoc(doc(db, 'hives/shared'), {
      ad: 'Ortak Kovan',
      kurucuUid: 'owner',
      minStreak: 1,
      uyeler: ['owner', 'friend'],
      siliniyor: false,
    });
    await setDoc(doc(db, 'hives/private'), {
      ad: 'Özel Kovan',
      kurucuUid: 'visitor',
      minStreak: 0,
      uyeler: ['visitor'],
      siliniyor: false,
    });
    await setDoc(doc(db, 'hives/shared/messages/existing'), {
      senderUid: 'friend',
      senderName: 'Arı dostu',
      text: 'Merhaba!',
      fotoYolu: null,
      createdAt: new Date('2026-07-14T12:00:00.000Z'),
    });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('Firestore kullanıcı verisi kuralları', () => {
  it('kullanıcı kendi profilini, gününü, ekran süresini, planını ve rozetlerini okuyabilir', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertSucceeds(getDoc(doc(db, 'users/owner')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/days/2026-07-14')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/screenTimes/2026-07-14')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/plans/2026-07-14')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/badges/weekly-water_2026-07-13')));
  });

  it('başka kullanıcının özel belgeleri okunamaz', async () => {
    const db = environment.authenticatedContext('visitor').firestore();

    await assertFails(getDoc(doc(db, 'users/owner')));
    await assertFails(getDoc(doc(db, 'users/owner/days/2026-07-14')));
    await assertFails(getDoc(doc(db, 'users/owner/screenTimes/2026-07-14')));
    await assertFails(getDoc(doc(db, 'users/owner/plans/2026-07-14')));
    await assertFails(getDoc(doc(db, 'users/owner/badges/weekly-water_2026-07-13')));
  });

  it('e-posta hesabı yalnızca kendi onaylanmış profilini oluşturabilir', async () => {
    const db = environment.authenticatedContext('new-user', {
      email: 'new-user@example.test',
    }).firestore();

    await assertSucceeds(
      setDoc(doc(db, 'users/new-user'), {
        ad: 'Yeni Arı',
        yas: 22,
        cinsiyet: 'belirtmek istemiyorum',
        onaylandi: true,
        onayTarihi: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'users/other-user'), {
        ad: 'Başka Arı',
        yas: 22,
        cinsiyet: 'belirtmek istemiyorum',
        onaylandi: true,
        onayTarihi: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'users/unapproved'), {
        ad: 'Onaysız Arı',
        yas: 22,
        cinsiyet: 'belirtmek istemiyorum',
        onaylandi: false,
        onayTarihi: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'users/invalid-age'), {
        ad: 'Genç Arı',
        yas: 9,
        cinsiyet: 'belirtmek istemiyorum',
        onaylandi: true,
        onayTarihi: serverTimestamp(),
      }),
    );
  });

  it('anonim kullanıcı profil oluşturamaz ve kullanıcı seri alanını değiştiremez', async () => {
    const anonymousDb = environment.authenticatedContext('anonymous-user', {
      firebase: { sign_in_provider: 'anonymous' },
    }).firestore();
    const ownerDb = environment.authenticatedContext('owner', {
      email: 'owner@example.test',
    }).firestore();

    await assertFails(
      setDoc(doc(anonymousDb, 'users/anonymous-user'), {
        ad: 'Misafir Arı',
        yas: 22,
        cinsiyet: 'belirtmek istemiyorum',
        onaylandi: true,
        onayTarihi: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/owner'), { streak: { güncel: 99 } }, { merge: true }),
    );
  });

  it('kullanıcı yalnızca kendi geçerli günlük verisini yazabilir', async () => {
    const ownerDb = environment.authenticatedContext('owner', {
      email: 'owner@example.test',
    }).firestore();
    const visitorDb = environment.authenticatedContext('visitor', {
      email: 'visitor@example.test',
    }).firestore();

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users/owner/days/2026-07-15'), {
        adim: 1000,
        su: 1,
        ogun: 1,
        skor: 18,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(visitorDb, 'users/owner/days/2026-07-15'), {
        adim: 1000,
        su: 1,
        ogun: 1,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/owner/days/2026-07-16'), {
        adim: 100001,
        su: 1,
        ogun: 1,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/owner/days/2026-07-18'), {
        adim: 1000,
        su: 1,
        ogun: 1,
        skor: 101,
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/owner/days/2026-07-17'), {
        adim: 1000,
        su: 1,
        ogun: 1,
        streak: { güncel: 99 },
        kaydedildi: true,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
  });

  it('HoneyTwin profilini yalnızca sahibi okuyabilir ve istemci yazamaz', async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users/owner/honeyTwin/profile'), {
        analizGunu: '2026-07-14',
        schemaVersion: 1,
      });
      await setDoc(doc(context.firestore(), 'users/owner/honeyTwin/profile/simulations/scenario-1'), {
        type: 'hypothetical_plan',
        stepGoal: 5000,
      });
      await setDoc(
        doc(context.firestore(), 'users/owner/honeyTwin/profile/simulations/scenario-1/outcomes/01'),
        { dayIndex: 1, stepCompleted: true },
      );
    });

    const ownerDb = environment.authenticatedContext('owner').firestore();
    const visitorDb = environment.authenticatedContext('visitor').firestore();
    const profileRef = doc(ownerDb, 'users/owner/honeyTwin/profile');
    const simulationRef = doc(
      ownerDb,
      'users/owner/honeyTwin/profile/simulations/scenario-1',
    );
    const outcomeRef = doc(
      ownerDb,
      'users/owner/honeyTwin/profile/simulations/scenario-1/outcomes/01',
    );

    await assertSucceeds(getDoc(profileRef));
    await assertFails(getDoc(doc(visitorDb, 'users/owner/honeyTwin/profile')));
    await assertFails(setDoc(profileRef, { schemaVersion: 2 }));
    await assertSucceeds(getDoc(simulationRef));
    await assertSucceeds(getDoc(outcomeRef));
    await assertFails(
      getDoc(doc(visitorDb, 'users/owner/honeyTwin/profile/simulations/scenario-1')),
    );
    await assertFails(
      setDoc(simulationRef, { type: 'hypothetical_plan', stepGoal: 100000 }),
    );
    await assertFails(setDoc(outcomeRef, { dayIndex: 1, stepCompleted: false }));
  });

  it('ekran süresi özetini yalnızca sahibi 23 saat sınırına kadar yazabilir', async () => {
    const ownerDb = environment.authenticatedContext('owner', {
      email: 'owner@example.test',
    }).firestore();
    const visitorDb = environment.authenticatedContext('visitor', {
      email: 'visitor@example.test',
    }).firestore();

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users/owner/screenTimes/2026-07-14'), {
        ekranSuresiDakika: 1380,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/owner/screenTimes/2026-07-15'), {
        ekranSuresiDakika: 1381,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
    await assertFails(
      setDoc(doc(visitorDb, 'users/owner/screenTimes/2026-07-16'), {
        ekranSuresiDakika: 60,
        kayitZamani: serverTimestamp(),
        zamanDilimi: 'Europe/Istanbul',
      }),
    );
  });

  it('plan ve rozet belgelerini istemci yazamaz', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertFails(setDoc(doc(db, 'users/owner/plans/2026-07-14'), { plan: {} }));
    await assertFails(setDoc(doc(db, 'users/owner/badges/new'), { kazanildi: true }));
  });
});

describe('Firestore kovan ve sohbet kuralları', () => {
  it('kovan üyeleri yalnızca üyesi oldukları kovanı ve mesajları okuyabilir', async () => {
    const ownerDb = environment.authenticatedContext('owner').firestore();
    const visitorDb = environment.authenticatedContext('visitor').firestore();

    await assertSucceeds(getDoc(doc(ownerDb, 'hives/shared')));
    const memberHives = await assertSucceeds(
      getDocs(query(
        collection(ownerDb, 'hives'),
        where('uyeler', 'array-contains', 'owner'),
        where('siliniyor', '==', false),
      )),
    );
    expect(memberHives.docs.map((hive) => hive.id)).toEqual(['shared']);
    await assertSucceeds(getDoc(doc(ownerDb, 'hives/shared/messages/existing')));
    await assertFails(getDoc(doc(ownerDb, 'hives/private')));
    await assertFails(getDoc(doc(visitorDb, 'hives/shared/messages/existing')));
  });

  it('üyeler geçerli, kendilerine ait ve en fazla 500 karakterlik mesaj yazabilir', async () => {
    const db = environment.authenticatedContext('owner').firestore();
    const message = {
      senderUid: 'owner',
      senderName: 'Deneme',
      text: 'Selam kovan!',
      fotoYolu: null,
      createdAt: serverTimestamp(),
    };

    await assertSucceeds(setDoc(doc(db, 'hives/shared/messages/valid'), message));
    await assertFails(
      setDoc(doc(db, 'hives/shared/messages/too-long'), {
        ...message,
        text: 'a'.repeat(501),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'hives/shared/messages/spoofed'), {
        ...message,
        senderName: 'Başka biri',
      }),
    );
    await assertFails(
      setDoc(doc(db, 'hives/shared/messages/wrong-photo'), {
        ...message,
        text: '',
        fotoYolu: 'hives/private/messages/wrong-photo/photo.jpg',
      }),
    );
  });

  it('mesajın doğrudan değiştirilmesine/silinmesine ve kovanın değiştirilmesine izin vermez', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertFails(
      setDoc(doc(db, 'hives/shared/messages/existing'), {
        senderUid: 'owner',
        senderName: 'Deneme',
        text: 'Değiştirildi',
        fotoYolu: null,
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(setDoc(doc(db, 'hives/shared'), { uyeler: ['owner'] }));
  });

  it('üyeler var olan mesajı bildirebilir, kayıp mesajı bildiremez', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertSucceeds(
      setDoc(doc(db, 'hives/shared/reports/report-1'), {
        mesajId: 'existing',
        bildirenUid: 'owner',
        olusturmaZamani: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(db, 'hives/shared/reports/report-2'), {
        mesajId: 'missing',
        bildirenUid: 'owner',
        olusturmaZamani: serverTimestamp(),
      }),
    );
  });
});
