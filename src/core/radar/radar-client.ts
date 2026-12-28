import { z } from "zod";
import { withRetry } from "../retry-backoff.js";

const DEFAULT_BASE = "https://radar-ofertas.antonio-code.duckdns.org";
const TIMEOUT_MS = 20_000;

/** The part of radar-ofertas' `/api/top` this flow relies on. */
const DealSchema = z.object({
  external_id: z.string().min(1),
  title: z.string(),
  source: z.string(),
  category: z.string(),
  image: z.string().nullable(),
  price: z.number().positive(),
  flags: z.array(z.string()).nullish().transform((f) => f ?? []),
  priceBug: z.boolean().nullish(),
  seriesDates: z.array(z.object({ price: z.number().positive(), date: z.string() })).nullish().transform((s) => s ?? []),
});
export type Deal = z.infer<typeof DealSchema>;

/** Deals of the last `hours`. One malformed deal is dropped; it does not hide the others. */
export async function fetchTopDeals(
  hours: number,
  limit = 100,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<Deal[]> {
  const url = new URL("/api/top", env.RADAR_BASE_URL || DEFAULT_BASE);
  url.search = new URLSearchParams({ hours: String(hours), limit: String(limit) }).toString();
  const rows = await withRetry(async () => {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw Object.assign(new Error(`radar-ofertas respondeu HTTP ${response.status}`), { status: response.status });
    return response.json();
  }, { logMessage: "radar-ofertas unavailable, retrying..." });
  return z.array(z.unknown()).parse(rows).flatMap((raw) => {
    const deal = DealSchema.safeParse(raw);
    return deal.success ? [deal.data] : [];
  });
}
