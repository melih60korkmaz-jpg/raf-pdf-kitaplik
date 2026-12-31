# Geliştirme planı

Her aşama test edilip yayınlandıktan sonra sıradakine geçilir. Var olan işlev ikinci kez yazılmaz.

## Aşama 1 — Okuma ekranı (tamamlandı)

| Özellik | Önceden | Yapılan |
| --- | --- | --- |
| Odaklanma modu | Ortaya dokununca çubuklar gizleniyordu | Sayfa tam ekranı kaplar; çubuklar yalnızca dokununca üstte açılır, sayfa oynamaz |
| Sayfa gezinme | Küçük çubuk, sayfa numarası girme | Balon, hassas sürükleme, ilk/son sayfa, yüzde, kalınan sayfaya dönüş |
| Bölümler | Yalnızca PDF'in içindekiler listesi; kayıt yoktu | `chapters` ve `read_pages` tabloları, ekleme/düzenleme/silme, bölüm ilerlemesi |
| Sayfa düzeni | Tek, çift, dikey, sığdırma vardı ama dağınıktı | Tek seçimde toplandı; çift sayfada eşit genişlik, yakınlaştırma odağı ve yatay yerleşim düzeltildi |

## Aşama 2 — Kitap Masası (tamamlandı)

- `desk/[bookId]`: özet, not, alıntı, bölüm, kelime, okuma günlüğü, değerlendirme, yer imi, vurgu. Kitap detayından ve okuyucu menüsünden açılır.
- Okuyucuda seçilen metin alıntı, kelime (geçtiği cümleyle) veya not olur. Bütün kitapların alıntı ve kelimeleri Keşfet'tedir.
- Bölüm adı saklanmaz, sayfadan hesaplanır. Kitap başına tek değerlendirme vardır; bitirme tarihi kitabın kendi kaydındadır.
- Özetler ortak dışa aktarma ekranından paylaşılır (Aşama 5).
- Veritabanı: 6. geçiş (`summaries`, `quotes`, `vocabulary`, `book_reviews`; `notes` için başlık ve renk). Yedeğe dahildir, eski yedekler açılır.

## Aşama 3 — Kitaplık (tamamlandı)

- Raf, sırt, ızgara, liste; kapaklarda okuma çizgisi, bitende onay işareti.
- Detay ekranı: ilerleme, son okunma, bölüm sayısı, baştan başlama (kalınan yer, okumaya devam edilene kadar korunur), geçmiş.
- Okuma geçmişi `reading_activities` görünümüdür: ayrı kayıt tutulmaz, not, alıntı, oturum gibi kayıtların tarihinden türetilir. Silinen kayıt geçmişten de çıkar.
- Oturumlar başlangıç ve bitiş sayfasını tutar; çift sayfada iki sayfa da sayılır.

## Aşama 4 — İstatistik ve zamanlayıcı (tamamlandı)

- Toplamlar, 30 günlük ortalama, en uzun oturum; 7 gün, 30 gün, 12 hafta, 12 ay grafikleri; hedefe göre renklenen takvim.
- Bitiş tahmini son 14 günün hızına dayanır; en az iki ayrı gün okunmadıysa verilmez.
- Zamanlayıcı ayrı istatistik tutmaz, ölçülen oturumu yönetir. Arka planda veya başka ekranda durur, 30 dakika içinde dönülünce sürer; uygulama kapanırsa kaldığı yerden devam eder.
- 10 saniyeden kısa oturum parçaları yazılmaz; sık bölünen bir zamanlayıcıda istatistik birkaç saniye az görünebilir.

## Aşama 5 — PDF araçları, dışa aktarma, yedek (tamamlandı)

- PDF araçları (`tools/[bookId]`): döndürme, çıkarma, taşıma, seçilenlerden yeni PDF, birleştirme, bölme, kopyalama, dışa aktarma, geri alma. Varsayılan çıktı yeni kitaptır; asıl dosyayı değiştirmek ayrıca onay ister.
- Yeni kitaplık eklenmedi: sayfaları PDF.js'in `extractPages` işlevi yazar. Döndürme desteği olmadığı için worker derlenirken küçük bir yama uygulanır (`scripts/build-pdf-engine.mjs`); PDF.js güncellenip yama uymazsa derleme hata verir.
- Kayıtlar sayfasıyla birlikte taşınır (`recordsRepository.ts`). Asıl dosya değişince çıkarılan sayfanın notları en yakın sayfaya geçer, vurguları silinir.
- Ölçüm: 120 MB'lık 200 sayfa Node'da 5 sn, yaklaşık 300 MB ek bellek. Bir işlemde belleğe alınacak PDF bu yüzden 150 MB ile sınırlıdır; iPhone'da ölçülmedi.
- Dışa aktarma: tek kitap veya bütün kitaplık; PDF, Markdown, TXT, JSON. Metin PDF'i `pdfWriter.ts` üretir, Lora yazı tipi (OFL) gömülür.
- Yedek: her dosyanın MD5 özeti denetlenir, bozuk ve eksik kitaplar adıyla bildirilir, kayıtlar tek veritabanı işleminde eklenir. Aynı kitapta cihazdaki kayıt korunur; istenirse eksikler eklenir. PDF'i sonradan değiştirilen kitabın yedekteki hâli ayrı kitap olur. Eski yedekler açılır.
