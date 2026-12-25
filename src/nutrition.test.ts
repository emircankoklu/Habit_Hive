import { describe, expect, it } from 'vitest';
import {
  buildBodyProfile,
  calculateBMI,
  calculateCombinedDailyScore,
  calculateDailyCalorieGoal,
  calculateMacroTargets,
  EMPTY_NUTRITION_LOG,
  summarizeNutritionDay,
} from './nutrition';
import { estimateExerciseBurnKcal, READY_MEALS, readyMealToFoodEntry } from './foodCatalog';

describe('Lifesum x HabitHive nutrition engine', () => {
  it('calculates BMI category and healthy weight range accurately', () => {
    const result = calculateBMI(70, 175);
    expect(result.bmi).toBe(22.9);
    expect(result.category).toBe('Normal');
    expect(result.healthyMinKg).toBeLessThan(result.healthyMaxKg);
  });

  it('computes personalized calorie goal and macro targets for weight loss', () => {
    const calories = calculateDailyCalorieGoal({
      age: 26,
      gender: 'erkek',
      weightKg: 82,
      heightCm: 178,
      activityLevel: 'orta',
      goalType: 'kilo_ver',
      weeklyPaceKg: 0.5,
    });
    expect(calories).toBeGreaterThanOrEqual(1450);
    expect(calories).toBeLessThan(2800);

    const macros = calculateMacroTargets(calories);
    expect(macros.protein).toBeGreaterThan(80);
    expect(macros.karb).toBeGreaterThan(100);
    expect(macros.yag).toBeGreaterThan(30);
  });

  it('summarizes meals, burned exercise calories, and combined score', () => {
    const profile = buildBodyProfile({
      age: 24,
      gender: 'kadın',
      heightCm: 165,
      weightKg: 64,
      targetWeightKg: 59,
      goalType: 'kilo_ver',
      weeklyPaceKg: 0.5,
      activityLevel: 'hafif',
    });

    const breakfast = readyMealToFoodEntry(READY_MEALS[0], 'sabah');
    const lunch = readyMealToFoodEntry(READY_MEALS[6], 'ogle');
    const burned = estimateExerciseBurnKcal(4.3, 30, 64);

    const log = {
      ...EMPTY_NUTRITION_LOG,
      yemekler: [breakfast, lunch],
      egzersizler: [{ id: 'ex-1', ad: 'Yürüyüş', sureDk: 30, yakilanKcal: burned, eklenmeZamani: 1 }],
      sebzePorsiyon: 3,
      meyvePorsiyon: 1,
    };

    const summary = summarizeNutritionDay(log, 6000, profile.gunlukKaloriHedefi);
    expect(summary.consumedKcal).toBe(breakfast.kalori + lunch.kalori);
    expect(summary.burnedKcal).toBe(burned + Math.round(6000 * 0.04));
    expect(summary.mealCalories.sabah).toBe(breakfast.kalori);
    expect(summary.mealCalories.ogle).toBe(lunch.kalori);

    const score = calculateCombinedDailyScore({
      habits: { adim: 6000, su: 7, ogun: 2 },
      log,
      calorieGoal: profile.gunlukKaloriHedefi,
      proteinGoal: profile.makroHedefleri.protein,
    });
    expect(score).toBeGreaterThan(50);
    expect(score).toBeLessThanOrEqual(100);
  });
});
