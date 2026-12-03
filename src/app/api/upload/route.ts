import Mux from "@mux/mux-node";

// Creates a Mux "direct upload" URL. The browser then sends the video straight
// to Mux, so the file never passes through a Vercel function (4.5 MB body limit).
// Owner: Shree (Mux integration).
export async function POST() {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;

  if (!tokenId || !tokenSecret) {
    return Response.json(
      { error: "Mux is not configured yet. Add MUX_TOKEN_ID and MUX_TOKEN_SECRET." },
      { status: 503 },
    );
  }

  const mux = new Mux({ tokenId, tokenSecret });
  const upload = await mux.video.uploads.create({
    cors_origin: process.env.APP_URL ?? "*", // TODO: set APP_URL to the real site URL
    new_asset_settings: {
      playback_policies: ["signed"], // private videos: no public playback URLs
    },
  });

  return Response.json({ uploadUrl: upload.url, uploadId: upload.id });
}
