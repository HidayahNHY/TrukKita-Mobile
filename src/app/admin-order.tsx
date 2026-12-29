import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { OrderTrackingMap } from "../components/OrderTrackingMap";
import { useAuth } from "../contexts/AuthContext";
import {
  dispatchCustomerNotification,
  fetchAllUserProfilesForAdmin,
  type UserProfileSummary,
} from "../services/adminControlService";
import {
  fetchOrderById,
  type TruckOrder,
  updateOrder,
} from "../services/orderService";
import {
  CUSTOMER_DESTINATION,
  DEFAULT_PANGKALAN_COORD,
  fetchMultiLegRoute,
  TRUCK_START,
} from "../services/trackingService";
import type { MapCoordinate } from "../types/tracking";
import { triggerHaptic } from "../utils/haptics";
import { useAppTheme } from "./_layout";

function interpolateCoordinate(
  a: MapCoordinate,
  b: MapCoordinate,
  t: number
): MapCoordinate {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
}

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function AdminOrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const auth = useAuth();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const [order, setOrder] = useState<TruckOrder | null>(null);
  const [customerProfile, setCustomerProfile] =
    useState<UserProfileSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [leg1Coords, setLeg1Coords] = useState<MapCoordinate[]>([]);
  const [leg2Coords, setLeg2Coords] = useState<MapCoordinate[]>([]);
  const [truckPos, setTruckPos] = useState<MapCoordinate>(
    DEFAULT_PANGKALAN_COORD
  );
  const routeLoadedForOrderRef = useRef<string | null>(null);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    surfaceAlt: isDark ? "#252525" : "#F8FAFC",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  useEffect(() => {
    if (auth.role !== "admin" || !orderId) {
      return;
    }

    let active = true;

    const loadAndSync = async () => {
      try {
        const [found, profs] = await Promise.all([
          fetchOrderById(orderId),
          fetchAllUserProfilesForAdmin(),
        ]);
        if (!active || !found) {
          if (active) setLoading(false);
          return;
        }

        setOrder(found);
        if (found.user_id && profs[found.user_id]) {
          setCustomerProfile(profs[found.user_id]);
        }

        const pangkalanCoord: MapCoordinate =
          found.pangkalan_lat != null && found.pangkalan_lng != null
            ? { latitude: found.pangkalan_lat, longitude: found.pangkalan_lng }
            : DEFAULT_PANGKALAN_COORD;
        const originCoord: MapCoordinate =
          found.origin_lat != null && found.origin_lng != null
            ? { latitude: found.origin_lat, longitude: found.origin_lng }
            : TRUCK_START;
        const destinationCoord: MapCoordinate =
          found.destination_lat != null && found.destination_lng != null
            ? {
                latitude: found.destination_lat,
                longitude: found.destination_lng,
              }
            : CUSTOMER_DESTINATION;

        if (routeLoadedForOrderRef.current !== found.id) {
          routeLoadedForOrderRef.current = found.id;
          const { leg1, leg2 } = await fetchMultiLegRoute(
            pangkalanCoord,
            originCoord,
            destinationCoord
          );
          if (active) {
            setLeg1Coords(leg1.coordinates);
            setLeg2Coords(leg2.coordinates);
          }
        }

        // Hitung posisi visual truk sesuai tahap pengiriman aktual
        const stg = found.order_stage ?? found.status;
        if (stg === "Selesai" || stg === "Tiba di Lokasi Tujuan") {
          setTruckPos(destinationCoord);
        } else if (stg === "Driver Menuju Alamat Anda") {
          setTruckPos(interpolateCoordinate(originCoord, destinationCoord, 0.85));
        } else if (stg === "Dikirim") {
          setTruckPos(interpolateCoordinate(originCoord, destinationCoord, 0.45));
        } else if (stg === "Dimuat") {
          setTruckPos(originCoord);
        } else if (stg === "Pesanan Diproses") {
          setTruckPos(interpolateCoordinate(pangkalanCoord, originCoord, 0.45));
        } else {
          setTruckPos(pangkalanCoord);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadAndSync();
    const timer = setInterval(() => {
      void loadAndSync();
    }, 1800);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [auth.role, orderId]);

  if (auth.role !== "admin") {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <Text style={styles.lockIcon}>🔒</Text>
        <Text style={[styles.lockTitle, { color: colors.text }]}>
          Akses Khusus Admin Operator
        </Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          Memuat rincian orderan & peta...
        </Text>
      </View>
    );
  }

  if (!order) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <Text style={[styles.lockTitle, { color: colors.text }]}>
          Orderan Tidak Ditemukan
        </Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.replace("/admin")}
        >
          <Text style={styles.primaryBtnText}>Kembali ke Dashboard Admin</Text>
        </Pressable>
      </View>
    );
  }

  const pangkalanCoord: MapCoordinate =
    order.pangkalan_lat != null && order.pangkalan_lng != null
      ? { latitude: order.pangkalan_lat, longitude: order.pangkalan_lng }
      : DEFAULT_PANGKALAN_COORD;
  const originCoord: MapCoordinate =
    order.origin_lat != null && order.origin_lng != null
      ? { latitude: order.origin_lat, longitude: order.origin_lng }
      : TRUCK_START;
  const destinationCoord: MapCoordinate =
    order.destination_lat != null && order.destination_lng != null
      ? { latitude: order.destination_lat, longitude: order.destination_lng }
      : CUSTOMER_DESTINATION;

  const currentStage = order.order_stage ?? order.status;
  const isWaitingDecision =
    order.status === "Menunggu Konfirmasi" ||
    currentStage === "Ditolak Driver";
  const isClosed = order.status === "Selesai" || order.status === "Dibatalkan";

  const progressPct =
    currentStage === "Selesai"
      ? 100
      : currentStage === "Tiba di Lokasi Tujuan"
        ? 99
        : currentStage === "Driver Menuju Alamat Anda"
          ? 85
          : currentStage === "Dikirim"
            ? 55
            : currentStage === "Dimuat"
              ? 40
              : currentStage === "Pesanan Diproses"
                ? 15
                : 0;

  const driverName = order.driver_name ?? "Budi Santoso";
  const driverPlate = order.driver_plate ?? "N 8421 AB";
  const driverPhone = order.driver_phone ?? "0812-3456-7890";
  const driverRating = order.driver_rating ?? 4.9;

  const handleAcceptOrder = async () => {
    setSubmitting(true);
    try {
      const res = await updateOrder(order.id, {
        status: "Diproses",
        order_stage: "Pesanan Diproses",
      });
      if (res.ok && res.data) setOrder(res.data);

      if (order.user_id) {
        await dispatchCustomerNotification({
          targetUserId: order.user_id,
          actorUserId: auth.user?.id,
          actorEmail: auth.user?.email ?? undefined,
          orderId: order.id,
          title: "Pesanan Dikonfirmasi oleh Driver",
          body: `Pesanan dikonfirmasi oleh driver • ${driverName} (${driverPlate} • ⭐ ${driverRating.toFixed(1)} • ${driverPhone})`,
          eventType: "driver_confirmed",
          channelId: "tracking_alerts",
          screen: "/pesanan",
          extraData: {
            driverName,
            driverPlate,
            driverPhone,
            driverRating,
          },
        });
      }
      await triggerHaptic("success");
      Alert.alert(
        "Orderan Diterima",
        "Notifikasi konfirmasi beserta profil driver telah dikirim ke pelanggan. Siklus perjalanan truk dimulai."
      );
    } catch {
      Alert.alert("Gagal", "Tidak dapat menerima orderan.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectOrder = async () => {
    setSubmitting(true);
    try {
      const res = await updateOrder(order.id, {
        status: "Menunggu Konfirmasi",
        order_stage: "Ditolak Driver",
      });
      if (res.ok && res.data) setOrder(res.data);

      if (order.user_id) {
        await dispatchCustomerNotification({
          targetUserId: order.user_id,
          actorUserId: auth.user?.id,
          actorEmail: auth.user?.email ?? undefined,
          orderId: order.id,
          title: "Tidak Menemukan Driver",
          body: `Maaf, driver untuk ${order.truck_name} sedang tidak tersedia. Tekan Cari Driver lagi atau Batalkan Pesanan.`,
          eventType: "driver_rejected_order",
          channelId: "orders_docs",
          screen: "/pesanan",
          status: "rejected",
        });
      }
      await triggerHaptic("warning");
      Alert.alert(
        "Orderan Ditolak",
        "Pelanggan akan melihat pesan 'Tidak Menemukan Driver' beserta tombol Cari Driver & Batalkan Pesanan."
      );
    } catch {
      Alert.alert("Gagal", "Tidak dapat menolak orderan.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishOrder = async () => {
    setSubmitting(true);
    try {
      const res = await updateOrder(order.id, {
        status: "Selesai",
        order_stage: "Selesai",
      });
      if (res.ok && res.data) setOrder(res.data);

      if (order.user_id) {
        await dispatchCustomerNotification({
          targetUserId: order.user_id,
          actorUserId: auth.user?.id,
          actorEmail: auth.user?.email ?? undefined,
          orderId: order.id,
          title: "Pesanan Telah Sampai!",
          body: "pesanan anda telah sampai, siap bongkar muat",
          eventType: "order_arrived_finished_by_admin",
          channelId: "tracking_alerts",
          screen: "/pesanan",
        });
      }
      await triggerHaptic("success");
      Alert.alert(
        "Pesanan Diakhiri (Selesai)",
        "Status pesanan pelanggan resmi berubah menjadi Selesai & notifikasi tiba telah dikirim."
      );
    } catch {
      Alert.alert("Gagal", "Tidak dapat mengakhiri pesanan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* PETA PEMANTAUAN ADMIN (SAMA SEPERTI PELANGGAN) */}
      <View
        style={[
          styles.mapCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <OrderTrackingMap
          waitingForDriver={isWaitingDecision}
          pangkalanCoord={pangkalanCoord}
          originCoord={originCoord}
          destinationCoord={destinationCoord}
          leg1Coords={leg1Coords}
          leg2Coords={leg2Coords}
          truckPosition={truckPos}
          truckName={order.truck_name}
          progressPercent={progressPct}
        />
      </View>

      {/* PANEL KONFIRMASI TERIMA / TOLAK ORDERAN */}
      {isWaitingDecision && !isClosed && (
        <View style={styles.confirmOrderCard}>
          <Text style={styles.confirmOrderTitle}>
            🔔 Konfirmasi Orderan Masuk (Pengganti Driver)
          </Text>
          <Text style={styles.confirmOrderSub}>
            {currentStage === "Ditolak Driver"
              ? "Orderan sebelumnya ditolak. Anda masih dapat menerima jika pelanggan mencoba mencari ulang."
              : "Pelanggan sedang menunggu konfirmasi driver di halaman peta. Terima untuk memulai perjalanan truk, atau Tolak jika armada tidak tersedia."}
          </Text>
          <View style={styles.btnRow}>
            <Pressable
              style={[styles.decisionBtn, { backgroundColor: "#15803D" }]}
              disabled={submitting}
              onPress={() => void handleAcceptOrder()}
            >
              <Text style={styles.decisionBtnText}>✅ Terima Orderan</Text>
            </Pressable>
            <Pressable
              style={[styles.decisionBtn, { backgroundColor: "#DC2626" }]}
              disabled={submitting}
              onPress={() => void handleRejectOrder()}
            >
              <Text style={styles.decisionBtnText}>❌ Tolak Orderan</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* STATUS PENGIRIMAN & PROFIL DRIVER */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.badgeLabel, { color: colors.primary }]}>
              PEMANTAUAN ORDER ADMIN
            </Text>
            <Text style={[styles.stageTitle, { color: colors.text }]}>
              {currentStage}
            </Text>
          </View>
          <View style={styles.pctBadge}>
            <Text style={styles.pctText}>{progressPct}%</Text>
          </View>
        </View>

        {currentStage === "Tiba di Lokasi Tujuan" && (
          <View style={styles.arrivedNotice}>
            <Text style={styles.arrivedNoticeText}>
              📍 Driver sudah tiba di titik lokasi pelanggan! Tekan tombol{" "}
              <Text style={{ fontWeight: "800" }}>Akhiri Pesanan</Text> di bawah
              untuk menyelesaikan pesanan &amp; mengirim notifikasi tiba ke
              pelanggan.
            </Text>
          </View>
        )}

        <View
          style={[
            styles.infoBox,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.infoHeading, { color: colors.text }]}>
            👤 Informasi Pemesan &amp; Armada
          </Text>
          <Text style={[styles.infoLine, { color: colors.text }]}>
            Pelanggan:{" "}
            {customerProfile
              ? `${customerProfile.full_name || "-"} (${customerProfile.email})`
              : order.user_id || "-"}
          </Text>
          <Text style={[styles.infoLine, { color: colors.text }]}>
            Armada: 🚚 {order.truck_name} ({order.capacity}) • 1 Unit
          </Text>
          <Text style={[styles.infoLine, { color: colors.primary }]}>
            Biaya: {formatRupiah(order.total_price)} ({order.payment_method ?? "Saldo TrukKita"} •{" "}
            {order.payment_status ?? "paid"})
          </Text>
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>
            Driver Ditugaskan: {driverName} ({driverPlate} • ⭐{" "}
            {driverRating.toFixed(1)} • {driverPhone})
          </Text>
        </View>

        <View style={styles.addrBlock}>
          {Boolean(order.pangkalan_address) && (
            <Text style={[styles.addrLine, { color: colors.textMuted }]}>
              🏁 Pangkalan: {order.pangkalan_address}
            </Text>
          )}
          <Text style={[styles.addrLine, { color: colors.text }]}>
            🏭 Lokasi Muat: {order.origin_address || "-"}
          </Text>
          <Text style={[styles.addrLine, { color: colors.text }]}>
            📍 Alamat Tujuan: {order.destination_address || "-"}
          </Text>
          {Boolean(order.notes) && (
            <Text style={[styles.addrLine, { color: colors.textMuted }]}>
              📝 Catatan Muatan: {order.notes}
            </Text>
          )}
        </View>

        {/* TOMBOL AKHIRI PESANAN DI BAWAH HALAMAN ADMIN */}
        {!isWaitingDecision && !isClosed && (
          <Pressable
            style={[
              styles.finishOrderBtn,
              {
                backgroundColor:
                  currentStage === "Tiba di Lokasi Tujuan"
                    ? "#15803D"
                    : "#0F172A",
              },
            ]}
            disabled={submitting}
            onPress={() => void handleFinishOrder()}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.finishOrderBtnText}>
                🏁 Akhiri Pesanan (Selesai &amp; Kirim Notif ke User)
              </Text>
            )}
          </Pressable>
        )}

        {order.status === "Selesai" && (
          <View style={styles.doneBanner}>
            <Text style={styles.doneBannerText}>
              ✅ Pesanan ini sudah diakhiri &amp; selesai.
            </Text>
          </View>
        )}
      </View>

      <Pressable
        style={[
          styles.backBtn,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
        onPress={() => router.replace("/admin")}
      >
        <Text style={[styles.backBtnText, { color: colors.text }]}>
          ← Kembali ke Dashboard Admin
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 38 },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 10,
  },
  lockIcon: { fontSize: 38 },
  lockTitle: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  mapCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  confirmOrderCard: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  confirmOrderTitle: { color: "#92400E", fontSize: 15, fontWeight: "800" },
  confirmOrderSub: { color: "#78350F", fontSize: 12, lineHeight: 17 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  decisionBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  decisionBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  badgeLabel: { fontSize: 11, fontWeight: "800" },
  stageTitle: { fontSize: 18, fontWeight: "800" },
  pctBadge: {
    backgroundColor: "#0F172A",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pctText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  arrivedNotice: {
    backgroundColor: "#ECFDF5",
    borderColor: "#10B981",
    borderWidth: 1.2,
    borderRadius: 12,
    padding: 12,
  },
  arrivedNoticeText: { color: "#065F46", fontSize: 12, lineHeight: 18 },
  infoBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  infoHeading: { fontSize: 13, fontWeight: "800", marginBottom: 2 },
  infoLine: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  addrBlock: { gap: 4 },
  addrLine: { fontSize: 13, lineHeight: 19, fontWeight: "600" },
  finishOrderBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 4,
  },
  finishOrderBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  doneBanner: {
    backgroundColor: "#DCFCE7",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  doneBannerText: { color: "#15803D", fontSize: 13, fontWeight: "800" },
  primaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 13,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  backBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  backBtnText: { fontSize: 14, fontWeight: "700" },
});
