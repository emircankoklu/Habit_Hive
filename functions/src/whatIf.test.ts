import assert from 'node:assert/strict';
import test from 'node:test';
import type { BehaviorDay } from './behavior';
import { buildHypotheticalScenario } from './whatIf';

function makeDay(dayKey: string, adim: number): BehaviorDay {
  return { dayKey, adim, su: 6, ogun: 3 };
}

test('senaryo ölçülebilir hedef farklarını hesaplar, tahmin üretmez', () => {
  const scenario = buildHypotheticalScenario({
    id: 'scenario-id',
    stepGoal: 5_000,
    durationDays: 7,
    todayKey: '2026-07-14',
    createdAtMs: 100,
    records: [
      makeDay('2026-07-07', 99_000),
      makeDay('2026-07-08', 4_000),
      makeDay('2026-07-13', 8_000),
      makeDay('2026-07-14', 10_000),
      makeDay('2026-07-15', 99_000),
    ],
  });

  assert.equal(scenario.baseline.recordedDays7d, 3);
  assert.equal(scenario.baseline.averageSteps7d, 7_333.3);
  assert.equal(scenario.baseline.historicalDaysAtCurrentGoal7d, 2);
  assert.equal(scenario.baseline.historicalDaysAtScenarioGoal7d, 2);
  assert.equal(scenario.comparison.dailyGoalDifference, -3_000);
  assert.equal(scenario.comparison.currentPlanStepTotal, 56_000);
  assert.equal(scenario.comparison.scenarioPlanStepTotal, 35_000);
  assert.equal(scenario.comparison.planStepTotalDifference, -21_000);
  assert.equal(scenario.comparison.scenarioGoalGapFromAverage, -2_333.3);
  assert.equal(scenario.planDays.length, 7);
  assert.equal(scenario.predictionStatus, 'not_available');
  assert.equal('completionProbability' in scenario, false);
});

test('kayıt yoksa rutin ortalamasını null bırakır, sıfır varsaymaz', () => {
  const scenario = buildHypotheticalScenario({
    id: 'scenario-id',
    stepGoal: 10_000,
    durationDays: 14,
    todayKey: '2026-07-14',
    records: [],
  });

  assert.equal(scenario.baseline.averageSteps7d, null);
  assert.equal(scenario.baseline.recordedDays7d, 0);
  assert.equal(scenario.comparison.scenarioGoalGapFromAverage, null);
  assert.equal(scenario.planDays.length, 14);
});

test('hedef, süre ve tarih sınırlarını doğrular', () => {
  const baseInput = {
    id: 'scenario-id',
    stepGoal: 8_000,
    durationDays: 7 as const,
    todayKey: '2026-07-14',
    records: [],
  };

  assert.throws(() => buildHypotheticalScenario({ ...baseInput, stepGoal: 0 }), RangeError);
  assert.throws(
    () => buildHypotheticalScenario({ ...baseInput, durationDays: 10 }),
    RangeError,
  );
  assert.throws(
    () => buildHypotheticalScenario({ ...baseInput, todayKey: '2026-02-30' }),
    RangeError,
  );
});
