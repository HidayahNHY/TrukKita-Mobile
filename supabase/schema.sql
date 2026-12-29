-- ==============================================================================
-- TRUKKITA MOBILE - SKEMA BASIS DATA & ROW LEVEL SECURITY (RLS)
-- ==============================================================================

-- 1. Tabel Pesanan Truk (orders)
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    truck_name TEXT NOT NULL,
    capacity TEXT NOT NULL,
    price BIGINT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    total_price BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Menunggu Konfirmasi' CHECK (
        status IN (
            'Menunggu Konfirmasi',
            'Diproses',
            'Dalam Pengiriman',
            'Selesai',
            'Dibatalkan'
        )
    ),
    origin_address TEXT DEFAULT 'Gudang Logistik Pusat TrukKita, Malang',
    destination_address TEXT DEFAULT 'Alamat Pemesan',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Tambahan kolom untuk pemetaan pangkalan, lokasi muat, tujuan, pembayaran, & rating driver
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pangkalan_address TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS origin_lat DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS origin_lng DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS destination_lat DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS destination_lng DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pangkalan_lat DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pangkalan_lng DOUBLE PRECISION;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Saldo TrukKita';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS order_stage TEXT DEFAULT 'Menunggu Konfirmasi';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_name TEXT DEFAULT 'Budi Santoso';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_phone TEXT DEFAULT '081234567890';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_plate TEXT DEFAULT 'N 8421 AB';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_rating DOUBLE PRECISION DEFAULT 4.9;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_review_rating INTEGER;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS driver_review_comment TEXT;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya melihat pesanan sendiri"
      ON public.orders FOR SELECT USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya membuat pesanan sendiri"
      ON public.orders FOR INSERT WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya memperbarui pesanan sendiri"
      ON public.orders FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya menghapus pesanan sendiri"
      ON public.orders FOR DELETE USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);

-- ==============================================================================
-- 2. Tabel Saldo TrukKita (wallets & wallet_transactions)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.wallets (
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola saldo sendiri"
      ON public.wallets FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    type TEXT NOT NULL CHECK (type IN ('topup', 'payment', 'refund')),
    amount BIGINT NOT NULL,
    description TEXT NOT NULL,
    order_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola riwayat saldo sendiri"
      ON public.wallet_transactions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 3. Tabel Percakapan Pelanggan & Driver (order_messages)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.order_messages (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    order_id TEXT NOT NULL,
    sender TEXT NOT NULL CHECK (sender IN ('customer', 'driver')),
    message TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.order_messages ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola chat pesanan sendiri"
      ON public.order_messages FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_order_messages_order_id ON public.order_messages(order_id);

-- ==============================================================================
-- 4. Tabel Ulasan, Unboxing & Klaim Konsumen (order_reviews)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.order_reviews (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    order_id TEXT NOT NULL,
    truck_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    condition_status TEXT NOT NULL DEFAULT 'Baik & Lengkap',
    comment TEXT NOT NULL,
    photo_uri TEXT,
    video_uri TEXT,
    review_type TEXT DEFAULT 'material_review',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.order_reviews ADD COLUMN IF NOT EXISTS review_type TEXT DEFAULT 'material_review';
ALTER TABLE public.order_reviews ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola ulasan sendiri"
      ON public.order_reviews FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.order_reviews ADD COLUMN IF NOT EXISTS claim_status TEXT DEFAULT 'Diproses';
ALTER TABLE public.order_reviews ADD COLUMN IF NOT EXISTS admin_claim_note TEXT;

-- ==============================================================================
-- 5. Tabel Bukti Dokumen / Foto / Video ke Penjual (order_documents)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.order_documents (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    order_id TEXT NOT NULL,
    truck_name TEXT NOT NULL,
    category TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size BIGINT,
    mime_type TEXT,
    file_uri TEXT NOT NULL,
    text_preview TEXT,
    notes TEXT,
    seller_status TEXT NOT NULL DEFAULT 'Terkirim ke Penjual',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.order_documents ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola bukti dokumen sendiri"
      ON public.order_documents FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 6. Log Pelacakan GPS Realtime Truk (tracking_logs)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.tracking_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    order_id TEXT NOT NULL,
    stage_title TEXT NOT NULL,
    description TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    accuracy DOUBLE PRECISION,
    speed_kmh DOUBLE PRECISION,
    progress_percent INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.tracking_logs ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola log GPS sendiri"
      ON public.tracking_logs FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 7. Tabel Penyimpanan Token Push Notification Pengguna (user_push_tokens)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.user_push_tokens (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    expo_push_token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android',
    device_name TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola token push sendiri"
      ON public.user_push_tokens FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user_id ON public.user_push_tokens(user_id);

-- ==============================================================================
-- 8. Tabel Profil Akun Pengguna (profiles) & Role-Based Access Control (RBAC)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    email TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    password_updated_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS expo_push_token TEXT;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola profil sendiri"
      ON public.profiles FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Cegah eskalasi peran (role escalation) & penyalahgunaan aktivasi akun dari klien API biasa:
CREATE OR REPLACE FUNCTION public.prevent_client_role_escalation()
RETURNS TRIGGER AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'operator.trukkita@gmail.com' THEN
    NEW.role := 'admin';
    NEW.account_status := 'active';
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'customer';
      IF NEW.account_status IS DISTINCT FROM 'pending_admin' THEN
        NEW.account_status := 'pending_admin';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        NEW.role := OLD.role;
      END IF;
      IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
        -- Klien hanya boleh mengaktifkan akun dari status approved_by_admin -> active
        IF NOT (OLD.account_status = 'approved_by_admin' AND NEW.account_status = 'active') THEN
          NEW.account_status := OLD.account_status;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_client_role_escalation();

-- Inisialisasi akun baru berstatus pending_admin & kirim notifikasi ke Admin
CREATE OR REPLACE FUNCTION public.init_pending_customer_profile(
  p_user_id UUID,
  p_email TEXT,
  p_full_name TEXT,
  p_push_token TEXT DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, account_status, expo_push_token)
  VALUES (p_user_id, lower(trim(p_email)), p_full_name, 'customer', 'pending_admin', p_push_token)
  ON CONFLICT (id) DO UPDATE SET
    email = lower(trim(EXCLUDED.email)),
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    expo_push_token = COALESCE(EXCLUDED.expo_push_token, public.profiles.expo_push_token),
    account_status = CASE
      WHEN public.profiles.role = 'admin' THEN 'active'
      ELSE 'pending_admin'
    END,
    updated_at = now();

  IF p_push_token IS NOT NULL AND length(trim(p_push_token)) > 0 THEN
    INSERT INTO public.user_push_tokens (user_id, expo_push_token, platform, device_name)
    VALUES (p_user_id, trim(p_push_token), 'android', 'Perangkat Pendaftar')
    ON CONFLICT (expo_push_token) DO UPDATE SET
      user_id = EXCLUDED.user_id,
      updated_at = now();
  END IF;

  INSERT INTO public.order_notifications (
    target_user_id,
    target_role,
    actor_user_id,
    actor_email,
    title,
    body,
    event_type,
    channel_id,
    screen,
    status,
    is_read
  ) VALUES (
    NULL,
    'admin',
    p_user_id,
    lower(trim(p_email)),
    'Pendaftaran Akun Baru Menunggu Persetujuan',
    coalesce(p_full_name, p_email) || ' (' || lower(trim(p_email)) || ') mendaftar akun baru. Konfirmasi di Kelola User.',
    'user_registration_pending',
    'orders_docs',
    '/admin',
    'pending_admin',
    false
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Cek status aktivasi akun berdasarkan email (untuk layar menunggu persetujuan Admin)
CREATE OR REPLACE FUNCTION public.get_account_status_by_email(p_email TEXT)
RETURNS TABLE(account_status TEXT, full_name TEXT, role TEXT) AS $$
BEGIN
  RETURN QUERY
  SELECT p.account_status, p.full_name, p.role
  FROM public.profiles p
  WHERE lower(p.email) = lower(trim(p_email))
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Pelanggan menekan tombol Setuju setelah Admin menyetujui pendaftaran akunnya
CREATE OR REPLACE FUNCTION public.user_accept_admin_approval(p_email TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_updated INT;
BEGIN
  UPDATE public.profiles
  SET account_status = 'active',
      updated_at = now()
  WHERE lower(email) = lower(trim(p_email))
    AND account_status = 'approved_by_admin';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Fungsi helper RBAC untuk memeriksa apakah akun aktif memiliki peran Admin Operator
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND (role = 'admin' OR lower(email) = 'operator.trukkita@gmail.com')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Kebijakan akses Admin Operator terhadap seluruh pesanan, ulasan, dan dokumen bukti
DO $$ BEGIN
  CREATE POLICY "Admin melihat semua pesanan"
      ON public.orders FOR SELECT USING (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin memperbarui semua pesanan"
      ON public.orders FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin melihat semua ulasan unboxing"
      ON public.order_reviews FOR SELECT USING (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin memperbarui status komplain ulasan"
      ON public.order_reviews FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin melihat semua dokumen bukti"
      ON public.order_documents FOR SELECT USING (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin memverifikasi dokumen bukti"
      ON public.order_documents FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin melihat semua profil pengguna"
      ON public.profiles FOR SELECT USING (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin memperbarui status akun pengguna"
      ON public.profiles FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin membaca token push pelanggan"
      ON public.user_push_tokens FOR SELECT USING (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin mengelola saldo pelanggan"
      ON public.wallets FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin melihat dan mencatat transaksi saldo pelanggan"
      ON public.wallet_transactions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin melihat dan membalas chat pelanggan"
      ON public.order_messages FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 9. Konfigurasi Mode Kontrol Admin Global (app_control_config)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.app_control_config (
    id TEXT PRIMARY KEY DEFAULT 'global',
    admin_control_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

INSERT INTO public.app_control_config (id, admin_control_enabled)
VALUES ('global', true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_control_config ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna login dapat membaca mode kontrol"
      ON public.app_control_config FOR SELECT USING (auth.uid() IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Hanya Admin dapat mengubah mode kontrol"
      ON public.app_control_config FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 10. Antrean Permintaan Top Up Saldo (topup_requests)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.topup_requests (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL DEFAULT auth.uid(),
    user_email TEXT,
    amount BIGINT NOT NULL CHECK (amount >= 1000),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    processed_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE public.topup_requests ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pelanggan melihat dan mengajukan top up sendiri"
      ON public.topup_requests FOR SELECT USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pelanggan membuat permintaan top up sendiri"
      ON public.topup_requests FOR INSERT WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin mengelola semua permintaan top up"
      ON public.topup_requests FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- 11. Antrean Tindakan User & Log Notifikasi Terpadu (order_notifications)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.order_notifications (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    target_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    target_role TEXT NOT NULL CHECK (target_role IN ('customer', 'admin')),
    actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
    actor_email TEXT,
    order_id TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    event_type TEXT NOT NULL,
    channel_id TEXT DEFAULT 'orders_docs',
    screen TEXT DEFAULT '/pesanan',
    status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('pending_admin', 'sent', 'rejected')),
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.order_notifications ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pelanggan melihat notifikasi untuk dirinya"
      ON public.order_notifications FOR SELECT
      USING (target_user_id = auth.uid() AND target_role = 'customer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pelanggan mengirim laporan aktivitas ke Admin"
      ON public.order_notifications FOR INSERT
      WITH CHECK (auth.uid() = actor_user_id AND target_role = 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pelanggan menandai notifikasi sendiri sudah dibaca"
      ON public.order_notifications FOR UPDATE
      USING (target_user_id = auth.uid() AND target_role = 'customer')
      WITH CHECK (target_user_id = auth.uid() AND target_role = 'customer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin mengelola semua tindakan dan notifikasi"
      ON public.order_notifications FOR ALL
      USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_order_notifications_target ON public.order_notifications(target_user_id, target_role, created_at DESC);
