import { NextResponse } from "next/server";

/**
 * Liveness probe endpoint for MedBridge AI.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      service: "medbridge-ai",
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, private",
      },
    }
  );
}
