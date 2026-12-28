import type { Deal } from "./radar-client.js";

/** Prices seen over time, in the terms the video uses. */
export interface PriceStory {
  readonly now: number;
  /** Middle of every price seen before today; an average is thrown off by one wrong reading. */
  readonly usual: number;
  readonly lowest: number;
  readonly checks: number;
  readonly dropPct: number;
}

export interface DealPick {
  readonly deal: Deal;
  readonly name: string;
  readonly story: PriceStory;
}

/** Amazon's programme forbids scraped prices and photos next to its links, so it never enters a video. */
const EXCLUDED_SOURCES = new Set(["amazon"]);
/** Health, baby feeding, adult, weapons, tobacco and alcohol: claims and images YouTube or Conar restrict. */
const SENSITIVE =
  /glicos|glucos|diabet|leite materno|mamadeira|chupeta|lanceta|medicament|rem[ée]dio|vitamin|suplement|creatin|whey|termog[êe]n|emagrec|massage|er[óo]tic|sensual|lingerie|vibrador|arma\b|airsoft|faca\b|canivete|muni[çc]|cigarr|vape|narguil|cerveja|vinho|vodka|whisk|gin\b|shilajit|testosteron|r[ée]plica|primeira linha/i;
/** Store page fragments the scraper sometimes reads as a product name. */
const JUNK_TITLE = /caracter[íi]sticas sustent|pequenas empresas|patrocinad|mais vendido|ver op[çc][õo]es|frete gr[áa]tis/i;
const BAD_FLAGS = new Set(["preco-maquiado", "so-preco-de"]);

const MIN_CHECKS = 10;
const MIN_DAYS = 3;
const MIN_DROP = 12;
/** A bigger "drop" in this data has always been a wrong reading or a different product size. */
const MAX_DROP = 60;
const MAX_AGE_MS = 72 * 3_600_000;
const NAME_MAX_CHARS = 60;
/** Connectors left hanging where a long title was cut. */
const DANGLING = /(?:\s+(?:d[aeo]s?|com|para|por|em|e|que|sem|ao?))+$/i;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export function priceStory(deal: Deal): PriceStory | null {
  const points = deal.seriesDates;
  const days = new Set(points.map((p) => p.date.slice(0, 10)));
  if (points.length < MIN_CHECKS || days.size < MIN_DAYS) return null;
  const prices = points.map((p) => p.price);
  const usual = median(prices);
  const lowest = Math.min(...prices, deal.price);
  // Readings that swing by 5x are two products sharing one page, not a price history.
  if (Math.max(...prices) > lowest * 5) return null;
  return { now: deal.price, usual, lowest, checks: points.length, dropPct: Math.round((1 - deal.price / usual) * 100) };
}

/** Speakable name: the listing's keyword tail after a comma or dash is dropped. */
export function productName(title: string): string | null {
  const clean = title.replace(/\s+/g, " ").trim();
  const head = clean.split(/\s[-–|]\s|,\s|\s\(/)[0]!.trim();
  const base = head.split(" ").length >= 3 ? head : clean;
  const name = base.length <= NAME_MAX_CHARS ? base : base.slice(0, NAME_MAX_CHARS).replace(/\s+\S*$/, "");
  const whole = name.replace(DANGLING, "");
  return whole.split(" ").length >= 3 && !JUNK_TITLE.test(clean) ? whole : null;
}

/** Prices change daily: one last read days ago would be wrong by the time the video is approved. */
const isOld = (deal: Deal, now: Date): boolean => now.getTime() - Date.parse(deal.seriesDates.at(-1)!.date) > MAX_AGE_MS;

/** Deals worth a video: a real drop against their own history, best first, one per product name. */
export function selectDeals(deals: readonly Deal[], used: ReadonlySet<string>, now: Date): DealPick[] {
  const names = new Set<string>();
  const picks: DealPick[] = [];
  for (const deal of deals) {
    if (!deal.image || deal.priceBug || EXCLUDED_SOURCES.has(deal.source) || used.has(dealKey(deal))) continue;
    if (SENSITIVE.test(`${deal.title} ${deal.category}`) || deal.flags.some((f) => BAD_FLAGS.has(f))) continue;
    const name = productName(deal.title);
    const story = priceStory(deal);
    if (!name || !story || isOld(deal, now) || story.dropPct < MIN_DROP || story.dropPct > MAX_DROP || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    picks.push({ deal, name, story });
  }
  return picks.sort((a, b) => b.story.dropPct - a.story.dropPct);
}

export const dealKey = (deal: Deal): string => `${deal.source}:${deal.external_id}`;
