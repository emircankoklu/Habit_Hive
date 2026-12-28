# HabitHive

HabitHive; adım, su ve öğün takibini arı kovanından ilham alan sosyal özelliklerle birleştiren, Türkçe ve mobil öncelikli bir PWA'dır. Görsel dili turkuaz, bal sarısı ve petek hücrelerinden oluşur. Uygulama sağlık veya tıbbi tavsiye vermez.

## Özellikler

- Anonim başlangıç, 8.000 adım / 8 bardak su / 3 öğün hedefleri; günlük en fazla 100.000 adım, 30 bardak su ve 6 öğün kaydı
- E-posta hesabına bağlanınca aynı kullanıcı kimliğini koruyan profil ve günlük kayıtlar
- Kullanıcının saat dilimine göre günlük kayıt ve kaydedilmiş günlerden hesaplanan seri
- Hedefleri eşit ağırlıkla hesaplanan 0–100 günlük skor; günü kaydedince n8n ile yarın planı ve güvenli şablon yedeği
- Son 7/30 günlük alışkanlık özeti ve veri yeterliliğini sunucu tarafında hesaplayan HoneyTwin Behavioral Engine
- 7/14 günlük What If hedef planları; geçmiş ölçüm ve aritmetik hedef farklarıyla, başarı olasılığı veya tahmin üretmeden
- Pazartesi-pazar ve takvim ayına göre sunucuda hesaplanıp saklanan rozetler
- En fazla 15 üyeli kovanlar; sunucuda doğrulanan seri eşiği, davet kodu ve ortak bal göstergesi
- Kovan üyelerine özel gerçek zamanlı sohbet; 500 karakter sınırı ve en fazla 5 MB fotoğraf
- Profil sekmesinde e-posta/şifreyle giriş, tema seçimi, kullanıcıya özel profil fotoğrafı ve sayaçların dokunuş başına artış ayarları
- MediaPipe ile cihazda çalışan egzersiz kamerası; sesli kadraj yönlendirmesi, hareket döngüsü sayacı, tekrar kutlamaları ve egzersize özel vücut haritası
- Android'de ayrı ve isteğe bağlı onayla cihazın günlük toplam ekran süresini okuma; yalnızca toplam dakika, en fazla 23 saat, kullanıcının Firestore hesabına eşitlenir
- Adım, su ve öğün kartlarında animasyonlu arı maskotu ve özel sayaç görselleri
- Fotoğraf yüklemeden önce istemcide küçültme; sohbet görselleri en fazla 1.280 px, avatarlar 512 px
- Açık/koyu tema, büyük dokunma alanları, animasyonlar ve ana ekrana eklenebilir PWA

### Canlı egzersiz ekranı

Poz algılama MediaPipe ile cihazda çalışır; kamera görüntüsü kaydedilmez veya sunucuya gönderilmez. Sayaç, egzersiz için tanımlı hedef poza girilip gereken süre tutulduktan ve başlangıç duruşuna dönüldükten sonra ilerler; eklem geometrisi, koordinat yumuşatma ve kadraj ölçümleri ayrı regresyon testleriyle doğrulanır. Telefon uzaktayken ekrandaki büyük Türkçe yönlendirmeler ve isteğe bağlı konuşma; kişiyi kadraja alma, kameraya yaklaşma/uzaklaşma ve sağa/sola yerleşme için ipucu verir. Egzersiz kartındaki **Hareket hakkında** düğmesi çalışan bölgeleri sade bir yerel SVG vücut haritası ve kısa açıklamayla gösterir. Beta etiketli hareketlerde kamera hedefleri deneysel kalabilir; tekrar sayımı cihaz, açı ve görünür landmark kalitesine bağlıdır.

## Proje yapısı

```text
Habit_Hive/
├── functions/
│   ├── src/
│   │   ├── admin.ts
│   │   ├── badges.ts
│   │   ├── behavior.test.ts
│   │   ├── behavior.ts
│   │   ├── honeyTwinData.ts
│   │   ├── honeyTwin.ts
│   │   ├── badges.test.ts
│   │   ├── hives.ts
│   │   ├── index.ts
│   │   ├── n8n.ts
│   │   ├── n8n.test.ts
│   │   ├── plans.ts
│   │   ├── plans.test.ts
│   │   ├── streak.ts
│   │   ├── streak.test.ts
│   │   ├── whatIf.ts
│   │   ├── whatIf.test.ts
│   │   ├── users.ts
│   │   └── validation.ts
│   └── package.json
├── ml/
│   └── honeytwin/
│       ├── honeytwin_ml/
│       ├── tests/
│       ├── README.md
│       └── requirements.txt
├── src/
│   ├── App.tsx
│   ├── HoneyTwin.tsx
│   ├── WeekTwo.tsx
│   ├── cloudFunctions.ts
│   ├── contracts.ts
│   ├── firebase.ts
│   ├── image.ts
│   ├── screenTime.ts
│   └── styles.css
├── n8n/
│   └── habithive-daily-score-plan.json
├── android/
│   └── app/src/main/java/com/habithive/app/
│       ├── AndroidScreenTimePlugin.java
│       └── MainActivity.java
├── public/
│   ├── icons/
│   └── images/
│       ├── focus-timer.jpeg
│       ├── meal-flower.jpeg
│       ├── steps-shoe.jpeg
│       └── water-drop.jpeg
├── tests/
│   ├── firestore.rules.test.ts
│   └── storage.rules.test.ts
├── firestore.rules
├── storage.rules
└── firebase.json
```

## Gereksinimler

- Uygulama ve testler için Node.js 24.15 veya üzeri
- Cloud Functions dağıtımı için Node.js 22 çalışma zamanı
- Emülatörler için Java 21 veya üzeri
- Firebase CLI (proje komutları `npx` ile çalıştırılır)

## Firebase projesi ve yerel kurulum

1. [Firebase Console](https://console.firebase.google.com/) üzerinden proje oluştur.
2. **Authentication → Sign-in method** bölümünde **Anonymous** ve **Email/Password** yöntemlerini etkinleştir.
3. **Firestore Database** oluştur.
4. **Storage → Get started** bölümünden Cloud Storage'ı etkinleştir. Firestore ve Storage'ı mümkünse aynı bölgede oluştur.
5. **Project settings → General → Your apps** bölümünde web uygulaması ekle. Firebase web yapılandırmasındaki `storageBucket` değerini de al.
6. `.env.example` dosyasını `.env.local` adıyla kopyala ve Firebase web uygulama değerlerini gir. `.env.local` Git'e gönderilmez.
7. Projeyi seçmek için `npx firebase-tools login` ve ardından `npx firebase-tools use --add` komutlarını çalıştır.

PowerShell'de proje klasörüne geçip bağımlılıkları kur:

```powershell
cd C:\Users\Eck\Desktop\Cosmohacks\Habit_Hive
Copy-Item .env.example .env.local
npm install
npm --prefix functions install
```

`.env.local` içinde yerel geliştirme için `VITE_USE_EMULATORS=true` ve `VITE_PREVIEW_MODE=false` kullan. Emülatörleri başlat:

```powershell
npm run emulators
```

Bu komut Authentication, Functions, Firestore ve Storage emülatörlerini açar. Terminal açık kalsın. İkinci PowerShell penceresinde:

```powershell
cd C:\Users\Eck\Desktop\Cosmohacks\Habit_Hive
npm run dev
```

Vite'ın verdiği adresi (genellikle `http://localhost:5173`) aç. Emülatör panosu `http://127.0.0.1:4000` adresindedir. `demo-habithive` demo proje kimliği kullanılır; uygulama gerçek Firebase verisine bağlanmaz.

## Spark ücretsiz demo modu

`VITE_SPARK_MODE=true` (varsayılan) ile profil ve günlük kayıtlar doğrudan kullanıcının kendi Firestore belgelerine kaydedilir. Kurallar e-posta hesabı, zorunlu onay, profil alanları ve günlük değer aralıklarını doğrular; kullanıcı başka bir hesaba yazamaz. Seri ve günlük skor istemcide hesaplanır ve sunucu tarafından doğrulanmış kabul edilmemelidir. Sunucuya bağlı n8n planı, rozet, kovan/sohbet ve Storage fotoğraf özellikleri bu modda kapalıdır.

Bu mod hackathon demosunda temel kullanıcı akışını gerçek Firebase Auth ve Firestore ile göstermeyi sağlar; uygulamanın özgün sunucu tarafı güvenlik garantisinin yerine geçmez. `VITE_SPARK_MODE=false` yalnızca Cloud Functions dağıtılmış ve Storage kullanılabilir durumdaysa seçilmelidir. Blaze'e geçmeden önce ücret ve faturalandırma onayını hesap sahibi vermelidir.

### HabitHive canlı Firebase kontrolü

Yerel `.env.local` ayarları `habithive-32911` Firebase projesini kullanıyor; emülatör ve önizleme kapalı. Konsol kontrolünde Firestore `europe-west1` bölgesinde mevcut, e-posta/şifre ve anonim Auth sağlayıcıları etkin, Hosting'de dağıtım geçmişi var. Proje Spark planında; Cloud Storage henüz başlatılmadığı için Storage ve ücretli Cloud Functions dağıtımı kullanılamıyor. `VITE_SPARK_MODE=true` açıkça ayarlanmıştır; bu nedenle mevcut canlı bağlantı bilerek Spark akışında kalır.

Canlı sunucu özelliklerine geçiş sırası:

1. Hesap sahibi Firebase projesinin Blaze faturalandırmasını ve beklenen ücretleri gözden geçirip etkinleştirir. Bu adım ücret doğurabilir; otomatikleştirilmemelidir.
2. Firebase Storage başlatılır ve `storage.rules` dağıtılır. Storage bölgesi Firestore ile uyumlu seçilir.
3. Cloud Functions dağıtılır; n8n kullanılacaksa `N8N_WEBHOOK_URL` ve `N8N_WEBHOOK_SECRET` Secret Manager'a eklenir.
4. Auth/Firestore/Storage/Functions davranışı canlı projede doğrulanır ve güvenlik kuralları yayımlanır.
5. Yalnızca dağıtım tamamlanıp doğrulandıktan sonra `.env.local` içinde `VITE_SPARK_MODE=false` yapılır ve istemci yeniden derlenir.

Firestore kuralları profil ve günlük kayıtlarını kullanıcı UID'siyle sınırlar. Firestore App Check henüz etkin görünmüyor; canlı trafik öncesi web ve Android istemcileri için App Check kaydı ve kademeli enforcement ayrıca planlanmalıdır. Enforcement, doğrulanmamış istemcilerin isteklerini reddedebileceği için önce istemci doğrulamasıyla gözlemlenmelidir.

## n8n günlük skor ve yarın planı

Uygulama adım, su ve öğün hedeflerinin eşit ağırlıklı ortalamasını alarak günlük skoru 0–100 aralığında hesaplar; hedef üstü değerler ilgili hedefte sınırlanır. Sunucu skoru Firestore'a yazar ve n8n yanıtındaki skorla doğrular. n8n'e yaş, günlük ölçümler, hedefler ve son üç günün kısa özeti gönderilir. İçe aktarılan başlangıç workflow'u yaş ve bugünkü skorla yarın planı üretir; istersen son gün özetini de planlama adımlarına dahil edebilirsin. n8n yanıtı şemaya uymazsa veya servis erişilemezse güvenli şablon plan gösterilir; skor kaydedilmeye devam eder.

Mevcut n8n Cloud Pro hesabında HabitHive workflow'u yayımlandı ve Webhook düğümü `X-HabitHive-Secret` Header Auth ile korundu. Yerel Functions emülatörü için URL ve gizli değer `functions/.secret.local` dosyasında bulunur; bu dosya Git'e eklenmez. Firebase projesi Spark modunda olduğundan canlı Functions bağlantısı ve tam sunucu özellikleri henüz etkin değildir.

1. HabitHive workflow'u mevcut n8n Cloud Pro instance'ına aktarıldı ve yayımlandı. Yeni bir instance kurarken **Import from file** ile `n8n/habithive-daily-score-plan.json` dosyasını içe aktar.
2. Webhook düğümü `X-HabitHive-Secret` Header Auth credential'ını kullanıyor. Credential'ı değiştirirsen yeni değeri n8n'de ve Functions Secret Manager'da güncelle.
3. Production URL ve yerel geliştirme gizli değeri `functions/.secret.local` içinde saklanır. Uygulama webhook'a sadece Firebase Cloud Function sunucusundan bağlanır; URL veya gizli değer istemciye/APK'ya eklenmez.
4. Blaze etkinleştirildikten sonra şu komutları çalıştır; sorulduğunda Production URL'yi ve n8n credential'ında kullandığın aynı gizli değeri gir:

   ```powershell
   npx firebase-tools functions:secrets:set N8N_WEBHOOK_URL --project your-firebase-project-id
   npx firebase-tools functions:secrets:set N8N_WEBHOOK_SECRET --project your-firebase-project-id
   ```

5. Functions ve kuralları dağıt:

   ```powershell
   npx firebase-tools deploy --project your-firebase-project-id --only functions,firestore:rules,storage
   ```

İlk Storage kuralları dağıtımında Firebase CLI, Storage hizmet hesabına Firestore belgelerini okuma izni vermek için onay isteyebilir. Kovan üyeliğini güvenli doğrulamak için bu izni onayla. Gerçek projede Cloud Functions/Secret Manager kullanımı için Firebase projenin uygun faturalandırma planına ve Google Cloud Secret Manager erişimine sahip olması gerekir.

Yerel emülatörde denemek için `functions/.secret.local` dosyasına şu değerleri ekle:

```text
N8N_WEBHOOK_URL=https://n8n-ornek/webhook/habithive-daily-score-plan
N8N_WEBHOOK_SECRET=yerel-gelistirme-icin-ayri-bir-gizli-deger
```

Bu dosya `.gitignore` içindedir; paylaşma ve Git'e ekleme. Workflow yalnızca gerekli yaş, günlük ölçümler ve son üç günün kısa özetini alır; isim, e-posta, cinsiyet veya Firebase UID gönderilmez. Hesap oluşturma onayı n8n'e gönderilebilecek verileri belirtir. n8n yanıtı yaşa uygun, genel bilgilendirme olmalı, tıbbi tavsiye içermemeli ve aşağıdaki yanıt şemasına uymalı. Aynı kullanıcı aynı gün yeniden kaydettiğinde var olan plan kullanılır; ikinci bir webhook çağrısı yapılmaz.

Webhook isteğinin gövdesi `dayKey`, `age`, `today`, `goals`, `score` ve `recentDays` alanlarını taşır. Workflow şu biçimde yanıt vermelidir:

```json
{
  "score": 50,
  "plan": {
    "ozet": "Yarın için sakin ve dengeli bir plan.",
    "yarinSpor": [
      { "ad": "Yürüyüş", "sure": "15 dakika", "aciklama": "Rahat bir tempoda yürü." },
      { "ad": "Esneme", "sure": "5 dakika", "aciklama": "Kendini zorlamadan esne." }
    ],
    "beslenme": [
      { "ad": "Renkli tabak", "aciklama": "Sevdiğin sebzeleri ekle." },
      { "ad": "Düzenli öğün", "aciklama": "Sana iyi gelen bir öğün seç." }
    ],
    "suOnerisi": "Suyu gün içine yay.",
    "motivasyon": "Küçük adımlar değerlidir.",
    "uyari": "Bu öneriler genel bilgilendirmedir; tıbbi tavsiye değildir."
  }
}
```

## Veri modeli

- `users/{uid}`: profil, onay zamanı, yönetici işareti, son saat dilimi ve sunucuda yazılan `streak`
- `users/{uid}/days/{YYYY-MM-DD}`: adım, su, öğün, eşit ağırlıklı `skor` (0–100), kaydedilme zamanı ve kullanıcının saat dilimi
- `users/{uid}/screenTimes/{YYYY-MM-DD}`: kullanıcının açık onayı ve Android Kullanım erişimi izniyle okunan günlük toplam ekran süresi (dakika), kayıt zamanı ve saat dilimi; uygulama adları saklanmaz
- `users/{uid}/plans/{YYYY-MM-DD}`: o günün girdisine göre ertesi gün planı, kaynak ve üretim durumu
- `users/{uid}/badges/{rozetId}`: dönem anahtarı, ilerleme, kazanılma durumu ve kazanılma zamanı
- `users/{uid}/honeyTwin/profile`: sunucuda hesaplanan son davranış özeti ve analiz zamanı; istemci yalnızca kendi profilini okuyabilir
- `users/{uid}/honeyTwin/profile/simulations/{simulationId}`: kullanıcının seçtiği varsayımsal adım hedefi, 7/14 günlük plan ve geçmişe dayalı aritmetik karşılaştırma; başarı olasılığı içermez
- `users/{uid}/honeyTwin/profile/simulations/{simulationId}/outcomes/{dayIndex}`: deneme başlatılmışsa mevcut günlük kayıttan sunucunun doğruladığı hedefe ulaşıldı bilgisi
- `hives/{id}`: ad, kurucu UID, minimum seri, en fazla 15 UID, davet kodu ve oluşturulma zamanı
- `hives/{id}/messages/{messageId}`: gönderen, en fazla 500 karakter metin, isteğe bağlı fotoğraf yolu ve zaman
- `hives/{id}/reports/{reportId}`: mesaj bildirimi ve bildiren UID
- Storage `users/{uid}/avatar.jpg`: yalnızca ilgili kullanıcının okuyup JPEG profil fotoğrafı yükleyebildiği dosya
- Storage `hives/{hiveId}/messages/{messageId}/photo.jpg`: kovan üyelerinin yüklediği görsel

Spark demo modunda kullanıcı yalnızca kendi onaylanmış profilini ve sınırları doğrulanan günlük değerlerini yazabilir; seri, istemcide bu günlük kayıtlardan hesaplanır. Sunucu modu kullanıldığında profil/gün/plan/rozet belgeleri istemciden yazılmaz; seri, rozet ve kovan işlemleri callable Cloud Functions ile doğrulanır. Kovan mesajı ve raporu Firestore kurallarıyla sınırlandırılır. Profil fotoğrafı yalnızca sahibinin hesabıyla, kovan görselleri ise yalnızca kovan üyelerince okunabilir; paylaşılabilir indirme URL'si üretilmez. Fotoğraf yüklemek için Firebase Storage etkin olmalıdır.

Yönetici işareti (`users/{uid}.admin`) varsayılan olarak `false` olur. Gerçek yöneticiler bu alanı yalnızca güvenilir Admin SDK ortamından ayarlamalıdır; uygulama istemcisi bu alanı değiştiremez.

## Test ve derleme

HoneyTwin'ın Behavioral Engine'i yalnızca kaydedilmiş ve geçerli son 30 günlük veriyi analiz eder. Yedi günlük özet için en az 5, otuz günlük özet için en az 14 kayıtlı gün yoksa profil yetersiz veri durumunu ve mevcut örnek sayılarını döndürür; eksik günleri sıfır varsaymaz. Egzersiz geçmişi mevcut veri modelinde tutulmadığından egzersiz ölçümü açıkça kullanılamıyor olarak raporlanır. Bu aşama makine öğrenmesi tahmini üretmez.

What If? senaryoları mevcut 8.000 adım hedefini, son 7 günde kaydedilmiş gerçek adım ortalamasını ve seçilen 7/14 günlük planın toplam hedefini aritmetik olarak karşılaştırır. Son 7 günde alternatif hedefe ulaşılmış kayıtlı gün sayısı yalnızca geçmiş ölçümdür; geleceğe yönelik başarı oranı değildir. Senaryo ve gerçekleşen sonuç yazımı callable Cloud Functions üzerinden yapılır, Firestore istemci yazımları kapalıdır. ML tahmin alanı doğrulanmış ve sunulabilir model bulunana kadar etkinleştirilmez.

Fonksiyonların saf seri, plan ve rozet mantığı:

```powershell
npm test
```

Uygulama TypeScript kontrolü ve üretim derlemesi:

```powershell
npm run typecheck
npm run build
```

Firestore ve Storage güvenlik kuralları testleri emülatörleri geçici olarak başlatıp kapatır:

```powershell
npm run test:rules
```

İki kural test dosyası aynı emülatör veritabanını paylaştığından test komutu dosyaları paralel çalıştırmaz. Testler profil onayı ve alan sınırlarını, anonim kullanıcının profil yazamamasını, kullanıcıların yalnızca kendi günlük değerlerini yazmasını, sunucuya özel alanları değiştirememesini ve kovan/sohbet erişimini doğrular.

### Bölüm bazında elle deneme senaryoları

- **Günlük skor/plan:** Hedeflerin eşit ağırlıklı ortalamasını ve 0/100 sınırlarını doğrula. n8n workflow'unu etkinleştir; günü kaydedince geçerli yanıtın ve yarın planının geldiğini kontrol et. Secret'ı kaldır veya geçersiz yanıt döndür; skorun kaydedildiğini ve güvenli şablon planın gösterildiğini doğrula. Aynı gün yeniden kaydet; yeni webhook çağrısı olmadığını dene. Reşit olmayan ve düşük günlük verili profillerde hareket önerilerinin hafif kaldığını kontrol et.
- **Rozet:** Pazartesi-pazar yedi günlük kayıt, haftada 5 su hedefi günü, haftada 5 adım hedefi günü, 30 günlük seri ve ay içinde 20 tam petek gününü ayrı ayrı dene. Eşik altındaki ilerlemenin kilitli gösterildiğini, eşikte kazanıldığını doğrula.
- **Kovan:** 7 günlük serisi olmayan hesapla oluşturmayı dene; reddedilmelidir. 7 günlük serili hesapla kovan kur, minimum seri belirle, davet koduyla eşik altı ve eşik üstü kullanıcıyı dene. Aynı kovana eşzamanlı katılımda üye sayısının 15'i aşmadığını ve sonraki katılımın reddedildiğini doğrula. Kurucunun ayrılmasıyla liderliğin kalan ilk üyeye geçtiğini, kurucu/yöneticinin silme yetkisini kontrol et.
- **Android ekran süresi:** APK'da Profil → Ekran süresi takibi bölümünden açıklamayı okuyup ayrı onay ver; Android Kullanım erişimi ekranında izni aç. Bugün kartındaki toplamın gün içinde yenilendiğini ve Firebase'de yalnızca dakika özetinin oluştuğunu doğrula. Uygulama adlarının kaydedilmediğini, 23 saat sınırını, izni reddetme/geri alma ve takibi durdurma akışlarını dene. Web/PWA'da sistem ekran süresi okunmamalıdır. Firebase eşitlemesi için güncel `firestore.rules` dosyasının projeye dağıtılmış olması gerekir.
- **Sohbet:** 500 karakterlik ve 501 karakterlik mesaj, metinsiz fotoğraf mesajı, görsel olmayan dosya ve 5 MB üzeri dosyayı dene. Fotoğrafın yükleme öncesi 1.280 piksele küçüldüğünü, üye olmayanın okuma/yüklemesinin reddedildiğini, mesaj sahibinin ve kovan kurucusunun silebildiğini, her mesajın bildirilebildiğini doğrula.
- **Spark demo:** Gerçek Firebase ile e-posta hesabı oluştur, profili kaydet, adım/su/öğün değerlerini artırıp kaydet ve uygulamayı yeniden açınca aynı hesaptaki verilerin geldiğini doğrula.

## Gerçek Firebase bağlantısı ve APK

Gerçek Firebase için `.env.local` değerlerini kendi Firebase web yapılandırmanla doldur; `VITE_USE_EMULATORS=false` ve `VITE_PREVIEW_MODE=false` ayarla. Spark demo modu için `VITE_SPARK_MODE=true` bırak; yalnızca Blaze ve Cloud Functions/Storage kurulumundan sonra `false` yap. Firebase web API yapılandırması istemcide görünür; servis hesabı JSON'u ve n8n webhook secret'ı istemciye eklenmez.

Firebase'e bağlı Spark demo APK'sı için gerçek web yapılandırmasını, `VITE_PREVIEW_MODE=false`, `VITE_USE_EMULATORS=false` ve `VITE_SPARK_MODE=true` ayarla. Sonra:

```powershell
npm run android:apk
```

APK `android/app/build/outputs/apk/debug/app-debug.apk` konumuna yazılır. Tamamen çevrimdışı önizleme gerekiyorsa `VITE_PREVIEW_MODE=true` kullan; bu sürümde giriş ve bulut kayıtları kapalıdır.
