import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

export function requireRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpsError('invalid-argument', 'Gönderilen bilgiler okunamadı.');
  }
  return value as Record<string, unknown>;
}

export function requireText(
  data: Record<string, unknown>,
  key: string,
  maximumLength: number,
): string {
  const value = data[key];
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maximumLength) {
    throw new HttpsError('invalid-argument', 'Lütfen istenen alanları kontrol et.');
  }
  return value.trim();
}

export function requireInteger(
  data: Record<string, unknown>,
  key: string,
  minimum: number,
  maximum: number,
): number {
  const value = data[key];
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new HttpsError('invalid-argument', 'Günlük değerlerden biri geçersiz.');
  }
  return value;
}

export function requirePasswordAccount(request: CallableRequest<unknown>): string {
  const auth = request.auth;
  if (!auth) {
    throw new HttpsError('unauthenticated', 'Devam etmek için oturum açmalısın.');
  }
  if (typeof auth.token.email !== 'string' || auth.token.email.length === 0) {
    throw new HttpsError('failed-precondition', 'Önce e-posta hesabını oluşturmalısın.');
  }
  return auth.uid;
}

export function requireSignedIn(request: CallableRequest<unknown>): string {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Devam etmek için oturum açmalısın.');
  }
  return request.auth.uid;
}
