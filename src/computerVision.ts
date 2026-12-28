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
  omuzKulakMesafesi: number;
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
  private lastValue: number;
  private lastFilteredValue: number;
  private lastFilteredDerivative: number;
  private lastTime: number;
  private initialized: boolean;

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.lastValue = 0;
    this.lastFilteredValue = 0;
    this.lastFilteredDerivative = 0;
    this.lastTime = 0;
    this.initialized = false;
  }

  filter(value: number, timestamp: number): number {
    if (!this.initialized) {
      this.lastValue = value;
      this.lastFilteredValue = value;
      this.lastTime = timestamp;
      this.initialized = true;
      return value;
    }

    const dt = (timestamp - this.lastTime) / 1000;

    if (dt <= 0) {
      return this.lastFilteredValue;
    }

    const derivative = (value - this.lastValue) / dt;
    const derivativeAlpha = this.smoothingFactor(dt, this.dCutoff);
    this.lastFilteredDerivative =
      derivativeAlpha * derivative + (1 - derivativeAlpha) * this.lastFilteredDerivative;
    const cutoff = this.minCutoff + this.beta * Math.abs(this.lastFilteredDerivative);
    const alpha = this.smoothingFactor(dt, cutoff);
    const filteredValue = alpha * value + (1 - alpha) * this.lastFilteredValue;

    this.lastValue = value;
    this.lastFilteredValue = filteredValue;
    this.lastTime = timestamp;

    return filteredValue;
  }

  private smoothingFactor(dt: number, cutoff: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  reset(): void {
    this.initialized = false;
    this.lastValue = 0;
    this.lastFilteredValue = 0;
    this.lastFilteredDerivative = 0;
    this.lastTime = 0;
  }
}

export class PoseFilter {
  private filters: Map<number, { x: OneEuroFilter; y: OneEuroFilter; z?: OneEuroFilter }>;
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
      let filters = this.filters.get(i);

      if (!filters) {
        filters = {
          x: new OneEuroFilter(this.minCutoff, this.beta, this.dCutoff),
          y: new OneEuroFilter(this.minCutoff, this.beta, this.dCutoff),
        };
        this.filters.set(i, filters);
      }

      const x = filters.x.filter(landmark.x, timestamp);
      const y = filters.y.filter(landmark.y, timestamp);
      if (landmark.z !== undefined && !filters.z) {
        filters.z = new OneEuroFilter(this.minCutoff, this.beta, this.dCutoff);
      }
      const z = landmark.z !== undefined ? filters.z?.filter(landmark.z, timestamp) : undefined;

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

  const solOmuz = calculateAngle(get(23), get(11), get(13));
  const sagOmuz = calculateAngle(get(24), get(12), get(14));
  const solDirsek = calculateAngle(get(11), get(13), get(15));
  const sagDirsek = calculateAngle(get(12), get(14), get(16));
  const solKalca = calculateAngle(get(11), get(23), get(25));
  const sagKalca = calculateAngle(get(12), get(24), get(26));
  const solDiz = calculateAngle(get(23), get(25), get(27));
  const sagDiz = calculateAngle(get(24), get(26), get(28));

  const midHip = { x: (get(23).x + get(24).x) / 2, y: (get(23).y + get(24).y) / 2 };
  const midShoulder = { x: (get(11).x + get(12).x) / 2, y: (get(11).y + get(12).y) / 2 };
  const govdeEgimi = 180 - calculateAngle(midHip, midShoulder, { x: midShoulder.x, y: midShoulder.y - 0.1 });

  const omuzSeviyeFarki = Math.abs(get(11).y - get(12).y);
  const midEar = { x: (get(7).x + get(8).x) / 2, y: (get(7).y + get(8).y) / 2 };
  const torsoLength = Math.hypot(midHip.x - midShoulder.x, midHip.y - midShoulder.y);
  const omuzKulakMesafesi = torsoLength > 0
    ? Math.hypot(midEar.x - midShoulder.x, midEar.y - midShoulder.y) / torsoLength
    : 0;

  const shoulderWidth = Math.sqrt(Math.pow(get(11).x - get(12).x, 2) + Math.pow(get(11).y - get(12).y, 2));
  const leftWristToRightWrist = Math.sqrt(Math.pow(get(15).x - get(16).x, 2) + Math.pow(get(15).y - get(16).y, 2));
  const kollarArasiMesafeOrani = shoulderWidth > 0 ? leftWristToRightWrist / shoulderWidth : 0;

  const leftHipToKnee = Math.hypot(get(23).x - get(25).x, get(23).y - get(25).y);
  const rightHipToKnee = Math.hypot(get(24).x - get(26).x, get(24).y - get(26).y);
  const leftKneeHeightRatio = leftHipToKnee > 0
    ? Math.abs(get(23).y - get(25).y) / leftHipToKnee
    : 1;
  const rightKneeHeightRatio = rightHipToKnee > 0
    ? Math.abs(get(24).y - get(26).y) / rightHipToKnee
    : 1;
  const dizKalcaOrani = Math.min(leftKneeHeightRatio, rightKneeHeightRatio);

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
    omuzKulakMesafesi,
    kollarArasiMesafeOrani,
    dizKalcaOrani,
  };
}

export function calculateFrameMetrics(
  landmarks: NormalizedLandmark[],
  requiredLandmarks: number[] = [11, 12, 23, 24, 25, 26, 27, 28]
): FrameMetrics {
  const visibleLandmarks = requiredLandmarks.filter(idx => {
    const lm = landmarks[idx];
    return lm && (lm.visibility ?? 0) > 0.5;
  });

  const bodyVisibility = requiredLandmarks.length === 0 ? 0 : visibleLandmarks.length / requiredLandmarks.length;
  const visiblePoints = visibleLandmarks.map(idx => landmarks[idx]);

  const minY = visiblePoints.length > 0 ? Math.min(...visiblePoints.map(point => point.y)) : 0;
  const maxY = visiblePoints.length > 0 ? Math.max(...visiblePoints.map(point => point.y)) : 0;
  const bodyRatio = maxY - minY;

  const minX = visiblePoints.length > 0 ? Math.min(...visiblePoints.map(point => point.x)) : 0;
  const maxX = visiblePoints.length > 0 ? Math.max(...visiblePoints.map(point => point.x)) : 1;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const horizontalMargin = Math.min(minX, 1 - maxX);

  const brightness = 128;

  const shoulderWidth = landmarks[11] && landmarks[12]
    ? Math.abs(landmarks[11].x - landmarks[12].x)
    : 1;
  const hipWidth = landmarks[23] && landmarks[24]
    ? Math.abs(landmarks[23].x - landmarks[24].x)
    : 1;
  const isSideView = bodyRatio > 0 &&
    shoulderWidth / bodyRatio < 0.15 &&
    hipWidth / bodyRatio < 0.15;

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

export function getFrameGuidance(
  metrics: FrameMetrics,
  thresholds: {
    minVisibility: number;
    minBodyRatio: number;
    maxBodyRatio: number;
    minHorizontalMargin: number;
    minCenterX: number;
    maxCenterX: number;
  },
  expectedView: 'on' | 'yan'
): string | null {
  if (metrics.bodyVisibility < thresholds.minVisibility) {
    return 'Hareket için gereken noktaları tamamen kadraja alın.';
  }
  if (expectedView === 'yan' && !metrics.isSideView) {
    return 'Kameraya yan dönün.';
  }
  if (expectedView === 'on' && metrics.isSideView) {
    return 'Kameraya yüzünüzü dönün.';
  }
  if (metrics.bodyRatio < thresholds.minBodyRatio) {
    return 'Kameraya biraz yaklaşın.';
  }
  if (metrics.bodyRatio > thresholds.maxBodyRatio || metrics.horizontalMargin < thresholds.minHorizontalMargin) {
    return 'Kameradan biraz uzaklaşın; vücudunuz kadraja sığsın.';
  }
  if (metrics.centerX < thresholds.minCenterX) {
    return 'Ekranda sağa doğru bir adım atın.';
  }
  if (metrics.centerX > thresholds.maxCenterX) {
    return 'Ekranda sola doğru bir adım atın.';
  }
  return null;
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
