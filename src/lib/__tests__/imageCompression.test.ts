import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compressImageAttachment,
  computeTargetDimensions,
  fileToBase64,
  isCompressibleImageMimeType,
} from "@/lib/imageCompression";

describe("imageCompression", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("scales oversized landscape and tall portrait images proportionally to max 1280px longest edge without upscaling smaller ones", () => {
    expect(computeTargetDimensions(2560, 1440, 1280)).toEqual({
      width: 1280,
      height: 720,
    });
    expect(computeTargetDimensions(1080, 6000, 1280)).toEqual({
      width: 230,
      height: 1280,
    });
    expect(computeTargetDimensions(900, 600, 1280)).toEqual({
      width: 900,
      height: 600,
    });
    expect(computeTargetDimensions(0, -5, 1280)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it("identifies compressible image MIME types accurately", () => {
    expect(isCompressibleImageMimeType("image/jpeg")).toBe(true);
    expect(isCompressibleImageMimeType("image/png")).toBe(true);
    expect(isCompressibleImageMimeType("image/webp")).toBe(true);
    expect(isCompressibleImageMimeType("application/pdf")).toBe(false);
  });

  it("reads files to raw base64 via FileReader and rejects on reader errors", async () => {
    const file = new File(["hello-clinical-pdf"], "discharge.pdf", {
      type: "application/pdf",
    });

    class MockFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = "data:application/pdf;base64,JVBERi0xLjU=";
        this.onload?.();
      }
    }

    vi.stubGlobal("FileReader", MockFileReader);
    await expect(fileToBase64(file)).resolves.toBe("JVBERi0xLjU=");

    class FailingFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.onerror?.();
      }
    }

    vi.stubGlobal("FileReader", FailingFileReader);
    await expect(fileToBase64(file)).rejects.toThrow(
      /Failed to read file contents/i
    );
  });

  it("compresses JPEG via Canvas at <= 0.8 quality and revokes object URL", async () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-jpeg");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);

    class MockImage {
      naturalWidth = 2560;
      naturalHeight = 1440;
      width = 2560;
      height = 1440;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal("Image", MockImage);

    const drawImage = vi.fn();
    const toDataURL = vi
      .fn()
      .mockReturnValue("data:image/jpeg;base64,/9j/4AAQSkZJRg==");

    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      if (tagName === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage }),
          toDataURL,
        } as unknown as HTMLCanvasElement;
      }
      return document.createElement(tagName);
    });

    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "rx.jpg", {
      type: "image/jpeg",
    });

    const compressed = await compressImageAttachment(file, { quality: 0.95 });

    expect(createObjectUrlSpy).toHaveBeenCalledWith(file);
    expect(drawImage).toHaveBeenCalledWith(
      expect.any(MockImage),
      0,
      0,
      1280,
      720
    );
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.8);
    expect(compressed.mimeType).toBe("image/jpeg");
    expect(compressed.base64Data).toBe("/9j/4AAQSkZJRg==");
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:mock-jpeg");
  });

  it("re-encodes oversized PNG attachments as JPEG and cleans up object URLs on image decode errors", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-png");
    const revokeSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);

    class MockPngImage {
      naturalWidth = 1000;
      naturalHeight = 800;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal("Image", MockPngImage);

    // Base64 payload representing > 3.2 MiB (3,355,443 bytes) decoded PNG
    const hugeBase64 = "A".repeat(4_600_000);
    const toDataURL = vi
      .fn()
      .mockReturnValueOnce(`data:image/png;base64,${hugeBase64}`)
      .mockReturnValueOnce("data:image/jpeg;base64,/9j/compact");

    vi.spyOn(document, "createElement").mockImplementation(() => {
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toDataURL,
      } as unknown as HTMLCanvasElement;
    });

    const pngFile = new File([new Uint8Array([0x89, 0x50])], "scan.png", {
      type: "image/png",
    });
    const fallbackResult = await compressImageAttachment(pngFile);

    expect(fallbackResult.mimeType).toBe("image/jpeg");
    expect(fallbackResult.base64Data).toBe("/9j/compact");
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-png");

    // Unsupported format throws cleanly
    const pdfFile = new File(["%PDF-1.5"], "note.pdf", {
      type: "application/pdf",
    });
    await expect(compressImageAttachment(pdfFile)).rejects.toThrow(
      /Unsupported image format/i
    );

    // Error during decode still revokes object URL
    class ErrorImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        this.onerror?.();
      }
    }
    vi.stubGlobal("Image", ErrorImage);

    await expect(
      compressImageAttachment(
        new File(["bad"], "bad.webp", { type: "image/webp" })
      )
    ).rejects.toThrow(/Unable to decode/i);
    expect(revokeSpy).toHaveBeenCalledTimes(2);
  });

  it("reports true PNG mimeType on WebP canvas fallback and fills white background before PNG-to-JPEG re-encoding", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-webp");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    class MockWebpImage {
      naturalWidth = 800;
      naturalHeight = 600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal("Image", MockWebpImage);

    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const mockCtx = { fillStyle: "", fillRect, drawImage };
    const toDataURL = vi
      .fn()
      .mockReturnValueOnce("data:image/png;base64,iVBORw0KGgo=")
      .mockReturnValueOnce(`data:image/png;base64,${"A".repeat(4_600_000)}`)
      .mockReturnValueOnce("data:image/jpeg;base64,/9j/whitefill");

    vi.spyOn(document, "createElement").mockImplementation(() => {
      return {
        width: 0,
        height: 0,
        getContext: () => mockCtx,
        toDataURL,
      } as unknown as HTMLCanvasElement;
    });

    const webpFile = new File(["RIFFxxxxWEBP"], "rx.webp", {
      type: "image/webp",
    });
    const webpResult = await compressImageAttachment(webpFile);
    expect(webpResult.mimeType).toBe("image/png");
    expect(webpResult.base64Data).toBe("iVBORw0KGgo=");

    const hugePngFile = new File([new Uint8Array([0x89, 0x50])], "alpha.png", {
      type: "image/png",
    });
    const jpegFallback = await compressImageAttachment(hugePngFile);
    expect(jpegFallback.mimeType).toBe("image/jpeg");
    expect(mockCtx.fillStyle).toBe("#ffffff");
    expect(fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
  });
});
