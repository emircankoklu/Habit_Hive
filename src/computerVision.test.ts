import { describe, it, expect } from 'vitest';
import {
  calculateAngle,
  calculateJointAngles,
  calculateFrameMetrics,
  validateLandmarks,
  checkFrameStability,
  PoseFilter,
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
    expect(angles).toHaveProperty('kollarArasiMesafeOrani');
    expect(angles).toHaveProperty('dizKalcaOrani');

    expect(angles.solOmuz).toBeGreaterThanOrEqual(0);
    expect(angles.solOmuz).toBeLessThanOrEqual(180);
  });
});

describe('calculateFrameMetrics', () => {
  it('calculates frame metrics from landmarks', () => {
    const landmarks = Array.from({ length: 33 }, (_, i) => ({
      x: 0.5,
      y: 0.3 + (i * 0.02),
      visibility: 0.9,
    }));

    const metrics = calculateFrameMetrics(landmarks, 640, 480);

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
});

describe('validateLandmarks', () => {
  it('validates landmarks with sufficient confidence', () => {
    const landmarks = Array.from({ length: 33 }, (_, i) => ({
      x: 0.5,
      y: 0.5,
      visibility: 0.8,
    }));

    const isValid = validateLandmarks(landmarks, [11, 12, 23, 24], 0.5);
    expect(isValid).toBe(true);
  });

  it('rejects landmarks with insufficient confidence', () => {
    const landmarks = Array.from({ length: 33 }, (_, i) => ({
      x: 0.5,
      y: 0.5,
      visibility: 0.3,
    }));

    const isValid = validateLandmarks(landmarks, [11, 12, 23, 24], 0.5);
    expect(isValid).toBe(false);
  });

  it('handles missing landmarks', () => {
    const landmarks = Array.from({ length: 20 }, (_, i) => ({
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

  it('smooths noisy landmarks', () => {
    const filter = new PoseFilter(1.0, 0.1, 1.0);
    const landmarks1 = [{ x: 0.5, y: 0.5 }];
    const landmarks2 = [{ x: 0.52, y: 0.52 }];
    const landmarks3 = [{ x: 0.48, y: 0.48 }];

    filter.filterLandmarks(landmarks1, 1000);
    const filtered2 = filter.filterLandmarks(landmarks2, 1010);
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
