# ♞ Satranç Akademi — Ali'nin Tahtası

Türkçe, yeni başlayanlar için satranç öğrenme uygulaması. Telefonda, bilgisayarda ve tarayıcıda çalışır.

## Özellikler

- Taşa dokununca yasal hamlelerin gösterilmesi, hamle açıklamaları ve ipuçları
- Taş dersleri + sıfırdan satranç rehberi (rok, geçerken alma, terfi, pat, taktikler…)
- Botla oyun: Öğrenme (kolay), Pratik (orta), Rekabetçi (daha güçlü)
- 👑 **Magnus Avcısı**: 4 taktik bulmaca, 5 ileri seviye ders, kademeli görev programı ve şampiyon botuna karşı maçlar. *Not: Bu moddaki bot, uygulamanın içindeki bir eğitim botudur; gerçek Magnus Carlsen değildir ve onu yenmeyi garanti etmez.*
- 👥 **İki kişilik**: Aynı cihazda beyaz–siyah sırayla, bot yok. Tahtayı döndürme, hamle geçmişi ve geri alma.
- 🔊 Dosyasız ses efektleri (hamle, alma, şah, mat, yanlış hamle, düğme tıklama) ve aç/kapat düğmesi
- 🎬 Unity tarzı açılış ekranı (atlanabilir) + ana menü
- İlerleme (bulmaca yıldızları, görevler, ses tercihi) cihazda saklanır

## Sürümler

| Platform | Nasıl |
|---|---|
| Web | https://satranc-akademi.dynamic-father.workers.dev — bağlantısı olan herkes açabilir |
| Windows (.exe) | Releases bölümünden `Satranc Akademi*.exe` (portable, kurulum gerekmez) |
| Linux | Releases bölümünden AppImage |
| Android | Releases bölümünden `satranc-akademi.apk` (debug imzalı; bilinmeyen kaynaklara izin vermen gerekebilir) |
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
