import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import {
  type InAppPushBanner,
  type ResolvedNotificationTarget,
  resolveNotificationRoute,
  subscribeInAppPush,
} from "../services/notificationService";

type PushToastBannerProps = {
  onNavigate?: (target: ResolvedNotificationTarget) => void;
};

export function PushToastBanner({ onNavigate }: PushToastBannerProps) {
  const [banner, setBanner] = useState<InAppPushBanner | null>(null);
  const [slideAnim] = useState(() => new Animated.Value(-140));

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    const unsubscribe = subscribeInAppPush((next) => {
      setBanner(next);
      slideAnim.setValue(-140);
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 60,
        friction: 10,
      }).start();

      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        Animated.timing(slideAnim, {
          toValue: -140,
          duration: 240,
          useNativeDriver: true,
        }).start(() => setBanner(null));
      }, 4200);
    });

    return () => {
      unsubscribe();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [slideAnim]);

  if (!banner) return null;

  const handlePress = () => {
    const target = resolveNotificationRoute(banner.data);
    setBanner(null);
    if (onNavigate) {
      onNavigate(target);
      return;
    }
    try {
      setTimeout(() => {
        try {
          router.push({ pathname: target.pathname, params: target.params });
        } catch {
          // Abaikan error navigasi sementara
        }
      }, 80);
    } catch {
      // Abaikan
    }
  };

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { transform: [{ translateY: slideAnim }] },
      ]}
    >
      <Pressable style={styles.toast} onPress={handlePress}>
        <View style={styles.iconWrap}>
          <Text style={styles.iconText}>🔔</Text>
        </View>
        <View style={styles.bodyWrap}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {banner.title}
            </Text>
            <Text style={styles.badge}>TrukKita</Text>
          </View>
          <Text style={styles.body} numberOfLines={2}>
            {banner.body}
          </Text>
        </View>
        <Pressable
          onPress={() => setBanner(null)}
          style={styles.closeBtn}
          accessibilityLabel="Tutup notifikasi"
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    zIndex: 9999,
    alignItems: "center",
  },
  toast: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#C62828",
    alignItems: "center",
    justifyContent: "center",
  },
  iconText: { fontSize: 18 },
  bodyWrap: { flex: 1 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  title: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold", flex: 1 },
  badge: {
    color: "#FCA5A5",
    fontSize: 10,
    fontWeight: "bold",
  },
  body: { color: "#CBD5E1", fontSize: 12, marginTop: 2, lineHeight: 16 },
  closeBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  closeText: { color: "#94A3B8", fontSize: 14, fontWeight: "bold" },
});
