import { describe, expect, it } from 'vitest';
import exercisesData from './data/alistirmalar.json';
import { EXERCISE_INFO, getExerciseInfo } from './exerciseInfo';

describe('exercise information', () => {
  it('provides a body-area illustration target and explanation for every listed exercise', () => {
    for (const exercise of exercisesData.hareketler) {
      const info = getExerciseInfo(exercise.id);
      expect(info.regions.length, exercise.id).toBeGreaterThan(0);
      expect(info.purpose.trim(), exercise.id).not.toBe('');
    }

    expect(Object.keys(EXERCISE_INFO)).toHaveLength(exercisesData.hareketler.length);
  });
});
