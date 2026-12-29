import { router, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAppState } from "../contexts/AppStateContext";
import {
  appendOrderMessage,
  evaluateDriverAutoReply,
  fetchOrderMessages,
  type OrderChatMessage,
  QUICK_REPLIES,
} from "../services/chatService";
import { fetchOrderById, type TruckOrder } from "../services/orderService";
import { useAppTheme } from "./_layout";

export default function ChatDriverScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const insets = useSafeAreaInsets();
  const { themeMode } = useAppTheme();
  const {
    simulations,
    unlockEditByDriver,
    unlockCancelByDriver,
    resumeDeliveryAfterEdit,
  } = useAppState();
  const isDark = themeMode === "dark";

  const [order, setOrder] = useState<TruckOrder | null>(null);
  const [messages, setMessages] = useState<OrderChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [driverTyping, setDriverTyping] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const colors = {
    background: isDark ? "#121212" : "#F1F5F9",
    surface: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#1E293B",
    textMuted: isDark ? "#A1A1AA" : "#64748B",
    border: isDark ? "#334155" : "#E2E8F0",
    primary: "#C62828",
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!orderId) return;
      const found = await fetchOrderById(orderId);
      const msgs = await fetchOrderMessages(
        orderId,
        found?.driver_name ?? "Budi Santoso"
      );
      if (active) {
        setOrder(found);
        setMessages(msgs);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [orderId]);

  const driverName = order?.driver_name ?? "Budi Santoso";
  const driverPhone = order?.driver_phone ?? "0812-3456-7890";
  const driverPlate = order?.driver_plate ?? "N 8421 TK";
  const sim = orderId ? simulations[orderId] : undefined;

  const sendMessageText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || !orderId) return;

    setInputText("");
    const customerMsg = await appendOrderMessage(orderId, "customer", trimmed);
    setMessages((prev) => [...prev, customerMsg]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    const autoReply = evaluateDriverAutoReply(trimmed);
    setDriverTyping(true);

    setTimeout(async () => {
      const driverMsg = await appendOrderMessage(
        orderId,
        "driver",
        autoReply.replyText
      );
      setMessages((prev) => [...prev, driverMsg]);
      setDriverTyping(false);

      if (autoReply.action === "unlock_edit") {
        unlockEditByDriver(orderId);
      } else if (autoReply.action === "resume_delivery") {
        resumeDeliveryAfterEdit(orderId);
      } else if (autoReply.action === "unlock_cancel") {
        unlockCancelByDriver(orderId);
      }

      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }, 650);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* CUSTOM TOP APP BAR WITH FOTO, NAMA DRIVER & IKON TELEPON */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: Math.max(insets.top, 12),
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={[styles.backBtnText, { color: colors.text }]}>←</Text>
        </Pressable>

        <View style={styles.avatarCircle}>
          <Text style={styles.avatarEmoji}>👨🏽‍✈️</Text>
        </View>

        <View style={styles.topInfo}>
          <Text style={[styles.topName, { color: colors.text }]} numberOfLines={1}>
            {driverName}
          </Text>
          <Text style={[styles.topSub, { color: colors.textMuted }]} numberOfLines={1}>
            {order?.truck_name ?? "Armada"} ({driverPlate}) • Online
          </Text>
        </View>

        <Pressable
          style={styles.phoneBtn}
          onPress={() =>
            void Linking.openURL(`tel:${driverPhone.replace(/[^0-9+]/g, "")}`)
          }
          accessibilityLabel="Telepon driver"
        >
          <Text style={styles.phoneBtnText}>📞</Text>
        </Pressable>
      </View>

      {/* STATUS BANNER IZIN EDIT / BATALKAN */}
      {(sim?.editUnlocked || sim?.cancelUnlocked) && (
        <View style={styles.permissionBanner}>
          <Text style={styles.permissionText}>
            {sim.editUnlocked
              ? "✅ Driver mengizinkan Ubah Alamat. Kembali ke halaman pesanan untuk mengganti alamat, lalu kirim konfirmasi selesai."
              : "✅ Driver mengizinkan Pembatalan Pesanan. Kembali ke halaman pesanan untuk menekan Batalkan Pesanan."}
          </Text>
          <Pressable
            style={styles.permissionBtn}
            onPress={() => router.back()}
          >
            <Text style={styles.permissionBtnText}>Kembali ke Pesanan</Text>
          </Pressable>
        </View>
      )}

      {/* DAFTAR PESAN */}
      <ScrollView
        ref={scrollRef}
        style={styles.messagesWrap}
        contentContainerStyle={styles.messagesContent}
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
      >
        {messages.map((msg) => {
          const isCustomer = msg.sender === "customer";
          return (
            <View
              key={msg.id}
              style={[
                styles.bubbleRow,
                isCustomer ? styles.bubbleRowRight : styles.bubbleRowLeft,
              ]}
            >
              <View
                style={[
                  styles.bubble,
                  isCustomer
                    ? { backgroundColor: colors.primary }
                    : {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderWidth: 1,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    { color: isCustomer ? "#FFFFFF" : colors.text },
                  ]}
                >
                  {msg.message}
                </Text>
                <Text
                  style={[
                    styles.bubbleTime,
                    { color: isCustomer ? "#FEE2E2" : colors.textMuted },
                  ]}
                >
                  {new Date(msg.created_at).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>
              </View>
            </View>
          );
        })}

        {driverTyping && (
          <View style={styles.bubbleRowLeft}>
            <View
              style={[
                styles.bubble,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: 1,
                },
              ]}
            >
              <Text style={[styles.typingText, { color: colors.textMuted }]}>
                {driverName} sedang mengetik...
              </Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* QUICK REPLIES */}
      <View
        style={[
          styles.quickWrap,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickScroll}
        >
          {QUICK_REPLIES.map((item) => (
            <Pressable
              key={item.label}
              style={[
                styles.quickChip,
                { borderColor: colors.primary, backgroundColor: "#FEF2F2" },
              ]}
              onPress={() => void sendMessageText(item.text)}
            >
              <Text style={styles.quickChipText}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* INPUT PESAN */}
        <View style={styles.inputBar}>
          <TextInput
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Ketik pesan ke driver..."
            placeholderTextColor={colors.textMuted}
            multiline
          />
          <Pressable
            style={[
              styles.sendBtn,
              {
                backgroundColor: inputText.trim() ? colors.primary : "#94A3B8",
              },
            ]}
            disabled={!inputText.trim()}
            onPress={() => void sendMessageText(inputText)}
          >
            <Text style={styles.sendBtnText}>Kirim</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: { padding: 6 },
  backBtnText: { fontSize: 22, fontWeight: "800" },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FEF2F2",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarEmoji: { fontSize: 20 },
  topInfo: { flex: 1, gap: 1 },
  topName: { fontSize: 15, fontWeight: "800" },
  topSub: { fontSize: 11, fontWeight: "600" },
  phoneBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#DCFCE7",
    justifyContent: "center",
    alignItems: "center",
  },
  phoneBtnText: { fontSize: 18 },
  permissionBanner: {
    backgroundColor: "#ECFDF5",
    borderBottomColor: "#6EE7B7",
    borderBottomWidth: 1,
    padding: 12,
    gap: 8,
  },
  permissionText: {
    color: "#065F46",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },
  permissionBtn: {
    backgroundColor: "#059669",
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    alignSelf: "flex-start",
  },
  permissionBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  messagesWrap: { flex: 1 },
  messagesContent: { padding: 14, gap: 10 },
  bubbleRow: { flexDirection: "row" },
  bubbleRowRight: { justifyContent: "flex-end" },
  bubbleRowLeft: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "82%",
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 4,
  },
  bubbleText: { fontSize: 13, lineHeight: 19 },
  bubbleTime: { fontSize: 10, alignSelf: "flex-end" },
  typingText: { fontSize: 12, fontStyle: "italic" },
  quickWrap: {
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 14,
    gap: 8,
  },
  quickScroll: { paddingHorizontal: 12, gap: 8 },
  quickChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickChipText: {
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "700",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    gap: 8,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    maxHeight: 96,
  },
  sendBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  sendBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
});
