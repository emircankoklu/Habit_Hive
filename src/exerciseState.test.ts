import { describe, expect, it } from 'vitest';
import type { JointAngles } from './computerVision';
import exercisesData from './data/alistirmalar.json';
import {
  ExerciseStateMachine,
  getExerciseLandmarkIndices,
  getRepetitionPraise,
  type ExerciseDefinition,
} from './exerciseState';

const exercise: ExerciseDefinition = {
  id: 'test-movement',
  ad: 'Test hareketi',
  kategori: 'basit_ev_egzersizleri',
  tamAyarli: true,
  videoYolu: '',
  kameraYonu: 'on',
  aciklama: '',
  animasyonTipi: '',
  varsayilanTekrar: 4,
  gerekenNoktalar: [],
  asamalar: [{
    ad: 'Hedef pozisyon',
    tutmaSuresiMs: 100,
    hedefler: [{ olcum: 'solDiz', min: 100, max: 120 }],
  }],
  hataKurallari: [],
};

function createAngles(kneeAngle: number): JointAngles {
  return {
    solOmuz: 0,
    sagOmuz: 0,
    solDirsek: 0,
    sagDirsek: 0,
    solKalca: 0,
    sagKalca: 0,
    solDiz: kneeAngle,
    sagDiz: 0,
    govdeEgimi: 0,
    omuzSeviyeFarki: 0,
    omuzKulakMesafesi: 0,
    kollarArasiMesafeOrani: 0,
    dizKalcaOrani: 0,
  };
}

describe('ExerciseStateMachine', () => {
  it('returns the requested four-repetition encouragement milestones', () => {
    expect(getRepetitionPraise(1, 4)).toBe('Mükemmel gidiyorsun!');
    expect(getRepetitionPraise(2, 4)).toBe('Yarısı tamam!');
    expect(getRepetitionPraise(3, 4)).toBe('Müthişsin!');
    expect(getRepetitionPraise(4, 4)).toBe('You came, you saw, you do your sport!');
  });

  it('requires all landmarks needed by the selected measurements', () => {
    const chairSquat = exercisesData.hareketler.find(({ id }) => id === 'ev-sandalye-kalkis');
    expect(chairSquat).toBeDefined();
    const requiredLandmarks = getExerciseLandmarkIndices(chairSquat as ExerciseDefinition);

    expect(chairSquat?.gerekenNoktalar).not.toContain(27);
    expect(requiredLandmarks).toContain(27);

    const shoulderShrug = exercisesData.hareketler.find(({ id }) => id === 'masa-omuz-yukari');
    expect(shoulderShrug).toBeDefined();
    const shrugLandmarks = getExerciseLandmarkIndices(shoulderShrug as ExerciseDefinition);
    expect(shrugLandmarks).toContain(7);
    expect(shrugLandmarks).toContain(8);

    const machine = new ExerciseStateMachine(shoulderShrug as ExerciseDefinition);
    const relaxed = { ...createAngles(180), omuzKulakMesafesi: 0.8 };
    const shrugged = { ...createAngles(180), omuzKulakMesafesi: 0.4 };
    expect(machine.update(relaxed, 1000).currentPhase).toBe('baslangic');
    expect(machine.update(shrugged, 1100).currentPhase).toBe('hareket');
  });

  it('counts once only after the target hold and a return to the start pose', () => {
    const machine = new ExerciseStateMachine(exercise);
    const active = createAngles(110);
    const resting = createAngles(180);

    expect(machine.update(active, 1000).count).toBe(0);
    expect(machine.update(active, 1050).currentPhase).toBe('tutma');
    expect(machine.update(active, 1100).currentPhase).toBe('donus');
    expect(machine.update(active, 1200).count).toBe(0);
    expect(machine.update(active, 1300).count).toBe(0);
    expect(machine.update(resting, 1350).count).toBe(1);
    expect(machine.update(resting, 1400).count).toBe(1);
  });

  it('does not count an incomplete hold and permits the next complete cycle', () => {
    const machine = new ExerciseStateMachine(exercise);
    const active = createAngles(110);
    const resting = createAngles(180);

    machine.update(active, 1000);
    machine.update(active, 1050);
    expect(machine.update(resting, 1075).count).toBe(0);

    machine.update(active, 1100);
    machine.update(active, 1150);
    expect(machine.update(active, 1200).currentPhase).toBe('donus');
    expect(machine.update(resting, 1250).count).toBe(1);
  });

  it('applies the configured angle tolerance to target bounds', () => {
    const machine = new ExerciseStateMachine(exercise, 5);
    const nearTarget = createAngles(96);

    expect(machine.update(nearTarget, 1000).currentPhase).toBe('hareket');
  });

  it('does not apply degree tolerance to normalized distance ratios', () => {
    const ratioExercise: ExerciseDefinition = {
      ...exercise,
      asamalar: [{
        ad: 'Kolları çaprazla',
        tutmaSuresiMs: 100,
        hedefler: [{ olcum: 'kollarArasiMesafeOrani', min: 0.15, max: 0.75 }],
      }],
    };
    const machine = new ExerciseStateMachine(ratioExercise, 5);
    const restingArms = { ...createAngles(180), kollarArasiMesafeOrani: 1 };

    expect(machine.update(restingArms, 1000).currentPhase).toBe('baslangic');
  });
});
