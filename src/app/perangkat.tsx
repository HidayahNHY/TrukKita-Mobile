import * as Device from "expo-device";
import { useMemo } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "./_layout";

export default function PerangkatScreen() {
  const { themeMode } = useAppTheme();
  const isDark = themeMode === "dark";

  const colors = {
    background: isDark ? "#121212" : "#F8FAFC",
    card: isDark ? "#1E1E1E" : "#FFFFFF",
    text: isDark ? "#FFFFFF" : "#222222",
    secondary: isDark ? "#BBBBBB" : "#666666",
    border: isDark ? "#383838" : "#E5E7EB",
    accent: "#2563EB",
  };

  const deviceType = useMemo(() => {
    switch (Device.deviceType) {
      case Device.DeviceType.PHONE:
        return "Ponsel";
      case Device.DeviceType.TABLET:
        return "Tablet";
      case Device.DeviceType.DESKTOP:
        return "Desktop";
      case Device.DeviceType.TV:
        return "Televisi";
      default:
        return "Tidak diketahui";
    }
  }, []);

  const formatMemory = () => {
    if (!Device.totalMemory) {
      return "Tidak tersedia";
    }

    return `${(Device.totalMemory / 1024 ** 3).toFixed(1)} GB`;
  };

  const information = [
    { label: "Merek", value: Device.brand ?? "Tidak tersedia" },
    {
      label: "Produsen",
      value: Device.manufacturer ?? "Tidak tersedia",
    },
    {
      label: "Model perangkat",
      value: Device.modelName ?? "Tidak tersedia",
    },
    { label: "Jenis perangkat", value: deviceType },
    {
      label: "Sistem operasi",
      value:
        Platform.OS === "android"
          ? "Android"
          : Platform.OS === "ios"
            ? "iOS"
            : Platform.OS,
    },
    {
      label: "Versi OS",
      value: Device.osVersion ?? "Tidak tersedia",
    },
    { label: "Memori perangkat", value: formatMemory() },
    {
      label: "Perangkat fisik",
      value: Device.isDevice ? "Ya" : "Tidak (Emulator/Web)",
    },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <View
        style={[
          styles.headerCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Text style={styles.headerIcon}>DEVICE</Text>
        <Text style={[styles.title, { color: colors.text }]}>
          Informasi Perangkat
        </Text>
        <Text style={[styles.description, { color: colors.secondary }]}>
          Informasi perangkat yang sedang menjalankan aplikasi TrukKita.
        </Text>
      </View>

      <View
        style={[
          styles.infoCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {information.map((item, index) => (
          <View
            key={item.label}
            style={[
              styles.infoRow,
              index !== information.length - 1 && {
                borderBottomColor: colors.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text style={[styles.label, { color: colors.secondary }]}>
              {item.label}
            </Text>
            <Text style={[styles.value, { color: colors.text }]}>
              {item.value}
            </Text>
          </View>
        ))}
      </View>

      <Text style={[styles.note, { color: colors.secondary }]}>
        Data ditampilkan berdasarkan informasi yang tersedia dari perangkat
        melalui library Expo Device.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  headerCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  headerIcon: {
    color: "#2563EB",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 2,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
  },
  infoCard: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
  },
  infoRow: {
    paddingVertical: 15,
  },
  label: {
    fontSize: 12,
    marginBottom: 5,
  },
  value: {
    fontSize: 15,
    fontWeight: "600",
  },
  note: {
    fontSize: 12,
    lineHeight: 19,
    marginTop: 16,
  },
});
