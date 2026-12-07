import { afterEach, describe, expect, it, vi } from "vitest";

const { compressMock, fileToBase64Mock } = vi.hoisted(() => ({
  compressMock: vi.fn(),
  fileToBase64Mock: vi.fn(),
}));

vi.mock("@/lib/imageCompression", () => ({
  compressImageAttachment: compressMock,
  fileToBase64: fileToBase64Mock,
  isCompressibleImageMimeType: (mime: string) =>
    mime === "image/jpeg" || mime === "image/png" || mime === "image/webp",
}));

import { processAttachmentFiles } from "@/lib/attachmentProcessing";

describe("processAttachmentFiles", () => {
  afterEach(() => {
    compressMock.mockReset();
    fileToBase64Mock.mockReset();
  });

  it("rejects files when maximum slot limit is already reached", async () => {
    const file = new File(["pdf"], "a.pdf", { type: "application/pdf" });
    const res = await processAttachmentFiles([file], 3);
    expect(res.added).toEqual([]);
    expect(res.error).toMatch(/Maximum 3 attachments allowed/i);
  });

  it("compresses valid images and skips oversized compressed outputs", async () => {
    compressMock
      .mockResolvedValueOnce({
        mimeType: "image/jpeg",
        base64Data: "/9j/ok",
        fileName: "ok.jpg",
        originalBytes: 1000,
        compressedBytes: 500,
      })
      .mockResolvedValueOnce({
        mimeType: "image/png",
        base64Data: "huge",
        fileName: "big.png",
        originalBytes: 8_000_000,
        compressedBytes: 5 * 1024 * 1024,
      });

    const f1 = new File(["a"], "ok.jpg", { type: "image/jpeg" });
    const f2 = new File(["b"], "big.png", { type: "image/png" });
    const res = await processAttachmentFiles([f1, f2], 0);

    expect(res.added).toHaveLength(1);
    expect(res.added[0]?.fileName).toBe("ok.jpg");
    expect(res.error).toMatch(/exceeds the 4 MB limit after compression/i);
  });

  it("validates audio/mpeg and PDF size bounds and rejects unsupported types", async () => {
    fileToBase64Mock.mockResolvedValue("SUQzAw==");

    const validMp3 = new File(["ID3"], "voice.mp3", { type: "audio/mpeg" });
    const hugePdf = {
      name: "huge.pdf",
      type: "application/pdf",
      size: 5 * 1024 * 1024,
    } as File;
    const unsupported = new File(["zip"], "archive.zip", {
      type: "application/zip",
    });

    const res = await processAttachmentFiles(
      [validMp3, hugePdf, unsupported],
      0
    );

    expect(res.added).toHaveLength(1);
    expect(res.added[0]?.mimeType).toBe("audio/mpeg");
    expect(res.error).toMatch(/Unsupported file type/i);
  });

  it("truncates batch to remaining available slots with clear warning", async () => {
    fileToBase64Mock.mockResolvedValue("JVBERi0=");
    const p1 = new File(["%PDF-"], "1.pdf", { type: "application/pdf" });
    const p2 = new File(["%PDF-"], "2.pdf", { type: "application/pdf" });

    const res = await processAttachmentFiles([p1, p2], 2);
    expect(res.added).toHaveLength(1);
    expect(res.error).toMatch(/Only 1 more file/i);
  });
});
