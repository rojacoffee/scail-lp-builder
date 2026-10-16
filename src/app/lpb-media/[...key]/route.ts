import { readLocalObject } from "@/lib/storage";

const TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  mp4: "video/mp4",
};

export async function GET(_req: Request, ctx: RouteContext<"/lpb-media/[...key]">) {
  const { key } = await ctx.params;
  const joined = key.join("/");
  // Only processed images are public; uploaded originals (raw/) stay private.
  if (!joined.startsWith("img/")) return new Response("Not found", { status: 404 });
  const body = await readLocalObject(joined);
  if (!body) return new Response("Not found", { status: 404 });
  const ext = joined.split(".").pop()?.toLowerCase() ?? "";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
