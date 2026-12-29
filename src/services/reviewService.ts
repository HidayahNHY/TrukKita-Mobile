import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type ItemCondition =
  | "Baik & Lengkap"
  | "Sedikit Lecet"
  | "Rusak / Kurang";

export type ReviewType = "driver_rating" | "material_review" | "unboxing_claim";

export type ClaimStatus = "Diproses" | "Disetujui" | "Ditolak";

export interface UnboxingReview {
  id: string;
  user_id?: string;
  order_id: string;
  truck_name: string;
  rating: number;
  condition_status: ItemCondition;
  comment: string;
  photo_uri?: string | null;
  video_uri?: string | null;
  review_type?: ReviewType;
  claim_status?: ClaimStatus | null;
  admin_claim_note?: string | null;
  created_at: string;
}

export type CreateReviewInput = {
  order_id: string;
  truck_name: string;
  rating: number;
  condition_status: ItemCondition;
  comment: string;
  photo_uri?: string | null;
  video_uri?: string | null;
  review_type?: ReviewType;
  claim_status?: ClaimStatus;
};

const LOCAL_REVIEWS_KEY = "@trukkita_unboxing_reviews_v1";

async function readLocalReviews(): Promise<UnboxingReview[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_REVIEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UnboxingReview[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalReviews(reviews: UnboxingReview[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_REVIEWS_KEY, JSON.stringify(reviews));
  } catch {
    // Abaikan error penyimpanan lokal
  }
}

export async function fetchReviews(): Promise<UnboxingReview[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("order_reviews")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data) {
        return data as UnboxingReview[];
      }
    } catch {
      // Fallback ke AsyncStorage bila tabel belum dibuat di Supabase
    }
  }
  return readLocalReviews();
}

export async function createReview(
  input: CreateReviewInput,
  userId?: string
): Promise<UnboxingReview> {
  const newReview: UnboxingReview = {
    id: `rev-${Date.now()}`,
    user_id: userId,
    order_id: input.order_id,
    truck_name: input.truck_name,
    rating: input.rating,
    condition_status: input.condition_status,
    comment: input.comment.trim(),
    photo_uri: input.photo_uri ?? null,
    video_uri: input.video_uri ?? null,
    review_type: input.review_type ?? "material_review",
    claim_status:
      input.claim_status ??
      (input.review_type === "unboxing_claim" ? "Diproses" : null),
    admin_claim_note: null,
    created_at: new Date().toISOString(),
  };

  if (supabase && userId) {
    try {
      const payload: Record<string, unknown> = {
        user_id: userId,
        order_id: input.order_id,
        truck_name: input.truck_name,
        rating: input.rating,
        condition_status: input.condition_status,
        comment: input.comment.trim(),
        photo_uri: input.photo_uri ?? null,
        video_uri: input.video_uri ?? null,
        review_type: input.review_type ?? "material_review",
        claim_status:
          input.claim_status ??
          (input.review_type === "unboxing_claim" ? "Diproses" : null),
      };

      const { data, error } = await supabase
        .from("order_reviews")
        .insert([payload])
        .select()
        .single();

      if (!error && data) {
        const current = await readLocalReviews();
        await writeLocalReviews([data as UnboxingReview, ...current]);
        return data as UnboxingReview;
      }
    } catch {
      // Tetap simpan secara lokal jika tabel Supabase belum dideploy
    }
  }

  const current = await readLocalReviews();
  await writeLocalReviews([newReview, ...current]);
  return newReview;
}

export async function updateReviewClaimDecision(
  reviewId: string,
  claimStatus: ClaimStatus,
  adminNote?: string
): Promise<boolean> {
  if (supabase) {
    try {
      const { error } = await supabase
        .from("order_reviews")
        .update({
          claim_status: claimStatus,
          admin_claim_note: adminNote?.trim() || null,
        })
        .eq("id", reviewId);
      if (error) return false;
    } catch {
      // Fallback ke lokal
    }
  }
  const current = await readLocalReviews();
  const next = current.map((r) =>
    r.id === reviewId
      ? { ...r, claim_status: claimStatus, admin_claim_note: adminNote ?? null }
      : r
  );
  await writeLocalReviews(next);
  return true;
}

export async function deleteReview(reviewId: string): Promise<boolean> {
  if (supabase) {
    try {
      await supabase.from("order_reviews").delete().eq("id", reviewId);
    } catch {
      // Abaikan jika tabel belum dideploy
    }
  }
  const current = await readLocalReviews();
  const next = current.filter((r) => r.id !== reviewId);
  await writeLocalReviews(next);
  return true;
}
