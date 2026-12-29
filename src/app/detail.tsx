import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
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

import {
  LocationPickerModal,
  type PickerRole,
} from "../components/LocationPickerModal";
import { useAppState } from "../contexts/AppStateContext";
import { useAuth } from "../contexts/AuthContext";
import { notifyAdminsOfUserActivity } from "../services/adminControlService";
import { createOrder, type PaymentMethod } from "../services/orderService";
import {
  CUSTOMER_DESTINATION,
  DEFAULT_PANGKALAN_COORD,
  PANGKALAN_PRESETS,
  type PangkalanPreset,
  TRUCK_START,
} from "../services/trackingService";
import type { MapCoordinate } from "../types/tracking";
import { verifyRouteServiceAvailability } from "../utils/asyncUtils";
import { useAppTheme } from "./_layout";

const PAYMENT_METHODS: {
  id: PaymentMethod;
  label: string;
  desc: string;
  icon: string;
}[] = [
  {
    id: "Saldo TrukKita",
    label: "Saldo TrukKita",
    desc: "Potong saldo langsung & otomatis",
    icon: "💳",
  },
  {
    id: "QRIS",
    label: "QRIS",
    desc: "Scan QR instan semua bank & e-wallet",
    icon: "📱",
  },
  {
    id: "Virtual Account",
    label: "Virtual Account",
    desc: "BCA, Mandiri, BNI, BRI",
    icon: "🏦",
  },
  {
    id: "Kartu Debit",
    label: "Kartu Debit",
    desc: "Visa / Mastercard / GPN",
    icon: "💠",
  },
  {
    id: "E-Wallet",
    label: "E-Wallet",
    desc: "GoPay, OVO, DANA, ShopeePay, LinkAja",
    icon: "👛",
  },
  {
    id: "Bayar di Tempat",
    label: "Bayar di Tempat",
    desc: "Bayar tunai saat barang sampai",
    icon: "💵",
  },
];

export default function DetailScreen() {
  const { name, capacity, price } = useLocalSearchParams<{
    name?: string;
    capacity?: string;
    price?: string;
  }>();

  const { themeMode } = useAppTheme();
  const { user } = useAuth();
  const { walletBalance } = useAppState();
  const isDark = themeMode === "dark";

  const truckName = name || "Pickup";
  const truckCapacity = capacity || "± 1 Ton";
  const basePrice = Number(price) || 200000;

  const [originAddress, setOriginAddress] = useState(
    "Gudang Logistik Pusat TrukKita, Malang"
  );
  const [originCoord, setOriginCoord] = useState<MapCoordinate>(TRUCK_START);

  const [destinationAddress, setDestinationAddress] = useState(
    "Jl. Soekarno Hatta No. 9, Lowokwaru, Malang"
  );
  const [destinationCoord, setDestinationCoord] =
    useState<MapCoordinate>(CUSTOMER_DESTINATION);

  const [pangkalanAddress, setPangkalanAddress] = useState("");
  const [pangkalanCoord, setPangkalanCoord] = useState<MapCoordinate>(
    DEFAULT_PANGKALAN_COORD
  );

  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerRole, setPickerRole] = useState<PickerRole>("destination");
  const [routeReadyLabel, setRouteReadyLabel] = useState("Memeriksa peta...");

  useEffect(() => {
    let active = true;
    verifyRouteServiceAvailability()
      .then((status) => {
        if (active) setRouteReadyLabel(`🟢 ${status}`);
      })
      .catch(() => {
        if (active) setRouteReadyLabel("🟡 Mode Peta Lokal Siap");
      });
    return () => {
      active = false;
    };
  }, []);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondaryText: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    inputBg: isDark ? "#252525" : "#F8FAFC",
    primary: "#C62828",
  };

  const formatRupiah = (nominal: number) =>
    `Rp${nominal.toLocaleString("id-ID")}`;

  const canSubmit =
    originAddress.trim().length > 0 &&
    destinationAddress.trim().length > 0 &&
    paymentMethod !== null &&
    !isSubmitting;

  const openPickerFor = (role: PickerRole) => {
    setPickerRole(role);
    setPickerVisible(true);
  };

  const pickerInitialCoord =
    pickerRole === "origin"
      ? originCoord
      : pickerRole === "destination"
        ? destinationCoord
        : pangkalanCoord;

  const pickerTitle =
    pickerRole === "origin"
      ? "Pilih Lokasi Muat / Gudang Asal"
      : pickerRole === "destination"
        ? "Pilih Alamat Tujuan Pengiriman"
        : "Pilih Lokasi Pangkalan Kendaraan";

  const handleConfirmPin = (coord: MapCoordinate, resolvedAddress: string) => {
    if (pickerRole === "origin") {
      setOriginCoord(coord);
      setOriginAddress(resolvedAddress);
    } else if (pickerRole === "destination") {
      setDestinationCoord(coord);
      setDestinationAddress(resolvedAddress);
    } else {
      setPangkalanCoord(coord);
      setPangkalanAddress(resolvedAddress);
    }
    setPickerVisible(false);
  };

  const handleSelectPangkalanPreset = (preset: PangkalanPreset) => {
    setPangkalanAddress(preset.address);
    setPangkalanCoord(preset.coordinate);
  };

  const handleCreateOrder = async () => {
    if (!canSubmit || !paymentMethod) return;

    setIsSubmitting(true);
    try {
      const created = await createOrder({
        truck_name: truckName,
        capacity: truckCapacity,
        price: basePrice,
        quantity: 1,
        total_price: basePrice,
        origin_address: originAddress.trim(),
        destination_address: destinationAddress.trim(),
        pangkalan_address: pangkalanAddress.trim() || undefined,
        origin_coord: originCoord,
        destination_coord: destinationCoord,
        pangkalan_coord: pangkalanAddress.trim()
          ? pangkalanCoord
          : DEFAULT_PANGKALAN_COORD,
        payment_method: paymentMethod,
        notes: notes.trim() || undefined,
      });

      void notifyAdminsOfUserActivity({
        actorUserId: user?.id,
        actorEmail: user?.email ?? undefined,
        orderId: created.id,
        title: `Draft Pesanan ${truckName} Dibuat`,
        body: `${user?.email || "Pelanggan"} membuat pesanan ${truckName} menuju ${destinationAddress.trim()} (${paymentMethod}).`,
        eventType: "order_draft_created",
        screen: "/admin",
      });

      router.push({
        pathname: "/pembayaran",
        params: { orderId: created.id },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Gagal membuat pesanan.";
      Alert.alert("Gagal Membuat Pesanan", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* RINGKASAN ARMADA (TETAP 1 UNIT PER PESANAN) */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.truckHeader}>
          <View style={styles.truckBadge}>
            <Text style={styles.truckBadgeText}>1 Unit / Pesanan</Text>
          </View>
          <Text style={[styles.truckPrice, { color: colors.primary }]}>
            {formatRupiah(basePrice)}
          </Text>
        </View>

        <Text style={[styles.truckTitle, { color: colors.text }]}>
          🚚 {truckName}
        </Text>
        <Text style={[styles.truckSub, { color: colors.secondaryText }]}>
          Kapasitas Muatan: {truckCapacity} • Layanan pengantaran langsung 1
          armada khusus pesanan Anda
        </Text>
      </View>

      {/* FORM LOKASI PENGIRIMAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Titik Penjemputan & Pengiriman
        </Text>
        <Text style={[styles.sectionHint, { color: colors.secondaryText }]}>
          Tekan ikon 📍 di sebelah kiri untuk memilih titik di peta, atau ketik
          alamat secara langsung. ({routeReadyLabel})
        </Text>

        {/* LOKASI MUAT / GUDANG ASAL */}
        <Text style={[styles.inputLabel, { color: colors.text }]}>
          Lokasi Muat / Gudang Asal *
        </Text>
        <View style={styles.addressRow}>
          <Pressable
            style={[styles.pinButton, { borderColor: colors.primary }]}
            onPress={() => openPickerFor("origin")}
            accessibilityLabel="Pilih lokasi muat di peta"
          >
            <Text style={styles.pinButtonIcon}>📍</Text>
          </Pressable>
          <TextInput
            style={[
              styles.addressInput,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={originAddress}
            onChangeText={setOriginAddress}
            placeholder="Masukkan alamat pengambilan barang..."
            placeholderTextColor={colors.secondaryText}
            multiline
          />
        </View>

        {/* ALAMAT TUJUAN PENGIRIMAN */}
        <Text style={[styles.inputLabel, { color: colors.text }]}>
          Alamat Tujuan Pengiriman *
        </Text>
        <View style={styles.addressRow}>
          <Pressable
            style={[styles.pinButton, { borderColor: "#15803D" }]}
            onPress={() => openPickerFor("destination")}
            accessibilityLabel="Pilih alamat tujuan di peta"
          >
            <Text style={styles.pinButtonIcon}>📍</Text>
          </Pressable>
          <TextInput
            style={[
              styles.addressInput,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={destinationAddress}
            onChangeText={setDestinationAddress}
            placeholder="Masukkan alamat tujuan pengiriman..."
            placeholderTextColor={colors.secondaryText}
            multiline
          />
        </View>

        {/* LOKASI PANGKALAN KENDARAAN (OPSIONAL) */}
        <Text style={[styles.inputLabel, { color: colors.text }]}>
          Lokasi Pangkalan Kendaraan (Opsional)
        </Text>
        <Text style={[styles.miniHint, { color: colors.secondaryText }]}>
          Pilih atau petakan pangkalan tempat armada bersiaga (terminal, pasar,
          atau pelabuhan).
        </Text>
        <View style={styles.presetRow}>
          {PANGKALAN_PRESETS.map((preset) => {
            const active = pangkalanAddress === preset.address;
            return (
              <Pressable
                key={preset.id}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? "#EFF6FF" : colors.inputBg,
                    borderColor: active ? "#1D4ED8" : colors.border,
                  },
                ]}
                onPress={() => handleSelectPangkalanPreset(preset)}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    { color: active ? "#1D4ED8" : colors.text },
                  ]}
                >
                  🏁 {preset.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.addressRow}>
          <Pressable
            style={[styles.pinButton, { borderColor: "#1D4ED8" }]}
            onPress={() => openPickerFor("pangkalan")}
            accessibilityLabel="Pilih lokasi pangkalan di peta"
          >
            <Text style={styles.pinButtonIcon}>📍</Text>
          </Pressable>
          <TextInput
            style={[
              styles.addressInput,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={pangkalanAddress}
            onChangeText={setPangkalanAddress}
            placeholder="Opsional: nama terminal, pasar, pelabuhan..."
            placeholderTextColor={colors.secondaryText}
            multiline
          />
        </View>

        {/* CATATAN MUATAN */}
        <Text style={[styles.inputLabel, { color: colors.text }]}>
          Catatan Muatan (Opsional)
        </Text>
        <TextInput
          style={[
            styles.notesInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          value={notes}
          onChangeText={setNotes}
          placeholder="Contoh: 5 ton pasir, butuh terpal penutup"
          placeholderTextColor={colors.secondaryText}
          multiline
        />
      </View>

      {/* METODE PEMBAYARAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.paymentHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Metode Pembayaran *
          </Text>
          <Pressable onPress={() => router.push("/topup")}>
            <Text style={styles.topUpLink}>+ Isi Saldo</Text>
          </Pressable>
        </View>

        <View style={styles.paymentList}>
          {PAYMENT_METHODS.map((method) => {
            const selected = paymentMethod === method.id;
            const isWallet = method.id === "Saldo TrukKita";
            return (
              <Pressable
                key={method.id}
                style={[
                  styles.paymentItem,
                  {
                    backgroundColor: selected ? "#FEF2F2" : colors.inputBg,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setPaymentMethod(method.id)}
              >
                <Text style={styles.paymentIcon}>{method.icon}</Text>
                <View style={styles.paymentInfo}>
                  <Text
                    style={[
                      styles.paymentTitle,
                      { color: selected ? colors.primary : colors.text },
                    ]}
                  >
                    {method.label}
                  </Text>
                  <Text
                    style={[
                      styles.paymentDesc,
                      { color: colors.secondaryText },
                    ]}
                  >
                    {isWallet
                      ? `Saldo tersedia: ${formatRupiah(walletBalance)}`
                      : method.desc}
                  </Text>
                </View>
                <View
                  style={[
                    styles.radioOuter,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {selected && (
                    <View
                      style={[
                        styles.radioInner,
                        { backgroundColor: colors.primary },
                      ]}
                    />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* RINGKASAN BIAYA & TOMBOL BUAT PESANAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: colors.secondaryText }]}>
            Total Biaya (1 Unit {truckName})
          </Text>
          <Text style={[styles.totalValue, { color: colors.primary }]}>
            {formatRupiah(basePrice)}
          </Text>
        </View>

        {(!originAddress.trim() ||
          !destinationAddress.trim() ||
          !paymentMethod) && (
          <Text style={styles.lockHint}>
            Lengkapi lokasi muat, alamat tujuan, dan pilih metode pembayaran
            untuk melanjutkan.
          </Text>
        )}

        <Pressable
          style={[
            styles.submitButton,
            {
              backgroundColor: canSubmit ? colors.primary : "#94A3B8",
            },
          ]}
          disabled={!canSubmit}
          onPress={handleCreateOrder}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitButtonText}>Buat Pesanan Sekarang</Text>
          )}
        </Pressable>
      </View>

      <LocationPickerModal
        visible={pickerVisible}
        role={pickerRole}
        title={pickerTitle}
        initialCoordinate={pickerInitialCoord}
        onClose={() => setPickerVisible(false)}
        onConfirm={handleConfirmPin}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 34 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  truckHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  truckBadge: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  truckBadgeText: {
    color: "#B91C1C",
    fontSize: 11,
    fontWeight: "800",
  },
  truckPrice: {
    fontSize: 20,
    fontWeight: "800",
  },
  truckTitle: {
    fontSize: 20,
    fontWeight: "800",
  },
  truckSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  sectionHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginTop: 4,
  },
  miniHint: {
    fontSize: 11,
    lineHeight: 15,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pinButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  pinButtonIcon: {
    fontSize: 20,
  },
  addressInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 46,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 68,
    textAlignVertical: "top",
  },
  paymentHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  topUpLink: {
    color: "#C62828",
    fontSize: 13,
    fontWeight: "800",
  },
  paymentList: {
    gap: 8,
  },
  paymentItem: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.2,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  paymentIcon: {
    fontSize: 20,
  },
  paymentInfo: {
    flex: 1,
    gap: 2,
  },
  paymentTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  paymentDesc: {
    fontSize: 11,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: "700",
  },
  totalValue: {
    fontSize: 22,
    fontWeight: "800",
  },
  lockHint: {
    color: "#B45309",
    fontSize: 12,
    fontWeight: "600",
    backgroundColor: "#FEF3C7",
    padding: 10,
    borderRadius: 10,
  },
  submitButton: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 2,
  },
  submitButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
});
