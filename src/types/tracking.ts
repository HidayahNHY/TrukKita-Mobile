/** Koordinat geografis dalam format React Native Maps. */
export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

/** Bentuk ringkas response OSRM Route API yang digunakan aplikasi. */
export interface OsrmRouteResponse {
  code: string;
  routes?: {
    distance: number;
    duration: number;
    geometry?: {
      coordinates: number[][];
    };
  }[];
}

/** Data rute yang sudah dipetakan agar mudah digunakan komponen UI. */
export interface TrackingRoute {
  coordinates: MapCoordinate[];
  distanceKm: number;
  durationMinutes: number;
  source: "OSRM" | "SIMULASI";
}

/** Event timeline pelacakan pengiriman armada TrukKita. */
export interface TrackingTimelineEvent {
  id: string;
  stageTitle: string;
  description: string;
  timestamp: string;
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  speedKmh?: number | null;
  progressPercent: number;
  isLiveGps?: boolean;
}
