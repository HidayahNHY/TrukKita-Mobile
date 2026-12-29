
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

export type NotificationChannelId =
  | "tracking_alerts"
  | "orders_docs"
  | "reminders_promo";

export type AllowedNotificationRoute =
  | "/"
  | "/detail"
  | "/riwayat"
  | "/riwayat-detail"
  | "/rute"
  | "/pemantauan"
  | "/pesanan"
  | "/pembayaran"
  | "/chat"
  | "/rating"
  | "/topup"
  | "/unboxing"
  | "/dokumen"
  | "/notifikasi"
  | "/admin"
  | "/admin-order"
  | "/auth";

export interface TrukKitaNotificationData {
  screen?: string;
  orderId?: string;
  truckName?: string;
  capacity?: string;
  origin?: string;
  destination?: string;
  eventType?: string;
  [key: string]: unknown;
}

export interface NotificationLogEntry {
  id: string;
  title: string;
  body: string;
  data: TrukKitaNotificationData;
  source: "received" | "tapped" | "cold_start" | "scheduled";
  timestamp: string;
}

export interface PushRegistrationResult {
  token: string | null;
  permissionStatus: string;
  isPhysicalDevice: boolean;
  isExpoGoAndroid: boolean;
  projectId: string | null;
  syncedToCloud: boolean;
  message: string;
  error?: string;
}

export interface ResolvedNotificationTarget {
  pathname: AllowedNotificationRoute;
  params?: Record<string, string>;
}

const PUSH_TOKEN_KEY = "@trukkita_push_token_v1";
const ORDER_REMINDERS_KEY = "@trukkita_order_reminders_v1";
const UNBOXING_REMINDERS_KEY = "@trukkita_unboxing_reminders_v1";
const DAILY_REMINDER_KEY = "@trukkita_daily_reminder_v1";
const NOTIFICATION_LOGS_KEY = "@trukkita_notification_logs_v1";

const ALLOWED_ROUTES: AllowedNotificationRoute[] = [
  "/",
  "/detail",
  "/riwayat",
  "/riwayat-detail",
  "/rute",
  "/pemantauan",
  "/pesanan",
  "/pembayaran",
  "/chat",
  "/rating",
  "/topup",
  "/unboxing",
  "/dokumen",
  "/notifikasi",
  "/admin",
  "/admin-order",
  "/auth",
];

// Konfigurasi perilaku notifikasi saat aplikasi sedang aktif (foreground) — Expo SDK 58
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      priority: Notifications.AndroidNotificationPriority.HIGH,
    }),
  });
}

export function isRunningInExpoGoAndroid(): boolean {
  return (
    Platform.OS === "android" &&
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  );
}

let channelsInitialized = false;

/**
 * Mengonfigurasi 3 saluran notifikasi Android 8.0+ (API 26+) sesuai konteks TrukKita-Mobile.
 * Dilindungi try/catch per saluran agar bug serialisasi OS Android tertentu tidak pernah memicu Uncaught Rejection.
 */
export async function setupAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android" || channelsInitialized) return;
  channelsInitialized = true;

  const channelConfigs: {
    id: NotificationChannelId;
    name: string;
    description: string;
    importance: AndroidImportance;
  }[] = [
    {
      id: "tracking_alerts",
      name: "Kedatangan & GPS Truk",
      description:
        "Peringatan prioritas tinggi saat armada berangkat, mendekat (< 1 km), dan tiba di tujuan.",
      importance: AndroidImportance.MAX,
    },
    {
      id: "orders_docs",
      name: "Status Pesanan & Dokumen",
      description:
        "Notifikasi konfirmasi pesanan, perubahan status, dan pembayaran TrukKita.",
      importance: AndroidImportance.HIGH,
    },
    {
      id: "reminders_promo",
      name: "Pengingat & Info Harian",
      description:
        "Pengingat pesanan menunggu konfirmasi, dokumentasi unboxing, dan operasional.",
      importance: AndroidImportance.DEFAULT,
    },
  ];

  for (const cfg of channelConfigs) {
    try {
      await Notifications.setNotificationChannelAsync(cfg.id, {
        name: cfg.name,
        description: cfg.description,
        importance: cfg.importance,
        enableVibrate: true,
      });
    } catch {
      // Abaikan jika perangkat/Expo Go menolak properti channel native tertentu
    }
  }
}

/**
 * Meminta izin notifikasi OS dan memastikan channel Android siap.
 */
export async function ensureNotificationPermissions(): Promise<{
  granted: boolean;
  status: string;
}> {
  if (Platform.OS === "web") {
    return { granted: false, status: "web-unsupported" };
  }

  try {
    await setupAndroidNotificationChannels();

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    return {
      granted: finalStatus === "granted",
      status: finalStatus,
    };
  } catch {
    return { granted: false, status: "error" };
  }
}

/**
 * Menyimpan ExponentPushToken ke tabel public.user_push_tokens di Supabase (bila tersedia).
 */
async function syncPushTokenToSupabase(
  token: string,
  userId?: string
): Promise<boolean> {
  if (!supabase || !userId) return false;

  try {
    const { error } = await supabase.from("user_push_tokens").upsert(
      {
        user_id: userId,
        expo_push_token: token,
        platform: Platform.OS,
        device_name: Device.modelName ?? Device.deviceName ?? "Perangkat Mobile",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "expo_push_token" }
    );
    return !error;
  } catch {
    return false;
  }
}

/**
 * 4 tahap pendaftaran Push Notification (Modul 6):
 * 1) Validasi perangkat fisik, 2) Setup Channel Android, 3) Izin OS, 4) Ambil ExponentPushToken.
 */
export async function registerForPushNotificationsAsync(
  userId?: string
): Promise<PushRegistrationResult> {
  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    null;

  if (Platform.OS === "web") {
    return {
      token: null,
      permissionStatus: "web-unsupported",
      isPhysicalDevice: false,
      isExpoGoAndroid: false,
      projectId,
      syncedToCloud: false,
      message:
        "Push notification native (ExponentPushToken) hanya berjalan di perangkat Android/iOS fisik.",
    };
  }

  const isPhysicalDevice = Device.isDevice;
  const isExpoGoAndroid = isRunningInExpoGoAndroid();

  await setupAndroidNotificationChannels();

  const { granted, status } = await ensureNotificationPermissions();
  if (!granted) {
    return {
      token: null,
      permissionStatus: status,
      isPhysicalDevice,
      isExpoGoAndroid,
      projectId,
      syncedToCloud: false,
      message:
        "Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan perangkat.",
      error: "permission_denied",
    };
  }

  if (!isPhysicalDevice) {
    return {
      token: null,
      permissionStatus: status,
      isPhysicalDevice: false,
      isExpoGoAndroid,
      projectId,
      syncedToCloud: false,
      message:
        "Emulator tidak dapat membuat ExponentPushToken. Gunakan HP fisik untuk pengujian remote push (notifikasi lokal tetap aktif).",
      error: "emulator_not_supported",
    };
  }

  if (isExpoGoAndroid) {
    return {
      token: null,
      permissionStatus: status,
      isPhysicalDevice: true,
      isExpoGoAndroid: true,
      projectId,
      syncedToCloud: false,
      message:
        "Di Expo SDK 58, notifikasi lokal & terjadwal berjalan normal di Expo Go. Untuk ExponentPushToken & remote push Android, gunakan EAS Development Build + Firebase (FCM v1).",
      error: "expo_go_android_remote_unsupported",
    };
  }

  try {
    const pushTokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = pushTokenData.data;

    await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
    const syncedToCloud = await syncPushTokenToSupabase(token, userId);

    return {
      token,
      permissionStatus: status,
      isPhysicalDevice: true,
      isExpoGoAndroid: false,
      projectId,
      syncedToCloud,
      message: syncedToCloud
        ? "ExponentPushToken berhasil diperoleh & tersinkron ke Supabase."
        : "ExponentPushToken berhasil diperoleh & disimpan lokal.",
    };
  } catch (err) {
    const errorMsg =
      err instanceof Error
        ? err.message
        : "Gagal mengambil ExponentPushToken dari server Expo.";
    return {
      token: null,
      permissionStatus: status,
      isPhysicalDevice: true,
      isExpoGoAndroid: false,
      projectId,
      syncedToCloud: false,
      message: projectId
        ? `Gagal mengambil token push: ${errorMsg}`
        : "Project ID EAS belum terkonfigurasi di app.json. Jalankan `npx eas-cli@latest init` lalu buat Development Build.",
      error: errorMsg,
    };
  }
}

export async function getCachedPushToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Mengirim notifikasi lokal instan (trigger: null).
 */
export async function sendInstantNotification(params: {
  title: string;
  body: string;
  data?: TrukKitaNotificationData;
  channelId?: NotificationChannelId;
}): Promise<string | null> {
  if (Platform.OS === "web") return null;

  try {
    const { granted } = await ensureNotificationPermissions();
    if (!granted) return null;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: "default",
        data: params.data ?? {},
      },
      trigger: null,
    });

    return id;
  } catch {
    return null;
  }
}

/**
 * Menjadwalkan notifikasi lokal tertunda (TIME_INTERVAL) dalam satuan detik.
 */
export async function scheduleDelayedNotification(params: {
  title: string;
  body: string;
  seconds: number;
  data?: TrukKitaNotificationData;
  channelId?: NotificationChannelId;
}): Promise<string | null> {
  if (Platform.OS === "web") return null;

  try {
    const { granted } = await ensureNotificationPermissions();
    if (!granted) return null;

    const safeSeconds = Math.max(1, Math.round(params.seconds));
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: "default",
        data: params.data ?? {},
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: safeSeconds,
        repeats: false,
        channelId:
          Platform.OS === "android"
            ? (params.channelId ?? "reminders_promo")
            : undefined,
      },
    });

    await appendNotificationLog({
      id,
      title: params.title,
      body: params.body,
      data: params.data ?? {},
      source: "scheduled",
      timestamp: new Date().toISOString(),
    });

    return id;
  } catch {
    return null;
  }
}

/**
 * Menjadwalkan pengingat harian berulang (DAILY trigger).
 */
export async function scheduleDailyReminder(params: {
  hour: number;
  minute: number;
  title?: string;
  body?: string;
}): Promise<string | null> {
  if (Platform.OS === "web") return null;

  try {
    const { granted } = await ensureNotificationPermissions();
    if (!granted) return null;

    await cancelDailyReminder();

    const title =
      params.title ?? "Cek Jadwal Pengiriman TrukKita Hari Ini";
    const body =
      params.body ??
      "Pastikan armada material & jadwal bongkar muat sudah siap sebelum keberangkatan.";

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: "default",
        data: {
          screen: "/riwayat",
          eventType: "daily_schedule_reminder",
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: params.hour,
        minute: params.minute,
        channelId: Platform.OS === "android" ? "reminders_promo" : undefined,
      },
    });

    await AsyncStorage.setItem(
      DAILY_REMINDER_KEY,
      JSON.stringify({ id, hour: params.hour, minute: params.minute })
    );

    return id;
  } catch {
    return null;
  }
}

export async function getDailyReminderConfig(): Promise<{
  id: string;
  hour: number;
  minute: number;
} | null> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_REMINDER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as { id: string; hour: number; minute: number };
  } catch {
    return null;
  }
}

export async function cancelDailyReminder(): Promise<void> {
  if (Platform.OS !== "web") {
    const existing = await getDailyReminderConfig();
    if (existing?.id) {
      await cancelScheduledNotification(existing.id);
    }
  }
  await AsyncStorage.removeItem(DAILY_REMINDER_KEY);
}

/**
 * Membatalkan satu notifikasi terjadwal berdasarkan ID uniknya.
 */
export async function cancelScheduledNotification(
  notificationId: string
): Promise<boolean> {
  if (Platform.OS === "web" || !notificationId) return false;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Membatalkan semua jadwal notifikasi dan membersihkan panel notifikasi aktif.
 */
export async function clearAllScheduledAndActiveNotifications(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    await AsyncStorage.multiRemove([
      ORDER_REMINDERS_KEY,
      UNBOXING_REMINDERS_KEY,
      DAILY_REMINDER_KEY,
    ]);
  } catch {
    // Abaikan jika perangkat membatasi pembersihan notifikasi
  }
}

export async function getScheduledNotificationsCount(): Promise<number> {
  if (Platform.OS === "web") return 0;
  try {
    const items = await Notifications.getAllScheduledNotificationsAsync();
    return items.length;
  } catch {
    return 0;
  }
}

// ============================================================================
// Manajemen Pengingat Otomatis per Pesanan (Order & Unboxing Auto-Cancel)
// ============================================================================

async function readIdMap(key: string): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeIdMap(
  key: string,
  map: Record<string, string>
): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Abaikan kegagalan penyimpanan lokal
  }
}

/**
 * Notifikasi instan pesanan dibuat + jadwalkan pengingat otomatis jika masih menunggu konfirmasi.
 */
export async function notifyOrderCreatedAndScheduleReminder(params: {
  orderId: string;
  truckName: string;
  quantity: number;
  destination: string;
}): Promise<{ instantId: string | null; reminderId: string | null }> {
  const instantId = await sendInstantNotification({
    title: `Pesanan ${params.quantity}x ${params.truckName} Diterima`,
    body: `Tujuan: ${params.destination}. Ketuk untuk melihat riwayat pesanan Anda.`,
    channelId: "orders_docs",
    data: {
      screen: "/riwayat",
      orderId: params.orderId,
      truckName: params.truckName,
      eventType: "order_created",
    },
  });

  // Jadwalkan pengingat otomatis (60 detik untuk kemudahan pengujian demo)
  const reminderId = await scheduleDelayedNotification({
    title: `Pengingat Pesanan ${params.truckName}`,
    body: `Pesanan ke ${params.destination} masih menunggu konfirmasi. Ketuk untuk meninjau atau membatalkan.`,
    seconds: 60,
    channelId: "reminders_promo",
    data: {
      screen: "/riwayat",
      orderId: params.orderId,
      truckName: params.truckName,
      eventType: "order_pending_reminder",
    },
  });

  if (reminderId) {
    const map = await readIdMap(ORDER_REMINDERS_KEY);
    map[params.orderId] = reminderId;
    await writeIdMap(ORDER_REMINDERS_KEY, map);
  }

  return { instantId, reminderId };
}

/**
 * Membatalkan pengingat pesanan tertunda (dipanggil saat status berubah / batal / hapus).
 */
export async function cancelOrderReminder(orderId: string): Promise<boolean> {
  const map = await readIdMap(ORDER_REMINDERS_KEY);
  const notificationId = map[orderId];
  if (!notificationId) return false;

  const cancelled = await cancelScheduledNotification(notificationId);
  delete map[orderId];
  await writeIdMap(ORDER_REMINDERS_KEY, map);
  return cancelled;
}

/**
 * Notifikasi armada tiba & selesai + jadwalkan pengingat dokumentasi unboxing.
 */
export async function notifyDeliveryCompletedAndScheduleUnboxing(params: {
  orderId: string;
  truckName: string;
}): Promise<void> {
  await cancelOrderReminder(params.orderId);

  await sendInstantNotification({
    title: `Pengiriman ${params.truckName} Selesai!`,
    body: "Material telah tiba di lokasi konsumen. Rekam foto/video unboxing untuk dokumentasi.",
    channelId: "tracking_alerts",
    data: {
      screen: "/unboxing",
      orderId: params.orderId,
      truckName: params.truckName,
      eventType: "delivery_completed",
    },
  });

  const existingMap = await readIdMap(UNBOXING_REMINDERS_KEY);
  if (existingMap[params.orderId]) {
    await cancelScheduledNotification(existingMap[params.orderId]);
  }

  const reminderId = await scheduleDelayedNotification({
    title: "Jangan Lupa Foto/Video Unboxing",
    body: `Beri rating & dokumentasikan kondisi barang dari armada ${params.truckName}.`,
    seconds: 45,
    channelId: "reminders_promo",
    data: {
      screen: "/unboxing",
      orderId: params.orderId,
      truckName: params.truckName,
      eventType: "unboxing_reminder",
    },
  });

  if (reminderId) {
    existingMap[params.orderId] = reminderId;
    await writeIdMap(UNBOXING_REMINDERS_KEY, existingMap);
  }
}

/**
 * Membatalkan pengingat unboxing otomatis begitu konsumen menyimpan ulasan.
 */
export async function cancelUnboxingReminder(orderId: string): Promise<boolean> {
  const map = await readIdMap(UNBOXING_REMINDERS_KEY);
  const notificationId = map[orderId];
  if (!notificationId) return false;

  const cancelled = await cancelScheduledNotification(notificationId);
  delete map[orderId];
  await writeIdMap(UNBOXING_REMINDERS_KEY, map);
  return cancelled;
}

// ============================================================================
// Log Notifikasi Lokal untuk Audit / Demo
// ============================================================================

export async function appendNotificationLog(
  entry: NotificationLogEntry
): Promise<NotificationLogEntry[]> {
  const current = await loadNotificationLogs();
  const next = [entry, ...current].slice(0, 20);
  try {
    await AsyncStorage.setItem(NOTIFICATION_LOGS_KEY, JSON.stringify(next));
  } catch {
    // Abaikan error kuota penyimpanan
  }
  return next;
}

export async function loadNotificationLogs(): Promise<NotificationLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATION_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NotificationLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function clearNotificationLogs(): Promise<void> {
  try {
    await AsyncStorage.removeItem(NOTIFICATION_LOGS_KEY);
  } catch {
    // Abaikan error
  }
}

export interface InAppPushBanner {
  id: string;
  title: string;
  body: string;
  channelId: NotificationChannelId;
  via: "remote_fcm" | "local_native" | "web_push";
  data: TrukKitaNotificationData;
}

type InAppPushListener = (banner: InAppPushBanner) => void;
const inAppPushListeners = new Set<InAppPushListener>();
const pendingReceiptResolvers = new Map<string, () => void>();

export function subscribeInAppPush(listener: InAppPushListener): () => void {
  inAppPushListeners.add(listener);
  return () => {
    inAppPushListeners.delete(listener);
  };
}

export function emitInAppPush(banner: InAppPushBanner): void {
  inAppPushListeners.forEach((fn) => {
    try {
      fn(banner);
    } catch {
      // Abaikan error listener individual
    }
  });
}

/**
 * Dipanggil oleh listener notifikasi di _layout.tsx saat notifikasi diterima
 * agar alur yang menunggu konfirmasi push jarak jauh langsung berlanjut.
 */
export function notifyPushReceipt(dispatchId?: unknown): void {
  if (typeof dispatchId !== "string" || !dispatchId) return;
  const resolver = pendingReceiptResolvers.get(dispatchId);
  if (resolver) {
    pendingReceiptResolvers.delete(dispatchId);
    resolver();
  }
}

export interface AutomatedPushResult {
  dispatched: boolean;
  via: "remote_fcm" | "local_native" | "web_push";
  token: string | null;
}

/**
 * Mengirim push notification secara otomatis tanpa perlu menyalin token ke
 * expo.dev/notifications. Pada perangkat fisik dengan Development Build, pesan
 * dikirim melalui Expo Push API (https://exp.host/--/api/v2/push/send) menuju
 * Firebase FCM v1, lalu menunggu konfirmasi diterima sebelum aksi berlanjut.
 * Pada Web / Emulator / Expo Go Android, fallback berjalan otomatis agar alur lancar.
 */
export async function triggerAutomatedRemotePush(params: {
  title: string;
  body: string;
  data?: TrukKitaNotificationData;
  channelId?: NotificationChannelId;
  userId?: string;
}): Promise<AutomatedPushResult> {
  const channelId = params.channelId ?? "orders_docs";
  const dispatchId = `dp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const payloadData: TrukKitaNotificationData = {
    ...(params.data ?? {}),
    dispatchId,
  };

  let token: string | null = null;
  try {
    token = await getCachedPushToken();
    if (!token && Platform.OS !== "web") {
      const reg = await Promise.race([
        registerForPushNotificationsAsync(params.userId),
        new Promise<PushRegistrationResult>((resolve) =>
          setTimeout(
            () =>
              resolve({
                token: null,
                permissionStatus: "timeout",
                isPhysicalDevice: true,
                isExpoGoAndroid: false,
                projectId: null,
                syncedToCloud: false,
                message: "Token registration timeout",
              }),
            2000
          )
        ),
      ]);
      token = reg.token;
    }

    if (Platform.OS === "web") {
      emitInAppPush({
        id: dispatchId,
        title: params.title,
        body: params.body,
        channelId,
        via: "web_push",
        data: payloadData,
      });

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        window.Notification.permission === "granted"
      ) {
        try {
          new window.Notification(params.title, { body: params.body });
        } catch {
          // Abaikan jika browser membatasi Notification constructor
        }
      }

      await appendNotificationLog({
        id: dispatchId,
        title: params.title,
        body: params.body,
        data: payloadData,
        source: "received",
        timestamp: new Date().toISOString(),
      });

      await new Promise((r) => setTimeout(r, 350));
      return { dispatched: true, via: "web_push", token: null };
    }

    if (token) {
      try {
        const receiptPromise = new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => {
            pendingReceiptResolvers.delete(dispatchId);
            resolve(false);
          }, 2200);
          pendingReceiptResolvers.set(dispatchId, () => {
            clearTimeout(timer);
            resolve(true);
          });
        });

        const controller =
          typeof AbortController !== "undefined" ? new AbortController() : null;
        const abortTimer = controller
          ? setTimeout(() => controller.abort(), 2200)
          : null;

        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Accept-encoding": "gzip, deflate",
            "Content-Type": "application/json",
          },
          signal: controller?.signal,
          body: JSON.stringify({
            to: token,
            title: params.title,
            body: params.body,
            sound: "default",
            channelId,
            priority: "high",
            data: payloadData,
          }),
        });
        if (abortTimer) clearTimeout(abortTimer);

        const json = (await response.json()) as {
          data?: { status?: string; id?: string };
        };

        if (response.ok && json?.data?.status === "ok") {
          const arrivedViaFcm = await receiptPromise;
          if (arrivedViaFcm) {
            emitInAppPush({
              id: dispatchId,
              title: params.title,
              body: params.body,
              channelId,
              via: "remote_fcm",
              data: payloadData,
            });
            return { dispatched: true, via: "remote_fcm", token };
          }
        } else {
          pendingReceiptResolvers.delete(dispatchId);
        }
      } catch {
        pendingReceiptResolvers.delete(dispatchId);
      }
    }

    // Fallback otomatis agar notifikasi tetap muncul seketika (0ms) jika FCM lambat / offline / Expo Go
    await sendInstantNotification({
      title: params.title,
      body: params.body,
      channelId,
      data: payloadData,
    });
  } catch {
    // Tetap lanjutkan banner in-app meskipun notifikasi OS gagal
  }

  emitInAppPush({
    id: dispatchId,
    title: params.title,
    body: params.body,
    channelId,
    via: "local_native",
    data: payloadData,
  });

  return { dispatched: true, via: "local_native", token };
}

// ============================================================================
// Resolver Perutean Deep Linking (Foreground, Background, & Cold-Start)
// ============================================================================

export function resolveNotificationRoute(
  rawData: unknown
): ResolvedNotificationTarget {
  let parsedData: unknown = rawData;
  if (typeof rawData === "string") {
    try {
      parsedData = JSON.parse(rawData);
    } catch {
      parsedData = {};
    }
  }

  const data =
    parsedData && typeof parsedData === "object"
      ? (parsedData as TrukKitaNotificationData)
      : {};

  const requestedScreen =
    typeof data.screen === "string" ? data.screen.trim() : "/";
  const normalizedPath = (
    requestedScreen.startsWith("/") ? requestedScreen : `/${requestedScreen}`
  ) as AllowedNotificationRoute;

  const pathname: AllowedNotificationRoute = ALLOWED_ROUTES.includes(
    normalizedPath
  )
    ? normalizedPath
    : "/";

  const params: Record<string, string> = {};
  if (typeof data.orderId === "string" && data.orderId.trim()) {
    params.orderId = data.orderId.trim();
  }
  if (typeof data.truckName === "string" && data.truckName.trim()) {
    params.truckName = data.truckName.trim();
  }
  if (typeof data.capacity === "string" && data.capacity.trim()) {
    params.capacity = data.capacity.trim();
  }
  if (typeof data.origin === "string" && data.origin.trim()) {
    params.origin = data.origin.trim();
  }
  if (typeof data.destination === "string" && data.destination.trim()) {
    params.destination = data.destination.trim();
  }
  if (typeof data.email === "string" && data.email.trim()) {
    params.email = data.email.trim();
  }
  if (typeof data.eventType === "string" && data.eventType.trim()) {
    params.eventType = data.eventType.trim();
  }

  return {
    pathname,
    params: Object.keys(params).length > 0 ? params : undefined,
  };
}

const ADMIN_ROUTES: AllowedNotificationRoute[] = ["/admin", "/admin-order"];
const CUSTOMER_ROUTES: AllowedNotificationRoute[] = [
  "/",
  "/detail",
  "/topup",
  "/pembayaran",
  "/pesanan",
  "/chat",
  "/rating",
  "/riwayat",
  "/riwayat-detail",
  "/rute",
  "/pemantauan",
  "/unboxing",
  "/dokumen",
];

/**
 * Memastikan rute hasil ketukan notifikasi selalu cocok dengan Stack.Protected & role aktif
 * agar tidak pernah menyebabkan error navigasi atau force close di Android/iOS.
 */
export function resolveSafeTargetForSession(
  target: ResolvedNotificationTarget,
  sessionState: {
    hasUser: boolean;
    role: "customer" | "admin";
    isActiveAccount: boolean;
    isRecoveryMode: boolean;
  }
): {
  mode: "replace" | "push";
  pathname: AllowedNotificationRoute;
  params?: Record<string, string>;
} | null {
  if (
    !sessionState.hasUser ||
    sessionState.isRecoveryMode ||
    (sessionState.role !== "admin" && !sessionState.isActiveAccount)
  ) {
    return {
      mode: "replace",
      pathname: "/auth",
      params: target.params,
    };
  }

  if (sessionState.role === "admin") {
    if (
      target.pathname === "/admin-order" &&
      target.params?.orderId
    ) {
      return {
        mode: "push",
        pathname: "/admin-order",
        params: { orderId: target.params.orderId },
      };
    }
    if (ADMIN_ROUTES.includes(target.pathname) && target.pathname === "/admin") {
      return {
        mode: "replace",
        pathname: "/admin",
      };
    }
    return {
      mode: "replace",
      pathname: "/admin",
    };
  }

  // Peran Pelanggan (customer aktif)
  const needsOrderId =
    target.pathname === "/pesanan" ||
    target.pathname === "/pembayaran" ||
    target.pathname === "/chat" ||
    target.pathname === "/rating" ||
    target.pathname === "/riwayat-detail";

  if (needsOrderId && !target.params?.orderId) {
    return {
      mode: "push",
      pathname: "/riwayat",
    };
  }

  if (CUSTOMER_ROUTES.includes(target.pathname)) {
    return {
      mode: target.pathname === "/" ? "replace" : "push",
      pathname: target.pathname,
      params: target.params,
    };
  }

  return {
    mode: "push",
    pathname: "/riwayat",
  };
}
