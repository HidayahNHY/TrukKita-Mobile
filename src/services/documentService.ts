import AsyncStorage from "@react-native-async-storage/async-storage";
import type * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { supabase } from "./supabase";

export type ProofCategory =
  | "Bukti Barang Diterima"
  | "Surat Jalan / DO"
  | "Bukti Foto/Video Kondisi"
  | "Dokumen Komplain / Klaim";

export interface OrderProofDocument {
  id: string;
  user_id?: string;
  order_id: string;
  truck_name: string;
  category: ProofCategory;
  file_name: string;
  file_size?: number | null;
  mime_type?: string | null;
  file_uri: string;
  text_preview?: string | null;
  notes?: string | null;
  seller_status: "Terkirim ke Penjual" | "Diverifikasi Penjual";
  created_at: string;
}

export type UploadDocumentInput = {
  order_id: string;
  truck_name: string;
  category: ProofCategory;
  file_name: string;
  file_size?: number | null;
  mime_type?: string | null;
  file_uri: string;
  text_preview?: string | null;
  notes?: string | null;
};

const LOCAL_DOCS_KEY = "@trukkita_order_documents_v1";

export function isTextReadableFile(
  fileName?: string | null,
  mimeType?: string | null
): boolean {
  const mime = (mimeType ?? "").toLowerCase();
  const name = (fileName ?? "").toLowerCase();
  if (
    mime.startsWith("text/") ||
    mime.includes("json") ||
    mime.includes("xml") ||
    mime.includes("csv")
  ) {
    return true;
  }
  return /\.(txt|csv|json|md|log|xml|yaml|yml|ini|html)$/i.test(name);
}

/**
 * Membaca isi teks dari dokumen yang dipilih (Modul 5: expo-document-picker + expo-file-system).
 */
export async function readDocumentTextContent(
  asset: Pick<
    DocumentPicker.DocumentPickerAsset,
    "uri" | "name" | "mimeType" | "file"
  >
): Promise<string | null> {
  if (!isTextReadableFile(asset.name, asset.mimeType)) {
    return null;
  }

  try {
    let content = "";
    if (Platform.OS === "web") {
      if (asset.file) {
        content = await asset.file.text();
      } else {
        const res = await fetch(asset.uri);
        content = await res.text();
      }
    } else {
      const file = new File(asset.uri);
      content = await file.text();
    }

    const maxChars = 12000;
    if (content.length > maxChars) {
      return `${content.slice(0, maxChars)}\n\n... [Isi dokumen dipotong, total ${content.length} karakter]`;
    }
    return content;
  } catch (err) {
    return `Gagal membaca isi teks dokumen: ${
      err instanceof Error ? err.message : "Format tidak dapat dibaca"
    }`;
  }
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "Ukuran tidak diketahui";
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function readLocalDocuments(): Promise<OrderProofDocument[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OrderProofDocument[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalDocuments(docs: OrderProofDocument[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_DOCS_KEY, JSON.stringify(docs));
  } catch {
    // Abaikan error kuota penyimpanan
  }
}

export async function fetchOrderDocuments(): Promise<OrderProofDocument[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("order_documents")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data) {
        return data as OrderProofDocument[];
      }
    } catch {
      // Fallback ke penyimpanan lokal bila tabel belum dideploy
    }
  }
  return readLocalDocuments();
}

export async function uploadOrderDocument(
  input: UploadDocumentInput,
  userId?: string
): Promise<OrderProofDocument> {
  const newDoc: OrderProofDocument = {
    id: `doc-${Date.now()}`,
    user_id: userId,
    order_id: input.order_id,
    truck_name: input.truck_name,
    category: input.category,
    file_name: input.file_name,
    file_size: input.file_size ?? null,
    mime_type: input.mime_type ?? null,
    file_uri: input.file_uri,
    text_preview: input.text_preview ?? null,
    notes: input.notes?.trim() || null,
    seller_status: "Terkirim ke Penjual",
    created_at: new Date().toISOString(),
  };

  if (supabase && userId) {
    try {
      const { data, error } = await supabase
        .from("order_documents")
        .insert([
          {
            user_id: userId,
            order_id: input.order_id,
            truck_name: input.truck_name,
            category: input.category,
            file_name: input.file_name,
            file_size: input.file_size ?? null,
            mime_type: input.mime_type ?? null,
            file_uri: input.file_uri,
            text_preview: input.text_preview ?? null,
            notes: input.notes?.trim() || null,
            seller_status: "Terkirim ke Penjual",
          },
        ])
        .select()
        .single();

      if (!error && data) {
        const current = await readLocalDocuments();
        await writeLocalDocuments([data as OrderProofDocument, ...current]);
        return data as OrderProofDocument;
      }
    } catch {
      // Tetap simpan secara lokal jika tabel belum ada
    }
  }

  const current = await readLocalDocuments();
  await writeLocalDocuments([newDoc, ...current]);
  return newDoc;
}

export async function verifyOrderDocumentStatus(
  docId: string,
  sellerStatus: "Terkirim ke Penjual" | "Diverifikasi Penjual" = "Diverifikasi Penjual"
): Promise<boolean> {
  if (supabase) {
    try {
      await supabase
        .from("order_documents")
        .update({ seller_status: sellerStatus })
        .eq("id", docId);
    } catch {
      // Abaikan jika kolom/policy belum dideploy
    }
  }
  const current = await readLocalDocuments();
  const next = current.map((d) =>
    d.id === docId ? { ...d, seller_status: sellerStatus } : d
  );
  await writeLocalDocuments(next);
  return true;
}

export async function deleteOrderDocument(docId: string): Promise<boolean> {
  if (supabase) {
    try {
      await supabase.from("order_documents").delete().eq("id", docId);
    } catch {
      // Abaikan
    }
  }
  const current = await readLocalDocuments();
  await writeLocalDocuments(current.filter((d) => d.id !== docId));
  return true;
}
