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
- Özet dışa aktarma .txt'dir; Markdown, JSON ve PDF Aşama 5'te bütün kayıtlar için eklenecek.
- Veritabanı: 6. geçiş (`summaries`, `quotes`, `vocabulary`, `book_reviews`; `notes` için başlık ve renk). Yedeğe dahildir, eski yedekler açılır.

## Aşama 3 — Kitaplık (tamamlandı)

- Raf, sırt, ızgara, liste; kapaklarda okuma çizgisi, bitende onay işareti.
- Detay ekranı: ilerleme, son okunma, bölüm sayısı, baştan başlama (kalınan yer, okumaya devam edilene kadar korunur), geçmiş.
- Okuma geçmişi `reading_activities` görünümüdür: ayrı kayıt tutulmaz, not, alıntı, oturum gibi kayıtların tarihinden türetilir. Silinen kayıt geçmişten de çıkar.
- Oturumlar başlangıç ve bitiş sayfasını tutar; çift sayfada iki sayfa da sayılır.

## Aşama 4 — İstatistik ve zamanlayıcı

- Var: gerçek oturum ölçümü (arka planda durur), toplamlar, 7/30 günlük grafik, hedef, seri, en çok okunan.
- Eksik: günlük ortalama, en uzun oturum, takvim, bitiş tahmini, zamanlayıcı.

## Aşama 5 — PDF araçları, dışa aktarma, yedek

- Var: kitap dosyalarıyla birlikte tam yedek ve üzerine yazmadan geri yükleme.
- Eksik: PDF araçları, TXT/Markdown/JSON/PDF dışa aktarma, yedekte dosya özeti denetimi ve eksik dosya bildirimi.
- PDF düzenleme için yerel modülsüz bir JavaScript kitaplığı gerekecek; büyük dosyalarda bellek sınırı önce ölçülmeli.
