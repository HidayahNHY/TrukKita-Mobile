import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useAppTheme } from "./_layout";
import { useAuth } from "../contexts/AuthContext";
import {
  cancelDailyReminder,
  cancelScheduledNotification,
  clearAllScheduledAndActiveNotifications,
  clearNotificationLogs,
  getCachedPushToken,
  getDailyReminderConfig,
  getScheduledNotificationsCount,
  isRunningInExpoGoAndroid,
  loadNotificationLogs,
  type NotificationLogEntry,
  registerForPushNotificationsAsync,
  scheduleDailyReminder,
  scheduleDelayedNotification,
  sendInstantNotification,
} from "../services/notificationService";
import { triggerHaptic } from "../utils/haptics";

const SAMPLE_REMOTE_PAYLOAD = `{
  "to": "ExponentPushToken[ISI_TOKEN_PERANGKAT]",
  "title": "Surat Jalan Diverifikasi Penjual",
  "body": "Bukti pengiriman armada Fuso Anda telah diverifikasi.",
  "sound": "default",
  "channelId": "orders_docs",
  "data": {
    "screen": "/dokumen",
    "truckName": "Fuso"
  }
}`;

export default function NotifikasiScreen() {
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  const [pushToken, setPushToken] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState("Belum diperiksa");
  const [registering, setRegistering] = useState(false);
  const [syncedToCloud, setSyncedToCloud] = useState(false);

  const [lastScheduledId, setLastScheduledId] = useState<string | null>(null);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [dailyEnabled, setDailyEnabled] = useState(false);
  const [dailyTimeLabel, setDailyTimeLabel] = useState("08:00");

  const [logs, setLogs] = useState<NotificationLogEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    null;
  const expoGoAndroid = isRunningInExpoGoAndroid();
  const isPhysical = Platform.OS !== "web" && Device.isDevice;

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#262626" : "#F1F5F9",
    primary: "#C62828",
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      getCachedPushToken(),
      getDailyReminderConfig(),
      getScheduledNotificationsCount(),
      loadNotificationLogs(),
    ])
      .then(([cachedToken, dailyCfg, count, savedLogs]) => {
        if (!active) return;
        if (cachedToken) setPushToken(cachedToken);
        if (dailyCfg) {
          setDailyEnabled(true);
          const hh = String(dailyCfg.hour).padStart(2, "0");
          const mm = String(dailyCfg.minute).padStart(2, "0");
          setDailyTimeLabel(`${hh}:${mm}`);
        }
        setScheduledCount(count);
        setLogs(savedLogs);
      })
      .catch(() => {
        // Biarkan state default bila pembacaan cache gagal
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshStats = async () => {
    const [count, savedLogs] = await Promise.all([
      getScheduledNotificationsCount(),
      loadNotificationLogs(),
    ]);
    setScheduledCount(count);
    setLogs(savedLogs);
  };

  const handleRegisterToken = async () => {
    setErrorMsg(null);
    setNotice(null);
    setRegistering(true);
    try {
      const result = await registerForPushNotificationsAsync(auth.user?.id);
      setPermissionStatus(result.permissionStatus);
      setSyncedToCloud(result.syncedToCloud);
      if (result.token) {
        setPushToken(result.token);
        await triggerHaptic("success");
        setNotice(result.message);
      } else {
        setErrorMsg(result.message);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mendaftarkan token push."
      );
    } finally {
      setRegistering(false);
    }
  };

  const handleCopyToken = async () => {
    if (!pushToken) return;
    await Clipboard.setStringAsync(pushToken);
    await triggerHaptic("light");
    setNotice("ExponentPushToken berhasil disalin ke clipboard.");
    setErrorMsg(null);
  };

  const handleCopySamplePayload = async () => {
    const payload = pushToken
      ? SAMPLE_REMOTE_PAYLOAD.replace(
          "ExponentPushToken[ISI_TOKEN_PERANGKAT]",
          pushToken
        )
      : SAMPLE_REMOTE_PAYLOAD;
    await Clipboard.setStringAsync(payload);
    await triggerHaptic("light");
    setNotice("Contoh payload JSON berhasil disalin ke clipboard.");
  };

  const handleSendInstantTest = async (
    channel: "tracking_alerts" | "orders_docs"
  ) => {
    setErrorMsg(null);
    setNotice(null);
    if (Platform.OS === "web") {
      setErrorMsg(
        "Pengujian banner notifikasi lokal tersedia di Android/iOS (Expo Go atau Development Build)."
      );
      return;
    }

    const id =
      channel === "tracking_alerts"
        ? await sendInstantNotification({
            title: "Armada Fuso Hampir Tiba (< 1 km)!",
            body: "Siapkan akses parkir & tenaga bongkar muat. Ketuk untuk membuka peta GPS.",
            channelId: "tracking_alerts",
            data: {
              screen: "/pemantauan",
              truckName: "Fuso",
              eventType: "truck_nearby_test",
            },
          })
        : await sendInstantNotification({
            title: "Status Pesanan TrukKita Diperbarui",
            body: "Surat Jalan / DO pesanan Anda siap ditinjau. Ketuk untuk membuka bukti dokumen.",
            channelId: "orders_docs",
            data: {
              screen: "/dokumen",
              truckName: "Fuso",
              eventType: "doc_verified_test",
            },
          });

    if (id) {
      await triggerHaptic("success");
      setNotice(
        `Notifikasi instan dikirim melalui channel "${channel}" (ID: ${id.slice(0, 12)}...).`
      );
    } else {
      setErrorMsg(
        "Tidak dapat mengirim notifikasi. Pastikan izin notifikasi perangkat diaktifkan."
      );
    }
    await refreshStats();
  };

  const handleScheduleTest = async (seconds: number) => {
    setErrorMsg(null);
    setNotice(null);
    if (Platform.OS === "web") {
      setErrorMsg(
        "Penjadwalan notifikasi lokal tersedia di Android/iOS (Expo Go atau Development Build)."
      );
      return;
    }

    const id = await scheduleDelayedNotification({
      title: `Pengingat Unboxing TrukKita (${seconds} dtk)`,
      body: "Material telah diterima. Ketuk untuk foto/video unboxing & beri penilaian armada.",
      seconds,
      channelId: "reminders_promo",
      data: {
        screen: "/unboxing",
        truckName: "Fuso",
        eventType: "scheduled_unboxing_test",
      },
    });

    if (id) {
      setLastScheduledId(id);
      await triggerHaptic("medium");
      setNotice(
        `Notifikasi dijadwalkan dalam ${seconds} detik. ID: ${id}`
      );
    } else {
      setErrorMsg("Gagal menjadwalkan notifikasi. Periksa izin notifikasi OS.");
    }
    await refreshStats();
  };

  const handleCancelLastScheduled = async () => {
    if (!lastScheduledId) return;
    setErrorMsg(null);
    const ok = await cancelScheduledNotification(lastScheduledId);
    if (ok) {
      setNotice(`Pengingat terjadwal dibatalkan (ID: ${lastScheduledId}).`);
      setLastScheduledId(null);
      await triggerHaptic("warning");
    } else {
      setErrorMsg("Pengingat sudah terpicu atau tidak ditemukan.");
    }
    await refreshStats();
  };

  const handleToggleDailyReminder = async (nextValue: boolean) => {
    setErrorMsg(null);
    setNotice(null);
    if (Platform.OS === "web") {
      setErrorMsg("Pengingat harian hanya aktif pada perangkat Android/iOS.");
      return;
    }

    if (nextValue) {
      const id = await scheduleDailyReminder({
        hour: 8,
        minute: 0,
      });
      if (id) {
        setDailyEnabled(true);
        setDailyTimeLabel("08:00");
        await triggerHaptic("success");
        setNotice(
          "Pengingat jadwal pengiriman harian diaktifkan setiap pukul 08:00."
        );
      } else {
        setErrorMsg("Gagal mengaktifkan pengingat harian. Periksa izin OS.");
      }
    } else {
      await cancelDailyReminder();
      setDailyEnabled(false);
      await triggerHaptic("light");
      setNotice("Pengingat jadwal harian dinonaktifkan.");
    }
    await refreshStats();
  };

  const handleClearAll = async () => {
    await clearAllScheduledAndActiveNotifications();
    setLastScheduledId(null);
    setDailyEnabled(false);
    await triggerHaptic("warning");
    setNotice("Semua jadwal notifikasi & banner di tray telah dibersihkan.");
    await refreshStats();
  };

  const handleClearLogs = async () => {
    await clearNotificationLogs();
    setLogs([]);
    await triggerHaptic("light");
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* HEADER */}
      <View style={styles.header}>
        <Text style={styles.headerEyebrow}>MODUL 6 • EXPO NOTIFICATIONS</Text>
        <Text style={styles.headerTitle}>🔔 Pusat Notifikasi & Push Token</Text>
        <Text style={styles.headerSubtitle}>
          Kelola izin, saluran notifikasi Android, pengingat jadwal pengiriman,
          serta pendaftaran ExponentPushToken untuk TrukKita-Mobile.
        </Text>
      </View>

      {/* STATUS PERANGKAT & TOKEN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          1. Status Perangkat & ExponentPushToken
        </Text>

        <View style={styles.infoGrid}>
          <View style={[styles.infoBox, { backgroundColor: colors.soft }]}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>
              Platform
            </Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>
              {Platform.OS.toUpperCase()}
            </Text>
          </View>
          <View style={[styles.infoBox, { backgroundColor: colors.soft }]}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>
              Perangkat Fisik
            </Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>
              {isPhysical ? "Ya" : "Tidak"}
            </Text>
          </View>
          <View style={[styles.infoBox, { backgroundColor: colors.soft }]}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>
              Izin OS
            </Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>
              {permissionStatus}
            </Text>
          </View>
          <View style={[styles.infoBox, { backgroundColor: colors.soft }]}>
            <Text style={[styles.infoLabel, { color: colors.secondary }]}>
              EAS Project ID
            </Text>
            <Text style={[styles.infoValue, { color: colors.text }]}>
              {projectId ? "Terisi" : "Belum diset"}
            </Text>
          </View>
        </View>

        {expoGoAndroid && (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>Info Expo Go Android (SDK 58)</Text>
            <Text style={styles.warnText}>
              Notifikasi lokal & terjadwal berjalan penuh di Expo Go. Untuk
              mengambil ExponentPushToken & menerima Remote Push Android (FCM
              v1), gunakan EAS Development Build + Firebase google-services.json.
            </Text>
          </View>
        )}

        <View
          style={[
            styles.tokenBox,
            { backgroundColor: colors.soft, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.tokenLabel, { color: colors.secondary }]}>
            ExponentPushToken {syncedToCloud ? "• Tersinkron Cloud" : ""}
          </Text>
          <Text
            style={[styles.tokenValue, { color: colors.text }]}
            selectable
          >
            {pushToken ?? "Belum ada token terdaftar."}
          </Text>
        </View>

        <View style={styles.btnRow}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.primaryBtn,
              { flex: 1, opacity: registering ? 0.65 : 1 },
            ]}
            onPress={() => void handleRegisterToken()}
            disabled={registering}
          >
            {registering ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                Daftarkan Izin & Token
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.secondaryBtn,
              { borderColor: colors.border, opacity: pushToken ? 1 : 0.45 },
            ]}
            onPress={() => void handleCopyToken()}
            disabled={!pushToken}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
              Salin Token
            </Text>
          </Pressable>
        </View>

        {notice && (
          <View style={styles.successBox}>
            <Text style={styles.successText}>✓ {notice}</Text>
          </View>
        )}
        {errorMsg && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
          </View>
        )}
      </View>

      {/* UJI NOTIFIKASI LOKAL & TERJADWAL */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            2. Notifikasi Lokal & Terjadwal
          </Text>
          <Text style={[styles.countBadge, { color: colors.primary }]}>
            {scheduledCount} aktif
          </Text>
        </View>
        <Text style={[styles.helperText, { color: colors.secondary }]}>
          Uji 3 channel Android (tracking_alerts MAX, orders_docs HIGH, dan
          reminders_promo DEFAULT) beserta deep linking ke layar terkait.
        </Text>

        <View style={styles.btnColumn}>
          <Pressable
            accessibilityRole="button"
            style={[styles.actionBtn, { backgroundColor: "#1E293B" }]}
            onPress={() => void handleSendInstantTest("tracking_alerts")}
          >
            <Text style={styles.actionBtnText}>
              🚚 Uji Instan: Truk &lt; 1 km (Buka Peta GPS)
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[styles.actionBtn, { backgroundColor: "#047857" }]}
            onPress={() => void handleSendInstantTest("orders_docs")}
          >
            <Text style={styles.actionBtnText}>
              📄 Uji Instan: Verifikasi Dokumen (Buka Bukti)
            </Text>
          </Pressable>

          <View style={styles.btnRow}>
            <Pressable
              accessibilityRole="button"
              style={[
                styles.actionBtn,
                { flex: 1, backgroundColor: "#D97706" },
              ]}
              onPress={() => void handleScheduleTest(10)}
            >
              <Text style={styles.actionBtnText}>⏱ Jadwalkan 10 dtk</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={[
                styles.actionBtn,
                { flex: 1, backgroundColor: "#B45309" },
              ]}
              onPress={() => void handleScheduleTest(30)}
            >
              <Text style={styles.actionBtnText}>⏱ Jadwalkan 30 dtk</Text>
            </Pressable>
          </View>
        </View>

        {lastScheduledId && (
          <View style={[styles.scheduledBox, { backgroundColor: colors.soft }]}>
            <Text style={[styles.scheduledText, { color: colors.text }]}>
              ID Terjadwal Terakhir: {lastScheduledId}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={styles.cancelOneBtn}
              onPress={() => void handleCancelLastScheduled()}
            >
              <Text style={styles.cancelOneText}>Batalkan Pengingat Ini</Text>
            </Pressable>
          </View>
        )}

        <View
          style={[
            styles.dailyRow,
            { borderTopColor: colors.border },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.dailyTitle, { color: colors.text }]}>
              Pengingat Jadwal Harian ({dailyTimeLabel})
            </Text>
            <Text style={[styles.helperText, { color: colors.secondary }]}>
              Trigger DAILY berulang setiap pagi untuk cek jadwal armada.
            </Text>
          </View>
          <Switch
            value={dailyEnabled}
            onValueChange={(val) => void handleToggleDailyReminder(val)}
            trackColor={{ false: "#CBD5E1", true: "#FCA5A5" }}
            thumbColor={dailyEnabled ? "#C62828" : "#FFFFFF"}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          style={[styles.clearAllBtn, { borderColor: "#DC2626" }]}
          onPress={() => void handleClearAll()}
        >
          <Text style={styles.clearAllText}>
            Bersihkan Semua Jadwal & Tray Notifikasi
          </Text>
        </Pressable>
      </View>

      {/* PANDUAN PAYLOAD REMOTE PUSH */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          3. Contoh Payload Remote Push (HTTP API)
        </Text>
        <Text style={[styles.helperText, { color: colors.secondary }]}>
          Gunakan di https://expo.dev/notifications atau POST ke
          https://exp.host/--/api/v2/push/send saat menguji dengan Development
          Build:
        </Text>
        <View style={styles.codeBox}>
          <Text style={styles.codeText}>{SAMPLE_REMOTE_PAYLOAD}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          style={[styles.secondaryBtn, { borderColor: colors.border, marginTop: 10 }]}
          onPress={() => void handleCopySamplePayload()}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
            Salin Contoh Payload JSON
          </Text>
        </Pressable>
      </View>

      {/* LOG NOTIFIKASI & PAYLOAD */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            4. Riwayat Payload Notifikasi
          </Text>
          {logs.length > 0 && (
            <Pressable onPress={() => void handleClearLogs()}>
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                Hapus Log
              </Text>
            </Pressable>
          )}
        </View>

        {logs.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.secondary }]}>
            Belum ada notifikasi yang diterima atau diketuk.
          </Text>
        ) : (
          logs.map((entry, idx) => (
            <View
              key={`${entry.id}-${idx}`}
              style={[
                styles.logItem,
                { backgroundColor: colors.soft, borderColor: colors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.logTitle, { color: colors.text }]}>
                  {entry.title}
                </Text>
                <Text style={styles.logBadge}>{entry.source}</Text>
              </View>
              <Text style={[styles.logBody, { color: colors.secondary }]}>
                {entry.body}
              </Text>
              <Text style={[styles.logMeta, { color: colors.secondary }]}>
                data: {JSON.stringify(entry.data)}
              </Text>
              <Text style={[styles.logTime, { color: colors.secondary }]}>
                {new Date(entry.timestamp).toLocaleString("id-ID", {
                  dateStyle: "short",
                  timeStyle: "medium",
                })}
              </Text>
            </View>
          ))
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        style={[styles.backBtn, { borderColor: colors.border }]}
        onPress={() => router.replace("/")}
      >
        <Text style={[styles.backBtnText, { color: colors.text }]}>
          ← Kembali ke Beranda
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 32 },
  header: {
    backgroundColor: "#1E293B",
    padding: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerEyebrow: {
    color: "#FCA5A5",
    fontSize: 10,
    fontWeight: "bold",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },
  headerSubtitle: {
    color: "#CBD5E1",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 15, fontWeight: "bold" },
  helperText: { fontSize: 12, lineHeight: 17, marginTop: 4 },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  infoBox: {
    width: "48%",
    padding: 10,
    borderRadius: 10,
  },
  infoLabel: { fontSize: 10 },
  infoValue: { fontSize: 13, fontWeight: "bold", marginTop: 2 },
  warnBox: {
    marginTop: 12,
    backgroundColor: "#FEF3C7",
    borderRadius: 10,
    padding: 10,
  },
  warnTitle: { color: "#92400E", fontSize: 12, fontWeight: "bold" },
  warnText: { color: "#92400E", fontSize: 11, lineHeight: 16, marginTop: 3 },
  tokenBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  tokenLabel: { fontSize: 11, fontWeight: "600", marginBottom: 4 },
  tokenValue: { fontSize: 12, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  btnColumn: { gap: 8, marginTop: 12 },
  primaryBtn: {
    backgroundColor: "#C62828",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  secondaryBtn: {
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { fontSize: 13, fontWeight: "bold" },
  actionBtn: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  successBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
  },
  successText: { color: "#166534", fontSize: 12, fontWeight: "600" },
  errorBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FEE2E2",
  },
  errorText: { color: "#991B1B", fontSize: 12, fontWeight: "600" },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  countBadge: { fontSize: 12, fontWeight: "bold" },
  scheduledBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    gap: 8,
  },
  scheduledText: { fontSize: 11, fontWeight: "600" },
  cancelOneBtn: {
    backgroundColor: "#FEE2E2",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  cancelOneText: { color: "#B91C1C", fontSize: 12, fontWeight: "bold" },
  dailyRow: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dailyTitle: { fontSize: 13, fontWeight: "bold" },
  clearAllBtn: {
    marginTop: 12,
    borderWidth: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  clearAllText: { color: "#DC2626", fontSize: 12, fontWeight: "bold" },
  codeBox: {
    marginTop: 10,
    backgroundColor: "#0F172A",
    padding: 12,
    borderRadius: 10,
  },
  codeText: {
    color: "#E2E8F0",
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  emptyText: { fontSize: 12, marginTop: 10 },
  logItem: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  logTitle: { fontSize: 12, fontWeight: "bold", flex: 1 },
  logBadge: {
    backgroundColor: "#FEE2E2",
    color: "#991B1B",
    fontSize: 10,
    fontWeight: "bold",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  logBody: { fontSize: 12, marginTop: 3 },
  logMeta: { fontSize: 10, marginTop: 4 },
  logTime: { fontSize: 10, marginTop: 3 },
  backBtn: {
    marginHorizontal: 16,
    marginTop: 16,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  backBtnText: { fontSize: 13, fontWeight: "bold" },
});
