import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

// Called by the API (never by a browser) after a seller or the admin changed
// something visitors can see. It throws away the cached copies of exactly the
// data that changed, so the next visitor gets the new version at once.
//
// Needs REVALIDATE_SECRET, the SAME value as on the API server.
// /api is excluded from the language middleware (see proxy.ts), so this
// address is reachable as it is: POST https://your-site/api/revalidate

export const dynamic = "force-dynamic";

const MAX_TAGS = 200;
// Tag names look like: products, product:64b7f0c2a1b2c3d4e5f60718, sellers
const TAG_FORMAT = /^[a-z0-9][a-z0-9:_-]{0,63}$/i;

const sameSecret = (given: string | null, expected: string): boolean => {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function POST(request: Request) {
  const secret = (process.env.REVALIDATE_SECRET ?? "").trim();

  // Not set up, or a wrong secret: the same answer, nothing is revealed
  if (
    secret.length < 16 ||
    !sameSecret(request.headers.get("x-revalidate-secret"), secret)
  ) {
    return Response.json({ ok: false }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const raw = (body as { tags?: unknown } | null)?.tags;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TAGS) {
    return Response.json({ ok: false }, { status: 400 });
  }

  const tags = [
    ...new Set(
      raw.filter(
        (tag): tag is string => typeof tag === "string" && TAG_FORMAT.test(tag),
      ),
    ),
  ];

  // { expire: 0 }: the old copy is dropped immediately, the next visitor
  // waits for the fresh one (nobody is shown the old price)
  for (const tag of tags) revalidateTag(tag, { expire: 0 });

  return Response.json({ ok: true, count: tags.length });
}
