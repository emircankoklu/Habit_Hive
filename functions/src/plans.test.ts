import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDailyScore, createFallbackPlan, parseTomorrowPlan } from './plans';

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

test('JSON planını doğrular ve tıbbi uyarıyı ekler', () => {
  const plan = parseTomorrowPlan(validPlan, 16);
  assert.ok(plan);
  assert.equal(plan.yarinSpor.length, 2);
  assert.match(plan.uyari, /tıbbi tavsiye değildir/);
  assert.match(plan.uyari, /güvendiğin bir yetişkin/);
});

test('hatalı şema veya baskı dili içeren öneri reddedilir', () => {
  assert.equal(parseTomorrowPlan({ ...validPlan, yarinSpor: [] }, 30), null);
  assert.equal(
    parseTomorrowPlan(
      { ...validPlan, motivasyon: 'Kilo vermek için daha çok çalışmalısın.' },
      30,
    ),
    null,
  );
});

test('yedek plan gençler ve çok düşük günlük veriler için hafif kalır', () => {
  const minor = createFallbackPlan(15, { adim: 12_000, su: 8, ogun: 3 });
  const lowActivity = createFallbackPlan(30, { adim: 500, su: 1, ogun: 0 });

  assert.equal(minor.yarinSpor[0].sure, '10–15 dakika');
  assert.equal(lowActivity.yarinSpor[0].sure, '10–15 dakika');
  assert.match(minor.uyari, /tıbbi tavsiye değildir/);
});

test('günlük skoru üç hedefe eşit ağırlık verir ve hedef üstünü 100 ile sınırlar', () => {
  assert.equal(calculateDailyScore({ adim: 4_000, su: 4, ogun: 2 }), 50);
  assert.equal(calculateDailyScore({ adim: 100_000, su: 30, ogun: 6 }), 100);
  assert.equal(calculateDailyScore({ adim: 0, su: 0, ogun: 0 }), 0);
});
