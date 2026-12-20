import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebase';
import type {
  CompleteProfileInput,
  HiveDetails,
  SaveDayInput,
  SaveDayResult,
} from './contracts';

const functions = getFunctions(app, 'europe-west1');

if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

export async function completeProfile(data: CompleteProfileInput): Promise<void> {
  const call = httpsCallable<CompleteProfileInput, { ok: boolean }>(functions, 'completeProfile');
  await call(data);
}

export async function saveDay(data: SaveDayInput): Promise<SaveDayResult> {
  const call = httpsCallable<SaveDayInput, SaveDayResult>(functions, 'saveDay');
  const result = await call(data);
  return result.data;
}

export async function createHive(data: { ad: string; minStreak: number }): Promise<{
  hiveId: string;
  davetKodu: string;
}> {
  const call = httpsCallable<typeof data, { hiveId: string; davetKodu: string }>(
    functions,
    'createHive',
  );
  return (await call(data)).data;
}

export async function joinHive(davetKodu: string): Promise<void> {
  const call = httpsCallable<{ davetKodu: string }, { ok: boolean }>(functions, 'joinHive');
  await call({ davetKodu });
}

export async function leaveHive(hiveId: string): Promise<void> {
  const call = httpsCallable<{ hiveId: string }, { ok: boolean }>(functions, 'leaveHive');
  await call({ hiveId });
}

export async function updateHiveMinimum(hiveId: string, minStreak: number): Promise<void> {
  const call = httpsCallable<{ hiveId: string; minStreak: number }, { ok: boolean }>(
    functions,
    'updateHiveMinimum',
  );
  await call({ hiveId, minStreak });
}

export async function deleteHive(hiveId: string): Promise<void> {
  const call = httpsCallable<{ hiveId: string }, { ok: boolean }>(functions, 'deleteHive');
  await call({ hiveId });
}

export async function getHiveDetails(hiveId: string): Promise<HiveDetails> {
  const call = httpsCallable<{ hiveId: string }, HiveDetails>(functions, 'getHiveDetails');
  return (await call({ hiveId })).data;
}

export async function deleteHiveMessage(hiveId: string, messageId: string): Promise<void> {
  const call = httpsCallable<
    { hiveId: string; messageId: string },
    { ok: boolean }
  >(functions, 'deleteHiveMessage');
  await call({ hiveId, messageId });
}
