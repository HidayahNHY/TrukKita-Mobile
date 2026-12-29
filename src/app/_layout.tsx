import * as Notifications from "expo-notifications";
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider,
  useNavigationContainerRef,
} from "expo-router";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { PushToastBanner } from "../components/PushToastBanner";
import { AppStateProvider } from "../contexts/AppStateContext";
import { AuthProvider, useAuth } from "../contexts/AuthContext";
import {
  appendNotificationLog,
  notifyPushReceipt,
  registerForPushNotificationsAsync,
  type ResolvedNotificationTarget,
  resolveNotificationRoute,
  resolveSafeTargetForSession,
  setupAndroidNotificationChannels,
  type TrukKitaNotificationData,
} from "../services/notificationService";
import { triggerHaptic } from "../utils/haptics";

function PushAutoRegistrar() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.id) return;
    void registerForPushNotificationsAsync(user.id);
  }, [user?.id]);

  return null;
}

// Tipe tema aplikasi
type ThemeMode = "light" | "dark";

// Tipe data untuk Theme Context
type ThemeContextType = {
  themeMode: ThemeMode;
  toggleTheme: () => void;
};

// Membuat Theme Context
const ThemeContext = createContext<ThemeContextType>({
  themeMode: "light",
  toggleTheme: () => {},
});

// Hook untuk menggunakan tema di halaman lain
export const useAppTheme = () => useContext(ThemeContext);

function AppLayout() {
  const auth = useAuth();
  const [themeMode, setThemeMode] = useState<ThemeMode>("light");
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [passwordUpdateMessage, setPasswordUpdateMessage] = useState("");
  const [passwordUpdateError, setPasswordUpdateError] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const pendingTargetRef = useRef<ResolvedNotificationTarget | null>(null);
  const handledResponseIdRef = useRef<string | null>(null);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootNavRef = useNavigationContainerRef();

  const authRef = useRef(auth);
  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  const isDark = themeMode === "dark";

  const executeSafeNavigation = useCallback(
    (rawTarget: ResolvedNotificationTarget) => {
      const currentAuth = authRef.current;
      if (currentAuth.isLoading || !rootNavRef.isReady()) {
        pendingTargetRef.current = rawTarget;
        return;
      }

      const safeTarget = resolveSafeTargetForSession(rawTarget, {
        hasUser: Boolean(currentAuth.user),
        role: currentAuth.role,
        isActiveAccount: currentAuth.accountStatus === "active",
        isRecoveryMode: currentAuth.isRecoveryMode,
      });

      if (!safeTarget) return;

      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
      }

      // Tunggu Android MainActivity selesai resume sebelum mengganti screen di ScreenStack
      navTimerRef.current = setTimeout(() => {
        try {
          if (!rootNavRef.isReady()) {
            pendingTargetRef.current = rawTarget;
            return;
          }
          if (safeTarget.mode === "replace") {
            router.replace({
              pathname: safeTarget.pathname,
              params: safeTarget.params,
            });
          } else {
            router.push({
              pathname: safeTarget.pathname,
              params: safeTarget.params,
            });
          }
        } catch {
          // Hindari force close bila router stack sedang transisi
        }
      }, 260);
    },
    [rootNavRef]
  );

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  // Siapkan channel Android, tangani cold-start, & pasang listener notifikasi sekali saja
  useEffect(() => {
    if (Platform.OS === "web") {
      return;
    }

    void setupAndroidNotificationChannels();

    // Penanganan Cold-Start (aplikasi dibuka dari ketukan notifikasi saat sebelumnya mati)
    try {
      const initialResponse = Notifications.getLastNotificationResponse();
      if (
        initialResponse &&
        initialResponse.actionIdentifier ===
          Notifications.DEFAULT_ACTION_IDENTIFIER
      ) {
        const id = initialResponse.notification.request.identifier;
        if (handledResponseIdRef.current !== id) {
          handledResponseIdRef.current = id;
          const content = initialResponse.notification.request.content;
          const data = (content.data ?? {}) as TrukKitaNotificationData;
          const target = resolveNotificationRoute(data);

          void appendNotificationLog({
            id,
            title: content.title ?? "Notifikasi TrukKita",
            body: content.body ?? "",
            data,
            source: "cold_start",
            timestamp: new Date().toISOString(),
          });

          pendingTargetRef.current = target;
          try {
            Notifications.clearLastNotificationResponse();
          } catch {
            // Abaikan bila tidak didukung
          }
        }
      }
    } catch {
      // Abaikan jika platform tidak mendukung pembacaan respons terakhir
    }

    const receivedSub = Notifications.addNotificationReceivedListener(
      (notification) => {
        try {
          const content = notification.request.content;
          const data = (content.data ?? {}) as TrukKitaNotificationData;
          notifyPushReceipt(data.dispatchId);
          void triggerHaptic("light");
          void appendNotificationLog({
            id: notification.request.identifier,
            title: content.title ?? "Notifikasi TrukKita",
            body: content.body ?? "",
            data,
            source: "received",
            timestamp: new Date().toISOString(),
          });
        } catch {
          // Abaikan error handler penerimaan notifikasi
        }
      }
    );

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        try {
          const id = response.notification.request.identifier;
          if (handledResponseIdRef.current === id) return;
          handledResponseIdRef.current = id;

          const content = response.notification.request.content;
          const data = (content.data ?? {}) as TrukKitaNotificationData;
          const target = resolveNotificationRoute(data);

          void appendNotificationLog({
            id,
            title: content.title ?? "Notifikasi TrukKita",
            body: content.body ?? "",
            data,
            source: "tapped",
            timestamp: new Date().toISOString(),
          });

          executeSafeNavigation(target);
        } catch {
          // Cegah crash saat payload notifikasi ditap
        }
      }
    );

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [executeSafeNavigation]);

  // Jalankan rute tertunda segera setelah sesi pengguna selesai dipulihkan & Stack siap
  useEffect(() => {
    if (!auth.isLoading && pendingTargetRef.current) {
      const target = pendingTargetRef.current;
      pendingTargetRef.current = null;
      executeSafeNavigation(target);
    }
  }, [
    auth.isLoading,
    auth.user,
    auth.role,
    auth.accountStatus,
    auth.isRecoveryMode,
    executeSafeNavigation,
  ]);

  // Fungsi mengganti tema
  const toggleTheme = () => {
    setThemeMode((current) => (current === "light" ? "dark" : "light"));
  };

  // Warna berdasarkan tema
  const colors = {
    background: isDark ? "#121212" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#222222",
    secondary: isDark ? "#BBBBBB" : "#666666",
    border: isDark ? "#383838" : "#E5E7EB",
  };

  const handleSignOut = async () => {
    setSignOutError("");
    setIsSigningOut(true);

    try {
      await auth.signOut();
      setSettingsVisible(false);
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Gagal keluar dari akun.",
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordUpdateError("");
    setPasswordUpdateMessage("");

    if (!newPasswordInput || !confirmPasswordInput) {
      setPasswordUpdateError("Lengkapi kata sandi baru dan konfirmasinya.");
      return;
    }
    if (newPasswordInput.length < 6) {
      setPasswordUpdateError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordUpdateError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await auth.updatePassword(newPasswordInput);
      setNewPasswordInput("");
      setConfirmPasswordInput("");
      setPasswordUpdateMessage(
        "Kata sandi diperbarui! Kata sandi lama otomatis diganti di database."
      );
    } catch (error) {
      setPasswordUpdateError(
        error instanceof Error ? error.message : "Gagal mengubah kata sandi."
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  if (auth.isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color="#C62828" size="large" />
        <Text style={styles.loadingText}>Memulihkan sesi TrukKita...</Text>
      </View>
    );
  }

  return (
    <ThemeContext.Provider value={{ themeMode, toggleTheme }}>
      <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
        {/* NAVIGASI APLIKASI */}
        <Stack
          screenOptions={{
            headerStyle: {
              backgroundColor: isDark ? "#1E1E1E" : "#FFFFFF",
            },
            headerTintColor: colors.text,
            headerTitleStyle: {
              fontWeight: "bold",
            },
            headerRight: () => (
              <Pressable
                onPress={() => setSettingsVisible(true)}
                style={styles.settingsButton}
                accessibilityLabel="Buka pengaturan tema"
              >
                <Text style={styles.settingsIcon}>⚙️</Text>
              </Pressable>
            ),
          }}
        >
          <Stack.Protected
            guard={
              !auth.user ||
              auth.isRecoveryMode ||
              (auth.role !== "admin" && auth.accountStatus !== "active")
            }
          >
            <Stack.Screen
              name="auth"
              options={{ title: "Masuk TrukKita", headerShown: false }}
            />
          </Stack.Protected>

          <Stack.Protected
            guard={
              Boolean(auth.user) &&
              !auth.isRecoveryMode &&
              (auth.role === "admin" || auth.accountStatus === "active")
            }
          >
            <Stack.Screen
              name="index"
              options={{ title: "TrukKita", headerShown: true }}
            />
          </Stack.Protected>

          <Stack.Protected
            guard={
              Boolean(auth.user) &&
              !auth.isRecoveryMode &&
              auth.accountStatus === "active" &&
              auth.role === "customer"
            }
          >
            <Stack.Screen name="detail" options={{ title: "Detail Truk" }} />
            <Stack.Screen
              name="topup"
              options={{ title: "Top Up Saldo TrukKita" }}
            />
            <Stack.Screen
              name="pembayaran"
              options={{ title: "Konfirmasi Pembayaran" }}
            />
            <Stack.Screen
              name="pesanan"
              options={{ title: "Pesanan Saya" }}
            />
            <Stack.Screen
              name="chat"
              options={{ title: "Chat Driver", headerShown: false }}
            />
            <Stack.Screen
              name="rating"
              options={{ title: "Beri Rating Driver" }}
            />
            <Stack.Screen
              name="riwayat"
              options={{ title: "Riwayat Pesanan" }}
            />
            <Stack.Screen
              name="riwayat-detail"
              options={{ title: "Detail Riwayat Pesanan" }}
            />
            <Stack.Screen
              name="rute"
              options={{ title: "Pemantauan Rute Truk" }}
            />
            <Stack.Screen
              name="pemantauan"
              options={{ title: "Pemantauan GPS Realtime" }}
            />
            <Stack.Screen
              name="unboxing"
              options={{ title: "Unboxing & Review Kamera" }}
            />
            <Stack.Screen
              name="dokumen"
              options={{ title: "Upload & Baca Bukti Dokumen" }}
            />
            <Stack.Screen name="explore" options={{ title: "Jelajahi" }} />
          </Stack.Protected>

          <Stack.Protected
            guard={
              Boolean(auth.user) &&
              !auth.isRecoveryMode &&
              auth.role === "admin"
            }
          >
            <Stack.Screen
              name="admin"
              options={{ title: "Dashboard Admin TrukKita" }}
            />
            <Stack.Screen
              name="admin-order"
              options={{ title: "Konfirmasi & Pemantauan Order" }}
            />
          </Stack.Protected>
        </Stack>

        {/* MODAL PENGATURAN */}
        <Modal
          visible={settingsVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setSettingsVisible(false)}
        >
          <View style={styles.overlay}>
            <View
              style={[
                styles.settingsCard,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
              {/* HEADER PENGATURAN */}
              <View style={styles.settingsHeader}>
                <Text style={[styles.settingsTitle, { color: colors.text }]}>
                  ⚙️ Pengaturan
                </Text>

                <Pressable
                  onPress={() => setSettingsVisible(false)}
                  accessibilityLabel="Tutup pengaturan"
                >
                  <Text
                    style={[styles.closeButton, { color: colors.secondary }]}
                  >
                    ✕
                  </Text>
                </Pressable>
              </View>

              <View
                style={[styles.divider, { backgroundColor: colors.border }]}
              />

              {/* PENGATURAN TEMA */}
              <View style={styles.themeRow}>
                <View style={styles.themeInfo}>
                  <Text style={styles.themeEmoji}>{isDark ? "🌙" : "☀️"}</Text>

                  <View style={styles.themeTextContainer}>
                    <Text style={[styles.themeTitle, { color: colors.text }]}>
                      Mode {isDark ? "Gelap" : "Terang"}
                    </Text>

                    <Text
                      style={[
                        styles.themeDescription,
                        { color: colors.secondary },
                      ]}
                    >
                      {isDark
                        ? "Tampilan gelap aktif"
                        : "Tampilan terang aktif"}
                    </Text>
                  </View>
                </View>

                <Switch
                  value={isDark}
                  onValueChange={toggleTheme}
                  trackColor={{
                    false: "#D1D5DB",
                    true: "#E57373",
                  }}
                  thumbColor={isDark ? "#C62828" : "#FFFFFF"}
                  accessibilityLabel="Ganti mode terang atau gelap"
                />
              </View>

              <View style={styles.accountSection}>
                <Text style={[styles.accountText, { color: colors.secondary }]}>
                  Masuk sebagai {auth.user?.email} •{" "}
                  {auth.role === "admin"
                    ? "🛡️ Admin Operator"
                    : "👤 Pelanggan"}
                </Text>
                {auth.role === "admin" && (
                  <Pressable
                    style={[
                      styles.vaultToggleBtn,
                      { backgroundColor: "#FEF2F2", borderColor: "#C62828" },
                    ]}
                    onPress={() => {
                      setSettingsVisible(false);
                      router.push("/admin");
                    }}
                  >
                    <Text
                      style={[styles.vaultToggleText, { color: "#C62828" }]}
                    >
                      🛡️ Buka Panel Operator (Admin)
                    </Text>
                  </Pressable>
                )}
                {signOutError !== "" && (
                  <Text style={styles.signOutError}>{signOutError}</Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={isSigningOut}
                  onPress={handleSignOut}
                  style={[
                    styles.signOutButton,
                    isSigningOut && styles.disabledButton,
                  ]}
                >
                  <Text style={styles.signOutButtonText}>
                    {isSigningOut ? "Sedang keluar..." : "Keluar dari akun"}
                  </Text>
                </Pressable>

                <Pressable
                  style={styles.vaultToggleBtn}
                  onPress={() => {
                    setShowChangePassword((prev) => !prev);
                    setPasswordUpdateError("");
                    setPasswordUpdateMessage("");
                  }}
                >
                  <Text style={styles.vaultToggleText}>
                    {showChangePassword
                      ? "Tutup Ubah Kata Sandi"
                      : "🔑 Ubah / Ganti Kata Sandi"}
                  </Text>
                </Pressable>

                {showChangePassword && (
                  <View
                    style={[
                      styles.passwordBox,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={[
                        styles.passwordHint,
                        { color: colors.secondary },
                      ]}
                    >
                      Menyimpan kata sandi baru akan otomatis menghapus kata
                      sandi lama di database.
                    </Text>
                    <TextInput
                      placeholder="Kata sandi baru (min. 6 karakter)"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry
                      autoCapitalize="none"
                      value={newPasswordInput}
                      onChangeText={setNewPasswordInput}
                      style={[
                        styles.passwordInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                    />
                    <TextInput
                      placeholder="Ulangi kata sandi baru"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry
                      autoCapitalize="none"
                      value={confirmPasswordInput}
                      onChangeText={setConfirmPasswordInput}
                      style={[
                        styles.passwordInput,
                        { color: colors.text, borderColor: colors.border },
                      ]}
                    />
                    {passwordUpdateError !== "" && (
                      <Text style={styles.signOutError}>
                        {passwordUpdateError}
                      </Text>
                    )}
                    {passwordUpdateMessage !== "" && (
                      <Text style={styles.pwdSuccessText}>
                        {passwordUpdateMessage}
                      </Text>
                    )}
                    <Pressable
                      style={[
                        styles.savePwdButton,
                        isUpdatingPassword && styles.disabledButton,
                      ]}
                      onPress={() => void handleChangePassword()}
                      disabled={isUpdatingPassword}
                    >
                      <Text style={styles.savePwdButtonText}>
                        {isUpdatingPassword
                          ? "Menyimpan..."
                          : "Simpan Kata Sandi Baru"}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* TOMBOL SELESAI */}
              <Pressable
                style={styles.doneButton}
                onPress={() => setSettingsVisible(false)}
              >
                <Text style={styles.doneButtonText}>Selesai</Text>
              </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
        <PushToastBanner onNavigate={executeSafeNavigation} />
      </ThemeProvider>
    </ThemeContext.Provider>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <AppStateProvider>
        <PushAutoRegistrar />
        <AppLayout />
      </AppStateProvider>
    </AuthProvider>
  );
}

// STYLE
const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: { color: "#64748B", fontSize: 14 },
  settingsButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  settingsIcon: {
    fontSize: 22,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  settingsCard: {
    width: "100%",
    maxWidth: 380,
    maxHeight: "88%",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    elevation: 8,
  },
  settingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  settingsTitle: {
    fontSize: 20,
    fontWeight: "bold",
  },
  closeButton: {
    fontSize: 22,
    paddingHorizontal: 4,
  },
  divider: {
    height: 1,
    marginVertical: 18,
  },
  themeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  themeInfo: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  themeEmoji: {
    fontSize: 28,
    marginRight: 12,
  },
  themeTextContainer: {
    flex: 1,
  },
  accountSection: {
    borderTopColor: "#E5E7EB",
    borderTopWidth: 1,
    marginTop: 18,
    paddingTop: 16,
  },
  accountText: { fontSize: 12, marginBottom: 10 },
  signOutError: { color: "#B91C1C", fontSize: 12, marginBottom: 10 },
  signOutButton: {
    alignItems: "center",
    borderColor: "#C62828",
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 11,
  },
  disabledButton: { opacity: 0.55 },
  signOutButtonText: { color: "#C62828", fontSize: 14, fontWeight: "700" },
  vaultToggleBtn: {
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#334155",
    alignItems: "center",
  },
  vaultToggleText: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "600",
  },
  passwordBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
    gap: 8,
  },
  passwordHint: { fontSize: 11, lineHeight: 16 },
  passwordInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  pwdSuccessText: { color: "#15803D", fontSize: 12, fontWeight: "600" },
  savePwdButton: {
    backgroundColor: "#1E293B",
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  savePwdButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  themeTitle: {
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 4,
  },
  themeDescription: {
    fontSize: 12,
  },
  doneButton: {
    backgroundColor: "#C62828",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 24,
  },
  doneButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "bold",
  },
});
