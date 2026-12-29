import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { MediaVideoPlayer } from "../components/MediaVideoPlayer";
import { useAuth } from "../contexts/AuthContext";
import {
  approveUserRegistrationByAdmin,
  type CloudNotificationEntry,
  dispatchCustomerNotification,
  fetchActionTimelineForAdmin,
  fetchAllUserProfilesForAdmin,
  markOrderNotificationSentByAdmin,
  rejectUserRegistrationByAdmin,
  type UserProfileSummary,
} from "../services/adminControlService";
import {
  fetchOrderDocuments,
  type OrderProofDocument,
  verifyOrderDocumentStatus,
} from "../services/documentService";
import { fetchOrders, type TruckOrder } from "../services/orderService";
import {
  type ClaimStatus,
  fetchReviews,
  type UnboxingReview,
  updateReviewClaimDecision,
} from "../services/reviewService";
import { useAppTheme } from "./_layout";

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function AdminOperatorScreen() {
  const auth = useAuth();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [documents, setDocuments] = useState<OrderProofDocument[]>([]);
  const [reviews, setReviews] = useState<UnboxingReview[]>([]);
  const [actionLogs, setActionLogs] = useState<CloudNotificationEntry[]>([]);
  const [profilesMap, setProfilesMap] = useState<
    Record<string, UserProfileSummary>
  >({});

  const [loading, setLoading] = useState(auth.role === "admin");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "users" | "orders" | "claims" | "activity"
  >("users");

  // Form kirim pesan notifikasi langsung ke user
  const [selectedTargetUid, setSelectedTargetUid] = useState<string>("");
  const [customTitle, setCustomTitle] = useState("Info Admin TrukKita");
  const [customBody, setCustomBody] = useState("");
  const [sendingCustom, setSendingCustom] = useState(false);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    surfaceAlt: isDark ? "#252525" : "#F8FAFC",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  const refreshAllSilently = useCallback(async () => {
    try {
      const [ordRows, docRows, revRows, logRows, profs] = await Promise.all([
        fetchOrders(),
        fetchOrderDocuments(),
        fetchReviews(),
        fetchActionTimelineForAdmin(),
        fetchAllUserProfilesForAdmin(),
      ]);

      setOrders(ordRows);
      setDocuments(docRows);
      setReviews(revRows);
      setActionLogs(logRows);
      setProfilesMap(profs);

      const firstCust = Object.values(profs).find(
        (p) => p.role === "customer"
      );
      if (firstCust) {
        setSelectedTargetUid((prev) => prev || firstCust.id);
      }
    } catch {
      // Abaikan error polling sementara
    }
  }, []);

  useEffect(() => {
    if (auth.role !== "admin") {
      return;
    }

    let active = true;
    const init = async () => {
      await refreshAllSilently();
      if (active) setLoading(false);
    };
    void init();

    const timer = setInterval(() => {
      void refreshAllSilently();
    }, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [auth.role, refreshAllSilently]);

  if (auth.role !== "admin") {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <Text style={styles.lockIcon}>🔒</Text>
        <Text style={[styles.lockTitle, { color: colors.text }]}>
          Akses Terbatas (Khusus Admin Operator)
        </Text>
        <Text style={[styles.lockDesc, { color: colors.textMuted }]}>
          Role Pelanggan tidak diperbolehkan membuka Dashboard Admin.
        </Text>
      </View>
    );
  }

  const allCustomers = Object.values(profilesMap).filter(
    (p) => p.role === "customer"
  );
  const pendingUsers = allCustomers.filter(
    (p) => p.account_status === "pending_admin"
  );
  const waitingDriverOrders = orders.filter(
    (o) =>
      o.status === "Menunggu Konfirmasi" ||
      o.order_stage === "Ditolak Driver" ||
      o.order_stage === "Tiba di Lokasi Tujuan"
  );
  const complaintList = reviews.filter(
    (r) =>
      r.review_type === "unboxing_claim" ||
      r.condition_status === "Rusak / Kurang"
  );
  const pendingComplaintsCount = complaintList.filter(
    (r) => (r.claim_status ?? "Diproses") === "Diproses"
  ).length;

  const labelForUser = (uid?: string | null) => {
    if (!uid) return "Pelanggan";
    const prof = profilesMap[uid];
    if (!prof) return `User ${uid.slice(0, 6)}...`;
    return prof.full_name ? `${prof.full_name} (${prof.email})` : prof.email;
  };

  const handleApproveAccount = async (target: UserProfileSummary) => {
    setBusyId(target.id);
    try {
      const res = await approveUserRegistrationByAdmin({
        targetUser: target,
        adminUserId: auth.user?.id,
        adminEmail: auth.user?.email ?? undefined,
      });
      if (!res.ok) {
        Alert.alert("Gagal", res.error ?? "Tidak dapat menyetujui akun.");
        return;
      }
      Alert.alert(
        "Akun Disetujui",
        `Notifikasi dikirim ke ${target.email}. Setelah user menekan "Setuju", akun siap dipakai login.`
      );
      await refreshAllSilently();
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectAccount = async (target: UserProfileSummary) => {
    setBusyId(target.id);
    try {
      const res = await rejectUserRegistrationByAdmin({
        targetUser: target,
        adminUserId: auth.user?.id,
        adminEmail: auth.user?.email ?? undefined,
      });
      if (!res.ok) {
        Alert.alert("Gagal", res.error ?? "Tidak dapat menolak akun.");
        return;
      }
      await refreshAllSilently();
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimDecision = async (
    rev: UnboxingReview,
    decision: ClaimStatus
  ) => {
    setBusyId(rev.id);
    try {
      const note =
        decision === "Disetujui"
          ? "Telah disetujui, silahkan menunggu konfirmasi ganti rugi dari pihak penjual dan driver"
          : "Komplain ditolak — tidak mendapatkan hak untuk ganti rugi";

      await updateReviewClaimDecision(rev.id, decision, note);

      if (rev.user_id) {
        await dispatchCustomerNotification({
          targetUserId: rev.user_id,
          actorUserId: auth.user?.id,
          actorEmail: auth.user?.email ?? undefined,
          orderId: rev.order_id,
          title:
            decision === "Disetujui"
              ? "Komplain Unboxing Disetujui Admin"
              : "Komplain Unboxing Ditolak Admin",
          body: note,
          eventType:
            decision === "Disetujui" ? "claim_approved" : "claim_rejected",
          channelId: "orders_docs",
          screen: "/riwayat-detail",
          status: decision === "Disetujui" ? "sent" : "rejected",
        });
      }

      Alert.alert(
        decision === "Disetujui" ? "Komplain Disetujui" : "Komplain Ditolak",
        note
      );
      await refreshAllSilently();
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyDocument = async (doc: OrderProofDocument) => {
    setBusyId(doc.id);
    try {
      await verifyOrderDocumentStatus(doc.id, "Diverifikasi Penjual");
      if (doc.user_id) {
        await dispatchCustomerNotification({
          targetUserId: doc.user_id,
          actorUserId: auth.user?.id,
          actorEmail: auth.user?.email ?? undefined,
          orderId: doc.order_id,
          title: "Dokumen Bukti Diverifikasi Admin",
          body: `Dokumen "${doc.file_name}" untuk armada ${doc.truck_name} telah diverifikasi.`,
          eventType: "document_verified_admin",
          channelId: "orders_docs",
          screen: "/dokumen",
        });
      }
      await refreshAllSilently();
    } finally {
      setBusyId(null);
    }
  };

  const handleSendCustomPush = async () => {
    if (!selectedTargetUid || !customBody.trim()) {
      Alert.alert(
        "Lengkapi Data",
        "Pilih akun pelanggan dan tulis isi pesan notifikasi."
      );
      return;
    }
    setSendingCustom(true);
    try {
      const res = await dispatchCustomerNotification({
        targetUserId: selectedTargetUid,
        actorUserId: auth.user?.id,
        actorEmail: auth.user?.email ?? undefined,
        title: customTitle.trim() || "Pesan Admin TrukKita",
        body: customBody.trim(),
        eventType: "admin_custom_notification",
        channelId: "orders_docs",
        screen: "/riwayat",
      });
      setCustomBody("");
      Alert.alert(
        "Terkirim",
        `Push notification terkirim ke ${res.pushedCount} perangkat user.`
      );
      await refreshAllSilently();
    } finally {
      setSendingCustom(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* HEADER DASHBOARD ADMIN */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <Text style={styles.heroBadge}>🛡️ DASHBOARD KHUSUS ADMIN</Text>
          <Pressable
            style={styles.refreshMini}
            onPress={() => void refreshAllSilently()}
          >
            <Text style={styles.refreshMiniText}>↻ Segarkan</Text>
          </Pressable>
        </View>
        <Text style={styles.heroTitle}>Pusat Konfirmasi &amp; Kontrol TrukKita</Text>
        <Text style={styles.heroSub}>
          Akun Admin: {auth.user?.email} • Mengelola persetujuan user baru,
          konfirmasi orderan driver, penyelesaian pengiriman, &amp; keputusan
          komplain pelanggan.
        </Text>
      </View>

      {/* KPI SUMMARY */}
      <View style={styles.kpiRow}>
        <View
          style={[
            styles.kpiCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.kpiVal, { color: "#B45309" }]}>
            {pendingUsers.length}
          </Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
            User Baru
          </Text>
        </View>
        <View
          style={[
            styles.kpiCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.kpiVal, { color: colors.primary }]}>
            {waitingDriverOrders.length}
          </Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
            Perlu Aksi Order
          </Text>
        </View>
        <View
          style={[
            styles.kpiCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.kpiVal, { color: "#1D4ED8" }]}>
            {orders.length}
          </Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
            Total Order
          </Text>
        </View>
        <View
          style={[
            styles.kpiCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.kpiVal, { color: "#991B1B" }]}>
            {pendingComplaintsCount}
          </Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
            Komplain
          </Text>
        </View>
      </View>

      {/* TAB NAVIGASI ADMIN */}
      <View style={styles.tabRow}>
        <Pressable
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "users" ? colors.primary : colors.surface,
              borderColor:
                activeTab === "users" ? colors.primary : colors.border,
            },
          ]}
          onPress={() => setActiveTab("users")}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "users" ? "#FFFFFF" : colors.text },
            ]}
          >
            👥 User ({pendingUsers.length})
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "orders" ? colors.primary : colors.surface,
              borderColor:
                activeTab === "orders" ? colors.primary : colors.border,
            },
          ]}
          onPress={() => setActiveTab("orders")}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "orders" ? "#FFFFFF" : colors.text },
            ]}
          >
            🚚 Order ({orders.length})
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "claims" ? colors.primary : colors.surface,
              borderColor:
                activeTab === "claims" ? colors.primary : colors.border,
            },
          ]}
          onPress={() => setActiveTab("claims")}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "claims" ? "#FFFFFF" : colors.text },
            ]}
          >
            📦 Komplain ({pendingComplaintsCount})
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                activeTab === "activity" ? colors.primary : colors.surface,
              borderColor:
                activeTab === "activity" ? colors.primary : colors.border,
            },
          ]}
          onPress={() => setActiveTab("activity")}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "activity" ? "#FFFFFF" : colors.text },
            ]}
          >
            🔔 Log Aksi
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : activeTab === "users" ? (
        <View style={{ gap: 10 }}>
          <Text style={[styles.subHeading, { color: colors.text }]}>
            👥 Kelola &amp; Persetujuan Akun User Baru ({allCustomers.length})
          </Text>
          {allCustomers.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Belum ada pendaftar akun user.
            </Text>
          ) : (
            allCustomers.map((u) => {
              const st = u.account_status ?? "active";
              return (
                <View
                  key={u.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor:
                        st === "pending_admin" ? "#F59E0B" : colors.border,
                    },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      👤 {u.full_name || "Pengguna Baru"}
                    </Text>
                    <Text
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor:
                            st === "pending_admin"
                              ? "#FEF3C7"
                              : st === "approved_by_admin"
                                ? "#DBEAFE"
                                : st === "rejected"
                                  ? "#FEE2E2"
                                  : "#DCFCE7",
                          color:
                            st === "pending_admin"
                              ? "#92400E"
                              : st === "approved_by_admin"
                                ? "#1D4ED8"
                                : st === "rejected"
                                  ? "#B91C1C"
                                  : "#15803D",
                        },
                      ]}
                    >
                      {st === "pending_admin"
                        ? "⏳ Menunggu Konfirmasi"
                        : st === "approved_by_admin"
                          ? "📲 Menunggu User Setuju"
                          : st === "rejected"
                            ? "❌ Ditolak"
                            : "✅ Aktif"}
                    </Text>
                  </View>
                  <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                    Email: {u.email}
                  </Text>
                  {u.created_at && (
                    <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                      Terdaftar: {new Date(u.created_at).toLocaleString("id-ID")}
                    </Text>
                  )}

                  {st === "pending_admin" && (
                    <View style={styles.btnRow}>
                      <Pressable
                        style={[styles.actionBtn, { backgroundColor: "#15803D" }]}
                        disabled={busyId === u.id}
                        onPress={() => void handleApproveAccount(u)}
                      >
                        <Text style={styles.actionBtnText}>
                          ✅ Konfirmasi &amp; Kirim Notif
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[styles.actionBtn, { backgroundColor: "#DC2626" }]}
                        disabled={busyId === u.id}
                        onPress={() => void handleRejectAccount(u)}
                      >
                        <Text style={styles.actionBtnText}>❌ Tolak</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>
      ) : activeTab === "orders" ? (
        <View style={{ gap: 10 }}>
          <Text style={[styles.subHeading, { color: colors.text }]}>
            🚚 Daftar Orderan Pelanggan (Ketuk untuk Terima / Pantau / Akhiri)
          </Text>
          {orders.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Belum ada orderan masuk.
            </Text>
          ) : (
            orders.map((order) => {
              const curStage = order.order_stage ?? order.status;
              const needsAction =
                order.status === "Menunggu Konfirmasi" ||
                curStage === "Tiba di Lokasi Tujuan";
              return (
                <Pressable
                  key={order.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor: needsAction ? "#F59E0B" : colors.border,
                    },
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/admin-order",
                      params: { orderId: order.id },
                    })
                  }
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      🚚 {order.truck_name} • {formatRupiah(order.total_price)}
                    </Text>
                    <Text style={styles.statusChip}>{curStage}</Text>
                  </View>
                  <Text style={[styles.custTag, { color: colors.primary }]}>
                    👤 {labelForUser(order.user_id)}
                  </Text>
                  <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                    🏭 Muat: {order.origin_address || "-"}
                  </Text>
                  <Text style={[styles.cardMeta, { color: colors.text }]}>
                    📍 Tujuan: {order.destination_address || "-"}
                  </Text>
                  <Pressable
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor:
                          order.status === "Menunggu Konfirmasi"
                            ? "#B45309"
                            : curStage === "Tiba di Lokasi Tujuan"
                              ? "#15803D"
                              : "#0F172A",
                        marginTop: 4,
                      },
                    ]}
                    onPress={() =>
                      router.push({
                        pathname: "/admin-order",
                        params: { orderId: order.id },
                      })
                    }
                  >
                    <Text style={styles.actionBtnText}>
                      {order.status === "Menunggu Konfirmasi"
                        ? "🔔 Buka Konfirmasi (Terima / Tolak Orderan)"
                        : curStage === "Tiba di Lokasi Tujuan"
                          ? "🏁 Buka Map & Akhiri Pesanan"
                          : "🗺️ Lihat Peta & Rincian Pesanan"}
                    </Text>
                  </Pressable>
                </Pressable>
              );
            })
          )}
        </View>
      ) : activeTab === "claims" ? (
        <View style={{ gap: 12 }}>
          <Text style={[styles.subHeading, { color: colors.text }]}>
            📦 Pengaduan Komplain Barang / Unboxing ({complaintList.length})
          </Text>
          {complaintList.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Belum ada pengaduan komplain dari pelanggan.
            </Text>
          ) : (
            complaintList.map((rev) => {
              const cStatus = rev.claim_status ?? "Diproses";
              return (
                <View
                  key={rev.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor:
                        cStatus === "Diproses" ? "#F59E0B" : colors.border,
                    },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: colors.primary }]}>
                      📦 Komplain {rev.truck_name} • {rev.condition_status}
                    </Text>
                    <Text
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor:
                            cStatus === "Disetujui"
                              ? "#DCFCE7"
                              : cStatus === "Ditolak"
                                ? "#FEE2E2"
                                : "#FEF3C7",
                          color:
                            cStatus === "Disetujui"
                              ? "#15803D"
                              : cStatus === "Ditolak"
                                ? "#B91C1C"
                                : "#92400E",
                        },
                      ]}
                    >
                      {cStatus}
                    </Text>
                  </View>
                  <Text style={[styles.custTag, { color: colors.textMuted }]}>
                    👤 {labelForUser(rev.user_id)}
                  </Text>
                  <Text style={[styles.cardMeta, { color: colors.text }]}>
                    {rev.comment}
                  </Text>
                  {rev.photo_uri && (
                    <Image
                      source={{ uri: rev.photo_uri }}
                      style={styles.evidenceImg}
                    />
                  )}
                  {rev.video_uri && (
                    <MediaVideoPlayer
                      uri={rev.video_uri}
                      style={styles.evidenceVideo}
                    />
                  )}

                  {cStatus === "Diproses" ? (
                    <View style={styles.btnRow}>
                      <Pressable
                        style={[styles.actionBtn, { backgroundColor: "#15803D" }]}
                        disabled={busyId === rev.id}
                        onPress={() =>
                          void handleClaimDecision(rev, "Disetujui")
                        }
                      >
                        <Text style={styles.actionBtnText}>
                          ✅ Setujui Komplain
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[styles.actionBtn, { backgroundColor: "#DC2626" }]}
                        disabled={busyId === rev.id}
                        onPress={() => void handleClaimDecision(rev, "Ditolak")}
                      >
                        <Text style={styles.actionBtnText}>
                          ❌ Tolak Komplain
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color:
                          cStatus === "Disetujui" ? "#15803D" : "#B91C1C",
                      }}
                    >
                      {cStatus === "Disetujui"
                        ? "Keputusan: Disetujui (menunggu ganti rugi penjual & driver)"
                        : "Keputusan: Ditolak (tidak ada hak ganti rugi)"}
                    </Text>
                  )}
                </View>
              );
            })
          )}

          <Text style={[styles.subHeading, { color: colors.text, marginTop: 6 }]}>
            📄 Dokumen Bukti Pengiriman ({documents.length})
          </Text>
          {documents.map((doc) => {
            const verified = doc.seller_status === "Diverifikasi Penjual";
            return (
              <View
                key={doc.id}
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    📄 {doc.file_name}
                  </Text>
                  <Text style={styles.statusChip}>{doc.seller_status}</Text>
                </View>
                <Text style={[styles.custTag, { color: colors.primary }]}>
                  👤 {labelForUser(doc.user_id)}
                </Text>
                <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                  {doc.category} • {doc.truck_name}
                </Text>
                {!verified && (
                  <Pressable
                    style={[styles.actionBtn, { backgroundColor: "#0F766E" }]}
                    disabled={busyId === doc.id}
                    onPress={() => void handleVerifyDocument(doc)}
                  >
                    <Text style={styles.actionBtnText}>
                      ✅ Verifikasi Dokumen
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              📤 Kirim Notifikasi Langsung ke User
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
            >
              {allCustomers.map((p) => {
                const selected = selectedTargetUid === p.id;
                return (
                  <Pressable
                    key={p.id}
                    style={[
                      styles.targetChip,
                      {
                        backgroundColor: selected
                          ? "#FEF2F2"
                          : colors.surfaceAlt,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setSelectedTargetUid(p.id)}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: selected ? colors.primary : colors.text,
                      }}
                    >
                      👤 {p.email}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextInput
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={customTitle}
              onChangeText={setCustomTitle}
              placeholder="Judul notifikasi..."
              placeholderTextColor={colors.textMuted}
            />
            <TextInput
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  color: colors.text,
                  minHeight: 62,
                  textAlignVertical: "top",
                },
              ]}
              value={customBody}
              onChangeText={setCustomBody}
              placeholder="Tulis pesan notifikasi untuk user..."
              placeholderTextColor={colors.textMuted}
              multiline
            />
            <Pressable
              style={[styles.actionBtn, { backgroundColor: colors.primary }]}
              disabled={sendingCustom}
              onPress={() => void handleSendCustomPush()}
            >
              <Text style={styles.actionBtnText}>
                {sendingCustom ? "Mengirim..." : "📤 Kirim Notifikasi Sekarang"}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.subHeading, { color: colors.text }]}>
            📜 Log Aktivitas &amp; Notifikasi User ({actionLogs.length})
          </Text>
          {actionLogs.map((log, idx) => (
            <View
              key={log.id}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor:
                    log.status === "pending_admin" ? "#F59E0B" : colors.border,
                },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  #{actionLogs.length - idx} • {log.title}
                </Text>
                <Text style={styles.statusChip}>{log.status}</Text>
              </View>
              <Text style={[styles.cardMeta, { color: colors.text }]}>
                {log.body}
              </Text>
              <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                {new Date(log.created_at).toLocaleString("id-ID")}
              </Text>
              {log.status === "pending_admin" && (
                <Pressable
                  style={[styles.actionBtn, { backgroundColor: "#0F766E" }]}
                  onPress={async () => {
                    await markOrderNotificationSentByAdmin(log.id);
                    await refreshAllSilently();
                  }}
                >
                  <Text style={styles.actionBtnText}>✓ Tandai Selesai</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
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
  lockIcon: { fontSize: 40 },
  lockTitle: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  lockDesc: { fontSize: 13, textAlign: "center", lineHeight: 19 },
  heroCard: {
    backgroundColor: "#0F172A",
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroBadge: { color: "#FCD34D", fontSize: 11, fontWeight: "800" },
  refreshMini: {
    backgroundColor: "#1E293B",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  refreshMiniText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  heroTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  heroSub: { color: "#CBD5E1", fontSize: 12, lineHeight: 17 },
  kpiRow: { flexDirection: "row", gap: 6 },
  kpiCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 2,
  },
  kpiVal: { fontSize: 18, fontWeight: "800" },
  kpiLabel: { fontSize: 10, fontWeight: "700", textAlign: "center" },
  tabRow: { flexDirection: "row", gap: 5 },
  tabBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 4,
    alignItems: "center",
  },
  tabText: { fontSize: 11, fontWeight: "800", textAlign: "center" },
  loadingWrap: { padding: 32, alignItems: "center" },
  emptyText: { fontSize: 13, textAlign: "center", padding: 18 },
  subHeading: { fontSize: 14, fontWeight: "800" },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  cardTitle: { fontSize: 14, fontWeight: "800", flex: 1 },
  custTag: { fontSize: 12, fontWeight: "700" },
  statusChip: {
    backgroundColor: "#F1F5F9",
    color: "#334155",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cardMeta: { fontSize: 12, lineHeight: 17 },
  evidenceImg: { width: "100%", height: 150, borderRadius: 10, marginTop: 4 },
  evidenceVideo: { width: "100%", height: 160, borderRadius: 10, marginTop: 4 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  actionBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  actionBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  targetChip: {
    borderWidth: 1.2,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  inputBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
});
