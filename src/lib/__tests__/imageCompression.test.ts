import { describe, expect, it } from "vitest";
import {
  computeTargetDimensions,
  isCompressibleImageMimeType,
} from "@/lib/imageCompression";

describe("imageCompression", () => {
  it("scales oversized images proportionally to max 1280px width", () => {
    expect(computeTargetDimensions(2560, 1440, 1280)).toEqual({
      width: 1280,
      height: 720,
    });
  });

  it("preserves dimensions for images already at or below 1280px width", () => {
    expect(computeTargetDimensions(900, 600, 1280)).toEqual({
      width: 900,
      height: 600,
    });
  });

  it("identifies compressible image MIME types accurately", () => {
    expect(isCompressibleImageMimeType("image/jpeg")).toBe(true);
    expect(isCompressibleImageMimeType("image/png")).toBe(true);
    expect(isCompressibleImageMimeType("image/webp")).toBe(true);
    expect(isCompressibleImageMimeType("application/pdf")).toBe(false);
  });
});
