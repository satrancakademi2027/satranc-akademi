# ♞ Satranç Akademi — Ali'nin Tahtası

Türkçe, yeni başlayanlar için satranç öğrenme uygulaması. Telefonda, bilgisayarda ve tarayıcıda çalışır.

## Özellikler

- Taşa dokununca yasal hamlelerin gösterilmesi, hamle açıklamaları ve ipuçları
- Taş dersleri + sıfırdan satranç rehberi (rok, geçerken alma, terfi, pat, taktikler…)
- Botla oyun: Öğrenme (kolay), Pratik (orta), Rekabetçi (daha güçlü)
- 👑 **Magnus Avcısı**: 4 taktik bulmaca, 5 ileri seviye ders, kademeli görev programı ve şampiyon botuna karşı maçlar. *Not: Bu moddaki bot, uygulamanın içindeki bir eğitim botudur; gerçek Magnus Carlsen değildir ve onu yenmeyi garanti etmez.*
- 👥 **İki kişilik**: Aynı cihazda beyaz–siyah sırayla, bot yok. Tahtayı döndürme, hamle geçmişi ve geri alma.
- 🌐 **Online**: Arkadaşınla internetten oyna — oda kur, 6 harfli kodu paylaş, arkadaşın katılsın. Tahta, saatler (10 dk + hamle başına 2 sn) ve sonuç **sunucuda** tutulur; her hamle sunucuda doğrulanır, uydurma hamle geçmez. Terk, beraberlik teklifi/kabul/ret, rövanş (renkler takas edilir). Kopan oyuncu bağlandığında maça kaldığı yerden döner; süre dolarsa saat kuralı devreye girer.
- 🔄 **Otomatik güncelleme denetimi**: Uygulama açılışta GitHub'daki en yeni sürümü kontrol eder; yeni sürüm varsa haber verir ve indirme bağlantısını gösterir (arayüzden aç/kapat + "Şimdi denetle" düğmesi var). Not: Android'de yan yüklenen APK kendini sessizce güncelleyemez — güncellemeyi yine senin kurman gerekir.
- 🔊 Dosyasız ses efektleri (hamle, alma, şah, mat, yanlış hamle, düğme tıklama) ve aç/kapat düğmesi
- 🎬 Unity tarzı açılış ekranı (atlanabilir) + ana menü
- İlerleme (bulmaca yıldızları, görevler, ses tercihi) cihazda saklanır

## Sürümler

| Platform | Nasıl |
|---|---|
| Web | https://satranc-online.ink-sandwich.workers.dev — bağlantısı olan herkes açabilir (site + online sunucusu aynı adreste) |
| Windows (.exe) | Releases bölümünden Tauri `.exe`/kurulum (hafif, ~birkaç MB) ya da Electron portable `.exe` (daha büyük) |
| Linux | Releases bölümünden AppImage |
| Android | Releases bölümünden `satranc-akademi.apk` (mevcut kurulumun üzerine kurulabilecek şekilde imzalıdır; bilinmeyen kaynaklara izin vermen gerekebilir) |
| iOS | Kaynak `ios/` klasöründe; Mac + Xcode ile derlenir (bkz. `ios/README.md`). Bu repoda imzalı iOS paketi yoktur çünkü iOS derlemesi Apple imzası ister. |

## Geliştirme

Tek dosyalık web uygulaması `web/index.html` (bağımlılık yok, çevrimdışı çalışır). Masaüstü sürümü Electron kabuğu (`main.js`) kullanır.

```bash
npm install
npm start          # masaüstü uygulaması (Electron)
npm run build:win  # Windows .exe
npm run build:linux
```

Etiket (`v*`) iterseniz GitHub Actions Windows/Linux/Android sürümlerini derleyip Release'e ekler.

Android APK'yı yerelde derlemek için: `android/build-apk.sh` (Android SDK gerekir).

## Lisans

MIT — bkz. `LICENSE`. Katkı ve öneri PR'ları hoş geldiniz.

## Online sunucu (ücretsiz plan, uyumaz ama kota sınırlıdır)
Online mod, Cloudflare Workers + Durable Objects (oda başına bir obje, SQLite depolama) üzerinde çalışır: `server/` klasörüne bak. Workers ücretsiz planda **uyumaz** (her istekte anında açılır), bu yüzden maç sırasında bekleme yoktur. Dürüst sınır: hiçbir ücretsiz servis "sınırsız uptime" garantisi vermez; Cloudflare ücretsiz planında günde 100.000 istek ve sınırlı çalışma süresi (13.000 GB-s/gün) vardır — normal satranç maçları için fazlasıyla yeter, ama günlük kota dolarsa o gün yeni maç açılamaz. Uyuyan ücretsiz servisler (örn. 15 dk hareketsizlikte uyuyanlar) bilinçli olarak seçilmedi.
Sunucuyu kendin dağıtmak istersen:
```bash
cd server && npx wrangler@4.102.0 deploy
```
## Anticheat (hafif, sunucu tarafı)
Her hamle sunucuda yasal-hamle motoruyla doğrulanır; sıra dışı desenler (çok hızlı hamleler, hızlı ard arda hamleler) sunucu kaydında işaretlenir. Bu bir uyarı sistemidir, otomatik yasaklama yoktur — istemci tarafında çalışan bir hilenin tamamen engellenmesi mümkün değildir, ama tahta/saat/sonuç sunucuda olduğu için hileyle uydurma hamle veya sahte sonuç üretilemez.
## Tauri (PC)
`src-tauri/` içinde Tauri v2 iskeleti var; Windows sürümü GitHub Actions ile derlenir (Rust + MSVC gerekir, bkz. https://v2.tauri.app/start/prerequisites/). Electron sürümü de duruyor (`npm run build:win`).
