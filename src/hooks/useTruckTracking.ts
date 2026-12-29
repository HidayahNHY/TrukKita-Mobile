import * as Location from "expo-location";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  fetchOrders,
  type OrderStatus,
  type TruckOrder,
  updateOrderStatus,
} from "@/services/orderService";
import {
  calculateDistanceKm,
  CUSTOMER_DESTINATION,
  FALLBACK_ROUTE,
  fetchTrackingRoute,
  fetchTrackingRouteWithPromise,
  loadTrackingCheckpoints,
  readableTrackingError,
  saveTrackingCheckpoint,
  TRUCK_START,
} from "@/services/trackingService";
import type {
  MapCoordinate,
  TrackingRoute,
  TrackingTimelineEvent,
} from "@/types/tracking";
import {
  cancelOrderReminder,
  notifyDeliveryCompletedAndScheduleUnboxing,
  sendInstantNotification,
} from "@/services/notificationService";
import { triggerHaptic } from "@/utils/haptics";

export type DeliveryStage = {
  key: string;
  label: string;
  icon: string;
};

export const DELIVERY_STAGES: DeliveryStage[] = [
  { key: "created", label: "Dibuat", icon: "📋" },
  { key: "loading", label: "Dimuat", icon: "📦" },
  { key: "shipping", label: "Dikirim", icon: "🚚" },
  { key: "nearby", label: "Dekat", icon: "📍" },
  { key: "done", label: "Selesai", icon: "✅" },
];

export type UseTruckTrackingParams = {
  initialOrderId?: string;
  initialTruckName?: string;
  initialCapacity?: string;
  initialOrigin?: string;
  initialDestination?: string;
};

export function useTruckTracking({
  initialOrderId,
  initialTruckName,
  initialCapacity,
  initialOrigin,
  initialDestination,
}: UseTruckTrackingParams) {
  const auth = useAuth();

  // Daftar pesanan dari Supabase / local store
  const [orders, setOrders] = useState<TruckOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    initialOrderId || "TRK-LIVE-001"
  );
  const [selectedOrder, setSelectedOrder] = useState<TruckOrder | null>(null);

  // Koordinat asal & tujuan
  const [originCoord] = useState<MapCoordinate>(TRUCK_START);
  const [destinationCoord, setDestinationCoord] = useState<MapCoordinate>(
    CUSTOMER_DESTINATION
  );

  // Rute OSRM
  const [route, setRoute] = useState<TrackingRoute>(FALLBACK_ROUTE);
  const [loadingRoute, setLoadingRoute] = useState(true);
  const [routeMessage, setRouteMessage] = useState<string | null>(null);

  // Progres rute armada
  const [progressIndex, setProgressIndex] = useState(0);
  const [isDriving, setIsDriving] = useState(false);

  // Live GPS (expo-location)
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsPermissionStatus, setGpsPermissionStatus] = useState<string>("Belum diminta");
  const [gpsLocation, setGpsLocation] = useState<Location.LocationObject | null>(
    null
  );
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [useGpsAsTruckPosition, setUseGpsAsTruckPosition] = useState(false);
  const gpsSubRef = useRef<Location.LocationSubscription | null>(null);

  // Timeline pelacakan
  const [timeline, setTimeline] = useState<TrackingTimelineEvent[]>([]);
  const [isUpdatingOrder, setIsUpdatingOrder] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Ref untuk melacak milestone yang sudah dicatat agar tidak duplikat
  const recordedMilestonesRef = useRef<Set<string>>(new Set());

  // Muat pesanan dari database
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const list = await fetchOrders();
        if (!mounted) return;
        setOrders(list);

        if (initialOrderId) {
          const found = list.find((o) => o.id === initialOrderId);
          if (found) {
            setSelectedOrder(found);
            setSelectedOrderId(found.id);
            if (found.status === "Selesai") {
              setProgressIndex(Math.max(0, route.coordinates.length - 1));
            } else if (found.status === "Dalam Pengiriman") {
              setProgressIndex(Math.floor(route.coordinates.length * 0.25));
            }
          }
        } else if (list.length > 0) {
          const active =
            list.find((o) => o.status === "Dalam Pengiriman") ??
            list.find(
              (o) =>
                o.status === "Menunggu Konfirmasi" || o.status === "Diproses"
            ) ??
            list[0];
          setSelectedOrder(active);
          setSelectedOrderId(active.id);
        }
      } catch {
        // Biarkan berjalan dalam mode demo jika gagal memuat pesanan
      }
    };
    void load();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrderId]);

  // Sinkronisasi checkpoint timeline per order
  useEffect(() => {
    let mounted = true;
    const initTimeline = async () => {
      const saved = await loadTrackingCheckpoints(selectedOrderId);
      if (!mounted) return;
      if (saved.length > 0) {
        setTimeline(saved);
      } else {
        setTimeline([
          {
            id: "init-1",
            stageTitle: "Pesanan Diterima Sistem TrukKita",
            description:
              "Armada dijadwalkan & siap diberangkatkan dari Gudang Pusat Malang.",
            timestamp: new Date(Date.now() - 1800000).toISOString(),
            latitude: TRUCK_START.latitude,
            longitude: TRUCK_START.longitude,
            progressPercent: 0,
          },
        ]);
      }
    };
    void initTimeline();
    return () => {
      mounted = false;
    };
  }, [selectedOrderId]);

  const applyRoute = useCallback((result: TrackingRoute) => {
    setRoute(result);
    setProgressIndex(0);
    setIsDriving(false);
    recordedMilestonesRef.current.clear();
    setRouteMessage(
      result.source === "OSRM"
        ? null
        : "API OSRM sedang tidak terjangkau. Menggunakan jalur cadangan lokal."
    );
  }, []);

  // Muat rute OSRM awal atau saat destinationCoord berubah
  useEffect(() => {
    let mounted = true;
    const loadRoute = async () => {
      try {
        setLoadingRoute(true);
        const result = await fetchTrackingRoute(originCoord, destinationCoord);
        if (mounted) applyRoute(result);
      } catch (error) {
        if (mounted) {
          setRoute(FALLBACK_ROUTE);
          setRouteMessage(readableTrackingError(error));
        }
      } finally {
        if (mounted) setLoadingRoute(false);
      }
    };
    void loadRoute();
    return () => {
      mounted = false;
    };
  }, [originCoord, destinationCoord, applyRoute]);

  const routeCoordinates = route.coordinates;
  const lastIndex = Math.max(0, routeCoordinates.length - 1);
  const safeIndex = Math.min(progressIndex, lastIndex);

  const routeTruckPosition: MapCoordinate = useMemo(
    () => routeCoordinates[safeIndex] ?? originCoord,
    [routeCoordinates, safeIndex, originCoord]
  );

  const truckPosition: MapCoordinate = useMemo(
    () =>
      useGpsAsTruckPosition && gpsLocation
        ? {
            latitude: gpsLocation.coords.latitude,
            longitude: gpsLocation.coords.longitude,
          }
        : routeTruckPosition,
    [useGpsAsTruckPosition, gpsLocation, routeTruckPosition]
  );

  const progressPercent = useMemo(() => {
    if (selectedOrder?.status === "Selesai") return 100;
    if (useGpsAsTruckPosition && gpsLocation) {
      const totalDist = Math.max(
        0.1,
        calculateDistanceKm(originCoord, destinationCoord)
      );
      const remDist = calculateDistanceKm(truckPosition, destinationCoord);
      const pct = Math.round(((totalDist - remDist) / totalDist) * 100);
      return Math.max(0, Math.min(100, pct));
    }
    return lastIndex === 0 ? 0 : Math.round((safeIndex / lastIndex) * 100);
  }, [
    selectedOrder?.status,
    useGpsAsTruckPosition,
    gpsLocation,
    originCoord,
    destinationCoord,
    truckPosition,
    lastIndex,
    safeIndex,
  ]);

  const isDelivered =
    selectedOrder?.status === "Selesai" ||
    (lastIndex > 0 && safeIndex >= lastIndex);

  const remainingDistanceKm = useMemo(() => {
    if (isDelivered) return 0;
    return calculateDistanceKm(truckPosition, destinationCoord);
  }, [isDelivered, truckPosition, destinationCoord]);

  const currentSpeedKmh = useMemo(() => {
    if (isDelivered) return 0;
    if (useGpsAsTruckPosition && gpsLocation?.coords.speed != null) {
      return Math.max(0, Math.round(gpsLocation.coords.speed * 3.6));
    }
    if (isDriving) return 38;
    if (progressPercent > 0 && progressPercent < 100) return 32;
    return 0;
  }, [
    isDelivered,
    useGpsAsTruckPosition,
    gpsLocation,
    isDriving,
    progressPercent,
  ]);

  const etaMinutes = useMemo(() => {
    if (isDelivered) return 0;
    const speed = currentSpeedKmh > 5 ? currentSpeedKmh : 35;
    return Math.max(1, Math.round((remainingDistanceKm / speed) * 60));
  }, [isDelivered, remainingDistanceKm, currentSpeedKmh]);

  const stageIndex = useMemo(() => {
    if (isDelivered) return 4;
    if (progressPercent >= 70 || remainingDistanceKm < 0.8) return 3;
    if (
      isDriving ||
      progressPercent > 0 ||
      selectedOrder?.status === "Dalam Pengiriman"
    )
      return 2;
    if (selectedOrder?.status === "Diproses") return 1;
    return 0;
  }, [
    isDelivered,
    progressPercent,
    remainingDistanceKm,
    isDriving,
    selectedOrder?.status,
  ]);

  const statusHeadline = useMemo(() => {
    switch (stageIndex) {
      case 4:
        return "Pesanan telah tiba di lokasi konsumen";
      case 3:
        return "Armada TrukKita hampir sampai di tujuan (< 1 km)";
      case 2:
        return "Truk sedang dalam perjalanan menuju tujuan";
      case 1:
        return "Material sedang dimuat ke armada di gudang";
      default:
        return "Armada siap diberangkatkan dari gudang";
    }
  }, [stageIndex]);

  const appendTimelineEvent = useCallback(
    async (
      stageKey: string,
      stageTitle: string,
      description: string,
      coord: MapCoordinate,
      pct: number,
      isLiveGps = false
    ) => {
      if (recordedMilestonesRef.current.has(stageKey)) return;
      recordedMilestonesRef.current.add(stageKey);

      const saved = await saveTrackingCheckpoint(
        selectedOrderId,
        {
          stageTitle,
          description,
          latitude: coord.latitude,
          longitude: coord.longitude,
          accuracy: gpsLocation?.coords.accuracy ?? null,
          speedKmh: currentSpeedKmh,
          progressPercent: pct,
          isLiveGps,
        },
        auth.user?.id
      );

      setTimeline((prev) => [saved, ...prev]);
    },
    [selectedOrderId, gpsLocation?.coords.accuracy, currentSpeedKmh, auth.user?.id]
  );

  // Auto-drive realtime sepanjang rute OSRM
  const stepSize = Math.max(1, Math.floor(lastIndex / 14));

  useEffect(() => {
    if (!isDriving || lastIndex < 1) return;

    const timer = setInterval(() => {
      setProgressIndex((current) => {
        const next = Math.min(lastIndex, current + stepSize);
        const pct = Math.round((next / lastIndex) * 100);
        const pos = routeCoordinates[next] ?? originCoord;

        if (pct >= 25 && pct < 65) {
          void appendTimelineEvent(
            "transit-25",
            "Truk Melewati Jalur Utama Kota Malang",
            `Armada melaju stabil (${pos.latitude.toFixed(4)}, ${pos.longitude.toFixed(4)}) menuju lokasi konsumen.`,
            pos,
            pct
          );
        } else if (pct >= 70 && pct < 100) {
          const alreadyNearby = recordedMilestonesRef.current.has("nearby-70");
          void appendTimelineEvent(
            "nearby-70",
            "Armada Mendekati Lokasi Konsumen",
            "Pengemudi bersiap melakukan bongkar muat di titik tujuan.",
            pos,
            pct
          );
          if (!alreadyNearby) {
            void sendInstantNotification({
              title: "Truk TrukKita Hampir Sampai (< 1 km)!",
              body: `Armada ${selectedOrder?.truck_name || initialTruckName || "Fuso"} mendekati lokasi Anda. Siapkan area bongkar muat.`,
              channelId: "tracking_alerts",
              data: {
                screen: "/pemantauan",
                orderId: selectedOrderId,
                truckName: selectedOrder?.truck_name || initialTruckName || "Fuso",
                eventType: "truck_nearby",
              },
            });
          }
        } else if (next >= lastIndex) {
          setIsDriving(false);
          void triggerHaptic("success");
          void appendTimelineEvent(
            "arrived-100",
            "Armada Tiba di Lokasi Konsumen",
            "Truk sampai di tujuan. Silakan konfirmasi barang diterima dan lakukan unboxing.",
            pos,
            100
          );
          void sendInstantNotification({
            title: "Armada Tiba di Lokasi Konsumen!",
            body: "Segera konfirmasi barang diterima & lakukan dokumentasi unboxing.",
            channelId: "tracking_alerts",
            data: {
              screen: "/pemantauan",
              orderId: selectedOrderId,
              truckName: selectedOrder?.truck_name || initialTruckName || "Fuso",
              eventType: "truck_arrived",
            },
          });
        }

        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [
    isDriving,
    lastIndex,
    stepSize,
    routeCoordinates,
    originCoord,
    appendTimelineEvent,
    selectedOrder?.truck_name,
    initialTruckName,
    selectedOrderId,
  ]);

  // Cleanup GPS watcher saat unmount
  useEffect(() => {
    return () => {
      gpsSubRef.current?.remove();
      gpsSubRef.current = null;
    };
  }, []);

  // Aktivasi Live GPS menggunakan expo-location
  const toggleLiveGps = async () => {
    setGpsError(null);

    if (gpsEnabled) {
      gpsSubRef.current?.remove();
      gpsSubRef.current = null;
      setGpsEnabled(false);
      setUseGpsAsTruckPosition(false);
      return;
    }

    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setGpsPermissionStatus(status);

      if (status !== Location.PermissionStatus.GRANTED) {
        setGpsError(
          "Izin akses lokasi (GPS) ditolak. Aktifkan izin lokasi di browser/perangkat."
        );
        setGpsLoading(false);
        return;
      }

      const currentPos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setGpsLocation(currentPos);
      setGpsEnabled(true);
      setUseGpsAsTruckPosition(true);
      await triggerHaptic("success");

      await appendTimelineEvent(
        `gps-start-${Date.now()}`,
        "GPS Perangkat Aktif (Live Tracking)",
        `Koordinat GPS terhubung: ${currentPos.coords.latitude.toFixed(5)}, ${currentPos.coords.longitude.toFixed(5)} (akurasi ±${Math.round(currentPos.coords.accuracy ?? 0)} m).`,
        {
          latitude: currentPos.coords.latitude,
          longitude: currentPos.coords.longitude,
        },
        progressPercent,
        true
      );

      gpsSubRef.current?.remove();
      gpsSubRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 3000,
          distanceInterval: 5,
        },
        (loc) => {
          setGpsLocation(loc);
        }
      );
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? `Gagal mengakses GPS: ${err.message}`
          : "Perangkat gagal mengambil koordinat GPS."
      );
    } finally {
      setGpsLoading(false);
    }
  };

  // Set lokasi tujuan konsumen ke GPS pengguna saat ini + hitung ulang OSRM
  const setCustomerPinToMyGps = async () => {
    setGpsError(null);
    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setGpsPermissionStatus(status);
      if (status !== Location.PermissionStatus.GRANTED) {
        setGpsError("Izin lokasi diperlukan untuk menetapkan tujuan ke GPS Anda.");
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setGpsLocation(pos);
      setUseGpsAsTruckPosition(false);
      setDestinationCoord({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      await triggerHaptic("medium");
      setSyncNotice(
        "Titik tujuan konsumen diperbarui ke koordinat GPS Anda & rute OSRM dihitung ulang."
      );
    } catch (err) {
      setGpsError(
        err instanceof Error ? err.message : "Gagal membaca lokasi GPS saat ini."
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const refreshRoute = () => {
    setLoadingRoute(true);
    fetchTrackingRouteWithPromise(originCoord, destinationCoord)
      .then((result) => applyRoute(result))
      .catch((error: unknown) => {
        setRoute(FALLBACK_ROUTE);
        setProgressIndex(0);
        setIsDriving(false);
        setRouteMessage(readableTrackingError(error));
      })
      .finally(() => setLoadingRoute(false));
  };

  // Berangkatkan Truk (Sinkron ke Supabase UPDATE status -> Dalam Pengiriman)
  const startOrToggleDelivery = async () => {
    if (isDriving) {
      setIsDriving(false);
      return;
    }

    setUseGpsAsTruckPosition(false);
    if (isDelivered) {
      setProgressIndex(0);
      recordedMilestonesRef.current.clear();
    }

    if (
      selectedOrder &&
      selectedOrder.status !== "Dalam Pengiriman" &&
      selectedOrder.status !== "Selesai"
    ) {
      const res = await updateOrderStatus(
        selectedOrder.id,
        "Dalam Pengiriman"
      );
      if (res.ok && res.data) {
        setSelectedOrder(res.data);
        setOrders((prev) =>
          prev.map((o) => (o.id === res.data!.id ? res.data! : o))
        );
      }
    }

    await cancelOrderReminder(selectedOrderId);
    await sendInstantNotification({
      title: `Armada ${selectedOrder?.truck_name || initialTruckName || "Fuso"} Berangkat`,
      body: "Pengiriman sedang menuju lokasi Anda. Ketuk untuk memantau GPS secara realtime.",
      channelId: "tracking_alerts",
      data: {
        screen: "/pemantauan",
        orderId: selectedOrderId,
        truckName: selectedOrder?.truck_name || initialTruckName || "Fuso",
        eventType: "truck_departed",
      },
    });
    await appendTimelineEvent(
      "departed",
      "Truk Berangkat dari Gudang Logistik",
      `Armada ${selectedOrder?.truck_name || initialTruckName || "Fuso"} mulai bergerak menuju tujuan konsumen.`,
      originCoord,
      Math.max(5, progressPercent)
    );
    await triggerHaptic("medium");
    setIsDriving(true);
  };

  const advanceTruckStep = () => {
    setUseGpsAsTruckPosition(false);
    setIsDriving(false);
    setProgressIndex((current) => {
      if (current >= lastIndex) return 0;
      const next = Math.min(lastIndex, current + stepSize * 2);
      if (next >= lastIndex) {
        void triggerHaptic("success");
      }
      return next;
    });
  };

  // Konfirmasi Barang Tiba & Selesai (UPDATE Supabase -> Selesai)
  const confirmArrivedAndComplete = async () => {
    setIsDriving(false);
    setUseGpsAsTruckPosition(false);
    setProgressIndex(lastIndex);
    setIsUpdatingOrder(true);
    setSyncNotice(null);

    if (selectedOrder) {
      const res = await updateOrderStatus(selectedOrder.id, "Selesai");
      if (res.ok && res.data) {
        setSelectedOrder(res.data);
        setOrders((prev) =>
          prev.map((o) => (o.id === res.data!.id ? res.data! : o))
        );
        setSyncNotice(
          `Status pesanan ${res.data.truck_name} berhasil diperbarui ke "Selesai" di Supabase!`
        );
      }
    } else {
      setSyncNotice("Pengiriman demo selesai di lokasi konsumen.");
    }

    await notifyDeliveryCompletedAndScheduleUnboxing({
      orderId: selectedOrderId,
      truckName: selectedOrder?.truck_name || initialTruckName || "Fuso",
    });
    await appendTimelineEvent(
      "confirmed-done",
      "Barang Diterima Konsumen (Selesai)",
      "Pengiriman tuntas. Silakan lakukan foto/video unboxing & upload bukti terima ke penjual.",
      destinationCoord,
      100
    );
    await triggerHaptic("success");
    setIsUpdatingOrder(false);
  };

  const selectOrderToTrack = (order: TruckOrder) => {
    setSelectedOrder(order);
    setSelectedOrderId(order.id);
    setIsDriving(false);
    setUseGpsAsTruckPosition(false);
    recordedMilestonesRef.current.clear();
    if (order.status === "Selesai") {
      setProgressIndex(lastIndex);
    } else if (order.status === "Dalam Pengiriman") {
      setProgressIndex(Math.floor(lastIndex * 0.3));
    } else {
      setProgressIndex(0);
    }
  };

  const truckName =
    selectedOrder?.truck_name || initialTruckName || "Fuso";
  const truckCapacity =
    selectedOrder?.capacity || initialCapacity || "± 8 Ton";
  const originLabel =
    selectedOrder?.origin_address ||
    initialOrigin ||
    "Gudang Logistik Pusat TrukKita, Malang";
  const destinationLabel =
    selectedOrder?.destination_address ||
    initialDestination ||
    "Lokasi Konsumen (Jl. Soekarno Hatta, Malang)";

  const orderStatusLabel: OrderStatus =
    selectedOrder?.status ??
    (isDelivered
      ? "Selesai"
      : progressPercent > 0 || isDriving
        ? "Dalam Pengiriman"
        : "Diproses");

  return {
    orders,
    selectedOrder,
    selectedOrderId,
    selectOrderToTrack,
    truckName,
    truckCapacity,
    originLabel,
    destinationLabel,
    orderStatusLabel,
    originCoord,
    destinationCoord,
    route,
    routeCoordinates,
    truckPosition,
    loadingRoute,
    routeMessage,
    progressPercent,
    remainingDistanceKm,
    currentSpeedKmh,
    etaMinutes,
    stageIndex,
    statusHeadline,
    isDriving,
    isDelivered,
    gpsEnabled,
    gpsLoading,
    gpsPermissionStatus,
    gpsLocation,
    gpsError,
    useGpsAsTruckPosition,
    timeline,
    isUpdatingOrder,
    syncNotice,
    toggleLiveGps,
    setCustomerPinToMyGps,
    refreshRoute,
    startOrToggleDelivery,
    advanceTruckStep,
    confirmArrivedAndComplete,
  };
}
