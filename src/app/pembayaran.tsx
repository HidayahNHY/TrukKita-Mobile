import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useAppState } from "../contexts/AppStateContext";
import {
  fetchOrderById,
  type PaymentMethod,
  type TruckOrder,
  updateOrder,
} from "../services/orderService";
import { useAppTheme } from "./_layout";

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function PembayaranScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { themeMode } = useAppTheme();
  const { walletBalance, performPaymentWithPush, refreshWallet } = useAppState();
  const isDark = themeMode === "dark";

  const [order, setOrder] = useState<TruckOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!orderId) {
        setLoading(false);
        return;
      }
      await refreshWallet();
      const found = await fetchOrderById(orderId);
      if (active) {
        setOrder(found);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [orderId, refreshWallet]);

  if (loading) {
    return (
      <View
        style={[
          styles.centerBox,
          { backgroundColor: colors.background },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Memuat rincian pembayaran...
        </Text>
      </View>
    );
  }

  if (!order) {
    return (
      <View
        style={[
          styles.centerBox,
          { backgroundColor: colors.background },
        ]}
      >
        <Text style={[styles.errorTitle, { color: colors.text }]}>
          Data Pesanan Tidak Ditemukan
        </Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.replace("/")}
        >
          <Text style={styles.primaryBtnText}>Kembali ke Beranda</Text>
        </Pressable>
      </View>
    );
  }

  const chosenMethod: PaymentMethod = order.payment_method ?? "Saldo TrukKita";
  const isSaldoMethod = chosenMethod === "Saldo TrukKita";
  const insufficientBalance = isSaldoMethod && walletBalance < order.total_price;

  const handleConfirmPayment = async () => {
    if (insufficientBalance) {
      Alert.alert(
        "Saldo TrukKita Tidak Cukup",
        `Saldo Anda ${formatRupiah(walletBalance)}, sedangkan total pembayaran ${formatRupiah(order.total_price)}. Silakan isi saldo terlebih dahulu.`,
        [
          { text: "Batal", style: "cancel" },
          { text: "Top Up Saldo", onPress: () => router.push("/topup") },
        ]
      );
      return;
    }

    setProcessing(true);
    try {
      const result = await performPaymentWithPush(order, chosenMethod);

      if (!result.ok) {
        Alert.alert(
          "Pembayaran Gagal",
          result.error ?? "Tidak dapat memproses pembayaran saat ini."
        );
        return;
      }

      router.replace({
        pathname: "/pesanan",
        params: { orderId: order.id },
      });
    } catch {
      Alert.alert(
        "Pembayaran Gagal",
        "Terjadi kendala saat mengonfirmasi pembayaran. Silakan coba lagi."
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelPayment = async () => {
    setProcessing(true);
    try {
      await updateOrder(order.id, {
        status: "Dibatalkan",
        payment_status: "pending",
        order_stage: "Dibatalkan",
      });
      router.replace({
        pathname: "/riwayat",
        params: { filter: "Dibatalkan" },
      });
    } catch {
      Alert.alert("Gagal", "Tidak dapat membatalkan pembayaran.");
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
      {/* RINGKASAN TAGIHAN */}
      <View style={styles.heroCard}>
        <Text style={styles.heroLabel}>Total Tagihan Pengantaran</Text>
        <Text style={styles.heroPrice}>{formatRupiah(order.total_price)}</Text>
        <Text style={styles.heroSub}>
          🚚 {order.truck_name} ({order.capacity}) • 1 Unit Armada
        </Text>
      </View>

      {/* RINCIAN ALAMAT */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Rincian Lokasi Pengiriman
        </Text>

        {Boolean(order.pangkalan_address) && (
          <View style={styles.detailItem}>
            <Text style={[styles.detailLabel, { color: colors.textMuted }]}>
              🏁 Lokasi Pangkalan Kendaraan
            </Text>
            <Text style={[styles.detailValue, { color: colors.text }]}>
              {order.pangkalan_address}
            </Text>
          </View>
        )}

        <View style={styles.detailItem}>
          <Text style={[styles.detailLabel, { color: colors.textMuted }]}>
            🏭 Lokasi Muat / Gudang Asal
          </Text>
          <Text style={[styles.detailValue, { color: colors.text }]}>
            {order.origin_address}
          </Text>
        </View>

        <View style={styles.detailItem}>
          <Text style={[styles.detailLabel, { color: colors.textMuted }]}>
            📍 Alamat Tujuan Pengiriman
          </Text>
          <Text style={[styles.detailValue, { color: colors.text }]}>
            {order.destination_address}
          </Text>
        </View>

        {Boolean(order.notes) && (
          <View style={styles.detailItem}>
            <Text style={[styles.detailLabel, { color: colors.textMuted }]}>
              📝 Catatan Muatan
            </Text>
            <Text style={[styles.detailValue, { color: colors.text }]}>
              {order.notes}
            </Text>
          </View>
        )}
      </View>

      {/* RINCIAN METODE PEMBAYARAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Metode Pembayaran Dipilih
        </Text>

        <View style={styles.methodBox}>
          <Text style={[styles.methodName, { color: colors.primary }]}>
            💳 {chosenMethod}
          </Text>
          {isSaldoMethod && (
            <Text style={[styles.walletInfo, { color: colors.textMuted }]}>
              Saldo TrukKita saat ini: {formatRupiah(walletBalance)}
            </Text>
          )}
        </View>

        {insufficientBalance && (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>
              Saldo TrukKita belum mencukupi untuk pembayaran sebesar{" "}
              {formatRupiah(order.total_price)}.
            </Text>
            <Pressable
              style={styles.topUpInlineBtn}
              onPress={() => router.push("/topup")}
            >
              <Text style={styles.topUpInlineText}>+ Top Up Saldo Sekarang</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* AKSI KONFIRMASI ATAU BATALKAN */}
      <View style={styles.actionGroup}>
        <Pressable
          style={[
            styles.primaryBtn,
            {
              backgroundColor: processing ? "#94A3B8" : "#15803D",
            },
          ]}
          disabled={processing}
          onPress={handleConfirmPayment}
        >
          {processing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Konfirmasi Pembayaran</Text>
          )}
        </Pressable>

        <Pressable
          style={[
            styles.cancelBtn,
            { borderColor: colors.primary },
          ]}
          disabled={processing}
          onPress={handleCancelPayment}
        >
          <Text style={[styles.cancelBtnText, { color: colors.primary }]}>
            Batalkan Pembayaran
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 34 },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  loadingText: { fontSize: 14, fontWeight: "600" },
  errorTitle: { fontSize: 17, fontWeight: "800" },
  heroCard: {
    backgroundColor: "#0F172A",
    borderRadius: 18,
    padding: 20,
    gap: 6,
  },
  heroLabel: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "600",
  },
  heroPrice: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
  },
  heroSub: {
    color: "#94A3B8",
    fontSize: 13,
    fontWeight: "600",
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  detailItem: {
    gap: 3,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19,
  },
  methodBox: {
    gap: 4,
  },
  methodName: {
    fontSize: 16,
    fontWeight: "800",
  },
  walletInfo: {
    fontSize: 13,
    fontWeight: "600",
  },
  warnBox: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  warnText: {
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },
  topUpInlineBtn: {
    backgroundColor: "#C62828",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: "flex-start",
  },
  topUpInlineText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  actionGroup: {
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  cancelBtn: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: "800",
  },
});
