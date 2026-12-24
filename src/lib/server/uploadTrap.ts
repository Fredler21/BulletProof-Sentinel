import { createHash } from "node:crypto";

/** One file an attacker tried to drop on the fake uploader. */
export interface UploadedFileSummary {
  name: string;
  size: number;
  extension: string;
  sha256: string;
}

export interface UploadSummary {
  files: UploadedFileSummary[];
  totalBytes: number;
  /** Short human line for the event message. */
  headline: string;
}

/** Only this much of each file is hashed; nothing is ever stored. */
export const MAX_HASHED_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 10;

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[^\w.\-()\[\] ]+/g, "_").slice(0, 120);
  return cleaned || "unnamed";
}

export function extensionOf(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]{1,10})$/);
  return m ? m[1] : "";
}

export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes.subarray(0, MAX_HASHED_BYTES)).digest("hex");
}

/**
 * Summarises files from a parsed multipart form. Takes the first ten file
 * parts; the content of each is hashed (first 2 MB) and then dropped.
 */
export async function summarizeFormData(form: FormData): Promise<UploadSummary> {
  const files: UploadedFileSummary[] = [];
  let totalBytes = 0;
  for (const [, value] of form.entries()) {
    if (typeof value === "string") continue;
    if (files.length >= MAX_FILES) break;
    const file = value as File;
    const name = safeFileName(file.name || "unnamed");
    const size = Number(file.size) || 0;
    totalBytes += size;
    let sha256 = "";
    try {
      const buf = new Uint8Array(await file.slice(0, MAX_HASHED_BYTES).arrayBuffer());
      sha256 = sha256Of(buf);
    } catch {
      sha256 = "";
    }
    files.push({ name, size, extension: extensionOf(name), sha256 });
  }
  return { files, totalBytes, headline: headlineFor(files) };
}

/** Summarises a raw (non multipart) body as a single unnamed file. */
export function summarizeRawBody(bytes: Uint8Array, contentType: string | null): UploadSummary {
  const ext =
    contentType?.includes("php") ? "php" : contentType?.includes("zip") ? "zip" : "";
  const name = ext ? `upload.${ext}` : "raw-body";
  const file: UploadedFileSummary = {
    name,
    size: bytes.byteLength,
    extension: ext,
    sha256: sha256Of(bytes),
  };
  return { files: [file], totalBytes: bytes.byteLength, headline: headlineFor([file]) };
}

export function headlineFor(files: UploadedFileSummary[]): string {
  if (files.length === 0) return "no file";
  const first = `${files[0].name} (${formatBytes(files[0].size)})`;
  return files.length > 1 ? `${first} +${files.length - 1} more` : first;
}
