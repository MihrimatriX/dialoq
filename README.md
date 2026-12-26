# Dialoq

[![CI](https://github.com/MihrimatriX/dialoq/actions/workflows/ci.yml/badge.svg)](https://github.com/MihrimatriX/dialoq/actions/workflows/ci.yml)

**Farklı meslekler, nitelikli sesli diyaloglar.** Hızlı sesli eşleşme ve **canlı tematik ses odaları** sunan React Native (Expo) uygulaması.

Mesleğine göre filtrele, saniyeler içinde biriyle eşleş, 10 saniye içinde ikiniz de onaylayın ve 45 saniyelik bir sesli görüşmeye başlayın. Sohbet iyi gidiyorsa süreyi uzatın, birbirinizi arkadaş olarak ekleyin. Ya da bir ses odasına girip dinleyin, el kaldırıp kürsüye çıkın.

![Dialoq ekranları](docs/screenshots/overview.png)

> Ekran görüntüleri uygulamanın web sürümünden, uçtan uca testler sırasında otomatik alınır (`npm run screenshots`). Görüşme ve oda ekranlarında görülen ses bağlantısı gerçek bir WebRTC bağlantısıdır.

---

## İçindekiler

- [Özellikler](#özellikler)
- [Ekran görüntüleri](#ekran-görüntüleri)
- [Hızlı başlangıç](#hızlı-başlangıç)
- [Nasıl çalışır?](#nasıl-çalışır)
- [Testler](#testler)
- [Proje yapısı](#proje-yapısı)
- [Sunucu API'si](#sunucu-apisi)
- [Ortam değişkenleri](#ortam-değişkenleri)
- [Yayına alma](#yayına-alma)
- [Sorun giderme](#sorun-giderme)
- [Bilinen sınırlamalar](#bilinen-sınırlamalar)

---

## Özellikler

| Modül | Açıklama |
| --- | --- |
| ⚡ **Hızlı Eşleş** | Meslek filtresiyle kuyruğa gir; iki tarafın filtresi de uyuşunca eşleşme önerisi gelir. Reddedilen bir kişiyle kısa süre tekrar eşleşmezsin. |
| ✅ **Karşılıklı onay** | 10 saniyelik geri sayım; karşı taraf kabul edince anında görürsün. |
| 🎧 **Sesli görüşme** | WebRTC ile uçtan uca (P2P) ses, 45 sn süre, **+30 sn** uzatma, mikrofon/hoparlör kontrolü, karşı tarafın sessiz olduğunu görme. |
| 🤝 **Arkadaş ekle** | Görüşmede iki taraf da isterse arkadaşlık kurulur; liste cihazda saklanır, profilden silinebilir. |
| 🚩 **Şikayet et ve engelle** | Görüşmedeki bayrak düğmesi kişiyi sunucuya bildirir, görüşmeyi bitirir ve onunla bir daha eşleştirmez. Engel profilden kaldırılabilir. |
| 🎙️ **Ses odaları** | Hazır odalar + kendi odanı aç. Kürsü (8 konuşmacı) + dinleyiciler, el kaldırma, moderatör onayı. |
| 👤 **Profil** | Rumuz, meslek, avatar ve kısa bio. |
| 🔁 **Dayanıklılık** | Bağlantı koparsa otomatik yeniden bağlanma; kuyruk araması ve oda üyeliği kendiliğinden devam eder. |
| 🌐 **Web desteği** | Aynı kod tarayıcıda da çalışır (`npm run web`) — geliştirme ve test için ideal. |

## Hızlı başlangıç

### Gereksinimler

- **Node.js 22.13+, 24.3+ ya da 26+** (Expo SDK 58 tek sayılı sürümleri desteklemez)
- Telefonda **[Expo Go](https://expo.dev/go)** ya da Android emülatörü / iOS simülatörü
- Fiziksel cihazla test ediyorsan bilgisayar ve telefon **aynı Wi-Fi ağında** olmalı

### 1. Bağımlılıkları yükle

```bash
npm install                 # mobil uygulama
npm install --prefix backend  # sunucu
```

### 2. Sunucuyu başlat

```bash
npm run backend
```

Sunucu `http://0.0.0.0:3000` üzerinde açılır. Kontrol: <http://localhost:3000/status>

### 3. Uygulamayı başlat

Yeni bir terminalde:

```bash
npm start
```

QR kodunu Expo Go ile tara ya da emülatör için `a` (Android) / `i` (iOS) tuşuna bas. Tarayıcıda denemek için `npm run web`.

**Sunucu adresi otomatik bulunur:** Expo Go, uygulamayı çalıştıran bilgisayarın IP'sini bilir ve uygulama backend'e `http://<o IP>:3000` üzerinden bağlanır. Çoğu durumda `.env` dosyasına gerek yoktur. Adresi elle vermen gerekirse:

```bash
cp .env.example .env
# .env içinde:
# EXPO_PUBLIC_SOCKET_SERVER_URL=http://192.168.1.100:3000
```

> Fiziksel cihazda `localhost` / `127.0.0.1` **çalışmaz**, bilgisayarın LAN IP'si gerekir (Windows: `ipconfig`, macOS/Linux: `ifconfig` veya `ip addr`). `.env` değiştikten sonra `npm start` (önbelleği temizleyerek) yeniden başlatılmalıdır.

### Kendi başına test etmek

Eşleşme için iki kullanıcı gerekir. En kolay yol: telefonda Expo Go **ve** bilgisayarda `npm run web` ile iki ayrı kullanıcı açmak (tarayıcıda farklı bir profil ya da gizli pencere ikinci bir kullanıcı sayılır).

---

## Nasıl çalışır?

```
┌──────────────────────────────┐   Socket.IO (eşleştirme, odalar,   ┌───────────────────────────┐
│ Expo uygulaması              │◄──────── WebRTC sinyal aktarımı) ──►│ Node.js backend           │
│  React Native ekranları      │                                     │  Express + Socket.IO      │
│  AppContext (durum + socket) │                                     │  bellek içi kuyruk/odalar │
│  AudioBridge ─┐              │                                     └───────────────────────────┘
│   gizli WebView / iframe     │
│   RTCPeerConnection + mikrofon◄──────── P2P ses (WebRTC, STUN/TURN) ────────► diğer kullanıcı(lar)
└──────────────────────────────┘
```

- **Mobil:** Expo SDK 58, React Native 0.88, React Navigation 7, Socket.IO client
- **Ses:** React Native'de yerleşik WebRTC olmadığından ses motoru, görünmez bir WebView içinde tarayıcının WebRTC'sini kullanır. Web'de aynı sayfa bir `iframe` içinde çalışır (`src/components/AudioBridge*.tsx`). Sayfa hazır olmadan gönderilen sinyaller kaybolmaz, kuyrukta bekler.
- **Backend:** Express + Socket.IO; tüm durum bellekte tutulur. Sunucu sesi taşımaz, yalnızca sinyalleri ilgili kişiye iletir.

### Eşleşme akışı

```mermaid
sequenceDiagram
    participant A as Kullanıcı A
    participant S as Sunucu
    participant B as Kullanıcı B
    A->>S: joinQueue(profil, filtre)
    B->>S: joinQueue(profil, filtre)
    S-->>A: matchProposed (10 sn)
    S-->>B: matchProposed (10 sn)
    A->>S: approveMatch
    S-->>B: partnerApproved
    B->>S: approveMatch
    S-->>A: matchApproved(callRoomId, başlatan)
    S-->>B: matchApproved(callRoomId)
    A->>B: WebRTC ready / offer / answer / ICE (sunucu üzerinden)
    A-->>B: P2P ses 🎧
```

- 10 sn içinde iki taraf da onaylamazsa öneri `timeout` ile düşer; biri reddederse ikisi de bilgilendirilir.
- Görüşme sesi gerçekten bağlandığında başlar; 25 sn içinde bağlantı kurulamazsa kullanıcıya açıklayıcı bir mesaj gösterilir.
- Arkadaşlık sunucuda doğrulanır: iki taraf da isteyince her iki telefona aynı anda `friendRequestAccepted` gider (istek sırası ya da aynı anda basılması fark etmez).

### Ses odası modeli

- Odaya giren herkes **dinleyici** olarak başlar; mikrofon sadece kürsüye çıkınca açılır.
- Kürsüde kimse yoksa ilk isteyen doğrudan kürsüye çıkar ve **moderatör** olur. Aksi halde el kaldırılır, moderatör **Kürsüye Al** ile onaylar. El indirilebilir.
- Moderatör bir kişiye dokunarak onu kürsüden indirebilir ya da odadan çıkarabilir. Çıkarılan kişi oda boşalana kadar geri giremez.
- Moderatör ayrılırsa sıradaki konuşmacı moderatör olur. Kullanıcıların açtığı odalar boşalınca kapanır; hazır odalar hep açık kalır.
- Ses topolojisi: konuşmacılar arasında tam örgü (mesh), her dinleyiciden her konuşmacıya yalnızca alıcı bir bağlantı. Teklifi (offer) kimin göndereceği her çift için sabittir, böylece iki taraf aynı anda teklif gönderip çakışmaz. Biri kürsüye çıkınca/inince bağlantılar oturum kimliğiyle yeniden kurulur; kopan bağlantılar otomatik yenilenir.

### Sağlamlık ve güvenlik önlemleri

- Sunucuya gelen her mesaj doğrulanır: bozuk veya kötü niyetli bir mesaj sunucuyu **çökertemez**, profil alanları kırpılır ve uzunlukları sınırlanır.
- Görüşme ve oda olayları yalnızca o görüşmenin/odanın üyelerinden kabul edilir (başkası görüşmeni bitiremez, süreni uzatamaz, sinyal dinleyemez).
- Her bağlantı için hız sınırı vardır: kullanıcı işlemleri, WebRTC sinyalleri ve oda açma ayrı ayrı sınırlanır, sınırı aşan mesajlar yok sayılır (`backend/src/rateLimit.ts`).
- Şikayetler `REPORTS_FILE` dosyasına satır satır JSON olarak yazılır. Bir görüşme için en fazla bir şikayet kabul edilir.
- Kimlikler `crypto.randomUUID()` ile üretilir; aynı milisaniyede oluşan eşleşmeler çakışmaz.
- İstemci, bağlantı koptuğunda görüşmeyi düzgünce kapatır; yeniden bağlanınca kuyruk aramasına ve odaya kendiliğinden geri döner. Android geri tuşu dahil ekrandan her çıkış, görüşmeyi/oda üyeliğini sunucuda da sonlandırır.

---

## Testler

```bash
npm test            # tip kontrolü (uygulama + backend) + backend testleri
npm run test:e2e    # uçtan uca testler (web derlemesi + gerçek WebRTC)
npm run screenshots # E2E testlerini çalıştırıp docs/screenshots'u günceller
```

### Backend testleri — `backend/test/` (44 test)

`node:test` + gerçek Socket.IO istemcileriyle, her test kendi sunucusunu rastgele bir portta açar.

| Dosya | Kapsam |
| --- | --- |
| `matchmaking.test.ts` | eşleşme, meslek filtresi, benzersiz kimlikler, onay/ret/zaman aşımı, ret sonrası bekleme, bağlantı kopması, yabancıların müdahalesi |
| `calls.test.ts` | sinyal aktarımı, arkadaşlık el sıkışması (her sıra/aynı anda), süre uzatma, sessize alma, görüşme bitirme, yetkisiz erişim |
| `rooms.test.ts` | oda listesi, moderatör, el kaldırma/indirme, kürsü kapasitesi, moderatör devri, boş oda temizliği, oda içi sinyal izolasyonu |
| `robustness.test.ts` | her olaya bozuk veri gönderip sunucunun ayakta kaldığını doğrulama, aşırı uzun profil alanları |
| `validation.test.ts` | girdi temizleme fonksiyonları |

### Uçtan uca testler — `e2e/app.spec.ts`

Playwright, backend'i ve uygulamanın web derlemesini başlatır; iki ayrı tarayıcı kullanıcısı (Chromium'un sahte mikrofonuyla) gerçek akışları uygular:

1. **Eşleş → görüş → arkadaş ol → kapat:** onboarding, eşleşme önerisi, karşı tarafın onayı, iki yönde gerçekten ses verisi aktığının (`getStats`) doğrulanması, arkadaş ekleme, +30 sn, sessize alma, kapatınca karşı tarafa tek bir bildirim, sayfa yenilense de arkadaşın kalması.
2. **Ret:** öneriyi reddedince diğer kullanıcının bilgilendirilmesi.
3. **Ses odası:** oda açma, dinleyicinin moderatörü duyması, el kaldırma → onay → konuşmacılar arası ses, odadan ayrılma.

İlk çalıştırmada web derlemesi ~1 dk sürer; tekrar çalıştırmalarda `SKIP_WEB_BUILD=1` ile önceki derleme kullanılabilir. Playwright tarayıcısı yoksa: `npx playwright install chromium`.

Tip kontrolü, backend testleri ve `npm audit` her push/PR'da GitHub Actions'ta çalışır (`.github/workflows/ci.yml`). Uçtan uca testler yerelde çalıştırılır.

---

## Proje yapısı

```
dialoq/
├── App.tsx                      # Giriş noktası
├── src/
│   ├── context/AppContext.tsx   # Socket bağlantısı, eşleşme/görüşme/oda durumu, kalıcı profil
│   ├── screens/                 # Onboarding, Match, Call, RoomsList, Room, Profile
│   ├── components/
│   │   ├── AudioBridge.tsx      # Native: gizli WebView ses motoru
│   │   ├── AudioBridge.web.tsx  # Web: aynı motor, gizli iframe içinde
│   │   └── ...                  # GlowButton, AudioVisualizer, ScreenWrapper
│   ├── utils/
│   │   ├── callWebRtcHtml.ts    # 1'e 1 görüşme WebRTC sayfası
│   │   ├── roomWebRtcHtml.ts    # Ses odası WebRTC sayfası (mesh)
│   │   ├── iceServers.ts        # STUN + opsiyonel TURN
│   │   ├── callAudioSession.ts  # Mikrofon izni ve ses oturumu
│   │   └── alert.ts             # Native + web uyumlu uyarılar
│   ├── navigation/  theme/  types/
├── backend/
│   ├── src/
│   │   ├── index.ts             # Sunucuyu başlatır (PORT, HOST)
│   │   ├── server.ts            # createDialoqServer(): tüm Socket.IO mantığı
│   │   ├── rateLimit.ts         # Bağlantı başına hız sınırı
│   │   └── validation.ts        # Girdi doğrulama
│   └── test/                    # Backend testleri
├── e2e/                         # Playwright testleri + web derleme sunucusu
├── docs/screenshots/            # README görselleri (otomatik üretilir)
└── playwright.config.ts
```

---

## Sunucu API'si

### HTTP

| Uç nokta | Açıklama |
| --- | --- |
| `GET /status` | Sağlık kontrolü: çalışma süresi, bağlantı, kuyruk, görüşme ve oda sayıları |
| `GET /api/rooms` | Aktif odalar ve oda konuları |

### Socket.IO olayları

**İstemci → sunucu**

| Olay | Veri | Açıklama |
| --- | --- | --- |
| `joinQueue` / `leaveQueue` | `{ user, filter, blockedIds? }` | Eşleşme kuyruğuna gir / çık |
| `approveMatch` / `rejectMatch` | `{ proposedMatchId }` | Öneriyi kabul / reddet |
| `webrtc-signal` | `{ callRoomId, targetId, signal }` | 1'e 1 WebRTC sinyali |
| `extendCall` | `{ callRoomId }` | +30 sn |
| `sendFriendRequest` | `{ callRoomId }` | Arkadaşlık iste / kabul et (`acceptFriendRequest` eş anlamlı) |
| `toggleMute` | `{ callRoomId, isMuted }` | Mikrofon durumunu karşıya bildir |
| `endCall` | `{ callRoomId }` | Görüşmeyi bitir |
| `reportUser` | `{ callRoomId }` | Son görüşmedeki kişiyi şikayet et |
| `getVoiceRooms` | – | Oda listesini iste |
| `createVoiceRoom` | `{ title, topic, topicEmoji, user }` | Oda aç (önceki odadan çıkılır) |
| `joinVoiceRoom` / `leaveVoiceRoom` | `{ roomId, user? }` | Odaya gir / çık |
| `requestStage` / `lowerHand` | `{ roomId }` | El kaldır (boş kürsüde doğrudan çık) / el indir |
| `leaveStageSeat` | `{ roomId }` | Kürsüden in |
| `approveHandRaise` | `{ roomId, targetId }` | (Moderatör) dinleyiciyi kürsüye al |
| `removeFromStage` | `{ roomId, targetId }` | (Moderatör) konuşmacıyı kürsüden indir |
| `removeFromRoom` | `{ roomId, targetId }` | (Moderatör) kişiyi odadan çıkar |
| `room-webrtc-signal` | `{ roomId, targetId, signal }` | Oda içi WebRTC sinyali |

**Sunucu → istemci**

| Olay | Açıklama |
| --- | --- |
| `matchProposed` | Eşleşme önerisi (`partner`, `isInitiator`, `expiresInMs`) |
| `partnerApproved` | Karşı taraf öneriyi kabul etti |
| `matchApproved` | Görüşme başladı (`callRoomId`) |
| `matchRejected` | `reason`: `timeout` · `rejected` · `partnerDisconnected` |
| `queueError` | Geçersiz profil |
| `webrtc-signal` / `room-webrtc-signal` | Aktarılan sinyal (`senderId`, `signal`) |
| `callExtended` | `{ addedTime }` |
| `friendRequestReceived` / `friendRequestAccepted` | Arkadaşlık isteği geldi / iki taraf da onayladı (`user`) |
| `partnerMuteState` | Karşı tarafın mikrofonu |
| `callEnded` | Karşı taraf kapattı ya da bağlantısı koptu |
| `voiceRoomsList` | Güncel oda listesi (değişikliklerde herkese yayınlanır) |
| `voiceRoomJoined` / `roomStateUpdated` / `voiceRoomLeft` | Oda durumu |
| `voiceRoomError` | Ör. `Oda bulunamadı`, `Moderatör seni odadan çıkardı.` |

---

## Ortam değişkenleri

| Değişken | Nerede | Varsayılan | Açıklama |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SOCKET_SERVER_URL` | uygulama (`.env`) | Expo host IP'si `:3000` | Backend adresi |
| `EXPO_PUBLIC_TURN_URL` | uygulama | – | TURN sunucusu (virgülle birden fazla) |
| `EXPO_PUBLIC_TURN_USERNAME` / `EXPO_PUBLIC_TURN_CREDENTIAL` | uygulama | – | TURN kimlik bilgileri |
| `PORT` | backend | `3000` | Dinlenen port |
| `HOST` | backend | `0.0.0.0` | Dinlenen arayüz |
| `CORS_ORIGIN` | backend | `*` | Tarayıcıdan bağlanabilecek adresler (virgülle birden fazla). Mobil uygulamayı etkilemez. |
| `REPORTS_FILE` | backend | `reports.jsonl` | Şikayetlerin yazıldığı dosya |

---

## Yayına alma

1. **Backend'i HTTPS arkasında çalıştır.** Mağaza derlemelerinde Android ve iOS şifresiz `http://` bağlantıyı varsayılan olarak engeller. Ters proxy (Nginx, Caddy vb.) WebSocket yükseltmesini de iletmelidir.
   ```bash
   cd backend && npm ci && npm run build && node dist/index.js
   ```
2. **Web sürümünü yayınlıyorsan** `CORS_ORIGIN` değerini kendi alan adına ayarla.
3. **Uygulamayı derlemeden önce** `EXPO_PUBLIC_SOCKET_SERVER_URL=https://...` değerini tanımla. Otomatik adres bulma yalnızca geliştirme sırasında çalışır.
4. **TURN sunucusu tanımla.** Mobil veride ses bağlantısı çoğu zaman buna bağlıdır.

> `EXPO_PUBLIC_*` değerleri uygulamanın içine gömülür ve herkes tarafından okunabilir. TURN için kotası sınırlı bir hesap kullan.

---

## Sorun giderme

| Belirti | Çözüm |
| --- | --- |
| Üstte **"Bağlanıyor..."** yazıyor, eşleşme olmuyor | Backend çalışıyor mu (`npm run backend`)? Telefonla bilgisayar aynı Wi-Fi'da mı? Tarayıcıdan `http://<bilgisayar-ip>:3000/status` açılıyor mu? Açılmıyorsa güvenlik duvarında 3000 portuna izin ver. Gerekirse `.env` ile adresi elle ver. |
| `.env` değişti ama uygulama eski adrese gidiyor | `npm start` önbelleği temizleyerek başlatır; `start:plain` kullandıysan `npm start` ile yeniden başlat. |
| Görüşmede **"Ses Bağlantısı Kurulamadı"** | Bazı ağlar (mobil veri, kurumsal Wi-Fi) doğrudan P2P bağlantıya izin vermez. Aynı Wi-Fi'da dene ya da bir TURN sunucusu tanımla (`EXPO_PUBLIC_TURN_*`). |
| Karşı taraf beni duymuyor | Mikrofon iznini kontrol et (Ayarlar → Expo Go / Dialoq → Mikrofon). İzin yoksa uygulama bunu ekranda gösterir. |
| `Port 3000 is already in use` | Başka bir süreç portu kullanıyor: `PORT=3001 npm run backend` ve uygulamada adresi buna göre ayarla. |

---

## Bilinen sınırlamalar

- **Bellek içi backend:** Sunucu yeniden başlarsa kuyruk, görüşmeler ve kullanıcı odaları sıfırlanır (istemciler otomatik yeniden bağlanır).
- **TURN varsayılan değil:** Yalnızca STUN ile bazı NAT arkasındaki ağlarda ses kurulamayabilir; production için TURN gerekir.
- **Hesap sistemi yok:** Profil ve arkadaş listesi cihazda (AsyncStorage) tutulur, sunucuda senkronize edilmez.
- **Mesajlaşma:** Arkadaşlar arası DM henüz yok.
- **Ölçek:** Ses odaları mesh topolojisi kullanır; kürsü 8 konuşmacıyla sınırlıdır. Çok büyük odalar için SFU (ör. LiveKit, mediasoup) gerekir.
- **Odalarda şikayet yok:** Şikayet ve engelleme yalnızca birebir görüşmelerde vardır; odalarda moderatör kişiyi odadan çıkarabilir.
- **Engelleme cihaz kimliğine bağlı:** Hesap sistemi olmadığından, uygulamayı silip yeniden kuran biri yeni bir kimlik alır. Hız sınırı da IP başına değil, bağlantı başınadır.
