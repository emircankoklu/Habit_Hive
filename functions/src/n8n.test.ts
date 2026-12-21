import assert from 'node:assert/strict';
import test from 'node:test';
import { parseN8nResult } from './n8n';

const validPlan = {
  ozet: 'Yarın için sakin ve dengeli bir plan.',
  yarinSpor: [
    { ad: 'Yürüyüş', sure: '15 dakika', aciklama: 'Rahat bir tempoda yürü.' },
    { ad: 'Esneme', sure: '5 dakika', aciklama: 'Kendini zorlamadan esne.' },
  ],
  beslenme: [
    { ad: 'Renkli tabak', aciklama: 'Sevdiğin sebzeleri ekle.' },
    { ad: 'Düzenli öğün', aciklama: 'Sana iyi gelen bir öğün seç.' },
  ],
  suOnerisi: 'Suyu gün içine yay.',
  motivasyon: 'Küçük adımlar değerlidir.',
  uyari: 'Genel bilgilendirme.',
};

test('n8n yanıtında doğru skoru ve güvenli planı kabul eder', () => {
  const result = parseN8nResult({ score: 50, plan: validPlan }, 30, 50);
  assert.ok(result);
  assert.equal(result.score, 50);
  assert.match(result.plan.uyari, /sağlık uzmanına danış/);
});

test('yanlış skor veya güvenli olmayan plan n8n yanıtını reddeder', () => {
  assert.equal(parseN8nResult({ score: 51, plan: validPlan }, 30, 50), null);
  assert.equal(
    parseN8nResult(
      { score: 50, plan: { ...validPlan, motivasyon: 'Kilo vermelisin.' } },
      30,
      50,
    ),
    null,
  );
});
