import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type ChatSender = "customer" | "driver";

export interface OrderChatMessage {
  id: string;
  order_id: string;
  sender: ChatSender;
  message: string;
  created_at: string;
}

export type DriverReplyAction =
  | "none"
  | "unlock_edit"
  | "resume_delivery"
  | "unlock_cancel";

export interface DriverAutoReplyResult {
  replyText: string;
  action: DriverReplyAction;
}

const LOCAL_CHAT_KEY = "@trukkita_order_chat_v1";

function chatStorageKey(orderId: string) {
  return `${LOCAL_CHAT_KEY}:${orderId}`;
}

export const QUICK_REPLIES: { label: string; text: string }[] = [
  {
    label: "Minta Ubah Alamat",
    text: "Mohon maaf saya ingin mengubah alamat karena alamat tidak sesuai",
  },
  {
    label: "Konfirmasi Alamat Selesai",
    text: "Saya sudah selesai mengubah alamat sesuai tujuan",
  },
  {
    label: "Minta Batalkan Pesanan",
    text: "mohon maaf saya ingin membatalkan pesanan kendaraan karena saya ingin memesan kendaraan lain",
  },
  {
    label: "Tanya Posisi Armada",
    text: "Halo Pak, posisi armada sekarang sudah sampai mana?",
  },
];

export async function fetchOrderMessages(
  orderId: string,
  driverName = "Budi Santoso"
): Promise<OrderChatMessage[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("order_messages")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true });

      if (!error && data && data.length > 0) {
        return data as OrderChatMessage[];
      }
    } catch {
      // Fallback ke penyimpanan lokal
    }
  }

  try {
    const raw = await AsyncStorage.getItem(chatStorageKey(orderId));
    if (raw) {
      const parsed = JSON.parse(raw) as OrderChatMessage[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Abaikan error baca lokal
  }

  const welcome: OrderChatMessage = {
    id: `msg-welcome-${orderId}`,
    order_id: orderId,
    sender: "driver",
    message: `Halo, saya ${driverName}. Pesanan armada TrukKita Anda sudah saya terima dan sedang saya proses. Silakan hubungi saya jika ada penyesuaian alamat atau catatan khusus.`,
    created_at: new Date().toISOString(),
  };
  await AsyncStorage.setItem(chatStorageKey(orderId), JSON.stringify([welcome]));
  return [welcome];
}

export async function appendOrderMessage(
  orderId: string,
  sender: ChatSender,
  message: string,
  userId?: string
): Promise<OrderChatMessage> {
  const newMsg: OrderChatMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    order_id: orderId,
    sender,
    message: message.trim(),
    created_at: new Date().toISOString(),
  };

  if (supabase && userId) {
    try {
      await supabase.from("order_messages").insert([
        {
          user_id: userId,
          order_id: orderId,
          sender,
          message: newMsg.message,
        },
      ]);
    } catch {
      // Fallback lokal
    }
  }

  try {
    const raw = await AsyncStorage.getItem(chatStorageKey(orderId));
    const list = raw ? (JSON.parse(raw) as OrderChatMessage[]) : [];
    const next = [...list, newMsg];
    await AsyncStorage.setItem(chatStorageKey(orderId), JSON.stringify(next));
  } catch {
    // Abaikan error penyimpanan lokal
  }

  return newMsg;
}

/**
 * Menghasilkan balasan otomatis driver dan menentukan izin aksi pada pesanan
 * sesuai alur konfirmasi pelanggan.
 */
export function evaluateDriverAutoReply(
  customerMessage: string
): DriverAutoReplyResult {
  const normalized = customerMessage.trim().toLowerCase();

  // 1. Konfirmasi selesai mengubah alamat -> kunci kembali & lanjutkan pengiriman
  if (
    normalized.includes("sudah selesai mengubah alamat") ||
    normalized.includes("selesai mengubah alamat") ||
    normalized.includes("alamatnya sudah sesuai")
  ) {
    return {
      replyText: "oke saya akan segera melanjutkan proses pengiriman",
      action: "resume_delivery",
    };
  }

  // 2. Permintaan izin mengubah alamat
  if (
    normalized.includes("mengubah alamat") ||
    normalized.includes("ubah alamat") ||
    normalized.includes("ganti alamat") ||
    normalized.includes("alamat tidak sesuai")
  ) {
    return {
      replyText: "oke silahkan, ditunggu konfirmasi perubahan alamatnya ya",
      action: "unlock_edit",
    };
  }

  // 3. Permintaan izin membatalkan pesanan
  if (
    normalized.includes("membatalkan pesanan") ||
    normalized.includes("batalkan pesanan") ||
    normalized.includes("batal pesan") ||
    normalized.includes("memesan kendaraan lain")
  ) {
    return {
      replyText:
        "oke baik silahkan dibatalkan pesanannya, terima kasih atas bokingannya ya",
      action: "unlock_cancel",
    };
  }

  if (normalized.includes("posisi") || normalized.includes("dimana") || normalized.includes("di mana")) {
    return {
      replyText:
        "Siap, armada sedang berjalan lancar sesuai rute menuju titik tujuan. Anda bisa pantau pergerakan truk langsung di peta pesanan.",
      action: "none",
    };
  }

  return {
    replyText:
      "Baik, pesan Anda sudah saya terima. Jika ingin mengubah alamat atau membatalkan pesanan, silakan sampaikan konfirmasinya di sini ya.",
    action: "none",
  };
}
