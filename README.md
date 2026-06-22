# Vadiden

Rastgele sesli eşleşme ve Clubhouse tarzı canlı ses odaları sunan bir React Native (Expo) mobil uygulaması.

Kullanıcılar mesleğe göre filtreleyerek anında eşleşir, 10 saniyelik karşılıklı onay sonrası 45 saniyelik sesli görüşme yapar ve isterlerse arkadaş ekleyebilir. Ayrıca çok kişili ses odalarına katılabilir veya kendi odalarını açabilirler.

## Özellikler

| Modül | Açıklama |
|-------|----------|
| **Hızlı Eşleş** | Meslek filtresiyle kuyruğa gir, eşleşme önerisi al, kabul et |
| **Sesli Görüşme** | WebRTC (P2P ses) ile 45 sn'lik bire bir arama |
| **Arkadaş Ekle** | Görüşme sırasında karşılıklı arkadaşlık isteği |
| **Ses Odaları** | Kürsü (8 konuşmacı) + dinleyici modeli, el kaldırma |
| **Profil** | Rumuz, meslek, avatar ve bio |

## Mimari

```
┌─────────────────┐     Socket.IO      ┌──────────────────┐
│  Expo App       │◄──────────────────►│  Node.js Backend │
│  (React Native) │     WebRTC sinyal  │  (Express + IO)  │
│                 │◄──────────────────►│                  │
│  WebView içinde │     P2P ses        │  In-memory state │
│  RTCPeerConnection                   │  (kuyruk, odalar)│
└─────────────────┘                    └──────────────────┘
```

- **Mobil:** Expo SDK 56, React Native 0.85, React Navigation, Socket.IO client
- **Ses:** WebRTC, gizli WebView üzerinden (mikrofon + peer bağlantısı)
- **Backend:** Express + Socket.IO, bellek içi eşleştirme kuyruğu

### Eşleştirme akışı

1. Kullanıcı `joinQueue` ile kuyruğa girer (meslek filtresi opsiyonel).
2. Sunucu uyumlu iki kullanıcıyı bulunca `matchProposed` gönderir (10 sn zaman aşımı).
3. Her iki taraf `approveMatch` derse `matchApproved` + `callRoomId` oluşur.
4. İstemciler WebRTC offer/answer/ICE ile ses bağlantısı kurar.

## Gereksinimler

- Node.js 18+
- npm veya yarn
- [Expo Go](https://expo.dev/go) (fiziksel cihaz) veya Android/iOS emülatör
- Bilgisayar ve telefon **aynı Wi-Fi ağında** (fiziksel cihaz testi için)

## Kurulum

### 1. Bağımlılıkları yükle

```bash
# Kök dizin (mobil uygulama)
npm install

# Backend
cd backend && npm install && cd ..
```

### 2. Ortam değişkenlerini ayarla

```bash
cp .env.example .env
```

`.env` dosyasında `EXPO_PUBLIC_SOCKET_SERVER_URL` değerini bilgisayarının yerel IP adresiyle güncelle:

```env
EXPO_PUBLIC_SOCKET_SERVER_URL=http://192.168.1.100:3000
```

> Windows: `ipconfig` · macOS/Linux: `ifconfig` veya `ip addr`

Fiziksel cihazda `localhost` veya `127.0.0.1` **çalışmaz** — gerçek LAN IP'si gerekir.

### 3. Backend'i başlat

```bash
npm run backend
```

Sunucu `http://0.0.0.0:3000` üzerinde dinler. Sağlık kontrolü: `http://localhost:3000/status`

### 4. Mobil uygulamayı başlat

Yeni bir terminalde:

```bash
npm start
```

Expo QR kodunu telefonunla tara veya emülatörde `a` / `i` tuşlarına bas.

## Proje yapısı

```
vadiden/
├── App.tsx                 # Giriş noktası
├── src/
│   ├── context/
│   │   └── AppContext.tsx  # Socket, eşleşme, oda state'i
│   ├── screens/
│   │   ├── OnboardingScreen.tsx
│   │   ├── MatchScreen.tsx
│   │   ├── CallScreen.tsx
│   │   ├── RoomsListScreen.tsx
│   │   ├── RoomScreen.tsx
│   │   └── ProfileScreen.tsx
│   ├── navigation/
│   ├── components/
│   ├── utils/
│   └── types/
├── backend/
│   └── server.ts           # Socket.IO + eşleştirme mantığı
└── .env.example
```

## Socket olayları (özet)

| Olay | Yön | Açıklama |
|------|-----|----------|
| `joinQueue` | → sunucu | Kuyruğa gir |
| `matchProposed` | ← sunucu | Eşleşme önerisi |
| `approveMatch` / `rejectMatch` | → sunucu | Kabul / red |
| `matchApproved` | ← sunucu | Görüşme başladı |
| `webrtc-signal` | ↔ | WebRTC sinyal relay |
| `getVoiceRooms` | → sunucu | Oda listesi |
| `joinVoiceRoom` | → sunucu | Odaya katıl |

Tam liste için `backend/server.ts` dosyasına bak.

## Bilinen sınırlamalar

- **In-memory backend:** Sunucu yeniden başlayınca kuyruk ve odalar sıfırlanır.
- **STUN only:** NAT arkasındaki bazı ağlarda WebRTC bağlantısı kurulamayabilir; production için TURN sunucusu gerekir.
- **Arkadaş listesi:** Cihazda kalıcı (AsyncStorage), sunucuda senkronize değil.
- **Mesajlaşma:** Arkadaşlar arası DM henüz yok (placeholder).

## Geliştirme notları

- Profil ve onboarding `AsyncStorage` ile cihazda saklanır.
- Socket URL önceliği: `EXPO_PUBLIC_SOCKET_SERVER_URL` → Expo `hostUri` → `localhost:3000`
- Eşleşme zaman aşımı yalnızca sunucuda işlenir (istemci yarış durumu önlendi).

## Lisans

Özel proje — lisans dosyası eklemediyseniz tüm hakları saklıdır.
