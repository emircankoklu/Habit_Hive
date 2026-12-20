import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';

const projectId = 'demo-habithive';
let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
    },
    storage: {
      rules: await readFile(new URL('../storage.rules', import.meta.url), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.clearStorage();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/member'), { ad: 'Kovan Üyesi', admin: false });
    await setDoc(doc(db, 'users/outsider'), { ad: 'Dışarıdan', admin: false });
    await setDoc(doc(db, 'hives/shared'), {
      kurucuUid: 'member',
      uyeler: ['member'],
      siliniyor: false,
    });
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe('Cloud Storage kovan fotoğrafı kuralları', () => {
  it('kullanıcı kendi profil fotoğrafını yükleyip okuyabilir', async () => {
    const storage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const avatar = ref(storage, 'users/member/avatar.jpg');

    await assertSucceeds(
      uploadBytes(avatar, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
    const downloaded = await assertSucceeds(getBytes(avatar));
    expect(downloaded.byteLength).toBe(256);
  });

  it('kullanıcı başka bir hesabın profil fotoğrafını okuyamaz veya değiştiremez', async () => {
    const ownerStorage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const otherStorage = environment.authenticatedContext('outsider').storage('gs://demo-habithive.appspot.com');
    const ownerAvatar = ref(ownerStorage, 'users/member/avatar.jpg');
    const otherAvatar = ref(otherStorage, 'users/member/avatar.jpg');

    await assertSucceeds(
      uploadBytes(ownerAvatar, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
    await assertFails(getBytes(otherAvatar));
    await assertFails(
      uploadBytes(otherAvatar, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
  });

  it('profil fotoğrafı için 5 MB sınırını ve JPEG türünü uygular', async () => {
    const storage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const tooLarge = ref(storage, 'users/member/avatar.jpg');
    const wrongType = ref(storage, 'users/member/avatar.jpg');

    await assertFails(
      uploadBytes(tooLarge, new Uint8Array(5 * 1024 * 1024 + 1), {
        contentType: 'image/jpeg',
      }),
    );
    await assertFails(
      uploadBytes(wrongType, new Uint8Array(256), { contentType: 'image/png' }),
    );
  });

  it('kovan üyesi 5 MB altı görsel yükleyebilir ve okuyabilir', async () => {
    const storage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const photo = ref(storage, 'hives/shared/messages/message-1/photo.jpg');

    await assertSucceeds(
      uploadBytes(photo, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
    const downloaded = await assertSucceeds(getBytes(photo));
    expect(downloaded.byteLength).toBe(256);
  });

  it('kovan üyesi olmayan kullanıcı fotoğrafı okuyamaz veya yükleyemez', async () => {
    const memberStorage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const outsiderStorage = environment.authenticatedContext('outsider').storage('gs://demo-habithive.appspot.com');
    const ownerPhoto = ref(memberStorage, 'hives/shared/messages/message-2/photo.jpg');
    const outsiderPhoto = ref(outsiderStorage, 'hives/shared/messages/message-2/photo.jpg');

    await assertSucceeds(
      uploadBytes(ownerPhoto, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
    await assertFails(getBytes(outsiderPhoto));
    await assertFails(
      uploadBytes(outsiderPhoto, new Uint8Array(256), { contentType: 'image/jpeg' }),
    );
  });

  it('5 MB üzerindeki dosyaları ve görsel olmayan MIME türlerini reddeder', async () => {
    const storage = environment.authenticatedContext('member').storage('gs://demo-habithive.appspot.com');
    const tooLarge = ref(storage, 'hives/shared/messages/large/photo.jpg');
    const notImage = ref(storage, 'hives/shared/messages/document/photo.jpg');

    await assertFails(
      uploadBytes(tooLarge, new Uint8Array(5 * 1024 * 1024 + 1), {
        contentType: 'image/jpeg',
      }),
    );
    await assertFails(
      uploadBytes(notImage, new Uint8Array(256), { contentType: 'application/pdf' }),
    );
  });
});
