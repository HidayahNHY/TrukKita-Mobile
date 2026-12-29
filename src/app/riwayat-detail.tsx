import {
  CameraView,
  type CameraType,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { MediaVideoPlayer } from "../components/MediaVideoPlayer";
import { useAuth } from "../contexts/AuthContext";
import { notifyAdminsOfUserActivity } from "../services/adminControlService";
import { fetchOrderById, type TruckOrder } from "../services/orderService";
import {
  createReview,
  fetchReviews,
  type ItemCondition,
  type ReviewType,
  type UnboxingReview,
} from "../services/reviewService";
import { triggerHaptic } from "../utils/haptics";
import { useAppTheme } from "./_layout";

const formatRupiah = (nominal: number) =>
  `Rp${Math.max(0, Math.round(nominal)).toLocaleString("id-ID")}`;

export default function RiwayatDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { user } = useAuth();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const cameraRef = useRef<CameraView>(null);

  const [order, setOrder] = useState<TruckOrder | null>(null);
  const [reviews, setReviews] = useState<UnboxingReview[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<
    "material_review" | "unboxing_claim"
  >("material_review");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<"picture" | "video">("picture");
  const [facing, setFacing] = useState<CameraType>("back");
  const [cameraReady, setCameraReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const [rating, setRating] = useState(5);
  const [condition, setCondition] = useState<ItemCondition>("Baik & Lengkap");
  const [comment, setComment] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [stagedClaims, setStagedClaims] = useState<
    {
      id: string;
      condition: ItemCondition;
      comment: string;
      photoUri: string | null;
      videoUri: string | null;
    }[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [receiptCopied, setReceiptCopied] = useState(false);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    surfaceAlt: isDark ? "#252525" : "#F8FAFC",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  const reloadDetail = async () => {
    if (!orderId) return;
    const [foundOrder, allReviews] = await Promise.all([
      fetchOrderById(orderId),
      fetchReviews(),
    ]);
    setOrder(foundOrder);
    setReviews(allReviews.filter((r) => r.order_id === orderId));
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!orderId) {
        if (active) setLoading(false);
        return;
      }
      try {
        const [foundOrder, allReviews] = await Promise.all([
          fetchOrderById(orderId),
          fetchReviews(),
        ]);
        if (active) {
          setOrder(foundOrder);
          setReviews(allReviews.filter((r) => r.order_id === orderId));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [orderId]);

  const handleOpenCamera = async () => {
    if (Platform.OS === "web") {
      Alert.alert(
        "Pilih Media",
        "Di browser web, gunakan tombol Pilih Foto/Video dari Perangkat."
      );
      return;
    }
    const cam = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();
    const mic = micPermission?.granted
      ? micPermission
      : await requestMicPermission();

    if (!cam.granted) {
      Alert.alert("Izin Kamera", "Izinkan akses kamera untuk mengambil bukti.");
      return;
    }
    if (!mic.granted) {
      Alert.alert(
        "Izin Mikrofon",
        "Izinkan mikrofon agar video dapat merekam suara."
      );
    }
    setCameraReady(false);
    setCameraOpen((prev) => !prev);
  };

  const switchCameraMode = (nextMode: "picture" | "video") => {
    if (isRecording || nextMode === cameraMode) return;
    setCameraReady(false);
    setCameraMode(nextMode);
  };

  const handleTakePhoto = async () => {
    if (cameraMode !== "picture") {
      setCameraReady(false);
      setCameraMode("picture");
      Alert.alert(
        "Mode Foto Aktif",
        "Kamera baru saja dialihkan ke Mode Foto. Tekan tombol Ambil Foto sekali lagi."
      );
      return;
    }
    if (!cameraRef.current || !cameraReady) {
      Alert.alert("Kamera Belum Siap", "Tunggu sebentar hingga kamera siap.");
      return;
    }
    setIsCapturing(true);
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.75 });
      if (pic?.uri) {
        setPhotoUri(pic.uri);
        setCameraOpen(false);
      }
    } catch (err) {
      Alert.alert(
        "Gagal Mengambil Foto",
        err instanceof Error
          ? err.message
          : "Tidak dapat mengambil foto dari kamera."
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handleToggleRecordVideo = async () => {
    if (cameraMode !== "video") {
      setCameraReady(false);
      setCameraMode("video");
      Alert.alert(
        "Mode Video Aktif",
        "Kamera baru saja dialihkan ke Mode Video. Tekan tombol Rekam Video sekali lagi."
      );
      return;
    }
    if (!cameraRef.current) return;
    if (isRecording) {
      cameraRef.current.stopRecording();
      setIsRecording(false);
      return;
    }
    if (!cameraReady) {
      Alert.alert("Kamera Belum Siap", "Tunggu sebentar hingga kamera siap.");
      return;
    }
    try {
      setIsRecording(true);
      const vid = await cameraRef.current.recordAsync({ maxDuration: 30 });
      if (vid?.uri) {
        setVideoUri(vid.uri);
        setCameraOpen(false);
      }
    } catch (err) {
      Alert.alert(
        "Gagal Merekam Video",
        err instanceof Error ? err.message : "Tidak dapat merekam video."
      );
    } finally {
      setIsRecording(false);
    }
  };

  const handlePickMedia = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["image/*", "video/*"],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (asset.mimeType?.startsWith("video/")) {
        setVideoUri(asset.uri);
      } else {
        setPhotoUri(asset.uri);
      }
    } catch {
      Alert.alert("Gagal", "Tidak dapat memilih file dari perangkat.");
    }
  };

  const handleStageClaimEvidence = () => {
    if (!photoUri && !videoUri && !comment.trim()) {
      Alert.alert(
        "Lengkapi Bukti Komplain",
        "Ambil foto/video atau tulis keluhan terlebih dahulu sebelum ditampung."
      );
      return;
    }
    setStagedClaims((prev) => [
      ...prev,
      {
        id: `stage-${Date.now()}`,
        condition,
        comment: comment.trim() || `Bukti komplain kondisi: ${condition}`,
        photoUri,
        videoUri,
      },
    ]);
    setPhotoUri(null);
    setVideoUri(null);
    setComment("");
    void triggerHaptic("light");
  };

  const handleSubmitEntry = async () => {
    if (!order) return;

    if (activeTab === "unboxing_claim") {
      const itemsToSend =
        stagedClaims.length > 0
          ? stagedClaims
          : photoUri || videoUri || comment.trim()
            ? [
                {
                  id: `stage-${Date.now()}`,
                  condition,
                  comment:
                    comment.trim() || "Bukti unboxing & klaim pengiriman",
                  photoUri,
                  videoUri,
                },
              ]
            : [];

      if (itemsToSend.length === 0) {
        Alert.alert(
          "Bukti Komplain Kosong",
          "Ambil atau tampung minimal satu foto/video/keluhan komplain sebelum menekan Kirim Bukti."
        );
        return;
      }

      setSubmitting(true);
      try {
        const mergedPhoto =
          itemsToSend.find((item) => item.photoUri)?.photoUri ?? null;
        const mergedVideo =
          itemsToSend.find((item) => item.videoUri)?.videoUri ?? null;
        const mergedComment = itemsToSend
          .map((item, idx) =>
            itemsToSend.length > 1 ? `[#${idx + 1}] ${item.comment}` : item.comment
          )
          .join(" | ");
        const finalCondition =
          itemsToSend[itemsToSend.length - 1]?.condition ?? condition;

        await createReview(
          {
            order_id: order.id,
            truck_name: order.truck_name,
            rating: 1,
            condition_status: finalCondition,
            comment: mergedComment,
            photo_uri: mergedPhoto,
            video_uri: mergedVideo,
            review_type: "unboxing_claim",
            claim_status: "Diproses",
          },
          user?.id
        );

        setStagedClaims([]);
        setComment("");
        setPhotoUri(null);
        setVideoUri(null);

        await notifyAdminsOfUserActivity({
          actorUserId: user?.id,
          actorEmail: user?.email ?? undefined,
          orderId: order.id,
          title: `Pengaduan Komplain Baru (${order.truck_name})`,
          body: `${user?.email || "Pelanggan"} mengirim bukti komplain (${finalCondition}): ${mergedComment}`,
          eventType: "unboxing_claim_submitted",
          screen: "/admin",
        });

        await reloadDetail();
        Alert.alert(
          "Bukti Komplain Terkirim",
          "Status pengaduan komplain Anda kini: Diproses. Admin telah menerima notifikasi untuk meninjau bukti Anda."
        );
      } catch {
        Alert.alert("Gagal Mengirim", "Silakan coba kirim bukti kembali.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!comment.trim() && !photoUri && !videoUri) {
      Alert.alert(
        "Lengkapi Ulasan",
        "Masukkan komentar atau lampirkan foto/video terlebih dahulu."
      );
      return;
    }

    setSubmitting(true);
    try {
      const reviewType: ReviewType = "material_review";

      await createReview(
        {
          order_id: order.id,
          truck_name: order.truck_name,
          rating,
          condition_status: "Baik & Lengkap",
          comment: comment.trim() || "Ulasan pengantaran & barang",
          photo_uri: photoUri,
          video_uri: videoUri,
          review_type: reviewType,
        },
        user?.id
      );

      setComment("");
      setPhotoUri(null);
      setVideoUri(null);
      await notifyAdminsOfUserActivity({
        actorUserId: user?.id,
        actorEmail: user?.email ?? undefined,
        orderId: order.id,
        title: `Ulasan Barang Masuk (${order.truck_name})`,
        body: `${user?.email || "Pelanggan"} mengirim ulasan ${rating}/5: ${comment.trim() || "Bukti terlampir"}`,
        eventType: "material_review_submitted",
        screen: "/admin",
      });
      await reloadDetail();

      Alert.alert(
        "Tersimpan",
        "Ulasan tambahan terhadap barang & layanan driver berhasil disimpan."
      );
    } catch {
      Alert.alert("Gagal Menyimpan", "Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.background }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>
          Rincian Pesanan Tidak Ditemukan
        </Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.back()}
        >
          <Text style={styles.primaryBtnText}>Kembali</Text>
        </Pressable>
      </View>
    );
  }

  const isCompleted = order.status === "Selesai";
  const isActive =
    order.status === "Menunggu Konfirmasi" ||
    order.status === "Diproses" ||
    order.status === "Dalam Pengiriman";

  const extraReviews = reviews.filter(
    (r) => r.review_type !== "driver_rating"
  );
  const receiptNumber = `TRK-${order.id.slice(0, 8).toUpperCase()}`;

  const handleCopyReceipt = async () => {
    const summaryText = `Resi TrukKita: #${receiptNumber}\nArmada: ${order.truck_name} (1 Unit)\nStatus: ${order.status}\nPembayaran: ${order.payment_method ?? "Saldo TrukKita"}\nTotal: ${formatRupiah(order.total_price)}\nMuat: ${order.origin_address ?? "-"}\nTujuan: ${order.destination_address ?? "-"}`;
    await Clipboard.setStringAsync(summaryText);
    await triggerHaptic("success");
    setReceiptCopied(true);
    setTimeout(() => setReceiptCopied(false), 2200);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* RESI DIGITAL & RINGKASAN PESANAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.receiptBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.receiptLabel}>NOMOR RESI DIGITAL</Text>
            <Text style={[styles.receiptCode, { color: colors.text }]}>
              #{receiptNumber}
            </Text>
          </View>
          <Pressable
            style={[
              styles.copyReceiptBtn,
              { backgroundColor: receiptCopied ? "#15803D" : colors.primary },
            ]}
            onPress={() => void handleCopyReceipt()}
          >
            <Text style={styles.copyReceiptText}>
              {receiptCopied ? "✓ Disalin" : "📋 Salin Resi"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.topRow}>
          <Text style={[styles.title, { color: colors.text }]}>
            🚚 {order.truck_name} (1 Unit)
          </Text>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipText}>{order.status}</Text>
          </View>
        </View>

        <Text style={[styles.metaLine, { color: colors.textMuted }]}>
          {new Date(order.created_at).toLocaleString("id-ID")} •{" "}
          {order.capacity}
        </Text>
        <Text style={[styles.priceLine, { color: colors.primary }]}>
          Total Pembayaran: {formatRupiah(order.total_price)} (
          {order.payment_method ?? "Saldo TrukKita"})
        </Text>

        {Boolean(order.pangkalan_address) && (
          <Text style={[styles.addrLine, { color: colors.textMuted }]}>
            🏁 Pangkalan: {order.pangkalan_address}
          </Text>
        )}
        <Text style={[styles.addrLine, { color: colors.text }]}>
          🏭 Lokasi Muat: {order.origin_address}
        </Text>
        <Text style={[styles.addrLine, { color: colors.text }]}>
          📍 Alamat Tujuan: {order.destination_address}
        </Text>
        {Boolean(order.notes) && (
          <Text style={[styles.addrLine, { color: colors.textMuted }]}>
            📝 Catatan: {order.notes}
          </Text>
        )}

        {isActive && (
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={() =>
              router.push({
                pathname: "/pesanan",
                params: { orderId: order.id },
              })
            }
          >
            <Text style={styles.primaryBtnText}>
              📍 Pantau Pelacakan Realtime
            </Text>
          </Pressable>
        )}
      </View>

      {/* RATING DRIVER YANG SUDAH DIBERIKAN */}
      {isCompleted && (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            ⭐ Rating Driver yang Anda Berikan
          </Text>
          <Text style={[styles.driverLine, { color: colors.text }]}>
            Driver: {order.driver_name ?? "Budi Santoso"} (
            {order.driver_plate ?? "N 8421 TK"})
          </Text>

          {order.driver_review_rating ? (
            <View
              style={[
                styles.ratingBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={styles.ratingStars}>
                {"★".repeat(order.driver_review_rating)}
                {"☆".repeat(Math.max(0, 5 - order.driver_review_rating))} (
                {order.driver_review_rating}/5)
              </Text>
              {Boolean(order.driver_review_comment) && (
                <Text style={[styles.ratingComment, { color: colors.text }]}>
                  “{order.driver_review_comment}”
                </Text>
              )}
            </View>
          ) : (
            <Pressable
              style={[styles.outlineBtn, { borderColor: colors.primary }]}
              onPress={() =>
                router.push({
                  pathname: "/rating",
                  params: { orderId: order.id },
                })
              }
            >
              <Text style={[styles.outlineBtnText, { color: colors.primary }]}>
                Beri Rating Driver Sekarang
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {/* ULASAN BARANG/MATERIAL & KLAIM UNBOXING (KHUSUS SELESAI) */}
      {isCompleted && (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Ulasan Barang & Unboxing / Klaim Pengantaran
          </Text>

          <View style={styles.tabRow}>
            <Pressable
              style={[
                styles.tabBtn,
                {
                  backgroundColor:
                    activeTab === "material_review"
                      ? colors.primary
                      : colors.surfaceAlt,
                  borderColor:
                    activeTab === "material_review"
                      ? colors.primary
                      : colors.border,
                },
              ]}
              onPress={() => setActiveTab("material_review")}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  {
                    color:
                      activeTab === "material_review" ? "#FFFFFF" : colors.text,
                  },
                ]}
              >
                💬 Ulasan Barang & Driver
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.tabBtn,
                {
                  backgroundColor:
                    activeTab === "unboxing_claim"
                      ? "#B45309"
                      : colors.surfaceAlt,
                  borderColor:
                    activeTab === "unboxing_claim" ? "#B45309" : colors.border,
                },
              ]}
              onPress={() => {
                setActiveTab("unboxing_claim");
                setCondition("Rusak / Kurang");
              }}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  {
                    color:
                      activeTab === "unboxing_claim" ? "#FFFFFF" : colors.text,
                  },
                ]}
              >
                📦 Unboxing & Klaim
              </Text>
            </Pressable>
          </View>

          {activeTab === "material_review" ? (
            <View style={styles.starsPickRow}>
              <Text style={[styles.subLabel, { color: colors.textMuted }]}>
                Nilai Barang & Pengantaran:
              </Text>
              <View style={styles.starsFlex}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Pressable key={s} onPress={() => setRating(s)}>
                    <Text
                      style={{
                        fontSize: 26,
                        color: s <= rating ? "#F59E0B" : "#CBD5E1",
                      }}
                    >
                      ★
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.condRow}>
              {(["Rusak / Kurang", "Sedikit Lecet", "Baik & Lengkap"] as ItemCondition[]).map(
                (item) => {
                  const selected = condition === item;
                  return (
                    <Pressable
                      key={item}
                      style={[
                        styles.condChip,
                        {
                          backgroundColor: selected
                            ? "#FEF3C7"
                            : colors.surfaceAlt,
                          borderColor: selected ? "#D97706" : colors.border,
                        },
                      ]}
                      onPress={() => setCondition(item)}
                    >
                      <Text
                        style={[
                          styles.condChipText,
                          { color: selected ? "#92400E" : colors.text },
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  );
                }
              )}
            </View>
          )}

          {/* AMBIL FOTO / VIDEO KAMERA ATAU GALERI */}
          <View style={styles.mediaActionRow}>
            <Pressable
              style={[styles.mediaBtn, { borderColor: colors.primary }]}
              onPress={() => void handleOpenCamera()}
            >
              <Text style={[styles.mediaBtnText, { color: colors.primary }]}>
                📸 {cameraOpen ? "Tutup Kamera" : "Kamera Foto/Video"}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.mediaBtn, { borderColor: "#1D4ED8" }]}
              onPress={() => void handlePickMedia()}
            >
              <Text style={[styles.mediaBtnText, { color: "#1D4ED8" }]}>
                🗂️ Pilih dari Galeri
              </Text>
            </Pressable>
          </View>

          {cameraOpen && Platform.OS !== "web" && (
            <View style={styles.cameraWrap}>
              <View style={styles.camModeRow}>
                <Pressable
                  style={[
                    styles.camModeChip,
                    {
                      backgroundColor:
                        cameraMode === "picture"
                          ? colors.primary
                          : colors.surfaceAlt,
                      borderColor:
                        cameraMode === "picture"
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                  onPress={() => switchCameraMode("picture")}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: cameraMode === "picture" ? "#FFFFFF" : colors.text,
                    }}
                  >
                    📷 Mode Foto
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.camModeChip,
                    {
                      backgroundColor:
                        cameraMode === "video" ? "#15803D" : colors.surfaceAlt,
                      borderColor:
                        cameraMode === "video" ? "#15803D" : colors.border,
                    },
                  ]}
                  onPress={() => switchCameraMode("video")}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: cameraMode === "video" ? "#FFFFFF" : colors.text,
                    }}
                  >
                    🎥 Mode Video
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.camFlipChip,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                  disabled={isRecording}
                  onPress={() => {
                    setCameraReady(false);
                    setFacing((prev) => (prev === "back" ? "front" : "back"));
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>
                    🔄 Putar
                  </Text>
                </Pressable>
              </View>

              <CameraView
                key={`${cameraMode}-${facing}`}
                ref={cameraRef}
                style={styles.camera}
                facing={facing}
                mode={cameraMode}
                onCameraReady={() => setCameraReady(true)}
              />

              <View style={styles.cameraControls}>
                {cameraMode === "picture" ? (
                  <Pressable
                    style={[
                      styles.camCaptureBtn,
                      { opacity: cameraReady && !isCapturing ? 1 : 0.6 },
                    ]}
                    disabled={isCapturing}
                    onPress={() => void handleTakePhoto()}
                  >
                    <Text style={styles.camControlText}>
                      {isCapturing ? "Menyimpan Foto..." : "📷 Ambil Foto"}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={[
                      styles.camRecordBtn,
                      {
                        backgroundColor: isRecording ? "#991B1B" : "#15803D",
                        opacity: cameraReady || isRecording ? 1 : 0.6,
                      },
                    ]}
                    onPress={() => void handleToggleRecordVideo()}
                  >
                    <Text style={styles.camControlText}>
                      {isRecording ? "⏹️ Stop Rekam" : "🎥 Mulai Rekam Video"}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}

          {photoUri && (
            <View style={styles.previewWrap}>
              <Image source={{ uri: photoUri }} style={styles.previewImg} />
              <Pressable onPress={() => setPhotoUri(null)}>
                <Text style={styles.removeMediaText}>Hapus Foto</Text>
              </Pressable>
            </View>
          )}

          {videoUri && (
            <View style={styles.previewWrap}>
              <MediaVideoPlayer uri={videoUri} style={styles.previewVideo} />
              <Pressable onPress={() => setVideoUri(null)}>
                <Text style={styles.removeMediaText}>Hapus Video</Text>
              </Pressable>
            </View>
          )}

          <TextInput
            style={[
              styles.commentInput,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={comment}
            onChangeText={setComment}
            placeholder={
              activeTab === "unboxing_claim"
                ? "Jelaskan detail kerusakan atau barang yang kurang/hilang..."
                : "Tulis ulasan kualitas barang & layanan pengantaran driver..."
            }
            placeholderTextColor={colors.textMuted}
            multiline
          />

          {activeTab === "unboxing_claim" && (
            <Pressable
              style={[styles.outlineBtn, { borderColor: "#D97706" }]}
              onPress={handleStageClaimEvidence}
            >
              <Text style={[styles.outlineBtnText, { color: "#B45309" }]}>
                📥 Tampung Bukti Foto/Video Terlebih Dahulu
              </Text>
            </Pressable>
          )}

          {activeTab === "unboxing_claim" && stagedClaims.length > 0 && (
            <View
              style={{
                backgroundColor: "#FFFBEB",
                borderColor: "#FCD34D",
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                gap: 8,
              }}
            >
              <Text style={{ color: "#92400E", fontSize: 12, fontWeight: "800" }}>
                📦 Bukti Komplain Tertampung ({stagedClaims.length} lampiran siap
                dikirim):
              </Text>
              {stagedClaims.map((item, idx) => (
                <View
                  key={item.id}
                  style={{
                    backgroundColor: "#FFFFFF",
                    borderRadius: 8,
                    padding: 8,
                    gap: 4,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: "#1E293B" }}>
                      #{idx + 1} • {item.condition}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setStagedClaims((prev) =>
                          prev.filter((x) => x.id !== item.id)
                        )
                      }
                    >
                      <Text style={{ color: "#DC2626", fontSize: 11, fontWeight: "700" }}>
                        Hapus
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={{ fontSize: 12, color: "#475569" }}>
                    {item.comment}
                  </Text>
                  <Text style={{ fontSize: 11, color: "#64748B" }}>
                    {item.photoUri ? "📷 Foto terlampir " : ""}
                    {item.videoUri ? "🎥 Video terlampir" : ""}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <Pressable
            style={[
              styles.primaryBtn,
              {
                backgroundColor:
                  activeTab === "unboxing_claim" ? "#B45309" : "#15803D",
              },
            ]}
            disabled={submitting}
            onPress={() => void handleSubmitEntry()}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {activeTab === "unboxing_claim"
                  ? "📤 Kirim Bukti Komplain"
                  : "Kirim Ulasan Barang & Driver"}
              </Text>
            )}
          </Pressable>

          <Pressable
            style={[styles.outlineBtn, { borderColor: "#0F766E" }]}
            onPress={() =>
              router.push({
                pathname: "/dokumen",
                params: { orderId: order.id, truckName: order.truck_name },
              })
            }
          >
            <Text style={[styles.outlineBtnText, { color: "#0F766E" }]}>
              📄 Lampirkan / Baca Dokumen Bukti Tambahan
            </Text>
          </Pressable>

          {/* DAFTAR ULASAN & KLAIM YANG SUDAH DIKIRIM */}
          {extraReviews.length > 0 && (
            <View style={styles.historyBlock}>
              <Text style={[styles.subLabel, { color: colors.text }]}>
                Dokumentasi & Ulasan Tersimpan:
              </Text>
              {extraReviews.map((rev) => (
                <View
                  key={rev.id}
                  style={[
                    styles.revItem,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.revBadge, { color: colors.primary }]}>
                    {rev.review_type === "unboxing_claim"
                      ? `📦 Pengaduan Komplain • ${rev.condition_status}`
                      : `⭐ Ulasan Barang & Driver (${rev.rating}/5)`}
                  </Text>
                  {rev.review_type === "unboxing_claim" && (
                    <View
                      style={{
                        backgroundColor:
                          rev.claim_status === "Disetujui"
                            ? "#DCFCE7"
                            : rev.claim_status === "Ditolak"
                              ? "#FEE2E2"
                              : "#FEF3C7",
                        borderRadius: 8,
                        padding: 8,
                        marginVertical: 2,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color:
                            rev.claim_status === "Disetujui"
                              ? "#15803D"
                              : rev.claim_status === "Ditolak"
                                ? "#B91C1C"
                                : "#92400E",
                        }}
                      >
                        {rev.claim_status === "Disetujui"
                          ? "✅ Telah disetujui, silahkan menunggu konfirmasi ganti rugi dari pihak penjual dan driver"
                          : rev.claim_status === "Ditolak"
                            ? "❌ Komplain ditolak — Anda tidak mendapatkan hak untuk ganti rugi"
                            : "⏳ Pengaduan Komplain Diproses (Menunggu konfirmasi Admin)"}
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.revComment, { color: colors.text }]}>
                    {rev.comment}
                  </Text>
                  {rev.photo_uri && (
                    <Image
                      source={{ uri: rev.photo_uri }}
                      style={styles.savedImg}
                    />
                  )}
                  {rev.video_uri && (
                    <MediaVideoPlayer
                      uri={rev.video_uri}
                      style={styles.previewVideo}
                    />
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  receiptBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  receiptLabel: {
    color: "#64748B",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  receiptCode: {
    fontSize: 15,
    fontWeight: "800",
  },
  copyReceiptBtn: {
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  copyReceiptText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 17, fontWeight: "800", flex: 1 },
  statusChip: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusChipText: { fontSize: 11, fontWeight: "800", color: "#334155" },
  metaLine: { fontSize: 12 },
  priceLine: { fontSize: 15, fontWeight: "800" },
  addrLine: { fontSize: 13, lineHeight: 19 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  driverLine: { fontSize: 13, fontWeight: "700" },
  ratingBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  ratingStars: { fontSize: 16, fontWeight: "800", color: "#D97706" },
  ratingComment: { fontSize: 13, fontStyle: "italic" },
  tabRow: { flexDirection: "row", gap: 8 },
  tabBtn: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  tabBtnText: { fontSize: 12, fontWeight: "800" },
  starsPickRow: { gap: 4 },
  starsFlex: { flexDirection: "row", gap: 8 },
  subLabel: { fontSize: 12, fontWeight: "700" },
  condRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  condChip: {
    borderWidth: 1.2,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  condChipText: { fontSize: 11, fontWeight: "700" },
  mediaActionRow: { flexDirection: "row", gap: 8 },
  mediaBtn: {
    flex: 1,
    borderWidth: 1.3,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  mediaBtnText: { fontSize: 12, fontWeight: "800" },
  cameraWrap: { borderRadius: 12, overflow: "hidden", gap: 8 },
  camModeRow: { flexDirection: "row", gap: 6 },
  camModeChip: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  camFlipChip: {
    borderWidth: 1.2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  camera: { width: "100%", height: 240 },
  cameraControls: { flexDirection: "row", gap: 8 },
  camCaptureBtn: {
    flex: 1,
    backgroundColor: "#C62828",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  camRecordBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  camControlText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  previewWrap: { gap: 6 },
  previewImg: { width: "100%", height: 180, borderRadius: 12 },
  savedImg: { width: "100%", height: 150, borderRadius: 10, marginTop: 4 },
  previewVideo: { width: "100%", height: 180, borderRadius: 12 },
  removeMediaText: { color: "#DC2626", fontSize: 12, fontWeight: "700" },
  commentInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 80,
    fontSize: 13,
    textAlignVertical: "top",
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  outlineBtn: {
    borderWidth: 1.3,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  outlineBtnText: { fontSize: 13, fontWeight: "800" },
  historyBlock: { gap: 8, marginTop: 6 },
  revItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  revBadge: { fontSize: 12, fontWeight: "800" },
  revComment: { fontSize: 13, lineHeight: 18 },
});
