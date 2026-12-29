import Constants, { ExecutionEnvironment } from "expo-constants";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { LiveTrackingPanel } from "@/components/LiveTrackingPanel";
import { OsmFallbackMap } from "@/components/OsmFallbackMap";
import { useTruckTracking } from "@/hooks/useTruckTracking";

const INITIAL_REGION: Region = {
  latitude: -7.9675,
  longitude: 112.6227,
  latitudeDelta: 0.065,
  longitudeDelta: 0.065,
};

function getParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default function PemantauanScreen() {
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

  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);

  // Android Development Build / APK tanpa Google Maps API Key akan crash bila merender MapView.
  // Expo Go menyediakan key bawaan, dan iOS memakai Apple Maps secara default.
  const isExpoGo =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const hasAndroidGoogleMapsKey = Boolean(
    Constants.expoConfig?.android?.config?.googleMaps?.apiKey
  );
  const useNativeGoogleMap =
    Platform.OS === "ios" || isExpoGo || hasAndroidGoogleMapsKey;

  // Hitung jalur sudah dilewati vs jalur tersisa
  const { passedPath, remainingPath } = useMemo(() => {
    const coords = tracking.routeCoordinates;
    if (coords.length < 2) {
      return { passedPath: coords, remainingPath: coords };
    }
    const splitIdx = Math.max(
      1,
      Math.min(
        coords.length - 1,
        Math.round((tracking.progressPercent / 100) * (coords.length - 1))
      )
    );
    return {
      passedPath: coords.slice(0, splitIdx + 1),
      remainingPath: coords.slice(splitIdx),
    };
  }, [tracking.routeCoordinates, tracking.progressPercent]);

  useEffect(() => {
    if (useNativeGoogleMap && mapReady && tracking.routeCoordinates.length > 1) {
      mapRef.current?.fitToCoordinates(tracking.routeCoordinates, {
        edgePadding: { top: 45, right: 42, bottom: 45, left: 42 },
        animated: true,
      });
    }
  }, [useNativeGoogleMap, mapReady, tracking.routeCoordinates]);

  const mapSlot = useNativeGoogleMap ? (
    <MapView
      ref={mapRef}
      style={styles.map}
      initialRegion={INITIAL_REGION}
      onMapReady={() => setMapReady(true)}
      mapType="standard"
      showsCompass
      showsScale
      showsUserLocation={tracking.gpsEnabled}
    >
      {passedPath.length >= 2 && (
        <Polyline
          coordinates={passedPath}
          strokeColor="#16A34A"
          strokeWidth={5}
          lineCap="round"
          lineJoin="round"
        />
      )}

      {remainingPath.length >= 2 && (
        <Polyline
          coordinates={remainingPath}
          strokeColor="#C62828"
          strokeWidth={5}
          lineCap="round"
          lineJoin="round"
        />
      )}

      <Marker
        coordinate={tracking.originCoord}
        title="Gudang Asal"
        description={tracking.originLabel}
        pinColor="#2563EB"
      />

      <Marker
        coordinate={tracking.destinationCoord}
        title="Lokasi Konsumen"
        description={tracking.destinationLabel}
        pinColor="#16A34A"
      />

      <Marker
        coordinate={tracking.truckPosition}
        title={`Truk ${tracking.truckName}`}
        description={`${tracking.statusHeadline} (${tracking.progressPercent}%)`}
        anchor={{ x: 0.5, y: 0.5 }}
        zIndex={10}
      >
        <View style={styles.truckMarker}>
          <Text style={styles.truckMarkerText}>🚚</Text>
        </View>
      </Marker>
    </MapView>
  ) : (
    <OsmFallbackMap
      routeCoordinates={tracking.routeCoordinates}
      originCoord={tracking.originCoord}
      destinationCoord={tracking.destinationCoord}
      truckPosition={tracking.truckPosition}
      truckName={tracking.truckName}
      progressPercent={tracking.progressPercent}
    />
  );

  return <LiveTrackingPanel tracking={tracking} mapSlot={mapSlot} />;
}

const styles = StyleSheet.create({
  map: { width: "100%", height: 340 },
  truckMarker: {
    backgroundColor: "#FFFFFF",
    borderColor: "#C62828",
    borderWidth: 2.5,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  truckMarkerText: { fontSize: 24 },
});
