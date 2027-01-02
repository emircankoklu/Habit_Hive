import { registerPlugin } from '@capacitor/core';

interface HabitHiveWidgetPlugin {
  update(options: {
    streak: string;
    calories: string;
    water: string;
    steps: string;
    meals: string;
  }): Promise<{ ok: boolean }>;
}

const HabitHiveWidget = registerPlugin<HabitHiveWidgetPlugin>('HabitHiveWidget');

export async function updateHabitHiveWidget(options: {
  streak: number;
  calories: number;
  calorieGoal: number;
  water: number;
  waterGoal: number;
  steps: number;
  stepGoal: number;
  meals: number;
  mealGoal: number;
}): Promise<void> {
  try {
    await HabitHiveWidget.update({
      streak: `${options.streak} gün seri`,
      calories: `${options.calories} / ${options.calorieGoal.toLocaleString('tr-TR')} kcal`,
      water: `${options.water} / ${options.waterGoal} bardak`,
      steps: `${options.steps} / ${options.stepGoal.toLocaleString('tr-TR')} adım`,
      meals: `${options.meals} / ${options.mealGoal} öğün`,
    });
  } catch {
    // Web preview and unsupported platforms do not have a native widget.
  }
}
