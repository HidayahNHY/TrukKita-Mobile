import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAppTheme } from "./_layout";
import { useAuth } from "../contexts/AuthContext";
import {
  createOrder,
  deleteOrder,
  fetchOrders,
  type OrderStatus,
  type TruckOrder,
  updateOrder,
  updateOrderStatus,
} from "../services/orderService";
import { triggerHaptic } from "../utils/haptics";

type FilterTab = "Semua" | "Aktif" | "Selesai" | "Dibatalkan";

type ConfirmModalState =
  | { type: "cancel"; order: TruckOrder }
  | { type: "delete"; order: TruckOrder }
  | null;

const TRUCK_OPTIONS = [
  { name: "Pickup", capacity: "± 1 Ton", price: 200000 },
  { name: "Colt Diesel", capacity: "± 4 Ton", price: 350000 },
  { name: "Fuso", capacity: "± 8 Ton", price: 600000 },
  { name: "Tronton", capacity: "± 15 Ton", price: 900000 },
];

const STATUS_OPTIONS: OrderStatus[] = [
  "Menunggu Konfirmasi",
  "Diproses",
  "Dalam Pengiriman",
  "Selesai",
  "Dibatalkan",
];

export default function RiwayatScreen() {
  const params = useLocalSearchParams<{
    name?: string | string[];
  }>();

  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Modal Konfirmasi Cross-Platform (Web, Android, iOS)
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>(null);

  // Modal Edit (UPDATE)
  const [editingOrder, setEditingOrder] = useState<TruckOrder | null>(null);
  const [editQty, setEditQty] = useState(1);
  const [editOrigin, setEditOrigin] = useState("");
  const [editDestination, setEditDestination] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editStatus, setEditStatus] = useState<OrderStatus>(
    "Menunggu Konfirmasi"
  );
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Modal Tambah Pesanan Cepat (INSERT)
  const [createVisible, setCreateVisible] = useState(false);
  const [selectedTruckIdx, setSelectedTruckIdx] = useState(2);
  const [newQty, setNewQty] = useState(1);
  const [newOrigin, setNewOrigin] = useState(
    "Gudang Logistik Pusat TrukKita, Malang"
  );
  const [newDestination, setNewDestination] = useState(
    "Jl. Ijen No. 12, Klojen, Malang"
  );
  const [newNotes, setNewNotes] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#262626" : "#F1F5F9",
    primary: "#C62828",
    cardBg: isDark ? "#18181B" : "#FFFFFF",
    inputBg: isDark ? "#121214" : "#F8FAFC",
  };

  const formatRupiah = (nominal: number) =>
    `Rp${nominal.toLocaleString("id-ID")}`;

  // SELECT: Memuat daftar pesanan dari Supabase
  const loadData = useCallback(async (showIndicator = true) => {
    if (showIndicator) setIsLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchOrders();
      setOrders(data);
    } catch (error) {
      setErrorBanner(
        error instanceof Error
          ? error.message
          : "Gagal mengambil data pesanan dari database."
      );
    } finally {
      if (showIndicator) setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchOrders()
      .then((data) => {
        if (active) setOrders(data);
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorBanner(
            error instanceof Error
              ? error.message
              : "Gagal mengambil data pesanan dari database."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const onRefresh = () => {
    setIsRefreshing(true);
    setActionMessage(null);
    void loadData(false);
  };

  // UPDATE (Pembatalan Pesanan) dengan Optimistic UI & Rollback
  const confirmCancelOrder = async () => {
    if (!confirmModal || confirmModal.type !== "cancel") return;
    const order = confirmModal.order;
    setConfirmModal(null);
    setErrorBanner(null);
    setBusyOrderId(order.id);

    const previousOrders = [...orders];
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id ? { ...o, status: "Dibatalkan" as OrderStatus } : o
      )
    );

    const result = await updateOrderStatus(order.id, "Dibatalkan");
    setBusyOrderId(null);

    if (!result.ok) {
      setOrders(previousOrders);
      await triggerHaptic("error");
      setErrorBanner(
        result.error ?? "Gagal membatalkan pesanan di database cloud."
      );
      return;
    }

    await triggerHaptic("warning");
    setActionMessage(
      `UPDATE berhasil: Pesanan ${order.truck_name} telah dibatalkan.`
    );
  };

  // DELETE (Penghapusan Pesanan Permanen) dengan Optimistic UI & Rollback
  const confirmDeleteOrder = async () => {
    if (!confirmModal || confirmModal.type !== "delete") return;
    const order = confirmModal.order;
    setConfirmModal(null);
    setErrorBanner(null);
    setBusyOrderId(order.id);

    const previousOrders = [...orders];
    setOrders((prev) => prev.filter((o) => o.id !== order.id));

    const result = await deleteOrder(order.id);
    setBusyOrderId(null);

    if (!result.ok) {
      setOrders(previousOrders);
      await triggerHaptic("error");
      setErrorBanner(
        result.error ?? "Gagal menghapus pesanan dari database cloud."
      );
      return;
    }

    await triggerHaptic("success");
    setActionMessage(
      `DELETE berhasil: Pesanan ${order.truck_name} telah dihapus permanen.`
    );
  };

  // Buka Modal Edit (UPDATE)
  const openEditModal = (order: TruckOrder) => {
    setEditingOrder(order);
    setEditQty(order.quantity);
    setEditOrigin(
      order.origin_address || "Gudang Logistik Pusat TrukKita, Malang"
    );
    setEditDestination(order.destination_address || "Alamat Pemesan");
    setEditNotes(order.notes || "");
    setEditStatus(order.status);
    setErrorBanner(null);
  };

  // Simpan Perubahan Pesanan (UPDATE)
  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    if (!editDestination.trim()) {
      setErrorBanner("Alamat tujuan tidak boleh kosong.");
      return;
    }

    setIsSavingEdit(true);
    setErrorBanner(null);
    const updatedTotal = editingOrder.price * editQty;

    const result = await updateOrder(editingOrder.id, {
      quantity: editQty,
      total_price: updatedTotal,
      origin_address: editOrigin.trim(),
      destination_address: editDestination.trim(),
      notes: editNotes.trim(),
      status: editStatus,
    });

    setIsSavingEdit(false);

    if (!result.ok || !result.data) {
      await triggerHaptic("error");
      setErrorBanner(result.error ?? "Gagal memperbarui pesanan.");
      return;
    }

    const updatedOrder = result.data;
    setOrders((prev) =>
      prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
    );
    setEditingOrder(null);
    await triggerHaptic("success");
    setActionMessage(
      `UPDATE berhasil: Detail pesanan ${updatedOrder.truck_name} diperbarui.`
    );
  };

  // Konfirmasi Cepat Barang Diterima (UPDATE -> Selesai)
  const handleMarkCompleted = async (order: TruckOrder) => {
    setBusyOrderId(order.id);
    setErrorBanner(null);
    const previousOrders = [...orders];
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id ? { ...o, status: "Selesai" as OrderStatus } : o
      )
    );

    const result = await updateOrderStatus(order.id, "Selesai");
    setBusyOrderId(null);

    if (!result.ok) {
      setOrders(previousOrders);
      setErrorBanner(result.error ?? "Gagal menyelesaikan pesanan.");
      return;
    }

    await triggerHaptic("success");
    setActionMessage(
      `UPDATE berhasil: Pengiriman ${order.truck_name} selesai. Silakan lanjut unboxing & upload bukti!`
    );
  };

  // INSERT Cepat dari Modal Riwayat
  const handleQuickCreate = async () => {
    const truck = TRUCK_OPTIONS[selectedTruckIdx];
    if (!newDestination.trim()) {
      setErrorBanner("Alamat tujuan wajib diisi.");
      return;
    }

    setIsCreating(true);
    setErrorBanner(null);
    try {
      const created = await createOrder(
        {
          truck_name: truck.name,
          capacity: truck.capacity,
          price: truck.price,
          quantity: newQty,
          total_price: truck.price * newQty,
          origin_address: newOrigin.trim(),
          destination_address: newDestination.trim(),
          notes: newNotes.trim() || undefined,
        },
        auth.user?.id
      );

      setOrders((prev) => [created, ...prev]);
      setCreateVisible(false);
      setNewNotes("");
      setNewQty(1);
      await triggerHaptic("success");
      setActionMessage(
        `INSERT berhasil: Pesanan baru ${created.truck_name} tersimpan ke Cloud PostgreSQL.`
      );
    } catch (error) {
      await triggerHaptic("error");
      setErrorBanner(
        error instanceof Error ? error.message : "Gagal membuat pesanan baru."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case "Selesai":
        return { bg: isDark ? "#14532D" : "#DCFCE7", text: "#16A34A" };
      case "Dalam Pengiriman":
        return { bg: isDark ? "#1E3A8A" : "#DBEAFE", text: "#2563EB" };
      case "Diproses":
        return { bg: isDark ? "#78350F" : "#FEF3C7", text: "#D97706" };
      case "Dibatalkan":
        return { bg: isDark ? "#7F1D1D" : "#FEE2E2", text: "#DC2626" };
      default:
        return { bg: isDark ? "#374151" : "#F3F4F6", text: "#6B7280" };
    }
  };

  const filteredOrders = orders.filter((order) => {
    const matchesTab =
      filter === "Semua"
        ? true
        : filter === "Aktif"
          ? order.status === "Menunggu Konfirmasi" ||
            order.status === "Diproses" ||
            order.status === "Dalam Pengiriman"
          : order.status === filter;

    if (!matchesTab) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      order.truck_name.toLowerCase().includes(q) ||
      (order.destination_address ?? "").toLowerCase().includes(q) ||
      (order.origin_address ?? "").toLowerCase().includes(q) ||
      (order.notes ?? "").toLowerCase().includes(q) ||
      order.status.toLowerCase().includes(q)
    );
  });

  const hasNewOrderParam = Boolean(params.name);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={["#C62828"]}
            tintColor="#C62828"
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.ikon}>📋</Text>
          <Text style={styles.judul}>Riwayat Pesanan Cloud</Text>
          <Text style={styles.subjudul}>
            Terintegrasi Supabase PostgreSQL (SELECT • INSERT • UPDATE • DELETE)
            & Row Level Security (RLS)
          </Text>
        </View>

        {/* Identitas Akun Terautentikasi */}
        <View
          style={[
            styles.accountBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.accountInfo}>
            <Text style={[styles.accountLabel, { color: colors.secondary }]}>
              Pengguna Terautentikasi:
            </Text>
            <Text style={[styles.accountEmail, { color: colors.text }]}>
              👤 {auth.user?.email ?? "Pengguna Demo (Lokal)"}
            </Text>
          </View>
          <Text style={styles.rlsBadge}>RLS Aktif 🔒</Text>
        </View>

        {/* Toolbar Tambah Pesanan (INSERT) & Refresh (SELECT) */}
        <View style={styles.toolbarRow}>
          <Pressable
            accessibilityRole="button"
            style={styles.insertBtn}
            onPress={() => setCreateVisible(true)}
          >
            <Text style={styles.insertBtnText}>+ Buat Pesanan (INSERT)</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.refreshBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={onRefresh}
          >
            <Text style={[styles.refreshBtnText, { color: colors.text }]}>
              ↻ Muat Ulang
            </Text>
          </Pressable>
        </View>

        {/* Search Input (SELECT Filter) */}
        <View style={styles.searchWrap}>
          <TextInput
            style={[
              styles.searchInput,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            placeholder="Cari armada, alamat tujuan, atau catatan..."
            placeholderTextColor={colors.secondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {hasNewOrderParam && (
          <View style={styles.bannerBar}>
            <Text style={styles.bannerText}>
              ✓ Pesanan baru berhasil disinkronkan ke Cloud PostgreSQL!
            </Text>
          </View>
        )}

        {actionMessage && (
          <View style={styles.actionBanner}>
            <Text style={styles.actionText}>{actionMessage}</Text>
          </View>
        )}

        {errorBanner && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>⚠️ {errorBanner}</Text>
          </View>
        )}

        {/* Filter Tabs */}
        <View style={styles.tabContainer}>
          {(["Semua", "Aktif", "Selesai", "Dibatalkan"] as FilterTab[]).map(
            (tab) => {
              const active = filter === tab;
              return (
                <Pressable
                  key={tab}
                  style={[
                    styles.tabButton,
                    {
                      backgroundColor: active
                        ? colors.primary
                        : isDark
                          ? "#27272A"
                          : "#E2E8F0",
                    },
                  ]}
                  onPress={() => setFilter(tab)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      {
                        color: active
                          ? "#FFFFFF"
                          : isDark
                            ? "#CBD5E1"
                            : "#475569",
                        fontWeight: active ? "bold" : "normal",
                      },
                    ]}
                  >
                    {tab}
                  </Text>
                </Pressable>
              );
            }
          )}
        </View>

        {isLoading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[styles.loadingText, { color: colors.secondary }]}>
              Menjalankan SELECT dari Supabase...
            </Text>
          </View>
        ) : filteredOrders.length > 0 ? (
          filteredOrders.map((order) => {
            const badge = getStatusBadge(order.status);
            const canCancel =
              order.status === "Menunggu Konfirmasi" ||
              order.status === "Diproses" ||
              order.status === "Dalam Pengiriman";
            const canComplete = order.status !== "Selesai" && order.status !== "Dibatalkan";
            const isBusy = busyOrderId === order.id;

            return (
              <View
                key={order.id}
                style={[
                  styles.orderCard,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.orderCardHeader}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text
                      style={[styles.orderTruckName, { color: colors.text }]}
                    >
                      🚛 {order.truck_name}
                    </Text>
                    <Text
                      style={[styles.orderDate, { color: colors.secondary }]}
                    >
                      {new Date(order.created_at).toLocaleString("id-ID", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </Text>
                  </View>
                  <View
                    style={[styles.statusPill, { backgroundColor: badge.bg }]}
                  >
                    <Text
                      style={[styles.statusPillText, { color: badge.text }]}
                    >
                      {order.status}
                    </Text>
                  </View>
                </View>

                <View
                  style={[styles.divider, { backgroundColor: colors.border }]}
                />

                <View style={styles.detailRow}>
                  <Text
                    style={[styles.detailLabel, { color: colors.secondary }]}
                  >
                    Kapasitas:
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>
                    {order.capacity}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text
                    style={[styles.detailLabel, { color: colors.secondary }]}
                  >
                    Jumlah Armada:
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>
                    {order.quantity} unit
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text
                    style={[styles.detailLabel, { color: colors.secondary }]}
                  >
                    Total Biaya:
                  </Text>
                  <Text style={[styles.detailPrice, { color: colors.primary }]}>
                    {formatRupiah(order.total_price)}
                  </Text>
                </View>

                {order.origin_address && (
                  <Text
                    style={[styles.addressText, { color: colors.secondary }]}
                  >
                    📍 {order.origin_address} ➔ {order.destination_address}
                  </Text>
                )}

                {order.notes ? (
                  <Text
                    style={[styles.notesText, { color: colors.secondary }]}
                  >
                    📝 Catatan: {order.notes}
                  </Text>
                ) : null}

                {/* Aksi Modul 5: Lacak GPS, Unboxing Kamera, Upload Bukti */}
                <View style={styles.module5Row}>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.m5Chip, styles.m5Track]}
                    onPress={() =>
                      router.push({
                        pathname: "/pemantauan",
                        params: {
                          orderId: order.id,
                          truckName: order.truck_name,
                          capacity: order.capacity,
                          origin: order.origin_address || "",
                          destination: order.destination_address || "",
                          status: order.status,
                        },
                      })
                    }
                  >
                    <Text style={styles.m5TrackText}>📍 Lacak GPS</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    style={[styles.m5Chip, styles.m5Camera]}
                    onPress={() =>
                      router.push({
                        pathname: "/unboxing",
                        params: {
                          orderId: order.id,
                          truckName: order.truck_name,
                        },
                      })
                    }
                  >
                    <Text style={styles.m5CameraText}>📸 Unboxing & Nilai</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    style={[styles.m5Chip, styles.m5Doc]}
                    onPress={() =>
                      router.push({
                        pathname: "/dokumen",
                        params: {
                          orderId: order.id,
                          truckName: order.truck_name,
                        },
                      })
                    }
                  >
                    <Text style={styles.m5DocText}>📄 Bukti Penjual</Text>
                  </Pressable>
                </View>

                {/* Aksi CRUD Modul 4: Edit (UPDATE), Selesai (UPDATE), Batalkan (UPDATE), Hapus (DELETE) */}
                <View style={styles.actionRow}>
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        style={[
                          styles.editButton,
                          { borderColor: colors.border },
                        ]}
                        onPress={() => openEditModal(order)}
                      >
                        <Text
                          style={[styles.editButtonText, { color: colors.text }]}
                        >
                          ✏️ Edit
                        </Text>
                      </Pressable>

                      {canComplete && (
                        <Pressable
                          accessibilityRole="button"
                          style={styles.completeButton}
                          onPress={() => void handleMarkCompleted(order)}
                        >
                          <Text style={styles.completeButtonText}>
                            ✓ Selesai
                          </Text>
                        </Pressable>
                      )}

                      {canCancel && (
                        <Pressable
                          accessibilityRole="button"
                          style={styles.cancelButton}
                          onPress={() =>
                            setConfirmModal({ type: "cancel", order })
                          }
                        >
                          <Text style={styles.cancelButtonText}>Batalkan</Text>
                        </Pressable>
                      )}

                      <Pressable
                        accessibilityRole="button"
                        style={styles.deleteButton}
                        onPress={() =>
                          setConfirmModal({ type: "delete", order })
                        }
                      >
                        <Text style={styles.deleteButtonText}>Hapus</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            );
          })
        ) : (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={styles.emptyIcon}>📦</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Belum ada pesanan{" "}
              {filter !== "Semua" ? `dengan status ${filter}` : ""}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.secondary }]}>
              Klik tombol &quot;+ Buat Pesanan (INSERT)&quot; di atas atau pilih
              armada truk di halaman utama.
            </Text>
            <Pressable
              style={[styles.actionBtn, { backgroundColor: colors.primary }]}
              onPress={() => router.replace("/")}
            >
              <Text style={styles.actionBtnText}>Pesan Truk Sekarang</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.bottomNavRow}>
          <Pressable
            style={[styles.navBtn, { borderColor: colors.border }]}
            onPress={() => router.replace("/")}
          >
            <Text style={[styles.navBtnText, { color: colors.text }]}>
              ⬅️ Kembali ke Beranda
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* MODAL KONFIRMASI BATALKAN / HAPUS (CROSS-PLATFORM WEB & NATIVE) */}
      <Modal
        visible={confirmModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {confirmModal?.type === "cancel"
                ? "Batalkan Pesanan?"
                : "Hapus Riwayat Permanen?"}
            </Text>
            <Text style={[styles.modalBody, { color: colors.secondary }]}>
              {confirmModal?.type === "cancel"
                ? `Status pesanan ${confirmModal.order.truck_name} akan diperbarui (UPDATE) menjadi "Dibatalkan" di database cloud.`
                : `Pesanan ${confirmModal?.order.truck_name} akan dihapus permanen (DELETE) dari database Supabase dan tidak dapat dikembalikan.`}
            </Text>

            <View style={styles.modalButtonRow}>
              <Pressable
                style={[styles.modalBtnSecondary, { borderColor: colors.border }]}
                onPress={() => setConfirmModal(null)}
              >
                <Text
                  style={[styles.modalBtnSecondaryText, { color: colors.text }]}
                >
                  Kembali
                </Text>
              </Pressable>

              <Pressable
                style={styles.modalBtnDanger}
                onPress={() => {
                  if (confirmModal?.type === "cancel") {
                    void confirmCancelOrder();
                  } else {
                    void confirmDeleteOrder();
                  }
                }}
              >
                <Text style={styles.modalBtnDangerText}>
                  {confirmModal?.type === "cancel"
                    ? "Ya, Batalkan"
                    : "Ya, Hapus"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL EDIT PESANAN (UPDATE) */}
      <Modal
        visible={editingOrder !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingOrder(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              ✏️ Edit Pesanan ({editingOrder?.truck_name})
            </Text>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Jumlah Armada (Unit)
            </Text>
            <View style={styles.qtyRow}>
              <Pressable
                style={[styles.qtyBtn, { borderColor: colors.border }]}
                onPress={() => setEditQty((q) => Math.max(1, q - 1))}
              >
                <Text style={[styles.qtyBtnText, { color: colors.text }]}>
                  −
                </Text>
              </Pressable>
              <Text style={[styles.qtyValue, { color: colors.text }]}>
                {editQty}
              </Text>
              <Pressable
                style={[styles.qtyBtn, { borderColor: colors.border }]}
                onPress={() => setEditQty((q) => Math.min(99, q + 1))}
              >
                <Text style={[styles.qtyBtnText, { color: colors.text }]}>
                  +
                </Text>
              </Pressable>
              <Text style={[styles.qtyTotal, { color: colors.primary }]}>
                {editingOrder
                  ? formatRupiah(editingOrder.price * editQty)
                  : ""}
              </Text>
            </View>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Status Pesanan
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.statusChipScroll}
            >
              {STATUS_OPTIONS.map((st) => {
                const active = editStatus === st;
                return (
                  <Pressable
                    key={st}
                    style={[
                      styles.statusOptionChip,
                      {
                        backgroundColor: active ? colors.primary : colors.soft,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setEditStatus(st)}
                  >
                    <Text
                      style={{
                        color: active ? "#FFFFFF" : colors.text,
                        fontSize: 11,
                        fontWeight: "600",
                      }}
                    >
                      {st}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Alamat Asal
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={editOrigin}
              onChangeText={setEditOrigin}
            />

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Alamat Tujuan
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={editDestination}
              onChangeText={setEditDestination}
            />

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Catatan Muatan
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={editNotes}
              onChangeText={setEditNotes}
              placeholder="Opsional..."
              placeholderTextColor={colors.secondary}
            />

            <View style={styles.modalButtonRow}>
              <Pressable
                style={[styles.modalBtnSecondary, { borderColor: colors.border }]}
                onPress={() => setEditingOrder(null)}
                disabled={isSavingEdit}
              >
                <Text
                  style={[styles.modalBtnSecondaryText, { color: colors.text }]}
                >
                  Batal
                </Text>
              </Pressable>

              <Pressable
                style={styles.modalBtnPrimary}
                onPress={() => void handleSaveEdit()}
                disabled={isSavingEdit}
              >
                {isSavingEdit ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnDangerText}>Simpan (UPDATE)</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL TAMBAH PESANAN CEPAT (INSERT) */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              ➕ Buat Pesanan Baru (INSERT)
            </Text>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Pilih Armada Truk
            </Text>
            <View style={styles.truckPickerGrid}>
              {TRUCK_OPTIONS.map((tr, idx) => {
                const active = selectedTruckIdx === idx;
                return (
                  <Pressable
                    key={tr.name}
                    style={[
                      styles.truckChip,
                      {
                        backgroundColor: active ? colors.primary : colors.soft,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setSelectedTruckIdx(idx)}
                  >
                    <Text
                      style={{
                        color: active ? "#FFFFFF" : colors.text,
                        fontSize: 12,
                        fontWeight: "bold",
                      }}
                    >
                      {tr.name} ({tr.capacity})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Jumlah Unit
            </Text>
            <View style={styles.qtyRow}>
              <Pressable
                style={[styles.qtyBtn, { borderColor: colors.border }]}
                onPress={() => setNewQty((q) => Math.max(1, q - 1))}
              >
                <Text style={[styles.qtyBtnText, { color: colors.text }]}>
                  −
                </Text>
              </Pressable>
              <Text style={[styles.qtyValue, { color: colors.text }]}>
                {newQty}
              </Text>
              <Pressable
                style={[styles.qtyBtn, { borderColor: colors.border }]}
                onPress={() => setNewQty((q) => Math.min(99, q + 1))}
              >
                <Text style={[styles.qtyBtnText, { color: colors.text }]}>
                  +
                </Text>
              </Pressable>
              <Text style={[styles.qtyTotal, { color: colors.primary }]}>
                {formatRupiah(TRUCK_OPTIONS[selectedTruckIdx].price * newQty)}
              </Text>
            </View>

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Lokasi Muat
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={newOrigin}
              onChangeText={setNewOrigin}
            />

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Alamat Tujuan Konsumen
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={newDestination}
              onChangeText={setNewDestination}
            />

            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              Catatan Muatan (Opsional)
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={newNotes}
              onChangeText={setNewNotes}
              placeholder="Contoh: Semen 30 sak"
              placeholderTextColor={colors.secondary}
            />

            <View style={styles.modalButtonRow}>
              <Pressable
                style={[styles.modalBtnSecondary, { borderColor: colors.border }]}
                onPress={() => setCreateVisible(false)}
                disabled={isCreating}
              >
                <Text
                  style={[styles.modalBtnSecondaryText, { color: colors.text }]}
                >
                  Batal
                </Text>
              </Pressable>

              <Pressable
                style={styles.modalBtnPrimary}
                onPress={() => void handleQuickCreate()}
                disabled={isCreating}
              >
                {isCreating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnDangerText}>Simpan (INSERT)</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1 },
  content: { paddingBottom: 32 },
  header: { backgroundColor: "#1E293B", padding: 24, alignItems: "center" },
  ikon: { fontSize: 42, marginBottom: 8 },
  judul: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#FFFFFF",
    textAlign: "center",
  },
  subjudul: {
    fontSize: 12,
    color: "#CBD5E1",
    marginTop: 6,
    textAlign: "center",
  },
  accountBar: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  accountInfo: { flex: 1 },
  accountLabel: { fontSize: 11 },
  accountEmail: { fontSize: 13, fontWeight: "bold", marginTop: 2 },
  rlsBadge: {
    backgroundColor: "#166534",
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "bold",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: "hidden",
  },
  toolbarRow: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 12,
  },
  insertBtn: {
    flex: 1,
    backgroundColor: "#C62828",
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
  },
  insertBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  refreshBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtnText: { fontSize: 13, fontWeight: "600" },
  searchWrap: {
    marginHorizontal: 16,
    marginTop: 10,
  },
  searchInput: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  bannerBar: {
    backgroundColor: "#15803D",
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
  },
  bannerText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  actionBanner: {
    backgroundColor: "#1E3A8A",
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
  },
  actionText: { color: "#DBEAFE", fontSize: 12, fontWeight: "600" },
  errorBanner: {
    backgroundColor: "#FEE2E2",
    borderColor: "#FCA5A5",
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
  },
  errorBannerText: { color: "#991B1B", fontSize: 12, fontWeight: "600" },
  tabContainer: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 6,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  tabText: { fontSize: 12 },
  centerContainer: { padding: 40, alignItems: "center" },
  loadingText: { marginTop: 12, fontSize: 13 },
  orderCard: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  orderCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  orderTruckName: { fontSize: 16, fontWeight: "bold" },
  orderDate: { fontSize: 11, marginTop: 4 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  statusPillText: { fontSize: 11, fontWeight: "bold" },
  divider: { height: 1, marginVertical: 12 },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  detailLabel: { fontSize: 13 },
  detailValue: { fontSize: 13, fontWeight: "600" },
  detailPrice: { fontSize: 15, fontWeight: "bold" },
  addressText: { fontSize: 12, marginTop: 8, lineHeight: 17 },
  notesText: { fontSize: 12, marginTop: 4, fontStyle: "italic" },
  module5Row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  m5Chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
  },
  m5Track: { backgroundColor: "#EFF6FF" },
  m5TrackText: { color: "#1D4ED8", fontSize: 11, fontWeight: "bold" },
  m5Camera: { backgroundColor: "#FEF3C7" },
  m5CameraText: { color: "#B45309", fontSize: 11, fontWeight: "bold" },
  m5Doc: { backgroundColor: "#ECFDF5" },
  m5DocText: { color: "#047857", fontSize: 11, fontWeight: "bold" },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  editButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  editButtonText: { fontSize: 12, fontWeight: "600" },
  completeButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: "#15803D",
  },
  completeButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  cancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#DC2626",
  },
  cancelButtonText: { color: "#DC2626", fontSize: 12, fontWeight: "bold" },
  deleteButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: "#7F1D1D",
  },
  deleteButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  emptyCard: {
    margin: 20,
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  emptyIcon: { fontSize: 44, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontWeight: "bold", textAlign: "center" },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 18,
  },
  actionBtn: {
    marginTop: 18,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  actionBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
  bottomNavRow: { marginHorizontal: 16, marginTop: 18 },
  navBtn: {
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  navBtnText: { fontWeight: "bold", fontSize: 13 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: { fontSize: 17, fontWeight: "bold", marginBottom: 10 },
  modalBody: { fontSize: 13, lineHeight: 20, marginBottom: 18 },
  modalButtonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 16,
  },
  modalBtnSecondary: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  modalBtnSecondaryText: { fontSize: 13, fontWeight: "600" },
  modalBtnDanger: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#DC2626",
  },
  modalBtnPrimary: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#C62828",
  },
  modalBtnDangerText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  fieldLabel: { fontSize: 12, fontWeight: "600", marginTop: 10, marginBottom: 4 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
  },
  qtyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 4,
  },
  qtyBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnText: { fontSize: 18, fontWeight: "bold" },
  qtyValue: { fontSize: 16, fontWeight: "bold" },
  qtyTotal: { fontSize: 14, fontWeight: "bold", marginLeft: "auto" },
  statusChipScroll: { marginVertical: 4 },
  statusOptionChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 6,
  },
  truckPickerGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 4,
  },
  truckChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
});
