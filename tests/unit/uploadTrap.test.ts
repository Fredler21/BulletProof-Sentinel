import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  extensionOf,
  formatBytes,
  headlineFor,
  safeFileName,
  summarizeFormData,
  summarizeRawBody,
} from "@/lib/server/uploadTrap";

describe("uploadTrap helpers", () => {
  it("strips directories and odd characters from file names", () => {
    expect(safeFileName("../../etc/shell.php")).toBe("shell.php");
    expect(safeFileName("C:\\temp\\c99.php")).toBe("c99.php");
    expect(safeFileName("we<b>sh\u0000ell.php")).toBe("we_b_sh_ell.php");
    expect(safeFileName("")).toBe("unnamed");
  });

  it("reads extensions and formats sizes", () => {
    expect(extensionOf("shell.PHP")).toBe("php");
    expect(extensionOf("archive.tar.gz")).toBe("gz");
    expect(extensionOf("noext")).toBe("");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("summarises multipart files with a sha256 and never keeps content", async () => {
    const form = new FormData();
    const content = "<?php system($_GET['cmd']); ?>";
    form.append("file", new File([content], "shell.php", { type: "application/x-php" }));
    form.append("file2", new File(["abc"], "../notes.txt"));
    form.append("dir", "uploads/");
    const s = await summarizeFormData(form);
    expect(s.files).toHaveLength(2);
    expect(s.files[0].name).toBe("shell.php");
    expect(s.files[0].extension).toBe("php");
    expect(s.files[0].size).toBe(content.length);
    expect(s.files[0].sha256).toBe(createHash("sha256").update(content).digest("hex"));
    expect(s.files[1].name).toBe("notes.txt");
    expect(s.totalBytes).toBe(content.length + 3);
    expect(s.headline).toBe(`shell.php (${content.length} B) +1 more`);
    expect(JSON.stringify(s)).not.toContain("system($_GET");
  });

  it("treats a raw body as one file", () => {
    const bytes = new TextEncoder().encode("<?php echo 1; ?>");
    const s = summarizeRawBody(bytes, "application/x-php");
    expect(s.files[0].name).toBe("upload.php");
    expect(s.files[0].size).toBe(bytes.byteLength);
    expect(s.headline).toContain("upload.php");
    expect(headlineFor([])).toBe("no file");
  });
});
