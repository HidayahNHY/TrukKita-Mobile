import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAppState } from "../contexts/AppStateContext";
import {
  fetchOrders,
  type OrderStatus,
  type TruckOrder,
} from "../services/orderService";
import { useAppTheme } from "./_layout";

type FilterOption = "Semua" | "Disiapkan" | "Selesai" | "Dibatalkan";

const STATUS_BADGE_COLORS: Record<
  OrderStatus,
  { bg: string; text: string; border: string }
> = {
  "Menunggu Konfirmasi": {
    bg: "#FFFBEB",
    text: "#B45309",
    border: "#FDE68A",
  },
  Diproses: { bg: "#EFF6FF", text: "#1D4ED8", border: "#BFDBFE" },
  "Dalam Pengiriman": { bg: "#EEF2FF", text: "#4338CA", border: "#C7D2FE" },
  Selesai: { bg: "#ECFDF5", text: "#15803D", border: "#A7F3D0" },
  Dibatalkan: { bg: "#FEF2F2", text: "#B91C1C", border: "#FECACA" },
};

function isDisiapkanStatus(status: OrderStatus) {
  return (
    status === "Menunggu Konfirmasi" ||
    status === "Diproses" ||
    status === "Dalam Pengiriman"
  );
}

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function RiwayatScreen() {
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  return <RiwayatContent key={filter ?? "default"} initialFilterParam={filter} />;
}

function RiwayatContent({
  initialFilterParam,
}: {
  initialFilterParam?: string;
}) {
  const { themeMode } = useAppTheme();
  const { cancelOrderWithRefund } = useAppState();
  const isDark = themeMode === "dark";

  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<FilterOption>(() =>
    initialFilterParam === "Disiapkan" ||
    initialFilterParam === "Selesai" ||
    initialFilterParam === "Dibatalkan"
      ? initialFilterParam
      : "Semua"
  );
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    surfaceAlt: isDark ? "#252525" : "#F8FAFC",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondaryText: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchOrders();
      setOrders(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadOrders();
    }, [loadOrders])
  );

  const filteredOrders = orders.filter((order) => {
    if (selectedFilter === "Disiapkan" && !isDisiapkanStatus(order.status)) {
      return false;
    }
    if (selectedFilter === "Selesai" && order.status !== "Selesai") {
      return false;
    }
    if (selectedFilter === "Dibatalkan" && order.status !== "Dibatalkan") {
      return false;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      order.truck_name.toLowerCase().includes(q) ||
      (order.origin_address ?? "").toLowerCase().includes(q) ||
      (order.destination_address ?? "").toLowerCase().includes(q) ||
      (order.notes ?? "").toLowerCase().includes(q)
    );
  });

  const handleDirectCancel = async (order: TruckOrder) => {
    setCancellingId(order.id);
    const result = await cancelOrderWithRefund(order);
    setCancellingId(null);

    if (!result.ok) {
      Alert.alert(
        "Pembatalan Gagal",
        result.error ?? "Pesanan tidak dapat dibatalkan."
      );
      return;
    }
    await loadOrders();
    setSelectedFilter("Dibatalkan");
  };

  const filterTabs: FilterOption[] = [
    "Semua",
    "Disiapkan",
    "Selesai",
    "Dibatalkan",
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* HEADER KOMERSIAL */}
      <View style={styles.headerBanner}>
        <Text style={styles.headerIcon}>📦</Text>
        <Text style={styles.headerTitle}>Riwayat Pesanan Anda</Text>
        <Text style={styles.headerSub}>
          Pantau proses pengantaran aktif atau lihat rincian pesanan selesai
        </Text>
      </View>

      {/* AKSI CEPAT */}
      <View style={styles.toolbarRow}>
        <Pressable
          style={[styles.newOrderBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.push("/")}
        >
          <Text style={styles.newOrderBtnText}>+ Pesan Armada Baru</Text>
        </Pressable>
        <Pressable
          style={[
            styles.refreshBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => void loadOrders()}
        >
          <Text style={[styles.refreshBtnText, { color: colors.text }]}>
            ↻ Segarkan
          </Text>
        </Pressable>
      </View>

      {/* PENCARIAN */}
      <TextInput
        style={[
          styles.searchInput,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            color: colors.text,
          },
        ]}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Cari armada, alamat tujuan, atau catatan..."
        placeholderTextColor={colors.secondaryText}
      />

      {/* TAB FILTER */}
      <View style={styles.filterRow}>
        {filterTabs.map((tab) => {
          const active = selectedFilter === tab;
          return (
            <Pressable
              key={tab}
              style={[
                styles.filterTab,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
              onPress={() => setSelectedFilter(tab)}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: active ? "#FFFFFF" : colors.text },
                ]}
              >
                {tab}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* DAFTAR PESANAN */}
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.secondaryText }]}>
            Memuat daftar pesanan...
          </Text>
        </View>
      ) : filteredOrders.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyIcon}>📭</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Belum Ada Pesanan di Kategori Ini
          </Text>
          <Text style={[styles.emptySub, { color: colors.secondaryText }]}>
            Pilih armada di halaman beranda untuk memulai pemesanan.
          </Text>
        </View>
      ) : (
        filteredOrders.map((order) => {
          const badge = STATUS_BADGE_COLORS[order.status] ?? {
            bg: "#F1F5F9",
            text: "#475569",
            border: "#CBD5E1",
          };
          const isFinishedOrCancelled =
            order.status === "Selesai" || order.status === "Dibatalkan";
          const isWaitingDriver = order.status === "Menunggu Konfirmasi";

          return (
            <Pressable
              key={order.id}
              style={[
                styles.orderCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              onPress={() =>
                router.push({
                  pathname: "/riwayat-detail",
                  params: { orderId: order.id },
                })
              }
            >
              <View style={styles.orderHeader}>
                <View style={styles.orderTitleCol}>
                  <Text style={[styles.truckTitle, { color: colors.text }]}>
                    🚚 {order.truck_name}
                  </Text>
                  <Text
                    style={[styles.orderDate, { color: colors.secondaryText }]}
                  >
                    {new Date(order.created_at).toLocaleString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: badge.bg,
                      borderColor: badge.border,
                    },
                  ]}
                >
                  <Text style={[styles.statusText, { color: badge.text }]}>
                    {order.order_stage && isDisiapkanStatus(order.status)
                      ? order.order_stage
                      : order.status}
                  </Text>
                </View>
              </View>

              <View style={styles.metaGrid}>
                <View style={styles.metaRow}>
                  <Text
                    style={[styles.metaLabel, { color: colors.secondaryText }]}
                  >
                    Kapasitas
                  </Text>
                  <Text style={[styles.metaVal, { color: colors.text }]}>
                    {order.capacity} • 1 Unit
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text
                    style={[styles.metaLabel, { color: colors.secondaryText }]}
                  >
                    Pembayaran
                  </Text>
                  <Text style={[styles.metaVal, { color: colors.text }]}>
                    {order.payment_method ?? "Saldo TrukKita"}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text
                    style={[styles.metaLabel, { color: colors.secondaryText }]}
                  >
                    Total Biaya
                  </Text>
                  <Text style={[styles.priceVal, { color: colors.primary }]}>
                    {formatRupiah(order.total_price)}
                  </Text>
                </View>
              </View>

              <Text
                style={[styles.routeText, { color: colors.secondaryText }]}
                numberOfLines={2}
              >
                📍 {order.origin_address || "Gudang Asal"} →{" "}
                {order.destination_address || "Alamat Tujuan"}
              </Text>

              {/* TOMBOL AKSI SESUAI STATUS */}
              <View style={styles.actionRow}>
                {isFinishedOrCancelled ? (
                  <Pressable
                    style={[
                      styles.detailOnlyBtn,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() =>
                      router.push({
                        pathname: "/riwayat-detail",
                        params: { orderId: order.id },
                      })
                    }
                  >
                    <Text
                      style={[styles.detailOnlyText, { color: colors.text }]}
                    >
                      Lihat Rincian
                    </Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      style={[
                        styles.trackBtn,
                        { backgroundColor: colors.primary },
                      ]}
                      onPress={() =>
                        router.push({
                          pathname: "/pesanan",
                          params: { orderId: order.id },
                        })
                      }
                    >
                      <Text style={styles.trackBtnText}>📍 Pantau Pesanan</Text>
                    </Pressable>

                    {isWaitingDriver && (
                      <Pressable
                        style={[
                          styles.cancelBtn,
                          { borderColor: colors.primary },
                        ]}
                        disabled={cancellingId === order.id}
                        onPress={() => void handleDirectCancel(order)}
                      >
                        <Text
                          style={[
                            styles.cancelBtnText,
                            { color: colors.primary },
                          ]}
                        >
                          {cancellingId === order.id
                            ? "Membatalkan..."
                            : "Batalkan"}
                        </Text>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
            </Pressable>
          );
        })
      )}

      <Pressable
        style={[
          styles.homeBtn,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
        onPress={() => router.replace("/")}
      >
        <Text style={[styles.homeBtnText, { color: colors.text }]}>
          ← Kembali ke Beranda
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 34 },
  headerBanner: {
    backgroundColor: "#0F172A",
    borderRadius: 18,
    padding: 20,
    alignItems: "center",
    gap: 6,
  },
  headerIcon: { fontSize: 30 },
  headerTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  headerSub: {
    color: "#94A3B8",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
  },
  toolbarRow: {
    flexDirection: "row",
    gap: 8,
  },
  newOrderBtn: {
    flex: 1.3,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  newOrderBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  refreshBtn: {
    flex: 0.7,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  refreshBtnText: { fontSize: 13, fontWeight: "700" },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13,
  },
  filterRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterTab: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  filterTabText: { fontSize: 12, fontWeight: "700" },
  loadingWrap: { padding: 36, alignItems: "center", gap: 10 },
  loadingText: { fontSize: 13, fontWeight: "600" },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 6,
  },
  emptyIcon: { fontSize: 34 },
  emptyTitle: { fontSize: 15, fontWeight: "800" },
  emptySub: { fontSize: 12, textAlign: "center" },
  orderCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  orderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  orderTitleCol: { flex: 1, gap: 2 },
  truckTitle: { fontSize: 16, fontWeight: "800" },
  orderDate: { fontSize: 11 },
  statusBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: { fontSize: 11, fontWeight: "800" },
  metaGrid: { gap: 4 },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  metaLabel: { fontSize: 12 },
  metaVal: { fontSize: 12, fontWeight: "700" },
  priceVal: { fontSize: 14, fontWeight: "800" },
  routeText: { fontSize: 12, lineHeight: 17 },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  detailOnlyBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  detailOnlyText: { fontSize: 13, fontWeight: "700" },
  trackBtn: {
    flex: 1.4,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  trackBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  cancelBtn: {
    flex: 0.9,
    borderWidth: 1.3,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  cancelBtnText: { fontSize: 13, fontWeight: "800" },
  homeBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 4,
  },
  homeBtnText: { fontSize: 14, fontWeight: "700" },
});
