# LAPORAN LENGKAP PROYEK PRAKTIKUM PEMROGRAMAN MOBILE
## **TrukKita-Mobile**: Aplikasi Pemesanan Armada Angkut Material, Pelacakan GPS Realtime, E-Wallet, Unboxing Kamera, Dokumen Bukti, RBAC Admin, & Push Notification Otomatis

---

### Identitas Kelompok & Repositori
| Keterangan | Detail |
| :--- | :--- |
| **Nama Aplikasi** | **TrukKita-Mobile** (`com.trukkita.mobile`) |
| **Mata Kuliah** | Pemrograman Mobile (Modul 1 – Modul 6 & Ujian Akhir Praktikum) |
| **Anggota 1** | **M. Yoga Adra Assajad** — NIM `202410370110150` ([`@clownr007`](https://github.com/clownr007)) |
| **Anggota 2** | **Hidayah Nur Hasan Yamlean** — NIM `202410370110173` ([`@HidayahNHY`](https://github.com/HidayahNHY)) |
| **Repositori Publik** | https://github.com/HidayahNHY/TrukKita-Mobile |
| **Teknologi Utama** | React Native `0.88.1` • Expo SDK `58` • Expo Router `~58.0.34` • TypeScript `~6.0.3` |
| **Backend & Push** | Supabase PostgreSQL (RLS + RPC + Auth) • Firebase Cloud Messaging (FCM v1) |

> Dokumentasi PDF ringkas (9 halaman sesuai ketentuan UAP) juga tersedia di [`docs/Dokumentasi_Alur_Logika_TrukKita_Mobile.pdf`](Dokumentasi_Alur_Logika_TrukKita_Mobile.pdf).

---

## BAB I. PENDAHULUAN

### 1.1 Latar Belakang
Kebutuhan pengangkutan material konstruksi maupun barang muatan skala besar (seperti pasir, semen, batu bata, tanah, hingga hasil industri) membutuhkan armada khusus mulai dari Pickup, Colt Diesel, Fuso, hingga Tronton. Berbeda dengan layanan kurir reguler atau ojek daring yang mencocokkan pengemudi acak terdekat secara otomatis, pengemudi kendaraan pengangkut material umumnya menunggu muatan di lokasi atau pangkalan tertentu seperti terminal angkutan, pasar induk, depo material, atau pelabuhan.

Selain masalah ketepatan pemilihan armada dan titik pangkalan, transaksi logistik skala lapangan juga rentan terhadap kendala verifikasi pembayaran, ketidakjelasan posisi kendaraan selama proses muat hingga pengiriman, sulitnya komunikasi saat ada perubahan alamat mendadak, serta kurangnya bukti visual kondisi barang ketika diterima konsumen.

Berangkat dari kebutuhan tersebut, proyek **TrukKita-Mobile** dikembangkan sebagai aplikasi mobile komersial berbasis **React Native (Expo SDK 58)** dan **Supabase Cloud** yang menerapkan seluruh materi praktikum Pemrograman Mobile dari **Modul 1 hingga Modul 6** beserta standar **Ujian Akhir Praktikum (UAP)**.

### 1.2 Rumusan Masalah
1. Bagaimana merancang antarmuka dan navigasi aplikasi mobile lintas platform (Android & Web) dengan arsitektur modular, pengetikan statis (*strict typing*), dan pemisahan hak akses (*Role-Based Access Control*) antara Pelanggan dan Admin Operator?
2. Bagaimana mengimplementasikan pemrograman asinkron dan pemanggilan REST API eksternal (rute jalan OSRM, *reverse geocoding* Nominatim, dan Expo Push API v2) dengan tipe data antarmuka (`interface`) yang aman?
3. Bagaimana membangun persistensi basis data cloud (*CRUD PostgreSQL* + *Row Level Security*) untuk manajemen pesanan 1 unit armada, saldo E-Wallet **Saldo TrukKita**, obrolan (*chat*), ulasan, klaim komplain, serta bukti dokumen?
4. Bagaimana memanfaatkan API perangkat keras (*Device Access*) untuk pelacakan GPS berbasis titik pilihan peta manual, kamera foto/video unboxing, pembaca dokumen teks, clipboard, serta umpan balik haptik?
5. Bagaimana mengintegrasikan sistem **Push Notification** lokal dan jarak jauh (*remote* via Firebase Cloud Messaging v1) secara otomatis berbasis token perangkat?

### 1.3 Tujuan Proyek
1. Membangun aplikasi mobile pemesanan armada truk **TrukKita-Mobile** yang siap dikompilasi menjadi Standalone APK Android melalui EAS Build.
2. Mengimplementasikan seluruh capaian praktikum **Modul 1 sampai Modul 6 & UAP** secara terpadu dan saling terhubung dalam satu alur bisnis nyata:
   - **Modul 1**: Sintaks dasar TypeScript, *custom function*, *array of objects*, iterasi `.map()` / `for`, serta kombinasi *inline* dan *external StyleSheet*.
   - **Modul 2**: Manajemen state (`useState`, `useEffect`, `useCallback`, `useMemo`, `useRef`) dan navigasi multi-layar terproteksi menggunakan **Expo Router** (`push()`, `back()`, `replace()`, `useLocalSearchParams()`, `useFocusEffect()`, serta `<Stack.Protected>`).
   - **Modul 3**: Pemrograman asinkron (`async/await`, `new Promise`, `Promise.resolve`, `Promise.reject`, `.then()`, `.catch()`, `Promise.all`) dan konsumsi REST API ke dalam `interface` TypeScript.
   - **Modul 4**: Operasi database persisten (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) pada **Supabase PostgreSQL** + **AsyncStorage** + **Expo SecureStore** dengan proteksi **RLS**.
   - **Modul 5**: Akses perangkat (`expo-location`, `expo-camera`, `expo-video`, `expo-document-picker`, `expo-file-system`, `expo-clipboard`, `expo-haptics`) disertai dokumen laporan/alur logika PDF.
   - **Modul 6**: Notifikasi lokal dan jarak jauh (*remote push notification*) terintegrasi **Firebase FCM v1** dan **Expo Push Service** (`exp.host/--/api/v2/push/send`).
3. Menerapkan mekanisme **Autentikasi**, **Reset Kata Sandi**, serta **Role-Based Access Control (RBAC)** yang mengisolasi penuh akun **Pelanggan (`customer`)** dan **Admin Operator (`admin`)** dari tingkat UI hingga basis data.

---

## BAB II. ARSITEKTUR SISTEM & TEKNOLOGI

### 2.1 Tumpukan Teknologi (*Tech Stack*)
Berdasarkan [`package.json`](../package.json) dan [`app.json`](../app.json), aplikasi dibangun menggunakan pustaka resmi ekosistem Expo SDK 58:
- **Core Framework**: React `19.3.0`, React Native `0.88.1`, Expo `^58.0.0`, TypeScript `~6.0.3`.
- **Navigasi**: Expo Router `~58.0.34` (`src/app/_layout.tsx`) dengan dukungan `<Stack.Protected>`.
- **Backend, Auth, & Persistensi**: `@supabase/supabase-js` `^2.119.2`, `@react-native-async-storage/async-storage` `2.2.0`, `expo-secure-store` `~58.0.3`.
- **Peta & GPS**: `react-native-maps` `1.29.11`, `expo-location` `~58.0.24`, serta peta interaktif lintas platform (Leaflet/OSM pada Web & `MapView` pada Native).
- **Kamera, Media, & Dokumen**: `expo-camera` `~58.0.14`, `expo-video` `~58.0.14`, `expo-document-picker` `~58.0.5`, `expo-file-system` `~58.0.16`, `expo-clipboard` `~58.0.4`, `expo-haptics` `~58.0.8`.
- **Push Notification**: `expo-notifications` `~58.1.12`, `expo-device` `~58.0.5`, `expo-constants` `~58.0.16`, `google-services.json` (FCM v1).

### 2.2 Struktur Direktori Sumber Kode (`src/`)
```text
src/
├── app/                         # Layar & Routing Expo Router
│   ├── _layout.tsx              # Root Stack, <Stack.Protected> RBAC, & Listener Push Notification
│   ├── auth.tsx                 # Login, Daftar Akun (+ persetujuan Admin), Lupa & Reset Kata Sandi
│   ├── index.tsx                # Beranda Pelanggan: Saldo TrukKita, Katalog 4 Armada, Mode Gelap/Terang
│   ├── detail.tsx               # Form Pemesanan 1 Unit Armada, Pin Peta Pangkalan/Muat/Tujuan, 6 Metode Bayar
│   ├── topup.tsx                # Top Up Saldo TrukKita (nominal cepat/manual) + Push Token Otomatis
│   ├── pembayaran.tsx           # Rincian Pembayaran, Konfirmasi Bayar (Auto Push + Potong Saldo) / Batalkan
│   ├── pesanan.tsx              # Radar Pulse menunggu driver, Peta Pelacakan Realtime, Timeline 5 detik
│   ├── chat.tsx                 # Chat Realtime Pelanggan-Driver, Quick Replies izin edit/batal, Panggilan Telepon
│   ├── rating.tsx               # Pemberian Rating Bintang 1–5 & Ulasan Driver
│   ├── riwayat.tsx              # Riwayat Pesanan dengan Filter (Semua | Disiapkan | Selesai | Dibatalkan)
│   ├── riwayat-detail.tsx       # Detail Resi Digital, Kamera Unboxing/Ulasan, & Staging Komplain ke Admin
│   ├── unboxing.tsx             # Modul Kamera Khusus Dokumentasi Barang
│   ├── dokumen.tsx              # Modul Upload & Pembaca Isi Dokumen Bukti ke Penjual
│   ├── notifikasi.tsx           # Riwayat Notifikasi & Pemantau Token
│   ├── admin.tsx                # Dashboard Admin: Approval User Baru, Kelola Order, Verifikasi Dokumen & Komplain
│   └── admin-order.tsx          # Layar Kendali Pesanan Admin: Terima/Tolak Orderan, Pantau Peta, Akhiri Pesanan
├── contexts/
│   ├── AuthContext.tsx          # Manajemen Session, Role (customer/admin), & Account Approval Status
│   └── AppStateContext.tsx      # State Global Saldo, Pesanan Aktif, Simulasi 5 Detik, & Jeda Edit Alamat
├── services/                    # Lapisan Akses API, Database Supabase, & Notification Service
│   ├── supabase.ts, orderService.ts, walletService.ts, adminControlService.ts
│   ├── trackingService.ts, routeService.ts, chatService.ts
│   ├── reviewService.ts, documentService.ts, notificationService.ts, authStorage.ts
├── components/                  # Komponen Reusable
│   ├── LocationPickerModal.tsx  # Pemetaan Lokasi Manual via Pin Peta + Reverse Geocoding
│   ├── OrderTrackingMap.tsx     # Peta Lintas Platform (Radar Pulse, Polyline 2 Leg, Ikon Truk Bergerak)
│   ├── OsmFallbackMap.tsx       # Peta Fallback WebView OpenStreetMap/Leaflet
│   ├── PushToastBanner.tsx      # Spanduk In-App Toast Push Notification
│   └── MediaVideoPlayer.tsx     # Pemutar Video Rekaman Unboxing/Bukti berbasis expo-video
├── types/                       # Kontrak Interface TypeScript (route.ts, tracking.ts)
└── utils/                       # Utilitas Promise (asyncUtils.ts) & Haptik (haptics.ts)
```

---

## BAB III. IMPLEMENTASI LENGKAP FITUR (MODUL 1 – MODUL 6 & RBAC)

### 3.1 Implementasi Modul 1: Sintaks Dasar, Tipe Data, Perulangan, & Styling
1. **Type & Array of Object**:
   - Pada `src/app/index.tsx`, daftar armada didefinisikan menggunakan tipe ketat `Truck` dan array `trucks: Truck[]` (`Pickup ± 1 Ton`, `Colt Diesel ± 4 Ton`, `Fuso ± 8 Ton`, `Tronton ± 15 Ton`).
   - Pada `src/app/detail.tsx`, metode pembayaran didefinisikan dalam array objek 6 pilihan (`Saldo TrukKita`, `QRIS`, `Virtual Account`, `Kartu Debit`, `E-Wallet`, `Bayar di Tempat`) dan daftar preset pangkalan dalam `PANGKALAN_PRESETS`.
2. **Custom Function & Loops**:
   - Fungsi utilitas seperti `formatRupiah()`, `calculateDistanceKm()`, dan `buildInterpolatedPath()` dipakai ulang lintas komponen dan service.
   - Perulangan `.map()` merender daftar kartu armada, metode pembayaran, filter riwayat, linimasa pelacakan, dan gelembung pesan chat; sementara loop `for` digunakan di `OrderTrackingMap.tsx` dan `trackingService.ts` untuk menyusun segmen rute dan interpolasi gerak kendaraan.
3. **Inline & External Styles**:
   - Seluruh layar memadukan `StyleSheet.create()` (external/terstruktur di bagian bawah berkas) dengan *inline dynamic styles* yang menyesuaikan tema **Light/Dark Mode**, status tombol terkunci (abu-abu suram sebelum syarat terpenuhi), serta indikator status pesanan.

### 3.2 Implementasi Modul 2: State Management & Navigasi Expo Router
1. **React Hooks**:
   - `useState` dan `useEffect` digunakan pada seluruh layar untuk menyinkronkan data formulir, daftar pesanan, animasi *Radar Pulse* (`Animated.loop`), status kamera, serta efek siklus pelacakan.
   - `useCallback`, `useMemo`, dan `useRef` memastikan callback tidak memicu render berulang dan referensi peta/timer terjaga stabil.
2. **Navigasi Multi-Fungsi Expo Router**:
   - `router.push()`: Berpindah ke layar detail armada (`/detail`), ruang chat (`/chat`), detail riwayat (`/riwayat-detail`), top up (`/topup`), maupun layar konfirmasi pesanan Admin (`/admin-order`).
   - `router.back()`: Menutup modal atau kembali ke layar sebelumnya (misalnya dari `/topup` atau `/chat`).
   - `router.replace()`: Dipakai saat konfirmasi pembayaran selesai agar berpindah dari `/pembayaran` ke `/pesanan` tanpa menyisakan layar form pembayaran pada riwayat tumpukan navigasi.
   - `useLocalSearchParams()`: Membaca parameter dinamis seperti `orderId`, `truckType`, `filter`, atau `action` yang dikirim antar rute maupun dari notifikasi.
   - `useFocusEffect()`: Memuat ulang daftar riwayat dan mutasi saldo secara otomatis ketika layar kembali aktif.

### 3.3 Implementasi Modul 3: Pemrograman Asynchronous & Integrasi REST API
1. **Konsumsi API Eksternal ke TypeScript Interface**:
   - **OSRM Public Routing API** (`router.project-osrm.org`) melalui `getRoute()` di `src/services/routeService.ts` dan `fetchMultiLegRoute()` di `src/services/trackingService.ts`, dipetakan ke interface `OSRMResponse`, `OSRMRoute`, dan `OsrmRouteResponse` untuk menghasilkan rute dua segmen: `leg1Coords` (`Pangkalan → Lokasi Muat`) dan `leg2Coords` (`Lokasi Muat → Alamat Tujuan`).
   - **Nominatim OpenStreetMap API** (`nominatim.openstreetmap.org/reverse`) melalui `reverseGeocodeCoordinate()` di `trackingService.ts` (interface `NominatimReverseResult`) untuk mengonversi otomatis titik pin peta manual menjadi alamat teks jalan/kecamatan/kota.
   - **Expo Push API v2** (`exp.host/--/api/v2/push/send`) di `src/services/notificationService.ts` (interface `AutomatedPushResult`).
2. **Konstruksi Promise Eksplisit (`new Promise`, `resolve`, `reject`, `.then()`)**:
   - `verifyRouteServiceAvailability()` pada `src/utils/asyncUtils.ts` membungkus panggilan `fetch()` menggunakan `new Promise((resolve, reject) => ...)` dengan rantai `.then()`, `Promise.resolve()`, `Promise.reject()`, dan `.catch()`, serta dipanggil di `src/app/detail.tsx` untuk menampilkan indikator kesiapan layanan peta/rute.
   - `src/app/notifikasi.tsx` dan `src/components/LocationPickerModal.tsx` juga mempraktikkan `.then()`, `Promise.all()`, dan `try/catch/finally` untuk menjamin UI tetap responsif.

### 3.4 Implementasi Modul 4: Basis Data Cloud (Supabase PostgreSQL), Saldo TrukKita, & Transaksi
1. **Persistensi Cloud + Cache Offline**:
   - Seluruh data utama disimpan di **Supabase PostgreSQL** (`supabase/schema.sql`) dengan **Row Level Security (RLS)** aktif, dipadukan dengan `AsyncStorage` sebagai penyangga offline dan `expo-secure-store` untuk penyimpanan token sesi autentikasi pada perangkat Android.
2. **Aturan Pemesanan 1 Armada, Saldo E-Wallet, & Siklus Transaksi**:
   - **1 Unit per Pesanan (`detail.tsx`)**: Fitur tambah/kurang armada dihapus sehingga setiap pesanan berlaku untuk tepat 1 unit kendaraan. Tombol **Buat Pesanan Sekarang** tetap terkunci (abu-abu) apabila alamat muat, alamat tujuan, atau metode pembayaran belum terisi.
   - **Top Up Saldo (`topup.tsx`)**: Pengguna dapat memilih nominal cepat atau mengetik nominal manual secara bebas; saat konfirmasi ditekan, push notification otomatis dikirim dan saldo bertambah di tabel `wallets` serta tercatat di `wallet_transactions`.
   - **Pembayaran (`pembayaran.tsx`)**:
     - Menekan **Batalkan Pembayaran** mengubah status pesanan ke `Dibatalkan` (`UPDATE`) dan mengarahkan ke `/riwayat` tab *Dibatalkan*.
     - Menekan **Konfirmasi Pembayaran** memicu notifikasi remote *"Pembayaran berhasil dilakukan sebesar Rp..."*, memotong saldo bila metode pembayaran adalah *Saldo TrukKita*, dan mengarahkan ke halaman pesanan aktif `/pesanan`.
   - **Pembatalan, Refund Otomatis, & Penguncian Edit (`pesanan.tsx` & `chat.tsx`)**:
     - Selama masih berstatus menunggu konfirmasi driver/Admin (`waiting_driver`), pelanggan dapat langsung menekan **Batalkan Pesanan** yang memicu notifikasi pembatalan diikuti **pengembalian dana otomatis** ke Saldo TrukKita + notifikasi refund.
     - Setelah driver/Admin menerima orderan, tombol **Ubah Alamat** dan **Batalkan Pesanan** langsung **terkunci (abu-abu)**. Pelanggan harus mengirim pesan konfirmasi di `/chat` (tersedia tombol *Quick Replies*). Jika disetujui untuk ubah alamat, simulasi perjalanan dijeda sementara (`isPausedForEdit = true`) hingga pelanggan mengirim chat konfirmasi selesai ubah alamat. Jika disetujui untuk pembatalan, tombol pembatalan terbuka disertai refund otomatis.
   - **Riwayat Pesanan (`riwayat.tsx` & `riwayat-detail.tsx`)**:
     - Dilengkapi pencarian serta filter **Semua**, **Disiapkan**, **Selesai**, dan **Dibatalkan**.
     - Pesanan berstatus `Selesai` atau `Dibatalkan` bersifat baca-saja (tidak dapat diedit, dibatalkan, maupun dihapus).

### 3.5 Implementasi Modul 5: Akses Perangkat (GPS, Kamera, Dokumen, Haptik, Clipboard)
1. **Pelacakan GPS & Pemetaan Manual Anti Auto-Override (`LocationPickerModal.tsx` & `OrderTrackingMap.tsx`)**:
   - Ikon lokasi `📍` di samping form *Lokasi Muat*, *Alamat Tujuan*, dan *Lokasi Pangkalan* membuka pemilih peta interaktif yang mengisi form alamat secara otomatis setelah dikonfirmasi.
   - Sistem menjaga koordinat pilihan manual agar **tidak pernah tertimpa** oleh lokasi GPS perangkat saat peta bergerak maupun selama simulasi truk berjalan. GPS HP (`Location.getCurrentPositionAsync()`) hanya diambil ketika pengguna menekan tombol eksplisit **Atur Posisi Saat Ini**.
   - Ketika pesanan menunggu driver, peta menampilkan animasi **Radar Pulse**; setelah diterima, peta menampilkan waypoint pangkalan/muat/pelanggan, garis rute 2 warna, profil driver + tombol chat/telepon (`tel:`), serta pergerakan ikon truk `🚚` sesuai fase 5 detik (jeda 1 detik saat mencapai titik muat dan radius 1 km) sampai Admin menekan **Akhiri Pesanan**.
2. **Kamera Foto/Video Unboxing, Ulasan, & Staging Komplain (`riwayat-detail.tsx`, `unboxing.tsx`)**:
   - Memanfaatkan `expo-camera` (`CameraView` dengan mode terpisah `picture` untuk `takePictureAsync()` dan `video` untuk `recordAsync({ maxDuration: 30 })`) serta `expo-video` (`MediaVideoPlayer`) untuk memutar hasil video langsung di layar.
   - Mendukung penilaian kualitas barang & layanan driver, serta pengajuan **komplain barang rusak/kurang** di mana bukti foto/video ditampung (*staged*) lebih dahulu sebelum dikirim ke Admin hingga berstatus **Komplain Diproses**, lalu Admin memutuskan apakah komplain **Disetujui** atau **Ditolak**.
3. **Upload, Pembaca Dokumen Teks, Clipboard, & Haptics (`dokumen.tsx`, `riwayat-detail.tsx`)**:
   - Menggunakan `expo-document-picker` untuk memilih PDF/gambar/video/dokumen teks dan `expo-file-system` (`new File(uri).text()`) untuk membaca isi berkas teks langsung di layar.
   - Menyediakan tombol **Salin Resi Digital** menggunakan `expo-clipboard` serta umpan balik getar `expo-haptics` (`src/utils/haptics.ts`).

### 3.6 Implementasi Modul 6: Push Notification Otomatis (Lokal & Remote FCM v1)
1. **Registrasi Token Persisten**:
   - `registerForPushNotificationsAsync()` di `src/services/notificationService.ts` meminta izin OS, membuat channel notifikasi Android dengan perlindungan `try/catch` aman (`orders_docs`, `tracking_alerts`, `reminders_promo`), mengambil `ExponentPushToken[...]` dari proyek EAS & `google-services.json`, lalu menyimpannya ke `AsyncStorage` dan tabel `public.user_push_tokens` Supabase.
2. **Mekanisme Otomatisasi Tanpa Copy Token Manual (`dispatchId` Receipt)**:
   - Fungsi `triggerAutomatedRemotePush()` langsung mengirim HTTP POST ke `https://exp.host/--/api/v2/push/send` dengan token dari database dan menyisipkan `dispatchId` unik.
   - Listener `Notifications.addNotificationReceivedListener` di `src/app/_layout.tsx` membaca `dispatchId` saat push tiba dari FCM dan menjalankan `notifyPushReceipt(dispatchId)` sehingga aksi transaksi (Top Up, Pembayaran, Konfirmasi Driver, perubahan siklus tiap 5 detik, pembatalan & refund) langsung berlanjut otomatis.
   - Apabila perangkat dalam mode offline, Web, atau jaringan lambat (> 2,2 detik), sistem menjalankan *local fallback* (`sendInstantNotification` + `PushToastBanner`) agar aplikasi tetap responsif.
3. **Keamanan Handler Tap Notifikasi (`_layout.tsx`)**:
   - Seluruh listener tap notifikasi (`addNotificationResponseReceivedListener` dan `getLastNotificationResponseAsync`) dilindungi blok `try/catch` serta validasi `role === "admin"` vs `role === "customer"` dan pengecekan rute aman sebelum memanggil `router.push()`, mencegah terjadinya *force close* saat notifikasi diketuk pada perangkat Android.

### 3.7 Sistem Autentikasi, Lupa Kata Sandi, & RBAC Pelanggan vs Admin
1. **Pendaftaran Akun dengan Persetujuan Bertingkat**:
   - Saat mendaftar akun baru di `auth.tsx`, status akun disimpan sebagai `pending_admin` dan Admin menerima notifikasi. Admin membuka Dashboard **Kelola User** di `admin.tsx` untuk **Konfirmasi** (status berubah menjadi `approved_by_admin`) atau **Tolak**. Setelah disetujui Admin, user menerima notifikasi yang mengarahkan ke halaman konfirmasi akhir dan menekan tombol **Setuju** (memanggil RPC `user_accept_admin_approval` menjadi `active`) sebelum login.
2. **Pemulihan & Penggantian Kata Sandi**:
   - Fitur **Lupa Kata Sandi** mengirim OTP via `supabase.auth.resetPasswordForEmail()`, memverifikasi OTP via `verifyOtp({ type: "recovery" })`, lalu menyimpan kata sandi baru lewat `updateUser({ password })` sehingga hash kata sandi lama di PostgreSQL Auth otomatis tergantikan.
3. **Kendali Admin (`admin.tsx` & `admin-order.tsx`) & Isolasi Role**:
   - Admin tidak dapat mengakses alur order pelanggan dan pelanggan tidak dapat mengakses `/admin` atau `/admin-order`, maupun melihat data akun pelanggan lain.
   - Saat pelanggan menunggu konfirmasi driver, notifikasi masuk ke Admin ke halaman `/admin-order` untuk memilih **Terima Orderan** (memicu notifikasi profil driver + siklus pengantaran) atau **Tolak Orderan** (pelanggan mendapat opsi *Cari Driver* atau *Batalkan Pesanan*).
   - Ketika siklus pengantaran mencapai titik konsumen, Admin menekan **Akhiri Pesanan** agar status pesanan pelanggan berubah ke **Selesai** disertai notifikasi siap bongkar muat.
   - Admin juga memverifikasi dokumen bukti yang diunggah pelanggan dan menyetujui atau menolak laporan komplain unboxing.

---

## BAB IV. SKEMA BASIS DATA & KEAMANAN (RLS)

Skema lengkap didefinisikan pada [`supabase/schema.sql`](../supabase/schema.sql) yang mencakup tabel:
- `public.profiles`: Profil user, `role` (`customer` / `admin`), dan `approval_status` (`pending_admin`, `approved_by_admin`, `rejected_by_admin`, `active`), dilindungi trigger `trg_prevent_role_escalation`.
- `public.orders`: Data 1 unit pesanan armada, alamat & koordinat pangkalan/muat/tujuan, metode & status pembayaran, sub-tahap pengiriman, identitas driver, dan rating driver.
- `public.wallets` & `public.wallet_transactions`: Saldo E-Wallet **Saldo TrukKita** dan log mutasi `topup`, `payment`, `refund`.
- `public.order_messages`: Histori obrolan per pesanan antara pelanggan dan driver.
- `public.order_reviews` & `public.order_documents`: Rating/ulasan barang, laporan komplain kerusakan/kekurangan, serta status verifikasi dokumen.
- `public.user_push_tokens`: Token notifikasi perangkat (`ExponentPushToken`) per `user_id` untuk pengiriman push otomatis lintas akun (Pelanggan ↔ Admin).
- Fungsi keamanan `public.is_admin()` dan `public.user_accept_admin_approval()` serta kebijakan **Row Level Security (RLS)** di setiap tabel.

---

## BAB V. VERIFIKASI & PENGUJIAN SISTEM

1. **Pengujian Statis (TypeScript & Linter)**:
   - `npx tsc --noEmit`: 0 galat tipe statis di seluruh kode sumber `src/`.
   - `npx expo lint`: 0 galat lint dan 0 peringatan.
2. **Pengujian Fungsionalitas Utama di Perangkat Android Development Build (`com.trukkita.mobile`)**:
   - Registrasi akun baru (`pending_admin` -> persetujuan Admin -> tombol *Setuju* user -> login berhasil), serta reset kata sandi berbasis OTP.
   - Top Up Saldo TrukKita dengan notifikasi otomatis dan pemotongan saldo akurat saat pembayaran.
   - Pemesanan 1 unit armada dengan pin peta manual (koordinat tidak tertimpa posisi GPS HP kecuali tombol *Atur Posisi Saat Ini* ditekan).
   - Siklus pengantaran Admin (`Terima Orderan` -> pergerakan truk -> `Akhiri Pesanan`), komplain unboxing foto/video dengan staging bukti, upload & baca dokumen, serta klik notifikasi di Android tanpa *force close*.

---

## BAB VI. TAHAP BUILD APLIKASI (EAS BUILD APK) & KESIAPAN UAP

Proyek telah dikonfigurasi penuh untuk menghasilkan **Standalone APK Android** sesuai ketentuan Modul UAP:
1. **Penamaan Aplikasi & Ikon Kustom** ([`app.json`](../app.json)):
   - Nama Aplikasi: `TrukKita-Mobile` (`android.package`: `com.trukkita.mobile`).
   - Ikon & Adaptive Icon kustom bertema merah khas TrukKita pada `assets/images/icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, serta `splash-icon.png` dengan warna latar `#C52527`.
2. **Profil Build Standalone APK** ([`eas.json`](../eas.json) & [`.easignore`](../.easignore)):
   - Profil `preview` menggunakan `"distribution": "internal"` untuk menghasilkan file installer `.apk`.
   - Berkas `google-services.json` dikecualikan dari pengabaian di `.easignore` (`!google-services.json`) sehingga ikut terkompilasi oleh EAS Cloud tanpa mengekspos kunci ke repositori GitHub publik.
3. **Perintah Eksekusi Build**:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest build -p android --profile preview
   ```
4. **Kelengkapan Presentasi UAP**:
   - Tautan unduhan `.apk` hasil EAS Build diubah menjadi **QR Code** dan dipasang pada slide presentasi.
   - Video showcase aplikasi berdurasi maksimal **1 menit**, presentasi maksimal **4 menit**, serta tanya jawab maksimal **5 menit** oleh seluruh anggota kelompok.

---

## BAB VII. PENUTUP

### 7.1 Kesimpulan
Aplikasi **TrukKita-Mobile** berhasil dirancang, diimplementasikan, dan diuji secara menyeluruh sebagai solusi pemesanan armada angkut material yang lengkap. Seluruh ketentuan **Modul 1 sampai Modul 6** dan syarat wajib **Ujian Akhir Praktikum (UAP)**—mulai dari arsitektur Expo Router, REST API asinkron, basis data Supabase dengan RLS & RBAC ketat, akses perangkat GPS/Kamera/Dokumen, hingga Push Notification otomatis lokal dan remote Firebase FCM v1—telah berjalan terpadu dan terdokumentasi di repositori publik GitHub kelompok.

### 7.2 Saran Pengembangan Lanjutan
1. Integrasi *payment gateway* produksi (Midtrans/Xendit) untuk menggantikan simulasi Top Up dan Virtual Account/QRIS.
2. Pengaktifan aplikasi pendamping khusus mitra driver dengan pembaruan lokasi GPS latar belakang (*background location*) secara langsung ke Supabase Realtime.
