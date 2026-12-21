import { parseTomorrowPlan, type DailyMetrics, type TomorrowPlan } from './plans';

export interface N8nPlanInput {
  dayKey: string;
  age: number;
  today: DailyMetrics;
  goals: DailyMetrics;
  score: number;
  recentDays: Array<DailyMetrics & { dayKey: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseN8nResult(
  value: unknown,
  age: number,
  expectedScore: number,
): { score: number; plan: TomorrowPlan } | null {
  if (!isRecord(value)) {
    return null;
  }
  if (value.score !== expectedScore) {
    return null;
  }
  const plan = parseTomorrowPlan(value.plan, age);
  return plan ? { score: expectedScore, plan } : null;
}

export async function requestN8nPlan(
  webhookUrl: string,
  webhookSecret: string,
  input: N8nPlanInput,
): Promise<{ score: number; plan: TomorrowPlan }> {
  const url = new URL(webhookUrl);
  const isLocalHttp =
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]');
  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('n8n webhook adresi HTTPS olmalı.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-HabitHive-Secret': webhookSecret,
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`n8n webhook HTTP ${response.status} yanıtı verdi.`);
  }

  const body: unknown = await response.json();
  const result = parseN8nResult(body, input.age, input.score);
  if (!result) {
    throw new Error('n8n yanıtı güvenli plan şemasına veya beklenen skora uymuyor.');
  }
  return result;
}
