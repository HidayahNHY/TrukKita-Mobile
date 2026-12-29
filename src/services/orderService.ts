import AsyncStorage from "@react-native-async-storage/async-storage";
import type { MapCoordinate } from "@/types/tracking";
import { supabase } from "./supabase";

export type OrderStatus =
  | "Menunggu Konfirmasi"
  | "Diproses"
  | "Dalam Pengiriman"
  | "Selesai"
  | "Dibatalkan";

export type DeliverySubStage =
  | "Menunggu Konfirmasi"
  | "Ditolak Driver"
  | "Pesanan Diproses"
  | "Dimuat"
  | "Dikirim"
  | "Driver Menuju Alamat Anda"
  | "Tiba di Lokasi Tujuan"
  | "Selesai"
  | "Dibatalkan";

export type PaymentMethod =
  | "Saldo TrukKita"
  | "QRIS"
  | "Virtual Account"
  | "Kartu Debit"
  | "E-Wallet"
  | "Bayar di Tempat";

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
  pangkalan_address?: string;
  origin_lat?: number;
  origin_lng?: number;
  destination_lat?: number;
  destination_lng?: number;
  pangkalan_lat?: number;
  pangkalan_lng?: number;
  payment_method?: PaymentMethod;
  payment_status?: "pending" | "paid" | "refunded";
  order_stage?: DeliverySubStage;
  driver_name?: string;
  driver_phone?: string;
  driver_plate?: string;
  driver_rating?: number;
  driver_review_rating?: number | null;
  driver_review_comment?: string | null;
  notes?: string;
  created_at: string;
}

export type CreateOrderInput = {
  truck_name: string;
  capacity: string;
  price: number;
  quantity?: number;
  total_price: number;
  origin_address: string;
  destination_address: string;
  pangkalan_address?: string;
  origin_coord?: MapCoordinate;
  destination_coord?: MapCoordinate;
  pangkalan_coord?: MapCoordinate;
  payment_method: PaymentMethod;
  notes?: string;
};

export type UpdateOrderInput = {
  quantity?: number;
  total_price?: number;
  status?: OrderStatus;
  origin_address?: string;
  destination_address?: string;
  pangkalan_address?: string;
  origin_lat?: number;
  origin_lng?: number;
  destination_lat?: number;
  destination_lng?: number;
  pangkalan_lat?: number;
  pangkalan_lng?: number;
  payment_method?: PaymentMethod;
  payment_status?: "pending" | "paid" | "refunded";
  order_stage?: DeliverySubStage;
  driver_review_rating?: number;
  driver_review_comment?: string;
  notes?: string;
};

export interface OrderMutationResult<T = TruckOrder> {
  ok: boolean;
  data?: T;
  error?: string;
}

type OrderExtendedMeta = Partial<
  Pick<
    TruckOrder,
    | "pangkalan_address"
    | "origin_lat"
    | "origin_lng"
    | "destination_lat"
    | "destination_lng"
    | "pangkalan_lat"
    | "pangkalan_lng"
    | "payment_method"
    | "payment_status"
    | "order_stage"
    | "driver_name"
    | "driver_phone"
    | "driver_plate"
    | "driver_rating"
    | "driver_review_rating"
    | "driver_review_comment"
  >
>;

const LOCAL_ORDERS_KEY = "@trukkita_local_orders_v1";
const ORDER_META_KEY = "@trukkita_order_meta_v1";

const DEFAULT_DRIVER = {
  driver_name: "Budi Santoso",
  driver_phone: "081234567890",
  driver_plate: "N 8421 AB",
  driver_rating: 4.9,
};

async function readMetaMap(): Promise<Record<string, OrderExtendedMeta>> {
  try {
    const raw = await AsyncStorage.getItem(ORDER_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, OrderExtendedMeta>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveOrderMeta(
  orderId: string,
  meta: OrderExtendedMeta
): Promise<void> {
  try {
    const map = await readMetaMap();
    map[orderId] = { ...(map[orderId] ?? {}), ...meta };
    await AsyncStorage.setItem(ORDER_META_KEY, JSON.stringify(map));
  } catch {
    // Abaikan error penyimpanan lokal
  }
}

function mergeOrderWithMeta(
  order: TruckOrder,
  metaMap: Record<string, OrderExtendedMeta>
): TruckOrder {
  const meta = metaMap[order.id] ?? {};
  return {
    ...DEFAULT_DRIVER,
    ...meta,
    ...order,
    pangkalan_address: order.pangkalan_address ?? meta.pangkalan_address,
    origin_lat: order.origin_lat ?? meta.origin_lat,
    origin_lng: order.origin_lng ?? meta.origin_lng,
    destination_lat: order.destination_lat ?? meta.destination_lat,
    destination_lng: order.destination_lng ?? meta.destination_lng,
    pangkalan_lat: order.pangkalan_lat ?? meta.pangkalan_lat,
    pangkalan_lng: order.pangkalan_lng ?? meta.pangkalan_lng,
    payment_method:
      order.payment_method ?? meta.payment_method ?? "Saldo TrukKita",
    payment_status: order.payment_status ?? meta.payment_status ?? "pending",
    order_stage:
      order.order_stage ??
      meta.order_stage ??
      (order.status === "Selesai"
        ? "Selesai"
        : order.status === "Dibatalkan"
          ? "Dibatalkan"
          : order.status === "Dalam Pengiriman"
            ? "Dikirim"
            : order.status === "Diproses"
              ? "Pesanan Diproses"
              : "Menunggu Konfirmasi"),
    driver_review_rating:
      order.driver_review_rating ?? meta.driver_review_rating ?? null,
    driver_review_comment:
      order.driver_review_comment ?? meta.driver_review_comment ?? null,
  };
}

async function readLocalOrders(): Promise<TruckOrder[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TruckOrder[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalOrders(orders: TruckOrder[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders));
  } catch {
    // Abaikan error penyimpanan lokal
  }
}

export async function fetchOrders(): Promise<TruckOrder[]> {
  const metaMap = await readMetaMap();
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`Gagal memuat pesanan: ${error.message}`);
    }

    return ((data as TruckOrder[]) ?? []).map((o) =>
      mergeOrderWithMeta(o, metaMap)
    );
  }

  const local = await readLocalOrders();
  return local.map((o) => mergeOrderWithMeta(o, metaMap));
}

export async function fetchOrderById(
  orderId: string
): Promise<TruckOrder | null> {
  const metaMap = await readMetaMap();
  if (supabase) {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal memuat detail pesanan: ${error.message}`);
    }
    return data ? mergeOrderWithMeta(data as TruckOrder, metaMap) : null;
  }

  const localOrders = await readLocalOrders();
  const found = localOrders.find((o) => o.id === orderId);
  return found ? mergeOrderWithMeta(found, metaMap) : null;
}

export async function createOrder(
  input: CreateOrderInput,
  userId?: string
): Promise<TruckOrder> {
  const originAddress = input.origin_address.trim();
  const destinationAddress = input.destination_address.trim();
  const pangkalanAddress = input.pangkalan_address?.trim() || undefined;
  const notes = input.notes?.trim() || undefined;

  const extendedMeta: OrderExtendedMeta = {
    ...DEFAULT_DRIVER,
    pangkalan_address: pangkalanAddress,
    origin_lat: input.origin_coord?.latitude,
    origin_lng: input.origin_coord?.longitude,
    destination_lat: input.destination_coord?.latitude,
    destination_lng: input.destination_coord?.longitude,
    pangkalan_lat: input.pangkalan_coord?.latitude,
    pangkalan_lng: input.pangkalan_coord?.longitude,
    payment_method: input.payment_method,
    payment_status: "pending",
    order_stage: "Menunggu Konfirmasi",
  };

  if (supabase) {
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const { data: sessionData } = await supabase.auth.getUser();
      resolvedUserId = sessionData.user?.id;
    }

    if (!resolvedUserId) {
      throw new Error("Sesi login tidak ditemukan. Silakan masuk kembali.");
    }

    const baseRow = {
      user_id: resolvedUserId,
      truck_name: input.truck_name,
      capacity: input.capacity,
      price: input.price,
      quantity: 1,
      total_price: input.price,
      status: "Menunggu Konfirmasi",
      origin_address: originAddress,
      destination_address: destinationAddress,
      notes: notes ?? null,
    };

    const fullRow = {
      ...baseRow,
      ...extendedMeta,
    };

    let res = await supabase.from("orders").insert([fullRow]).select().single();

    // Fallback aman bila skema tabel Supabase belum menambahkan kolom baru
    if (res.error && /column|schema cache|PGRST204/i.test(res.error.message)) {
      res = await supabase.from("orders").insert([baseRow]).select().single();
    }

    if (res.error) {
      throw new Error(`Gagal menyimpan pesanan: ${res.error.message}`);
    }

    const created = res.data as TruckOrder;
    await saveOrderMeta(created.id, extendedMeta);
    return mergeOrderWithMeta(created, { [created.id]: extendedMeta });
  }

  const newOrder: TruckOrder = {
    id: `ord-${Date.now()}`,
    truck_name: input.truck_name,
    capacity: input.capacity,
    price: input.price,
    quantity: 1,
    total_price: input.price,
    status: "Menunggu Konfirmasi",
    origin_address: originAddress,
    destination_address: destinationAddress,
    notes,
    created_at: new Date().toISOString(),
    ...extendedMeta,
  };

  await saveOrderMeta(newOrder.id, extendedMeta);
  const current = await readLocalOrders();
  await writeLocalOrders([newOrder, ...current]);
  return newOrder;
}

export async function updateOrder(
  orderId: string,
  patch: UpdateOrderInput
): Promise<OrderMutationResult<TruckOrder>> {
  const metaPatch: OrderExtendedMeta = {};
  if (patch.pangkalan_address !== undefined)
    metaPatch.pangkalan_address = patch.pangkalan_address;
  if (patch.origin_lat !== undefined) metaPatch.origin_lat = patch.origin_lat;
  if (patch.origin_lng !== undefined) metaPatch.origin_lng = patch.origin_lng;
  if (patch.destination_lat !== undefined)
    metaPatch.destination_lat = patch.destination_lat;
  if (patch.destination_lng !== undefined)
    metaPatch.destination_lng = patch.destination_lng;
  if (patch.pangkalan_lat !== undefined)
    metaPatch.pangkalan_lat = patch.pangkalan_lat;
  if (patch.pangkalan_lng !== undefined)
    metaPatch.pangkalan_lng = patch.pangkalan_lng;
  if (patch.payment_method !== undefined)
    metaPatch.payment_method = patch.payment_method;
  if (patch.payment_status !== undefined)
    metaPatch.payment_status = patch.payment_status;
  if (patch.order_stage !== undefined)
    metaPatch.order_stage = patch.order_stage;
  if (patch.driver_review_rating !== undefined)
    metaPatch.driver_review_rating = patch.driver_review_rating;
  if (patch.driver_review_comment !== undefined)
    metaPatch.driver_review_comment = patch.driver_review_comment;

  if (Object.keys(metaPatch).length > 0) {
    await saveOrderMeta(orderId, metaPatch);
  }

  if (supabase) {
    const corePatch: Record<string, unknown> = {};
    if (patch.quantity !== undefined) corePatch.quantity = patch.quantity;
    if (patch.total_price !== undefined)
      corePatch.total_price = patch.total_price;
    if (patch.status !== undefined) corePatch.status = patch.status;
    if (patch.origin_address !== undefined)
      corePatch.origin_address = patch.origin_address.trim();
    if (patch.destination_address !== undefined)
      corePatch.destination_address = patch.destination_address.trim();
    if (patch.notes !== undefined) corePatch.notes = patch.notes.trim() || null;

    const fullPatch: Record<string, unknown> = {
      ...corePatch,
      ...metaPatch,
    };

    if (Object.keys(fullPatch).length === 0) {
      const existing = await fetchOrderById(orderId);
      return existing
        ? { ok: true, data: existing }
        : { ok: false, error: "Pesanan tidak ditemukan." };
    }

    let res = await supabase
      .from("orders")
      .update(fullPatch)
      .eq("id", orderId)
      .select()
      .maybeSingle();

    if (res.error && /column|schema cache|PGRST204/i.test(res.error.message)) {
      if (Object.keys(corePatch).length > 0) {
        res = await supabase
          .from("orders")
          .update(corePatch)
          .eq("id", orderId)
          .select()
          .maybeSingle();
      } else {
        const existing = await fetchOrderById(orderId);
        return existing
          ? { ok: true, data: existing }
          : { ok: false, error: "Pesanan tidak ditemukan." };
      }
    }

    if (res.error) {
      return { ok: false, error: res.error.message };
    }

    if (!res.data) {
      return { ok: false, error: "Pesanan tidak ditemukan." };
    }

    const metaMap = await readMetaMap();
    return {
      ok: true,
      data: mergeOrderWithMeta(res.data as TruckOrder, metaMap),
    };
  }

  const localOrders = await readLocalOrders();
  const idx = localOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    return { ok: false, error: "Pesanan tidak ditemukan." };
  }

  const updated: TruckOrder = {
    ...localOrders[idx],
    ...patch,
  };
  localOrders[idx] = updated;
  await writeLocalOrders(localOrders);
  const metaMap = await readMetaMap();
  return { ok: true, data: mergeOrderWithMeta(updated, metaMap) };
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus
): Promise<OrderMutationResult<TruckOrder>> {
  return updateOrder(orderId, { status: newStatus });
}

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
      return { ok: false, error: "Pesanan tidak ditemukan." };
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
