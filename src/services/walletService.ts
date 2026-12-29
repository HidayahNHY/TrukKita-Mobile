import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type WalletTransactionType = "topup" | "payment" | "refund";

export interface WalletTransaction {
  id: string;
  user_id?: string;
  type: WalletTransactionType;
  amount: number;
  description: string;
  order_id?: string | null;
  created_at: string;
}

const LOCAL_BALANCE_KEY = "@trukkita_wallet_balance_v1";
const LOCAL_TX_KEY = "@trukkita_wallet_tx_v1";

function balanceKey(userId?: string) {
  return `${LOCAL_BALANCE_KEY}:${userId || "guest"}`;
}

function txKey(userId?: string) {
  return `${LOCAL_TX_KEY}:${userId || "guest"}`;
}

export async function fetchWalletBalance(userId?: string): Promise<number> {
  if (supabase && userId) {
    try {
      const { data, error } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", userId)
        .maybeSingle();

      if (!error && data && typeof data.balance === "number") {
        await AsyncStorage.setItem(balanceKey(userId), String(data.balance));
        return data.balance;
      }
    } catch {
      // Fallback ke penyimpanan lokal bila tabel wallets belum dideploy
    }
  }

  try {
    const raw = await AsyncStorage.getItem(balanceKey(userId));
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

async function saveWalletBalance(
  newBalance: number,
  userId?: string
): Promise<number> {
  const safeBalance = Math.max(0, Math.round(newBalance));
  await AsyncStorage.setItem(balanceKey(userId), String(safeBalance));

  if (supabase && userId) {
    try {
      await supabase.from("wallets").upsert(
        {
          user_id: userId,
          balance: safeBalance,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    } catch {
      // Fallback lokal tetap tersimpan
    }
  }

  return safeBalance;
}

export async function fetchWalletTransactions(
  userId?: string
): Promise<WalletTransaction[]> {
  if (supabase && userId) {
    try {
      const { data, error } = await supabase
        .from("wallet_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);

      if (!error && data) {
        return data as WalletTransaction[];
      }
    } catch {
      // Fallback ke lokal
    }
  }

  try {
    const raw = await AsyncStorage.getItem(txKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WalletTransaction[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function recordTransaction(
  entry: Omit<WalletTransaction, "id" | "created_at">,
  userId?: string
): Promise<WalletTransaction> {
  const tx: WalletTransaction = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: userId,
    created_at: new Date().toISOString(),
    ...entry,
  };

  if (supabase && userId) {
    try {
      const { data, error } = await supabase
        .from("wallet_transactions")
        .insert([
          {
            user_id: userId,
            type: entry.type,
            amount: entry.amount,
            description: entry.description,
            order_id: entry.order_id ?? null,
          },
        ])
        .select()
        .single();

      if (!error && data) {
        return data as WalletTransaction;
      }
    } catch {
      // Fallback ke lokal
    }
  }

  try {
    const current = await fetchWalletTransactions(userId);
    const next = [tx, ...current].slice(0, 30);
    await AsyncStorage.setItem(txKey(userId), JSON.stringify(next));
  } catch {
    // Abaikan error penyimpanan
  }

  return tx;
}

export async function topUpWalletBalance(
  amount: number,
  userId?: string
): Promise<{ balance: number; transaction: WalletTransaction }> {
  const current = await fetchWalletBalance(userId);
  const updated = await saveWalletBalance(current + amount, userId);
  const transaction = await recordTransaction(
    {
      type: "topup",
      amount,
      description: `Top Up Saldo TrukKita sebesar Rp${amount.toLocaleString("id-ID")}`,
    },
    userId
  );
  return { balance: updated, transaction };
}

export async function deductWalletBalance(
  amount: number,
  orderId: string,
  description: string,
  userId?: string
): Promise<{ ok: boolean; balance: number; error?: string }> {
  const current = await fetchWalletBalance(userId);
  if (current < amount) {
    return {
      ok: false,
      balance: current,
      error: `Saldo TrukKita tidak mencukupi (Saldo: Rp${current.toLocaleString("id-ID")}, Tagihan: Rp${amount.toLocaleString("id-ID")}).`,
    };
  }

  const updated = await saveWalletBalance(current - amount, userId);
  await recordTransaction(
    {
      type: "payment",
      amount,
      description,
      order_id: orderId,
    },
    userId
  );
  return { ok: true, balance: updated };
}

export async function refundWalletBalance(
  amount: number,
  orderId: string,
  description: string,
  userId?: string
): Promise<{ balance: number; transaction: WalletTransaction }> {
  const current = await fetchWalletBalance(userId);
  const updated = await saveWalletBalance(current + amount, userId);
  const transaction = await recordTransaction(
    {
      type: "refund",
      amount,
      description,
      order_id: orderId,
    },
    userId
  );
  return { balance: updated, transaction };
}
