import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session, User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";

import {
  acceptAdminApprovalByEmail,
  type AccountApprovalStatus,
  checkAccountStatusByEmail,
  notifyAdminsOfUserActivity,
} from "../services/adminControlService";
import {
  getCachedPushToken,
  registerForPushNotificationsAsync,
} from "../services/notificationService";
import { supabase } from "../services/supabase";

export type UserRole = "customer" | "admin";

const PENDING_SIGNUP_EMAIL_KEY = "@trukkita_pending_signup_email_v1";

type AuthContextValue = {
  isConfigured: boolean;
  isLoading: boolean;
  isRecoveryMode: boolean;
  initializationError: string | null;
  session: Session | null;
  user: User | null;
  role: UserRole;
  accountStatus: AccountApprovalStatus;
  pendingApprovalEmail: string | null;
  refreshPendingAccountStatus: (email?: string) => Promise<AccountApprovalStatus>;
  acceptAccountApproval: (email: string) => Promise<boolean>;
  clearPendingApproval: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
  ) => Promise<{ pendingAdmin: boolean; email: string }>;
  requestPasswordReset: (email: string) => Promise<void>;
  verifyRecoveryToken: (email: string, token: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  cancelRecoveryMode: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Terjadi kesalahan autentikasi. Silakan coba lagi.";
}

function extractAuthParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const queryStart = url.indexOf("?");
  const hashStart = url.indexOf("#");

  const collect = (rawSegment: string) => {
    for (const pair of rawSegment.split("&")) {
      if (!pair) continue;
      const eqIdx = pair.indexOf("=");
      if (eqIdx === -1) continue;
      const key = decodeURIComponent(pair.slice(0, eqIdx));
      const val = decodeURIComponent(pair.slice(eqIdx + 1));
      if (key) params[key] = val;
    }
  };

  if (queryStart !== -1) {
    const queryEnd = hashStart !== -1 && hashStart > queryStart ? hashStart : url.length;
    collect(url.slice(queryStart + 1, queryEnd));
  }
  if (hashStart !== -1) {
    collect(url.slice(hashStart + 1));
  }
  return params;
}

function resolveRoleFromUser(user: User | null | undefined): UserRole {
  if (!user) return "customer";
  // Hanya membaca app_metadata atau email Admin khusus yang terdaftar eksklusif di Supabase Auth
  const appRole = user.app_metadata?.role;
  if (appRole === "admin") return "admin";
  if (user.email?.toLowerCase() === "operator.trukkita@gmail.com") {
    return "admin";
  }
  return "customer";
}

async function syncUserProfile(
  user: User | null | undefined,
  options?: { fullName?: string; passwordUpdated?: boolean },
): Promise<{ role: UserRole; accountStatus: AccountApprovalStatus }> {
  if (!user) return { role: "customer", accountStatus: "active" };
  const fallbackRole = resolveRoleFromUser(user);
  if (!supabase || !user.id || !user.email) {
    return { role: fallbackRole, accountStatus: "active" };
  }

  const fullNameFromMeta =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : undefined;

  try {
    let existing: { role?: string; account_status?: string } | null = null;

    const resFull = await supabase
      .from("profiles")
      .select("role, account_status")
      .eq("id", user.id)
      .maybeSingle();

    if (!resFull.error) {
      existing = resFull.data;
    } else {
      // Fallback bila kolom account_status belum ditambahkan di SQL Editor
      const resBasic = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (!resBasic.error) {
        existing = resBasic.data;
      }
    }

    if (existing) {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (options?.fullName) updates.full_name = options.fullName;
      if (options?.passwordUpdated) {
        updates.password_updated_at = new Date().toISOString();
      }
      await supabase.from("profiles").update(updates).eq("id", user.id);

      const resolvedRole: UserRole =
        existing.role === "admin" || fallbackRole === "admin"
          ? "admin"
          : "customer";
      const resolvedStatus: AccountApprovalStatus =
        resolvedRole === "admin"
          ? "active"
          : ((existing.account_status as AccountApprovalStatus) || "active");
      return { role: resolvedRole, accountStatus: resolvedStatus };
    }

    // Jika baris profil belum ada -> buat dengan role sesuai akun
    await supabase.from("profiles").upsert(
      {
        id: user.id,
        email: user.email,
        full_name:
          options?.fullName ??
          fullNameFromMeta ??
          (fallbackRole === "admin" ? "Admin Operator TrukKita" : null),
        role: fallbackRole,
        account_status: "active",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  } catch {
    // Abaikan jika tabel profiles belum dideploy di Supabase SQL Editor
  }
  return { role: fallbackRole, accountStatus: "active" };
}

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>("customer");
  const [accountStatus, setAccountStatus] =
    useState<AccountApprovalStatus>("active");
  const [pendingApprovalEmail, setPendingApprovalEmail] = useState<
    string | null
  >(null);
  const [isLoading, setIsLoading] = useState(supabase !== null);
  const [isRecoveryMode, setIsRecoveryMode] = useState(() => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const hashAndQuery = `${window.location.search}${window.location.hash}`;
      return hashAndQuery.includes("type=recovery");
    }
    return false;
  });
  const [initializationError, setInitializationError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    void AsyncStorage.getItem(PENDING_SIGNUP_EMAIL_KEY).then((savedEmail) => {
      if (savedEmail) {
        setPendingApprovalEmail(savedEmail);
        void checkAccountStatusByEmail(savedEmail).then((info) => {
          if (info?.account_status) {
            setAccountStatus(info.account_status);
          }
        });
      }
    });
  }, []);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let isMounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      setSession(nextSession);
      setInitializationError(null);
      setIsLoading(false);

      if (event === "PASSWORD_RECOVERY") {
        setIsRecoveryMode(true);
      } else if (event === "SIGNED_OUT") {
        setIsRecoveryMode(false);
        setRole("customer");
      } else if (nextSession?.user) {
        setRole(resolveRoleFromUser(nextSession.user));
        if (event === "SIGNED_IN") {
          void syncUserProfile(nextSession.user).then((res) => {
            if (!isMounted) return;
            setRole(res.role);
            setAccountStatus(res.accountStatus);
          });
        }
      }
    });

    const handleIncomingRecoveryUrl = async (url: string | null) => {
      if (!url || !supabase) return;
      const params = extractAuthParamsFromUrl(url);
      if (params.access_token && params.refresh_token) {
        const { error } = await supabase.auth.setSession({
          access_token: params.access_token,
          refresh_token: params.refresh_token,
        });
        if (!error && params.type === "recovery" && isMounted) {
          setIsRecoveryMode(true);
        }
      } else if (params.code) {
        const { error } = await supabase.auth.exchangeCodeForSession(params.code);
        if (!error && params.type === "recovery" && isMounted) {
          setIsRecoveryMode(true);
        }
      }
    };

    if (Platform.OS !== "web") {
      void Linking.getInitialURL().then((url) =>
        handleIncomingRecoveryUrl(url)
      );
    }

    const urlSubscription =
      Platform.OS === "web"
        ? null
        : Linking.addEventListener("url", (event) => {
            void handleIncomingRecoveryUrl(event.url);
          });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted) {
          return;
        }

        if (error) {
          setInitializationError(error.message);
          return;
        }

        setSession(data.session);
        if (data.session?.user) {
          setRole(resolveRoleFromUser(data.session.user));
          void syncUserProfile(data.session.user).then((res) => {
            if (!isMounted) return;
            setRole(res.role);
            setAccountStatus(res.accountStatus);
            if (res.accountStatus !== "active" && data.session?.user?.email) {
              setPendingApprovalEmail(data.session.user.email);
            }
          });
        }
      })
      .catch((error: unknown) => {
        if (isMounted) {
          setInitializationError(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      urlSubscription?.remove();
    };
  }, []);

  const refreshPendingAccountStatus = async (
    targetEmail?: string
  ): Promise<AccountApprovalStatus> => {
    const mail = (targetEmail ?? pendingApprovalEmail ?? "").trim();
    if (!mail) return "active";
    const info = await checkAccountStatusByEmail(mail);
    if (info?.account_status) {
      setAccountStatus(info.account_status);
      return info.account_status;
    }
    return accountStatus;
  };

  const acceptAccountApproval = async (targetEmail: string): Promise<boolean> => {
    const ok = await acceptAdminApprovalByEmail(targetEmail);
    if (ok) {
      setAccountStatus("active");
      setPendingApprovalEmail(null);
      await AsyncStorage.removeItem(PENDING_SIGNUP_EMAIL_KEY);
      if (supabase && session) {
        await supabase.auth.signOut().catch(() => {});
      }
    }
    return ok;
  };

  const clearPendingApproval = async (): Promise<void> => {
    setPendingApprovalEmail(null);
    setAccountStatus("active");
    await AsyncStorage.removeItem(PENDING_SIGNUP_EMAIL_KEY);
    if (supabase && session) {
      await supabase.auth.signOut().catch(() => {});
    }
  };

  const value: AuthContextValue = {
    isConfigured: supabase !== null,
    isLoading,
    isRecoveryMode,
    initializationError,
    session,
    user: session?.user ?? null,
    role,
    accountStatus,
    pendingApprovalEmail,
    refreshPendingAccountStatus,
    acceptAccountApproval,
    clearPendingApproval,
    signIn: async (email, password) => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      setIsRecoveryMode(false);
      const res = await syncUserProfile(data.user);
      setRole(res.role);
      setAccountStatus(res.accountStatus);

      if (res.role !== "admin" && res.accountStatus !== "active") {
        const cleanEmail = data.user?.email ?? email.trim();
        if (res.accountStatus === "rejected") {
          await supabase.auth.signOut().catch(() => {});
          throw new Error(
            "Pendaftaran akun Anda ditolak oleh Admin. Hubungi operator TrukKita."
          );
        }
        setPendingApprovalEmail(cleanEmail);
        await AsyncStorage.setItem(PENDING_SIGNUP_EMAIL_KEY, cleanEmail);
        await supabase.auth.signOut().catch(() => {});
        return;
      }

      setPendingApprovalEmail(null);
      await AsyncStorage.removeItem(PENDING_SIGNUP_EMAIL_KEY);
    },
    signUp: async (email, password, fullName) => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      let pushToken = await getCachedPushToken();
      if (!pushToken && Platform.OS !== "web") {
        const reg = await registerForPushNotificationsAsync();
        pushToken = reg.token;
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
        },
      });

      if (error) {
        throw error;
      }

      const normalizedEmail = email.trim().toLowerCase();

      if (data.user?.id) {
        try {
          const { error: rpcErr } = await supabase.rpc(
            "init_pending_customer_profile",
            {
              p_user_id: data.user.id,
              p_email: normalizedEmail,
              p_full_name: fullName.trim(),
              p_push_token: pushToken,
            }
          );
          if (rpcErr) {
            await supabase.from("profiles").upsert(
              {
                id: data.user.id,
                email: normalizedEmail,
                full_name: fullName.trim(),
                role: "customer",
                account_status: "pending_admin",
                expo_push_token: pushToken,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "id" }
            );
            await notifyAdminsOfUserActivity({
              actorUserId: data.user.id,
              actorEmail: normalizedEmail,
              title: "Pendaftaran Akun Baru Menunggu Persetujuan",
              body: `${fullName.trim()} (${normalizedEmail}) mendaftar akun baru. Konfirmasi di Kelola User.`,
              eventType: "user_registration_pending",
              screen: "/admin",
            });
          }
        } catch {
          // Abaikan error RPC bila skema belum dijalankan
        }
      }

      // Tahan pengguna pada layar Menunggu Persetujuan Admin (keluarkan sesi sementara agar tidak langsung masuk)
      if (data.session) {
        await supabase.auth.signOut().catch(() => {});
      }

      setRole("customer");
      setAccountStatus("pending_admin");
      setPendingApprovalEmail(normalizedEmail);
      await AsyncStorage.setItem(PENDING_SIGNUP_EMAIL_KEY, normalizedEmail);

      return { pendingAdmin: true, email: normalizedEmail };
    },
    requestPasswordReset: async (email) => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      const redirectTo =
        Platform.OS === "web" && typeof window !== "undefined"
          ? `${window.location.origin}/auth`
          : Linking.createURL("auth");

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo,
      });

      if (error) {
        throw error;
      }
    },
    verifyRecoveryToken: async (email, token) => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: token.trim(),
        type: "recovery",
      });

      if (error) {
        throw error;
      }

      if (!data.session) {
        throw new Error("Kode verifikasi tidak valid atau sudah kedaluwarsa.");
      }

      setSession(data.session);
      setIsRecoveryMode(true);
    },
    updatePassword: async (newPassword) => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      // Mengganti hash password lama di auth.users PostgreSQL dengan password baru;
      // password lama otomatis tidak berlaku / terhapus.
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        throw error;
      }

      setIsRecoveryMode(false);
      await syncUserProfile(data.user, { passwordUpdated: true });
    },
    cancelRecoveryMode: async () => {
      setIsRecoveryMode(false);
      if (supabase && session) {
        await supabase.auth.signOut().catch(() => {});
      }
    },
    signOut: async () => {
      if (!supabase) {
        throw new Error("Konfigurasi Supabase belum tersedia.");
      }

      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }
      setIsRecoveryMode(false);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  }

  return context;
}
