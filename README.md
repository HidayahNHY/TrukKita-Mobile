# TrukKita-Mobile 🚚

Aplikasi mobile berbasis **React Native & Expo Router** untuk layanan pemesanan dan pemantauan armada truk logistik terintegrasi dengan basis data cloud dan autentikasi aman.

---

## 👥 Tim Pengembang

| Nama Anggota | GitHub Username | Email |
| :--- | :--- | :--- |
| **Muhammad Yoga Adra Assajad** | [`clownr007`](https://github.com/clownr007) | `muhammadyogaadraassajad@gmail.com` |
| **Hidayah Nur Hasan Yamlean** | [`HidayahNHY`](https://github.com/HidayahNHY) | `hidayahyamlean902@gmail.com` |

---

## ✨ Fitur Utama

- **Penyimpanan Kredensial Aman**: Enkripsi token sesi menggunakan `expo-secure-store` pada penyimpanan perangkat keras (*Keychain* di iOS dan *Keystore* di Android) dengan fallback web.
- **Autentikasi Pengguna**: Alur masuk (Sign In), pendaftaran (Sign Up), dan keluar akun (Sign Out) terintegrasi dengan Supabase Auth.
- **Status Sesi Global**: Pengelolaan sesi terpusat dengan pemulihan otomatis saat aplikasi dibuka dan sinkronisasi status secara *real-time*.
- **Proteksi Rute Navigasi**: Perlindungan rute menggunakan Expo Router sehingga area pemesanan dan riwayat hanya dapat diakses oleh pengguna terautentikasi.
- **Basis Data Cloud & Isolasi Data**: Pemesanan armada tersimpan di PostgreSQL Supabase dengan Row Level Security (RLS), dilengkapi *pull-to-refresh* dan *optimistic UI*.
- **Pemantauan Rute & Pengiriman**: Estimasi waktu dan jarak tempuh armada logistik secara interaktif.

---

## 🔔 Fitur Modul 6 – Notification & Device Information

### 1. Local Notification
- Implementasi notifikasi lokal menggunakan `expo-notifications`.
- Menampilkan notifikasi langsung dari aplikasi.
- Mengatur judul, isi pesan, dan data notifikasi.
- Menggunakan kanal notifikasi khusus untuk informasi pesanan.

### 2. Scheduled Notification
- Menambahkan fitur penjadwalan notifikasi.
- Menampilkan daftar notifikasi yang telah dijadwalkan.
- Mendukung pembatalan notifikasi terjadwal.

### 3. Push Token Registration
- Mengimplementasikan registrasi Expo Push Token.
- Meminta izin notifikasi kepada pengguna.
- Mengambil token perangkat melalui Expo Notifications.
- Menyimpan Push Token pengguna ke tabel `push_tokens` pada Supabase.
- Mengintegrasikan konfigurasi Firebase Cloud Messaging (FCM) untuk Android.

### 4. Remote Push Notification
- Mengintegrasikan aplikasi dengan layanan Expo Push Notification.
- Mendukung pengiriman notifikasi jarak jauh ke perangkat Android.
- Melakukan pengujian penerimaan notifikasi menggunakan Expo Push Notification Tool.

### 5. Notification Routing
- Mengimplementasikan listener untuk respons pengguna terhadap notifikasi.
- Mengambil data navigasi dari payload notifikasi.
- Mengarahkan pengguna menuju halaman Riwayat Pesanan (`/riwayat`) ketika notifikasi diketuk.
- Mendukung penanganan respons notifikasi saat aplikasi berjalan maupun dibuka melalui notifikasi.

### 6. Device Information
- Menambahkan halaman Informasi Perangkat.
- Menampilkan merek dan model perangkat.
- Menampilkan sistem operasi dan versi OS.
- Menampilkan tipe perangkat.
- Menampilkan kapasitas memori perangkat.
- Membedakan perangkat fisik dan emulator.

### 7. Pusat Notifikasi
- Menambahkan akses Pusat Notifikasi pada halaman utama.
- Mengintegrasikan fitur pengujian notifikasi lokal, terjadwal, dan Push Token.
- Menyediakan pengelolaan notifikasi melalui antarmuka aplikasi.

---

## 🛠️ Teknologi dan Dependensi

- React Native
- Expo SDK
- Expo Router
- TypeScript
- Supabase Auth
- Supabase PostgreSQL
- Row Level Security (RLS)
- Expo Secure Store
- Expo Notifications
- Expo Device
- Expo Constants
- Expo Dev Client
- Firebase Cloud Messaging (FCM)
- EAS Build

---

## 🚀 Panduan Menjalankan Aplikasi

### 1. Clone Repository

```bash
git clone https://github.com/HidayahNHY/TrukKita-Mobile.git
cd TrukKita-Mobile
```

### 2. Instalasi Dependensi

```bash
npm install
```

### 3. Konfigurasi Lingkungan (.env)

Buat file `.env` pada direktori utama proyek:

```env
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Ganti nilai tersebut dengan konfigurasi Supabase milik Anda.

**Catatan:** Jangan mengunggah file `.env` atau kredensial rahasia ke repository GitHub.

### 4. Deploy Skema Database & RLS

Buka **SQL Editor** pada Dashboard Supabase Anda, salin skrip yang ada pada berkas `supabase/schema.sql`, lalu klik **Run**.

Pastikan tabel dan kebijakan RLS yang diperlukan sudah tersedia sebelum menjalankan aplikasi.

### 5. Menjalankan Aplikasi via Expo Go

```bash
npx expo start --go
```

Pindai kode QR menggunakan aplikasi **Expo Go** pada perangkat Android atau iOS Anda.

**Catatan:** Pengujian Remote Push Notification pada Android menggunakan Development Build, bukan Expo Go.

### 6. Menjalankan Development Build

Untuk pengujian fitur notifikasi push pada Android:

```bash
npx expo start --dev-client
```

Build Development dapat dibuat menggunakan EAS:

```bash
npx eas build --platform android --profile development
```

---

## 🧪 Skenario Pengujian Multi-Akun (Verifikasi Isolasi Data)

Untuk memastikan isolasi data antar pengguna berjalan dengan benar:

1. **Uji Akun Pertama (User A):**
   - Buka aplikasi, daftar akun baru (misal: `driver1@trukkita.com`).
   - Pesan armada truk (misal: *Colt Diesel*).
   - Buka halaman **Riwayat Pesanan**, amati pesanan muncul di daftar.

2. **Uji Pengalihan & Logout:**
   - Buka menu Pengaturan (ikon ⚙️ di pojok kanan atas).
   - Ketuk **Keluar dari akun**. Aplikasi otomatis mengunci kembali dan mengarahkan ke layar masuk.

3. **Uji Isolasi Akun Kedua (User B):**
   - Daftar akun baru kedua (misal: `driver2@trukkita.com`).
   - Masuk ke aplikasi dan periksa halaman **Riwayat Pesanan**.
   - **Hasil**: Daftar pesanan kosong (*Array nol*)! Data milik User A tidak bocor ke User B.
   - Buat pesanan baru untuk User B (misal: *Tronton*).

4. **Verifikasi Silang:**
   - Logout dari User B dan login kembali ke User A (`driver1@trukkita.com`).
   - Daftar pesanan User A tetap utuh dan terisolasi.

---

## 🧪 Pengujian Modul 6

Pengujian fitur notifikasi dan informasi perangkat dilakukan dengan skenario berikut:

| No. | Fitur | Skenario Pengujian |
| :---: | :--- | :--- |
| 1 | Local Notification | Mengirim notifikasi lokal dari aplikasi. |
| 2 | Scheduled Notification | Menjadwalkan dan membatalkan notifikasi. |
| 3 | Push Token Registration | Mengambil Expo Push Token dan menyimpannya ke Supabase. |
| 4 | Remote Push Notification | Mengirim notifikasi melalui Expo Push Notification Tool dan memeriksa penerimaannya di Android. |
| 5 | Notification Routing | Mengetuk notifikasi dan memeriksa navigasi menuju halaman Riwayat Pesanan. |
| 6 | Device Information | Memeriksa informasi perangkat yang ditampilkan aplikasi. |

---

## 📁 Struktur File Tambahan Modul 6

```text
TrukKita-Mobile/
├── src/
│   ├── app/
│   │   ├── _layout.tsx
│   │   ├── index.tsx
│   │   ├── notifikasi.tsx
│   │   └── perangkat.tsx
│   └── services/
│       └── notificationService.ts
├── app.json
├── eas.json
├── google-services.json
├── package.json
└── package-lock.json
```

---

## 📌 Repository

GitHub: https://github.com/HidayahNHY/TrukKita-Mobile

**Project:** TrukKita-Mobile  
**Platform:** Android & iOS  
**Framework:** React Native + Expo Router  
**Database:** Supabase PostgreSQL

---

*TrukKita-Mobile – Solusi pemesanan dan pemantauan armada truk logistik berbasis mobile.* 🚚