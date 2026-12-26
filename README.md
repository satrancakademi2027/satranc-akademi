# ♞ Satranç Akademi

Türkçe, yeni başlayanlar için satranç öğrenme uygulaması. Telefonda, bilgisayarda ve tarayıcıda çalışır.

## Özellikler

- Taşa dokununca yasal hamlelerin gösterilmesi, hamle açıklamaları ve ipuçları
- Taş dersleri + sıfırdan satranç rehberi (rok, geçerken alma, terfi, pat, taktikler…)
- Botla oyun: Öğrenme (kolay), Pratik (orta), Rekabetçi (daha güçlü)
- 👑 **Ustalık Yolculuğu**: 4 taktik bulmaca, 5 ileri seviye ders, kademeli görev programı ve güçlü eğitim botuna karşı maçlar. *Not: Bu moddaki bot, uygulamanın içindeki bir eğitim botudur; belirli bir sonucu garanti etmez.*
- 👥 **İki kişilik**: Aynı cihazda beyaz–siyah sırayla, bot yok. Tahtayı döndürme, hamle geçmişi ve geri alma.
- 🌐 **Online**: Arkadaşınla internetten oyna — oda kur, 6 harfli kodu paylaş, arkadaşın katılsın. Tahta, saatler (10 dk + hamle başına 2 sn) ve sonuç **sunucuda** tutulur; her hamle sunucuda doğrulanır, uydurma hamle geçmez. Terk, beraberlik teklifi/kabul/ret, rövanş (renkler takas edilir). Kopan oyuncu bağlandığında maça kaldığı yerden döner; süre dolarsa saat kuralı devreye girer.
- 🔄 **Otomatik güncelleme denetimi**: Uygulama açılışta GitHub'daki en yeni sürümü kontrol eder; yeni sürüm varsa bildirim ve uygun bir düğme gösterir (arayüzden aç/kapat + "Şimdi denetle" düğmesi var). Android uygulamasında `AndroidAppUpdater` köprüsü mevcutsa yalnızca güvenilir adı `satranc-ogren.apk` veya `satranc-akademi.apk` olan APK'yı indirir; Android'in kurulum izni ve son kurulum onayı her zaman kullanıcıya aittir. Köprü yoksa, web/eski APK/Windows ortamında APK otomatik indirilmez; bunun yerine dürüstçe GitHub Release sayfasına dış bağlantı sunulur.
- 🔊 Dosyasız ses efektleri (hamle, alma, şah, mat, yanlış hamle, düğme tıklama) ve aç/kapat düğmesi
- 🎬 Unity tarzı açılış ekranı (atlanabilir) + ana menü
- İlerleme (bulmaca yıldızları, görevler, ses tercihi) cihazda saklanır

## Sürümler

| Platform | Nasıl |
|---|---|
| Web | https://satranc-online.satranc-akademi2027.workers.dev — bağlantısı olan herkes açabilir (site + online sunucusu aynı adreste) |
| Windows (.exe) | Releases bölümünden Tauri `.exe`/kurulum (hafif, ~birkaç MB) ya da Electron portable `.exe` (daha büyük). Web güncelleme düğmesi Windows'u uygulama içinden güncellemiş gibi davranmaz; Release sayfasını açar. |
| Linux | Releases bölümünden AppImage |
| Android | Releases bölümünden `satranc-akademi.apk` veya `satranc-ogren.apk`. Android kabuğunda köprü varsa güncelleme uygulama içindeki tek düğmeyle indirmeyi başlatır; bilinmeyen kaynaklardan sessiz kurulum yapmaz. Kurulum izni, güvenlik uyarısı ve son yükleme onayı kullanıcı tarafından verilir. Eski sürümler için ilk geçişte normal Release bağlantısı gerekebilir. Önceki yerel APK ile aynı imzalı değilse Android üzerine kurulum yerine kaldırıp yeniden kurma gerekebilir; bu işlem yerel verileri silebilir. |
| iOS | Kaynak `ios/` klasöründe; Mac + Xcode ile derlenir (bkz. `ios/README.md`). Bu repoda imzalı iOS paketi yoktur çünkü iOS dağıtımı Apple imzası ve uygun kanal (ör. TestFlight/App Store) ister. Web güncelleme akışı iOS uygulamasını APK ile güncellemez; gerekirse Release sayfasını yalnızca bilgi/fallback olarak açar. |

## Geliştirme

Tek dosyalık web uygulaması `web/index.html` (bağımlılık yok, çevrimdışı çalışır). Masaüstü sürümü Electron kabuğu (`main.js`) kullanır.

```bash
npm install
npm start          # masaüstü uygulaması (Electron)
npm run build:win  # Windows .exe
npm run build:linux
```

Etiket (`v*`) iterseniz GitHub Actions Windows/Linux sürümlerini derleyip Release'e ekler. Android'in CI üzerinden aynı imzayla yayınlanması için imza anahtarının repository gizli bilgileri olarak yapılandırılması gerekir; aksi hâlde APK imzalı olarak yerelde derlenip eklenmelidir.

Android APK'yı yerelde derlemek için: `android/build-apk.sh` (Android SDK gerekir).

## Lisans

MIT — bkz. `LICENSE`. Katkı ve öneri PR'ları hoş geldiniz.

## Online sunucu (ücretsiz plan, uyumaz ama kota sınırlıdır)
Online mod, Cloudflare Workers + Durable Objects (oda başına bir obje, SQLite depolama) üzerinde çalışır: `server/` klasörüne bak. Ücretsiz plan, hareketsizlik nedeniyle belirli bir süre sonra kapanan bir sunucu gerektirmez. Sınırsız çalışma süresi garanti edilmez: ücretsiz plandaki işlem ve depolama kotaları aşılırsa işlemler başarısız olabilir. Ayrıntılar: https://developers.cloudflare.com/durable-objects/platform/pricing/ . Geçici dağıtım, hesap sahibi tarafından sahiplenilene kadar geçicidir.
Sunucuyu kendin dağıtmak istersen:
```bash
cd server && npx wrangler@4.102.0 deploy
```
## Anticheat (hafif, sunucu tarafı)
Her hamle ve oyun sonucu sunucuda doğrulanır. Çok hızlı hamleler için basit, özel bir sayaç vardır; bu, motor karşılaştırması veya güvenilir bir hile tespit sistemi değildir. Otomatik yasaklama yoktur ve dışarıdan satranç motoru yardımı tamamen engellenemez.
## Tauri (PC)
`src-tauri/` içinde Tauri v2 iskeleti var; Windows sürümü GitHub Actions ile derlenir (Rust + MSVC gerekir, bkz. https://v2.tauri.app/start/prerequisites/). Electron sürümü de duruyor (`npm run build:win`).
