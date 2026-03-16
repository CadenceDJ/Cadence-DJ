/**
 * GET /api/oauth/[provider]/start?dev=1
 *
 * Initiates the OAuth flow for a music service.
 * Returns { url, state } — the desktop app opens the URL in the user's browser.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  spotifyAuthUrl,
  soundcloudAuthUrl,
  tidalAuthUrl,
} from "@/lib/oauth/config";
import { withCors, handlePreflight } from "@/lib/cors";

const VALID_PROVIDERS = new Set(["spotify", "soundcloud", "tidal"]);

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;

  if (!VALID_PROVIDERS.has(provider)) {
    return withCors(
      NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 }),
      req
    );
  }

  const dev = req.nextUrl.searchParams.get("dev") === "1";

  try {
    let result: { url: string; state: string };

    switch (provider) {
      case "spotify":
        result = await spotifyAuthUrl(dev);
        break;
      case "soundcloud":
        result = await soundcloudAuthUrl(dev);
        break;
      case "tidal":
        result = await tidalAuthUrl(dev);
        break;
      default:
        return withCors(
          NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 }),
          req
        );
    }

    return withCors(NextResponse.json(result), req);
  } catch (err) {
    console.error(`OAuth start error (${provider}):`, err);
    return withCors(
      NextResponse.json({ error: "Failed to generate OAuth URL" }, { status: 500 }),
      req
    );
  }
}
