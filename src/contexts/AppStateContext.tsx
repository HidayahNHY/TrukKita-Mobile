import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { useAuth } from "./AuthContext";
import {
  fetchAdminControlMode,
  notifyAdminsOfUserActivity,
  pollAndTriggerUnreadCloudNotifications,
} from "../services/adminControlService";
import { triggerAutomatedRemotePush } from "../services/notificationService";
import {
  type DeliverySubStage,
  fetchOrderById,
  type PaymentMethod,
  type TruckOrder,
  updateOrder,
} from "../services/orderService";
import {
  calculateDistanceKm,
  CUSTOMER_DESTINATION,
  DEFAULT_PANGKALAN_COORD,
  fetchMultiLegRoute,
  TRUCK_START,
} from "../services/trackingService";
import {
  deductWalletBalance,
  fetchWalletBalance,
  fetchWalletTransactions,
  refundWalletBalance,
  topUpWalletBalance,
  type WalletTransaction,
} from "../services/walletService";
import type { MapCoordinate } from "../types/tracking";
import { triggerHaptic } from "../utils/haptics";

export type SimStageKey =
  | "waiting_driver"
  | "rejected_driver"
  | "diproses"
  | "dimuat"
  | "dikirim"
  | "menuju_alamat"
  | "arrived_waiting_admin"
  | "selesai"
  | "dibatalkan";

export interface SimTimelineItem {
  id: string;
  title: string;
  description: string;
  timestamp: string;
}

export interface OrderSimulationState {
  orderId: string;
  order: TruckOrder;
  stage: SimStageKey;
  stageLabel: DeliverySubStage;
  driverConfirmed: boolean;
  editUnlocked: boolean;
  cancelUnlocked: boolean;
  isPausedForEdit: boolean;
  pangkalanCoord: MapCoordinate;
  originCoord: MapCoordinate;
  destinationCoord: MapCoordinate;
  leg1Coords: MapCoordinate[];
  leg2Coords: MapCoordinate[];
  truckPosition: MapCoordinate;
  activeLeg: 1 | 2;
  legProgress: number; // 0..1 within current visual path
  overallProgress: number; // 0..100
  remainingDistanceKm: number;
  etaSeconds: number;
  timeline: SimTimelineItem[];
}

type AppStateContextValue = {
  adminControlEnabled: boolean;
  refreshAdminControlMode: () => Promise<boolean>;
  walletBalance: number;
  walletTransactions: WalletTransaction[];
  walletLoading: boolean;
  refreshWallet: () => Promise<void>;
  performTopUpWithPush: (amount: number) => Promise<{
    ok: boolean;
    balance: number;
    pendingAdmin?: boolean;
    error?: string;
  }>;
  performPaymentWithPush: (
    order: TruckOrder,
    method: PaymentMethod
  ) => Promise<{
    ok: boolean;
    order?: TruckOrder;
    pendingAdmin?: boolean;
    error?: string;
  }>;
  cancelOrderWithRefund: (
    order: TruckOrder
  ) => Promise<{ ok: boolean; error?: string }>;
  retryFindDriver: (orderId: string) => Promise<void>;
  simulations: Record<string, OrderSimulationState>;
  ensureOrderSimulation: (orderId: string) => Promise<OrderSimulationState | null>;
  updateDestinationPin: (
    orderId: string,
    newAddress: string,
    newCoord: MapCoordinate,
    isCurrentGpsOverride?: boolean
  ) => Promise<OrderSimulationState | null>;
  unlockEditByDriver: (orderId: string) => void;
  unlockCancelByDriver: (orderId: string) => void;
  resumeDeliveryAfterEdit: (orderId: string) => void;
};

const AppStateContext = createContext<AppStateContextValue | null>(null);

function stageKeyToLabel(stage: SimStageKey): DeliverySubStage {
  switch (stage) {
    case "rejected_driver":
      return "Ditolak Driver";
    case "diproses":
      return "Pesanan Diproses";
    case "dimuat":
      return "Dimuat";
    case "dikirim":
      return "Dikirim";
    case "menuju_alamat":
      return "Driver Menuju Alamat Anda";
    case "arrived_waiting_admin":
      return "Tiba di Lokasi Tujuan";
    case "selesai":
      return "Selesai";
    case "dibatalkan":
      return "Dibatalkan";
    default:
      return "Menunggu Konfirmasi";
  }
}

export function AppStateProvider({ children }: PropsWithChildren) {
  const auth = useAuth();
  const userId = auth.user?.id;
  const userEmail = auth.user?.email;
  const userRole = auth.role;

  const [adminControlEnabled, setAdminControlEnabled] = useState(true);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletTransactions, setWalletTransactions] = useState<
    WalletTransaction[]
  >([]);
  const [walletLoading, setWalletLoading] = useState(false);

  const [simulations, setSimulations] = useState<
    Record<string, OrderSimulationState>
  >({});

  const simsRef = useRef<Record<string, OrderSimulationState>>({});
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const runningLoopsRef = useRef<Map<string, { cancelled: boolean }>>(
    new Map()
  );

  const commitSimUpdate = useCallback(
    (
      orderId: string,
      updater: (prev: OrderSimulationState) => OrderSimulationState
    ) => {
      setSimulations((prev) => {
        const current = prev[orderId] ?? simsRef.current[orderId];
        if (!current) return prev;
        const next = updater(current);
        simsRef.current = { ...simsRef.current, [orderId]: next };
        return { ...prev, [orderId]: next };
      });
    },
    []
  );

  const refreshWallet = useCallback(async () => {
    setWalletLoading(true);
    try {
      const [bal, txs] = await Promise.all([
        fetchWalletBalance(userId),
        fetchWalletTransactions(userId),
      ]);
      setWalletBalance(bal);
      setWalletTransactions(txs);
    } finally {
      setWalletLoading(false);
    }
  }, [userId]);

  const refreshAdminControlMode = useCallback(async () => {
    const enabled = await fetchAdminControlMode();
    setAdminControlEnabled(enabled);
    return enabled;
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [bal, txs, mode] = await Promise.all([
          fetchWalletBalance(userId),
          fetchWalletTransactions(userId),
          fetchAdminControlMode(),
        ]);
        if (active) {
          setWalletBalance(bal);
          setWalletTransactions(txs);
          setAdminControlEnabled(mode);
        }
      } catch {
        // Abaikan error load awal
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  // Poller notifikasi cloud & saldo untuk sinkronisasi realtime antara HP Admin dan HP Pelanggan
  useEffect(() => {
    if (!userId) return;
    let active = true;

    const tick = async () => {
      if (!active) return;
      const fresh = await pollAndTriggerUnreadCloudNotifications({
        userId,
        role: userRole,
        seenIds: seenNotificationIdsRef.current,
      });

      if (fresh.length > 0 && active) {
        if (userRole === "customer") {
          await refreshWallet();
        }
      }

      const mode = await fetchAdminControlMode();
      if (active) setAdminControlEnabled(mode);
    };

    const timer = setInterval(() => {
      void tick();
    }, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [userId, userRole, refreshWallet]);

  // Cleanup active simulation loops on unmount or sign out
  useEffect(() => {
    const loops = runningLoopsRef.current;
    return () => {
      loops.forEach((ctrl) => {
        ctrl.cancelled = true;
      });
      loops.clear();
    };
  }, [userId]);

  // Top Up selalu otomatis mengandalkan token push notification Firebase/Expo (tanpa menunggu Admin)
  const performTopUpWithPush = useCallback(
    async (amount: number) => {
      if (!Number.isFinite(amount) || amount < 1000) {
        return {
          ok: false,
          balance: walletBalance,
          error: "Minimal nominal top up adalah Rp1.000.",
        };
      }

      const formatted = `Rp${Math.round(amount).toLocaleString("id-ID")}`;

      await triggerAutomatedRemotePush({
        title: "Top Up Saldo TrukKita Berhasil",
        body: `Top up saldo TrukKita sebesar ${formatted}`,
        channelId: "orders_docs",
        userId,
        data: {
          screen: "/topup",
          eventType: "wallet_topup",
          amount: Math.round(amount),
        },
      });

      const res = await topUpWalletBalance(Math.round(amount), userId);
      setWalletBalance(res.balance);
      setWalletTransactions((prev) => [res.transaction, ...prev]);
      await triggerHaptic("success");
      return { ok: true, pendingAdmin: false, balance: res.balance };
    },
    [walletBalance, userId]
  );

  // Pembayaran selalu otomatis via token push notification -> lalu masuk ke halaman Pesanan (menunggu Admin/Driver)
  const performPaymentWithPush = useCallback(
    async (order: TruckOrder, method: PaymentMethod) => {
      const amount = order.price;
      const formatted = `Rp${amount.toLocaleString("id-ID")}`;
      const controlled = await refreshAdminControlMode();

      if (method === "Saldo TrukKita") {
        const currentBal = await fetchWalletBalance(userId);
        if (currentBal < amount) {
          return {
            ok: false,
            error: `Saldo TrukKita tidak mencukupi (${`Rp${currentBal.toLocaleString("id-ID")}`} dari ${formatted}). Silakan Top Up terlebih dahulu.`,
          };
        }
      }

      // Kirim push notification otomatis via token terlebih dahulu
      await triggerAutomatedRemotePush({
        title: "Pembayaran Pesanan Berhasil",
        body: `Pembayaran berhasil dilakukan sebesar ${formatted}`,
        channelId: "orders_docs",
        userId,
        data: {
          screen: "/pesanan",
          orderId: order.id,
          truckName: order.truck_name,
          eventType: "payment_success",
        },
      });

      // Potong saldo jika memakai Saldo TrukKita
      if (method === "Saldo TrukKita") {
        const ded = await deductWalletBalance(
          amount,
          order.id,
          `Pembayaran sewa ${order.truck_name} (1 Unit)`,
          userId
        );
        if (!ded.ok) {
          return { ok: false, error: ded.error };
        }
        setWalletBalance(ded.balance);
        const txs = await fetchWalletTransactions(userId);
        setWalletTransactions(txs);
      }

      const upd = await updateOrder(order.id, {
        payment_method: method,
        payment_status: method === "Bayar di Tempat" ? "pending" : "paid",
        status: "Menunggu Konfirmasi",
        order_stage: "Menunggu Konfirmasi",
      });

      if (controlled) {
        await notifyAdminsOfUserActivity({
          actorUserId: userId,
          actorEmail: userEmail ?? undefined,
          orderId: order.id,
          title: `Orderan Baru Masuk: ${order.truck_name} (${formatted})`,
          body: `${userEmail || "Pelanggan"} menunggu konfirmasi driver. Ketuk untuk Terima atau Tolak Orderan.`,
          eventType: "order_awaiting_admin_confirm",
          screen: "/admin-order",
        });
      }

      await triggerHaptic("success");
      return { ok: true, pendingAdmin: controlled, order: upd.data ?? order };
    },
    [userId, userEmail, refreshAdminControlMode]
  );

  const waitPauseAwareMs = useCallback(
    async (
      orderId: string,
      totalMs: number,
      ctrl: { cancelled: boolean }
    ) => {
      let elapsed = 0;
      const step = 150;
      while (elapsed < totalMs) {
        if (ctrl.cancelled) return false;
        const sim = simsRef.current[orderId];
        if (!sim || sim.stage === "dibatalkan" || sim.stage === "selesai") {
          return false;
        }
        if (!sim.isPausedForEdit) {
          elapsed += step;
        }
        await new Promise((r) => setTimeout(r, step));
      }
      return !ctrl.cancelled;
    },
    []
  );

  const animatePathSegment = useCallback(
    async (
      orderId: string,
      leg: 1 | 2,
      startRatio: number,
      endRatio: number,
      durationMs: number,
      baseProgressPct: number,
      spanProgressPct: number,
      ctrl: { cancelled: boolean }
    ) => {
      const steps = Math.max(10, Math.round(durationMs / 250));
      const tickMs = Math.round(durationMs / steps);

      for (let i = 1; i <= steps; i += 1) {
        const ok = await waitPauseAwareMs(orderId, tickMs, ctrl);
        if (!ok) return false;

        const sim = simsRef.current[orderId];
        if (!sim) return false;
        const coords = leg === 1 ? sim.leg1Coords : sim.leg2Coords;
        if (coords.length === 0) continue;

        const ratio = startRatio + ((endRatio - startRatio) * i) / steps;
        const idx = Math.min(
          coords.length - 1,
          Math.max(0, Math.round(ratio * (coords.length - 1)))
        );
        const pos = coords[idx];
        const remDist =
          leg === 1
            ? calculateDistanceKm(pos, sim.originCoord) +
              calculateDistanceKm(sim.originCoord, sim.destinationCoord)
            : calculateDistanceKm(pos, sim.destinationCoord);

        commitSimUpdate(orderId, (prev) => ({
          ...prev,
          activeLeg: leg,
          legProgress: ratio,
          truckPosition: pos,
          overallProgress: Math.min(
            99,
            Math.round(baseProgressPct + (spanProgressPct * i) / steps)
          ),
          remainingDistanceKm: remDist,
          etaSeconds: Math.max(
            1,
            Math.round(((durationMs * (steps - i)) / steps) / 1000)
          ),
        }));
      }
      return true;
    },
    [commitSimUpdate, waitPauseAwareMs]
  );

  const runDeliveryLifecycle = useCallback(
    async (orderId: string) => {
      // Hentikan loop lama jika ada
      const existing = runningLoopsRef.current.get(orderId);
      if (existing) existing.cancelled = true;

      const ctrl = { cancelled: false };
      runningLoopsRef.current.set(orderId, ctrl);

      const currentSim = simsRef.current[orderId];
      if (
        !currentSim ||
        currentSim.stage === "selesai" ||
        currentSim.stage === "dibatalkan"
      ) {
        return;
      }

      // TAHAP 0: Menunggu konfirmasi driver (Radar Pulse) -> 5 detik
      if (simsRef.current[orderId]?.stage === "waiting_driver") {
        const okWait = await waitPauseAwareMs(orderId, 5000, ctrl);
        if (!okWait) return;

        await triggerAutomatedRemotePush({
          title: "Pesanan Dikonfirmasi Driver",
          body: "Pesanan sudah di konfirmasi oleh driver",
          channelId: "tracking_alerts",
          userId,
          data: {
            screen: "/pesanan",
            orderId,
            truckName: currentSim.order.truck_name,
            eventType: "driver_confirmed",
          },
        });
        if (ctrl.cancelled) return;

        await updateOrder(orderId, {
          status: "Diproses",
          order_stage: "Pesanan Diproses",
        });

        commitSimUpdate(orderId, (prev) => ({
          ...prev,
          driverConfirmed: true,
          stage: "diproses",
          stageLabel: "Pesanan Diproses",
          overallProgress: 10,
          etaSeconds: 21,
          order: {
            ...prev.order,
            status: "Diproses",
            order_stage: "Pesanan Diproses",
          },
          timeline: [
            {
              id: `tl-proc-${Date.now()}`,
              title: "Pesanan Diproses Driver",
              description: "Driver akan segera menuju ke tempat pengambilan barang.",
              timestamp: new Date().toISOString(),
            },
            ...prev.timeline,
          ],
        }));

        await triggerAutomatedRemotePush({
          title: "Armada Menuju Lokasi Muat",
          body: "Driver akan segera menuju ke tempat pengambilan barang",
          channelId: "tracking_alerts",
          userId,
          data: {
            screen: "/pesanan",
            orderId,
            truckName: currentSim.order.truck_name,
            eventType: "heading_to_pickup",
          },
        });
        if (ctrl.cancelled) return;
      }

      // TAHAP 1: Truk bergerak Pangkalan -> Lokasi Pengambilan Barang (~5 detik) + Jeda 1 detik -> Dimuat
      if (simsRef.current[orderId]?.stage === "diproses") {
        const movedLeg1 = await animatePathSegment(
          orderId,
          1,
          0,
          1,
          5000,
          10,
          25,
          ctrl
        );
        if (!movedLeg1) return;

        // Jeda 1 detik di tempat pengambilan barang
        const paused1s = await waitPauseAwareMs(orderId, 1000, ctrl);
        if (!paused1s) return;

        await triggerAutomatedRemotePush({
          title: "Armada Tiba di Lokasi Muat",
          body: "barang dalam proses pengangkutan",
          channelId: "tracking_alerts",
          userId,
          data: {
            screen: "/pesanan",
            orderId,
            truckName: currentSim.order.truck_name,
            eventType: "loading_cargo",
          },
        });
        if (ctrl.cancelled) return;

        await updateOrder(orderId, {
          status: "Diproses",
          order_stage: "Dimuat",
        });

        commitSimUpdate(orderId, (prev) => ({
          ...prev,
          stage: "dimuat",
          stageLabel: "Dimuat",
          activeLeg: 2,
          legProgress: 0,
          truckPosition: prev.originCoord,
          overallProgress: 40,
          etaSeconds: 16,
          order: { ...prev.order, status: "Diproses", order_stage: "Dimuat" },
          timeline: [
            {
              id: `tl-load-${Date.now()}`,
              title: "Muatan Sedang Dimuat",
              description: "Barang dalam proses pengangkutan ke kendaraan.",
              timestamp: new Date().toISOString(),
            },
            ...prev.timeline,
          ],
        }));
      }

      // TAHAP 2: Proses Muat (5 detik) -> Dikirim
      if (simsRef.current[orderId]?.stage === "dimuat") {
        const okLoad = await waitPauseAwareMs(orderId, 5000, ctrl);
        if (!okLoad) return;

        await triggerAutomatedRemotePush({
          title: "Muatan Telah Dikirim",
          body: "muatan telah dikirim, driver sedang dalam perjalanan",
          channelId: "tracking_alerts",
          userId,
          data: {
            screen: "/pesanan",
            orderId,
            truckName: currentSim.order.truck_name,
            eventType: "cargo_shipped",
          },
        });
        if (ctrl.cancelled) return;

        await updateOrder(orderId, {
          status: "Dalam Pengiriman",
          order_stage: "Dikirim",
        });

        commitSimUpdate(orderId, (prev) => ({
          ...prev,
          stage: "dikirim",
          stageLabel: "Dikirim",
          activeLeg: 2,
          overallProgress: 45,
          etaSeconds: 11,
          order: {
            ...prev.order,
            status: "Dalam Pengiriman",
            order_stage: "Dikirim",
          },
          timeline: [
            {
              id: `tl-ship-${Date.now()}`,
              title: "Muatan Dikirim",
              description: "Muatan telah dikirim, driver sedang dalam perjalanan menuju alamat Anda.",
              timestamp: new Date().toISOString(),
            },
            ...prev.timeline,
          ],
        }));
      }

      // TAHAP 3: Bergerak menuju radius ~1 km pelanggan (5 detik) + berhenti 1 detik -> Menuju Alamat Anda
      if (simsRef.current[orderId]?.stage === "dikirim") {
        const movedNearby = await animatePathSegment(
          orderId,
          2,
          0,
          0.78,
          5000,
          45,
          35,
          ctrl
        );
        if (!movedNearby) return;

        // Berhenti sejenak 1 detik pada radius ~1 km
        const pausedNearby = await waitPauseAwareMs(orderId, 1000, ctrl);
        if (!pausedNearby) return;

        await triggerAutomatedRemotePush({
          title: "Driver Sudah Dekat (Radius ~1 km)",
          body: "driver telah dekat, siap-siap menerima pesanan",
          channelId: "tracking_alerts",
          userId,
          data: {
            screen: "/pesanan",
            orderId,
            truckName: currentSim.order.truck_name,
            eventType: "driver_nearby",
          },
        });
        if (ctrl.cancelled) return;

        await updateOrder(orderId, {
          status: "Dalam Pengiriman",
          order_stage: "Driver Menuju Alamat Anda",
        });

        commitSimUpdate(orderId, (prev) => ({
          ...prev,
          stage: "menuju_alamat",
          stageLabel: "Driver Menuju Alamat Anda",
          overallProgress: 82,
          etaSeconds: 5,
          order: {
            ...prev.order,
            status: "Dalam Pengiriman",
            order_stage: "Driver Menuju Alamat Anda",
          },
          timeline: [
            {
              id: `tl-near-${Date.now()}`,
              title: "Driver Menuju Alamat Anda",
              description: "Driver telah dekat (~1 km), siap-siap menerima pesanan.",
              timestamp: new Date().toISOString(),
            },
            ...prev.timeline,
          ],
        }));
      }

      // TAHAP 4: Bergerak sisa rute menuju pelanggan (5 detik) -> Tiba & Tunggu Admin Akhiri Pesanan (atau Selesai otomatis bila mode otomatis)
      if (simsRef.current[orderId]?.stage === "menuju_alamat") {
        const movedFinal = await animatePathSegment(
          orderId,
          2,
          0.78,
          1,
          5000,
          82,
          17,
          ctrl
        );
        if (!movedFinal) return;

        const controlled = await refreshAdminControlMode();
        if (controlled) {
          await updateOrder(orderId, {
            status: "Dalam Pengiriman",
            order_stage: "Tiba di Lokasi Tujuan",
          });

          commitSimUpdate(orderId, (prev) => ({
            ...prev,
            stage: "arrived_waiting_admin",
            stageLabel: "Tiba di Lokasi Tujuan",
            activeLeg: 2,
            legProgress: 1,
            truckPosition: prev.destinationCoord,
            overallProgress: 99,
            remainingDistanceKm: 0,
            etaSeconds: 0,
            order: {
              ...prev.order,
              status: "Dalam Pengiriman",
              order_stage: "Tiba di Lokasi Tujuan",
            },
            timeline: [
              {
                id: `tl-arrived-wait-${Date.now()}`,
                title: "Armada Tiba di Titik Tujuan",
                description:
                  "Driver sudah tiba di lokasi Anda. Menunggu Admin/Driver mengakhiri pesanan.",
                timestamp: new Date().toISOString(),
              },
              ...prev.timeline,
            ],
          }));

          await notifyAdminsOfUserActivity({
            actorUserId: userId,
            actorEmail: userEmail ?? undefined,
            orderId,
            title: `Armada Tiba: Siap Akhiri Pesanan`,
            body: `Driver untuk ${currentSim.order.truck_name} sudah tiba di titik pelanggan. Tekan "Akhiri Pesanan" untuk menyelesaikan.`,
            eventType: "driver_arrived_awaiting_finish",
            screen: "/admin-order",
          });

          // Tunggu konfirmasi "Akhiri Pesanan" dari Admin di /admin-order
          while (!ctrl.cancelled) {
            await new Promise((r) => setTimeout(r, 1800));
            if (ctrl.cancelled) break;
            try {
              const latest = await fetchOrderById(orderId);
              if (!latest || ctrl.cancelled) continue;
              if (latest.status === "Selesai" || latest.order_stage === "Selesai") {
                await triggerHaptic("success");
                commitSimUpdate(orderId, (prev) => ({
                  ...prev,
                  stage: "selesai",
                  stageLabel: "Selesai",
                  activeLeg: 2,
                  legProgress: 1,
                  truckPosition: prev.destinationCoord,
                  overallProgress: 100,
                  remainingDistanceKm: 0,
                  etaSeconds: 0,
                  order: latest,
                  timeline: [
                    {
                      id: `tl-done-${Date.now()}`,
                      title: "Pesanan Tiba & Selesai",
                      description:
                        "Pesanan Anda telah sampai di tujuan dan siap bongkar muat.",
                      timestamp: new Date().toISOString(),
                    },
                    ...prev.timeline,
                  ],
                }));
                break;
              }
              if (latest.status === "Dibatalkan") {
                commitSimUpdate(orderId, (prev) => ({
                  ...prev,
                  stage: "dibatalkan",
                  stageLabel: "Dibatalkan",
                  order: latest,
                }));
                break;
              }
            } catch {
              // Abaikan error polling sementara
            }
          }
        } else {
          await triggerAutomatedRemotePush({
            title: "Pesanan Telah Sampai!",
            body: "pesanan anda telah sampai, siap bongkar muat",
            channelId: "tracking_alerts",
            userId,
            data: {
              screen: "/pesanan",
              orderId,
              truckName: currentSim.order.truck_name,
              eventType: "order_arrived",
            },
          });
          if (ctrl.cancelled) return;

          await updateOrder(orderId, {
            status: "Selesai",
            order_stage: "Selesai",
          });

          await triggerHaptic("success");

          commitSimUpdate(orderId, (prev) => ({
            ...prev,
            stage: "selesai",
            stageLabel: "Selesai",
            activeLeg: 2,
            legProgress: 1,
            truckPosition: prev.destinationCoord,
            overallProgress: 100,
            remainingDistanceKm: 0,
            etaSeconds: 0,
            order: { ...prev.order, status: "Selesai", order_stage: "Selesai" },
            timeline: [
              {
                id: `tl-done-${Date.now()}`,
                title: "Pesanan Tiba & Selesai",
                description:
                  "Pesanan Anda telah sampai di tujuan dan siap bongkar muat.",
                timestamp: new Date().toISOString(),
              },
              ...prev.timeline,
            ],
          }));
        }
      }

      runningLoopsRef.current.delete(orderId);
    },
    [
      animatePathSegment,
      commitSimUpdate,
      refreshAdminControlMode,
      userEmail,
      userId,
      waitPauseAwareMs,
    ]
  );

  /**
   * Menunggu Admin menekan "Terima Orderan" atau "Tolak Orderan" di /admin-order.
   * Jika Admin menerima -> siklus perjalanan otomatis 5 detik berjalan sampai Tiba di Tujuan,
   * lalu berhenti menunggu Admin menekan "Akhiri Pesanan".
   * Jika Admin menolak -> user melihat "Tidak Menemukan Driver" + tombol Cari Driver / Batalkan.
   */
  const startAdminControlledOrderSync = useCallback(
    async (orderId: string) => {
      const existing = runningLoopsRef.current.get(orderId);
      if (existing) existing.cancelled = true;

      const ctrl = { cancelled: false };
      runningLoopsRef.current.set(orderId, ctrl);

      const mapRemoteStage = (ord: TruckOrder): SimStageKey => {
        if (ord.status === "Dibatalkan" || ord.order_stage === "Dibatalkan") {
          return "dibatalkan";
        }
        if (ord.status === "Selesai" || ord.order_stage === "Selesai") {
          return "selesai";
        }
        if (ord.order_stage === "Ditolak Driver") {
          return "rejected_driver";
        }
        if (ord.order_stage === "Tiba di Lokasi Tujuan") {
          return "arrived_waiting_admin";
        }
        if (ord.order_stage === "Driver Menuju Alamat Anda") {
          return "menuju_alamat";
        }
        if (ord.order_stage === "Dikirim" || ord.status === "Dalam Pengiriman") {
          return "dikirim";
        }
        if (ord.order_stage === "Dimuat") {
          return "dimuat";
        }
        if (
          ord.order_stage === "Pesanan Diproses" ||
          ord.status === "Diproses"
        ) {
          return "diproses";
        }
        return "waiting_driver";
      };

      while (!ctrl.cancelled) {
        await new Promise((r) => setTimeout(r, 1500));
        if (ctrl.cancelled) break;

        try {
          const remote = await fetchOrderById(orderId);
          if (!remote || ctrl.cancelled) continue;

          const curSim = simsRef.current[orderId];
          if (!curSim) continue;

          const nextStage = mapRemoteStage(remote);
          if (nextStage === curSim.stage) {
            continue;
          }

          if (nextStage === "dibatalkan") {
            commitSimUpdate(orderId, (prev) => ({
              ...prev,
              stage: "dibatalkan",
              stageLabel: "Dibatalkan",
              order: remote,
              timeline: [
                {
                  id: `tl-adm-cancel-${Date.now()}`,
                  title: "Pesanan Dibatalkan",
                  description:
                    "Pesanan dibatalkan & dana dikembalikan bila sudah dibayar.",
                  timestamp: new Date().toISOString(),
                },
                ...prev.timeline,
              ],
            }));
            await refreshWallet();
            break;
          }

          if (nextStage === "rejected_driver") {
            commitSimUpdate(orderId, (prev) => ({
              ...prev,
              driverConfirmed: false,
              stage: "rejected_driver",
              stageLabel: "Ditolak Driver",
              order: remote,
              timeline: [
                {
                  id: `tl-adm-reject-${Date.now()}`,
                  title: "Tidak Menemukan Driver",
                  description:
                    "Driver menolak / belum tersedia. Tekan Cari Driver untuk mencoba lagi atau Batalkan Pesanan.",
                  timestamp: new Date().toISOString(),
                },
                ...prev.timeline,
              ],
            }));
            continue;
          }

          if (nextStage === "selesai") {
            await triggerHaptic("success");
            commitSimUpdate(orderId, (prev) => ({
              ...prev,
              driverConfirmed: true,
              stage: "selesai",
              stageLabel: "Selesai",
              activeLeg: 2,
              legProgress: 1,
              truckPosition: prev.destinationCoord,
              overallProgress: 100,
              remainingDistanceKm: 0,
              etaSeconds: 0,
              order: remote,
              timeline: [
                {
                  id: `tl-adm-done-${Date.now()}`,
                  title: "Pesanan Telah Sampai!",
                  description:
                    "Pesanan Anda telah sampai dan siap bongkar muat.",
                  timestamp: new Date().toISOString(),
                },
                ...prev.timeline,
              ],
            }));
            break;
          }

          // Begitu Admin menekan "Terima Orderan" -> driverConfirmed = true & langsung jalankan siklus perjalanan otomatis
          commitSimUpdate(orderId, (prev) => ({
            ...prev,
            driverConfirmed: true,
            stage: nextStage,
            stageLabel: stageKeyToLabel(nextStage),
            overallProgress: nextStage === "diproses" ? 10 : prev.overallProgress,
            order: remote,
            timeline: [
              {
                id: `tl-adm-accept-${Date.now()}`,
                title: "Pesanan Dikonfirmasi Driver",
                description: `${remote.driver_name || "Budi Santoso"} (${remote.driver_plate || "N 8421 AB"}) menerima pesanan Anda dan segera menuju lokasi muat.`,
                timestamp: new Date().toISOString(),
              },
              ...prev.timeline,
            ],
          }));

          // Serahkan ke runDeliveryLifecycle untuk animasi perjalanan & notifikasi tiap tahap
          runningLoopsRef.current.delete(orderId);
          void runDeliveryLifecycle(orderId);
          return;
        } catch {
          // Abaikan error polling sementara
        }
      }

      runningLoopsRef.current.delete(orderId);
    },
    [commitSimUpdate, refreshWallet, runDeliveryLifecycle]
  );

  const retryFindDriver = useCallback(
    async (orderId: string) => {
      const sim = simsRef.current[orderId];
      if (!sim) return;

      await updateOrder(orderId, {
        status: "Menunggu Konfirmasi",
        order_stage: "Menunggu Konfirmasi",
      });

      commitSimUpdate(orderId, (prev) => ({
        ...prev,
        driverConfirmed: false,
        stage: "waiting_driver",
        stageLabel: "Menunggu Konfirmasi",
        overallProgress: 0,
        order: {
          ...prev.order,
          status: "Menunggu Konfirmasi",
          order_stage: "Menunggu Konfirmasi",
        },
        timeline: [
          {
            id: `tl-retry-${Date.now()}`,
            title: "Mencari Driver Kembali",
            description:
              "Permintaan konfirmasi baru telah dikirim ke pangkalan & Admin.",
            timestamp: new Date().toISOString(),
          },
          ...prev.timeline,
        ],
      }));

      await notifyAdminsOfUserActivity({
        actorUserId: userId,
        actorEmail: userEmail ?? undefined,
        orderId,
        title: `Pencarian Driver Ulang: ${sim.order.truck_name}`,
        body: `${userEmail || "Pelanggan"} menekan Cari Driver kembali. Ketuk untuk Terima atau Tolak Orderan.`,
        eventType: "order_awaiting_admin_confirm",
        screen: "/admin-order",
      });

      void startAdminControlledOrderSync(orderId);
    },
    [commitSimUpdate, startAdminControlledOrderSync, userEmail, userId]
  );

  const ensureOrderSimulation = useCallback(
    async (orderId: string): Promise<OrderSimulationState | null> => {
      if (simsRef.current[orderId]) {
        return simsRef.current[orderId];
      }

      const order = await fetchOrderById(orderId);
      if (!order) return null;

      const pangkalanCoord: MapCoordinate =
        order.pangkalan_lat != null && order.pangkalan_lng != null
          ? { latitude: order.pangkalan_lat, longitude: order.pangkalan_lng }
          : DEFAULT_PANGKALAN_COORD;

      const originCoord: MapCoordinate =
        order.origin_lat != null && order.origin_lng != null
          ? { latitude: order.origin_lat, longitude: order.origin_lng }
          : TRUCK_START;

      const destinationCoord: MapCoordinate =
        order.destination_lat != null && order.destination_lng != null
          ? { latitude: order.destination_lat, longitude: order.destination_lng }
          : CUSTOMER_DESTINATION;

      const { leg1, leg2 } = await fetchMultiLegRoute(
        pangkalanCoord,
        originCoord,
        destinationCoord
      );

      let initialStage: SimStageKey = "waiting_driver";
      let initialConfirmed = false;
      let initialProgress = 0;
      let initialPos = pangkalanCoord;

      if (order.status === "Selesai") {
        initialStage = "selesai";
        initialConfirmed = true;
        initialProgress = 100;
        initialPos = destinationCoord;
      } else if (order.status === "Dibatalkan") {
        initialStage = "dibatalkan";
      } else if (order.order_stage === "Ditolak Driver") {
        initialStage = "rejected_driver";
      } else if (order.order_stage === "Tiba di Lokasi Tujuan") {
        initialStage = "arrived_waiting_admin";
        initialConfirmed = true;
        initialProgress = 99;
        initialPos = destinationCoord;
      } else if (order.status === "Dalam Pengiriman") {
        initialStage =
          order.order_stage === "Driver Menuju Alamat Anda"
            ? "menuju_alamat"
            : "dikirim";
        initialConfirmed = true;
        initialProgress = initialStage === "menuju_alamat" ? 82 : 45;
        initialPos = originCoord;
      } else if (order.status === "Diproses") {
        initialStage =
          order.order_stage === "Dimuat" ? "dimuat" : "diproses";
        initialConfirmed = true;
        initialProgress = initialStage === "dimuat" ? 40 : 10;
        initialPos = initialStage === "dimuat" ? originCoord : pangkalanCoord;
      }

      const sim: OrderSimulationState = {
        orderId: order.id,
        order,
        stage: initialStage,
        stageLabel: stageKeyToLabel(initialStage),
        driverConfirmed: initialConfirmed,
        editUnlocked: false,
        cancelUnlocked: false,
        isPausedForEdit: false,
        pangkalanCoord,
        originCoord,
        destinationCoord,
        leg1Coords: leg1.coordinates,
        leg2Coords: leg2.coordinates,
        truckPosition: initialPos,
        activeLeg: initialProgress >= 40 ? 2 : 1,
        legProgress: initialProgress === 100 ? 1 : 0,
        overallProgress: initialProgress,
        remainingDistanceKm:
          initialStage === "selesai"
            ? 0
            : calculateDistanceKm(initialPos, destinationCoord),
        etaSeconds: initialStage === "selesai" ? 0 : 25,
        timeline: [
          {
            id: `tl-init-${order.id}`,
            title: "Pesanan Dibuat & Terbayar",
            description:
              initialConfirmed
                ? "Driver telah mengonfirmasi pesanan dari pangkalan."
                : "Mencari & menunggu konfirmasi driver dari pangkalan armada.",
            timestamp: order.created_at,
          },
        ],
      };

      simsRef.current = { ...simsRef.current, [order.id]: sim };
      setSimulations((prev) => ({ ...prev, [order.id]: sim }));

      if (initialStage !== "selesai" && initialStage !== "dibatalkan") {
        const controlled = await refreshAdminControlMode();
        if (
          controlled &&
          (initialStage === "waiting_driver" ||
            initialStage === "rejected_driver")
        ) {
          void startAdminControlledOrderSync(order.id);
        } else {
          void runDeliveryLifecycle(order.id);
        }
      }

      return sim;
    },
    [
      refreshAdminControlMode,
      runDeliveryLifecycle,
      startAdminControlledOrderSync,
    ]
  );

  const updateDestinationPin = useCallback(
    async (
      orderId: string,
      newAddress: string,
      newCoord: MapCoordinate,
      _isCurrentGpsOverride = false
    ): Promise<OrderSimulationState | null> => {
      const sim = simsRef.current[orderId];
      if (!sim) return null;

      const upd = await updateOrder(orderId, {
        destination_address: newAddress.trim(),
        destination_lat: newCoord.latitude,
        destination_lng: newCoord.longitude,
      });

      const { leg1, leg2 } = await fetchMultiLegRoute(
        sim.pangkalanCoord,
        sim.originCoord,
        newCoord
      );

      commitSimUpdate(orderId, (prev) => ({
        ...prev,
        order: upd.data ?? {
          ...prev.order,
          destination_address: newAddress.trim(),
          destination_lat: newCoord.latitude,
          destination_lng: newCoord.longitude,
        },
        destinationCoord: newCoord,
        leg1Coords: leg1.coordinates,
        leg2Coords: leg2.coordinates,
        remainingDistanceKm: calculateDistanceKm(prev.truckPosition, newCoord),
        timeline: [
          {
            id: `tl-edit-${Date.now()}`,
            title: "Alamat Tujuan Diperbarui",
            description: `Tujuan diubah menjadi: ${newAddress.trim()}`,
            timestamp: new Date().toISOString(),
          },
          ...prev.timeline,
        ],
      }));

      return simsRef.current[orderId] ?? null;
    },
    [commitSimUpdate]
  );

  const unlockEditByDriver = useCallback(
    (orderId: string) => {
      commitSimUpdate(orderId, (prev) => ({
        ...prev,
        editUnlocked: true,
        isPausedForEdit: true,
        timeline: [
          {
            id: `tl-unlock-edit-${Date.now()}`,
            title: "Izin Edit Alamat Diberikan Driver",
            description:
              "Pengiriman ditunda sementara hingga Anda menyelesaikan perubahan alamat.",
            timestamp: new Date().toISOString(),
          },
          ...prev.timeline,
        ],
      }));
    },
    [commitSimUpdate]
  );

  const unlockCancelByDriver = useCallback(
    (orderId: string) => {
      commitSimUpdate(orderId, (prev) => ({
        ...prev,
        cancelUnlocked: true,
        timeline: [
          {
            id: `tl-unlock-cancel-${Date.now()}`,
            title: "Izin Pembatalan Disetujui Driver",
            description: "Driver mengizinkan pembatalan pesanan ini.",
            timestamp: new Date().toISOString(),
          },
          ...prev.timeline,
        ],
      }));
    },
    [commitSimUpdate]
  );

  const resumeDeliveryAfterEdit = useCallback(
    (orderId: string) => {
      commitSimUpdate(orderId, (prev) => ({
        ...prev,
        editUnlocked: false,
        cancelUnlocked: false,
        isPausedForEdit: false,
        timeline: [
          {
            id: `tl-resume-${Date.now()}`,
            title: "Pengiriman Dilanjutkan",
            description:
              "Perubahan alamat selesai dikonfirmasi ke driver. Pengiriman berjalan kembali.",
            timestamp: new Date().toISOString(),
          },
          ...prev.timeline,
        ],
      }));
    },
    [commitSimUpdate]
  );

  const cancelOrderWithRefund = useCallback(
    async (order: TruckOrder) => {
      const ctrl = runningLoopsRef.current.get(order.id);
      if (ctrl) ctrl.cancelled = true;
      runningLoopsRef.current.delete(order.id);

      const wasPaid =
        order.payment_status === "paid" ||
        (order.payment_method !== "Bayar di Tempat" &&
          order.status !== "Dibatalkan");

      const res = await updateOrder(order.id, {
        status: "Dibatalkan",
        order_stage: "Dibatalkan",
        payment_status: wasPaid ? "refunded" : order.payment_status,
      });

      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      if (simsRef.current[order.id]) {
        commitSimUpdate(order.id, (prev) => ({
          ...prev,
          stage: "dibatalkan",
          stageLabel: "Dibatalkan",
          editUnlocked: false,
          cancelUnlocked: false,
          isPausedForEdit: false,
          order: res.data ?? { ...prev.order, status: "Dibatalkan" },
        }));
      }

      await triggerAutomatedRemotePush({
        title: "Pesanan Dibatalkan",
        body: "pesanan telah di batalkan",
        channelId: "orders_docs",
        userId,
        data: {
          screen: "/riwayat",
          orderId: order.id,
          truckName: order.truck_name,
          eventType: "order_cancelled",
        },
      });

      if (wasPaid) {
        const refundAmount = order.total_price || order.price;
        const formatted = `Rp${refundAmount.toLocaleString("id-ID")}`;
        const refundRes = await refundWalletBalance(
          refundAmount,
          order.id,
          `Pengembalian dana pembatalan ${order.truck_name}`,
          userId
        );
        setWalletBalance(refundRes.balance);
        setWalletTransactions((prev) => [refundRes.transaction, ...prev]);

        await triggerAutomatedRemotePush({
          title: "Pengembalian Dana Otomatis",
          body: `dana telah di kembalikan sebesar ${formatted}`,
          channelId: "orders_docs",
          userId,
          data: {
            screen: "/riwayat",
            orderId: order.id,
            eventType: "order_refunded",
          },
        });
      }

      await triggerHaptic("warning");
      return { ok: true };
    },
    [commitSimUpdate, userId]
  );

  return (
    <AppStateContext.Provider
      value={{
        adminControlEnabled,
        refreshAdminControlMode,
        walletBalance,
        walletTransactions,
        walletLoading,
        refreshWallet,
        performTopUpWithPush,
        performPaymentWithPush,
        cancelOrderWithRefund,
        retryFindDriver,
        simulations,
        ensureOrderSimulation,
        updateDestinationPin,
        unlockEditByDriver,
        unlockCancelByDriver,
        resumeDeliveryAfterEdit,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState harus digunakan di dalam AppStateProvider.");
  }
  return ctx;
}
