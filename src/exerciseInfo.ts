export type ExerciseBodyRegion =
  | 'neck'
  | 'shoulders'
  | 'arms'
  | 'chest'
  | 'upper-back'
  | 'core'
  | 'hips'
  | 'thighs'
  | 'calves';

export interface ExerciseInfo {
  regions: ExerciseBodyRegion[];
  purpose: string;
}

export const EXERCISE_INFO: Record<string, ExerciseInfo> = {
  'esneme-kollar-yukari': {
    regions: ['shoulders', 'arms', 'upper-back'],
    purpose: 'Kolları yukarı uzatırken omuz ve üst gövde hareket açıklığını nazikçe çalıştırır.',
  },
  'esneme-yana-egilme-sag': {
    regions: ['shoulders', 'core', 'hips'],
    purpose: 'Gövdenin yan taraflarında kontrollü esneme ve yana uzanma pratiği sağlar.',
  },
  'esneme-yana-egilme-sol': {
    regions: ['shoulders', 'core', 'hips'],
    purpose: 'Gövdenin yan taraflarında kontrollü esneme ve yana uzanma pratiği sağlar.',
  },
  'esneme-gogus-acma': {
    regions: ['shoulders', 'chest', 'upper-back'],
    purpose: 'Kolları yana açarak göğüs ve omuz çevresindeki rahat hareketi destekler.',
  },
  'esneme-one-katlanma': {
    regions: ['upper-back', 'hips', 'thighs'],
    purpose: 'Kalçadan kontrollü eğilme ile arka bacak ve gövde esnekliğini çalıştırır.',
  },
  'esneme-omuz-capraz': {
    regions: ['shoulders', 'arms', 'upper-back'],
    purpose: 'Kolu göğüs önünde tutarak omuz arkasında hafif esneme pratiği sağlar.',
  },
  'esneme-boyun-rahat': {
    regions: ['neck', 'shoulders', 'upper-back'],
    purpose: 'Omuzları nazikçe indirip kaldırarak boyun ve üst sırt çevresinde gevşeme pratiği sağlar.',
  },
  'ev-yarim-squat': {
    regions: ['hips', 'thighs'],
    purpose: 'Kontrollü çömelme ve kalkışla kalça ve uyluk kaslarını devreye sokar.',
  },
  'ev-duvar-kol-kaldirma': {
    regions: ['shoulders', 'arms', 'upper-back'],
    purpose: 'Kolları yukarı itme hareketiyle omuz ve üst kol hareketini çalıştırır.',
  },
  'ev-diz-cekme': {
    regions: ['core', 'hips', 'thighs'],
    purpose: 'Diz kaldırma ile kalça hareketi, denge ve koordinasyon pratiği sağlar.',
  },
  'ev-yan-bacak-acma': {
    regions: ['hips', 'thighs'],
    purpose: 'Bacağı yana açıp kapatarak kalça çevresi ve denge kontrolünü çalıştırır.',
  },
  'ev-sandalye-kalkis': {
    regions: ['hips', 'thighs'],
    purpose: 'Kontrollü oturup kalkma hareketiyle alt gövde kuvvetini ve dengeyi çalıştırır.',
  },
  'ev-topuk-kaldirma': {
    regions: ['calves', 'hips'],
    purpose: 'Topukları kaldırıp indirmek baldır kaslarını ve ayak bileği hareketini çalıştırır.',
  },
  'ev-kol-geriye-itme': {
    regions: ['shoulders', 'arms', 'upper-back'],
    purpose: 'Kolları geriye uzatırken üst kol ve omuz çevresindeki kasları çalıştırır.',
  },
  'masa-dik-durus': {
    regions: ['shoulders', 'arms', 'upper-back'],
    purpose: 'W biçimindeki kol duruşuyla kürek kemiği çevresini ve omuz kontrolünü çalıştırır.',
  },
  'masa-omuz-yukari': {
    regions: ['neck', 'shoulders', 'upper-back'],
    purpose: 'Omuzları kontrollü kaldırıp indirerek omuz ve üst sırt hareketini çalıştırır.',
  },
  'masa-govde-rotasyon': {
    regions: ['shoulders', 'upper-back', 'core'],
    purpose: 'Kolları açarak yapılan gövde dönüşüyle üst sırt ve gövde hareketliliğini çalıştırır.',
  },
  'masa-kol-uzatma': {
    regions: ['shoulders', 'arms', 'chest', 'upper-back'],
    purpose: 'T biçiminde kol açışıyla omuz ve göğüs çevresinde kontrollü hareket pratiği sağlar.',
  },
  'masa-el-bilek-germe': {
    regions: ['arms', 'shoulders'],
    purpose: 'Öne uzatılan kolla ön kol ve bilek çevresinde hafif esneme pratiği sağlar.',
  },
  'masa-yan-boyun': {
    regions: ['neck', 'shoulders', 'upper-back'],
    purpose: 'Nazik yana eğilme ile boyun ve üst sırt çevresindeki hareketi çalıştırır.',
  },
  'masa-ayakta-gerinme': {
    regions: ['shoulders', 'core', 'hips', 'thighs'],
    purpose: 'Ayağa kalkıp gerinerek omuz, gövde ve kalça çevresinde hareket pratiği sağlar.',
  },
  'kardiyo-yerinde-adim': {
    regions: ['core', 'hips', 'thighs'],
    purpose: 'Yerinde diz kaldırma ile hafif ısınma, denge ve koordinasyon pratiği sağlar.',
  },
  'kardiyo-kol-daire': {
    regions: ['shoulders', 'arms', 'chest'],
    purpose: 'Geniş kol daireleriyle omuz hareket açıklığını ve üst gövde koordinasyonunu çalıştırır.',
  },
  'kardiyo-capraz-dokunus': {
    regions: ['shoulders', 'arms', 'core'],
    purpose: 'Çapraz kol hareketiyle üst gövde koordinasyonu ve gövde dönüşünü çalıştırır.',
  },
  'kardiyo-yan-adim': {
    regions: ['shoulders', 'hips', 'thighs'],
    purpose: 'Yana adım ve kol kaldırmayı birleştirerek hafif ısınma ve koordinasyon pratiği sağlar.',
  },
  'kardiyo-boks-yumruk': {
    regions: ['shoulders', 'arms', 'core'],
    purpose: 'Hafif gölge yumruklarla kol kontrolü ve gövde koordinasyonunu çalıştırır.',
  },
  'kardiyo-topuk-kalca': {
    regions: ['hips', 'thighs'],
    purpose: 'Topukları kalçaya doğru çekerek bacak koordinasyonu ve hafif ısınma pratiği sağlar.',
  },
  'kardiyo-yavas-tempo': {
    regions: ['hips', 'thighs', 'calves'],
    purpose: 'Ritmik adımlarla bacak hareketini ve hafif tempo koordinasyonunu çalıştırır.',
  },
  'nefes-kolla-nefes': {
    regions: ['shoulders', 'arms', 'chest'],
    purpose: 'Kolları nefesle eşleştirerek yavaş ve kontrollü üst gövde hareketi pratiği sağlar.',
  },
  'nefes-kalp-acilis': {
    regions: ['shoulders', 'chest', 'upper-back'],
    purpose: 'Göğsü açıp nefesi yavaşlatırken omuz ve üst gövde hareketini çalıştırır.',
  },
  'nefes-yavas-egilme': {
    regions: ['shoulders', 'core', 'hips'],
    purpose: 'Yavaş yana salınımla gövde hareketini sakin nefes ritmiyle birleştirir.',
  },
  'nefes-omuz-dusurme': {
    regions: ['neck', 'shoulders', 'upper-back'],
    purpose: 'Omuzları indirip nefesi yavaşlatarak üst gövde gevşeme pratiği sağlar.',
  },
  'nefes-denge-durusu': {
    regions: ['core', 'hips', 'thighs'],
    purpose: 'Sabit duruş ve sakin nefesle denge ve odak kontrolünü çalıştırır.',
  },
  'nefes-kol-indirme': {
    regions: ['shoulders', 'arms', 'chest'],
    purpose: 'Kolları yavaşça indirirken hareketi sakin nefes ritmiyle eşleştirir.',
  },
  'nefes-kapanis': {
    regions: ['neck', 'shoulders', 'core'],
    purpose: 'Dik duruş ve sakin nefesle hafif bir tüm gövde kapanış pratiği sağlar.',
  },
};

export function getExerciseInfo(exerciseId: string): ExerciseInfo {
  const info = EXERCISE_INFO[exerciseId];
  if (!info) {
    throw new Error(`Exercise information is missing for "${exerciseId}".`);
  }
  return info;
}
