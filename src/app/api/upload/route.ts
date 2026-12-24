import Mux from "@mux/mux-node";

// Issue a direct upload URL. Video bytes go straight from the browser to Mux.
export async function POST(request: Request) {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;
  const unavailable = () =>
    Response.json({ error: "Uploads are temporarily unavailable." }, { status: 503 });
  if (!tokenId || !tokenSecret) return unavailable();

  try {
    const origin = new URL(process.env.APP_URL?.trim() || request.url).origin;
    if (request.headers.get("origin") !== origin) {
      return Response.json({ error: "Unexpected upload origin." }, { status: 403 });
    }
    const mux = new Mux({ tokenId, tokenSecret, timeout: 12000, maxRetries: 0 });
    const upload = await mux.video.uploads.create({
      cors_origin: origin,
      new_asset_settings: { playback_policies: ["signed"] },
    });
    return Response.json(
      { uploadUrl: upload.url, uploadId: upload.id },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return unavailable();
  }
}
