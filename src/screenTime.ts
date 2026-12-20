import { Capacitor, registerPlugin } from '@capacitor/core';

export const MAX_SCREEN_TIME_MINUTES = 23 * 60;
export const supportsDeviceScreenTime = Capacitor.getPlatform() === 'android';

export interface UsageAccessResult {
  granted: boolean;
}

export interface DailyScreenTimeResult {
  minutes: number;
}

interface AndroidScreenTimePlugin {
  checkUsageAccess(): Promise<UsageAccessResult>;
  requestUsageAccess(): Promise<UsageAccessResult>;
  getTodayScreenTime(): Promise<DailyScreenTimeResult>;
}

export const androidScreenTime = registerPlugin<AndroidScreenTimePlugin>('AndroidScreenTime');
