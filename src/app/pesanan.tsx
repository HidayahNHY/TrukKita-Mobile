import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { LocationPickerModal } from "../components/LocationPickerModal";
import { OrderTrackingMap } from "../components/OrderTrackingMap";
import { useAppState, type SimStageKey } from "../contexts/AppStateContext";
import { reverseGeocodeCoordinate } from "../services/trackingService";
import type { MapCoordinate } from "../types/tracking";
import { useAppTheme } from "./_layout";

const DELIVERY_STEPS: { key: SimStageKey; label: string; icon: string }[] = [
  { key: "diproses", label: "Diproses", icon: "📋" },
  { key: "dimuat", label: "Dimuat", icon: "📦" },
  { key: "dikirim", label: "Dikirim", icon: "🚚" },
  { key: "menuju_alamat", label: "Menuju Alamat", icon: "📍" },
  { key: "selesai", label: "Selesai", icon: "✅" },
];

const STAGE_ORDER: SimStageKey[] = [
  "waiting_driver",
  "rejected_driver",
  "diproses",
  "dimuat",
  "dikirim",
  "menuju_alamat",
  "arrived_waiting_admin",
  "selesai",
];

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function PesananScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { themeMode } = useAppTheme();
  const {
    simulations,
    ensureOrderSimulation,
    updateDestinationPin,
    cancelOrderWithRefund,
    retryFindDriver,
  } = useAppState();
  const isDark = themeMode === "dark";

  const [loading, setLoading] = useState(true);
  const [editingAddress, setEditingAddress] = useState(false);
  const [draftAddress, setDraftAddress] = useState("");
  const [draftCoord, setDraftCoord] = useState<MapCoordinate | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [cancelling, setCancelling] = useState(false);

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
    let active = true;
    const init = async () => {
      if (!orderId) {
        setLoading(false);
        return;
      }
      await ensureOrderSimulation(orderId);
      if (active) {
        setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [orderId, ensureOrderSimulation]);

  const sim = orderId ? simulations[orderId] : undefined;

  if (loading || (!sim && orderId)) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Menyiapkan pemantauan pesanan Anda...
        </Text>
      </View>
    );
  }

  if (!sim) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>
          Pesanan Aktif Tidak Ditemukan
        </Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.replace("/riwayat")}
        >
          <Text style={styles.primaryBtnText}>Buka Riwayat Pesanan</Text>
        </Pressable>
      </View>
    );
  }

  const order = sim.order;
  const currentStageIdx = STAGE_ORDER.indexOf(sim.stage);
  const canEditAddress =
    sim.stage === "waiting_driver" ||
    sim.stage === "rejected_driver" ||
    (sim.editUnlocked &&
      sim.stage !== "selesai" &&
      sim.stage !== "arrived_waiting_admin");
  const canCancelOrder =
    sim.stage === "waiting_driver" ||
    sim.stage === "rejected_driver" ||
    (sim.cancelUnlocked && sim.stage !== "selesai" && sim.stage !== "dibatalkan");

  const startEditAddress = () => {
    if (!canEditAddress) return;
    setDraftAddress(order.destination_address ?? "");
    setDraftCoord(sim.destinationCoord);
    setEditingAddress(true);
  };

  const handleSetCurrentGps = async () => {
    setLocatingGps(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        Alert.alert(
          "Izin Lokasi Ditolak",
          "Aktifkan izin GPS untuk menggunakan posisi Anda saat ini."
        );
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const coord: MapCoordinate = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      };
      const resolved = await reverseGeocodeCoordinate(coord);
      await updateDestinationPin(sim.orderId, resolved, coord, true);
      setDraftAddress(resolved);
      setDraftCoord(coord);
      Alert.alert(
        "Posisi Saat Ini Diterapkan",
        `Titik tujuan diperbarui ke:\n${resolved}`
      );
    } catch {
      Alert.alert(
        "Gagal Mengambil GPS",
        "Tidak dapat membaca posisi GPS perangkat saat ini."
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handleSaveManualEdit = async () => {
    const addr = draftAddress.trim();
    if (!addr) {
      Alert.alert("Alamat Kosong", "Alamat tujuan tidak boleh kosong.");
      return;
    }
    const targetCoord = draftCoord ?? sim.destinationCoord;
    await updateDestinationPin(sim.orderId, addr, targetCoord, false);
    setEditingAddress(false);
  };

  const handleConfirmPinFromModal = async (
    coord: MapCoordinate,
    resolvedAddress: string
  ) => {
    setPickerOpen(false);
    setDraftAddress(resolvedAddress);
    setDraftCoord(coord);
    await updateDestinationPin(sim.orderId, resolvedAddress, coord, false);
  };

  const handleCancelOrder = async () => {
    if (!canCancelOrder) return;
    setCancelling(true);
    const result = await cancelOrderWithRefund(order);
    setCancelling(false);
    if (!result.ok) {
      Alert.alert("Gagal Membatalkan", result.error ?? "Silakan coba lagi.");
      return;
    }
    router.replace({
      pathname: "/riwayat",
      params: { filter: "Dibatalkan" },
    });
  };

  const driverName = order.driver_name ?? "Budi Santoso";
  const driverPhone = order.driver_phone ?? "0812-3456-7890";
  const driverPlate = order.driver_plate ?? "N 8421 TK";
  const driverRating = order.driver_rating ?? 4.9;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* PETA PELACAKAN REALTIME */}
      <View
        style={[
          styles.mapCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <OrderTrackingMap
          waitingForDriver={
            sim.stage === "waiting_driver" || sim.stage === "rejected_driver"
          }
          pangkalanCoord={sim.pangkalanCoord}
          originCoord={sim.originCoord}
          destinationCoord={sim.destinationCoord}
          leg1Coords={sim.leg1Coords}
          leg2Coords={sim.leg2Coords}
          truckPosition={sim.truckPosition}
          truckName={order.truck_name}
          progressPercent={sim.overallProgress}
        />

        {/* KONTROL PIN MANUAL & ATUR POSISI SAAT INI */}
        {canEditAddress && (
          <View style={styles.mapActionRow}>
            <Pressable
              style={[
                styles.mapActionBtn,
                { borderColor: "#15803D", backgroundColor: colors.surfaceAlt },
              ]}
              onPress={() => setPickerOpen(true)}
            >
              <Text style={[styles.mapActionText, { color: "#15803D" }]}>
                🗺️ Petakan Titik Tujuan
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.mapActionBtn,
                { borderColor: "#1D4ED8", backgroundColor: colors.surfaceAlt },
              ]}
              onPress={handleSetCurrentGps}
              disabled={locatingGps}
            >
              <Text style={[styles.mapActionText, { color: "#1D4ED8" }]}>
                {locatingGps ? "Mencari GPS..." : "📍 Atur Posisi Saat Ini"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* PROFIL DRIVER, RADAR MENUNGGU KONFIRMASI, ATAU TIDAK MENEMUKAN DRIVER */}
      {sim.stage === "rejected_driver" ? (
        <View style={styles.waitingCard}>
          <Text style={styles.waitingTitle}>
            🚫 Tidak Menemukan Driver
          </Text>
          <Text style={styles.waitingDesc}>
            Mohon maaf, driver di pangkalan saat ini belum dapat menerima
            pesanan {order.truck_name} Anda. Silakan tekan{" "}
            <Text style={{ fontWeight: "800" }}>Cari Driver</Text> untuk
            mengulang pencarian driver, atau batalkan pesanan.
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            <Pressable
              style={{
                flex: 1,
                backgroundColor: "#C62828",
                borderRadius: 10,
                paddingVertical: 11,
                alignItems: "center",
              }}
              onPress={() => void retryFindDriver(sim.orderId)}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "800" }}>
                🔍 Cari Driver
              </Text>
            </Pressable>
            <Pressable
              style={{
                flex: 1,
                backgroundColor: "#FFFFFF",
                borderColor: "#DC2626",
                borderWidth: 1.3,
                borderRadius: 10,
                paddingVertical: 11,
                alignItems: "center",
              }}
              disabled={cancelling}
              onPress={handleCancelOrder}
            >
              <Text style={{ color: "#DC2626", fontSize: 13, fontWeight: "800" }}>
                {cancelling ? "Membatalkan..." : "❌ Batalkan Pesanan"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : sim.stage === "waiting_driver" ? (
        <View style={styles.waitingCard}>
          <Text style={styles.waitingTitle}>
            📡 Menunggu Konfirmasi Driver dari Pangkalan...
          </Text>
          <Text style={styles.waitingDesc}>
            Sistem sedang menghubungkan pesanan 1 Unit {order.truck_name} ke
            driver di{" "}
            {order.pangkalan_address || "Pangkalan Terminal Arjosari"}. Anda
            masih dapat membatalkan pesanan langsung selama driver belum
            mengonfirmasi.
          </Text>
        </View>
      ) : (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.driverRow}>
            <View style={styles.driverAvatar}>
              <Text style={styles.driverAvatarText}>👨🏽‍✈️</Text>
            </View>
            <View style={styles.driverInfo}>
              <Text style={[styles.driverName, { color: colors.text }]}>
                {driverName}
              </Text>
              <Text style={[styles.driverMeta, { color: colors.textMuted }]}>
                ⭐ {driverRating.toFixed(1)} • {order.truck_name} ({driverPlate})
              </Text>
              <Text style={[styles.driverPhone, { color: colors.textMuted }]}>
                📞 {driverPhone}
              </Text>
            </View>

            <View style={styles.driverButtons}>
              <Pressable
                style={[styles.chatIconBtn, { backgroundColor: colors.primary }]}
                onPress={() =>
                  router.push({
                    pathname: "/chat",
                    params: { orderId: sim.orderId },
                  })
                }
              >
                <Text style={styles.chatIconBtnText}>💬 Chat</Text>
              </Pressable>
              <Pressable
                style={[styles.callIconBtn, { borderColor: "#15803D" }]}
                onPress={() =>
                  void Linking.openURL(
                    `tel:${driverPhone.replace(/[^0-9+]/g, "")}`
                  )
                }
              >
                <Text style={styles.callIconBtnText}>📞</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* DASHBOARD PELACAKAN PESANAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.dashHeader}>
          <View>
            <Text style={[styles.dashBadge, { color: colors.primary }]}>
              STATUS PENGIRIMAN
            </Text>
            <Text style={[styles.dashTitle, { color: colors.text }]}>
              {sim.stageLabel}
            </Text>
          </View>
          <View style={styles.progressPill}>
            <Text style={styles.progressPillText}>{sim.overallProgress}%</Text>
          </View>
        </View>

        {sim.isPausedForEdit && (
          <View style={styles.pauseBanner}>
            <Text style={styles.pauseBannerTitle}>
              ⏸️ Pengiriman Ditunda Sementara (Ubah Alamat Aktif)
            </Text>
            <Text style={styles.pauseBannerSub}>
              Silakan ubah alamat tujuan Anda di bawah, lalu konfirmasi di halaman
              Chat agar driver segera melanjutkan perjalanan.
            </Text>
            <Pressable
              style={styles.pauseChatBtn}
              onPress={() =>
                router.push({
                  pathname: "/chat",
                  params: { orderId: sim.orderId },
                })
              }
            >
              <Text style={styles.pauseChatBtnText}>
                💬 Konfirmasi Alamat di Chat
              </Text>
            </Pressable>
          </View>
        )}

        {/* 5 LANGKAH STATUS */}
        <View style={styles.stepsRow}>
          {DELIVERY_STEPS.map((step) => {
            const stepIdx = STAGE_ORDER.indexOf(step.key);
            const active = currentStageIdx >= stepIdx;
            const current = sim.stage === step.key;
            return (
              <View key={step.key} style={styles.stepItem}>
                <View
                  style={[
                    styles.stepCircle,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      borderColor: current ? "#F59E0B" : colors.border,
                    },
                  ]}
                >
                  <Text style={styles.stepIcon}>{step.icon}</Text>
                </View>
                <Text
                  style={[
                    styles.stepLabel,
                    {
                      color: active ? colors.text : colors.textMuted,
                      fontWeight: current ? "800" : "600",
                    },
                  ]}
                  numberOfLines={2}
                >
                  {step.label}
                </Text>
              </View>
            );
          })}
        </View>

        {/* METRIK REALTIME */}
        <View
          style={[
            styles.metricsBox,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Sisa Jarak
            </Text>
            <Text style={[styles.metricVal, { color: colors.text }]}>
              {sim.remainingDistanceKm.toFixed(2)} km
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Estimasi Tiba
            </Text>
            <Text style={[styles.metricVal, { color: colors.text }]}>
              {sim.stage === "selesai" ? "Tiba" : `${sim.etaSeconds} dtk`}
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              Total Biaya
            </Text>
            <Text style={[styles.metricVal, { color: colors.primary }]}>
              {formatRupiah(order.total_price)}
            </Text>
          </View>
        </View>

        {/* ALAMAT SAAT INI */}
        <View style={styles.addrSummary}>
          <Text style={[styles.addrLabel, { color: colors.textMuted }]}>
            🏭 Muat: {order.origin_address}
          </Text>
          <Text style={[styles.addrLabel, { color: colors.text }]}>
            📍 Tujuan: {order.destination_address}
          </Text>
        </View>

        {/* FORM EDIT ALAMAT JIKA TERBUKA */}
        {editingAddress && canEditAddress && (
          <View
            style={[
              styles.editBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.editTitle, { color: colors.text }]}>
              Perbarui Alamat Tujuan Pengiriman
            </Text>
            <TextInput
              style={[
                styles.editInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={draftAddress}
              onChangeText={setDraftAddress}
              placeholder="Ketik alamat tujuan baru..."
              placeholderTextColor={colors.textMuted}
              multiline
            />
            <View style={styles.editBtnRow}>
              <Pressable
                style={[styles.editSubBtn, { borderColor: "#1D4ED8" }]}
                onPress={() => setPickerOpen(true)}
              >
                <Text style={{ color: "#1D4ED8", fontWeight: "700", fontSize: 12 }}>
                  📍 Pilih di Peta
                </Text>
              </Pressable>
              <Pressable
                style={[styles.editSubBtn, { borderColor: colors.border }]}
                onPress={() => setEditingAddress(false)}
              >
                <Text style={{ color: colors.textMuted, fontWeight: "700", fontSize: 12 }}>
                  Tutup
                </Text>
              </Pressable>
              <Pressable
                style={[styles.editSaveBtn, { backgroundColor: "#15803D" }]}
                onPress={handleSaveManualEdit}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 12 }}>
                  Simpan Alamat
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* TOMBOL UBAH ALAMAT & BATALKAN PESANAN */}
        {sim.stage !== "selesai" && sim.stage !== "dibatalkan" && (
          <View style={styles.controlSection}>
            <View style={styles.controlRow}>
              <Pressable
                style={[
                  styles.controlBtn,
                  {
                    backgroundColor: canEditAddress ? "#EFF6FF" : "#E2E8F0",
                    borderColor: canEditAddress ? "#2563EB" : "#CBD5E1",
                  },
                ]}
                disabled={!canEditAddress}
                onPress={startEditAddress}
              >
                <Text
                  style={[
                    styles.controlBtnText,
                    { color: canEditAddress ? "#1D4ED8" : "#64748B" },
                  ]}
                >
                  ✏️ Ubah Alamat
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.controlBtn,
                  {
                    backgroundColor: canCancelOrder ? "#FEF2F2" : "#E2E8F0",
                    borderColor: canCancelOrder ? "#DC2626" : "#CBD5E1",
                  },
                ]}
                disabled={!canCancelOrder || cancelling}
                onPress={handleCancelOrder}
              >
                <Text
                  style={[
                    styles.controlBtnText,
                    { color: canCancelOrder ? "#B91C1C" : "#64748B" },
                  ]}
                >
                  {cancelling ? "Membatalkan..." : "❌ Batalkan Pesanan"}
                </Text>
              </Pressable>
            </View>

            {sim.driverConfirmed && (!sim.editUnlocked || !sim.cancelUnlocked) && (
              <View style={styles.lockNotice}>
                <Text style={styles.lockNoticeText}>
                  🔒 Pesanan sedang diproses driver. Untuk mengubah alamat atau
                  membatalkan pesanan, minta konfirmasi driver melalui Chat
                  terlebih dahulu.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* TOMBOL PESANAN SELESAI OTOMATIS MUNCUL */}
        {sim.stage === "selesai" && (
          <Pressable
            style={styles.finishButton}
            onPress={() =>
              router.replace({
                pathname: "/rating",
                params: { orderId: sim.orderId },
              })
            }
          >
            <Text style={styles.finishButtonText}>
              ✅ Pesanan Selesai — Beri Rating Driver
            </Text>
          </Pressable>
        )}
      </View>

      {/* TIMELINE AKTIVITAS */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Linimasa Pengiriman
        </Text>
        {sim.timeline.map((item) => (
          <View
            key={item.id}
            style={[styles.timelineRow, { borderBottomColor: colors.border }]}
          >
            <View style={styles.timelineDot} />
            <View style={styles.timelineContent}>
              <Text style={[styles.timelineTitle, { color: colors.text }]}>
                {item.title}
              </Text>
              <Text
                style={[styles.timelineDesc, { color: colors.textMuted }]}
              >
                {item.description}
              </Text>
              <Text
                style={[styles.timelineTime, { color: colors.textMuted }]}
              >
                {new Date(item.timestamp).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <LocationPickerModal
        visible={pickerOpen}
        role="destination"
        title="Pilih Titik Lokasi Tujuan"
        initialCoordinate={draftCoord ?? sim.destinationCoord}
        onClose={() => setPickerOpen(false)}
        onConfirm={handleConfirmPinFromModal}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 36 },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  loadingText: { fontSize: 14, fontWeight: "600" },
  emptyTitle: { fontSize: 17, fontWeight: "800" },
  mapCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  mapActionRow: {
    flexDirection: "row",
    padding: 10,
    gap: 8,
  },
  mapActionBtn: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  mapActionText: {
    fontSize: 12,
    fontWeight: "800",
  },
  waitingCard: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1.2,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  waitingTitle: {
    color: "#991B1B",
    fontSize: 15,
    fontWeight: "800",
  },
  waitingDesc: {
    color: "#7F1D1D",
    fontSize: 12,
    lineHeight: 18,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  driverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  driverAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FEF2F2",
    justifyContent: "center",
    alignItems: "center",
  },
  driverAvatarText: { fontSize: 24 },
  driverInfo: { flex: 1, gap: 2 },
  driverName: { fontSize: 15, fontWeight: "800" },
  driverMeta: { fontSize: 12, fontWeight: "600" },
  driverPhone: { fontSize: 12 },
  driverButtons: { flexDirection: "row", gap: 6 },
  chatIconBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    justifyContent: "center",
  },
  chatIconBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  callIconBtn: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 9,
    justifyContent: "center",
    backgroundColor: "#F0FDF4",
  },
  callIconBtnText: { fontSize: 14 },
  dashHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dashBadge: { fontSize: 11, fontWeight: "800" },
  dashTitle: { fontSize: 18, fontWeight: "800" },
  progressPill: {
    backgroundColor: "#0F172A",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  progressPillText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  pauseBanner: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FCD34D",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  pauseBannerTitle: { color: "#92400E", fontSize: 13, fontWeight: "800" },
  pauseBannerSub: { color: "#78350F", fontSize: 12, lineHeight: 17 },
  pauseChatBtn: {
    backgroundColor: "#D97706",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: "flex-start",
    marginTop: 2,
  },
  pauseChatBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  stepsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
  },
  stepItem: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  stepCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  stepIcon: { fontSize: 16 },
  stepLabel: {
    fontSize: 10,
    textAlign: "center",
  },
  metricsBox: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    justifyContent: "space-between",
  },
  metricCol: { alignItems: "center", flex: 1, gap: 2 },
  metricLabel: { fontSize: 11 },
  metricVal: { fontSize: 14, fontWeight: "800" },
  addrSummary: { gap: 4 },
  addrLabel: { fontSize: 12, fontWeight: "600", lineHeight: 17 },
  editBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  editTitle: { fontSize: 13, fontWeight: "800" },
  editInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    minHeight: 54,
  },
  editBtnRow: { flexDirection: "row", gap: 6 },
  editSubBtn: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  editSaveBtn: {
    flex: 1.2,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  controlSection: { gap: 8 },
  controlRow: { flexDirection: "row", gap: 8 },
  controlBtn: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  controlBtnText: { fontSize: 12, fontWeight: "800" },
  lockNotice: {
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    padding: 10,
  },
  lockNoticeText: {
    color: "#475569",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
  },
  finishButton: {
    backgroundColor: "#15803D",
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
  },
  finishButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  timelineRow: {
    flexDirection: "row",
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#C62828",
    marginTop: 5,
  },
  timelineContent: { flex: 1, gap: 2 },
  timelineTitle: { fontSize: 13, fontWeight: "800" },
  timelineDesc: { fontSize: 12, lineHeight: 17 },
  timelineTime: { fontSize: 11 },
  primaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
});
