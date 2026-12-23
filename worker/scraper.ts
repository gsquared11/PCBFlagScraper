// Fetch the Visit Panama City Beach page, find the first flag image and store
// its label under the cron tick's time.

const PAGE_URL = "https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/";

// Keep these headers. Without them the flag page blocked the scraper from
// 2026-08-27 to 2026-09-10, which left a gap in the readings.
export const REQUEST_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

// Checked in this order against each image.
export const FLAG_IMAGES = [
  ["Double Red Flag", "https://assets.simpleviewinc.com/sv-panamacitybeach/image/upload/c_limit,h_80,q_75,w_110/v1/cms_resources/clients/panamacitybeach-redesign/double_flag_fd285f87-e94a-4497-9b0e-8150f138daf2.png"],
  ["Red Flag", "https://assets.simpleviewinc.com/sv-panamacitybeach/image/upload/c_fill,h_80,q_75,w_110/v1/cms_resources/clients/panamacitybeach-redesign/red_weather_flag_2x_35a37199-20cc-45fa-850e-e0d0737973ba.png"],
  ["Yellow Flag", "https://assets.simpleviewinc.com/sv-panamacitybeach/image/upload/c_fill,h_80,q_75,w_110/v1/cms_resources/clients/panamacitybeach-redesign/yellow_weather_flag_2x_45dc6242-7cec-4a76-b6f4-ddfea9df95f6.png"],
  ["Red Over Purple Flag", "https://assets.simpleviewinc.com/sv-panamacitybeach/image/upload/c_limit,h_80,q_75,w_110/v1/cms_resources/clients/panamacitybeach/Red_and_Purple2_bffd8d4c-2bc1-4ad1-910f-90d9f11611f6.png"],
  ["Yellow Over Purple Flag", "https://assets.simpleviewinc.com/sv-panamacitybeach/image/upload/c_limit,h_80,q_75,w_110/v1/cms_resources/clients/panamacitybeach/Yellow_and_Purple2_ae8edbde-66fa-4815-86ed-a1b72f519004.png"],
] as const;

export type Flag = (typeof FLAG_IMAGES)[number][0];

/** The first <img src> on the page that shows a known flag; null if the page shows no known flag. */
export function findFlag(html: string): Flag | null {
  // Skip images inside comments, scripts and styles. This only decides which
  // image counts: the stored value is always one of the names above.
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "");
  for (const [, ...quoted] of markup.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const src = quoted.find((value) => value !== undefined);
    if (!src) continue;
    const url = URL.parse(src, PAGE_URL)?.href ?? src;
    const match = FLAG_IMAGES.find(([, image]) => url.includes(image));
    if (match) return match[0];
  }
  return null;
}

/**
 * One run: store the page's flag under the cron tick's scheduled time.
 * Errors and pages without a known flag store nothing. A retried run for
 * the same tick inserts nothing, because date_time is unique.
 */
export async function scrape(db: D1Database, scheduledTime: number, timeoutMs = 30_000): Promise<void> {
  const response = await fetch(PAGE_URL, { headers: REQUEST_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (response.status !== 200) {
    const blocked = [401, 403, 429].includes(response.status);
    const body = (await response.text()).replace(/\s+/g, " ").slice(0, 300);
    console.error(`${blocked ? "BLOCKED: the flag page refused the scraper" : "Flag page error"}, HTTP ${response.status}: ${body}`);
    throw new Error(`Flag page returned HTTP ${response.status}`);
  }

  const flag = findFlag(await response.text());
  if (!flag) throw new Error("No known flag on the page; nothing stored");

  // UTC, whole seconds, with a Z: the only format the schema's CHECK accepts.
  // The id is left out, so D1 assigns the next one.
  const dateTime = `${new Date(scheduledTime).toISOString().slice(0, 19)}Z`;
  const { meta } = await db
    .prepare("INSERT INTO flag_data (flag_type, date_time) VALUES (?1, ?2) ON CONFLICT (date_time) DO NOTHING")
    .bind(flag, dateTime)
    .run();
  console.log(meta.changes ? `Flag status: ${flag} detected at ${dateTime}` : `${dateTime} is already recorded; nothing stored`);
}
