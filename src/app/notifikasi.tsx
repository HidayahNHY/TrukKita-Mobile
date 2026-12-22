import { useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { useAuth } from "../contexts/AuthContext";
import { useAppTheme } from "./_layout";

import {
    cancelScheduledNotifications,
    getScheduledNotifications,
    registerPushToken,
    requestNotificationPermission,
    scheduleOrderNotification,
    sendImmediateNotification,
} from "../services/notificationService";

export default function NotificationScreen() {
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  const [isLoading, setIsLoading] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState("Belum diperiksa");
  const [scheduledCount, setScheduledCount] = useState(0);
  const [pushToken, setPushToken] = useState("");
  const [message, setMessage] = useState("");

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#222222",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    primary: "#C62828",
    soft: isDark ? "#2A2020" : "#FCE8E8",
  };

  const showMessage = (text: string) => {
    setMessage(text);
  };

  const handlePermission = async () => {
    setIsLoading(true);
    showMessage("");

    try {
      const result = await requestNotificationPermission();

      setPermissionStatus(result.granted ? "Diizinkan" : "Tidak diizinkan");

      showMessage(
        result.granted
          ? "Izin notifikasi berhasil diberikan."
          : "Izin notifikasi belum diberikan.",
      );
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "Gagal meminta izin.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleImmediateNotification = async () => {
    setIsLoading(true);
    showMessage("");

    try {
      await sendImmediateNotification();
      showMessage("Notifikasi lokal berhasil dikirim.");
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "Gagal mengirim notifikasi.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleScheduledNotification = async () => {
    setIsLoading(true);
    showMessage("");

    try {
      await scheduleOrderNotification(10);

      const notifications = await getScheduledNotifications();
      setScheduledCount(notifications.length);

      showMessage(
        "Pengingat berhasil dijadwalkan. Notifikasi akan muncul dalam 10 detik.",
      );
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : "Gagal menjadwalkan notifikasi.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelScheduled = async () => {
    setIsLoading(true);
    showMessage("");

    try {
      await cancelScheduledNotifications();
      setScheduledCount(0);
      showMessage("Semua notifikasi terjadwal berhasil dibatalkan.");
    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : "Gagal membatalkan notifikasi.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterToken = async () => {
    if (!auth.user?.id) {
      Alert.alert("Login diperlukan", "Silakan masuk terlebih dahulu.");
      return;
    }

    setIsLoading(true);
    showMessage("");

    try {
      const token = await registerPushToken(auth.user.id);
      setPushToken(token);
      showMessage("Token push berhasil didaftarkan ke Supabase.");
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "Pendaftaran token gagal.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const refreshScheduledCount = async () => {
    try {
      const notifications = await getScheduledNotifications();
      setScheduledCount(notifications.length);
      showMessage(`Terdapat ${notifications.length} notifikasi terjadwal.`);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "Gagal memeriksa jadwal.",
      );
    }
  };

  const Button = ({
    title,
    onPress,
    secondary = false,
  }: {
    title: string;
    onPress: () => void;
    secondary?: boolean;
  }) => (
    <Pressable
      disabled={isLoading}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: secondary ? colors.soft : colors.primary,
          borderColor: colors.border,
        },
        isLoading && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          { color: secondary ? colors.primary : "#FFFFFF" },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View
        style={[
          styles.headerCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.title, { color: colors.text }]}>
          Pusat Notifikasi TrukKita
        </Text>

        <Text style={[styles.description, { color: colors.secondary }]}>
          Demonstrasi pemberitahuan lokal, notifikasi terjadwal, pendaftaran
          token push, dan pengujian notifikasi.
        </Text>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          1. Izin Notifikasi Lokal
        </Text>

        <Text style={[styles.info, { color: colors.secondary }]}>
          Status izin: {permissionStatus}
        </Text>

        <Button title="Minta Izin Notifikasi" onPress={handlePermission} />

        <Button
          title="Kirim Notifikasi Sekarang"
          onPress={handleImmediateNotification}
          secondary
        />
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          2. Notifikasi Terjadwal
        </Text>

        <Text style={[styles.info, { color: colors.secondary }]}>
          Pengingat akan muncul 10 detik setelah dijadwalkan.
        </Text>

        <Button
          title="Jadwalkan Pengingat 10 Detik"
          onPress={handleScheduledNotification}
        />

        <Button
          title="Periksa Jadwal Notifikasi"
          onPress={refreshScheduledCount}
          secondary
        />

        <Text style={[styles.info, { color: colors.secondary }]}>
          Jumlah notifikasi terjadwal: {scheduledCount}
        </Text>

        <Button
          title="Batalkan Semua Jadwal"
          onPress={handleCancelScheduled}
          secondary
        />
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          3. Pendaftaran Token Push
        </Text>

        <Text style={[styles.info, { color: colors.secondary }]}>
          Mendaftarkan Expo Push Token perangkat ke database Supabase.
        </Text>

        <Button title="Daftarkan Token Push" onPress={handleRegisterToken} />

        {pushToken !== "" && (
          <Text selectable style={[styles.token, { color: colors.text }]}>
            Token: {pushToken}
          </Text>
        )}
      </View>

      {message !== "" && (
        <View
          style={[
            styles.messageBox,
            { backgroundColor: colors.soft, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.messageText, { color: colors.text }]}>
            {message}
          </Text>
        </View>
      )}

      {isLoading && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} size="small" />
          <Text style={{ color: colors.secondary }}>Memproses...</Text>
        </View>
      )}

      <Text style={[styles.footer, { color: colors.secondary }]}>
        TrukKita Mobile - Modul 6 Pemberitahuan
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  headerCard: {
    padding: 20,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  title: {
    fontSize: 21,
    fontWeight: "bold",
    marginBottom: 8,
  },
  description: {
    fontSize: 13,
    lineHeight: 21,
  },
  card: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 10,
  },
  info: {
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  button: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    marginBottom: 10,
  },
  buttonText: {
    fontSize: 13,
    fontWeight: "bold",
  },
  disabled: {
    opacity: 0.5,
  },
  messageBox: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 20,
  },
  token: {
    fontSize: 11,
    marginTop: 10,
    lineHeight: 17,
  },
  loading: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    padding: 12,
  },
  footer: {
    fontSize: 11,
    textAlign: "center",
    marginTop: 10,
  },
});
