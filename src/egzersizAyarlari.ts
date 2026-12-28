export type AciTuru =
  | 'solOmuz'
  | 'sagOmuz'
  | 'solDirsek'
  | 'sagDirsek'
  | 'solKalca'
  | 'sagKalca'
  | 'solDiz'
  | 'sagDiz'
  | 'govdeEgimi'
  | 'omuzSeviyeFarki'
  | 'omuzKulakMesafesi'
  | 'kollarArasiMesafeOrani'
  | 'dizKalcaOrani';

export type KameraYonu = 'on' | 'yan';

export type KategoriId =
  | 'esneme'
  | 'basit_ev_egzersizleri'
  | 'masa_basi_durus'
  | 'isinma_hafif_kardiyo'
  | 'nefes_gevseme';

export interface EgzersizAyarYapilandirmasi {
  performans: {
    hedefFps: number;
    minHedefFps: number;
    kameraGenislik: number;
    kameraYukseklik: number;
    modelYolu: string;
    modelYedekUrl: string;
    wasmKokYolu: string;
    minAlgilamaGuveni: number;
    minIzlemeGuveni: number;
  };
  kadraj: {
    minGorunurlukEsigi: number;
    minBoyOrani: number;
    maxBoyOrani: number;
    minYatayKenar: number;
    maxYatayKenar: number;
    minMerkezX: number;
    maxMerkezX: number;
    minParlaklik: number;
    maxTelefonSarsinti: number;
    kararlilikSuresiMs: number;
    hareketSirasiBozulmaEsigiMs: number;
    yanDonusMaxOmuzOrani: number;
  };
  yumusatma: {
    minCutoff: number;
    beta: number;
    dCutoff: number;
  };
  geriBildirim: {
    minHataKareSayisi: number;
    minGorunurlukKareSayisi: number;
    sesliBildirimBeklemeMs: number;
    ovguBeklemeMs: number;
    sesDili: 'tr-TR';
    sesHizi: number;
  };
  yasYogunlugu: {
    gencMaxYas: number;
    yetiskinMaxYas: number;
    genc: { tekrarCarpani: number; tutmaCarpani: number; aciToleransi: number; etiket: string };
    yetiskin: { tekrarCarpani: number; tutmaCarpani: number; aciToleransi: number; etiket: string };
    ileriYas: { tekrarCarpani: number; tutmaCarpani: number; aciToleransi: number; etiket: string };
  };
  guvenlik: {
    tibbiUyari: string;
    gizlilikMetni: string;
    kameraTalimat: string;
  };
}

export const EGZERSIZ_AYARLARI: EgzersizAyarYapilandirmasi = {
  performans: {
    hedefFps: 20,
    minHedefFps: 15,
    kameraGenislik: 480,
    kameraYukseklik: 360,
    modelYolu: '/mediapipe/models/pose_landmarker_lite.task',
    modelYedekUrl:
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
    wasmKokYolu: '/mediapipe/wasm',
    minAlgilamaGuveni: 0.5,
    minIzlemeGuveni: 0.5,
  },
  kadraj: {
    minGorunurlukEsigi: 0.52,
    minBoyOrani: 0.58, // Ekran yüksekliğinin yaklaşık %60'ı
    maxBoyOrani: 0.86, // Ekran yüksekliğinin yaklaşık %85'i
    minYatayKenar: 0.05,
    maxYatayKenar: 0.95,
    minMerkezX: 0.28,
    maxMerkezX: 0.72,
    minParlaklik: 48,
    maxTelefonSarsinti: 22,
    kararlilikSuresiMs: 1500, // 1,5 saniye üst üste sağlanınca otomatik başla
    hareketSirasiBozulmaEsigiMs: 1100,
    yanDonusMaxOmuzOrani: 0.52,
  },
  yumusatma: {
    minCutoff: 1.4,
    beta: 0.08,
    dCutoff: 1.0,
  },
  geriBildirim: {
    minHataKareSayisi: 3, // En az 3 ardışık karede sürerse uyar
    minGorunurlukKareSayisi: 4,
    sesliBildirimBeklemeMs: 2800,
    ovguBeklemeMs: 4200,
    sesDili: 'tr-TR',
    sesHizi: 1.0,
  },
  yasYogunlugu: {
    gencMaxYas: 17,
    yetiskinMaxYas: 54,
    genc: {
      tekrarCarpani: 0.75,
      tutmaCarpani: 0.8,
      aciToleransi: 6,
      etiket: 'Genç Dostu Tempo',
    },
    yetiskin: {
      tekrarCarpani: 1.0,
      tutmaCarpani: 1.0,
      aciToleransi: 5,
      etiket: 'Standart Tempo',
    },
    ileriYas: {
      tekrarCarpani: 0.7,
      tutmaCarpani: 0.8,
      aciToleransi: 8,
      etiket: 'Nazik ve Kontrollü Tempo',
    },
  },
  guvenlik: {
    tibbiUyari: 'Ağrı hissedersen hareketi bırak; bu içerik tıbbi tavsiye değildir.',
    gizlilikMetni:
      'Kamera görüntün hiçbir şekilde kaydedilmez ve sunucuya gönderilmez. Poz algılama tamamen telefonun/tarayıcının içinde çalışır; yalnızca tamamladığın hareket sayısı ve süresi hesabına kaydedilir.',
    kameraTalimat: 'Telefonu masaya yasla, ekran sana dönük olsun.',
  },
};

export function yasIcinYogunlukAl(yas: number | null | undefined) {
  const gecerliYas = typeof yas === 'number' && Number.isFinite(yas) ? yas : 26;
  if (gecerliYas <= EGZERSIZ_AYARLARI.yasYogunlugu.gencMaxYas) {
    return EGZERSIZ_AYARLARI.yasYogunlugu.genc;
  }
  if (gecerliYas <= EGZERSIZ_AYARLARI.yasYogunlugu.yetiskinMaxYas) {
    return EGZERSIZ_AYARLARI.yasYogunlugu.yetiskin;
  }
  return EGZERSIZ_AYARLARI.yasYogunlugu.ileriYas;
}
