import { beforeEach, describe, expect, it } from 'vitest';
import {
  callGeminiStructured,
  resetGeminiKeyStateForTests,
  selectOrderedKeysForRequest,
} from './geminiService';

describe('Gemini dual-key failover and load balancing', () => {
  const keyA = 'AIzaSyTestKeyOne1234567890';
  const keyB = 'AIzaSyTestKeyTwo1234567890';

  beforeEach(() => {
    resetGeminiKeyStateForTests();
  });

  it('distributes requests across keys using round-robin', () => {
    const first = selectOrderedKeysForRequest([keyA, keyB]);
    const second = selectOrderedKeysForRequest([keyA, keyB]);
    expect(first).toEqual([keyA, keyB]);
    expect(second).toEqual([keyB, keyA]);
  });

  it('immediately fails over from quota-exhausted (429) or overloaded (503) key to backup key and cools down failing key', async () => {
    const calledKeys: string[] = [];
    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      const usedKey = headers['x-goog-api-key'];
      calledKeys.push(usedKey);

      if (usedKey === keyA) {
        return new Response('RESOURCE_EXHAUSTED', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const firstResult = await callGeminiStructured<{ ok: boolean }>({
      systemInstruction: 'test',
      parts: [{ text: 'hello' }],
      schema: { type: 'object' },
      keysOverride: [keyA, keyB],
      fetchImpl: mockFetch,
    });
    expect(firstResult.ok).toBe(true);
    expect(calledKeys).toEqual([keyA, keyB]);

    // Subsequent call should go directly to healthy keyB without hitting cooled-down keyA first
    calledKeys.length = 0;
    const secondResult = await callGeminiStructured<{ ok: boolean }>({
      systemInstruction: 'test',
      parts: [{ text: 'hello again' }],
      schema: { type: 'object' },
      keysOverride: [keyA, keyB],
      fetchImpl: mockFetch,
    });
    expect(secondResult.ok).toBe(true);
    expect(calledKeys).toEqual([keyB]);
  });

  it('fails over on high-traffic 503 error immediately', async () => {
    const calledKeys: string[] = [];
    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      const usedKey = headers['x-goog-api-key'];
      calledKeys.push(usedKey);

      if (usedKey === keyA) {
        return new Response('UNAVAILABLE', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ad":"Elma"}' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const result = await callGeminiStructured<{ ad: string }>({
      systemInstruction: 'test',
      parts: [{ text: 'elma' }],
      schema: { type: 'object' },
      keysOverride: [keyA, keyB],
      fetchImpl: mockFetch,
    });
    expect(result.ad).toBe('Elma');
    expect(calledKeys).toEqual([keyA, keyB]);
  });
});
