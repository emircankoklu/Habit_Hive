import type { JointAngles } from './computerVision';
import type { AciTuru, KameraYonu } from './egzersizAyarlari';

export type Operator = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export interface ExerciseTarget {
  olcum: AciTuru;
  min: number;
  max: number;
}

export interface ExercisePhase {
  ad: string;
  tutmaSuresiMs: number;
  hedefler: ExerciseTarget[];
}

export interface ErrorRule {
  id: string;
  olcum: AciTuru;
  operator: Operator;
  esik: number;
  mesaj: string;
  oncelik: number;
}

export interface ExerciseDefinition {
  id: string;
  ad: string;
  kategori: string;
  tamAyarli: boolean;
  videoYolu: string;
  kameraYonu: KameraYonu;
  aciklama: string;
  animasyonTipi: string;
  varsayilanTekrar: number;
  gerekenNoktalar: number[];
  asamalar: ExercisePhase[];
  hataKurallari: ErrorRule[];
}

export type MovementPhase = 'baslangic' | 'hareket' | 'tutma' | 'donus';

export interface RepetitionState {
  count: number;
  currentPhase: MovementPhase;
  phaseStartTime: number;
  lastValidPhase: MovementPhase;
  consecutiveInvalidFrames: number;
  totalInvalidFrames: number;
  feedbackMessage: string | null;
  formErrors: string[];
}

export interface WorkoutSession {
  exerciseId: string;
  exerciseName: string;
  targetRepetitions: number;
  startTime: number;
  endTime: number | null;
  completedRepetitions: number;
  durationMs: number;
  completed: boolean;
}

const measurementLandmarks: Record<AciTuru, number[]> = {
  solOmuz: [23, 11, 13],
  sagOmuz: [24, 12, 14],
  solDirsek: [11, 13, 15],
  sagDirsek: [12, 14, 16],
  solKalca: [11, 23, 25],
  sagKalca: [12, 24, 26],
  solDiz: [23, 25, 27],
  sagDiz: [24, 26, 28],
  govdeEgimi: [11, 12, 23, 24],
  omuzSeviyeFarki: [11, 12],
  kollarArasiMesafeOrani: [11, 12, 15, 16],
  dizKalcaOrani: [23, 25, 24, 26],
  omuzKulakMesafesi: [7, 8, 11, 12, 23, 24],
};
const angularMeasurements = new Set<AciTuru>([
  'solOmuz',
  'sagOmuz',
  'solDirsek',
  'sagDirsek',
  'solKalca',
  'sagKalca',
  'solDiz',
  'sagDiz',
  'govdeEgimi',
]);

export function getExerciseLandmarkIndices(definition: ExerciseDefinition): number[] {
  const measurementIds = [
    ...definition.asamalar.flatMap((phase) => phase.hedefler.map((target) => target.olcum)),
    ...definition.hataKurallari.map((rule) => rule.olcum),
  ];
  return [...new Set([
    ...definition.gerekenNoktalar,
    ...measurementIds.flatMap((measurement) => measurementLandmarks[measurement]),
  ])];
}

export function getRepetitionPraise(count: number, target: number): string {
  if (count >= target) return 'You came, you saw, you do your sport!';
  if (count === 1) return 'Mükemmel gidiyorsun!';
  if (target >= 4 && target % 2 === 0 && count === target / 2) return 'Yarısı tamam!';
  if (count === target - 1) return 'Müthişsin!';
  return `${count} tekrar! Mükemmel gidiyorsun!`;
}

export class ExerciseStateMachine {
  private definition: ExerciseDefinition;
  private state: RepetitionState;
  private tolerance: number;
  private angleStableFrames: number = 0;
  private requiredStableFrames: number = 2;

  constructor(definition: ExerciseDefinition, tolerance: number = 0) {
    this.definition = definition;
    this.tolerance = tolerance;

    this.state = {
      count: 0,
      currentPhase: 'baslangic',
      phaseStartTime: Date.now(),
      lastValidPhase: 'baslangic',
      consecutiveInvalidFrames: 0,
      totalInvalidFrames: 0,
      feedbackMessage: null,
      formErrors: [],
    };
  }

  update(angles: JointAngles, timestamp: number): RepetitionState {
    if (!angles || !this.definition.asamalar || this.definition.asamalar.length === 0) {
      this.state.feedbackMessage = 'Egzersiz yapılandırılmadı';
      return this.state;
    }

    const currentPhaseDef = this.definition.asamalar[0];
    const errors = this.checkErrors(angles);
    if (errors.length > 0) {
      this.state.consecutiveInvalidFrames++;
      this.state.totalInvalidFrames++;
      this.state.formErrors = errors;
      this.state.feedbackMessage = errors[0];
      this.state.currentPhase = 'baslangic';
      this.state.phaseStartTime = timestamp;
      this.angleStableFrames = 0;
      return this.state;
    }

    this.state.consecutiveInvalidFrames = 0;
    this.state.formErrors = [];

    const targetMet = this.checkTargets(angles, currentPhaseDef.hedefler);

    if (targetMet) {
      if (this.state.currentPhase === 'donus') {
        this.state.feedbackMessage = 'Kontrollü biçimde başlangıç pozisyonuna dön';
        return this.state;
      }

      if (this.state.currentPhase === 'baslangic') {
        this.angleStableFrames = 1;
        this.state.currentPhase = 'hareket';
        this.state.phaseStartTime = timestamp;
        this.state.lastValidPhase = 'hareket';
        this.state.feedbackMessage = currentPhaseDef.ad;
        return this.state;
      }

      this.angleStableFrames++;
      if (this.angleStableFrames < this.requiredStableFrames) {
        this.state.feedbackMessage = currentPhaseDef.ad;
        return this.state;
      }

      const timeInPhase = timestamp - this.state.phaseStartTime;
      if (timeInPhase >= currentPhaseDef.tutmaSuresiMs) {
        this.state.currentPhase = 'donus';
        this.state.lastValidPhase = 'donus';
        this.state.feedbackMessage = 'Kontrollü biçimde başlangıç pozisyonuna dön';
      } else {
        this.state.currentPhase = 'tutma';
        this.state.lastValidPhase = 'tutma';
        const remaining = Math.ceil((currentPhaseDef.tutmaSuresiMs - timeInPhase) / 1000);
        this.state.feedbackMessage = remaining > 0
          ? `Pozisyonu koru: ${remaining} sn`
          : 'Pozisyonu koru';
      }
      return this.state;
    }

    if (this.state.currentPhase === 'donus') {
      this.state.count++;
      this.state.currentPhase = 'baslangic';
      this.state.phaseStartTime = timestamp;
      this.angleStableFrames = 0;
      this.state.lastValidPhase = 'baslangic';
      this.state.feedbackMessage = `Tekrar: ${this.state.count}`;
      return this.state;
    }

    if (this.state.currentPhase === 'hareket' || this.state.currentPhase === 'tutma') {
      this.state.currentPhase = 'baslangic';
      this.state.phaseStartTime = timestamp;
      this.angleStableFrames = 0;
    }
    this.state.feedbackMessage = 'Hedef pozisyona gel';
    return this.state;
  }

  private checkTargets(angles: JointAngles, targets: ExerciseTarget[]): boolean {
    if (!targets || targets.length === 0) return true;

    for (const target of targets) {
      const value = angles[target.olcum];

      const tolerance = angularMeasurements.has(target.olcum) ? this.tolerance : 0;
      const min = target.min - tolerance;
      const max = target.max + tolerance;

      if (value < min || value > max) {
        return false;
      }
    }
    return true;
  }

  private checkErrors(angles: JointAngles): string[] {
    const errors: string[] = [];
    if (!this.definition.hataKurallari) return errors;

    for (const rule of this.definition.hataKurallari) {
      const value = angles[rule.olcum];

      let triggered = false;

      switch (rule.operator) {
        case 'lt':
          triggered = value < rule.esik;
          break;
        case 'lte':
          triggered = value <= rule.esik;
          break;
        case 'gt':
          triggered = value > rule.esik;
          break;
        case 'gte':
          triggered = value >= rule.esik;
          break;
        case 'eq':
          triggered = Math.abs(value - rule.esik) < 5;
          break;
      }

      if (triggered) {
        errors.push(rule.mesaj);
      }
    }

    return errors;
  }

  reset(): void {
    this.state = {
      count: 0,
      currentPhase: 'baslangic',
      phaseStartTime: Date.now(),
      lastValidPhase: 'baslangic',
      consecutiveInvalidFrames: 0,
      totalInvalidFrames: 0,
      feedbackMessage: null,
      formErrors: [],
    };
    this.angleStableFrames = 0;
  }

  getState(): RepetitionState {
    return { ...this.state };
  }
}

export function createExerciseStateMachine(
  definition: ExerciseDefinition,
  tolerance: number = 0
): ExerciseStateMachine {
  return new ExerciseStateMachine(definition, tolerance);
}
