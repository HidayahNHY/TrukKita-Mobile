import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  type NotificationChannelId,
  sendInstantNotification,
  emitInAppPush,
} from "./notificationService";
import { supabase } from "./supabase";

export interface TopUpRequest {
  id: string;
  user_id: string;
  user_email?: string | null;
  amount: number;
  status: "pending" | "approved" | "rejected";
  admin_note?: string | null;
  created_at: string;
  processed_at?: string | null;
}

export interface CloudNotificationEntry {
  id: string;
  target_user_id?: string | null;
  target_role: "customer" | "admin";
  actor_user_id?: string | null;
  actor_email?: string | null;
  order_id?: string | null;
  title: string;
  body: string;
  event_type: string;
  channel_id?: string | null;
  screen?: string | null;
  status: "pending_admin" | "sent" | "rejected";
  is_read: boolean;
  created_at: string;
}

export type AccountApprovalStatus =
  | "pending_admin"
  | "approved_by_admin"
  | "active"
  | "rejected";

export interface UserProfileSummary {
  id: string;
  email: string;
  full_name?: string | null;
  role: "customer" | "admin";
  account_status?: AccountApprovalStatus | null;
  expo_push_token?: string | null;
  created_at?: string | null;
}

const LOCAL_CONTROL_KEY = "@trukkita_admin_control_mode_v1";

/**
 * Mengambil status mode kontrol dari Supabase:
 * - true: Kontrol Penuh Admin (notifikasi & siklus pengiriman menunggu konfirmasi Admin)
 * - false: Mode Simulasi Otomatis 5 Detik
 */
export async function fetchAdminControlMode(): Promise<boolean> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("app_control_config")
        .select("admin_control_enabled")
        .eq("id", "global")
        .maybeSingle();

      if (!error && data && typeof data.admin_control_enabled === "boolean") {
        await AsyncStorage.setItem(
          LOCAL_CONTROL_KEY,
          String(data.admin_control_enabled)
        );
        return data.admin_control_enabled;
      }
    } catch {
      // Fallback ke cache lokal jika tabel belum dibuat
    }
  }

  try {
    const raw = await AsyncStorage.getItem(LOCAL_CONTROL_KEY);
    if (raw === "false") return false;
  } catch {
    // Abaikan error storage
  }
  return true;
}

export async function setAdminControlMode(enabled: boolean): Promise<boolean> {
  await AsyncStorage.setItem(LOCAL_CONTROL_KEY, String(enabled));
  if (supabase) {
    try {
      const { error } = await supabase.from("app_control_config").upsert(
        {
          id: "global",
          admin_control_enabled: enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      return !error;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Mengambil semua ExponentPushToken terdaftar milik pengguna tertentu dari Supabase
 * (baik dari user_push_tokens maupun kolom expo_push_token pada profiles)
 * sehingga Admin di HP terpisah dapat mengirim Remote Push langsung ke HP Pelanggan.
 */
async function fetchTokensForUser(userId: string): Promise<string[]> {
  if (!supabase || !userId) return [];
  const tokenSet = new Set<string>();
  try {
    const { data, error } = await supabase
      .from("user_push_tokens")
      .select("expo_push_token")
      .eq("user_id", userId);
    if (!error && data) {
      for (const row of data) {
        const t = String(row.expo_push_token ?? "");
        if (t.startsWith("ExponentPushToken")) tokenSet.add(t);
      }
    }
  } catch {
    // Abaikan
  }
  try {
    const { data: prof } = await supabase
      .from("profiles")
      .select("expo_push_token")
      .eq("id", userId)
      .maybeSingle();
    const pt = String(prof?.expo_push_token ?? "");
    if (pt.startsWith("ExponentPushToken")) tokenSet.add(pt);
  } catch {
    // Abaikan
  }
  return Array.from(tokenSet);
}

/**
 * Mengirim Remote Push Notification via Expo Push API (Firebase FCM v1)
 * menuju seluruh perangkat user target, sekaligus mencatatnya ke `order_notifications`.
 */
export async function dispatchCustomerNotification(params: {
  targetUserId: string;
  actorUserId?: string;
  actorEmail?: string;
  orderId?: string;
  title: string;
  body: string;
  eventType: string;
  channelId?: NotificationChannelId;
  screen?: string;
  status?: "sent" | "rejected";
  extraData?: Record<string, unknown>;
}): Promise<{ pushedCount: number; savedToCloud: boolean }> {
  const channelId = params.channelId ?? "orders_docs";
  const screen = params.screen ?? "/pesanan";
  const tokens = await fetchTokensForUser(params.targetUserId);

  let pushedCount = 0;
  for (const token of tokens) {
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: token,
          title: params.title,
          body: params.body,
          sound: "default",
          channelId,
          priority: "high",
          data: {
            screen,
            orderId: params.orderId,
            eventType: params.eventType,
            fromAdmin: true,
            ...(params.extraData ?? {}),
          },
        }),
      });
      if (res.ok) pushedCount += 1;
    } catch {
      // Abaikan kegagalan per token
    }
  }

  let savedToCloud = false;
  if (supabase) {
    try {
      const { error } = await supabase.from("order_notifications").insert([
        {
          target_user_id: params.targetUserId,
          target_role: "customer",
          actor_user_id: params.actorUserId ?? null,
          actor_email: params.actorEmail ?? "admin@trukkita",
          order_id: params.orderId ?? null,
          title: params.title,
          body: params.body,
          event_type: params.eventType,
          channel_id: channelId,
          screen,
          status: params.status ?? "sent",
          is_read: false,
        },
      ]);
      savedToCloud = !error;
    } catch {
      savedToCloud = false;
    }
  }

  return { pushedCount, savedToCloud };
}

/**
 * Mencatat aktivitas pelanggan (pesanan baru, top up, upload dokumen, beri rating)
 * agar muncul di List Urutan Tindakan & Notifikasi Panel Admin.
 */
export async function notifyAdminsOfUserActivity(params: {
  actorUserId?: string;
  actorEmail?: string;
  orderId?: string;
  title: string;
  body: string;
  eventType: string;
  screen?: string;
}): Promise<boolean> {
  if (!supabase || !params.actorUserId) return false;
  try {
    const { error } = await supabase.from("order_notifications").insert([
      {
        target_user_id: null,
        target_role: "admin",
        actor_user_id: params.actorUserId,
        actor_email: params.actorEmail ?? null,
        order_id: params.orderId ?? null,
        title: params.title,
        body: params.body,
        event_type: params.eventType,
        channel_id: "orders_docs",
        screen: params.screen ?? "/admin",
        status: "pending_admin",
        is_read: false,
      },
    ]);
    return !error;
  } catch {
    return false;
  }
}

export async function createTopUpRequest(params: {
  userId: string;
  userEmail?: string;
  amount: number;
}): Promise<{ ok: boolean; request?: TopUpRequest; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase belum dikonfigurasi." };
  }

  try {
    const { data, error } = await supabase
      .from("topup_requests")
      .insert([
        {
          user_id: params.userId,
          user_email: params.userEmail ?? null,
          amount: Math.round(params.amount),
          status: "pending",
        },
      ])
      .select()
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }

    const formatted = `Rp${Math.round(params.amount).toLocaleString("id-ID")}`;
    await notifyAdminsOfUserActivity({
      actorUserId: params.userId,
      actorEmail: params.userEmail,
      title: "Permintaan Top Up Saldo Baru",
      body: `${params.userEmail || "Pelanggan"} mengajukan Top Up sebesar ${formatted}.`,
      eventType: "topup_requested",
      screen: "/admin",
    });

    return { ok: true, request: data as TopUpRequest };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal membuat permintaan top up.",
    };
  }
}

export async function fetchTopUpRequests(
  isAdmin: boolean,
  userId?: string
): Promise<TopUpRequest[]> {
  if (!supabase) return [];
  try {
    let query = supabase
      .from("topup_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40);

    if (!isAdmin && userId) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;
    if (!error && data) {
      return data as TopUpRequest[];
    }
  } catch {
    // Abaikan jika tabel belum dideploy
  }
  return [];
}

export async function approveTopUpRequest(params: {
  request: TopUpRequest;
  adminUserId?: string;
  adminEmail?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase belum aktif." };
  const req = params.request;

  try {
    // 1. Update status topup_requests
    const { error: reqErr } = await supabase
      .from("topup_requests")
      .update({
        status: "approved",
        processed_at: new Date().toISOString(),
        admin_note: "Disetujui oleh Admin Operator",
      })
      .eq("id", req.id);

    if (reqErr) return { ok: false, error: reqErr.message };

    // 2. Ambil & tambah saldo di wallets pelanggan
    const { data: walletRow } = await supabase
      .from("wallets")
      .select("balance")
      .eq("user_id", req.user_id)
      .maybeSingle();

    const currentBal =
      walletRow && typeof walletRow.balance === "number"
        ? walletRow.balance
        : 0;
    const nextBal = currentBal + req.amount;

    const { error: walErr } = await supabase.from("wallets").upsert(
      {
        user_id: req.user_id,
        balance: nextBal,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (walErr) return { ok: false, error: walErr.message };

    // 3. Catat mutasi ke wallet_transactions pelanggan
    await supabase.from("wallet_transactions").insert([
      {
        user_id: req.user_id,
        type: "topup",
        amount: req.amount,
        description: `Top Up Saldo TrukKita (Disetujui Admin)`,
      },
    ]);

    // 4. Kirim Remote Push Notification ke HP pelanggan
    const formatted = `Rp${req.amount.toLocaleString("id-ID")}`;
    await dispatchCustomerNotification({
      targetUserId: req.user_id,
      actorUserId: params.adminUserId,
      actorEmail: params.adminEmail,
      title: "Top Up Saldo TrukKita Berhasil",
      body: `Top up saldo TrukKita sebesar ${formatted}`,
      eventType: "wallet_topup_approved",
      channelId: "orders_docs",
      screen: "/topup",
      status: "sent",
    });

    // Tandai log request topup di admin sudah ditangani
    await markAdminPendingEventDone(req.user_id, "topup_requested");

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyetujui top up.",
    };
  }
}

export async function rejectTopUpRequest(params: {
  request: TopUpRequest;
  adminUserId?: string;
  adminEmail?: string;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase belum aktif." };
  const req = params.request;
  const note = params.reason?.trim() || "Ditolak oleh Admin Operator";

  try {
    const { error } = await supabase
      .from("topup_requests")
      .update({
        status: "rejected",
        processed_at: new Date().toISOString(),
        admin_note: note,
      })
      .eq("id", req.id);

    if (error) return { ok: false, error: error.message };

    const formatted = `Rp${req.amount.toLocaleString("id-ID")}`;
    await dispatchCustomerNotification({
      targetUserId: req.user_id,
      actorUserId: params.adminUserId,
      actorEmail: params.adminEmail,
      title: "Permintaan Top Up Ditolak",
      body: `Top up saldo sebesar ${formatted} belum disetujui Admin (${note}).`,
      eventType: "wallet_topup_rejected",
      channelId: "orders_docs",
      screen: "/topup",
      status: "rejected",
    });

    await markAdminPendingEventDone(req.user_id, "topup_requested");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menolak top up.",
    };
  }
}

async function markAdminPendingEventDone(
  actorUserId: string,
  eventType: string
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from("order_notifications")
      .update({ status: "sent", is_read: true })
      .eq("target_role", "admin")
      .eq("actor_user_id", actorUserId)
      .eq("event_type", eventType)
      .eq("status", "pending_admin");
  } catch {
    // Abaikan
  }
}

export async function markOrderNotificationSentByAdmin(
  notificationId: string
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase
      .from("order_notifications")
      .update({ status: "sent", is_read: true })
      .eq("id", notificationId);
  } catch {
    // Abaikan
  }
}

export async function fetchAllUserProfilesForAdmin(): Promise<
  Record<string, UserProfileSummary>
> {
  if (!supabase) return {};
  try {
    const resFull = await supabase
      .from("profiles")
      .select("id, email, full_name, role, account_status, expo_push_token, created_at")
      .order("created_at", { ascending: false });

    const rows = !resFull.error
      ? resFull.data
      : (
          await supabase
            .from("profiles")
            .select("id, email, full_name, role, created_at")
            .order("created_at", { ascending: false })
        ).data;

    if (rows) {
      const map: Record<string, UserProfileSummary> = {};
      for (const row of rows as UserProfileSummary[]) {
        map[row.id] = row;
      }
      return map;
    }
  } catch {
    // Abaikan
  }
  return {};
}

export async function approveUserRegistrationByAdmin(params: {
  targetUser: UserProfileSummary;
  adminUserId?: string;
  adminEmail?: string;
}): Promise<{ ok: boolean; pushedCount?: number; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase belum aktif." };
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        account_status: "approved_by_admin",
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.targetUser.id);

    if (error) return { ok: false, error: error.message };

    const pushRes = await dispatchCustomerNotification({
      targetUserId: params.targetUser.id,
      actorUserId: params.adminUserId,
      actorEmail: params.adminEmail,
      title: "Akun TrukKita Anda Disetujui Admin!",
      body: `Selamat ${params.targetUser.full_name || params.targetUser.email}, pendaftaran akun disetujui. Ketuk notifikasi ini untuk menyetujui konfirmasi dan login.`,
      eventType: "account_approved_by_admin",
      channelId: "orders_docs",
      screen: "/auth",
      status: "sent",
      extraData: {
        email: params.targetUser.email,
      },
    });

    await markAdminPendingEventDone(
      params.targetUser.id,
      "user_registration_pending"
    );
    return { ok: true, pushedCount: pushRes.pushedCount };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyetujui akun.",
    };
  }
}

export async function rejectUserRegistrationByAdmin(params: {
  targetUser: UserProfileSummary;
  adminUserId?: string;
  adminEmail?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase belum aktif." };
  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        account_status: "rejected",
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.targetUser.id);

    if (error) return { ok: false, error: error.message };

    await dispatchCustomerNotification({
      targetUserId: params.targetUser.id,
      actorUserId: params.adminUserId,
      actorEmail: params.adminEmail,
      title: "Pendaftaran Akun Ditolak Admin",
      body: `Mohon maaf, pengajuan akun baru (${params.targetUser.email}) ditolak oleh Admin.`,
      eventType: "account_rejected_by_admin",
      channelId: "orders_docs",
      screen: "/auth",
      status: "rejected",
      extraData: {
        email: params.targetUser.email,
      },
    });

    await markAdminPendingEventDone(
      params.targetUser.id,
      "user_registration_pending"
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menolak akun.",
    };
  }
}

export async function checkAccountStatusByEmail(email: string): Promise<{
  account_status: AccountApprovalStatus;
  full_name?: string | null;
  role?: string | null;
} | null> {
  if (!supabase || !email.trim()) return null;
  try {
    const { data, error } = await supabase.rpc("get_account_status_by_email", {
      p_email: email.trim().toLowerCase(),
    });
    if (!error && Array.isArray(data) && data[0]) {
      return data[0] as {
        account_status: AccountApprovalStatus;
        full_name?: string | null;
        role?: string | null;
      };
    }
  } catch {
    // Fallback
  }
  return null;
}

export async function acceptAdminApprovalByEmail(
  email: string
): Promise<boolean> {
  if (!supabase || !email.trim()) return false;
  try {
    const { data, error } = await supabase.rpc("user_accept_admin_approval", {
      p_email: email.trim().toLowerCase(),
    });
    if (!error && data === true) return true;
  } catch {
    // Fallback direct update if RPC fails while signed in
  }
  try {
    const { error } = await supabase
      .from("profiles")
      .update({ account_status: "active", updated_at: new Date().toISOString() })
      .eq("email", email.trim().toLowerCase())
      .eq("account_status", "approved_by_admin");
    return !error;
  } catch {
    return false;
  }
}

export async function fetchActionTimelineForAdmin(): Promise<
  CloudNotificationEntry[]
> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("order_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60);
    if (!error && data) {
      return data as CloudNotificationEntry[];
    }
  } catch {
    // Abaikan
  }
  return [];
}

/**
 * Mengambil notifikasi baru dari server untuk akun aktif (Pelanggan atau Admin),
 * lalu menampilkannya sebagai notifikasi lokal & banner in-app secara otomatis.
 */
export async function pollAndTriggerUnreadCloudNotifications(params: {
  userId: string;
  role: "customer" | "admin";
  seenIds: Set<string>;
}): Promise<CloudNotificationEntry[]> {
  if (!supabase || !params.userId) return [];

  try {
    let query = supabase
      .from("order_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(15);

    if (params.role === "admin") {
      query = query.eq("target_role", "admin").eq("is_read", false);
    } else {
      query = query
        .eq("target_role", "customer")
        .eq("target_user_id", params.userId)
        .eq("is_read", false);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    const freshRows = (data as CloudNotificationEntry[]).filter(
      (row) => !params.seenIds.has(row.id)
    );

    for (const row of freshRows) {
      params.seenIds.add(row.id);
      const ch = (row.channel_id as NotificationChannelId) || "orders_docs";

      emitInAppPush({
        id: row.id,
        title: row.title,
        body: row.body,
        channelId: ch,
        via: "remote_fcm",
        data: {
          screen: row.screen ?? "/pesanan",
          orderId: row.order_id ?? undefined,
          eventType: row.event_type,
        },
      });

      if (params.role === "customer") {
        // Pada pelanggan, tandai terbaca & picu notifikasi OS bila banner belum muncul dari FCM
        void sendInstantNotification({
          title: row.title,
          body: row.body,
          channelId: ch,
          data: {
            screen: row.screen ?? "/pesanan",
            orderId: row.order_id ?? undefined,
            eventType: row.event_type,
          },
        });
        await supabase
          .from("order_notifications")
          .update({ is_read: true })
          .eq("id", row.id);
      } else {
        // Pada admin, bunyikan notif aktivitas user baru masuk lalu tandai terbaca
        void sendInstantNotification({
          title: row.title,
          body: row.body,
          channelId: ch,
          data: {
            screen: row.screen ?? "/admin",
            orderId: row.order_id ?? undefined,
            eventType: row.event_type,
          },
        });
        await supabase
          .from("order_notifications")
          .update({ is_read: true })
          .eq("id", row.id);
      }
    }

    return freshRows;
  } catch {
    return [];
  }
}
