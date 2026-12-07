import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  MapCoordinate,
  OsrmRouteResponse,
  TrackingRoute,
  TrackingTimelineEvent,
} from "@/types/tracking";
import { supabase } from "./supabase";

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
 * Pembungkus Promise (.then() / resolve / reject) untuk Modul 3 & 5.
 */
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

/** Menyimpan checkpoint GPS pelacakan ke Supabase (jika tabel tersedia) dan cache lokal. */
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
      // Tetap lanjut ke penyimpanan lokal jika tabel belum dideploy di Supabase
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
