import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "../contexts/AuthContext";
import { type AccountApprovalStatus } from "../services/adminControlService";

type AuthMode = "signIn" | "signUp" | "forgot";

export default function AuthScreen() {
  const params = useLocalSearchParams<{
    email?: string;
    eventType?: string;
  }>();
  const {
    isConfigured,
    isRecoveryMode,
    initializationError,
    user,
    accountStatus,
    pendingApprovalEmail,
    refreshPendingAccountStatus,
    acceptAccountApproval,
    clearPendingApproval,
    signIn,
    signUp,
    requestPasswordReset,
    verifyRecoveryToken,
    updatePassword,
    cancelRecoveryMode,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>("signIn");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(
    () => (typeof params.email === "string" ? params.email : "")
  );
  const [password, setPassword] = useState("");
  const [polledStatus, setPolledStatus] =
    useState<AccountApprovalStatus | null>(null);

  // Reset Password & OTP
  const [otpToken, setOtpToken] = useState("");
  const [showOtpStep, setShowOtpStep] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  const isSignUp = mode === "signUp";
  const isForgot = mode === "forgot";

  const clearFeedback = () => {
    setErrorMessage("");
    setNotice("");
  };

  const handleSaveNewPassword = async () => {
    clearFeedback();

    if (!newPassword || !confirmNewPassword) {
      setErrorMessage("Masukkan kata sandi baru dan konfirmasinya.");
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage("Kata sandi baru harus terdiri dari minimal 6 karakter.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setErrorMessage("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      await updatePassword(newPassword);
      setNewPassword("");
      setConfirmNewPassword("");
      setPassword("");
      setNotice(
        "Kata sandi berhasil diperbarui! Kata sandi lama telah diganti di database.",
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Gagal memperbarui kata sandi. Silakan coba lagi.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    clearFeedback();
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !otpToken.trim()) {
      setErrorMessage("Isi email dan kode verifikasi dari email Anda.");
      return;
    }

    setIsSubmitting(true);
    try {
      await verifyRecoveryToken(normalizedEmail, otpToken);
      setOtpToken("");
      setNotice("Kode valid! Silakan buat kata sandi baru Anda.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Kode verifikasi tidak valid atau kedaluwarsa.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const activePendingEmail =
    pendingApprovalEmail ||
    (typeof params.email === "string" && params.email.trim()
      ? params.email.trim()
      : null);

  const effectiveApprovalStatus: AccountApprovalStatus =
    polledStatus ?? accountStatus;

  // Polling status persetujuan Admin otomatis setiap 3 detik saat menunggu aktivasi akun baru
  useEffect(() => {
    if (!activePendingEmail) return;
    let active = true;

    const checkNow = async () => {
      const next = await refreshPendingAccountStatus(activePendingEmail);
      if (active) setPolledStatus(next);
    };

    void checkNow();
    const timer = setInterval(() => {
      void checkNow();
    }, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [activePendingEmail, refreshPendingAccountStatus]);

  const handleUserAgreeActivation = async () => {
    if (!activePendingEmail) return;
    clearFeedback();
    setIsSubmitting(true);
    try {
      const ok = await acceptAccountApproval(activePendingEmail);
      if (ok) {
        setPolledStatus(null);
        setMode("signIn");
        setEmail(activePendingEmail);
        setPassword("");
        setNotice(
          "Konfirmasi Admin telah Anda setujui! Sekarang silakan masuk menggunakan email & password yang sudah Anda daftarkan."
        );
      } else {
        setErrorMessage(
          "Gagal mengaktifkan akun. Pastikan Admin sudah menyetujui akun Anda."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const submit = async () => {
    clearFeedback();

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setErrorMessage("Masukkan email terlebih dahulu.");
      return;
    }

    if (isForgot) {
      setIsSubmitting(true);
      try {
        await requestPasswordReset(normalizedEmail);
        setShowOtpStep(true);
        setNotice(
          "Tautan / kode reset kata sandi telah dikirim ke email Anda. Klik tautan di email atau masukkan kode verifikasi di bawah.",
        );
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Gagal mengirim email reset kata sandi.",
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!password || (isSignUp && !fullName.trim())) {
      setErrorMessage("Lengkapi semua kolom terlebih dahulu.");
      return;
    }

    if (isSignUp && password.length < 6) {
      setErrorMessage("Kata sandi harus terdiri dari minimal 6 karakter.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (isSignUp) {
        const res = await signUp(
          normalizedEmail,
          password,
          fullName.trim(),
        );
        setPolledStatus("pending_admin");
        setNotice(
          `Akun (${res.email}) sedang dikonfirmasi dan menunggu persetujuan dari Admin.`
        );
      } else {
        await signIn(normalizedEmail, password);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Autentikasi gagal. Silakan coba lagi.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Mode menunggu persetujuan Admin & konfirmasi Setuju oleh pengguna baru
  if (
    activePendingEmail &&
    effectiveApprovalStatus !== "active" &&
    !isRecoveryMode
  ) {
    const isApproved = effectiveApprovalStatus === "approved_by_admin";
    const isRejected = effectiveApprovalStatus === "rejected";

    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <Text style={styles.logo}>🚚 TrukKita</Text>
            <Text style={styles.title}>
              {isApproved
                ? "✅ Akun Disetujui Admin"
                : isRejected
                  ? "❌ Pendaftaran Ditolak"
                  : "⏳ Menunggu Persetujuan Admin"}
            </Text>
            <Text style={styles.subtitle}>
              {isApproved
                ? `Selamat! Pendaftaran akun (${activePendingEmail}) telah dikonfirmasi dan disetujui oleh Admin TrukKita. Tekan tombol "Setuju" di bawah untuk masuk ke halaman Login.`
                : isRejected
                  ? `Mohon maaf, pendaftaran akun (${activePendingEmail}) ditolak oleh Admin.`
                  : `Akun Anda (${activePendingEmail}) sedang dikonfirmasi dan menunggu persetujuan dari Admin. Anda akan menerima notifikasi begitu Admin menyetujuinya.`}
            </Text>

            {errorMessage !== "" && (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {errorMessage}
              </Text>
            )}
            {notice !== "" && <Text style={styles.noticeText}>{notice}</Text>}

            {isApproved ? (
              <Pressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => void handleUserAgreeActivation()}
                style={[styles.submitButton, { backgroundColor: "#15803D" }]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitButtonText}>
                    🤝 Setuju &amp; Masuk Halaman Login
                  </Text>
                )}
              </Pressable>
            ) : !isRejected ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  const st = await refreshPendingAccountStatus(
                    activePendingEmail
                  );
                  setPolledStatus(st);
                }}
                style={styles.submitButton}
              >
                <Text style={styles.submitButtonText}>
                  ↻ Periksa Status Persetujuan
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                setPolledStatus(null);
                clearFeedback();
                await clearPendingApproval();
                setMode("signIn");
              }}
              style={styles.modeButton}
            >
              <Text style={styles.modeButtonText}>
                ← Kembali ke Halaman Login / Daftar Akun Lain
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // Mode pembuatan password baru setelah tautan/kode pemulihan terverifikasi
  if (isRecoveryMode) {
    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.logo}>🚚 TrukKita</Text>
            <Text style={styles.title}>Buat Kata Sandi Baru</Text>
            <Text style={styles.subtitle}>
              Akun: {user?.email ?? email}. Kata sandi lama di database akan
              otomatis terhapus dan diganti dengan kata sandi baru Anda.
            </Text>

            <TextInput
              accessibilityLabel="Kata sandi baru"
              autoCapitalize="none"
              autoComplete="new-password"
              editable={!isSubmitting}
              onChangeText={setNewPassword}
              placeholder="Kata sandi baru (minimal 6 karakter)"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              style={styles.input}
              value={newPassword}
            />
            <TextInput
              accessibilityLabel="Konfirmasi kata sandi baru"
              autoCapitalize="none"
              autoComplete="new-password"
              editable={!isSubmitting}
              onChangeText={setConfirmNewPassword}
              placeholder="Ulangi kata sandi baru"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              style={styles.input}
              value={confirmNewPassword}
            />

            {errorMessage !== "" && (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {errorMessage}
              </Text>
            )}
            {notice !== "" && <Text style={styles.noticeText}>{notice}</Text>}

            <Pressable
              accessibilityRole="button"
              disabled={!isConfigured || isSubmitting}
              onPress={() => void handleSaveNewPassword()}
              style={[
                styles.submitButton,
                (!isConfigured || isSubmitting) && styles.disabledButton,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>
                  Simpan Kata Sandi Baru
                </Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => {
                clearFeedback();
                void cancelRecoveryMode();
              }}
              style={styles.modeButton}
            >
              <Text style={styles.modeButtonText}>Batalkan & Kembali Masuk</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.logo}>🚚 TrukKita</Text>
          <Text style={styles.title}>
            {isForgot
              ? "Reset Kata Sandi"
              : isSignUp
                ? "Buat akun baru"
                : "Selamat datang kembali"}
          </Text>
          <Text style={styles.subtitle}>
            {isForgot
              ? "Masukkan email akun TrukKita Anda untuk menerima tautan atau kode reset password."
              : isSignUp
                ? "Daftar untuk menyimpan akun ke database dan mulai memesan armada TrukKita."
                : "Masuk untuk memesan dan memantau layanan truk Anda."}
          </Text>

          {!isConfigured && (
            <View style={styles.warningBox}>
              <Text style={styles.warningTitle}>
                Autentikasi belum dikonfigurasi
              </Text>
              <Text style={styles.warningText}>
                Isi EXPO_PUBLIC_SUPABASE_URL dan EXPO_PUBLIC_SUPABASE_ANON_KEY
                di file .env, lalu mulai ulang Expo.
              </Text>
            </View>
          )}

          {initializationError && (
            <Text style={styles.errorText}>
              Gagal memulihkan sesi: {initializationError}
            </Text>
          )}

          {isSignUp && (
            <TextInput
              accessibilityLabel="Nama lengkap"
              autoCapitalize="words"
              editable={!isSubmitting}
              onChangeText={setFullName}
              placeholder="Nama lengkap"
              placeholderTextColor="#94A3B8"
              style={styles.input}
              value={fullName}
            />
          )}
          <TextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            editable={!isSubmitting}
            keyboardType="email-address"
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor="#94A3B8"
            style={styles.input}
            value={email}
          />
          {!isForgot && (
            <TextInput
              accessibilityLabel="Kata sandi"
              autoCapitalize="none"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              editable={!isSubmitting}
              onChangeText={setPassword}
              placeholder="Kata sandi"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              style={styles.input}
              value={password}
            />
          )}

          {!isSignUp && !isForgot && (
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => {
                setMode("forgot");
                setShowOtpStep(false);
                clearFeedback();
              }}
              style={styles.forgotLinkWrap}
            >
              <Text style={styles.forgotLinkText}>Lupa Kata Sandi?</Text>
            </Pressable>
          )}

          {errorMessage !== "" && (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {errorMessage}
            </Text>
          )}
          {notice !== "" && <Text style={styles.noticeText}>{notice}</Text>}

          <Pressable
            accessibilityRole="button"
            disabled={!isConfigured || isSubmitting}
            onPress={() => void submit()}
            style={[
              styles.submitButton,
              (!isConfigured || isSubmitting) && styles.disabledButton,
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitButtonText}>
                {isForgot
                  ? "Kirim Tautan / Kode Reset"
                  : isSignUp
                    ? "Konfirmasi Daftar Akun"
                    : "Masuk"}
              </Text>
            )}
          </Pressable>

          {isForgot && (
            <View style={styles.otpSection}>
              <Pressable
                onPress={() => setShowOtpStep((prev) => !prev)}
                style={styles.otpToggleBtn}
              >
                <Text style={styles.otpToggleText}>
                  {showOtpStep
                    ? "Sembunyikan input kode OTP"
                    : "Sudah punya kode token dari email? Masukkan di sini"}
                </Text>
              </Pressable>

              {showOtpStep && (
                <View style={styles.otpCard}>
                  <Text style={styles.otpHelper}>
                    Masukkan kode token pemulihan yang dikirim ke email Anda:
                  </Text>
                  <TextInput
                    accessibilityLabel="Kode pemulihan"
                    autoCapitalize="none"
                    editable={!isSubmitting}
                    onChangeText={setOtpToken}
                    placeholder="Contoh: 123456"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    value={otpToken}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={!isConfigured || isSubmitting}
                    onPress={() => void handleVerifyOtp()}
                    style={styles.verifyOtpBtn}
                  >
                    <Text style={styles.verifyOtpText}>
                      Verifikasi Kode & Buat Password Baru
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={() => {
              setMode(isForgot ? "signIn" : isSignUp ? "signIn" : "signUp");
              setShowOtpStep(false);
              clearFeedback();
            }}
            style={styles.modeButton}
          >
            <Text style={styles.modeButtonText}>
              {isForgot
                ? "← Kembali ke halaman Masuk"
                : isSignUp
                  ? "Sudah punya akun? Masuk"
                  : "Belum punya akun? Daftar"}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#F5F7FA" },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 22,
  },
  card: {
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
    borderColor: "#E2E8F0",
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 440,
    padding: 24,
    width: "100%",
  },
  logo: {
    color: "#C62828",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 28,
  },
  title: { color: "#1E293B", fontSize: 25, fontWeight: "700" },
  subtitle: {
    color: "#64748B",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 22,
    marginTop: 8,
  },
  warningBox: {
    backgroundColor: "#FFF7ED",
    borderColor: "#FED7AA",
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
    padding: 12,
  },
  warningTitle: { color: "#9A3412", fontSize: 13, fontWeight: "700" },
  warningText: { color: "#9A3412", fontSize: 12, lineHeight: 18, marginTop: 5 },
  input: {
    backgroundColor: "#FFFFFF",
    borderColor: "#CBD5E1",
    borderRadius: 10,
    borderWidth: 1,
    color: "#1E293B",
    fontSize: 15,
    minHeight: 50,
    marginBottom: 12,
    paddingHorizontal: 14,
  },
  forgotLinkWrap: {
    alignSelf: "flex-end",
    marginBottom: 10,
    marginTop: -2,
    paddingVertical: 4,
  },
  forgotLinkText: {
    color: "#C62828",
    fontSize: 13,
    fontWeight: "600",
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  noticeText: {
    color: "#15803D",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  submitButton: {
    alignItems: "center",
    backgroundColor: "#C62828",
    borderRadius: 10,
    justifyContent: "center",
    minHeight: 50,
    marginTop: 6,
  },
  disabledButton: { opacity: 0.55 },
  submitButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  otpSection: {
    marginTop: 14,
  },
  otpToggleBtn: {
    alignItems: "center",
    paddingVertical: 6,
  },
  otpToggleText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  otpCard: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    padding: 12,
  },
  otpHelper: {
    color: "#475569",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 8,
  },
  verifyOtpBtn: {
    alignItems: "center",
    backgroundColor: "#1E293B",
    borderRadius: 9,
    paddingVertical: 11,
  },
  verifyOtpText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  modeButton: { alignItems: "center", paddingVertical: 18 },
  modeButtonText: { color: "#C62828", fontSize: 14, fontWeight: "600" },
});
