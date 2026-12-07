import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAppTheme } from "./_layout";
import { useAuth } from "../contexts/AuthContext";
import { createOrder } from "../services/orderService";

export default function DetailScreen() {
  const params = useLocalSearchParams<{
    name?: string | string[];
    capacity?: string | string[];
    price?: string | string[];
  }>();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  const namaTruk = Array.isArray(params.name) ? params.name[0] : params.name;
  const kapasitasParam = Array.isArray(params.capacity)
    ? params.capacity[0]
    : params.capacity;
  const hargaParam = Array.isArray(params.price)
    ? params.price[0]
    : params.price;

  const detail = useMemo(
    () => ({
      name: namaTruk || "Pickup",
      capacity: kapasitasParam || "± 1 Ton",
      price: Number(hargaParam) > 0 ? Number(hargaParam) : 200000,
    }),
    [namaTruk, kapasitasParam, hargaParam]
  );

  const [jumlahPesanan, setJumlahPesanan] = useState(1);
  const [originAddress, setOriginAddress] = useState(
    "Gudang Logistik Pusat TrukKita, Malang"
  );
  const [destinationAddress, setDestinationAddress] = useState(
    "Jl. Soekarno Hatta No. 9, Lowokwaru, Malang"
  );
  const [notes, setNotes] = useState("");
  const [isOrdering, setIsOrdering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalHarga = detail.price * jumlahPesanan;
  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#222222",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    primary: "#C62828",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#2A2A2A" : "#F1F5F9",
    inputBg: isDark ? "#141414" : "#F8FAFC",
  };
  const formatRupiah = (nominal: number) =>
    `Rp${nominal.toLocaleString("id-ID")}`;

  const handlePesan = async () => {
    setErrorMessage(null);

    if (!destinationAddress.trim()) {
      setErrorMessage("Alamat tujuan pengiriman wajib diisi.");
      return;
    }

    setIsOrdering(true);
    try {
      const order = await createOrder(
        {
          truck_name: detail.name,
          capacity: detail.capacity,
          price: detail.price,
          quantity: jumlahPesanan,
          total_price: totalHarga,
          origin_address: originAddress.trim(),
          destination_address: destinationAddress.trim(),
          notes: notes.trim() || undefined,
        },
        auth.user?.id
      );

      router.push({
        pathname: "/riwayat",
        params: {
          name: order.truck_name,
          capacity: order.capacity,
          price: String(order.price),
          quantity: String(order.quantity),
          total: String(order.total_price),
        },
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat memproses pesanan Anda."
      );
    } finally {
      setIsOrdering(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Text style={styles.ikon}>🚛</Text>
        <Text style={styles.judul}>{detail.name}</Text>
        <Text style={styles.subjudul}>Detail Pilihan Truk TrukKita</Text>
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Text style={[styles.label, { color: colors.secondary }]}>
          Jenis Truk
        </Text>
        <Text style={[styles.nilai, { color: colors.text }]}>
          {detail.name}
        </Text>

        <Text style={[styles.label, { color: colors.secondary }]}>
          Kapasitas Muatan
        </Text>
        <Text style={[styles.nilai, { color: colors.text }]}>
          {detail.capacity}
        </Text>

        <Text style={[styles.label, { color: colors.secondary }]}>
          Harga per Pesanan
        </Text>
        <Text style={[styles.harga, { color: colors.primary }]}>
          {formatRupiah(detail.price)}
        </Text>

        <View style={[styles.garis, { backgroundColor: colors.border }]} />

        <Text style={[styles.label, { color: colors.secondary }]}>
          Jumlah Armada (Unit)
        </Text>
        <View style={styles.jumlahContainer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kurangi jumlah pesanan"
            style={[
              styles.tombolJumlah,
              { backgroundColor: colors.soft, borderColor: colors.border },
            ]}
            onPress={() => setJumlahPesanan((jumlah) => Math.max(1, jumlah - 1))}
          >
            <Text style={[styles.teksTombolJumlah, { color: colors.text }]}>
              −
            </Text>
          </Pressable>
          <Text style={[styles.jumlah, { color: colors.text }]}>
            {jumlahPesanan}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tambah jumlah pesanan"
            style={[
              styles.tombolJumlah,
              { backgroundColor: colors.soft, borderColor: colors.border },
            ]}
            onPress={() =>
              setJumlahPesanan((jumlah) => Math.min(99, jumlah + 1))
            }
          >
            <Text style={[styles.teksTombolJumlah, { color: colors.text }]}>
              +
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { color: colors.secondary }]}>
          Lokasi Muat / Gudang Asal
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          value={originAddress}
          onChangeText={setOriginAddress}
          placeholder="Masukkan lokasi muat..."
          placeholderTextColor={colors.secondary}
        />

        <Text style={[styles.label, { color: colors.secondary }]}>
          Alamat Tujuan Pengiriman
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          value={destinationAddress}
          onChangeText={setDestinationAddress}
          placeholder="Masukkan alamat tujuan konsumen..."
          placeholderTextColor={colors.secondary}
        />

        <Text style={[styles.label, { color: colors.secondary }]}>
          Catatan Muatan (Opsional)
        </Text>
        <TextInput
          style={[
            styles.input,
            styles.textArea,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          value={notes}
          onChangeText={setNotes}
          placeholder="Contoh: 5 ton pasir, butuh terpal penutup"
          placeholderTextColor={colors.secondary}
          multiline
          numberOfLines={2}
        />

        <Text style={[styles.label, { color: colors.secondary }]}>
          Total Biaya
        </Text>
        <Text style={[styles.total, { color: colors.primary }]}>
          {formatRupiah(totalHarga)}
        </Text>
        <Text style={[styles.catatan, { color: colors.secondary }]}>
          Pesanan akan disimpan melalui operasi INSERT ke basis data cloud
          Supabase dengan perlindungan Row Level Security (RLS).
        </Text>

        {errorMessage && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={isOrdering}
          style={[styles.tombolPesan, isOrdering && styles.tombolDisabled]}
          onPress={handlePesan}
        >
          {isOrdering ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.teksTombolPesan}>
              Buat Pesanan Sekarang (INSERT Cloud)
            </Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={styles.tombolKembali}
          onPress={() => router.back()}
        >
          <Text style={[styles.teksKembali, { color: colors.secondary }]}>
            Kembali
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 28 },
  header: { backgroundColor: "#1E293B", padding: 28, alignItems: "center" },
  ikon: { fontSize: 56, marginBottom: 8 },
  judul: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#FFFFFF",
    textAlign: "center",
  },
  subjudul: {
    fontSize: 14,
    color: "#CBD5E1",
    marginTop: 6,
    textAlign: "center",
  },
  card: { margin: 16, padding: 20, borderRadius: 16, borderWidth: 1 },
  label: { fontSize: 13, marginTop: 14, fontWeight: "600" },
  nilai: { fontSize: 17, fontWeight: "bold", marginTop: 4 },
  harga: { fontSize: 19, fontWeight: "bold", marginTop: 4 },
  garis: { height: 1, marginVertical: 16 },
  jumlahContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    marginBottom: 4,
  },
  tombolJumlah: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  teksTombolJumlah: { fontSize: 24, fontWeight: "bold" },
  jumlah: { fontSize: 20, fontWeight: "bold", marginHorizontal: 25 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginTop: 6,
  },
  textArea: {
    minHeight: 68,
    textAlignVertical: "top",
  },
  total: { fontSize: 25, fontWeight: "bold", marginTop: 5 },
  catatan: { fontSize: 12, lineHeight: 18, marginTop: 10 },
  errorBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#FEE2E2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  errorText: { color: "#991B1B", fontSize: 13, fontWeight: "600" },
  tombolPesan: {
    backgroundColor: "#C62828",
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 20,
  },
  tombolDisabled: {
    opacity: 0.6,
  },
  teksTombolPesan: { color: "#FFFFFF", fontSize: 15, fontWeight: "bold" },
  tombolKembali: { padding: 13, alignItems: "center", marginTop: 5 },
  teksKembali: { fontWeight: "bold" },
});
