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
  it('kullanıcı kendi profilini, gününü, planını ve rozetlerini okuyabilir', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertSucceeds(getDoc(doc(db, 'users/owner')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/days/2026-07-14')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/plans/2026-07-14')));
    await assertSucceeds(getDoc(doc(db, 'users/owner/badges/weekly-water_2026-07-13')));
  });

  it('başka kullanıcının özel belgeleri okunamaz', async () => {
    const db = environment.authenticatedContext('visitor').firestore();

    await assertFails(getDoc(doc(db, 'users/owner')));
    await assertFails(getDoc(doc(db, 'users/owner/days/2026-07-14')));
    await assertFails(getDoc(doc(db, 'users/owner/plans/2026-07-14')));
    await assertFails(getDoc(doc(db, 'users/owner/badges/weekly-water_2026-07-13')));
  });

  it('profil, seri, gün, plan ve rozet belgeleri istemciden yazılamaz', async () => {
    const db = environment.authenticatedContext('owner').firestore();

    await assertFails(setDoc(doc(db, 'users/owner'), { streak: { güncel: 99 } }));
    await assertFails(setDoc(doc(db, 'users/owner/days/2026-07-14'), { adim: 99_000 }));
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
