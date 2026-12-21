import type { DocumentReference } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './admin';
import type { BehaviorDay } from './behavior';
import { isValidDailyRecord, loadBehaviorHistory } from './honeyTwinData';
import { getDayKeyForTime } from './streak';
import { requireInteger, requirePasswordAccount, requireRecord, requireText } from './validation';

const region = 'europe-west1';
const defaultTimeZone = 'Europe/Istanbul';
const currentStepGoal = 8_000;
const minimumStepGoal = 1;
const maximumStepGoal = 100_000;

export type ScenarioDuration = 7 | 14;

export interface WhatIfOutcome {
  dayIndex: number;
  dayKey: string;
  stepCompleted: boolean;
  recordedAtMs: number;
}

export interface WhatIfExperiment {
  status: 'active';
  startDayKey: string;
  startedAtMs: number;
}

export interface WhatIfScenario {
  id: string;
  schemaVersion: 1;
  type: 'hypothetical_plan';
  createdAtMs: number;
  stepGoal: number;
  durationDays: ScenarioDuration;
  baseline: {
    stepGoal: number;
    averageSteps7d: number | null;
    recordedDays7d: number;
    historicalDaysAtCurrentGoal7d: number;
    historicalDaysAtScenarioGoal7d: number;
  };
  comparison: {
    dailyGoalDifference: number;
    currentPlanStepTotal: number;
    scenarioPlanStepTotal: number;
    planStepTotalDifference: number;
    scenarioGoalGapFromAverage: number | null;
  };
  planDays: Array<{ dayIndex: number; stepGoal: number }>;
  predictionStatus: 'not_available';
  experiment: WhatIfExperiment | null;
}

function shiftDay(dayKey: string, offset: number): string {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

function isDayKey(dayKey: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) {
    return false;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === dayKey;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function buildHypotheticalScenario(
  input: {
    id: string;
    stepGoal: number;
    durationDays: number;
    todayKey: string;
    records: BehaviorDay[];
    createdAtMs?: number;
  },
): WhatIfScenario {
  const { id, stepGoal, durationDays, todayKey, records } = input;
  if (!Number.isSafeInteger(stepGoal) || stepGoal < minimumStepGoal || stepGoal > maximumStepGoal) {
    throw new RangeError('stepGoal must be an integer between 1 and 100000.');
  }
  if (durationDays !== 7 && durationDays !== 14) {
    throw new RangeError('durationDays must be 7 or 14.');
  }
  if (!isDayKey(todayKey)) {
    throw new RangeError('todayKey must be a valid YYYY-MM-DD date.');
  }

  const firstDay = shiftDay(todayKey, -6);
  const recentByDay = new Map(
    records
      .filter((record) => record.dayKey >= firstDay && record.dayKey <= todayKey)
      .map((record) => [record.dayKey, record]),
  );
  const recentRecords = [...recentByDay.values()];
  const averageSteps7d =
    recentRecords.length === 0
      ? null
      : Math.round(
          (recentRecords.reduce((total, record) => total + record.adim, 0) /
            recentRecords.length) *
            10,
        ) / 10;

  return {
    id,
    schemaVersion: 1,
    type: 'hypothetical_plan',
    createdAtMs: input.createdAtMs ?? Date.now(),
    stepGoal,
    durationDays,
    baseline: {
      stepGoal: currentStepGoal,
      averageSteps7d,
      recordedDays7d: recentRecords.length,
      historicalDaysAtCurrentGoal7d: recentRecords.filter(
        (record) => record.adim >= currentStepGoal,
      ).length,
      historicalDaysAtScenarioGoal7d: recentRecords.filter(
        (record) => record.adim >= stepGoal,
      ).length,
    },
    comparison: {
      dailyGoalDifference: stepGoal - currentStepGoal,
      currentPlanStepTotal: currentStepGoal * durationDays,
      scenarioPlanStepTotal: stepGoal * durationDays,
      planStepTotalDifference: (stepGoal - currentStepGoal) * durationDays,
      scenarioGoalGapFromAverage:
        averageSteps7d === null ? null : Math.round((stepGoal - averageSteps7d) * 10) / 10,
    },
    planDays: Array.from({ length: durationDays }, (_, index) => ({
      dayIndex: index + 1,
      stepGoal,
    })),
    predictionStatus: 'not_available',
    experiment: null,
  };
}

function requireOnlyKeys(data: Record<string, unknown>, keys: string[]): void {
  if (Object.keys(data).some((key) => !keys.includes(key))) {
    throw new HttpsError('invalid-argument', 'İstek beklenmeyen alanlar içeriyor.');
  }
}

function getSimulationCollection(uid: string) {
  return db
    .collection('users')
    .doc(uid)
    .collection('honeyTwin')
    .doc('profile')
    .collection('simulations');
}

async function getUserDayContext(uid: string): Promise<{
  userRef: DocumentReference;
  todayKey: string;
}> {
  const userRef = db.collection('users').doc(uid);
  const userSnapshot = await userRef.get();
  if (!userSnapshot.exists) {
    throw new HttpsError('failed-precondition', 'Önce profilini tamamlamalısın.');
  }

  const timeZone = userSnapshot.get('zamanDilimi');
  try {
    return {
      userRef,
      todayKey: getDayKeyForTime(
        new Date(),
        typeof timeZone === 'string' ? timeZone : defaultTimeZone,
      ),
    };
  } catch (error) {
    if (error instanceof RangeError) {
      throw new HttpsError('data-loss', 'Kayıtlı saat dilimi geçersiz.');
    }
    throw error;
  }
}

async function loadScenarioDetails(
  simulationRef: DocumentReference,
  id: string,
): Promise<WhatIfScenario & { actualOutcomes: WhatIfOutcome[] }> {
  const [scenarioSnapshot, outcomesSnapshot] = await Promise.all([
    simulationRef.get(),
    simulationRef.collection('outcomes').orderBy('dayIndex', 'asc').get(),
  ]);
  if (!scenarioSnapshot.exists) {
    throw new HttpsError('not-found', 'Senaryo bulunamadı.');
  }
  return {
    ...(scenarioSnapshot.data() as Omit<WhatIfScenario, 'id'>),
    id,
    actualOutcomes: outcomesSnapshot.docs.map(
      (outcome) => outcome.data() as WhatIfOutcome,
    ),
  };
}

function parseSimulationId(data: Record<string, unknown>): string {
  const id = requireText(data, 'simulationId', 20);
  if (!/^[A-Za-z0-9]{20}$/.test(id)) {
    throw new HttpsError('invalid-argument', 'Senaryo kimliği geçersiz.');
  }
  return id;
}

function parseExperiment(value: unknown): WhatIfExperiment | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    !isRecord(value) ||
    value.status !== 'active' ||
    typeof value.startDayKey !== 'string' ||
    !isDayKey(value.startDayKey) ||
    typeof value.startedAtMs !== 'number'
  ) {
    throw new HttpsError('data-loss', 'Senaryo deneme bilgisi okunamadı.');
  }
  return {
    status: 'active',
    startDayKey: value.startDayKey,
    startedAtMs: value.startedAtMs,
  };
}

export const createWhatIfScenario = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  requireOnlyKeys(data, ['stepGoal', 'durationDays']);
  const stepGoal = requireInteger(data, 'stepGoal', minimumStepGoal, maximumStepGoal);
  const durationDays = requireInteger(data, 'durationDays', 7, 14);
  if (durationDays !== 7 && durationDays !== 14) {
    throw new HttpsError('invalid-argument', 'Senaryo süresi 7 veya 14 gün olmalıdır.');
  }

  const { todayKey } = await getUserDayContext(uid);
  const { records } = await loadBehaviorHistory(uid, todayKey);
  const simulationRef = getSimulationCollection(uid).doc();
  const scenario = buildHypotheticalScenario({
    id: simulationRef.id,
    stepGoal,
    durationDays,
    todayKey,
    records,
  });
  await simulationRef.create(scenario);
  return { ...scenario, actualOutcomes: [] };
});

export const listWhatIfScenarios = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  requireOnlyKeys(data, []);
  const snapshot = await getSimulationCollection(uid)
    .orderBy('createdAtMs', 'desc')
    .limit(30)
    .get();
  return {
    scenarios: snapshot.docs.map((document) => ({
      ...(document.data() as Omit<WhatIfScenario, 'id'>),
      id: document.id,
    })),
  };
});

export const getWhatIfScenario = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  requireOnlyKeys(data, ['simulationId']);
  const id = parseSimulationId(data);
  return loadScenarioDetails(getSimulationCollection(uid).doc(id), id);
});

export const startWhatIfExperiment = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  requireOnlyKeys(data, ['simulationId']);
  const id = parseSimulationId(data);
  const { todayKey } = await getUserDayContext(uid);
  const simulationRef = getSimulationCollection(uid).doc(id);
  const experiment: WhatIfExperiment = {
    status: 'active',
    startDayKey: todayKey,
    startedAtMs: Date.now(),
  };

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(simulationRef);
    if (!snapshot.exists) {
      throw new HttpsError('not-found', 'Senaryo bulunamadı.');
    }
    if (parseExperiment(snapshot.get('experiment'))) {
      throw new HttpsError('failed-precondition', 'Bu senaryo denemesi zaten başlatılmış.');
    }
    transaction.update(simulationRef, { experiment });
  });
  return loadScenarioDetails(simulationRef, id);
});

export const recordWhatIfOutcome = onCall({ region }, async (request) => {
  const uid = requirePasswordAccount(request);
  const data = requireRecord(request.data);
  requireOnlyKeys(data, ['simulationId', 'dayIndex']);
  const id = parseSimulationId(data);
  const dayIndex = requireInteger(data, 'dayIndex', 1, 14);
  const { userRef, todayKey } = await getUserDayContext(uid);
  const simulationRef = getSimulationCollection(uid).doc(id);

  const outcome = await db.runTransaction(async (transaction) => {
    const scenarioSnapshot = await transaction.get(simulationRef);
    if (!scenarioSnapshot.exists) {
      throw new HttpsError('not-found', 'Senaryo bulunamadı.');
    }

    const scenario = scenarioSnapshot.data() as Omit<WhatIfScenario, 'id'>;
    const experiment = parseExperiment(scenario.experiment);
    if (!experiment) {
      throw new HttpsError('failed-precondition', 'Önce senaryo denemesini başlatmalısın.');
    }
    if (dayIndex > scenario.durationDays) {
      throw new HttpsError('invalid-argument', 'Gün numarası senaryo süresini aşıyor.');
    }

    const dayKey = shiftDay(experiment.startDayKey, dayIndex - 1);
    if (dayKey > todayKey) {
      throw new HttpsError('failed-precondition', 'Bu günün kaydı henüz oluşmadı.');
    }

    const outcomeRef = simulationRef.collection('outcomes').doc(String(dayIndex).padStart(2, '0'));
    const dayRef = userRef.collection('days').doc(dayKey);
    const [existingOutcome, daySnapshot] = await Promise.all([
      transaction.get(outcomeRef),
      transaction.get(dayRef),
    ]);
    if (existingOutcome.exists) {
      return existingOutcome.data() as WhatIfOutcome;
    }
    const dailyRecord = daySnapshot.data();
    if (!dailyRecord || dailyRecord.kaydedildi !== true) {
      throw new HttpsError('failed-precondition', 'Önce bu günün kaydını tamamlamalısın.');
    }
    if (!isValidDailyRecord(dailyRecord)) {
      throw new HttpsError('data-loss', 'Günlük kayıt doğrulanamadı.');
    }

    const savedOutcome: WhatIfOutcome = {
      dayIndex,
      dayKey,
      stepCompleted: dailyRecord.adim >= scenario.stepGoal,
      recordedAtMs: Date.now(),
    };
    transaction.create(outcomeRef, savedOutcome);
    return savedOutcome;
  });

  return { outcome, scenario: await loadScenarioDetails(simulationRef, id) };
});
