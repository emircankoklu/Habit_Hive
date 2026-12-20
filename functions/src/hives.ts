import { getStorage } from 'firebase-admin/storage';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin';
import { getDayKeyForTime } from './streak';
import {
  requireInteger,
  requirePasswordAccount,
  requireRecord,
  requireText,
} from './validation';

const region = 'europe-west1';
const maximumHiveMembers = 15;
const defaultTimeZone = 'Europe/Istanbul';

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function requireHiveMembers(value: unknown): string[] {
  if (!isStringArray(value)) {
    throw new HttpsError('data-loss', 'Kovan üyeleri okunamadı.');
  }
  return value;
}

function readStreak(value: unknown): number {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    typeof (value as Record<string, unknown>).güncel !== 'number'
  ) {
    return 0;
  }
  return (value as Record<string, number>).güncel;
}

function readCells(value: number, target: number): number {
  return Math.min(4, Math.floor((value / target) * 4));
}

async function removeHiveChildren(hiveId: string): Promise<void> {
  const hiveRef = db.collection('hives').doc(hiveId);
  const messagesRef = hiveRef.collection('messages');
  while (true) {
    const messages = await messagesRef.orderBy(FieldPath.documentId()).limit(400).get();
    if (messages.empty) {
      break;
    }
    const photoPaths = messages.docs
      .map((message) => message.get('fotoYolu'))
      .filter((path): path is string => typeof path === 'string');
    await Promise.all(
      photoPaths.map((path) =>
        getStorage().bucket().file(path).delete({ ignoreNotFound: true }),
      ),
    );
    const batch = db.batch();
    for (const message of messages.docs) {
      batch.delete(message.ref);
    }
    await batch.commit();
  }

  const reportsRef = hiveRef.collection('reports');
  while (true) {
    const reports = await reportsRef.orderBy(FieldPath.documentId()).limit(400).get();
    if (reports.empty) {
      break;
    }
    const batch = db.batch();
    for (const report of reports.docs) {
      batch.delete(report.ref);
    }
    await batch.commit();
  }
}

export const createHive = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const ad = requireText(data, 'ad', 40);
  const minStreak = requireInteger(data, 'minStreak', 0, Number.MAX_SAFE_INTEGER);
  if (ad.length < 2) {
    throw new HttpsError('invalid-argument', 'Kovan adı en az 2 karakter olmalı.');
  }

  const userRef = db.collection('users').doc(uid);
  const hiveRef = db.collection('hives').doc();
  await db.runTransaction(async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) {
      throw new HttpsError('failed-precondition', 'Önce profilini tamamlamalısın.');
    }
    const admin = userSnapshot.get('admin') === true;
    if (!admin && readStreak(userSnapshot.get('streak')) < 7) {
      throw new HttpsError('failed-precondition', 'Kovan kurmak için 7 günlük seriye ulaşmalısın.');
    }

    transaction.create(hiveRef, {
      ad,
      kurucuUid: uid,
      minStreak,
      uyeler: [uid],
      davetKodu: hiveRef.id,
      olusturmaZamani: FieldValue.serverTimestamp(),
      siliniyor: false,
    });
  });

  return { hiveId: hiveRef.id, davetKodu: hiveRef.id };
});

export const joinHive = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const inviteCode = requireText(data, 'davetKodu', 128);
  const hiveRef = db.collection('hives').doc(inviteCode);
  const userRef = db.collection('users').doc(uid);

  await db.runTransaction(async (transaction) => {
    const [hiveSnapshot, userSnapshot] = await Promise.all([
      transaction.get(hiveRef),
      transaction.get(userRef),
    ]);
    if (!hiveSnapshot.exists || hiveSnapshot.get('siliniyor') === true) {
      throw new HttpsError('not-found', 'Bu davet koduyla açık bir kovan bulunamadı.');
    }
    if (!userSnapshot.exists) {
      throw new HttpsError('failed-precondition', 'Önce profilini tamamlamalısın.');
    }

    const members = requireHiveMembers(hiveSnapshot.get('uyeler'));
    if (members.includes(uid)) {
      return;
    }
    if (members.length >= maximumHiveMembers) {
      throw new HttpsError('resource-exhausted', 'Bu kovan 15 üyeye ulaşmış.');
    }
    const minStreak = hiveSnapshot.get('minStreak');
    if (typeof minStreak !== 'number' || readStreak(userSnapshot.get('streak')) < minStreak) {
      throw new HttpsError(
        'failed-precondition',
        `Bu kovana katılmak için en az ${typeof minStreak === 'number' ? minStreak : 0} günlük seri gerekli.`,
      );
    }
    transaction.update(hiveRef, { uyeler: [...members, uid] });
  });

  return { ok: true, hiveId: hiveRef.id };
});

export const leaveHive = onCall({ region, timeoutSeconds: 300 }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const hiveId = requireText(data, 'hiveId', 128);
  const hiveRef = db.collection('hives').doc(hiveId);
  let removeChildren = false;

  await db.runTransaction(async (transaction) => {
    const hiveSnapshot = await transaction.get(hiveRef);
    if (!hiveSnapshot.exists) {
      throw new HttpsError('not-found', 'Kovan bulunamadı.');
    }
    const members = requireHiveMembers(hiveSnapshot.get('uyeler'));
    if (!members.includes(uid)) {
      throw new HttpsError('permission-denied', 'Bu kovanın üyesi değilsin.');
    }
    const remaining = members.filter((member) => member !== uid);
    if (remaining.length === 0) {
      transaction.delete(hiveRef);
      removeChildren = true;
      return;
    }

    const updates: Record<string, unknown> = { uyeler: remaining };
    if (hiveSnapshot.get('kurucuUid') === uid) {
      updates.kurucuUid = remaining[0];
    }
    transaction.update(hiveRef, updates);
  });

  if (removeChildren) {
    await removeHiveChildren(hiveId);
  }
  return { ok: true };
});

export const updateHiveMinimum = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const hiveId = requireText(data, 'hiveId', 128);
  const minStreak = requireInteger(data, 'minStreak', 0, Number.MAX_SAFE_INTEGER);
  const hiveRef = db.collection('hives').doc(hiveId);
  const userRef = db.collection('users').doc(uid);

  await db.runTransaction(async (transaction) => {
    const [hiveSnapshot, userSnapshot] = await Promise.all([
      transaction.get(hiveRef),
      transaction.get(userRef),
    ]);
    if (!hiveSnapshot.exists || hiveSnapshot.get('siliniyor') === true) {
      throw new HttpsError('not-found', 'Kovan bulunamadı.');
    }
    if (
      hiveSnapshot.get('kurucuUid') !== uid &&
      userSnapshot.get('admin') !== true
    ) {
      throw new HttpsError('permission-denied', 'Yalnızca kovan kurucusu bu ayarı değiştirebilir.');
    }
    transaction.update(hiveRef, { minStreak });
  });

  return { ok: true };
});

export const deleteHive = onCall({ region, timeoutSeconds: 300 }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const hiveId = requireText(data, 'hiveId', 128);
  const hiveRef = db.collection('hives').doc(hiveId);
  const userRef = db.collection('users').doc(uid);

  await db.runTransaction(async (transaction) => {
    const [hiveSnapshot, userSnapshot] = await Promise.all([
      transaction.get(hiveRef),
      transaction.get(userRef),
    ]);
    if (!hiveSnapshot.exists) {
      throw new HttpsError('not-found', 'Kovan bulunamadı.');
    }
    const isFounder = hiveSnapshot.get('kurucuUid') === uid;
    const isAdmin = userSnapshot.get('admin') === true;
    if (!isFounder && !isAdmin) {
      throw new HttpsError('permission-denied', 'Kovanı yalnızca kurucusu veya yönetici silebilir.');
    }
    transaction.update(hiveRef, { siliniyor: true });
  });

  await removeHiveChildren(hiveId);
  await hiveRef.delete();
  return { ok: true };
});

export const getHiveDetails = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const hiveId = requireText(data, 'hiveId', 128);
  const hiveRef = db.collection('hives').doc(hiveId);
  const hiveSnapshot = await hiveRef.get();
  if (!hiveSnapshot.exists || hiveSnapshot.get('siliniyor') === true) {
    throw new HttpsError('not-found', 'Kovan bulunamadı.');
  }
  const members = requireHiveMembers(hiveSnapshot.get('uyeler'));
  if (!members.includes(uid)) {
    throw new HttpsError('permission-denied', 'Bu kovanın üyesi değilsin.');
  }

  let totalCells = 0;
  const now = new Date();
  const memberProgress = await Promise.all(
    members.map(async (memberUid) => {
      const userRef = db.collection('users').doc(memberUid);
      const userSnapshot = await userRef.get();
      const rawTimeZone = userSnapshot.get('zamanDilimi');
      const timeZone = typeof rawTimeZone === 'string' ? rawTimeZone : defaultTimeZone;
      let dayKey = getDayKeyForTime(now, defaultTimeZone);
      try {
        dayKey = getDayKeyForTime(now, timeZone);
      } catch {
        console.warn('Kovan üyesinin saat dilimi okunamadı; varsayılan kullanılacak.', memberUid);
      }
      const daySnapshot = await userRef.collection('days').doc(dayKey).get();
      const adim = typeof daySnapshot.get('adim') === 'number' ? daySnapshot.get('adim') : 0;
      const su = typeof daySnapshot.get('su') === 'number' ? daySnapshot.get('su') : 0;
      const ogun = typeof daySnapshot.get('ogun') === 'number' ? daySnapshot.get('ogun') : 0;
      const cells = {
        adim: readCells(adim, 8_000),
        su: readCells(su, 8),
        ogun: readCells(ogun, 3),
      };
      totalCells += cells.adim + cells.su + cells.ogun;

      const streak = userSnapshot.get('streak');
      return {
        uid: memberUid,
        ad: typeof userSnapshot.get('ad') === 'string' ? userSnapshot.get('ad') : 'Arı dostu',
        streak:
          typeof streak === 'object' && streak !== null && typeof (streak as Record<string, unknown>).güncel === 'number'
            ? (streak as Record<string, number>).güncel
            : 0,
        adim,
        su,
        ogun,
        hucreler: cells,
      };
    }),
  );
  const honeyPercent =
    memberProgress.length > 0
      ? Math.round((totalCells / (memberProgress.length * 12)) * 100)
      : 0;

  return {
    hive: {
      id: hiveSnapshot.id,
      ad: hiveSnapshot.get('ad'),
      kurucuUid: hiveSnapshot.get('kurucuUid'),
      minStreak: hiveSnapshot.get('minStreak'),
      uyeler: members,
      davetKodu: hiveSnapshot.get('davetKodu'),
      olusturmaZamani: hiveSnapshot.get('olusturmaZamani')?.toDate?.().toISOString?.() ?? null,
    },
    uyeler: memberProgress,
    ortakBalYuzdesi: honeyPercent,
  };
});

export const deleteHiveMessage = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  const hiveId = requireText(data, 'hiveId', 128);
  const messageId = requireText(data, 'messageId', 128);
  const hiveRef = db.collection('hives').doc(hiveId);
  const messageRef = hiveRef.collection('messages').doc(messageId);
  const userRef = db.collection('users').doc(uid);
  let photoPath: string | null = null;

  await db.runTransaction(async (transaction) => {
    const [hiveSnapshot, messageSnapshot, userSnapshot] = await Promise.all([
      transaction.get(hiveRef),
      transaction.get(messageRef),
      transaction.get(userRef),
    ]);
    if (
      !hiveSnapshot.exists ||
      hiveSnapshot.get('siliniyor') === true ||
      !messageSnapshot.exists
    ) {
      throw new HttpsError('not-found', 'Mesaj bulunamadı.');
    }
    const members = requireHiveMembers(hiveSnapshot.get('uyeler'));
    if (!members.includes(uid)) {
      throw new HttpsError('permission-denied', 'Bu kovanın üyesi değilsin.');
    }
    const isAuthor = messageSnapshot.get('senderUid') === uid;
    const isModerator =
      hiveSnapshot.get('kurucuUid') === uid || userSnapshot.get('admin') === true;
    if (!isAuthor && !isModerator) {
      throw new HttpsError('permission-denied', 'Bu mesajı silme iznin yok.');
    }
    const storedPath = messageSnapshot.get('fotoYolu');
    if (typeof storedPath === 'string') {
      const expectedPath = `hives/${hiveId}/messages/${messageId}/photo.jpg`;
      if (storedPath !== expectedPath) {
        throw new HttpsError('data-loss', 'Mesaj fotoğrafının yolu geçersiz.');
      }
      photoPath = storedPath;
    }
    transaction.delete(messageRef);
  });

  if (photoPath) {
    await getStorage().bucket().file(photoPath).delete({ ignoreNotFound: true });
  }
  return { ok: true };
});
