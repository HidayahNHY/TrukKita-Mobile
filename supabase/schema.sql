-- ==============================================================================
-- TRUKKITA MOBILE - SKEMA BASIS DATA & ROW LEVEL SECURITY (RLS)
-- Modul 4: Database & Autentikasi + Modul 5: Device Access (Tracking, Unboxing, Dokumen)
-- ==============================================================================

-- 1. Buat Tabel Pesanan Truk (orders)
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

-- 2. Aktifkan Keamanan Tingkat Baris (Row Level Security / RLS)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- 3. Kebijakan Keamanan (RLS Policies) - Multitenancy Berbasis auth.uid()

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya melihat pesanan sendiri"
      ON public.orders
      FOR SELECT
      USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya membuat pesanan sendiri"
      ON public.orders
      FOR INSERT
      WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya memperbarui pesanan sendiri"
      ON public.orders
      FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Pengguna hanya menghapus pesanan sendiri"
      ON public.orders
      FOR DELETE
      USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Indeks untuk optimasi query berdasarkan user_id dan status
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);

-- ==============================================================================
-- MODUL 5: TABEL ULASAN & DOKUMENTASI UNBOXING KONSUMEN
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.order_reviews ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Pengguna mengelola ulasan sendiri"
      ON public.order_reviews
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- MODUL 5: TABEL BUKTI DOKUMEN / FOTO / VIDEO KE PENJUAL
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
      ON public.order_documents
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==============================================================================
-- MODUL 5: LOG PELACAKAN GPS REALTIME TRUK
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
      ON public.tracking_logs
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
