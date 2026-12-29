import { useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { MapCoordinate } from "@/types/tracking";

const TILE_SIZE = 256;
const MAP_HEIGHT = 340;

type Props = {
  routeCoordinates: MapCoordinate[];
  originCoord: MapCoordinate;
  destinationCoord: MapCoordinate;
  truckPosition: MapCoordinate;
  truckName: string;
  progressPercent: number;
};

type Point2D = { x: number; y: number };

function toWorldPixel(coord: MapCoordinate, zoom: number): Point2D {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, coord.latitude));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = ((coord.longitude + 180) / 360) * scale;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
    scale;
  return { x, y };
}

function computeFitZoom(
  coords: MapCoordinate[],
  viewportWidth: number,
  viewportHeight: number
): number {
  if (coords.length === 0) return 14;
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
    const spanX = Math.abs(p2.x - p1.x);
    const spanY = Math.abs(p2.y - p1.y);
    if (spanX <= viewportWidth * 0.7 && spanY <= viewportHeight * 0.7) {
      return z;
    }
  }
  return 12;
}

function downsamplePath(coords: MapCoordinate[], maxPoints = 60): MapCoordinate[] {
  if (coords.length <= maxPoints) return coords;
  const step = Math.ceil(coords.length / maxPoints);
  const result: MapCoordinate[] = [];
  for (let i = 0; i < coords.length; i += step) {
    result.push(coords[i]);
  }
  const last = coords[coords.length - 1];
  if (result[result.length - 1] !== last) {
    result.push(last);
  }
  return result;
}

export function OsmFallbackMap({
  routeCoordinates,
  originCoord,
  destinationCoord,
  truckPosition,
  truckName,
  progressPercent,
}: Props) {
  const [mapWidth, setMapWidth] = useState(360);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const [followTruck, setFollowTruck] = useState(false);
  const [panOffset, setPanOffset] = useState<Point2D>({ x: 0, y: 0 });
  const [fallbackTiles, setFallbackTiles] = useState<Record<string, boolean>>(
    {}
  );

  const dragOriginRef = useRef<{
    touchX: number;
    touchY: number;
    panX: number;
    panY: number;
  }>({ touchX: 0, touchY: 0, panX: 0, panY: 0 });

  const autoZoom = useMemo(
    () =>
      computeFitZoom(
        routeCoordinates.length >= 2
          ? routeCoordinates
          : [originCoord, destinationCoord],
        mapWidth,
        MAP_HEIGHT
      ),
    [routeCoordinates, originCoord, destinationCoord, mapWidth]
  );

  const zoom = manualZoom ?? autoZoom;

  const centerCoord: MapCoordinate = useMemo(() => {
    if (followTruck) {
      return truckPosition;
    }
    const pts =
      routeCoordinates.length >= 2
        ? routeCoordinates
        : [originCoord, destinationCoord];
    let minLat = 90;
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;
    for (const c of pts) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLon) minLon = c.longitude;
      if (c.longitude > maxLon) maxLon = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
    };
  }, [
    followTruck,
    truckPosition,
    routeCoordinates,
    originCoord,
    destinationCoord,
  ]);

  const {
    tiles,
    passedSegments,
    remainingSegments,
    originPt,
    destPt,
    truckPt,
  } = useMemo(() => {
    const centerWorld = toWorldPixel(centerCoord, zoom);
    const vx0 = centerWorld.x + panOffset.x - mapWidth / 2;
    const vy0 = centerWorld.y + panOffset.y - MAP_HEIGHT / 2;

    const maxTileIdx = Math.pow(2, zoom) - 1;
    const txMin = Math.max(0, Math.floor(vx0 / TILE_SIZE));
    const txMax = Math.min(maxTileIdx, Math.floor((vx0 + mapWidth) / TILE_SIZE));
    const tyMin = Math.max(0, Math.floor(vy0 / TILE_SIZE));
    const tyMax = Math.min(
      maxTileIdx,
      Math.floor((vy0 + MAP_HEIGHT) / TILE_SIZE)
    );

    const tileList: {
      key: string;
      uri: string;
      left: number;
      top: number;
    }[] = [];

    for (let tx = txMin; tx <= txMax; tx += 1) {
      for (let ty = tyMin; ty <= tyMax; ty += 1) {
        const key = `${zoom}-${tx}-${ty}`;
        const uri = fallbackTiles[key]
          ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${ty}/${tx}`
          : `https://a.tile.openstreetmap.fr/osmfr/${zoom}/${tx}/${ty}.png`;
        tileList.push({
          key,
          uri,
          left: tx * TILE_SIZE - vx0,
          top: ty * TILE_SIZE - vy0,
        });
      }
    }

    const toScreen = (coord: MapCoordinate): Point2D => {
      const w = toWorldPixel(coord, zoom);
      return { x: w.x - vx0, y: w.y - vy0 };
    };

    const coords = downsamplePath(
      routeCoordinates.length >= 2
        ? routeCoordinates
        : [originCoord, destinationCoord]
    );
    const splitIdx = Math.max(
      0,
      Math.min(
        coords.length - 1,
        Math.round((progressPercent / 100) * (coords.length - 1))
      )
    );

    const buildSegments = (pts: MapCoordinate[]) => {
      const segs: {
        key: string;
        left: number;
        top: number;
        length: number;
        angleRad: number;
      }[] = [];

      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = toScreen(pts[i]);
        const b = toScreen(pts[i + 1]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (length < 1) continue;
        segs.push({
          key: `seg-${i}-${pts[i].latitude}`,
          left: (a.x + b.x) / 2 - length / 2,
          top: (a.y + b.y) / 2 - 2.5,
          length,
          angleRad: Math.atan2(dy, dx),
        });
      }
      return segs;
    };

    return {
      tiles: tileList,
      passedSegments: buildSegments(coords.slice(0, splitIdx + 1)),
      remainingSegments: buildSegments(coords.slice(splitIdx)),
      originPt: toScreen(originCoord),
      destPt: toScreen(destinationCoord),
      truckPt: toScreen(truckPosition),
    };
  }, [
    centerCoord,
    zoom,
    panOffset,
    mapWidth,
    fallbackTiles,
    routeCoordinates,
    originCoord,
    destinationCoord,
    truckPosition,
    progressPercent,
  ]);

  const resetView = () => {
    setPanOffset({ x: 0, y: 0 });
    setManualZoom(null);
    setFollowTruck(false);
  };

  return (
    <View
      style={styles.mapContainer}
      onStartShouldSetResponder={() => false}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        dragOriginRef.current = {
          touchX: e.nativeEvent.pageX,
          touchY: e.nativeEvent.pageY,
          panX: panOffset.x,
          panY: panOffset.y,
        };
      }}
      onResponderMove={(e) => {
        const dx = e.nativeEvent.pageX - dragOriginRef.current.touchX;
        const dy = e.nativeEvent.pageY - dragOriginRef.current.touchY;
        setPanOffset({
          x: dragOriginRef.current.panX - dx,
          y: dragOriginRef.current.panY - dy,
        });
      }}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - mapWidth) > 2) {
          setMapWidth(w);
        }
      }}
    >
      {/* Layer Tile OpenStreetMap */}
      {tiles.map((t) => (
        <Image
          key={t.key}
          source={{
            uri: t.uri,
            headers: {
              "User-Agent": "TrukKitaMobile/1.0",
            },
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

      {/* Layer Rute Tersisa (Merah TrukKita) */}
      {remainingSegments.map((s, idx) => (
        <View
          key={`rem-${s.key}-${idx}`}
          style={[
            styles.segment,
            styles.remainingSegment,
            {
              left: s.left,
              top: s.top,
              width: s.length,
              transform: [{ rotate: `${s.angleRad}rad` }],
            },
          ]}
        />
      ))}

      {/* Layer Rute Sudah Dilewati (Hijau) */}
      {passedSegments.map((s, idx) => (
        <View
          key={`pas-${s.key}-${idx}`}
          style={[
            styles.segment,
            styles.passedSegment,
            {
              left: s.left,
              top: s.top,
              width: s.length,
              transform: [{ rotate: `${s.angleRad}rad` }],
            },
          ]}
        />
      ))}

      {/* Marker Gudang Asal */}
      <View
        style={[
          styles.badgeMarker,
          styles.originMarker,
          { left: originPt.x - 36, top: originPt.y - 12 },
        ]}
      >
        <Text style={styles.badgeText}>🏭 Gudang</Text>
      </View>

      {/* Marker Lokasi Konsumen */}
      <View
        style={[
          styles.badgeMarker,
          styles.destMarker,
          { left: destPt.x - 42, top: destPt.y - 12 },
        ]}
      >
        <Text style={styles.badgeText}>🏁 Konsumen</Text>
      </View>

      {/* Marker Posisi Truk Realtime */}
      <View
        style={[
          styles.truckMarker,
          { left: truckPt.x - 21, top: truckPt.y - 21 },
        ]}
      >
        <Text style={styles.truckEmoji}>🚚</Text>
      </View>

      {/* Info Mode Peta */}
      <View style={styles.topBadge}>
        <Text style={styles.topBadgeText}>
          🗺️ Peta OpenStreetMap • {truckName} ({progressPercent}%)
        </Text>
      </View>

      {/* Kontrol Zoom, Fokus Truk, & Reset Rute */}
      <View style={styles.controlsCol}>
        <Pressable
          accessibilityRole="button"
          style={styles.ctrlBtn}
          onPress={() => setManualZoom(Math.min(17, zoom + 1))}
        >
          <Text style={styles.ctrlText}>+</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.ctrlBtn}
          onPress={() => setManualZoom(Math.max(10, zoom - 1))}
        >
          <Text style={styles.ctrlText}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[
            styles.ctrlBtn,
            followTruck && { backgroundColor: "#C62828", borderColor: "#C62828" },
          ]}
          onPress={() => {
            setPanOffset({ x: 0, y: 0 });
            setFollowTruck((v) => !v);
          }}
        >
          <Text style={[styles.ctrlText, followTruck && { color: "#FFFFFF" }]}>
            {followTruck ? "🚚" : "⌖"}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.ctrlBtn}
          onPress={resetView}
        >
          <Text style={styles.ctrlText}>↺</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mapContainer: {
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
  segment: {
    position: "absolute",
    height: 5,
    borderRadius: 3,
  },
  passedSegment: {
    backgroundColor: "#16A34A",
  },
  remainingSegment: {
    backgroundColor: "#C62828",
  },
  badgeMarker: {
    position: "absolute",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    elevation: 4,
  },
  originMarker: {
    backgroundColor: "#2563EB",
  },
  destMarker: {
    backgroundColor: "#16A34A",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },
  truckMarker: {
    position: "absolute",
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    borderColor: "#C62828",
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
  },
  truckEmoji: {
    fontSize: 22,
  },
  topBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  topBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },
  controlsCol: {
    position: "absolute",
    right: 10,
    bottom: 10,
    gap: 6,
  },
  ctrlBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  ctrlText: {
    color: "#1E293B",
    fontSize: 16,
    fontWeight: "bold",
  },
});
