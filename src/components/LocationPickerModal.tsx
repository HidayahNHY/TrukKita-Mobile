import * as Location from "expo-location";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  PANGKALAN_PRESETS,
  reverseGeocodeCoordinate,
} from "@/services/trackingService";
import type { MapCoordinate } from "@/types/tracking";
import { triggerHaptic } from "@/utils/haptics";

export type PickerRole = "origin" | "destination" | "pangkalan";

type Props = {
  visible: boolean;
  role: PickerRole;
  title: string;
  initialCoordinate: MapCoordinate;
  onClose: () => void;
  onConfirm: (coordinate: MapCoordinate, resolvedAddress: string) => void;
};

const TILE_SIZE = 256;
const NATIVE_MAP_HEIGHT = 310;

const LEAFLET_PICKER_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; cursor: crosshair; font-family: system-ui, sans-serif; }
    .hint-bar {
      position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
      z-index: 1000; background: rgba(15,23,42,0.85); color: #fff;
      padding: 6px 12px; border-radius: 16px; font-size: 11px; font-weight: 600;
      pointer-events: none; white-space: nowrap;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="hint-bar">Klik / ketuk di peta untuk memindahkan pin lokasi</div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const map = L.map('map', { zoomControl: true }).setView([-7.9675, 112.6227], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    let pin = L.marker([-7.9675, 112.6227], { draggable: true }).addTo(map);

    function emitCoord(lat, lng) {
      window.parent.postMessage({ type: 'TRUKKITA_PICKER_COORD', latitude: lat, longitude: lng }, '*');
    }

    map.on('click', function(e) {
      pin.setLatLng(e.latlng);
      emitCoord(e.latlng.lat, e.latlng.lng);
    });

    pin.on('dragend', function(e) {
      const pos = e.target.getLatLng();
      emitCoord(pos.lat, pos.lng);
    });

    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'TRUKKITA_SET_PICKER') {
        const lat = Number(event.data.latitude);
        const lng = Number(event.data.longitude);
        if (!isNaN(lat) && !isNaN(lng)) {
          pin.setLatLng([lat, lng]);
          map.setView([lat, lng], Math.max(map.getZoom(), 14));
        }
      }
    });
  </script>
</body>
</html>`;

function toWorldPixel(coord: MapCoordinate, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, coord.latitude));
  const latRad = (clampedLat * Math.PI) / 180;
  return {
    x: ((coord.longitude + 180) / 360) * scale,
    y:
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) /
        2) *
      scale,
  };
}

function worldPixelToCoord(x: number, y: number, zoom: number): MapCoordinate {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { latitude: lat, longitude: lon };
}

export function LocationPickerModal({
  visible,
  role,
  title,
  initialCoordinate,
  onClose,
  onConfirm,
}: Props) {
  const [selectedCoord, setSelectedCoord] =
    useState<MapCoordinate>(initialCoordinate);
  const [previewAddress, setPreviewAddress] = useState<string>(
    "Menentukan alamat dari titik peta..."
  );
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Native tile state
  const [mapWidth, setMapWidth] = useState(340);
  const [zoom, setZoom] = useState(14);
  const [fallbackTiles, setFallbackTiles] = useState<Record<string, boolean>>(
    {}
  );
  const dragRef = useRef<{
    touchX: number;
    touchY: number;
    startLat: number;
    startLng: number;
    moved: boolean;
  }>({
    touchX: 0,
    touchY: 0,
    startLat: initialCoordinate.latitude,
    startLng: initialCoordinate.longitude,
    moved: false,
  });

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      setSelectedCoord(initialCoordinate);
      setGpsError(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, initialCoordinate]);

  // Reverse geocode otomatis setiap koordinat pilihan berubah
  useEffect(() => {
    if (!visible) return;
    let active = true;
    const timer = setTimeout(() => {
      setResolvingAddress(true);
      void reverseGeocodeCoordinate(selectedCoord)
        .then((addr) => {
          if (active) setPreviewAddress(addr);
        })
        .finally(() => {
          if (active) setResolvingAddress(false);
        });
    }, 320);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [visible, selectedCoord]);

  // Listener koordinat klik peta Web Leaflet
  useEffect(() => {
    if (!visible || Platform.OS !== "web" || typeof window === "undefined") {
      return;
    }
    const handler = (event: MessageEvent) => {
      if (event.data && event.data.type === "TRUKKITA_PICKER_COORD") {
        const lat = Number(event.data.latitude);
        const lng = Number(event.data.longitude);
        if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
          setSelectedCoord({ latitude: lat, longitude: lng });
        }
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [visible]);

  // Sinkronisasi pin ke iframe Web ketika preset / GPS ditekan
  const syncWebPin = (coord: MapCoordinate) => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const iframe = document.getElementById(
        "trukkita-picker-iframe"
      ) as HTMLIFrameElement | null;
      iframe?.contentWindow?.postMessage(
        {
          type: "TRUKKITA_SET_PICKER",
          latitude: coord.latitude,
          longitude: coord.longitude,
        },
        "*"
      );
    }
  };

  const handleUseCurrentGps = async () => {
    setGpsError(null);
    setLocatingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) {
        setGpsError("Izin lokasi GPS belum diberikan pada perangkat.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const next = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setSelectedCoord(next);
      syncWebPin(next);
      await triggerHaptic("medium");
    } catch (err) {
      setGpsError(
        err instanceof Error ? err.message : "Gagal membaca posisi GPS saat ini."
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handleConfirmPin = async () => {
    setResolvingAddress(true);
    try {
      const addr = await reverseGeocodeCoordinate(selectedCoord);
      await triggerHaptic("success");
      onConfirm(selectedCoord, addr);
    } finally {
      setResolvingAddress(false);
    }
  };

  const quickLocations = useMemo(() => {
    if (role === "pangkalan") {
      return PANGKALAN_PRESETS.map((p) => ({
        label: p.name,
        coord: p.coordinate,
      }));
    }
    if (role === "origin") {
      return [
        {
          label: "Gudang Pusat TrukKita",
          coord: { latitude: -7.9826, longitude: 112.6308 },
        },
        {
          label: "Depo Material Blimbing",
          coord: { latitude: -7.9408, longitude: 112.6425 },
        },
        {
          label: "Pasar Gadang",
          coord: { latitude: -8.0124, longitude: 112.6295 },
        },
      ];
    }
    return [
      {
        label: "Jl. Soekarno Hatta",
        coord: { latitude: -7.9525, longitude: 112.6145 },
      },
      {
        label: "Kawasan Ijen",
        coord: { latitude: -7.9718, longitude: 112.6242 },
      },
      {
        label: "Area Sawojajar",
        coord: { latitude: -7.9765, longitude: 112.6584 },
      },
    ];
  }, [role]);

  const nativeTiles = useMemo(() => {
    if (Platform.OS === "web") return [];
    const centerWorld = toWorldPixel(selectedCoord, zoom);
    const vx0 = centerWorld.x - mapWidth / 2;
    const vy0 = centerWorld.y - NATIVE_MAP_HEIGHT / 2;
    const maxTileIdx = Math.pow(2, zoom) - 1;
    const txMin = Math.max(0, Math.floor(vx0 / TILE_SIZE));
    const txMax = Math.min(maxTileIdx, Math.floor((vx0 + mapWidth) / TILE_SIZE));
    const tyMin = Math.max(0, Math.floor(vy0 / TILE_SIZE));
    const tyMax = Math.min(
      maxTileIdx,
      Math.floor((vy0 + NATIVE_MAP_HEIGHT) / TILE_SIZE)
    );

    const list: { key: string; uri: string; left: number; top: number }[] = [];
    for (let tx = txMin; tx <= txMax; tx += 1) {
      for (let ty = tyMin; ty <= tyMax; ty += 1) {
        const key = `${zoom}-${tx}-${ty}`;
        const uri = fallbackTiles[key]
          ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${ty}/${tx}`
          : `https://a.tile.openstreetmap.fr/osmfr/${zoom}/${tx}/${ty}.png`;
        list.push({
          key,
          uri,
          left: tx * TILE_SIZE - vx0,
          top: ty * TILE_SIZE - vy0,
        });
      }
    }
    return list;
  }, [selectedCoord, zoom, mapWidth, fallbackTiles]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            Geser atau ketuk titik pada peta untuk menetapkan posisi manual,
            atau gunakan tombol posisi saat ini.
          </Text>

          {/* Preset Titik Cepat */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.presetScroll}
          >
            {quickLocations.map((item) => (
              <Pressable
                key={item.label}
                style={styles.presetChip}
                onPress={() => {
                  setSelectedCoord(item.coord);
                  syncWebPin(item.coord);
                }}
              >
                <Text style={styles.presetText}>📍 {item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Peta Interaktif */}
          <View style={styles.mapBox}>
            {Platform.OS === "web" ? (
              createElement("iframe", {
                id: "trukkita-picker-iframe",
                title: "Pemilih Titik Peta TrukKita",
                srcDoc: LEAFLET_PICKER_HTML,
                onLoad: () => syncWebPin(selectedCoord),
                style: {
                  width: "100%",
                  height: `${NATIVE_MAP_HEIGHT}px`,
                  border: "none",
                  display: "block",
                },
              })
            ) : (
              <View
                style={styles.nativeMap}
                onLayout={(e) => {
                  const w = e.nativeEvent.layout.width;
                  if (w > 0) setMapWidth(w);
                }}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  dragRef.current = {
                    touchX: e.nativeEvent.pageX,
                    touchY: e.nativeEvent.pageY,
                    startLat: selectedCoord.latitude,
                    startLng: selectedCoord.longitude,
                    moved: false,
                  };
                }}
                onResponderMove={(e) => {
                  const dx = e.nativeEvent.pageX - dragRef.current.touchX;
                  const dy = e.nativeEvent.pageY - dragRef.current.touchY;
                  if (Math.hypot(dx, dy) > 4) {
                    dragRef.current.moved = true;
                    const startWorld = toWorldPixel(
                      {
                        latitude: dragRef.current.startLat,
                        longitude: dragRef.current.startLng,
                      },
                      zoom
                    );
                    const nextCoord = worldPixelToCoord(
                      startWorld.x - dx,
                      startWorld.y - dy,
                      zoom
                    );
                    setSelectedCoord(nextCoord);
                  }
                }}
              >
                {nativeTiles.map((t) => (
                  <Image
                    key={t.key}
                    source={{
                      uri: t.uri,
                      headers: { "User-Agent": "TrukKitaMobile/1.0" },
                    }}
                    onError={() => {
                      if (!fallbackTiles[t.key]) {
                        setFallbackTiles((prev) => ({
                          ...prev,
                          [t.key]: true,
                        }));
                      }
                    }}
                    style={[styles.nativeTile, { left: t.left, top: t.top }]}
                    resizeMode="cover"
                  />
                ))}

                {/* Pin tengah statis (peta digeser untuk membidik titik) */}
                <View pointerEvents="none" style={styles.centerPinOverlay}>
                  <Text style={styles.centerPinEmoji}>📍</Text>
                </View>

                <View style={styles.nativeZoomCol}>
                  <Pressable
                    style={styles.zoomBtn}
                    onPress={() => setZoom((z) => Math.min(17, z + 1))}
                  >
                    <Text style={styles.zoomText}>+</Text>
                  </Pressable>
                  <Pressable
                    style={styles.zoomBtn}
                    onPress={() => setZoom((z) => Math.max(10, z - 1))}
                  >
                    <Text style={styles.zoomText}>−</Text>
                  </Pressable>
                </View>

                <View style={styles.nativeHint}>
                  <Text style={styles.nativeHintText}>
                    Geser peta agar pin merah tepat di titik lokasi
                  </Text>
                </View>
              </View>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            style={styles.currentGpsBtn}
            onPress={() => void handleUseCurrentGps()}
            disabled={locatingGps}
          >
            {locatingGps ? (
              <ActivityIndicator size="small" color="#1E293B" />
            ) : (
              <Text style={styles.currentGpsText}>
                📡 Atur Posisi Saat Ini
              </Text>
            )}
          </Pressable>

          {gpsError && <Text style={styles.errorText}>⚠️ {gpsError}</Text>}

          <View style={styles.addrPreviewBox}>
            <Text style={styles.addrLabel}>Alamat Terpilih:</Text>
            <Text style={styles.addrValue} numberOfLines={2}>
              {resolvingAddress ? "Membaca alamat titik..." : previewAddress}
            </Text>
            <Text style={styles.coordValue}>
              Koordinat: {selectedCoord.latitude.toFixed(5)},{" "}
              {selectedCoord.longitude.toFixed(5)}
            </Text>
          </View>

          <View style={styles.footerRow}>
            <Pressable style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>
            <Pressable
              style={styles.confirmBtn}
              onPress={() => void handleConfirmPin()}
            >
              <Text style={styles.confirmText}>✓ Konfirmasi Titik Lokasi</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 14,
  },
  modalCard: {
    width: "100%",
    maxWidth: 540,
    maxHeight: "94%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 16, fontWeight: "bold", color: "#1E293B", flex: 1 },
  closeBtn: { padding: 4 },
  closeText: { fontSize: 18, color: "#64748B", fontWeight: "bold" },
  subtitle: { fontSize: 12, color: "#64748B", marginTop: 4, lineHeight: 17 },
  presetScroll: { marginTop: 10, maxHeight: 38 },
  presetChip: {
    backgroundColor: "#F1F5F9",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
  },
  presetText: { fontSize: 11, fontWeight: "600", color: "#1E293B" },
  mapBox: {
    marginTop: 10,
    height: NATIVE_MAP_HEIGHT,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#E2E8F0",
  },
  nativeMap: {
    width: "100%",
    height: NATIVE_MAP_HEIGHT,
    position: "relative",
    overflow: "hidden",
  },
  nativeTile: {
    position: "absolute",
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  centerPinOverlay: {
    position: "absolute",
    top: NATIVE_MAP_HEIGHT / 2 - 32,
    left: "50%",
    marginLeft: -16,
  },
  centerPinEmoji: { fontSize: 32 },
  nativeZoomCol: {
    position: "absolute",
    right: 10,
    bottom: 40,
    gap: 6,
  },
  zoomBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomText: { fontSize: 16, fontWeight: "bold", color: "#1E293B" },
  nativeHint: {
    position: "absolute",
    bottom: 8,
    left: 10,
    right: 10,
    backgroundColor: "rgba(15,23,42,0.8)",
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  nativeHintText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },
  currentGpsBtn: {
    marginTop: 10,
    backgroundColor: "#F1F5F9",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  currentGpsText: { color: "#1E293B", fontSize: 12, fontWeight: "bold" },
  errorText: { color: "#B91C1C", fontSize: 11, marginTop: 6 },
  addrPreviewBox: {
    marginTop: 10,
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  addrLabel: { fontSize: 10, fontWeight: "bold", color: "#64748B" },
  addrValue: { fontSize: 12, fontWeight: "700", color: "#1E293B", marginTop: 2 },
  coordValue: { fontSize: 10, color: "#64748B", marginTop: 3 },
  footerRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  cancelBtn: {
    flex: 1,
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  cancelText: { color: "#475569", fontSize: 13, fontWeight: "bold" },
  confirmBtn: {
    flex: 2,
    backgroundColor: "#C62828",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  confirmText: { color: "#FFFFFF", fontSize: 13, fontWeight: "bold" },
});
