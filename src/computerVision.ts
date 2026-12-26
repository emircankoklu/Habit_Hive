export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface FilteredLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface FrameMetrics {
  bodyVisibility: number;
  bodyRatio: number;
  centerX: number;
  centerY: number;
  horizontalMargin: number;
  brightness: number;
  isStable: boolean;
  isSideView: boolean;
}

export interface JointAngles {
  solOmuz: number;
  sagOmuz: number;
  solDirsek: number;
  sagDirsek: number;
  solKalca: number;
  sagKalca: number;
  solDiz: number;
  sagDiz: number;
  govdeEgimi: number;
  omuzSeviyeFarki: number;
  kollarArasiMesafeOrani: number;
  dizKalcaOrani: number;
}

export interface FilteredPose {
  landmarks: FilteredLandmark[];
  angles: JointAngles | null;
  frameMetrics: FrameMetrics | null;
  confidence: number;
}

class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private lastX: number;
  private lastM: number;
  private lastTime: number;
  private initialized: boolean;

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.lastX = 0;
    this.lastM = 0;
    this.lastTime = 0;
    this.initialized = false;
  }

  filter(x: number, timestamp: number): number {
    if (!this.initialized) {
      this.lastX = x;
      this.lastM = 0;
      this.lastTime = timestamp;
      this.initialized = true;
      return x;
    }

    const dx = x - this.lastX;
    const dt = timestamp - this.lastTime;

    if (dt <= 0) {
      return this.lastX;
    }

    const ed = Math.abs(dx) / dt;
    const alpha = this.smoothingFactor(ed, this.minCutoff, this.beta, this.dCutoff);
    const filteredX = alpha * x + (1 - alpha) * this.lastX;

    this.lastX = filteredX;
    this.lastM = ed;
    this.lastTime = timestamp;

    return filteredX;
  }

  private smoothingFactor(ed: number, minCutoff: number, beta: number, dCutoff: number): number {
    const alpha1 = this.smoothingFactorAlpha(ed, minCutoff);
    const alpha2 = this.smoothingFactorAlpha(ed, dCutoff);
    return alpha1 + beta * (alpha2 - alpha1);
  }

  private smoothingFactorAlpha(ed: number, cutoff: number): number {
    const te = 1.0 / Math.max(ed, 0.0001);
    const a = te * cutoff;
    return a / (a + 1);
  }

  reset(): void {
    this.initialized = false;
    this.lastX = 0;
    this.lastM = 0;
    this.lastTime = 0;
  }
}

export class PoseFilter {
  private filters: Map<number, OneEuroFilter>;
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.filters = new Map();
  }

  filterLandmarks(landmarks: NormalizedLandmark[], timestamp: number): FilteredLandmark[] {
    const filtered: FilteredLandmark[] = [];

    for (let i = 0; i < landmarks.length; i++) {
      const landmark = landmarks[i];
      let filter = this.filters.get(i);

      if (!filter) {
        filter = new OneEuroFilter(this.minCutoff, this.beta, this.dCutoff);
        this.filters.set(i, filter);
      }

      const x = filter.filter(landmark.x, timestamp);
      const y = filter.filter(landmark.y, timestamp);
      const z = landmark.z !== undefined ? filter.filter(landmark.z, timestamp) : undefined;

      filtered.push({ x, y, z });
    }

    return filtered;
  }

  reset(): void {
    this.filters.clear();
  }
}

export function calculateAngle(a: Landmark, b: Landmark, c: Landmark): number {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs(radians * 180.0 / Math.PI);

  if (angle > 180.0) {
    angle = 360 - angle;
  }

  return angle;
}

export function calculateJointAngles(landmarks: FilteredLandmark[]): JointAngles {
  const get = (idx: number): Landmark => landmarks[idx] || { x: 0, y: 0 };

  const solOmuz = calculateAngle(get(11), get(13), get(15));
  const sagOmuz = calculateAngle(get(12), get(14), get(16));
  const solDirsek = calculateAngle(get(13), get(11), get(15));
  const sagDirsek = calculateAngle(get(14), get(12), get(16));
  const solKalca = calculateAngle(get(23), get(25), get(27));
  const sagKalca = calculateAngle(get(24), get(26), get(28));
  const solDiz = calculateAngle(get(25), get(23), get(27));
  const sagDiz = calculateAngle(get(26), get(24), get(28));

  const midHip = { x: (get(23).x + get(24).x) / 2, y: (get(23).y + get(24).y) / 2 };
  const midShoulder = { x: (get(11).x + get(12).x) / 2, y: (get(11).y + get(12).y) / 2 };
  const govdeEgimi = calculateAngle(midHip, midShoulder, { x: midShoulder.x, y: midShoulder.y - 0.1 });

  const omuzSeviyeFarki = Math.abs(get(11).y - get(12).y);

  const shoulderWidth = Math.sqrt(Math.pow(get(11).x - get(12).x, 2) + Math.pow(get(11).y - get(12).y, 2));
  const leftWristToRightWrist = Math.sqrt(Math.pow(get(15).x - get(16).x, 2) + Math.pow(get(15).y - get(16).y, 2));
  const kollarArasiMesafeOrani = shoulderWidth > 0 ? leftWristToRightWrist / shoulderWidth : 0;

  const hipToKneeLeft = Math.sqrt(Math.pow(get(23).x - get(25).x, 2) + Math.pow(get(23).y - get(25).y, 2));
  const kneeToAnkleLeft = Math.sqrt(Math.pow(get(25).x - get(27).x, 2) + Math.pow(get(25).y - get(27).y, 2));
  const dizKalcaOrani = hipToKneeLeft > 0 ? kneeToAnkleLeft / hipToKneeLeft : 0;

  return {
    solOmuz,
    sagOmuz,
    solDirsek,
    sagDirsek,
    solKalca,
    sagKalca,
    solDiz,
    sagDiz,
    govdeEgimi,
    omuzSeviyeFarki,
    kollarArasiMesafeOrani,
    dizKalcaOrani,
  };
}

export function calculateFrameMetrics(landmarks: NormalizedLandmark[], frameWidth: number, frameHeight: number): FrameMetrics {
  const requiredLandmarks = [11, 12, 23, 24, 25, 26, 27, 28];
  const visibleLandmarks = requiredLandmarks.filter(idx => {
    const lm = landmarks[idx];
    return lm && (lm.visibility ?? 0) > 0.5;
  });

  const bodyVisibility = visibleLandmarks.length / requiredLandmarks.length;

  const minY = Math.min(...requiredLandmarks.map(idx => landmarks[idx]?.y ?? 1));
  const maxY = Math.max(...requiredLandmarks.map(idx => landmarks[idx]?.y ?? 0));
  const bodyRatio = maxY - minY;

  const minX = Math.min(...requiredLandmarks.map(idx => landmarks[idx]?.x ?? 1));
  const maxX = Math.max(...requiredLandmarks.map(idx => landmarks[idx]?.x ?? 0));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const horizontalMargin = Math.min(minX, 1 - maxX);

  const brightness = 128;

  const shoulderWidth = Math.abs(landmarks[11]?.x - landmarks[12]?.x) ?? 0;
  const hipWidth = Math.abs(landmarks[23]?.x - landmarks[24]?.x) ?? 0;
  const isSideView = shoulderWidth < 0.15 && hipWidth < 0.15;

  return {
    bodyVisibility,
    bodyRatio,
    centerX,
    centerY,
    horizontalMargin,
    brightness,
    isStable: false,
    isSideView,
  };
}

export function validateLandmarks(landmarks: NormalizedLandmark[], requiredIndices: number[], minConfidence: number): boolean {
  for (const idx of requiredIndices) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 0) < minConfidence) {
      return false;
    }
  }
  return true;
}

export function checkFrameStability(
  metrics: FrameMetrics,
  thresholds: {
    minVisibility: number;
    minBodyRatio: number;
    maxBodyRatio: number;
    minHorizontalMargin: number;
    minCenterX: number;
    maxCenterX: number;
  }
): boolean {
  return (
    metrics.bodyVisibility >= thresholds.minVisibility &&
    metrics.bodyRatio >= thresholds.minBodyRatio &&
    metrics.bodyRatio <= thresholds.maxBodyRatio &&
    metrics.horizontalMargin >= thresholds.minHorizontalMargin &&
    metrics.centerX >= thresholds.minCenterX &&
    metrics.centerX <= thresholds.maxCenterX
  );
}
