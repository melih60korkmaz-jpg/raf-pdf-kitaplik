# Geliştirme planı

Her aşama test edilip yayınlandıktan sonra sıradakine geçilir. Var olan işlev ikinci kez yazılmaz.

## Aşama 1 — Okuma ekranı (tamamlandı)

| Özellik | Önceden | Yapılan |
| --- | --- | --- |
| Odaklanma modu | Ortaya dokununca çubuklar gizleniyordu | Sayfa tam ekranı kaplar; çubuklar yalnızca dokununca üstte açılır, sayfa oynamaz |
| Sayfa gezinme | Küçük çubuk, sayfa numarası girme | Balon, hassas sürükleme, ilk/son sayfa, yüzde, kalınan sayfaya dönüş |
| Bölümler | Yalnızca PDF'in içindekiler listesi; kayıt yoktu | `chapters` ve `read_pages` tabloları, ekleme/düzenleme/silme, bölüm ilerlemesi |
| Sayfa düzeni | Tek, çift, dikey, sığdırma vardı ama dağınıktı | Tek seçimde toplandı; çift sayfada eşit genişlik, yakınlaştırma odağı ve yatay yerleşim düzeltildi |

## Aşama 2 — Kitap Masası

- Var: yer imi, not (başlıksız), vurgu, bunları listeleyip sayfaya gitme.
- Eksik: özet, not başlığı/rengi/bölümü/araması, alıntı koleksiyonu, değerlendirme, kelime defteri, masa ekranı.
- Not bölümü saklanmaz, sayfadan hesaplanır: bölümler sonradan değişince de doğru kalır.

## Aşama 3 — Kitaplık

- Var: raf, sırt, ızgara, liste; klasör; detay ekranı; favori; durum; bilgi düzenleme.
- Eksik: detayda son okunma, bölüm sayısı, ilerleme, baştan başlama; etkinlik geçmişi (`reading_activities`).

## Aşama 4 — İstatistik ve zamanlayıcı

- Var: gerçek oturum ölçümü (arka planda durur), toplamlar, 7/30 günlük grafik, hedef, seri, en çok okunan.
- Eksik: günlük ortalama, en uzun oturum, takvim, bitiş tahmini, zamanlayıcı, oturumun başlangıç/bitiş sayfası.
- Bilinen eksik: çift sayfada oturumun `pagesRead` değeri açılım başına bir sayfa sayıyor.

## Aşama 5 — PDF araçları, dışa aktarma, yedek

- Var: kitap dosyalarıyla birlikte tam yedek ve üzerine yazmadan geri yükleme.
- Eksik: PDF araçları, TXT/Markdown/JSON/PDF dışa aktarma, yedekte dosya özeti denetimi ve eksik dosya bildirimi.
- PDF düzenleme için yerel modülsüz bir JavaScript kitaplığı gerekecek; büyük dosyalarda bellek sınırı önce ölçülmeli.
