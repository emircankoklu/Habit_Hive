import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateBehavioralProfile, type BehaviorDay } from './behavior';

function makeDay(
  dayKey: string,
  values: Partial<Omit<BehaviorDay, 'dayKey'>> = {},
): BehaviorDay {
  return {
    dayKey,
    adim: values.adim ?? 8_000,
    su: values.su ?? 8,
    ogun: values.ogun ?? 3,
  };
}

test('boş geçmişte eksik veriyi belirtir ve ortalamalar üretmez', () => {
  const profile = calculateBehavioralProfile('2026-07-14', [], null);

  assert.equal(profile.yeterlilik.durum, 'yetersiz');
  assert.equal(profile.son7Gun.kayitliGun, 0);
  assert.equal(profile.son7Gun.eksikGun, 7);
  assert.equal(profile.son7Gun.ortalama.adim, null);
  assert.equal(profile.son30Gun.ortalama.su, null);
  assert.equal(profile.egzersizTakibi.mevcut, false);
});

test('belirlenen haftalık ve aylık kayıt eşiklerinde profili yeterli işaretler', () => {
  const today = new Date('2026-07-14T00:00:00.000Z');
  const dayKeys = [
    ...Array.from({ length: 5 }, (_, index) => index),
    ...Array.from({ length: 9 }, (_, index) => index + 7),
  ].map((offset) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - offset);
    return date.toISOString().slice(0, 10);
  });
  const profile = calculateBehavioralProfile(
    '2026-07-14',
    dayKeys.map((dayKey) => makeDay(dayKey)),
    14,
  );

  assert.equal(profile.yeterlilik.durum, 'yeterli');
  assert.equal(profile.son7Gun.kayitliGun, 5);
  assert.equal(profile.son30Gun.kayitliGun, 14);
});

test('yalnızca kaydedilmiş gün örneklerini kullanıp hedef oranlarını hesaplar', () => {
  const profile = calculateBehavioralProfile(
    '2026-07-14',
    [
      makeDay('2026-07-14'),
      makeDay('2026-07-13', { adim: 4_000, su: 4, ogun: 2 }),
      makeDay('2026-08-01'),
    ],
    3,
    1,
  );

  assert.equal(profile.son7Gun.kayitliGun, 2);
  assert.equal(profile.son7Gun.eksikGun, 5);
  assert.equal(profile.son7Gun.ortalama.adim, 6_000);
  assert.equal(profile.son7Gun.hedefTamamlama.adim, 0.5);
  assert.equal(profile.son7Gun.hedefTamamlama.tumHedefler, 0.5);
  assert.equal(profile.mevcutSeri, 3);
  assert.equal(profile.gecersizKayitSayisi, 1);
});

test('hafta içi/sonu ve önceki hafta farklarını yalnızca yeterli örnekle hesaplar', () => {
  const profile = calculateBehavioralProfile(
    '2026-07-14',
    [
      makeDay('2026-07-14', { adim: 10_000 }),
      makeDay('2026-07-13', { adim: 10_000 }),
      makeDay('2026-07-12', { adim: 5_000 }),
      makeDay('2026-07-11', { adim: 5_000 }),
      makeDay('2026-07-10', { adim: 10_000 }),
      makeDay('2026-07-09', { adim: 10_000 }),
      makeDay('2026-07-08', { adim: 10_000 }),
      makeDay('2026-07-06', { adim: 5_000 }),
      makeDay('2026-07-05', { adim: 5_000 }),
    ],
    8,
  );

  assert.equal(profile.yeterlilik.durum, 'yetersiz');
  assert.equal(profile.haftaIciHaftaSonu.durum, 'yeterli');
  assert.equal(profile.haftaIciHaftaSonu.ortalamaFarki.adim, -5_000);
  assert.equal(profile.oncekiHaftaDegisimi.durum, 'yetersiz');
  assert.equal(profile.oncekiHaftaDegisimi.ortalamaFarki.adim, null);
});

test('takvim günü biçimi ve geçerliliğini doğrular', () => {
  assert.throws(() => calculateBehavioralProfile('2026-02-30', [], null));
  assert.throws(() => calculateBehavioralProfile('2026-07-14', [makeDay('2026-7-1')], null));
});
