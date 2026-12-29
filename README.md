# TrukKita-Mobile 🚚

Aplikasi mobile berbasis **React Native (Expo SDK 58) & Expo Router** untuk pemesanan armada angkut material, pelacakan GPS realtime, saldo E-Wallet, komunikasi chat driver, dokumentasi kamera unboxing & komplain, serta push notification otomatis (lokal & remote Firebase FCM v1) terintegrasi **Supabase PostgreSQL**.

---

## 👥 Tim Pengembang

| Nama Lengkap | NIM | GitHub Username |
| :--- | :--- | :--- |
| **M. Yoga Adra Assajad** | `202410370110150` | [`clownr007`](https://github.com/clownr007) |
| **Hidayah Nur Hasan Yamlean** | `202410370110173` | [`HidayahNHY`](https://github.com/HidayahNHY) |

---

## ✨ Fitur Utama (Modul 1 – Modul 6 & UAP)

1. **Autentikasi, Persetujuan Akun Baru, & Isolasi Role (RBAC)**
   - Login, pendaftaran akun baru (dengan alur konfirmasi Admin sebelum user menekan tombol *Setuju* untuk login), serta fitur **Lupa Kata Sandi** dan ganti kata sandi yang otomatis mengganti password lama di database.
   - Proteksi rute deklaratif `<Stack.Protected>` dan kebijakan **Row Level Security (RLS)** Supabase yang mengisolasi penuh akses Pelanggan (`customer`) vs Admin Operator (`admin`).
2. **Pemesanan Armada (1 Unit/Pesanan) & Pemetaan Lokasi Manual**
   - Pemesanan 1 unit armada (`Pickup`, `Colt Diesel`, `Fuso`, `Tronton`) dengan ikon pin peta 📍 untuk memetakan *Lokasi Muat / Gudang Asal*, *Alamat Tujuan Pengiriman*, serta *Lokasi Pangkalan Kendaraan* (Terminal, Pasar, Depo).
   - Koordinat manual tetap dipertahankan dan hanya memakai GPS perangkat apabila tombol **Atur Posisi Saat Ini** ditekan.
3. **Saldo TrukKita (E-Wallet), Top Up, & 6 Metode Pembayaran**
   - Top Up saldo langsung (nominal cepat atau ketik manual) dan pembayaran lewat `Saldo TrukKita`, `QRIS`, `Virtual Account`, `Kartu Debit`, `E-Wallet`, atau `Bayar di Tempat` terintegrasi push notification token otomatis.
4. **Pelacakan Realtime, Radar Pulse, Chat Driver, & Kendali Admin**
   - Animasi *Radar Pulse* menunggu konfirmasi driver/Admin (*Terima Orderan* atau *Tolak Orderan* dengan opsi *Cari Driver* / *Batalkan + Refund*).
   - Peta rute multi-segmen OSRM (`Pangkalan → Lokasi Muat → Pelanggan`), pergerakan ikon truk `🚚`, chat & telepon driver langsung (disertai *Quick Replies* buka kunci Ubah Alamat / Batalkan Pesanan), serta tombol **Akhiri Pesanan** oleh Admin.
5. **Rating Driver, Kamera Unboxing & Komplain, & Bukti Dokumen**
   - Penilaian bintang 1–5 driver, penyimpanan & pembacaan dokumen bukti (`expo-document-picker`, `expo-file-system`), salin resi digital (`expo-clipboard`), serta pengambilan foto/video kamera (`expo-camera`, `expo-video`) yang mendukung penampungan (*staging*) bukti komplain sebelum dikonfirmasi/disetujui/ditolak oleh Admin.
6. **Push Notification Otomatis (Lokal & Remote FCM v1)**
   - Menggunakan `expo-notifications` dan `ExponentPushToken[...]` melalui Firebase FCM v1 + Expo Push API secara otomatis maupun terjadwal.

---

## 📄 Laporan & Dokumentasi Resmi (Publik)
- **Laporan Lengkap (Pendahuluan, Tujuan, Arsitektur, & Implementasi Modul 1–6 + RBAC)**: [`docs/LAPORAN_LENGKAP_TRUKKITA_MOBILE.md`](docs/LAPORAN_LENGKAP_TRUKKITA_MOBILE.md)
- **Dokumentasi PDF Alur Logika Kode & UAP (8 Halaman)**: [`docs/Dokumentasi_Alur_Logika_TrukKita_Mobile.pdf`](docs/Dokumentasi_Alur_Logika_TrukKita_Mobile.pdf)

---

## 🚀 Panduan Menjalankan & Deploy

1. **Instalasi Dependensi:**
   ```bash
   npm install
   ```
2. **Konfigurasi Lingkungan (`.env`):**
   Salin `.env.example` menjadi `.env` lalu isi `EXPO_PUBLIC_SUPABASE_URL` dan `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. **Deploy Skema Database & RLS Supabase:**
   Jalankan seluruh skrip [`supabase/schema.sql`](supabase/schema.sql) di **SQL Editor** Supabase Dashboard.
4. **Jalankan Aplikasi (Development Build / Web):**
   ```bash
   npx expo start --dev-client
   ```
5. **Build Standalone APK (UAP):**
   ```bash
   npx eas-cli@latest build -p android --profile preview
   ```
