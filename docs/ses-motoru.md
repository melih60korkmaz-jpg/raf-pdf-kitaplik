# Türkçe yapay zekâ ses motoru: 1. aşama incelemesi

Kaynak: depolar, model kartları, lisans dosyaları ve PyPI paketleri (31 Aralık 2026). **Hız, bellek ve doğruluk değerleri geliştiricilerin beyanıdır; bizim testimizle doğrulanmadı.** Hiçbir modele "doğal" denmedi; karar dinleyerek verilecek.

| | FreyaTTS-small | EMA Lightning | Seslen TTS | Pocket TTS Turkish (wite-tech) | XTTS v2 |
|---|---|---|---|---|---|
| Lisans (ağırlık) | Apache-2.0 | Apache-2.0 | CC BY-SA 4.0 (kod MIT) | CC BY 4.0 | CPML: **ticari kullanım yasak** |
| Güncellik | Ağustos 2026 | 24 Aralık 2026 (1.3.0) | 28 Aralık 2026 (0.3.20) | Eylül 2026 (0.1.0) | Şirket kapandı, topluluk sürüyor |
| Ses | 1 kadın | 1 ses | 16 ses (kadın, erkek, yaşlı, çocuk) | 3 kadın, 3 erkek | Klonlama |
| Duygu | Yok | Yok | 9 ton, otomatik seçim | 5 etiket | Referans sesten |
| Boyut | 183M + 377 MB çözücü | 8,6M, 34 MB | yaklaşık 330 MB | yaklaşık 440 MB | yaklaşık 0,5B |
| GPU | Önerilir (1,5 GB) | Gerekmez | Gerekmez | Gerekmez | Önerilir |
| CPU'da 1 sn ses | 0,70 sn (Apple M3) | 0,17 sn | 0,2–0,4 sn | yaklaşık 0,2 sn (tek iş parçacığı) | ölçülmedi |
| Uzun metin | Cümleciklere böler | Cümleciklere böler | Cümle cümle akış, paragraf ezgisi | Cümle cümle | Kısa parça gerekir |
| Kelime zamanı | Yok | **Var** (40 ms) | Belirtilmemiş | Belirtilmemiş | Yok |
| Sayı ve tarih okuma | Basit | normalizer-tr | turkce-normalize | Paket içinde | Sınırlı |

## Sonuçlar

- **XTTS v2 elendi.** Lisansı modelin ve ürettiği seslerin ticari kullanımına izin vermiyor; Okuraf ücretli Pro sattığı için kullanılamaz.
- **FreyaTTS geride.** EMA kartındaki karşılaştırmada kelime hatası %12, kendi beyanında %8; tek ses ve GPU ihtiyacı var. Doğal olan büyük modeli açık değil. Eğitim verisinin kaynağı model kartında belirtilmemiş.
- **EMA Lightning:** en hafif, en ucuz ve kelime zamanı veren tek aday. Tek sesi var; geliştiricisi doğallık için "iyi, en iyisi değil" diyor.
- **Seslen TTS:** ses ve ton çeşidi en geniş, kitap okumaya en yakın özellikler (anlatı üslubu, paragraf ezgisi). CC BY-SA koşulu nedeniyle atıf gerekir; üretilen sese aynı lisansın uygulanıp uygulanmadığı yayından önce doğrulanmalı.
- **Pocket TTS Turkish:** kadın ve erkek sesi, sade lisans (atıf yeterli).
- **Ortak koşul:** sesin yapay zekâ ile üretildiği dinleyiciye söylenmeli.

## Maliyet

300 sayfalık kitap yaklaşık 540 bin karakter, yaklaşık 10–11 saat sestir. Geliştirici hızlarına göre EMA ile yaklaşık 2, Seslen ile 2–4 saat işlemci süresi demektir (varsayım: sayfa başına 1.800 karakter, saniyede 14 karakter). Sunucu fiyatı, hız kendi makinemizde ölçüldükten sonra hesaplanacak.

## Seçim ve kendi ölçümümüz

Seçilen sesler: **Ema** (EMA Lightning), **Ayşe** (Seslen), **Mert** (Pocket `male_2`), **Kerem** (Pocket `male_3`). Ekran kartsız 4 çekirdekli makinede ölçüldü.

| Ses | 1 sn ses için süre | Bellek (motor) | 126 kelimede farklı duyulan |
|---|---|---|---|
| Ema | 0,10–0,17 sn | 1,1 GB | 0 |
| Ayşe | 0,37–0,61 sn (bir ölçüm 2,08) | 1,3 GB | 0 |
| Mert | 0,55–0,57 sn | 1,6 GB (Kerem ile ortak) | 2 |
| Kerem | 0,56–0,66 sn | | 6 |

Kelimeler Whisper small ile denetlendi; bitişik/ayrı yazım farkları sayılmadı. Farkların bir kısmı tanıyıcının hatası olabilir. Atlanan veya tekrarlanan kelime çıkmadı.

## Yapı

- `server/`: FastAPI. Uçlar: `/tts/generate`, `/tts/voices`, `/tts/health`, `/tts/jobs/{id}`, `/tts/jobs/{id}/audio`, `/tts/cancel/{id}`. Erişim kodları `TTS_ACCESS_CODES`, günlük harf sınırı `TTS_DAILY_CHARS`. Metin ve ses diske veya günlüğe yazılmaz. Deneme: `python server/test_server.py URL KOD`.
- Uygulama: mevcut `SpeechController` iki sesi de sürer. `NeuralSpeaker` sıradaki üç cümleyi önceden hazırlar; sesler telefonda en çok 200 MB saklanır.
- Kod uygulamanın içinde yoktur, kullanıcı girer. Mağaza sürümünde herkese ortak kod verilmemeli; Pro sahipliğine bağlı yetkilendirme gerekir.

## Ema telefonda

- Modeller `assets/ema/` içinde (ONNX, 18 MB). Ağırlıklar yarım duyarlıkla saklanır, açılırken tam duyarlığa çevrilir. Çalıştırıcı: `onnxruntime-react-native`.
- `src/features/audio/ema/`: `spoken.ts` sayı, tarih ve kısaltmaları yazıya çevirir; `synth.ts` modeli sürer; `phoneEma.ts` telefondaki çalıştırıcıyı açar.
- Çalıştırıcı uygulamanın yerel kısmındadır: Expo Go'da ve 1.0.0 (15) ile öncesinde Ema telefonda çalışmaz, uygulama telefonun sesini kullanır.
- Bilgisayarda iki iş parçacığıyla 1 saniyelik ses 0,09–0,11 saniyede üretildi; 126 kelimede bir kelime farklı duyuldu. iPhone'daki hız, ısınma ve pil ölçülmedi.
- Mert, Kerem ve Ayşe için ses sunucusu gerekir.

## Kalan

1. Sunucuyu yayınlamak. `server/Dockerfile` hazır, imaj henüz derlenmedi.
2. Gerçek telefonda deneme.
3. Ekran kilitliyken okuma: arka plan ses izni ve yeni derleme ister.
