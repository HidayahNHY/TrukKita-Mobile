import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";
import type {
  MapCoordinate,
  OsrmRouteResponse,
  TrackingRoute,
  TrackingTimelineEvent,
} from "@/types/tracking";
import { supabase } from "./supabase";

export interface PangkalanPreset {
  id: string;
  name: string;
  address: string;
  coordinate: MapCoordinate;
}

export const PANGKALAN_PRESETS: PangkalanPreset[] = [
  {
    id: "arjosari",
    name: "Pangkalan Terminal Arjosari",
    address: "Terminal Arjosari, Blimbing, Kota Malang",
    coordinate: { latitude: -7.9346, longitude: 112.6584 },
  },
  {
    id: "gadang",
    name: "Pangkalan Pasar Induk Gadang",
    address: "Pasar Induk Gadang, Sukun, Kota Malang",
    coordinate: { latitude: -8.0124, longitude: 112.6295 },
  },
  {
    id: "landungsari",
    name: "Pangkalan Terminal Landungsari",
    address: "Terminal Landungsari, Dau, Malang",
    coordinate: { latitude: -7.9261, longitude: 112.5968 },
  },
  {
    id: "singosari",
    name: "Pangkalan Depo Logistik Singosari",
    address: "Jl. Raya Singosari, Kab. Malang",
    coordinate: { latitude: -7.8965, longitude: 112.6682 },
  },
];

export const DEFAULT_PANGKALAN_COORD: MapCoordinate =
  PANGKALAN_PRESETS[0].coordinate;

export const TRUCK_START: MapCoordinate = {
  latitude: -7.9826,
  longitude: 112.6308,
};

export const CUSTOMER_DESTINATION: MapCoordinate = {
  latitude: -7.9525,
  longitude: 112.6145,
};

export const FALLBACK_ROUTE: TrackingRoute = {
  coordinates: [
    TRUCK_START,
    { latitude: -7.977, longitude: 112.6286 },
    { latitude: -7.971, longitude: 112.625 },
    { latitude: -7.9655, longitude: 112.6218 },
    { latitude: -7.96, longitude: 112.6192 },
    { latitude: -7.956, longitude: 112.6168 },
    CUSTOMER_DESTINATION,
  ],
  distanceKm: 4.2,
  durationMinutes: 15,
  source: "SIMULASI",
};

const LOCAL_TRACKING_LOGS_KEY = "@trukkita_tracking_logs_v1";

/** Menghitung jarak Haversine antar dua koordinat (dalam km). */
export function calculateDistanceKm(
  a: MapCoordinate,
  b: MapCoordinate
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Menginterpolasi beberapa titik koordinat lurus bila API OSRM sedang tidak terjangkau.
 */
export function buildInterpolatedPath(
  start: MapCoordinate,
  end: MapCoordinate,
  steps = 12
): MapCoordinate[] {
  const points: MapCoordinate[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({
      latitude: start.latitude + (end.latitude - start.latitude) * t,
      longitude: start.longitude + (end.longitude - start.longitude) * t,
    });
  }
  return points;
}

/**
 * Mengambil rute berkendara dari OSRM antara titik asal dan tujuan.
 */
export async function fetchTrackingRoute(
  origin: MapCoordinate = TRUCK_START,
  destination: MapCoordinate = CUSTOMER_DESTINATION
): Promise<TrackingRoute> {
  const url =
    "https://router.project-osrm.org/route/v1/driving/" +
    `${origin.longitude},${origin.latitude};` +
    `${destination.longitude},${destination.latitude}` +
    "?overview=full&geometries=geojson";

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`API rute gagal diakses (HTTP ${response.status}).`);
  }

  const payload = (await response.json()) as OsrmRouteResponse;
  const bestRoute = payload.routes?.[0];

  if (
    payload.code !== "Ok" ||
    !bestRoute ||
    !bestRoute.geometry?.coordinates ||
    bestRoute.geometry.coordinates.length < 2
  ) {
    throw new Error("API tidak mengembalikan jalur rute yang valid.");
  }

  const coordinates: MapCoordinate[] = bestRoute.geometry.coordinates
    .filter(
      (point) =>
        Array.isArray(point) &&
        typeof point[0] === "number" &&
        typeof point[1] === "number"
    )
    .map(([longitude, latitude]) => ({ latitude, longitude }));

  if (coordinates.length < 2) {
    throw new Error("Koordinat rute tidak cukup untuk ditampilkan.");
  }

  return {
    coordinates,
    distanceKm: bestRoute.distance / 1000,
    durationMinutes: bestRoute.duration / 60,
    source: "OSRM",
  };
}

/**
 * Mengambil dua segmen rute:
 * - leg1: Pangkalan -> Lokasi Pengambilan Barang (Gudang Asal)
 * - leg2: Lokasi Pengambilan Barang -> Alamat Tujuan Konsumen
 */
export async function fetchMultiLegRoute(
  pangkalan: MapCoordinate,
  pickupOrigin: MapCoordinate,
  customerDest: MapCoordinate
): Promise<{ leg1: TrackingRoute; leg2: TrackingRoute }> {
  const loadLeg = async (a: MapCoordinate, b: MapCoordinate): Promise<TrackingRoute> => {
    if (calculateDistanceKm(a, b) < 0.05) {
      return {
        coordinates: [a, b],
        distanceKm: 0.05,
        durationMinutes: 1,
        source: "SIMULASI",
      };
    }
    try {
      return await fetchTrackingRoute(a, b);
    } catch {
      const dist = calculateDistanceKm(a, b);
      return {
        coordinates: buildInterpolatedPath(a, b, 14),
        distanceKm: dist,
        durationMinutes: Math.max(2, Math.round((dist / 35) * 60)),
        source: "SIMULASI",
      };
    }
  };

  const [leg1, leg2] = await Promise.all([
    loadLeg(pangkalan, pickupOrigin),
    loadLeg(pickupOrigin, customerDest),
  ]);

  return { leg1, leg2 };
}

/**
 * Mengubah koordinat peta menjadi teks alamat yang mudah dibaca.
 */
export async function reverseGeocodeCoordinate(
  coord: MapCoordinate
): Promise<string> {
  if (Platform.OS !== "web") {
    try {
      const results = await Location.reverseGeocodeAsync({
        latitude: coord.latitude,
        longitude: coord.longitude,
      });
      if (results.length > 0) {
        const place = results[0];
        const parts = [
          place.street || place.name,
          place.district || place.subregion,
          place.city,
          place.region,
        ].filter(Boolean);
        if (parts.length > 0) {
          return parts.join(", ");
        }
      }
    } catch {
      // Lanjut ke Nominatim / fallback koordinat
    }
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coord.latitude}&lon=${coord.longitude}`,
      {
        headers: {
          "Accept-Language": "id",
        },
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { display_name?: string };
      if (json.display_name) {
        const shortParts = json.display_name.split(",").slice(0, 4).join(",").trim();
        if (shortParts) return shortParts;
      }
    }
  } catch {
    // Fallback ke koordinat terformat
  }

  return `Titik Peta (${coord.latitude.toFixed(5)}, ${coord.longitude.toFixed(5)})`;
}

export function fetchTrackingRouteWithPromise(
  origin: MapCoordinate = TRUCK_START,
  destination: MapCoordinate = CUSTOMER_DESTINATION
): Promise<TrackingRoute> {
  return new Promise<TrackingRoute>((resolve, reject) => {
    fetchTrackingRoute(origin, destination)
      .then((route) => resolve(route))
      .catch((error: unknown) => reject(error));
  });
}

export function readableTrackingError(error: unknown): string {
  if (error instanceof Error) {
    if (error.message.toLowerCase().includes("network request failed")) {
      return "Koneksi internet tidak tersedia. Aplikasi memakai rute cadangan.";
    }
    return error.message;
  }
  return "Rute tidak dapat diambil. Aplikasi memakai rute cadangan.";
}

export async function saveTrackingCheckpoint(
  orderId: string,
  event: Omit<TrackingTimelineEvent, "id" | "timestamp">,
  userId?: string
): Promise<TrackingTimelineEvent> {
  const newEvent: TrackingTimelineEvent = {
    id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...event,
  };

  if (supabase && userId) {
    try {
      await supabase.from("tracking_logs").insert([
        {
          user_id: userId,
          order_id: orderId,
          stage_title: event.stageTitle,
          description: event.description,
          latitude: event.latitude,
          longitude: event.longitude,
          accuracy: event.accuracy ?? null,
          speed_kmh: event.speedKmh ?? null,
          progress_percent: event.progressPercent,
        },
      ]);
    } catch {
      // Tetap lanjut ke penyimpanan lokal
    }
  }

  try {
    const raw = await AsyncStorage.getItem(LOCAL_TRACKING_LOGS_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, TrackingTimelineEvent[]>)
      : {};
    const list = map[orderId] ?? [];
    map[orderId] = [newEvent, ...list].slice(0, 30);
    await AsyncStorage.setItem(LOCAL_TRACKING_LOGS_KEY, JSON.stringify(map));
  } catch {
    // Abaikan error AsyncStorage
  }

  return newEvent;
}

export async function loadTrackingCheckpoints(
  orderId: string
): Promise<TrackingTimelineEvent[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("tracking_logs")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false })
        .limit(20);

      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: String(row.id),
          stageTitle: String(row.stage_title),
          description: String(row.description),
          timestamp: String(row.created_at),
          latitude: Number(row.latitude),
          longitude: Number(row.longitude),
          accuracy: row.accuracy != null ? Number(row.accuracy) : null,
          speedKmh: row.speed_kmh != null ? Number(row.speed_kmh) : null,
          progressPercent: Number(row.progress_percent ?? 0),
          isLiveGps: true,
        }));
      }
    } catch {
      // Fallback ke penyimpanan lokal
    }
  }

  try {
    const raw = await AsyncStorage.getItem(LOCAL_TRACKING_LOGS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, TrackingTimelineEvent[]>;
    return map[orderId] ?? [];
  } catch {
    return [];
  }
}
