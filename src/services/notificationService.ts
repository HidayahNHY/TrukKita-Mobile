import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// EAS Project ID TrukKita-Mobile.
const EAS_PROJECT_ID = "c66e746a-e2a8-4f5f-ab43-6a00418b5f02";

// Konfigurasi tampilan notifikasi ketika aplikasi sedang terbuka.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const LOCAL_TOKEN_KEY = "@trukkita_push_token";

// Membuat channel notifikasi Android.
export async function configureNotificationChannel() {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync("trukkita-orders", {
    name: "Notifikasi Pesanan TrukKita",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#C62828",
    sound: "default",
  });
}

// Meminta izin notifikasi.
export async function requestNotificationPermission() {
  await configureNotificationChannel();

  const current = await Notifications.getPermissionsAsync();

  if (current.granted) {
    return { granted: true, status: current.status };
  }

  const requested = await Notifications.requestPermissionsAsync();

  return {
    granted: requested.granted,
    status: requested.status,
  };
}

// Mengirim notifikasi lokal secara langsung.
export async function sendImmediateNotification() {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: "TrukKita - Pesanan",
      body: "Notifikasi lokal berhasil dijalankan!",
      sound: "default",
      data: { screen: "riwayat" },
    },
    trigger: null,
  });
}

// Menjadwalkan notifikasi lokal.
export async function scheduleOrderNotification(seconds: number) {
  if (seconds < 1) {
    throw new Error("Waktu pengingat minimal 1 detik.");
  }

  return Notifications.scheduleNotificationAsync({
    content: {
      title: "TrukKita - Pengingat Pesanan",
      body: "Jangan lupa periksa perkembangan pesanan truk Anda.",
      sound: "default",
      data: { screen: "riwayat" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      repeats: false,
      channelId: "trukkita-orders",
    },
  });
}

// Mengambil daftar notifikasi terjadwal.
export async function getScheduledNotifications() {
  return Notifications.getAllScheduledNotificationsAsync();
}

// Membatalkan seluruh notifikasi terjadwal.
export async function cancelScheduledNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

// Mendaftarkan Expo Push Token perangkat.
export async function registerPushToken(userId: string) {
  if (!Device.isDevice) {
    throw new Error(
      "Pendaftaran push notification memerlukan perangkat fisik.",
    );
  }

  if (!supabase) {
    throw new Error(
      "Supabase belum dikonfigurasi. Token belum dapat disimpan ke cloud.",
    );
  }

  const permission = await requestNotificationPermission();

  if (!permission.granted) {
    throw new Error("Izin notifikasi belum diberikan.");
  }

  // Mengambil Project ID dari konfigurasi Expo,
  // dengan fallback ke Project ID EAS TrukKita.
  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId ??
    EAS_PROJECT_ID;

  if (!projectId) {
    throw new Error(
      "EAS Project ID belum tersedia. Konfigurasikan proyek EAS terlebih dahulu.",
    );
  }

  // Mengambil Expo Push Token.
  const tokenResponse = await Notifications.getExpoPushTokenAsync({
    projectId,
  });

  const token = tokenResponse.data;

  // Menyimpan token ke Supabase.
  const { error } = await supabase.from("push_tokens").upsert(
    {
      user_id: userId,
      expo_push_token: token,
      device_type: Platform.OS,
      updated_at: new Date().toISOString(),
    },
    {
      onConflict: "user_id,expo_push_token",
    },
  );

  if (error) {
    throw new Error(`Gagal menyimpan token push: ${error.message}`);
  }

  // Menyimpan token secara lokal.
  await AsyncStorage.setItem(LOCAL_TOKEN_KEY, token);

  return token;
}

// Membaca token yang pernah tersimpan secara lokal.
export async function getSavedPushToken() {
  return AsyncStorage.getItem(LOCAL_TOKEN_KEY);
}
