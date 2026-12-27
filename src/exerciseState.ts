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

export class ExerciseStateMachine {
  private definition: ExerciseDefinition;
  private state: RepetitionState;
  private currentPhaseIndex: number = 0;
  private phaseStartTime: number = 0;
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

    // Hata kontrolü
    const errors = this.checkErrors(angles);
    if (errors.length > 0) {
      this.state.consecutiveInvalidFrames++;
      this.state.formErrors = errors;
      this.state.feedbackMessage = errors[0];
      if (this.state.consecutiveInvalidFrames > 15) {
        this.angleStableFrames = 0;
        this.state.currentPhase = 'baslangic';
      }
      return this.state;
    }

    this.state.consecutiveInvalidFrames = 0;
    this.state.formErrors = [];

    // Hedef kontrol
    const targetMet = this.checkTargets(angles, currentPhaseDef.hedefler);

    if (!targetMet) {
      this.angleStableFrames = 0;
      this.state.feedbackMessage = 'Doğru pozisyona gel';
      return this.state;
    }

    this.angleStableFrames++;

    if (this.angleStableFrames >= this.requiredStableFrames) {
      const timeInPhase = timestamp - this.phaseStartTime;

      if (this.state.currentPhase === 'baslangic') {
        this.state.currentPhase = 'hareket';
        this.phaseStartTime = timestamp;
        this.angleStableFrames = 0;
        this.state.feedbackMessage = 'Hareket başla!';
      } else if (this.state.currentPhase === 'hareket') {
        if (timeInPhase >= currentPhaseDef.tutmaSuresiMs) {
          this.state.count++;
          this.state.currentPhase = 'baslangic';
          this.phaseStartTime = timestamp;
          this.angleStableFrames = 0;
          this.state.feedbackMessage = `Tekrar: ${this.state.count}`;
        } else {
          const remaining = Math.ceil((currentPhaseDef.tutmaSuresiMs - timeInPhase) / 1000);
          this.state.feedbackMessage = `Tut: ${remaining}s`;
        }
      }
    }

    return this.state;
  }

  private checkTargets(angles: JointAngles, targets: ExerciseTarget[]): boolean {
    if (!targets || targets.length === 0) return true;

    for (const target of targets) {
      const value = (angles as any)[target.olcum];
      if (value === undefined) return false;

      const min = target.min - this.tolerance;
      const max = target.max + this.tolerance;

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
      const value = (angles as any)[rule.olcum];
      if (value === undefined) continue;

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
