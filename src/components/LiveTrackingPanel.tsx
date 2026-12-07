import { router } from "expo-router";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  DELIVERY_STAGES,
  type useTruckTracking,
} from "@/hooks/useTruckTracking";
import { useAppTheme } from "@/app/_layout";

type Props = {
  tracking: ReturnType<typeof useTruckTracking>;
  mapSlot: ReactNode;
};

export function LiveTrackingPanel({ tracking, mapSlot }: Props) {
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#262626" : "#FEF2F2",
    primary: "#C62828",
    brandDark: "#1E293B",
    green: "#16A34A",
  };

  const openGoogleMaps = () => {
    const url =
      "https://www.google.com/maps/dir/?api=1" +
      `&origin=${tracking.truckPosition.latitude},${tracking.truckPosition.longitude}` +
      `&destination=${tracking.destinationCoord.latitude},${tracking.destinationCoord.longitude}` +
      "&travelmode=driving";
    void Linking.openURL(url);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* HEADER STATUS PEMANTAUAN REALTIME TRUKKITA */}
      <View style={styles.hero}>
        <View style={styles.heroTopRow}>
          <View style={styles.livePill}>
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor: tracking.gpsEnabled
                    ? "#4ADE80"
                    : tracking.isDriving
                      ? "#FACC15"
                      : "#CBD5E1",
                },
              ]}
            />
            <Text style={styles.livePillText}>
              {tracking.gpsEnabled
                ? "LIVE GPS TERHUBUNG"
                : tracking.isDriving
                  ? "LIVE TRACKING AKTIF"
                  : "SIAP PANTAU REALTIME"}
            </Text>
          </View>
          <Text style={styles.orderCode}>
            #{tracking.selectedOrderId.slice(0, 12).toUpperCase()}
          </Text>
        </View>

        <Text style={styles.heroStatus}>{tracking.statusHeadline}</Text>

        <View style={styles.etaBar}>
          <View style={styles.etaBox}>
            <Text style={styles.etaLabel}>Estimasi Tiba</Text>
            <Text style={styles.etaValue}>
              {tracking.isDelivered ? "Sudah Tiba" : `${tracking.etaMinutes} mnt`}
            </Text>
          </View>
          <View style={styles.etaDivider} />
          <View style={styles.etaBox}>
            <Text style={styles.etaLabel}>Sisa Jarak</Text>
            <Text style={styles.etaValue}>
              {tracking.remainingDistanceKm.toFixed(2)} km
            </Text>
          </View>
          <View style={styles.etaDivider} />
          <View style={styles.etaBox}>
            <Text style={styles.etaLabel}>Kecepatan</Text>
            <Text style={styles.etaValue}>{tracking.currentSpeedKmh} km/j</Text>
          </View>
        </View>
      </View>

      {/* PILIH PESANAN YANG DILACAK (BILA ADA LEBIH DARI 1) */}
      {tracking.orders.length > 0 && (
        <View style={styles.orderSwitcherWrap}>
          <Text style={[styles.miniTitle, { color: colors.secondary }]}>
            PESANAN YANG DIPANTAU:
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {tracking.orders.map((ord) => {
              const active = ord.id === tracking.selectedOrderId;
              return (
                <Pressable
                  key={ord.id}
                  style={[
                    styles.orderChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => tracking.selectOrderToTrack(ord)}
                >
                  <Text
                    style={{
                      color: active ? "#FFFFFF" : colors.text,
                      fontSize: 12,
                      fontWeight: "bold",
                    }}
                  >
                    🚛 {ord.truck_name} • {ord.status}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* INDIKATOR 5 TAHAP PENGIRIMAN TRUKKITA */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.stepperRow}>
          {DELIVERY_STAGES.map((st, idx) => {
            const passed = idx <= tracking.stageIndex;
            const current = idx === tracking.stageIndex;
            return (
              <View key={st.key} style={styles.stepItem}>
                <View
                  style={[
                    styles.stepCircle,
                    {
                      backgroundColor: passed
                        ? idx === 4
                          ? colors.green
                          : colors.primary
                        : isDark
                          ? "#334155"
                          : "#E2E8F0",
                      borderWidth: current ? 2 : 0,
                      borderColor: "#FCA5A5",
                    },
                  ]}
                >
                  <Text style={styles.stepIcon}>{st.icon}</Text>
                </View>
                <Text
                  style={[
                    styles.stepLabel,
                    {
                      color: passed ? colors.text : colors.secondary,
                      fontWeight: current ? "bold" : "600",
                    },
                  ]}
                >
                  {st.label}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.progressHeader}>
          <Text style={[styles.progressLabel, { color: colors.secondary }]}>
            Progres Distribusi Pengantaran
          </Text>
          <Text style={[styles.progressPct, { color: colors.primary }]}>
            {tracking.progressPercent}%
          </Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${tracking.progressPercent}%`,
                backgroundColor: tracking.isDelivered
                  ? colors.green
                  : colors.primary,
              },
            ]}
          />
        </View>
      </View>

      {/* PETA INTERAKTIF (NATIVE MAPVIEW ATAU WEB LEAFLET MAP) */}
      <View style={styles.mapSectionHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Peta GPS & Pergerakan Truk
          </Text>
          <Text style={[styles.sectionSub, { color: colors.secondary }]}>
            {tracking.originLabel} ➔ {tracking.destinationLabel}
          </Text>
        </View>
        {tracking.loadingRoute && (
          <ActivityIndicator size="small" color={colors.primary} />
        )}
      </View>

      <View style={[styles.mapWrapper, { borderColor: colors.border }]}>
        {mapSlot}
      </View>

      {/* TELEMETRI GPS PERANGKAT (MODUL 5 EXPO-LOCATION) */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.gpsHeaderRow}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            📡 Telemetri GPS Realtime (expo-location)
          </Text>
          <View
            style={[
              styles.gpsBadge,
              {
                backgroundColor: tracking.gpsEnabled ? "#DCFCE7" : "#F1F5F9",
              },
            ]}
          >
            <Text
              style={{
                color: tracking.gpsEnabled ? "#166534" : "#475569",
                fontSize: 10,
                fontWeight: "bold",
              }}
            >
              {tracking.gpsEnabled ? "GPS ON" : "GPS STANDBY"}
            </Text>
          </View>
        </View>

        <View style={styles.telemetryGrid}>
          <View style={styles.telemetryCell}>
            <Text style={[styles.teleLabel, { color: colors.secondary }]}>
              Latitude Truk
            </Text>
            <Text style={[styles.teleValue, { color: colors.text }]}>
              {tracking.truckPosition.latitude.toFixed(6)}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={[styles.teleLabel, { color: colors.secondary }]}>
              Longitude Truk
            </Text>
            <Text style={[styles.teleValue, { color: colors.text }]}>
              {tracking.truckPosition.longitude.toFixed(6)}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={[styles.teleLabel, { color: colors.secondary }]}>
              Akurasi GPS
            </Text>
            <Text style={[styles.teleValue, { color: colors.text }]}>
              {tracking.gpsLocation?.coords.accuracy != null
                ? `±${Math.round(tracking.gpsLocation.coords.accuracy)} m`
                : "Rute OSRM"}
            </Text>
          </View>
          <View style={styles.telemetryCell}>
            <Text style={[styles.teleLabel, { color: colors.secondary }]}>
              Izin Lokasi
            </Text>
            <Text style={[styles.teleValue, { color: colors.text }]}>
              {tracking.gpsPermissionStatus}
            </Text>
          </View>
        </View>

        {tracking.gpsError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {tracking.gpsError}</Text>
          </View>
        )}

        {tracking.routeMessage && (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>ℹ️ {tracking.routeMessage}</Text>
          </View>
        )}

        {tracking.syncNotice && (
          <View style={styles.successBox}>
            <Text style={styles.successText}>✓ {tracking.syncNotice}</Text>
          </View>
        )}

        <View style={styles.gpsBtnRow}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.gpsActionBtn,
              {
                backgroundColor: tracking.gpsEnabled ? "#16A34A" : "#0F172A",
              },
            ]}
            onPress={() => void tracking.toggleLiveGps()}
            disabled={tracking.gpsLoading}
          >
            {tracking.gpsLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.gpsActionText}>
                {tracking.gpsEnabled
                  ? "● Matikan GPS Live"
                  : "📡 Aktifkan GPS Live"}
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[styles.gpsSecondaryBtn, { borderColor: colors.border }]}
            onPress={() => void tracking.setCustomerPinToMyGps()}
            disabled={tracking.gpsLoading}
          >
            <Text style={[styles.gpsSecondaryText, { color: colors.text }]}>
              📍 Tujuan = GPS Saya
            </Text>
          </Pressable>
        </View>
      </View>

      {/* KARTU PENGEMUDI & ARMADA TRUKKITA */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.driverRow}>
          <View style={styles.driverAvatar}>
            <Text style={{ fontSize: 24 }}>👨‍✈️</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.driverName, { color: colors.text }]}>
              Budi Santoso • Driver TrukKita
            </Text>
            <Text style={[styles.driverMeta, { color: colors.secondary }]}>
              {tracking.truckName} ({tracking.truckCapacity}) • Plat N 8421 AB
            </Text>
            <Text style={styles.driverRating}>
              ⭐ 4.9 • 320+ pengiriman tepat waktu
            </Text>
          </View>
          <Pressable
            style={styles.mapsMiniBtn}
            onPress={openGoogleMaps}
            accessibilityRole="button"
          >
            <Text style={styles.mapsMiniText}>Maps ↗</Text>
          </Pressable>
        </View>
      </View>

      {/* KONTROL PERJALANAN DARI AWAL HINGGA SELESAI */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          🎮 Kontrol Pemantauan Pengiriman
        </Text>
        <Text style={[styles.sectionSub, { color: colors.secondary }]}>
          Pantau perjalanan truk dari gudang sampai tiba di tempat konsumen.
        </Text>

        <Pressable
          accessibilityRole="button"
          style={[
            styles.primaryBtn,
            {
              backgroundColor: tracking.isDriving ? "#D97706" : colors.primary,
            },
          ]}
          onPress={() => void tracking.startOrToggleDelivery()}
        >
          <Text style={styles.primaryBtnText}>
            {tracking.isDriving
              ? "⏸ Jeda Pergerakan Truk"
              : tracking.isDelivered
                ? "↻ Ulangi Rute Pengiriman"
                : "🚚 Berangkatkan & Pantau Realtime"}
          </Text>
        </Pressable>

        <View style={styles.controlGrid}>
          <Pressable
            accessibilityRole="button"
            style={[styles.secondaryBtn, { borderColor: colors.border }]}
            onPress={tracking.advanceTruckStep}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
              ➜ Majukan Posisi
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[styles.secondaryBtn, { borderColor: colors.border }]}
            onPress={tracking.refreshRoute}
            disabled={tracking.loadingRoute}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
              {tracking.loadingRoute ? "Memuat..." : "↻ Refresh Rute OSRM"}
            </Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          style={[
            styles.completeBtn,
            tracking.isUpdatingOrder && { opacity: 0.6 },
          ]}
          onPress={() => void tracking.confirmArrivedAndComplete()}
          disabled={tracking.isUpdatingOrder}
        >
          {tracking.isUpdatingOrder ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.completeBtnText}>
              ✅ Konfirmasi Barang Tiba & Selesai
            </Text>
          )}
        </Pressable>

        {/* TOMBOL LANJUT KE MODUL 5 LAINNYA (UNBOXING & BUKTI DOKUMEN) */}
        <View style={styles.nextStepRow}>
          <Pressable
            accessibilityRole="button"
            style={styles.unboxingLinkBtn}
            onPress={() =>
              router.push({
                pathname: "/unboxing",
                params: {
                  orderId: tracking.selectedOrderId,
                  truckName: tracking.truckName,
                },
              })
            }
          >
            <Text style={styles.unboxingLinkText}>
              📸 Unboxing & Nilai Barang
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={styles.docLinkBtn}
            onPress={() =>
              router.push({
                pathname: "/dokumen",
                params: {
                  orderId: tracking.selectedOrderId,
                  truckName: tracking.truckName,
                },
              })
            }
          >
            <Text style={styles.docLinkText}>📄 Upload Bukti ke Penjual</Text>
          </Pressable>
        </View>
      </View>

      {/* RIWAYAT STATUS PENGIRIMAN (LINIMASA VERTIKAL) */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          🕒 Riwayat Status Perjalanan (Realtime Timeline)
        </Text>
        <View style={styles.timelineList}>
          {tracking.timeline.map((item, idx) => {
            const isTop = idx === 0;
            return (
              <View key={item.id} style={styles.timelineRow}>
                <View style={styles.timelineLeft}>
                  <View
                    style={[
                      styles.timelineDot,
                      {
                        backgroundColor: isTop
                          ? colors.primary
                          : isDark
                            ? "#475569"
                            : "#CBD5E1",
                      },
                    ]}
                  />
                  {idx < tracking.timeline.length - 1 && (
                    <View
                      style={[
                        styles.timelineLine,
                        { backgroundColor: colors.border },
                      ]}
                    />
                  )}
                </View>
                <View style={styles.timelineBody}>
                  <View style={styles.timelineTitleRow}>
                    <Text
                      style={[
                        styles.timelineTitle,
                        { color: isTop ? colors.primary : colors.text },
                      ]}
                    >
                      {item.stageTitle}
                    </Text>
                    {item.isLiveGps && (
                      <Text style={styles.gpsTag}>LIVE GPS</Text>
                    )}
                  </View>
                  <Text
                    style={[styles.timelineDesc, { color: colors.secondary }]}
                  >
                    {item.description}
                  </Text>
                  <Text
                    style={[styles.timelineTime, { color: colors.secondary }]}
                  >
                    {new Date(item.timestamp).toLocaleString("id-ID", {
                      dateStyle: "short",
                      timeStyle: "medium",
                    })}{" "}
                    • {item.progressPercent}%
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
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
  hero: {
    backgroundColor: "#1E293B",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    gap: 6,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  livePillText: { color: "#FFFFFF", fontSize: 10, fontWeight: "bold" },
  orderCode: { color: "#94A3B8", fontSize: 11, fontWeight: "bold" },
  heroStatus: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
    lineHeight: 27,
  },
  etaBar: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 14,
  },
  etaBox: { flex: 1, alignItems: "center" },
  etaLabel: { color: "#CBD5E1", fontSize: 10 },
  etaValue: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold", marginTop: 3 },
  etaDivider: { width: 1, backgroundColor: "rgba(255,255,255,0.18)" },
  orderSwitcherWrap: { marginHorizontal: 16, marginTop: 14 },
  miniTitle: { fontSize: 10, fontWeight: "bold", marginBottom: 6 },
  orderChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  stepperRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  stepItem: { alignItems: "center", flex: 1 },
  stepCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIcon: { fontSize: 16 },
  stepLabel: { fontSize: 10, marginTop: 5, textAlign: "center" },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  progressLabel: { fontSize: 12 },
  progressPct: { fontSize: 13, fontWeight: "bold" },
  progressTrack: { height: 8, borderRadius: 6, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 6 },
  mapSectionHeader: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  sectionTitle: { fontSize: 16, fontWeight: "bold" },
  sectionSub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  mapWrapper: {
    marginHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
  },
  gpsHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  cardTitle: { fontSize: 14, fontWeight: "bold" },
  gpsBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  telemetryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  telemetryCell: {
    width: "47%",
  },
  teleLabel: { fontSize: 11 },
  teleValue: { fontSize: 13, fontWeight: "bold", marginTop: 2 },
  errorBox: {
    marginTop: 10,
    padding: 9,
    borderRadius: 8,
    backgroundColor: "#FEE2E2",
  },
  errorText: { color: "#991B1B", fontSize: 12 },
  warnBox: {
    marginTop: 10,
    padding: 9,
    borderRadius: 8,
    backgroundColor: "#FEF3C7",
  },
  warnText: { color: "#92400E", fontSize: 12 },
  successBox: {
    marginTop: 10,
    padding: 9,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
  },
  successText: { color: "#166534", fontSize: 12, fontWeight: "600" },
  gpsBtnRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  gpsActionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  gpsActionText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  gpsSecondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  gpsSecondaryText: { fontSize: 12, fontWeight: "bold" },
  driverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  driverAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  driverName: { fontSize: 14, fontWeight: "bold" },
  driverMeta: { fontSize: 12, marginTop: 2 },
  driverRating: { color: "#D97706", fontSize: 11, fontWeight: "600", marginTop: 3 },
  mapsMiniBtn: {
    borderWidth: 1,
    borderColor: "#C62828",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  mapsMiniText: { color: "#C62828", fontSize: 11, fontWeight: "bold" },
  primaryBtn: {
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold" },
  controlGrid: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  secondaryBtnText: { fontSize: 12, fontWeight: "bold" },
  completeBtn: {
    marginTop: 10,
    backgroundColor: "#16A34A",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  completeBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  nextStepRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  unboxingLinkBtn: {
    flex: 1,
    backgroundColor: "#FEF3C7",
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  unboxingLinkText: { color: "#92400E", fontSize: 12, fontWeight: "bold" },
  docLinkBtn: {
    flex: 1,
    backgroundColor: "#ECFDF5",
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  docLinkText: { color: "#065F46", fontSize: 12, fontWeight: "bold" },
  timelineList: { marginTop: 12 },
  timelineRow: { flexDirection: "row" },
  timelineLeft: { width: 24, alignItems: "center" },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  timelineLine: { width: 2, flex: 1, marginVertical: 2 },
  timelineBody: { flex: 1, paddingBottom: 14, paddingLeft: 6 },
  timelineTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  timelineTitle: { fontSize: 13, fontWeight: "bold" },
  gpsTag: {
    backgroundColor: "#DCFCE7",
    color: "#166534",
    fontSize: 9,
    fontWeight: "bold",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  timelineDesc: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  timelineTime: { fontSize: 10, marginTop: 3 },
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
