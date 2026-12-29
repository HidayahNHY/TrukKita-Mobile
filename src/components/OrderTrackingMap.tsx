import { createElement, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { MapCoordinate } from "@/types/tracking";

const TILE_SIZE = 256;
const MAP_HEIGHT = 310;

type Props = {
  waitingForDriver: boolean;
  pangkalanCoord: MapCoordinate;
  originCoord: MapCoordinate;
  destinationCoord: MapCoordinate;
  leg1Coords: MapCoordinate[];
  leg2Coords: MapCoordinate[];
  truckPosition: MapCoordinate;
  truckName: string;
  progressPercent: number;
};

const LEAFLET_ORDER_MAP_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: system-ui, sans-serif; }
    .radar-wrap {
      position: relative; width: 96px; height: 96px;
      display: flex; align-items: center; justify-content: center;
    }
    .radar-pulse {
      position: absolute; width: 88px; height: 88px; border-radius: 50%;
      background: rgba(198, 40, 40, 0.25);
      border: 2px solid rgba(198, 40, 40, 0.65);
      animation: pulseRing 1.8s ease-out infinite;
    }
    .radar-pulse.delay { animation-delay: 0.9s; }
    @keyframes pulseRing {
      0% { transform: scale(0.35); opacity: 0.95; }
      100% { transform: scale(1.2); opacity: 0; }
    }
    .radar-core {
      position: relative; z-index: 2;
      background: #16a34a; color: #fff; border: 3px solid #fff;
      padding: 5px 10px; border-radius: 14px; font-size: 11px; font-weight: 700;
      box-shadow: 0 3px 10px rgba(0,0,0,0.3);
      white-space: nowrap;
    }
    .truck-pin {
      background: #ffffff; border: 3px solid #c62828; border-radius: 50%;
      width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;
      font-size: 20px; box-shadow: 0 3px 10px rgba(0,0,0,0.32);
    }
    .pin-badge {
      color: #fff; padding: 4px 8px; border-radius: 12px; font-size: 10px; font-weight: 700;
      white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    }
    .pin-pangkalan { background: #7c3aed; }
    .pin-orig { background: #2563eb; }
    .pin-dest { background: #16a34a; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const map = L.map('map', { zoomControl: true }).setView([-7.9675, 112.6227], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    let leg1Line = null;
    let leg2Line = null;
    let pangkalanMarker = null;
    let originMarker = null;
    let destMarker = null;
    let radarMarker = null;
    let truckMarker = null;
    let lastMode = '';
    let lastDestKey = '';

    function clearLayer(layer) {
      if (layer) map.removeLayer(layer);
      return null;
    }

    function updateOrderMap(p) {
      if (!p) return;
      const destPos = [p.destination.latitude, p.destination.longitude];
      const destKey = destPos[0].toFixed(4) + ',' + destPos[1].toFixed(4);

      if (p.waitingForDriver) {
        leg1Line = clearLayer(leg1Line);
        leg2Line = clearLayer(leg2Line);
        pangkalanMarker = clearLayer(pangkalanMarker);
        originMarker = clearLayer(originMarker);
        destMarker = clearLayer(destMarker);
        truckMarker = clearLayer(truckMarker);

        if (!radarMarker) {
          radarMarker = L.marker(destPos, {
            icon: L.divIcon({
              className: '',
              html: '<div class="radar-wrap"><div class="radar-pulse"></div><div class="radar-pulse delay"></div><div class="radar-core">📍 Lokasi Anda</div></div>',
              iconSize: [96, 96],
              iconAnchor: [48, 48]
            })
          }).addTo(map);
        } else {
          radarMarker.setLatLng(destPos);
        }

        if (lastMode !== 'waiting' || lastDestKey !== destKey) {
          map.setView(destPos, 15);
          lastMode = 'waiting';
          lastDestKey = destKey;
        }
        return;
      }

      radarMarker = clearLayer(radarMarker);

      const l1 = (p.leg1 || []).map(c => [c.latitude, c.longitude]);
      const l2 = (p.leg2 || []).map(c => [c.latitude, c.longitude]);
      leg1Line = clearLayer(leg1Line);
      leg2Line = clearLayer(leg2Line);

      if (l1.length >= 2) {
        leg1Line = L.polyline(l1, { color: '#7C3AED', weight: 4, dashArray: '6, 6' }).addTo(map);
      }
      if (l2.length >= 2) {
        leg2Line = L.polyline(l2, { color: '#C62828', weight: 5 }).addTo(map);
      }

      const pkPos = [p.pangkalan.latitude, p.pangkalan.longitude];
      const origPos = [p.origin.latitude, p.origin.longitude];
      const truckPos = [p.truck.latitude, p.truck.longitude];

      if (!pangkalanMarker) {
        pangkalanMarker = L.marker(pkPos, {
          icon: L.divIcon({ className: '', html: '<div class="pin-badge pin-pangkalan">🅿️ Pangkalan</div>', iconSize: [86, 22], iconAnchor: [43, 11] })
        }).addTo(map);
      } else pangkalanMarker.setLatLng(pkPos);

      if (!originMarker) {
        originMarker = L.marker(origPos, {
          icon: L.divIcon({ className: '', html: '<div class="pin-badge pin-orig">🏭 Muat Barang</div>', iconSize: [92, 22], iconAnchor: [46, 11] })
        }).addTo(map);
      } else originMarker.setLatLng(origPos);

      if (!destMarker) {
        destMarker = L.marker(destPos, {
          icon: L.divIcon({ className: '', html: '<div class="pin-badge pin-dest">🏁 Pelanggan</div>', iconSize: [84, 22], iconAnchor: [42, 11] })
        }).addTo(map);
      } else destMarker.setLatLng(destPos);

      if (!truckMarker) {
        truckMarker = L.marker(truckPos, {
          zIndexOffset: 1000,
          icon: L.divIcon({ className: '', html: '<div class="truck-pin">🚚</div>', iconSize: [38, 38], iconAnchor: [19, 19] })
        }).addTo(map);
      } else truckMarker.setLatLng(truckPos);

      if (lastMode !== 'active' || lastDestKey !== destKey) {
        const allPts = [pkPos, origPos, destPos, ...l1, ...l2];
        if (allPts.length >= 2) {
          map.fitBounds(L.latLngBounds(allPts).pad(0.18));
        }
        lastMode = 'active';
        lastDestKey = destKey;
      }
    }

    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'TRUKKITA_ORDER_MAP') {
        updateOrderMap(event.data.payload);
      }
    });
  </script>
</body>
</html>`;

type Point2D = { x: number; y: number };

function toWorldPixel(coord: MapCoordinate, zoom: number): Point2D {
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

function computeFitZoom(
  coords: MapCoordinate[],
  viewportWidth: number,
  viewportHeight: number
): number {
  if (coords.length < 2) return 15;
  let minLat = 90;
  let maxLat = -90;
  let minLon = 180;
  let maxLon = -180;
  for (const c of coords) {
    if (c.latitude < minLat) minLat = c.latitude;
    if (c.latitude > maxLat) maxLat = c.latitude;
    if (c.longitude < minLon) minLon = c.longitude;
    if (c.longitude > maxLon) maxLon = c.longitude;
  }

  for (let z = 16; z >= 10; z -= 1) {
    const p1 = toWorldPixel({ latitude: maxLat, longitude: minLon }, z);
    const p2 = toWorldPixel({ latitude: minLat, longitude: maxLon }, z);
    if (
      Math.abs(p2.x - p1.x) <= viewportWidth * 0.72 &&
      Math.abs(p2.y - p1.y) <= viewportHeight * 0.72
    ) {
      return z;
    }
  }
  return 12;
}

function downsample(coords: MapCoordinate[], maxPts = 45): MapCoordinate[] {
  if (coords.length <= maxPts) return coords;
  const step = Math.ceil(coords.length / maxPts);
  const out: MapCoordinate[] = [];
  for (let i = 0; i < coords.length; i += step) out.push(coords[i]);
  const last = coords[coords.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export function OrderTrackingMap({
  waitingForDriver,
  pangkalanCoord,
  originCoord,
  destinationCoord,
  leg1Coords,
  leg2Coords,
  truckPosition,
  truckName,
  progressPercent,
}: Props) {
  const [mapWidth, setMapWidth] = useState(350);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const [followTruck, setFollowTruck] = useState(false);
  const [fallbackTiles, setFallbackTiles] = useState<Record<string, boolean>>(
    {}
  );

  // Animasi Radar Pulse untuk menunggu konfirmasi driver
  const [pulseAnim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!waitingForDriver) return;
    const loop = Animated.loop(
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 1600,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [waitingForDriver, pulseAnim]);

  const mapPayload = useMemo(
    () => ({
      waitingForDriver,
      pangkalan: pangkalanCoord,
      origin: originCoord,
      destination: destinationCoord,
      leg1: leg1Coords,
      leg2: leg2Coords,
      truck: truckPosition,
    }),
    [
      waitingForDriver,
      pangkalanCoord,
      originCoord,
      destinationCoord,
      leg1Coords,
      leg2Coords,
      truckPosition,
    ]
  );

  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const iframe = document.getElementById(
        "trukkita-order-map-iframe"
      ) as HTMLIFrameElement | null;
      iframe?.contentWindow?.postMessage(
        { type: "TRUKKITA_ORDER_MAP", payload: mapPayload },
        "*"
      );
    }
  }, [mapPayload]);

  const allPoints = useMemo(() => {
    if (waitingForDriver) return [destinationCoord];
    return [
      pangkalanCoord,
      originCoord,
      destinationCoord,
      ...leg1Coords,
      ...leg2Coords,
    ];
  }, [
    waitingForDriver,
    pangkalanCoord,
    originCoord,
    destinationCoord,
    leg1Coords,
    leg2Coords,
  ]);

  const autoZoom = useMemo(
    () => computeFitZoom(allPoints, mapWidth, MAP_HEIGHT),
    [allPoints, mapWidth]
  );
  const zoom = manualZoom ?? autoZoom;

  const centerCoord = useMemo(() => {
    if (waitingForDriver) return destinationCoord;
    if (followTruck) return truckPosition;
    let minLat = 90;
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;
    for (const c of allPoints) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLon) minLon = c.longitude;
      if (c.longitude > maxLon) maxLon = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
    };
  }, [waitingForDriver, destinationCoord, followTruck, truckPosition, allPoints]);

  const nativeRenderData = useMemo(() => {
    if (Platform.OS === "web") return null;
    const centerWorld = toWorldPixel(centerCoord, zoom);
    const vx0 = centerWorld.x - mapWidth / 2;
    const vy0 = centerWorld.y - MAP_HEIGHT / 2;

    const maxTileIdx = Math.pow(2, zoom) - 1;
    const txMin = Math.max(0, Math.floor(vx0 / TILE_SIZE));
    const txMax = Math.min(maxTileIdx, Math.floor((vx0 + mapWidth) / TILE_SIZE));
    const tyMin = Math.max(0, Math.floor(vy0 / TILE_SIZE));
    const tyMax = Math.min(
      maxTileIdx,
      Math.floor((vy0 + MAP_HEIGHT) / TILE_SIZE)
    );

    const tiles: { key: string; uri: string; left: number; top: number }[] = [];
    for (let tx = txMin; tx <= txMax; tx += 1) {
      for (let ty = tyMin; ty <= tyMax; ty += 1) {
        const key = `${zoom}-${tx}-${ty}`;
        const uri = fallbackTiles[key]
          ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${ty}/${tx}`
          : `https://a.tile.openstreetmap.fr/osmfr/${zoom}/${tx}/${ty}.png`;
        tiles.push({
          key,
          uri,
          left: tx * TILE_SIZE - vx0,
          top: ty * TILE_SIZE - vy0,
        });
      }
    }

    const toScreen = (c: MapCoordinate): Point2D => {
      const w = toWorldPixel(c, zoom);
      return { x: w.x - vx0, y: w.y - vy0 };
    };

    const buildSegs = (pts: MapCoordinate[]) => {
      const sampled = downsample(pts);
      const segs: {
        key: string;
        left: number;
        top: number;
        length: number;
        angleRad: number;
      }[] = [];
      for (let i = 0; i < sampled.length - 1; i += 1) {
        const a = toScreen(sampled[i]);
        const b = toScreen(sampled[i + 1]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (length < 1) continue;
        segs.push({
          key: `s-${i}-${sampled[i].latitude}`,
          left: (a.x + b.x) / 2 - length / 2,
          top: (a.y + b.y) / 2 - 2.5,
          length,
          angleRad: Math.atan2(dy, dx),
        });
      }
      return segs;
    };

    return {
      tiles,
      leg1Segs: buildSegs(leg1Coords),
      leg2Segs: buildSegs(leg2Coords),
      pangkalanPt: toScreen(pangkalanCoord),
      originPt: toScreen(originCoord),
      destPt: toScreen(destinationCoord),
      truckPt: toScreen(truckPosition),
    };
  }, [
    centerCoord,
    zoom,
    mapWidth,
    fallbackTiles,
    leg1Coords,
    leg2Coords,
    pangkalanCoord,
    originCoord,
    destinationCoord,
    truckPosition,
  ]);

  if (Platform.OS === "web") {
    return (
      <View style={styles.mapFrame}>
        {createElement("iframe", {
          id: "trukkita-order-map-iframe",
          title: "Peta Pelacakan Pesanan TrukKita",
          srcDoc: LEAFLET_ORDER_MAP_HTML,
          onLoad: () => {
            if (typeof document !== "undefined") {
              const iframe = document.getElementById(
                "trukkita-order-map-iframe"
              ) as HTMLIFrameElement | null;
              iframe?.contentWindow?.postMessage(
                { type: "TRUKKITA_ORDER_MAP", payload: mapPayload },
                "*"
              );
            }
          },
          style: {
            width: "100%",
            height: `${MAP_HEIGHT}px`,
            border: "none",
            display: "block",
          },
        })}
      </View>
    );
  }

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 2.1],
  });
  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 0],
  });

  return (
    <View
      style={styles.mapFrame}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - mapWidth) > 2) setMapWidth(w);
      }}
    >
      {nativeRenderData?.tiles.map((t) => (
        <Image
          key={t.key}
          source={{
            uri: t.uri,
            headers: { "User-Agent": "TrukKitaMobile/1.0" },
          }}
          onError={() => {
            if (!fallbackTiles[t.key]) {
              setFallbackTiles((prev) => ({ ...prev, [t.key]: true }));
            }
          }}
          style={[styles.tile, { left: t.left, top: t.top }]}
          resizeMode="cover"
        />
      ))}

      {waitingForDriver && nativeRenderData ? (
        <>
          <Animated.View
            style={[
              styles.radarCircle,
              {
                left: nativeRenderData.destPt.x - 36,
                top: nativeRenderData.destPt.y - 36,
                transform: [{ scale: pulseScale }],
                opacity: pulseOpacity,
              },
            ]}
          />
          <View
            style={[
              styles.badgeMarker,
              styles.destMarker,
              {
                left: nativeRenderData.destPt.x - 42,
                top: nativeRenderData.destPt.y - 12,
              },
            ]}
          >
            <Text style={styles.badgeText}>📍 Lokasi Anda</Text>
          </View>
        </>
      ) : nativeRenderData ? (
        <>
          {nativeRenderData.leg1Segs.map((s, idx) => (
            <View
              key={`l1-${s.key}-${idx}`}
              style={[
                styles.segment,
                styles.leg1Segment,
                {
                  left: s.left,
                  top: s.top,
                  width: s.length,
                  transform: [{ rotate: `${s.angleRad}rad` }],
                },
              ]}
            />
          ))}
          {nativeRenderData.leg2Segs.map((s, idx) => (
            <View
              key={`l2-${s.key}-${idx}`}
              style={[
                styles.segment,
                styles.leg2Segment,
                {
                  left: s.left,
                  top: s.top,
                  width: s.length,
                  transform: [{ rotate: `${s.angleRad}rad` }],
                },
              ]}
            />
          ))}

          <View
            style={[
              styles.badgeMarker,
              styles.pangkalanMarker,
              {
                left: nativeRenderData.pangkalanPt.x - 40,
                top: nativeRenderData.pangkalanPt.y - 11,
              },
            ]}
          >
            <Text style={styles.badgeText}>🅿️ Pangkalan</Text>
          </View>

          <View
            style={[
              styles.badgeMarker,
              styles.originMarker,
              {
                left: nativeRenderData.originPt.x - 42,
                top: nativeRenderData.originPt.y - 11,
              },
            ]}
          >
            <Text style={styles.badgeText}>🏭 Muat Barang</Text>
          </View>

          <View
            style={[
              styles.badgeMarker,
              styles.destMarker,
              {
                left: nativeRenderData.destPt.x - 38,
                top: nativeRenderData.destPt.y - 11,
              },
            ]}
          >
            <Text style={styles.badgeText}>🏁 Pelanggan</Text>
          </View>

          <View
            style={[
              styles.truckMarker,
              {
                left: nativeRenderData.truckPt.x - 20,
                top: nativeRenderData.truckPt.y - 20,
              },
            ]}
          >
            <Text style={{ fontSize: 20 }}>🚚</Text>
          </View>
        </>
      ) : null}

      <View style={styles.topPill}>
        <Text style={styles.topPillText}>
          {waitingForDriver
            ? "📡 Mencari Konfirmasi Driver di Pangkalan..."
            : `🚚 ${truckName} • ${progressPercent}%`}
        </Text>
      </View>

      <View style={styles.controlsCol}>
        <Pressable
          style={styles.ctrlBtn}
          onPress={() => setManualZoom(Math.min(17, zoom + 1))}
        >
          <Text style={styles.ctrlText}>+</Text>
        </Pressable>
        <Pressable
          style={styles.ctrlBtn}
          onPress={() => setManualZoom(Math.max(10, zoom - 1))}
        >
          <Text style={styles.ctrlText}>−</Text>
        </Pressable>
        {!waitingForDriver && (
          <Pressable
            style={[
              styles.ctrlBtn,
              followTruck && { backgroundColor: "#C62828", borderColor: "#C62828" },
            ]}
            onPress={() => setFollowTruck((v) => !v)}
          >
            <Text style={[styles.ctrlText, followTruck && { color: "#FFFFFF" }]}>
              🚚
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mapFrame: {
    width: "100%",
    height: MAP_HEIGHT,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
    position: "relative",
  },
  tile: {
    position: "absolute",
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  radarCircle: {
    position: "absolute",
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(198, 40, 40, 0.25)",
    borderWidth: 2,
    borderColor: "#C62828",
  },
  segment: {
    position: "absolute",
    height: 5,
    borderRadius: 3,
  },
  leg1Segment: {
    backgroundColor: "#7C3AED",
  },
  leg2Segment: {
    backgroundColor: "#C62828",
  },
  badgeMarker: {
    position: "absolute",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    elevation: 4,
  },
  pangkalanMarker: { backgroundColor: "#7C3AED" },
  originMarker: { backgroundColor: "#2563EB" },
  destMarker: { backgroundColor: "#16A34A" },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "bold" },
  truckMarker: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderColor: "#C62828",
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
  },
  topPill: {
    position: "absolute",
    top: 10,
    left: 10,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  topPillText: { color: "#FFFFFF", fontSize: 10, fontWeight: "bold" },
  controlsCol: {
    position: "absolute",
    right: 10,
    bottom: 10,
    gap: 6,
  },
  ctrlBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  ctrlText: { color: "#1E293B", fontSize: 15, fontWeight: "bold" },
});
