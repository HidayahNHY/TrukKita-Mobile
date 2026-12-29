import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAppState } from "../contexts/AppStateContext";
import { useAppTheme } from "./_layout";

const QUICK_NOMINALS = [100000, 250000, 500000, 1000000, 2500000, 5000000];

const formatRupiah = (amount: number) =>
  `Rp${Math.max(0, Math.round(amount)).toLocaleString("id-ID")}`;

export default function TopUpScreen() {
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    surfaceAlt: isDark ? "#252525" : "#F8FAFC",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };
  const {
    walletBalance,
    walletTransactions,
    performTopUpWithPush,
    refreshWallet,
  } = useAppState();

  const [rawAmount, setRawAmount] = useState<string>("500000");
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const parsedAmount = Number(rawAmount.replace(/[^0-9]/g, "")) || 0;

  const handleConfirmTopUp = async () => {
    if (parsedAmount < 10000) {
      Alert.alert(
        "Nominal Minimal",
        "Masukkan nominal top up minimal Rp10.000."
      );
      return;
    }

    setProcessing(true);
    setFeedback("Mengirim konfirmasi top up dan memproses notifikasi...");

    try {
      const result = await performTopUpWithPush(parsedAmount);
      if (!result.ok) {
        setFeedback(null);
        Alert.alert(
          "Top Up Gagal",
          result.error ?? "Tidak dapat memproses top up saat ini."
        );
        return;
      }

      setFeedback(
        `Berhasil! Saldo TrukKita bertambah ${formatRupiah(parsedAmount)}. Saldo sekarang: ${formatRupiah(result.balance)}.`
      );
      await refreshWallet();

      if (Platform.OS !== "web") {
        Alert.alert(
          "Top Up Berhasil",
          `Saldo TrukKita telah bertambah sebesar ${formatRupiah(parsedAmount)}.`
        );
      }
    } catch {
      setFeedback(null);
      Alert.alert(
        "Top Up Gagal",
        "Terjadi gangguan saat memproses top up. Silakan coba lagi."
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* SALDO CARD */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Saldo TrukKita Anda</Text>
        <Text style={styles.balanceValue}>{formatRupiah(walletBalance)}</Text>
        <Text style={styles.balanceSub}>
          Gunakan saldo untuk pembayaran cepat semua layanan pengantaran TrukKita
        </Text>
      </View>

      {/* INPUT NOMINAL MANUAL & PILIHAN CEPAT */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Masukkan Nominal Top Up
        </Text>
        <Text style={[styles.helperText, { color: colors.textMuted }]}>
          Anda dapat memilih nominal cepat atau mengetikkan nominal sesuai kebutuhan.
        </Text>

        <View
          style={[
            styles.inputWrap,
            {
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.prefixRp, { color: colors.text }]}>Rp</Text>
          <TextInput
            style={[styles.amountInput, { color: colors.text }]}
            value={rawAmount}
            onChangeText={(text) => setRawAmount(text.replace(/[^0-9]/g, ""))}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor={colors.textMuted}
          />
        </View>

        <Text style={[styles.previewAmount, { color: colors.primary }]}>
          Nominal dipilih: {formatRupiah(parsedAmount)}
        </Text>

        <View style={styles.quickGrid}>
          {QUICK_NOMINALS.map((nominal) => {
            const active = parsedAmount === nominal;
            return (
              <Pressable
                key={nominal}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? "#FEF2F2" : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setRawAmount(String(nominal))}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    { color: active ? colors.primary : colors.text },
                  ]}
                >
                  {formatRupiah(nominal)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {feedback && (
          <View style={styles.feedbackBox}>
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        )}

        <Pressable
          style={[
            styles.confirmBtn,
            {
              backgroundColor:
                parsedAmount >= 10000 && !processing
                  ? colors.primary
                  : "#94A3B8",
            },
          ]}
          disabled={parsedAmount < 10000 || processing}
          onPress={handleConfirmTopUp}
        >
          {processing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.confirmBtnText}>
              Konfirmasi Top Up ({formatRupiah(parsedAmount)})
            </Text>
          )}
        </Pressable>

        <Pressable
          style={[styles.backBtn, { borderColor: colors.border }]}
          onPress={() => router.back()}
        >
          <Text style={[styles.backBtnText, { color: colors.text }]}>
            Kembali
          </Text>
        </Pressable>
      </View>

      {/* RIWAYAT MUTASI SALDO */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Riwayat Transaksi Saldo
        </Text>

        {walletTransactions.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            Belum ada riwayat transaksi saldo.
          </Text>
        ) : (
          walletTransactions.slice(0, 10).map((tx) => {
            const isIncoming = tx.type === "topup" || tx.type === "refund";
            return (
              <View
                key={tx.id}
                style={[styles.txRow, { borderBottomColor: colors.border }]}
              >
                <View style={styles.txInfo}>
                  <Text style={[styles.txDesc, { color: colors.text }]}>
                    {tx.description}
                  </Text>
                  <Text style={[styles.txTime, { color: colors.textMuted }]}>
                    {new Date(tx.created_at).toLocaleString("id-ID", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.txAmount,
                    { color: isIncoming ? "#15803D" : "#DC2626" },
                  ]}
                >
                  {isIncoming ? "+" : "-"}
                  {formatRupiah(tx.amount)}
                </Text>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  balanceCard: {
    backgroundColor: "#0F172A",
    borderRadius: 18,
    padding: 20,
    gap: 6,
  },
  balanceLabel: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "600",
  },
  balanceValue: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
  },
  balanceSub: {
    color: "#94A3B8",
    fontSize: 12,
    lineHeight: 17,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
  },
  prefixRp: {
    fontSize: 18,
    fontWeight: "800",
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: "800",
    paddingVertical: 6,
  },
  previewAmount: {
    fontSize: 13,
    fontWeight: "700",
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  quickChip: {
    width: "48%",
    borderWidth: 1.2,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  feedbackBox: {
    backgroundColor: "#DCFCE7",
    borderColor: "#86EFAC",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  feedbackText: {
    color: "#166534",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  confirmBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  confirmBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  backBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: "700",
  },
  emptyText: {
    fontSize: 13,
    fontStyle: "italic",
  },
  txRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  txInfo: { flex: 1, gap: 2 },
  txDesc: { fontSize: 13, fontWeight: "700" },
  txTime: { fontSize: 11 },
  txAmount: { fontSize: 14, fontWeight: "800" },
});
