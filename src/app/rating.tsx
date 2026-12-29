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

import { useAuth } from "../contexts/AuthContext";
import { notifyAdminsOfUserActivity } from "../services/adminControlService";
import {
  fetchOrderById,
  type TruckOrder,
  updateOrder,
} from "../services/orderService";
import { createReview } from "../services/reviewService";
import { useAppTheme } from "./_layout";

const PRAISE_TAGS = [
  "Ramah & Sopan",
  "Tepat Waktu",
  "Barang Aman & Rapi",
  "Komunikasi Jelas",
  "Rute Cepat & Efisien",
];

export default function RatingDriverScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { user } = useAuth();
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const [order, setOrder] = useState<TruckOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "Tepat Waktu",
    "Barang Aman & Rapi",
  ]);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
    const load = async () => {
      if (!orderId) {
        setLoading(false);
        return;
      }
      const found = await fetchOrderById(orderId);
      if (active) {
        setOrder(found);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [orderId]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmitRating = async () => {
    if (!order) return;
    setSubmitting(true);

    const tagPrefix =
      selectedTags.length > 0 ? `[${selectedTags.join(", ")}] ` : "";
    const finalComment =
      `${tagPrefix}${comment.trim()}`.trim() || "Pelayanan pengantaran baik.";

    try {
      await updateOrder(order.id, {
        status: "Selesai",
        order_stage: "Selesai",
        driver_review_rating: rating,
        driver_review_comment: finalComment,
      });

      await createReview(
        {
          order_id: order.id,
          truck_name: order.truck_name,
          rating,
          condition_status: "Baik & Lengkap",
          comment: finalComment,
          review_type: "driver_rating",
        },
        user?.id
      );

      await notifyAdminsOfUserActivity({
        actorUserId: user?.id,
        actorEmail: user?.email ?? undefined,
        orderId: order.id,
        title: `Rating Driver ${rating}/5 Bintang`,
        body: `${user?.email || "Pelanggan"} memberi rating ${rating}/5 untuk ${order.truck_name}: "${finalComment}"`,
        eventType: "driver_rated",
        screen: "/admin",
      });

      router.replace({
        pathname: "/riwayat",
        params: { filter: "Selesai" },
      });
    } catch {
      Alert.alert("Gagal Menyimpan", "Silakan coba kirim rating kembali.");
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

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.driverAvatar}>
          <Text style={styles.driverAvatarText}>👨🏽‍✈️</Text>
        </View>
        <Text style={[styles.driverName, { color: colors.text }]}>
          {order?.driver_name ?? "Budi Santoso"}
        </Text>
        <Text style={[styles.driverSub, { color: colors.textMuted }]}>
          {order?.truck_name ?? "Armada TrukKita"} •{" "}
          {order?.driver_plate ?? "N 8421 TK"}
        </Text>
        <Text style={[styles.promptTitle, { color: colors.text }]}>
          Bagaimana pelayanan driver kami?
        </Text>

        {/* BINTANG RATING */}
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((star) => (
            <Pressable
              key={star}
              style={styles.starBtn}
              onPress={() => setRating(star)}
            >
              <Text
                style={[
                  styles.starIcon,
                  { color: star <= rating ? "#F59E0B" : "#CBD5E1" },
                ]}
              >
                ★
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={[styles.ratingLabel, { color: colors.primary }]}>
          {rating === 5
            ? "Sangat Memuaskan"
            : rating === 4
              ? "Memuaskan"
              : rating === 3
                ? "Cukup Baik"
                : rating === 2
                  ? "Kurang Baik"
                  : "Perlu Perbaikan"}
        </Text>

        {/* TAG PENILAIAN */}
        <View style={styles.tagGrid}>
          {PRAISE_TAGS.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <Pressable
                key={tag}
                style={[
                  styles.tagChip,
                  {
                    backgroundColor: active ? "#FEF2F2" : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => toggleTag(tag)}
              >
                <Text
                  style={[
                    styles.tagChipText,
                    { color: active ? colors.primary : colors.text },
                  ]}
                >
                  {tag}
                </Text>
              </Pressable>
            );
          })}
        </View>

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
          placeholder="Tulis komentar tambahan untuk driver (opsional)..."
          placeholderTextColor={colors.textMuted}
          multiline
        />

        <Pressable
          style={[
            styles.submitBtn,
            { backgroundColor: submitting ? "#94A3B8" : "#15803D" },
          ]}
          disabled={submitting}
          onPress={handleSubmitRating}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitBtnText}>Kirim Rating & Selesai</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 34 },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center" },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  driverAvatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEF2F2",
    justifyContent: "center",
    alignItems: "center",
  },
  driverAvatarText: { fontSize: 36 },
  driverName: { fontSize: 20, fontWeight: "800" },
  driverSub: { fontSize: 13, fontWeight: "600" },
  promptTitle: { fontSize: 15, fontWeight: "800", marginTop: 8 },
  starsRow: { flexDirection: "row", gap: 8, marginVertical: 4 },
  starBtn: { padding: 4 },
  starIcon: { fontSize: 38 },
  ratingLabel: { fontSize: 14, fontWeight: "800" },
  tagGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  tagChip: {
    borderWidth: 1.2,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tagChipText: { fontSize: 12, fontWeight: "700" },
  commentInput: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
    fontSize: 13,
    textAlignVertical: "top",
    marginTop: 6,
  },
  submitBtn: {
    width: "100%",
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 6,
  },
  submitBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
});
