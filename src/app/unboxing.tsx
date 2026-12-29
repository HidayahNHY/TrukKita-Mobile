import {
  CameraView,
  type CameraType,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import { createElement, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAppTheme } from "./_layout";
import { MediaVideoPlayer } from "../components/MediaVideoPlayer";
import { useAuth } from "../contexts/AuthContext";
import {
  cancelUnboxingReminder,
  sendInstantNotification,
} from "../services/notificationService";
import { fetchOrders, type TruckOrder } from "../services/orderService";
import {
  createReview,
  deleteReview,
  fetchReviews,
  type ItemCondition,
  type UnboxingReview,
} from "../services/reviewService";
import { triggerHaptic } from "../utils/haptics";

function getParam(val?: string | string[]) {
  return Array.isArray(val) ? val[0] : val;
}

const CONDITIONS: ItemCondition[] = [
  "Baik & Lengkap",
  "Sedikit Lecet",
  "Rusak / Kurang",
];

export default function UnboxingScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    truckName?: string | string[];
  }>();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  // Modul 5: Camera & Microphone Permissions
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [cameraMode, setCameraMode] = useState<"picture" | "video">("picture");
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(true);

  // State rekaman video (Android/iOS & Web MediaRecorder)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const webRecorderRef = useRef<MediaRecorder | null>(null);
  const webStreamRef = useRef<MediaStream | null>(null);
  const webPreviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const webChunksRef = useRef<Blob[]>([]);

  // Hasil media unboxing
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [videoUri, setVideoUri] = useState<string | null>(null);

  // Form ulasan konsumen
  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(
    getParam(params.orderId) || "TRK-DEMO-001"
  );
  const [selectedTruckName, setSelectedTruckName] = useState(
    getParam(params.truckName) || "Fuso"
  );
  const [rating, setRating] = useState(5);
  const [conditionStatus, setConditionStatus] =
    useState<ItemCondition>("Baik & Lengkap");
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Daftar ulasan tersimpan
  const [reviews, setReviews] = useState<UnboxingReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#262626" : "#F1F5F9",
    primary: "#C62828",
    accent: "#C62828",
    inputBg: isDark ? "#141414" : "#F8FAFC",
  };

  const initialParamOrderId = getParam(params.orderId);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchOrders().catch(() => [] as TruckOrder[]),
      fetchReviews(),
    ])
      .then(([ordList, revList]) => {
        if (!active) return;
        setOrders(ordList);
        if (ordList.length > 0 && !initialParamOrderId) {
          setSelectedOrderId(ordList[0].id);
          setSelectedTruckName(ordList[0].truck_name);
        }
        setReviews(revList);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [initialParamOrderId]);

  // Timer durasi rekaman video
  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const timer = setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  // Cleanup web stream saat unmount atau ganti mode
  useEffect(() => {
    return () => {
      webStreamRef.current?.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
    };
  }, []);

  const stopWebStream = () => {
    webStreamRef.current?.getTracks().forEach((t) => t.stop());
    webStreamRef.current = null;
    if (webPreviewVideoRef.current) {
      webPreviewVideoRef.current.srcObject = null;
    }
  };

  const toggleFacing = () => {
    setFacing((cur) => (cur === "back" ? "front" : "back"));
  };

  const handleRequestAllPermissions = async () => {
    setErrorMessage(null);
    const camRes = await requestCameraPermission();
    const micRes = await requestMicPermission();
    if (!camRes.granted) {
      setErrorMessage(
        "Izin kamera ditolak. Aktifkan izin kamera pada perangkat/browser."
      );
    } else if (!micRes.granted) {
      setErrorMessage(
        "Izin mikrofon diperlukan untuk merekam audio saat video unboxing."
      );
    }
  };

  // Tangkap Foto Unboxing
  const handleTakePhoto = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!cameraRef.current) return;

    setIsCapturing(true);
    try {
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });
      if (picture?.uri) {
        setPhotoUri(picture.uri);
        await triggerHaptic("success");
        setStatusMessage("📷 Foto unboxing berhasil ditangkap!");
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengambil foto."
      );
    } finally {
      setIsCapturing(false);
    }
  };

  // Rekam Video Unboxing (Native expo-camera + Web MediaRecorder)
  const handleToggleVideoRecord = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (Platform.OS === "web") {
      if (isRecording) {
        webRecorderRef.current?.stop();
        setIsRecording(false);
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      ) {
        setErrorMessage(
          "Browser ini tidak mendukung MediaRecorder. Gunakan tombol Upload Media dari Perangkat di bawah."
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing === "front" ? "user" : "environment" },
          audio: true,
        });
        webStreamRef.current = stream;
        if (webPreviewVideoRef.current) {
          webPreviewVideoRef.current.srcObject = stream;
          void webPreviewVideoRef.current.play();
        }

        webChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        webRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            webChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const blob = new Blob(webChunksRef.current, { type: "video/webm" });
          const url = URL.createObjectURL(blob);
          setVideoUri(url);
          setStatusMessage("🎥 Video unboxing berhasil direkam!");
          stopWebStream();
        };

        setRecordSeconds(0);
        recorder.start();
        setIsRecording(true);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? `Gagal memulai rekaman kamera web: ${err.message}`
            : "Kamera web tidak tersedia untuk perekaman video."
        );
      }
      return;
    }

    // Android / iOS native recording menggunakan CameraView.recordAsync()
    if (!cameraRef.current) return;

    if (isRecording) {
      cameraRef.current.stopRecording();
      setIsRecording(false);
      await triggerHaptic("success");
      return;
    }

    try {
      setRecordSeconds(0);
      setIsRecording(true);
      await triggerHaptic("medium");
      const result = await cameraRef.current.recordAsync({
        maxDuration: 60,
      });
      setIsRecording(false);
      if (result?.uri) {
        setVideoUri(result.uri);
        await triggerHaptic("success");
        setStatusMessage("🎥 Video unboxing berhasil direkam!");
      }
    } catch (err) {
      setIsRecording(false);
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal merekam video unboxing."
      );
    }
  };

  // Alternatif pilih foto/video dari galeri/file jika tidak memakai kamera langsung
  const handlePickMediaFallback = async (kind: "image" | "video") => {
    setErrorMessage(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: kind === "image" ? "image/*" : "video/*",
        copyToCacheDirectory: true,
      });
      if (!res.canceled && res.assets.length > 0) {
        const asset = res.assets[0];
        if (kind === "image") {
          setPhotoUri(asset.uri);
          setStatusMessage(`📷 Foto "${asset.name}" dimuat untuk ulasan.`);
        } else {
          setVideoUri(asset.uri);
          setStatusMessage(`🎥 Video "${asset.name}" dimuat untuk ulasan.`);
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memilih file media."
      );
    }
  };

  const handleSubmitReview = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (!comment.trim()) {
      setErrorMessage("Tuliskan penilaian / komentar unboxing terlebih dahulu.");
      return;
    }

    if (!photoUri && !videoUri) {
      setErrorMessage(
        "Ambil minimal 1 foto atau video unboxing barang menggunakan kamera."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await createReview(
        {
          order_id: selectedOrderId,
          truck_name: selectedTruckName,
          rating,
          condition_status: conditionStatus,
          comment: comment.trim(),
          photo_uri: photoUri,
          video_uri: videoUri,
        },
        auth.user?.id
      );

      setReviews((prev) => [saved, ...prev]);
      setComment("");
      setPhotoUri(null);
      setVideoUri(null);
      void cancelUnboxingReminder(selectedOrderId);
      void sendInstantNotification({
        title: `Terima Kasih atas Ulasan ${selectedTruckName}!`,
        body: `Dokumentasi unboxing & rating ${rating}/5 bintang telah tersimpan.`,
        channelId: "reminders_promo",
        data: {
          screen: "/unboxing",
          orderId: selectedOrderId,
          truckName: selectedTruckName,
          eventType: "review_submitted",
        },
      });
      await triggerHaptic("success");
      setStatusMessage(
        "⭐ Ulasan & dokumentasi unboxing berhasil disimpan!"
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menyimpan ulasan."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteReview = async (id: string) => {
    await deleteReview(id);
    setReviews((prev) => prev.filter((r) => r.id !== id));
    await triggerHaptic("light");
  };

  const formatTimer = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  };

  const permissionsGranted =
    cameraPermission?.granted &&
    (cameraMode === "picture" || micPermission?.granted);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* HEADER */}
      <View style={styles.header}>
        <Text style={styles.headerEyebrow}>MODUL 5 • EXPO CAMERA ACCESS</Text>
        <Text style={styles.headerTitle}>📸 Unboxing & Review Konsumen</Text>
        <Text style={styles.headerSubtitle}>
          Tangkap foto atau rekam video unboxing barang yang dikirim truk
          sebagai bukti dokumentasi dan penilaian jasa distribusi.
        </Text>
      </View>

      {/* PILIH PESANAN YANG DINILAI */}
      {orders.length > 0 && (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            1. Pilih Pengiriman / Pesanan
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 10 }}
          >
            {orders.map((ord) => {
              const active = ord.id === selectedOrderId;
              return (
                <Pressable
                  key={ord.id}
                  style={[
                    styles.orderChip,
                    {
                      backgroundColor: active ? colors.accent : colors.soft,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                  onPress={() => {
                    setSelectedOrderId(ord.id);
                    setSelectedTruckName(ord.truck_name);
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#FFFFFF" : colors.text,
                      fontSize: 12,
                      fontWeight: "bold",
                    }}
                  >
                    🚛 {ord.truck_name} ({ord.status})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* KAMERA FOTO & REKAM VIDEO UNBOXING */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.cameraTopBar}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            2. Kamera Unboxing (Foto & Video)
          </Text>
          <Pressable
            style={[styles.toggleCamBtn, { borderColor: colors.border }]}
            onPress={() => {
              if (cameraOpen) stopWebStream();
              setCameraOpen((o) => !o);
            }}
          >
            <Text style={{ color: colors.text, fontSize: 11, fontWeight: "700" }}>
              {cameraOpen ? "Tutup Kamera" : "Buka Kamera"}
            </Text>
          </Pressable>
        </View>

        {/* Switch Mode Foto / Video */}
        <View style={styles.modeSwitchRow}>
          <Pressable
            style={[
              styles.modeBtn,
              {
                backgroundColor:
                  cameraMode === "picture" ? colors.primary : colors.soft,
              },
            ]}
            onPress={() => {
              if (!isRecording) {
                stopWebStream();
                setCameraMode("picture");
              }
            }}
          >
            <Text
              style={{
                color: cameraMode === "picture" ? "#FFFFFF" : colors.text,
                fontSize: 12,
                fontWeight: "bold",
              }}
            >
              📷 Ambil Foto
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.modeBtn,
              {
                backgroundColor:
                  cameraMode === "video" ? colors.primary : colors.soft,
              },
            ]}
            onPress={() => {
              if (!isRecording) {
                setCameraMode("video");
              }
            }}
          >
            <Text
              style={{
                color: cameraMode === "video" ? "#FFFFFF" : colors.text,
                fontSize: 12,
                fontWeight: "bold",
              }}
            >
              🎥 Rekam Video
            </Text>
          </Pressable>
        </View>

        {cameraOpen && (
          <View style={styles.cameraFrame}>
            {!cameraPermission || !micPermission ? (
              <View style={styles.permBox}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.permText}>
                  Memeriksa izin kamera & mikrofon...
                </Text>
              </View>
            ) : !permissionsGranted ? (
              <View style={styles.permBox}>
                <Text style={styles.permText}>
                  TrukKita membutuhkan izin kamera{" "}
                  {cameraMode === "video" ? "dan mikrofon " : ""}untuk
                  dokumentasi unboxing barang.
                </Text>
                <Pressable
                  style={styles.permBtn}
                  onPress={() => void handleRequestAllPermissions()}
                >
                  <Text style={styles.permBtnText}>
                    Izinkan Akses Kamera & Mikrofon
                  </Text>
                </Pressable>
              </View>
            ) : Platform.OS === "web" && cameraMode === "video" ? (
              <View style={styles.cameraWrapper}>
                {createElement("video", {
                  ref: webPreviewVideoRef,
                  autoPlay: true,
                  muted: true,
                  playsInline: true,
                  style: {
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    backgroundColor: "#0F172A",
                  },
                })}
                {!isRecording && (
                  <View style={styles.webVideoHint}>
                    <Text style={styles.webVideoHintText}>
                      Klik &quot;Mulai Rekam Video&quot; di bawah untuk
                      mengaktifkan kamera & mikrofon browser.
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.cameraWrapper}>
                <CameraView
                  ref={cameraRef}
                  style={styles.cameraView}
                  facing={facing}
                  mode={cameraMode}
                  enableTorch={torchEnabled}
                />
              </View>
            )}

            {/* Overlay status rekaman */}
            {isRecording && (
              <View style={styles.recBadge}>
                <View style={styles.recDot} />
                <Text style={styles.recText}>
                  REC {formatTimer(recordSeconds)} / 01:00
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Kontrol Kamera */}
        {cameraOpen && permissionsGranted && (
          <View style={styles.camControlsRow}>
            <Pressable
              style={[styles.camToolBtn, { borderColor: colors.border }]}
              onPress={toggleFacing}
              disabled={isRecording}
            >
              <Text style={[styles.camToolText, { color: colors.text }]}>
                🔄 Flip ({facing === "back" ? "Belakang" : "Depan"})
              </Text>
            </Pressable>

            {Platform.OS !== "web" && (
              <Pressable
                style={[
                  styles.camToolBtn,
                  {
                    borderColor: torchEnabled ? "#F59E0B" : colors.border,
                    backgroundColor: torchEnabled ? "#FEF3C7" : "transparent",
                  },
                ]}
                onPress={() => setTorchEnabled((t) => !t)}
              >
                <Text style={[styles.camToolText, { color: colors.text }]}>
                  ⚡ Flash {torchEnabled ? "ON" : "OFF"}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Tombol Shutter Foto / Rekam Video */}
        {cameraOpen && permissionsGranted && (
          <Pressable
            accessibilityRole="button"
            style={[
              styles.shutterBtn,
              {
                backgroundColor: isRecording ? "#B91C1C" : colors.accent,
              },
            ]}
            onPress={() =>
              cameraMode === "picture"
                ? void handleTakePhoto()
                : void handleToggleVideoRecord()
            }
            disabled={isCapturing}
          >
            {isCapturing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.shutterBtnText}>
                {cameraMode === "picture"
                  ? "📸 Ambil Foto Unboxing"
                  : isRecording
                    ? "⏹ Hentikan Rekaman Video"
                    : "⏺ Mulai Rekam Video Unboxing"}
              </Text>
            )}
          </Pressable>
        )}

        {/* Fallback pilih file galeri jika kamera perangkat terbatas */}
        <View style={styles.fallbackRow}>
          <Pressable
            style={[styles.fallbackBtn, { borderColor: colors.border }]}
            onPress={() => void handlePickMediaFallback("image")}
          >
            <Text style={[styles.fallbackText, { color: colors.secondary }]}>
              🖼️ Pilih Foto dari Galeri
            </Text>
          </Pressable>
          <Pressable
            style={[styles.fallbackBtn, { borderColor: colors.border }]}
            onPress={() => void handlePickMediaFallback("video")}
          >
            <Text style={[styles.fallbackText, { color: colors.secondary }]}>
              🎞️ Pilih Video dari Galeri
            </Text>
          </Pressable>
        </View>

        {/* Preview Media yang Sudah Diambil */}
        {(photoUri || videoUri) && (
          <View style={styles.previewSection}>
            <Text style={[styles.previewHeading, { color: colors.text }]}>
              Hasil Dokumentasi Unboxing:
            </Text>

            {photoUri && (
              <View style={styles.mediaCard}>
                <Image
                  source={{ uri: photoUri }}
                  style={styles.photoPreview}
                  resizeMode="cover"
                />
                <Pressable
                  style={styles.removeMediaBtn}
                  onPress={() => setPhotoUri(null)}
                >
                  <Text style={styles.removeMediaText}>✕ Hapus Foto</Text>
                </Pressable>
              </View>
            )}

            {videoUri && (
              <View style={styles.mediaCard}>
                <MediaVideoPlayer uri={videoUri} />
                <Pressable
                  style={styles.removeMediaBtn}
                  onPress={() => setVideoUri(null)}
                >
                  <Text style={styles.removeMediaText}>✕ Hapus Video</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </View>

      {/* FORM PENILAIAN KONSUMEN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          3. Penilaian Barang & Jasa Pengantaran
        </Text>

        <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
          Rating Kepuasan ({rating}/5 Bintang)
        </Text>
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((star) => (
            <Pressable
              key={star}
              onPress={() => setRating(star)}
              style={styles.starBtn}
            >
              <Text style={styles.starIcon}>{star <= rating ? "⭐" : "☆"}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
          Kondisi Barang Diterima
        </Text>
        <View style={styles.conditionRow}>
          {CONDITIONS.map((cond) => {
            const active = conditionStatus === cond;
            return (
              <Pressable
                key={cond}
                style={[
                  styles.conditionChip,
                  {
                    backgroundColor: active ? colors.primary : colors.soft,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setConditionStatus(cond)}
              >
                <Text
                  style={{
                    color: active ? "#FFFFFF" : colors.text,
                    fontSize: 11,
                    fontWeight: "bold",
                  }}
                >
                  {cond}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
          Ulasan / Catatan Unboxing Konsumen
        </Text>
        <TextInput
          style={[
            styles.textArea,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          value={comment}
          onChangeText={setComment}
          placeholder="Contoh: Pasir & semen tiba tepat waktu, kondisi terpal aman dan jumlah sak sesuai pesanan."
          placeholderTextColor={colors.secondary}
          multiline
          numberOfLines={3}
        />

        {errorMessage && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
          </View>
        )}

        {statusMessage && (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{statusMessage}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          style={[
            styles.submitBtn,
            isSubmitting && { opacity: 0.6 },
          ]}
          onPress={() => void handleSubmitReview()}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitBtnText}>
              💾 Simpan Penilaian & Dokumentasi Unboxing
            </Text>
          )}
        </Pressable>

        {(photoUri || videoUri) && (
          <Pressable
            accessibilityRole="button"
            style={styles.sendToSellerBtn}
            onPress={() =>
              router.push({
                pathname: "/dokumen",
                params: {
                  orderId: selectedOrderId,
                  truckName: selectedTruckName,
                  preloadedUri: videoUri || photoUri || "",
                  preloadedName: videoUri
                    ? `unboxing_${Date.now()}.mp4`
                    : `unboxing_${Date.now()}.jpg`,
                  preloadedMime: videoUri ? "video/mp4" : "image/jpeg",
                },
              })
            }
          >
            <Text style={styles.sendToSellerText}>
              📤 Lanjut Upload Bukti Ini ke Penjual
            </Text>
          </Pressable>
        )}
      </View>

      {/* DAFTAR ULASAN & DOKUMENTASI UNBOXING TERSIMPAN */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          📋 Riwayat Dokumentasi & Ulasan Unboxing
        </Text>

        {loadingReviews ? (
          <ActivityIndicator
            color={colors.primary}
            style={{ marginVertical: 20 }}
          />
        ) : reviews.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.secondary }]}>
            Belum ada dokumentasi unboxing. Ambil foto atau rekam video di atas
            untuk menyimpan ulasan pertama.
          </Text>
        ) : (
          reviews.map((rev) => (
            <View
              key={rev.id}
              style={[
                styles.reviewItem,
                { backgroundColor: colors.soft, borderColor: colors.border },
              ]}
            >
              <View style={styles.reviewHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.reviewTruck, { color: colors.text }]}>
                    🚛 {rev.truck_name} • {"⭐".repeat(rev.rating)}
                  </Text>
                  <Text style={styles.reviewCond}>{rev.condition_status}</Text>
                </View>
                <Pressable onPress={() => void handleDeleteReview(rev.id)}>
                  <Text style={styles.deleteRevText}>Hapus</Text>
                </Pressable>
              </View>

              <Text style={[styles.reviewComment, { color: colors.text }]}>
                {rev.comment}
              </Text>

              {rev.photo_uri && (
                <Image
                  source={{ uri: rev.photo_uri }}
                  style={styles.savedPhoto}
                  resizeMode="cover"
                />
              )}

              {rev.video_uri && (
                <MediaVideoPlayer
                  uri={rev.video_uri}
                  style={{ marginTop: 8, height: 180 }}
                />
              )}

              <Text style={[styles.reviewDate, { color: colors.secondary }]}>
                {new Date(rev.created_at).toLocaleString("id-ID", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </Text>
            </View>
          ))
        )}
      </View>

      <Pressable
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
  header: {
    backgroundColor: "#1E293B",
    padding: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerEyebrow: {
    color: "#FCD34D",
    fontSize: 10,
    fontWeight: "bold",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  headerTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },
  headerSubtitle: {
    color: "#CBD5E1",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 15, fontWeight: "bold" },
  orderChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  cameraTopBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  toggleCamBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  modeSwitchRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    marginBottom: 12,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: "center",
  },
  cameraFrame: {
    width: "100%",
    height: 310,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative",
  },
  cameraWrapper: { flex: 1, width: "100%", height: "100%" },
  cameraView: { flex: 1, width: "100%", height: "100%" },
  webVideoHint: {
    position: "absolute",
    inset: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    pointerEvents: "none",
  },
  webVideoHintText: {
    color: "#E2E8F0",
    fontSize: 12,
    textAlign: "center",
    backgroundColor: "rgba(15,23,42,0.7)",
    padding: 10,
    borderRadius: 8,
  },
  permBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  permText: { color: "#E2E8F0", fontSize: 13, textAlign: "center", lineHeight: 19 },
  permBtn: {
    backgroundColor: "#C62828",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  permBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 12 },
  recBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(220, 38, 38, 0.9)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 6,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFFFFF",
  },
  recText: { color: "#FFFFFF", fontSize: 11, fontWeight: "bold" },
  camControlsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  camToolBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
  },
  camToolText: { fontSize: 12, fontWeight: "600" },
  shutterBtn: {
    marginTop: 10,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  shutterBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold" },
  fallbackRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  fallbackBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
  },
  fallbackText: { fontSize: 11, fontWeight: "600" },
  previewSection: { marginTop: 14 },
  previewHeading: { fontSize: 13, fontWeight: "bold", marginBottom: 8 },
  mediaCard: { marginBottom: 10 },
  photoPreview: { width: "100%", height: 220, borderRadius: 12 },
  removeMediaBtn: {
    alignSelf: "flex-end",
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#FEE2E2",
  },
  removeMediaText: { color: "#B91C1C", fontSize: 11, fontWeight: "bold" },
  fieldLabel: { fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  starsRow: { flexDirection: "row", gap: 8 },
  starBtn: { padding: 4 },
  starIcon: { fontSize: 28 },
  conditionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  conditionChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 80,
    textAlignVertical: "top",
  },
  errorBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#FEE2E2",
  },
  errorText: { color: "#991B1B", fontSize: 12, fontWeight: "600" },
  successBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
  },
  successText: { color: "#166534", fontSize: 12, fontWeight: "600" },
  submitBtn: {
    marginTop: 14,
    backgroundColor: "#C62828",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  submitBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold" },
  sendToSellerBtn: {
    marginTop: 10,
    backgroundColor: "#047857",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  sendToSellerText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  emptyText: { fontSize: 12, marginTop: 10, lineHeight: 18 },
  reviewItem: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  reviewTruck: { fontSize: 13, fontWeight: "bold" },
  reviewCond: {
    color: "#16A34A",
    fontSize: 11,
    fontWeight: "bold",
    marginTop: 2,
  },
  deleteRevText: { color: "#DC2626", fontSize: 11, fontWeight: "bold" },
  reviewComment: { fontSize: 13, marginTop: 8, lineHeight: 18 },
  savedPhoto: { width: "100%", height: 170, borderRadius: 10, marginTop: 8 },
  reviewDate: { fontSize: 10, marginTop: 8 },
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
