# Okuraf: PDF Kitap Okuyucu

PDF kitaplar için cihaz içi kitaplık ve okuma uygulaması. Expo SDK 58 (React Native 0.88), TypeScript, Expo Router.
Sunucu, hesap, API anahtarı yoktur.

## Çalıştırma
```bash
cd raf-pdf-kitaplik
npm install
npx expo start          # QR kodu Expo Go ile okut (farklı ağdaysan --tunnel)
```
App Store'daki güncel Expo Go SDK 58 içindir ve iOS'ta proje çalıştırmak için Expo hesabıyla giriş ister.

## Expo Go'ya yayınlama (EAS Update)
Proje: `@meeeellliiihh/raf-pdf-kitaplik`
```bash
npx eas-cli@latest update --branch main --environment production --message "..."
```

## Kontroller
```bash
npm run typecheck
npm test                # veritabanı, içe aktarma, arama, sesli okuma, süre ölçümü, PDF araçları, dışa aktarma, yedek
npm run build:pdf       # pdfjs-dist güncellenince assets/pdfjs/engine.html'i yeniden üretir
```

## Yapı
| Klasör | İçerik |
|---|---|
| `src/app` | Ekranlar (Expo Router) |
| `src/components` | Ortak, kitaplık, okuyucu ve grafik bileşenleri |
| `src/features` | Kitaplık, okuyucu, sesli okuma, işaretler, istatistik mantığı |
| `src/database` | SQLite geçişleri ve depolar |
| `src/services` | PDF motoru, içe aktarma, dosya sistemi, yedekleme |
| `src/theme` | Renk, boşluk, tema |

## PDF motoru
`src/services/pdf/engine/` içindeki kod PDF.js ile birlikte tek HTML dosyasına paketlenir ve WebView'de çalışır.
Dosya 512 KB'lık parçalar hâlinde istenir; yalnızca yakındaki sayfalar (en fazla 7) bellekte tutulur.

## Bilinen sınırlar
- Okuma temaları PDF dosyasını değiştirmez; renkler ekrandaki sayfada eşlenir (`engine/recolor.ts`). Fotoğraflar özgün kalır; taramada fotoğraf ile yazı ayrımı tahmindir ve bazı sayfalarda yanılabilir.
- Metin görünümü (yeniden akış) PDF'in metin katmanını kullanır: tablo, formül ve vektör çizimlerin düzeni korunmaz, metni olmayan taramalar resim olarak görünür, kıvrılma efekti yoktur.
- Gerçek iPhone/Android cihazda henüz doğrulanmadı; testler tarayıcıda ve Node'da yapıldı.
- Taranmış (görüntü) PDF'lerde seçim, arama ve sesli okuma çalışmaz; OCR yok.
- Sayfa kıvrılması WebGL ile yapılır; yalnızca yakınlaştırılmış açık kitapta kaydırmalı geçişe dönülür. Sayfa sesleri gerçek kayıttır: OpenGameArt, CC0 (`game-sound-effects` paketinden; kırpılıp ses düzeyi eşitlendi).
- Sistem parlaklığı değiştirilmez; yalnızca sayfa görüntüsü karartılır.
- Sesli okuma ekran kilitlenince duraklar; arka planda çalmaz.
- Taranmış kitabın kendi metin katmanındaki yanlış tanınmış harfler düzeltilemez; olduğu gibi okunur.
- Açık kitap (çift sayfa) yalnızca sayfa sayfa modunda.
- Yedek dosyası şifresizdir; uygulama ayarları yedeğe girmez.
- PDF araçları parolalı PDF'te çalışmaz ve bir işlemde en çok 150 MB PDF'i belleğe alır. Birleştirilecek PDF önce kitaplığa eklenmelidir.
- PDF dışa aktarmada yazı tipinde bulunmayan harfler (Arapça, emoji) kutu olarak görünür.

- İçindekiler (PDF'te varsa), parolalı PDF açma (parola saklanmaz; bu kitaplarda rafta kapak üretilmez) ve PDF'teki yazar adını alma desteklenir.

## TestFlight

Mağaza derlemesi `eas.json` içindeki `production` profilini kullanır (`com.meeeellliiihh.raf-pdf-kitaplik`). Derleme numarası her seferinde kendiliğinden artar.

## Okuraf Pro

Ücretsiz sürümde 10 kitap eklenir (`src/features/pro/limits.ts`); var olan kitaplar kilitlenmez, geri yükleme sınırsızdır. Pro tek seferlik satın almadır (`okuraf_pro`), sahiplik mağazadan okunur ve çevrimdışı açılış için ayarlarda saklanır. Sunucu yoktur. `expo-iap` yerel modülü olmayan yerlerde (Expo Go, 13'ten eski derlemeler) satın alma yapılamadığı için hiçbir özellik kilitlenmez. `okuraf_pro` ürünü App Store Connect'te oluşturulup mağazada ilk kez görülene kadar da (`proOnSale`) her şey açıktır.

## Yatay okuma

Telefonda varsayılan olarak kapalıdır: `landscape` ayarı açılana kadar uygulama dikeye kilitli kalır (`keepUpright`; `expo-screen-orientation` olmayan eski derlemelerde ekran yine döner). Açıkken ne görüneceği `landscapeView` ayarıdır (`src/features/pdf-reader/landscape.ts`):

- **Kitabın sayfası** (varsayılan): PDF sayfasının kendisi, yan boşlukları kırpılmış ve yazı sütunu ekranı dolduracak kadar büyütülmüş olarak dikey kaydırılır (`crop` seçeneği). Sütun `src/services/pdf/engine/margins.ts` içinde metin katmanından, yoksa sayfanın görüntüsünden ölçülür. Harfler hiç değişmez; taranmış kitaplarda doğru seçenek budur.
- **Yeniden dizilmiş metin**: Metin görünümünün (`engine/reflow.ts`) kaydırmalı, satır uzunluğu sınırlı hâli. Taranmış kitapta PDF'in gizli metnindeki okuma hataları görünür.
- **İki sayfa yan yana**.

- **Konum:** iki görünüm `Place` ile eşleşir (sayfa + sayfadaki yükseklik; iki metin düzeni arasında harf sırası). Kullanıcı kaydırmadan geri çevirirse açıldığı yere sapmadan döner.
- **Bellek:** ekranın çevresindeki sayfalar tutulur, en çok 60 PDF sayfası.
- **OCR:** metin motora yalnızca `Host.lines(sayfa)` üzerinden girer; ileride OCR aynı işleve satır verebilir. Bugün OCR yoktur, metin katmanı olmayan kitapta PDF gösterilir.
- **Sınırlar:** PDF paragraf bilgisi taşımaz. Cümle tam sayfa sonunda bitip paragraf sürüyorsa araya paragraf boşluğu girebilir; tablo ve formül düzeni bozulabilir. Georgia Android'de bulunmadığından sistem serifi kullanılır.
- **Yatay oku düğmesi** `expo-screen-orientation` ister; modülün olmadığı eski derlemelerde görünmez, telefonu çevirmek yine çalışır.
