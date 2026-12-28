import { describe, it, expect } from 'vitest';
import {
  calculateAngle,
  calculateJointAngles,
  calculateFrameMetrics,
  validateLandmarks,
  checkFrameStability,
  PoseFilter,
  getFrameGuidance,
} from './computerVision';

describe('calculateAngle', () => {
  it('calculates 90 degree angle', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 1 };
    const c = { x: 1, y: 1 };
    const angle = calculateAngle(a, b, c);
    expect(angle).toBeCloseTo(90, 1);
  });

  it('calculates 180 degree angle', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 1 };
    const c = { x: 0, y: 2 };
    const angle = calculateAngle(a, b, c);
    expect(angle).toBeCloseTo(180, 1);
  });

  it('calculates 0 degree angle', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 1 };
    const c = { x: 0, y: 0 };
    const angle = calculateAngle(a, b, c);
    expect(angle).toBeCloseTo(0, 1);
  });
});

describe('calculateJointAngles', () => {
  it('calculates joint angles from landmarks', () => {
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[11] = { x: 0.4, y: 0.3 };
    landmarks[12] = { x: 0.6, y: 0.3 };
    landmarks[13] = { x: 0.35, y: 0.5 };
    landmarks[14] = { x: 0.65, y: 0.5 };
    landmarks[15] = { x: 0.3, y: 0.7 };
    landmarks[16] = { x: 0.7, y: 0.7 };
    landmarks[23] = { x: 0.45, y: 0.6 };
    landmarks[24] = { x: 0.55, y: 0.6 };
    landmarks[25] = { x: 0.45, y: 0.8 };
    landmarks[26] = { x: 0.55, y: 0.8 };
    landmarks[27] = { x: 0.45, y: 0.95 };
    landmarks[28] = { x: 0.55, y: 0.95 };

    const angles = calculateJointAngles(landmarks);

    expect(angles).toHaveProperty('solOmuz');
    expect(angles).toHaveProperty('sagOmuz');
    expect(angles).toHaveProperty('solDirsek');
    expect(angles).toHaveProperty('sagDirsek');
    expect(angles).toHaveProperty('solKalca');
    expect(angles).toHaveProperty('sagKalca');
    expect(angles).toHaveProperty('solDiz');
    expect(angles).toHaveProperty('sagDiz');
    expect(angles).toHaveProperty('govdeEgimi');
    expect(angles).toHaveProperty('omuzSeviyeFarki');
    expect(angles).toHaveProperty('omuzKulakMesafesi');
    expect(angles).toHaveProperty('kollarArasiMesafeOrani');
    expect(angles).toHaveProperty('dizKalcaOrani');

    expect(angles.solOmuz).toBeGreaterThanOrEqual(0);
    expect(angles.solOmuz).toBeLessThanOrEqual(180);
  });

  it('calculates each joint angle at the named joint and reports upright torso tilt as zero', () => {
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[11] = { x: 0.4, y: 0.3 };
    landmarks[12] = { x: 0.6, y: 0.3 };
    landmarks[13] = { x: 0.4, y: 0.15 };
    landmarks[14] = { x: 0.6, y: 0.15 };
    landmarks[15] = { x: 0.4, y: 0.05 };
    landmarks[16] = { x: 0.6, y: 0.05 };
    landmarks[23] = { x: 0.4, y: 0.6 };
    landmarks[24] = { x: 0.6, y: 0.6 };
    landmarks[25] = { x: 0.4, y: 0.8 };
    landmarks[26] = { x: 0.6, y: 0.8 };
    landmarks[27] = { x: 0.4, y: 0.95 };
    landmarks[28] = { x: 0.6, y: 0.95 };

    const angles = calculateJointAngles(landmarks);

    expect(angles.solOmuz).toBeCloseTo(180, 1);
    expect(angles.sagOmuz).toBeCloseTo(180, 1);
    expect(angles.solDirsek).toBeCloseTo(180, 1);
    expect(angles.sagDirsek).toBeCloseTo(180, 1);
    expect(angles.solKalca).toBeCloseTo(180, 1);
    expect(angles.sagKalca).toBeCloseTo(180, 1);
    expect(angles.solDiz).toBeCloseTo(180, 1);
    expect(angles.sagDiz).toBeCloseTo(180, 1);
    expect(angles.govdeEgimi).toBeCloseTo(0, 1);
    expect(angles.dizKalcaOrani).toBeCloseTo(1, 5);

    landmarks[25] = { x: 0.5, y: 0.6 };
    expect(calculateJointAngles(landmarks).dizKalcaOrani).toBeCloseTo(0, 5);
  });

  it('detects shoulder elevation relative to ear and torso landmarks', () => {
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[7] = { x: 0.45, y: 0.1 };
    landmarks[8] = { x: 0.55, y: 0.1 };
    landmarks[11] = { x: 0.4, y: 0.35 };
    landmarks[12] = { x: 0.6, y: 0.35 };
    landmarks[23] = { x: 0.4, y: 0.65 };
    landmarks[24] = { x: 0.6, y: 0.65 };

    const relaxed = calculateJointAngles(landmarks).omuzKulakMesafesi;
    landmarks[11] = { x: 0.4, y: 0.28 };
    landmarks[12] = { x: 0.6, y: 0.28 };
    const shrugged = calculateJointAngles(landmarks).omuzKulakMesafesi;

    expect(relaxed).toBeGreaterThan(0.5);
    expect(shrugged).toBeLessThan(0.5);
  });
});

describe('calculateFrameMetrics', () => {
  it('calculates frame metrics from landmarks', () => {
    const landmarks = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.3 + (Math.random() * 0.4),
      visibility: 0.9,
    }));

    const metrics = calculateFrameMetrics(landmarks);

    expect(metrics).toHaveProperty('bodyVisibility');
    expect(metrics).toHaveProperty('bodyRatio');
    expect(metrics).toHaveProperty('centerX');
    expect(metrics).toHaveProperty('centerY');
    expect(metrics).toHaveProperty('horizontalMargin');
    expect(metrics).toHaveProperty('brightness');
    expect(metrics).toHaveProperty('isStable');
    expect(metrics).toHaveProperty('isSideView');

    expect(metrics.bodyVisibility).toBeGreaterThan(0);
    expect(metrics.bodyVisibility).toBeLessThanOrEqual(1);
  });

  it('ignores invisible landmarks when computing framing bounds', () => {
    const landmarks = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      visibility: 0,
    }));
    landmarks[11] = { x: 0.4, y: 0.2, visibility: 0.9 };
    landmarks[12] = { x: 0.6, y: 0.2, visibility: 0.9 };
    landmarks[23] = { x: 0.4, y: 0.4, visibility: 0.9 };
    landmarks[24] = { x: 0.6, y: 0.4, visibility: 0.9 };

    const metrics = calculateFrameMetrics(landmarks, [11, 12, 23, 24, 25, 26, 27, 28]);

    expect(metrics.bodyVisibility).toBe(0.5);
    expect(metrics.bodyRatio).toBeCloseTo(0.2, 5);
    expect(metrics.centerX).toBeCloseTo(0.5, 5);
  });
});

describe('getFrameGuidance', () => {
  const thresholds = {
    minVisibility: 0.8,
    minBodyRatio: 0.5,
    maxBodyRatio: 0.85,
    minHorizontalMargin: 0.05,
    minCenterX: 0.3,
    maxCenterX: 0.7,
  };

  it('gives actionable guidance for distance, centering, and camera view', () => {
    const base = {
      bodyVisibility: 1,
      bodyRatio: 0.65,
      centerX: 0.5,
      centerY: 0.5,
      horizontalMargin: 0.1,
      brightness: 128,
      isStable: false,
      isSideView: false,
    };

    expect(getFrameGuidance({ ...base, bodyRatio: 0.3 }, thresholds, 'on'))
      .toBe('Kameraya biraz yaklaşın.');
    expect(getFrameGuidance({ ...base, bodyRatio: 0.9 }, thresholds, 'on'))
      .toBe('Kameradan biraz uzaklaşın; vücudunuz kadraja sığsın.');
    expect(getFrameGuidance({ ...base, centerX: 0.2 }, thresholds, 'on'))
      .toBe('Ekranda sağa doğru bir adım atın.');
    expect(getFrameGuidance(base, thresholds, 'yan'))
      .toBe('Kameraya yan dönün.');
  });
});

describe('validateLandmarks', () => {
  it('validates landmarks with sufficient confidence', () => {
    const landmarks = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      visibility: 0.8,
    }));

    const isValid = validateLandmarks(landmarks, [11, 12, 23, 24], 0.5);
    expect(isValid).toBe(true);
  });

  it('rejects landmarks with insufficient confidence', () => {
    const landmarks = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      visibility: 0.3,
    }));

    const isValid = validateLandmarks(landmarks, [11, 12, 23, 24], 0.5);
    expect(isValid).toBe(false);
  });

  it('handles missing landmarks', () => {
    const landmarks = Array.from({ length: 20 }, () => ({
      x: 0.5,
      y: 0.5,
      visibility: 0.8,
    }));

    const isValid = validateLandmarks(landmarks, [11, 12, 23, 24], 0.5);
    expect(isValid).toBe(false);
  });
});

describe('checkFrameStability', () => {
  it('checks frame stability with valid metrics', () => {
    const metrics = {
      bodyVisibility: 0.8,
      bodyRatio: 0.7,
      centerX: 0.5,
      centerY: 0.5,
      horizontalMargin: 0.1,
      brightness: 128,
      isStable: false,
      isSideView: false,
    };

    const thresholds = {
      minVisibility: 0.5,
      minBodyRatio: 0.5,
      maxBodyRatio: 0.9,
      minHorizontalMargin: 0.05,
      minCenterX: 0.3,
      maxCenterX: 0.7,
    };

    const isStable = checkFrameStability(metrics, thresholds);
    expect(isStable).toBe(true);
  });

  it('rejects unstable frame metrics', () => {
    const metrics = {
      bodyVisibility: 0.3,
      bodyRatio: 0.4,
      centerX: 0.2,
      centerY: 0.5,
      horizontalMargin: 0.02,
      brightness: 128,
      isStable: false,
      isSideView: false,
    };

    const thresholds = {
      minVisibility: 0.5,
      minBodyRatio: 0.5,
      maxBodyRatio: 0.9,
      minHorizontalMargin: 0.05,
      minCenterX: 0.3,
      maxCenterX: 0.7,
    };

    const isStable = checkFrameStability(metrics, thresholds);
    expect(isStable).toBe(false);
  });
});

describe('PoseFilter', () => {
  it('filters landmarks with One Euro Filter', () => {
    const filter = new PoseFilter(1.0, 0.1, 1.0);
    const landmarks = [
      { x: 0.5, y: 0.5 },
      { x: 0.6, y: 0.6 },
    ];

    const filtered = filter.filterLandmarks(landmarks, 1000);

    expect(filtered).toHaveLength(2);
    expect(filtered[0].x).toBeCloseTo(0.5, 1);
    expect(filtered[0].y).toBeCloseTo(0.5, 1);
  });

  it('filters each landmark coordinate independently', () => {
    const filter = new PoseFilter(1.0, 0.1, 1.0);
    const filtered = filter.filterLandmarks([{ x: 0.2, y: 0.7, z: 0.9 }], 1000);

    expect(filtered[0].x).toBeCloseTo(0.2, 5);
    expect(filtered[0].y).toBeCloseTo(0.7, 5);
    expect(filtered[0].z).toBeCloseTo(0.9, 5);
  });

  it('smooths noisy landmarks', () => {
    const filter = new PoseFilter(1.0, 0.1, 1.0);
    const landmarks1 = [{ x: 0.5, y: 0.5 }];
    const landmarks2 = [{ x: 0.52, y: 0.52 }];
    const landmarks3 = [{ x: 0.48, y: 0.48 }];

    filter.filterLandmarks(landmarks1, 1000);
    filter.filterLandmarks(landmarks2, 1010);
    const filtered3 = filter.filterLandmarks(landmarks3, 1020);

    expect(filtered3[0].x).toBeGreaterThan(0.48);
    expect(filtered3[0].x).toBeLessThan(0.52);
  });

  it('resets filter state', () => {
    const filter = new PoseFilter(1.0, 0.1, 1.0);
    const landmarks = [{ x: 0.5, y: 0.5 }];

    filter.filterLandmarks(landmarks, 1000);
    filter.reset();

    const filtered = filter.filterLandmarks(landmarks, 2000);
    expect(filtered[0].x).toBeCloseTo(0.5, 1);
  });
});
