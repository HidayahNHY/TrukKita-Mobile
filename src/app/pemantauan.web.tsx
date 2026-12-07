import { useLocalSearchParams } from "expo-router";
import { createElement, useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { LiveTrackingPanel } from "@/components/LiveTrackingPanel";
import { useTruckTracking } from "@/hooks/useTruckTracking";

function getParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

const LEAFLET_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: system-ui, sans-serif; }
    .truck-pin {
      background: #ffffff;
      border: 3px solid #c62828;
      border-radius: 50%;
      width: 38px;
      height: 38px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      box-shadow: 0 3px 10px rgba(0,0,0,0.3);
    }
    .pin-badge {
      background: #1e293b;
      color: #fff;
      padding: 4px 8px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
      box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    }
    .pin-dest { background: #16a34a; }
    .pin-orig { background: #2563eb; }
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

    let routeLine = null;
    let passedLine = null;
    let originMarker = null;
    let destMarker = null;
    let truckMarker = null;
    let fittedOnce = false;

    function updateMap(payload) {
      if (!payload || !payload.route || payload.route.length < 2) return;
      const latLngs = payload.route.map(c => [c.latitude, c.longitude]);
      const splitIdx = Math.max(1, Math.min(latLngs.length - 1, Math.round((payload.progressPercent / 100) * (latLngs.length - 1))));

      if (routeLine) map.removeLayer(routeLine);
      if (passedLine) map.removeLayer(passedLine);

      passedLine = L.polyline(latLngs.slice(0, splitIdx + 1), { color: '#16A34A', weight: 5 }).addTo(map);
      routeLine = L.polyline(latLngs.slice(splitIdx), { color: '#C62828', weight: 5, dashArray: '8, 6' }).addTo(map);

      const origPos = [payload.origin.latitude, payload.origin.longitude];
      const destPos = [payload.destination.latitude, payload.destination.longitude];
      const truckPos = [payload.truck.latitude, payload.truck.longitude];

      if (!originMarker) {
        originMarker = L.marker(origPos, {
          icon: L.divIcon({ className: '', html: '<div class="pin-badge pin-orig">🏭 Gudang</div>', iconSize: [75, 24], iconAnchor: [37, 12] })
        }).addTo(map);
      } else {
        originMarker.setLatLng(origPos);
      }

      if (!destMarker) {
        destMarker = L.marker(destPos, {
          icon: L.divIcon({ className: '', html: '<div class="pin-badge pin-dest">🏁 Konsumen</div>', iconSize: [86, 24], iconAnchor: [43, 12] })
        }).addTo(map);
      } else {
        destMarker.setLatLng(destPos);
      }

      if (!truckMarker) {
        truckMarker = L.marker(truckPos, {
          zIndexOffset: 1000,
          icon: L.divIcon({ className: '', html: '<div class="truck-pin">🚚</div>', iconSize: [38, 38], iconAnchor: [19, 19] })
        }).addTo(map);
      } else {
        truckMarker.setLatLng(truckPos);
      }
      truckMarker.bindTooltip(payload.truckLabel || 'Truk', { direction: 'top' });

      if (!fittedOnce || payload.refit) {
        map.fitBounds(L.latLngBounds(latLngs).pad(0.18));
        fittedOnce = true;
      }
    }

    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'TRUKKITA_MAP_UPDATE') {
        updateMap(event.data.payload);
      }
    });
  </script>
</body>
</html>`;

export default function PemantauanWebScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    name?: string | string[];
    truckName?: string | string[];
    capacity?: string | string[];
    origin?: string | string[];
    destination?: string | string[];
  }>();

  const tracking = useTruckTracking({
    initialOrderId: getParam(params.orderId),
    initialTruckName: getParam(params.truckName) || getParam(params.name),
    initialCapacity: getParam(params.capacity),
    initialOrigin: getParam(params.origin),
    initialDestination: getParam(params.destination),
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const prevDestRef = useRef<string>("");

  const payload = useMemo(
    () => ({
      route: tracking.routeCoordinates,
      origin: tracking.originCoord,
      destination: tracking.destinationCoord,
      truck: tracking.truckPosition,
      progressPercent: tracking.progressPercent,
      truckLabel: `🚚 ${tracking.truckName} (${tracking.progressPercent}%)`,
      refit: false,
    }),
    [
      tracking.routeCoordinates,
      tracking.originCoord,
      tracking.destinationCoord,
      tracking.truckPosition,
      tracking.progressPercent,
      tracking.truckName,
    ]
  );

  useEffect(() => {
    const destKey = `${tracking.destinationCoord.latitude},${tracking.destinationCoord.longitude}`;
    const shouldRefit = prevDestRef.current !== destKey;
    prevDestRef.current = destKey;
    iframeRef.current?.contentWindow?.postMessage(
      { type: "TRUKKITA_MAP_UPDATE", payload: { ...payload, refit: shouldRefit } },
      "*"
    );
  }, [
    payload,
    tracking.destinationCoord.latitude,
    tracking.destinationCoord.longitude,
  ]);

  const mapSlot = (
    <View style={styles.webMapBox}>
      {createElement("iframe", {
        ref: iframeRef,
        title: "Peta GPS Realtime TrukKita",
        srcDoc: LEAFLET_HTML,
        onLoad: () => {
          iframeRef.current?.contentWindow?.postMessage(
            { type: "TRUKKITA_MAP_UPDATE", payload: { ...payload, refit: true } },
            "*"
          );
        },
        style: {
          width: "100%",
          height: "360px",
          border: "none",
          display: "block",
        },
      })}
    </View>
  );

  return <LiveTrackingPanel tracking={tracking} mapSlot={mapSlot} />;
}

const styles = StyleSheet.create({
  webMapBox: {
    width: "100%",
    height: 360,
    backgroundColor: "#E2E8F0",
  },
});
