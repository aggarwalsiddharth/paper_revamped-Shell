import { supabase } from "./supabase";

const BUCKET = "production-images";

/**
 * Upload an image URI to Supabase Storage and return the public URL.
 * Falls back to purchase_documents bucket if production-images doesn't exist.
 */
export async function uploadImage(
  uri: string,
  folder: string
): Promise<string | null> {
  try {
    const timestamp = Date.now();
    const ext = uri.split(".").pop()?.toLowerCase() ?? "jpg";
    const path = `${folder}/${timestamp}.${ext}`;

    // Read file as blob
    const response = await fetch(uri);
    const blob = await response.blob();

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, blob, {
        contentType: `image/${ext === "png" ? "png" : "jpeg"}`,
        upsert: false,
      });

    if (error) {
      // Try fallback bucket
      const { error: e2 } = await supabase.storage
        .from("purchase_documents")
        .upload(path, blob, {
          contentType: `image/${ext === "png" ? "png" : "jpeg"}`,
          upsert: false,
        });
      if (e2) {
        console.error("Upload failed:", e2.message);
        return null;
      }
      const { data: urlData } = supabase.storage
        .from("purchase_documents")
        .getPublicUrl(path);
      return urlData.publicUrl;
    }

    const { data: urlData } = supabase.storage
      .from(BUCKET)
      .getPublicUrl(path);
    return urlData.publicUrl;
  } catch (err) {
    console.error("Upload error:", err);
    return null;
  }
}
