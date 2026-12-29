import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { createElement, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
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
import { notifyAdminsOfUserActivity } from "../services/adminControlService";
import {
  deleteOrderDocument,
  fetchOrderDocuments,
  formatFileSize,
  type OrderProofDocument,
  type ProofCategory,
  readDocumentTextContent,
  uploadOrderDocument,
} from "../services/documentService";
import { sendInstantNotification } from "../services/notificationService";
import { fetchOrders, type TruckOrder } from "../services/orderService";
import { triggerHaptic } from "../utils/haptics";

function getParam(val?: string | string[]) {
  return Array.isArray(val) ? val[0] : val;
}

const CATEGORIES: ProofCategory[] = [
  "Bukti Barang Diterima",
  "Surat Jalan / DO",
  "Bukti Foto/Video Kondisi",
  "Dokumen Komplain / Klaim",
];

type SelectedAsset = {
  uri: string;
  name: string;
  size?: number | null;
  mimeType?: string | null;
  textPreview?: string | null;
};

function detectKind(
  mime?: string | null,
  name?: string | null
): "image" | "video" | "pdf" | "text" | "other" {
  const m = (mime ?? "").toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (m.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif)$/i.test(n)) {
    return "image";
  }
  if (m.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(n)) {
    return "video";
  }
  if (m.includes("pdf") || n.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    m.startsWith("text/") ||
    m.includes("json") ||
    m.includes("csv") ||
    /\.(txt|csv|json|md|log|xml)$/i.test(n)
  ) {
    return "text";
  }
  return "other";
}

export default function DokumenScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    truckName?: string | string[];
    preloadedUri?: string | string[];
    preloadedName?: string | string[];
    preloadedMime?: string | string[];
  }>();

  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";
  const auth = useAuth();

  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(
    getParam(params.orderId) || "TRK-DEMO-001"
  );
  const [selectedTruckName, setSelectedTruckName] = useState(
    getParam(params.truckName) || "Fuso"
  );
  const [category, setCategory] = useState<ProofCategory>(
    "Bukti Barang Diterima"
  );
  const [notes, setNotes] = useState("");

  // State file yang dipilih via expo-document-picker
  const [pickedAsset, setPickedAsset] = useState<SelectedAsset | null>(() => {
    const preUri = getParam(params.preloadedUri);
    if (!preUri) return null;
    return {
      uri: preUri,
      name: getParam(params.preloadedName) || "unboxing_media",
      mimeType: getParam(params.preloadedMime) || "image/jpeg",
    };
  });

  const [isReadingFile, setIsReadingFile] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Daftar bukti terkirim & modal pembaca dokumen
  const [documents, setDocuments] = useState<OrderProofDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [readerDoc, setReaderDoc] = useState<OrderProofDocument | null>(null);

  const colors = {
    background: isDark ? "#121212" : "#F5F7FA",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    secondary: isDark ? "#BBBBBB" : "#64748B",
    border: isDark ? "#383838" : "#E2E8F0",
    soft: isDark ? "#262626" : "#F1F5F9",
    accent: "#C62828",
    primary: "#C62828",
    inputBg: isDark ? "#141414" : "#F8FAFC",
  };

  const initialParamOrderId = getParam(params.orderId);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchOrders().catch(() => [] as TruckOrder[]),
      fetchOrderDocuments(),
    ])
      .then(([ordList, docList]) => {
        if (!active) return;
        setOrders(ordList);
        if (ordList.length > 0 && !initialParamOrderId) {
          setSelectedOrderId(ordList[0].id);
          setSelectedTruckName(ordList[0].truck_name);
        }
        setDocuments(docList);
      })
      .finally(() => {
        if (active) setLoadingDocs(false);
      });
    return () => {
      active = false;
    };
  }, [initialParamOrderId]);

  // Pilih file menggunakan expo-document-picker & langsung baca isinya
  const handlePickDocument = async (
    pickerType: string | string[] = "*/*"
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: pickerType,
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      setIsReadingFile(true);

      const textPreview = await readDocumentTextContent(asset);

      setPickedAsset({
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? null,
        mimeType: asset.mimeType ?? "application/octet-stream",
        textPreview,
      });

      await triggerHaptic("light");
      setStatusMessage(
        textPreview
          ? `📄 Dokumen "${asset.name}" berhasil dipilih & isi dokumen terbaca!`
          : `📎 File "${asset.name}" siap diupload ke penjual.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Gagal memilih dokumen: ${err.message}`
          : "Terjadi kesalahan saat memilih dokumen."
      );
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleOpenExternal = async (uri: string) => {
    try {
      if (Platform.OS === "web") {
        window.open(uri, "_blank", "noopener,noreferrer");
      } else {
        await WebBrowser.openBrowserAsync(uri).catch(() =>
          Linking.openURL(uri)
        );
      }
    } catch {
      setErrorMessage("Perangkat tidak memiliki penampil eksternal untuk URI ini.");
    }
  };

  const handleUploadToSeller = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (!pickedAsset) {
      setErrorMessage(
        "Pilih dokumen, foto, atau video bukti terlebih dahulu sebelum mengirim."
      );
      return;
    }

    setIsUploading(true);
    try {
      const saved = await uploadOrderDocument(
        {
          order_id: selectedOrderId,
          truck_name: selectedTruckName,
          category,
          file_name: pickedAsset.name,
          file_size: pickedAsset.size ?? null,
          mime_type: pickedAsset.mimeType ?? null,
          file_uri: pickedAsset.uri,
          text_preview: pickedAsset.textPreview ?? null,
          notes: notes.trim() || null,
        },
        auth.user?.id
      );

      setDocuments((prev) => [saved, ...prev]);
      setPickedAsset(null);
      setNotes("");
      void notifyAdminsOfUserActivity({
        actorUserId: auth.user?.id,
        actorEmail: auth.user?.email ?? undefined,
        orderId: saved.order_id,
        title: `Dokumen Bukti Baru (${saved.category})`,
        body: `${auth.user?.email || "Pelanggan"} mengunggah "${saved.file_name}" untuk armada ${saved.truck_name}.`,
        eventType: "document_uploaded",
        screen: "/admin",
      });
      void sendInstantNotification({
        title: "Bukti Dokumen Terkirim ke Penjual",
        body: `${saved.category}: "${saved.file_name}" berhasil dikirim untuk armada ${saved.truck_name}.`,
        channelId: "orders_docs",
        data: {
          screen: "/dokumen",
          orderId: saved.order_id,
          truckName: saved.truck_name,
          eventType: "document_uploaded",
        },
      });
      await triggerHaptic("success");
      setStatusMessage(
        `✅ Bukti "${saved.file_name}" berhasil dikirim ke penjual & tersimpan!`
      );
    } catch (err) {
      await triggerHaptic("error");
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengupload bukti dokumen."
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    await deleteOrderDocument(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    await triggerHaptic("light");
  };

  const renderAssetPreview = (asset: {
    file_uri: string;
    file_name: string;
    mime_type?: string | null;
    text_preview?: string | null;
  }) => {
    const kind = detectKind(asset.mime_type, asset.file_name);

    if (kind === "image") {
      return (
        <Image
          source={{ uri: asset.file_uri }}
          style={styles.previewImage}
          resizeMode="contain"
        />
      );
    }

    if (kind === "video") {
      return <MediaVideoPlayer uri={asset.file_uri} />;
    }

    if (kind === "text" && asset.text_preview) {
      return (
        <View
          style={[
            styles.textReaderBox,
            { backgroundColor: colors.inputBg, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.textReaderTitle, { color: colors.accent }]}>
            📖 Pembaca Isi Dokumen ({asset.file_name})
          </Text>
          <ScrollView style={styles.textReaderScroll} nestedScrollEnabled>
            <Text style={[styles.textReaderBody, { color: colors.text }]}>
              {asset.text_preview}
            </Text>
          </ScrollView>
        </View>
      );
    }

    if (kind === "pdf" && Platform.OS === "web") {
      return (
        <View style={styles.pdfWebBox}>
          {createElement("iframe", {
            title: asset.file_name,
            src: asset.file_uri,
            style: { width: "100%", height: "280px", border: "none" },
          })}
        </View>
      );
    }

    return (
      <View
        style={[
          styles.binaryBox,
          { backgroundColor: colors.soft, borderColor: colors.border },
        ]}
      >
        <Text style={{ fontSize: 32 }}>📄</Text>
        <Text style={[styles.binaryTitle, { color: colors.text }]}>
          {asset.file_name}
        </Text>
        <Text style={[styles.binarySub, { color: colors.secondary }]}>
          Tipe: {asset.mime_type || "Dokumen"}
        </Text>
        <Pressable
          style={styles.openDocBtn}
          onPress={() => void handleOpenExternal(asset.file_uri)}
        >
          <Text style={styles.openDocText}>📖 Buka & Baca Dokumen</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.headerEyebrow}>
            MODUL 5 • DOCUMENT PICKER & FILE READER
          </Text>
          <Text style={styles.headerTitle}>
            📄 Upload & Baca Bukti ke Penjual
          </Text>
          <Text style={styles.headerSubtitle}>
            Kirim bukti foto, video, atau dokumen (Surat Jalan / Berita Acara /
            PDF / TXT) ke penjual dan baca isi dokumen langsung di TrukKita.
          </Text>
        </View>

        {/* PILIH PESANAN & KATEGORI BUKTI PENGIRIMAN */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            1. Informasi Pengiriman & Jenis Bukti
          </Text>

          {orders.length > 0 && (
            <>
              <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
                Pilih Pesanan Terkait
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {orders.map((ord) => {
                  const active = ord.id === selectedOrderId;
                  return (
                    <Pressable
                      key={ord.id}
                      style={[
                        styles.chip,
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
            </>
          )}

          <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
            Kategori Bukti Pengiriman TrukKita
          </Text>
          <View style={styles.categoryGrid}>
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <Pressable
                  key={cat}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: active ? "#FEE2E2" : colors.soft,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                  onPress={() => setCategory(cat)}
                >
                  <Text
                    style={{
                      color: active ? colors.accent : colors.text,
                      fontSize: 11,
                      fontWeight: "bold",
                    }}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* PICKER DOKUMEN, FOTO, VIDEO (MODUL 5 DOCUMENT PICKER) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            2. Pilih File & Baca Dokumen (expo-document-picker)
          </Text>
          <Text style={[styles.helperText, { color: colors.secondary }]}>
            Pilih file dari penyimpanan perangkat untuk melihat metadata dan
            membaca isi dokumen sebelum dikirim ke penjual.
          </Text>

          <View style={styles.pickerGrid}>
            <Pressable
              accessibilityRole="button"
              style={styles.pickerBtnPrimary}
              onPress={() =>
                void handlePickDocument([
                  "application/pdf",
                  "text/*",
                  "application/json",
                  "*/*",
                ])
              }
            >
              <Text style={styles.pickerBtnPrimaryText}>
                📄 Pilih Dokumen (PDF / TXT / CSV)
              </Text>
            </Pressable>

            <View style={styles.pickerSubRow}>
              <Pressable
                accessibilityRole="button"
                style={[styles.pickerBtnSec, { borderColor: colors.border }]}
                onPress={() => void handlePickDocument("image/*")}
              >
                <Text style={[styles.pickerBtnSecText, { color: colors.text }]}>
                  🖼️ Foto Bukti
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                style={[styles.pickerBtnSec, { borderColor: colors.border }]}
                onPress={() => void handlePickDocument("video/*")}
              >
                <Text style={[styles.pickerBtnSecText, { color: colors.text }]}>
                  🎥 Video Bukti
                </Text>
              </Pressable>
            </View>
          </View>

          {isReadingFile && (
            <View style={styles.readingRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={[styles.readingText, { color: colors.secondary }]}>
                Membaca metadata & isi dokumen...
              </Text>
            </View>
          )}

          {/* METADATA & PEMBACA DOKUMEN TERPILIH */}
          {pickedAsset && (
            <View style={styles.pickedContainer}>
              <View
                style={[
                  styles.metaBox,
                  { backgroundColor: colors.soft, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.metaHeading, { color: colors.text }]}>
                  📋 Informasi Dokumen (DocumentPickerAsset)
                </Text>

                <Text style={[styles.metaLabel, { color: colors.secondary }]}>
                  Nama File
                </Text>
                <Text style={[styles.metaValue, { color: colors.text }]}>
                  {pickedAsset.name}
                </Text>

                <Text style={[styles.metaLabel, { color: colors.secondary }]}>
                  Ukuran
                </Text>
                <Text style={[styles.metaValue, { color: colors.text }]}>
                  {formatFileSize(pickedAsset.size)} (
                  {pickedAsset.size ? `${pickedAsset.size} bytes` : "tidak diketahui"})
                </Text>

                <Text style={[styles.metaLabel, { color: colors.secondary }]}>
                  MIME Type
                </Text>
                <Text style={[styles.metaValue, { color: colors.text }]}>
                  {pickedAsset.mimeType || "Tidak diketahui"}
                </Text>

                <Text style={[styles.metaLabel, { color: colors.secondary }]}>
                  File URI
                </Text>
                <Text
                  style={[styles.metaUri, { color: colors.secondary }]}
                  numberOfLines={2}
                >
                  {pickedAsset.uri}
                </Text>
              </View>

              <View style={{ marginTop: 12 }}>
                {renderAssetPreview({
                  file_uri: pickedAsset.uri,
                  file_name: pickedAsset.name,
                  mime_type: pickedAsset.mimeType,
                  text_preview: pickedAsset.textPreview,
                })}
              </View>

              <Pressable
                style={styles.clearBtn}
                onPress={() => setPickedAsset(null)}
              >
                <Text style={styles.clearBtnText}>✕ Ganti / Hapus File Terpilih</Text>
              </Pressable>
            </View>
          )}

          <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
            Catatan untuk Penjual / Mitra TrukKita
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
            value={notes}
            onChangeText={setNotes}
            placeholder="Contoh: Terlampir Surat Jalan yang sudah ditandatangani dan foto kondisi material saat tiba."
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
            style={[styles.uploadBtn, isUploading && { opacity: 0.6 }]}
            onPress={() => void handleUploadToSeller()}
            disabled={isUploading}
          >
            {isUploading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.uploadBtnText}>
                📤 Kirim Bukti Dokumen / Media ke Penjual
              </Text>
            )}
          </Pressable>
        </View>

        {/* RIWAYAT BUKTI TERKIRIM KE PENJUAL */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            🗂️ Riwayat Bukti Terkirim ke Penjual
          </Text>

          {loadingDocs ? (
            <ActivityIndicator
              color={colors.accent}
              style={{ marginVertical: 20 }}
            />
          ) : documents.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.secondary }]}>
              Belum ada dokumen atau bukti media yang dikirim ke penjual.
            </Text>
          ) : (
            documents.map((doc) => (
              <View
                key={doc.id}
                style={[
                  styles.docCard,
                  { backgroundColor: colors.soft, borderColor: colors.border },
                ]}
              >
                <View style={styles.docHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.docName, { color: colors.text }]}>
                      📎 {doc.file_name}
                    </Text>
                    <Text style={[styles.docMeta, { color: colors.secondary }]}>
                      {doc.category} • 🚛 {doc.truck_name}
                    </Text>
                    <Text style={[styles.docMeta, { color: colors.secondary }]}>
                      {formatFileSize(doc.file_size)} •{" "}
                      {doc.mime_type || "file"}
                    </Text>
                  </View>
                  <View style={styles.sellerBadge}>
                    <Text style={styles.sellerBadgeText}>
                      ✓ {doc.seller_status}
                    </Text>
                  </View>
                </View>

                {doc.notes ? (
                  <Text style={[styles.docNotes, { color: colors.text }]}>
                    &quot;{doc.notes}&quot;
                  </Text>
                ) : null}

                <View style={styles.docActionRow}>
                  <Pressable
                    style={styles.readDocBtn}
                    onPress={() => setReaderDoc(doc)}
                  >
                    <Text style={styles.readDocBtnText}>
                      📖 Baca / Lihat Bukti
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.deleteDocBtn}
                    onPress={() => void handleDeleteDocument(doc.id)}
                  >
                    <Text style={styles.deleteDocBtnText}>Hapus</Text>
                  </Pressable>
                </View>

                <Text style={[styles.docTime, { color: colors.secondary }]}>
                  Dikirim:{" "}
                  {new Date(doc.created_at).toLocaleString("id-ID", {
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

      {/* MODAL PEMBACA DOKUMEN & BUKTI */}
      <Modal
        visible={readerDoc !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setReaderDoc(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text
                style={[styles.modalTitle, { color: colors.text }]}
                numberOfLines={1}
              >
                📖 {readerDoc?.file_name}
              </Text>
              <Pressable onPress={() => setReaderDoc(null)}>
                <Text style={[styles.closeTxt, { color: colors.secondary }]}>
                  ✕
                </Text>
              </Pressable>
            </View>

            {readerDoc && (
              <ScrollView style={{ maxHeight: 460 }}>
                <Text style={[styles.modalSub, { color: colors.secondary }]}>
                  {readerDoc.category} • {formatFileSize(readerDoc.file_size)} •{" "}
                  {readerDoc.mime_type}
                </Text>
                {readerDoc.notes && (
                  <Text style={[styles.modalNotes, { color: colors.text }]}>
                    Catatan ke Penjual: {readerDoc.notes}
                  </Text>
                )}
                <View style={{ marginTop: 12 }}>
                  {renderAssetPreview(readerDoc)}
                </View>
              </ScrollView>
            )}

            <Pressable
              style={styles.modalCloseBtn}
              onPress={() => setReaderDoc(null)}
            >
              <Text style={styles.modalCloseBtnText}>Tutup Pembaca</Text>
            </Pressable>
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
  header: {
    backgroundColor: "#1E293B",
    padding: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerEyebrow: {
    color: "#86EFAC",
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
  helperText: { fontSize: 12, marginTop: 4, lineHeight: 17 },
  fieldLabel: { fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  pickerGrid: { marginTop: 12, gap: 8 },
  pickerBtnPrimary: {
    backgroundColor: "#0F172A",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  pickerBtnPrimaryText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
  pickerSubRow: { flexDirection: "row", gap: 8 },
  pickerBtnSec: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
  },
  pickerBtnSecText: { fontSize: 12, fontWeight: "bold" },
  readingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  readingText: { fontSize: 12 },
  pickedContainer: { marginTop: 14 },
  metaBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaHeading: { fontSize: 13, fontWeight: "bold", marginBottom: 6 },
  metaLabel: { fontSize: 11, marginTop: 6 },
  metaValue: { fontSize: 13, fontWeight: "600" },
  metaUri: { fontSize: 11, marginTop: 2 },
  previewImage: {
    width: "100%",
    height: 230,
    borderRadius: 12,
    backgroundColor: "#0F172A",
  },
  textReaderBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  textReaderTitle: { fontSize: 12, fontWeight: "bold", marginBottom: 8 },
  textReaderScroll: { maxHeight: 200 },
  textReaderBody: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  pdfWebBox: {
    width: "100%",
    height: 280,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#E2E8F0",
  },
  binaryBox: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    gap: 6,
  },
  binaryTitle: { fontSize: 14, fontWeight: "bold", textAlign: "center" },
  binarySub: { fontSize: 12 },
  openDocBtn: {
    marginTop: 8,
    backgroundColor: "#2563EB",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  openDocText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  clearBtn: {
    alignSelf: "flex-end",
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#FEE2E2",
  },
  clearBtnText: { color: "#B91C1C", fontSize: 11, fontWeight: "bold" },
  textArea: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 74,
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
  uploadBtn: {
    marginTop: 14,
    backgroundColor: "#C62828",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  uploadBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "bold" },
  emptyText: { fontSize: 12, marginTop: 10 },
  docCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  docHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  docName: { fontSize: 13, fontWeight: "bold" },
  docMeta: { fontSize: 11, marginTop: 2 },
  sellerBadge: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  sellerBadgeText: { color: "#166534", fontSize: 10, fontWeight: "bold" },
  docNotes: { fontSize: 12, marginTop: 8, fontStyle: "italic" },
  docActionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  readDocBtn: {
    flex: 1,
    backgroundColor: "#1D4ED8",
    paddingVertical: 8,
    borderRadius: 7,
    alignItems: "center",
  },
  readDocBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },
  deleteDocBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 7,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
  },
  deleteDocBtnText: { color: "#B91C1C", fontSize: 12, fontWeight: "bold" },
  docTime: { fontSize: 10, marginTop: 8 },
  backBtn: {
    marginHorizontal: 16,
    marginTop: 16,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  backBtnText: { fontSize: 13, fontWeight: "bold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 500,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  modalTitle: { fontSize: 15, fontWeight: "bold", flex: 1, paddingRight: 10 },
  closeTxt: { fontSize: 20, fontWeight: "bold" },
  modalSub: { fontSize: 11 },
  modalNotes: { fontSize: 12, marginTop: 6, fontWeight: "600" },
  modalCloseBtn: {
    marginTop: 14,
    backgroundColor: "#1E293B",
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
  },
  modalCloseBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
});
