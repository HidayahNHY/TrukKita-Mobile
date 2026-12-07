import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type OrderStatus =
  | "Menunggu Konfirmasi"
  | "Diproses"
  | "Dalam Pengiriman"
  | "Selesai"
  | "Dibatalkan";

export interface TruckOrder {
  id: string;
  user_id?: string;
  truck_name: string;
  capacity: string;
  price: number;
  quantity: number;
  total_price: number;
  status: OrderStatus;
  origin_address?: string;
  destination_address?: string;
  notes?: string;
  created_at: string;
}

export type CreateOrderInput = {
  truck_name: string;
  capacity: string;
  price: number;
  quantity: number;
  total_price: number;
  origin_address?: string;
  destination_address?: string;
  notes?: string;
};

export type UpdateOrderInput = {
  quantity?: number;
  total_price?: number;
  status?: OrderStatus;
  origin_address?: string;
  destination_address?: string;
  notes?: string;
};

export interface OrderMutationResult<T = TruckOrder> {
  ok: boolean;
  data?: T;
  error?: string;
}

const LOCAL_ORDERS_KEY = "@trukkita_local_orders_v1";

const DEFAULT_DEMO_ORDERS: TruckOrder[] = [
  {
    id: "demo-order-1",
    truck_name: "Colt Diesel",
    capacity: "± 4 Ton",
    price: 350000,
    quantity: 1,
    total_price: 350000,
    status: "Dalam Pengiriman",
    origin_address: "Gudang Logistik Pusat TrukKita, Malang",
    destination_address: "Jl. Ijen No. 12, Klojen, Malang",
    notes: "Pengiriman pasir bangunan 4 ton",
    created_at: new Date(Date.now() - 3600000 * 4).toISOString(),
  },
  {
    id: "demo-order-2",
    truck_name: "Pickup",
    capacity: "± 1 Ton",
    price: 200000,
    quantity: 2,
    total_price: 400000,
    status: "Selesai",
    origin_address: "Pusat Distribusi Singosari",
    destination_address: "Ruko Dinoyo Indah Kav. 3, Malang",
    notes: "Semen 20 sak + bata ringan",
    created_at: new Date(Date.now() - 3600000 * 24).toISOString(),
  },
];

async function readLocalOrders(): Promise<TruckOrder[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_ORDERS_KEY);
    if (!raw) {
      await AsyncStorage.setItem(
        LOCAL_ORDERS_KEY,
        JSON.stringify(DEFAULT_DEMO_ORDERS)
      );
      return [...DEFAULT_DEMO_ORDERS];
    }
    const parsed = JSON.parse(raw) as TruckOrder[];
    return Array.isArray(parsed) ? parsed : [...DEFAULT_DEMO_ORDERS];
  } catch {
    return [...DEFAULT_DEMO_ORDERS];
  }
}

async function writeLocalOrders(orders: TruckOrder[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders));
  } catch {
    // Abaikan error penyimpanan lokal jika kuota penuh
  }
}

/**
 * SELECT: Mengambil daftar riwayat pesanan pengguna dari Supabase (RLS aktif).
 */
export async function fetchOrders(): Promise<TruckOrder[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`Gagal memuat pesanan dari database: ${error.message}`);
    }

    return (data as TruckOrder[]) ?? [];
  }

  return readLocalOrders();
}

/**
 * SELECT single order by ID.
 */
export async function fetchOrderById(
  orderId: string
): Promise<TruckOrder | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal memuat detail pesanan: ${error.message}`);
    }
    return (data as TruckOrder | null) ?? null;
  }

  const localOrders = await readLocalOrders();
  return localOrders.find((o) => o.id === orderId) ?? null;
}

/**
 * INSERT: Membuat pesanan baru ke Supabase Cloud Database.
 * Menyertakan user_id dari sesi aktif agar lolos Row Level Security (RLS).
 */
export async function createOrder(
  input: CreateOrderInput,
  userId?: string
): Promise<TruckOrder> {
  const originAddress =
    input.origin_address?.trim() || "Gudang Logistik Pusat TrukKita, Malang";
  const destinationAddress =
    input.destination_address?.trim() || "Jl. Soekarno Hatta No. 9, Malang";
  const notes = input.notes?.trim() || undefined;

  if (supabase) {
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const { data: sessionData } = await supabase.auth.getUser();
      resolvedUserId = sessionData.user?.id;
    }

    if (!resolvedUserId) {
      throw new Error("Sesi login tidak ditemukan. Silakan masuk kembali.");
    }

    const { data, error } = await supabase
      .from("orders")
      .insert([
        {
          user_id: resolvedUserId,
          truck_name: input.truck_name,
          capacity: input.capacity,
          price: input.price,
          quantity: input.quantity,
          total_price: input.total_price,
          status: "Menunggu Konfirmasi",
          origin_address: originAddress,
          destination_address: destinationAddress,
          notes: notes ?? null,
        },
      ])
      .select()
      .single();

    if (error) {
      throw new Error(`Gagal menyimpan pesanan ke cloud: ${error.message}`);
    }

    return data as TruckOrder;
  }

  const newOrder: TruckOrder = {
    id: `ord-${Date.now()}`,
    truck_name: input.truck_name,
    capacity: input.capacity,
    price: input.price,
    quantity: input.quantity,
    total_price: input.total_price,
    status: "Menunggu Konfirmasi",
    origin_address: originAddress,
    destination_address: destinationAddress,
    notes,
    created_at: new Date().toISOString(),
  };

  const current = await readLocalOrders();
  await writeLocalOrders([newOrder, ...current]);
  return newOrder;
}

/**
 * UPDATE: Memperbarui detail atau status pesanan pada Supabase Database.
 * Mengembalikan hasil terstruktur beserta baris terbaru.
 */
export async function updateOrder(
  orderId: string,
  patch: UpdateOrderInput
): Promise<OrderMutationResult<TruckOrder>> {
  if (supabase) {
    const cleanPatch: Record<string, unknown> = {};
    if (patch.quantity !== undefined) cleanPatch.quantity = patch.quantity;
    if (patch.total_price !== undefined)
      cleanPatch.total_price = patch.total_price;
    if (patch.status !== undefined) cleanPatch.status = patch.status;
    if (patch.origin_address !== undefined)
      cleanPatch.origin_address = patch.origin_address.trim();
    if (patch.destination_address !== undefined)
      cleanPatch.destination_address = patch.destination_address.trim();
    if (patch.notes !== undefined) cleanPatch.notes = patch.notes.trim() || null;

    const { data, error } = await supabase
      .from("orders")
      .update(cleanPatch)
      .eq("id", orderId)
      .select()
      .maybeSingle();

    if (error) {
      return { ok: false, error: error.message };
    }

    if (!data) {
      return {
        ok: false,
        error:
          "Pesanan tidak ditemukan atau Anda tidak memiliki izin UPDATE (RLS).",
      };
    }

    return { ok: true, data: data as TruckOrder };
  }

  const localOrders = await readLocalOrders();
  const idx = localOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    return { ok: false, error: "Pesanan tidak ditemukan di penyimpanan lokal." };
  }

  const updated: TruckOrder = {
    ...localOrders[idx],
    ...patch,
  };
  localOrders[idx] = updated;
  await writeLocalOrders(localOrders);
  return { ok: true, data: updated };
}

/**
 * UPDATE Status: Shortcut untuk memperbarui status pesanan (misal Pembatalan / Pengiriman / Selesai).
 */
export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus
): Promise<OrderMutationResult<TruckOrder>> {
  return updateOrder(orderId, { status: newStatus });
}

/**
 * DELETE: Menghapus pesanan secara permanen dari Supabase Database.
 */
export async function deleteOrder(
  orderId: string
): Promise<OrderMutationResult<null>> {
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .delete()
      .eq("id", orderId)
      .select("id");

    if (error) {
      return { ok: false, error: error.message };
    }

    if (!data || data.length === 0) {
      return {
        ok: false,
        error:
          "Pesanan tidak ditemukan atau tidak memiliki izin DELETE (periksa kebijakan RLS).",
      };
    }

    return { ok: true, data: null };
  }

  const localOrders = await readLocalOrders();
  const filtered = localOrders.filter((o) => o.id !== orderId);
  if (filtered.length === localOrders.length) {
    return { ok: false, error: "Pesanan tidak ditemukan." };
  }
  await writeLocalOrders(filtered);
  return { ok: true, data: null };
}
