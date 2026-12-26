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
  private currentPhaseIndex: number;
  private phaseStartTime: number;
  private targetHoldTime: number;
  private tolerance: number;
  private lastAngleCheck: number;
  private angleStableFrames: number;
  private stabilityThreshold: number;
  private requiredStableFrames: number;

  constructor(definition: ExerciseDefinition, tolerance: number = 0) {
    this.definition = definition;
    this.tolerance = tolerance;
    this.currentPhaseIndex = 0;
    this.phaseStartTime = 0;
    this.targetHoldTime = definition.asamalar[0]?.tutmaSuresiMs ?? 1000;
    this.lastAngleCheck = 0;
    this.angleStableFrames = 0;
    this.stabilityThreshold = 3;
    this.requiredStableFrames = 2;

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
    const currentPhaseDef = this.definition.asamalar[this.currentPhaseIndex];

    if (!currentPhaseDef) {
      return this.state;
    }

    const targetMet = this.checkTargets(angles, currentPhaseDef.hedefler);
    const errors = this.checkErrors(angles, this.definition.hataKurallari);

    this.state.formErrors = errors;

    if (errors.length > 0) {
      this.state.consecutiveInvalidFrames++;
      this.state.totalInvalidFrames++;
      this.state.feedbackMessage = errors[0];

      if (this.state.consecutiveInvalidFrames > 10) {
        this.state.currentPhase = 'baslangic';
        this.state.lastValidPhase = 'baslangic';
        this.phaseStartTime = timestamp;
      }

      return this.state;
    }

    this.state.consecutiveInvalidFrames = 0;

    if (targetMet) {
      this.angleStableFrames++;

      if (this.angleStableFrames >= this.requiredStableFrames) {
        const timeInPhase = timestamp - this.phaseStartTime;

        if (this.state.currentPhase === 'baslangic' || this.state.currentPhase === 'donus') {
          this.state.currentPhase = 'hareket';
          this.state.lastValidPhase = 'hareket';
          this.phaseStartTime = timestamp;
          this.angleStableFrames = 0;
          this.state.feedbackMessage = currentPhaseDef.ad;
        } else if (this.state.currentPhase === 'hareket') {
          if (timeInPhase >= this.targetHoldTime) {
            this.state.currentPhase = 'tutma';
            this.state.lastValidPhase = 'tutma';
            this.phaseStartTime = timestamp;
            this.state.feedbackMessage = null;
          } else {
            this.state.feedbackMessage = 'Pozisyonu koru';
          }
        } else if (this.state.currentPhase === 'tutma') {
          this.completeRepetition(timestamp);
        }
      }
    } else {
      this.angleStableFrames = 0;

      if (this.state.currentPhase === 'hareket' || this.state.currentPhase === 'tutma') {
        this.state.currentPhase = 'donus';
        this.state.lastValidPhase = 'donus';
        this.phaseStartTime = timestamp;
        this.state.feedbackMessage = 'Başlangıç pozisyonuna dön';
      }
    }

    return this.state;
  }

  private checkTargets(angles: JointAngles, targets: ExerciseTarget[]): boolean {
    for (const target of targets) {
      const value = angles[target.olcum];
      const min = target.min - this.tolerance;
      const max = target.max + this.tolerance;

      if (value < min || value > max) {
        return false;
      }
    }
    return true;
  }

  private checkErrors(angles: JointAngles, rules: ErrorRule[]): string[] {
    const errors: string[] = [];

    for (const rule of rules) {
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
          triggered = Math.abs(value - rule.esik) < 2;
          break;
      }

      if (triggered) {
        errors.push(rule.mesaj);
      }
    }

    errors.sort((a, b) => {
      const ruleA = this.definition.hataKurallari.find(r => r.mesaj === a);
      const ruleB = this.definition.hataKurallari.find(r => r.mesaj === b);
      return (ruleA?.oncelik ?? 999) - (ruleB?.oncelik ?? 999);
    });

    return errors;
  }

  private completeRepetition(timestamp: number): void {
    this.state.count++;
    this.state.currentPhase = 'donus';
    this.state.lastValidPhase = 'donus';
    this.phaseStartTime = timestamp;
    this.angleStableFrames = 0;
    this.state.feedbackMessage = 'Tekrar tamamlandı!';

    if (this.state.count >= this.definition.varsayilanTekrar) {
      this.state.feedbackMessage = 'Hedef tamamlandı!';
    }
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
    this.currentPhaseIndex = 0;
    this.phaseStartTime = Date.now();
    this.angleStableFrames = 0;
  }

  getState(): RepetitionState {
    return { ...this.state };
  }

  getDefinition(): ExerciseDefinition {
    return this.definition;
  }
}

export function createExerciseStateMachine(
  definition: ExerciseDefinition,
  tolerance: number = 0
): ExerciseStateMachine {
  return new ExerciseStateMachine(definition, tolerance);
}
