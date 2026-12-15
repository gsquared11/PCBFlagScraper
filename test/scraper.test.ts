import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as entry from "../worker/index.ts";
import worker from "../worker/index.ts";
import { FLAG_IMAGES, REQUEST_HEADERS, findFlag, scrape } from "../worker/scraper.ts";
import page from "./fixtures/stay-pcb-current.html?raw";

const TICK = Date.parse("2026-12-16T00:00:00Z");
const [DOUBLE, RED, YELLOW, RED_PURPLE] = FLAG_IMAGES.map(([, image]) => image);

type Upstream = (signal: AbortSignal | undefined) => Response | Promise<Response>;

/** Answers the Worker's fetches with `upstream` and records the requests. */
function mockUpstream(upstream: Upstream): Request[] {
  const requests: Request[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    requests.push(new Request(input, init));
    return upstream(init?.signal ?? undefined);
  });
  return requests;
}

const html = (body: string): Upstream => () => new Response(body, { headers: { "content-type": "text/html" } });

/** Runs the scheduled handler as Cloudflare would for one cron tick; returns the error, if any. */
function run(scheduledTime = TICK): Promise<Error | null> {
  const controller = createScheduledController({ scheduledTime, cron: "0 */4 * * *" });
  return worker.scheduled(controller, env).then(() => null, (error: Error) => error);
}

async function rows() {
  const { results } = await env.FLAGS.prepare("SELECT flag_type, date_time, id FROM flag_data ORDER BY id").all();
  return results;
}

let errors: ReturnType<typeof vi.spyOn>;
let logs: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await env.FLAGS.prepare("DELETE FROM flag_data").run();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  logs = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the real upstream page", () => {
  // Saved on 2026-12-15; the Azure Function's check_flag_status() read Double Red Flag from it.
  it("stores Double Red Flag, as the Azure Function read it", async () => {
    mockUpstream(html(page));
    expect(await run()).toBeNull();
    expect(await rows()).toEqual([{ flag_type: "Double Red Flag", date_time: "2026-12-16T00:00:00Z", id: 1 }]);
    expect(logs).toHaveBeenCalledWith("Flag status: Double Red Flag detected at 2026-12-16T00:00:00Z");
  });

  it("requests the same page with the Azure Function's headers", async () => {
    const requests = mockUpstream(html(page));
    await run();
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/");
    expect(requests[0].redirect).toBe("follow");
    for (const [name, value] of Object.entries(REQUEST_HEADERS)) expect(requests[0].headers.get(name)).toBe(value);
  });
});

describe("flags", () => {
  it.each(FLAG_IMAGES)("stores %s", async (flag, image) => {
    mockUpstream(html(`<img class="flag-pole" src="/pole.svg"><img class="beach-flag" src="${image}" alt="">`));
    expect(await run()).toBeNull();
    expect(await rows()).toMatchObject([{ flag_type: flag }]);
  });

  // Each result matches what the Azure Function's check_flag_status() returned.
  it.each([
    ["the first flag image wins", `<img src="${YELLOW}"><img src="${DOUBLE}">`, "Yellow Flag"],
    ["comments, scripts and styles are not markup", `<!-- <img src="${RED}"> --><script>'<img src="${RED}">'</script><style>/*<img src="${RED}">*/</style><img src="${YELLOW}">`, "Yellow Flag"],
    ["names ignore case; values may use either quote or none", `<IMG ALT=x SRC='${RED}'><img src=${YELLOW}>`, "Red Flag"],
    ["protocol-relative sources resolve to https", `<img src="${DOUBLE.replace("https:", "")}">`, "Double Red Flag"],
    ["empty sources, data-src and srcset are skipped", `<img src=""><img data-src="${RED}" srcset="${RED} 2x"><img src="${RED_PURPLE}">`, "Red Over Purple Flag"],
    ["a known flag at another size is unknown", `<img src="${YELLOW.replace("h_80", "h_160")}">`, null],
    ["no images", "<html><body><p>Closed</p></body></html>", null],
  ])("%s", (_label, markup, expected) => {
    expect(findFlag(markup)).toBe(expected);
  });

  it.each([
    ["an unknown flag image", `<img src="${YELLOW.replace("yellow_weather_flag", "green_weather_flag")}">`],
    ["a page without images", "<html><body><h1>Access Denied</h1></body></html>"],
  ])('stores nothing, and never "No Flag", for %s', async (_label, markup) => {
    mockUpstream(html(markup));
    expect((await run())?.message).toBe("No known flag on the page; nothing stored");
    expect(await rows()).toEqual([]);
  });
});

describe("upstream failures store nothing", () => {
  it("fails on an HTTP error", async () => {
    mockUpstream(() => new Response("Service Unavailable", { status: 503 }));
    expect((await run())?.message).toBe("Flag page returned HTTP 503");
    expect(errors).toHaveBeenCalledWith("Flag page error, HTTP 503: Service Unavailable");
    expect(await rows()).toEqual([]);
  });

  it.each([401, 403, 429])("logs HTTP %i as BLOCKED", async (status) => {
    mockUpstream(() => new Response("<HTML><HEAD>\n<TITLE>Access Denied</TITLE>\n</HEAD></HTML>", { status }));
    expect((await run())?.message).toBe(`Flag page returned HTTP ${status}`);
    expect(errors).toHaveBeenCalledWith(
      `BLOCKED: the flag page refused the scraper, HTTP ${status}: <HTML><HEAD> <TITLE>Access Denied</TITLE> </HEAD></HTML>`,
    );
    expect(await rows()).toEqual([]);
  });

  it("times out a page that never answers", async () => {
    mockUpstream((signal) => new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(signal.reason))));
    await expect(scrape(env.FLAGS, TICK, 50)).rejects.toThrow(expect.objectContaining({ name: "TimeoutError" }));
    expect(await rows()).toEqual([]);
  });

  it("fails when the page cannot be reached", async () => {
    mockUpstream(() => Promise.reject(new TypeError("Network connection lost.")));
    expect((await run())?.message).toBe("Network connection lost.");
    expect(await rows()).toEqual([]);
  });
});

describe("writes", () => {
  it("continues Azure's ids instead of supplying one", async () => {
    await env.FLAGS.prepare("INSERT INTO flag_data (id, flag_type, date_time) VALUES (4280, 'Yellow Flag', '2026-12-15T20:00:00Z')").run();
    mockUpstream(html(page));
    await run();
    expect(await rows()).toEqual([
      { flag_type: "Yellow Flag", date_time: "2026-12-15T20:00:00Z", id: 4280 },
      { flag_type: "Double Red Flag", date_time: "2026-12-16T00:00:00Z", id: 4281 },
    ]);
  });

  it("stores the tick's scheduled time in UTC whole seconds", async () => {
    mockUpstream(html(page));
    await run(TICK + 789);
    expect(await rows()).toMatchObject([{ date_time: "2026-12-16T00:00:00Z" }]);
  });

  it("adds no second row when a run for the same tick is retried", async () => {
    mockUpstream(html(page));
    expect(await run()).toBeNull();
    expect(await run()).toBeNull();
    expect(await rows()).toEqual([{ flag_type: "Double Red Flag", date_time: "2026-12-16T00:00:00Z", id: 1 }]);
    expect(logs).toHaveBeenLastCalledWith("2026-12-16T00:00:00Z is already recorded; nothing stored");
  });

  it("relies on the unique index on date_time: a plain second insert fails", async () => {
    mockUpstream(html(page));
    await run();
    const duplicate = env.FLAGS.prepare("INSERT INTO flag_data (flag_type, date_time) VALUES ('Red Flag', '2026-12-16T00:00:00Z')");
    await expect(duplicate.run()).rejects.toThrow(/UNIQUE constraint failed: flag_data.date_time/);
  });

  it("adds a row for each new tick", async () => {
    mockUpstream(html(page));
    await run(TICK);
    await run(TICK + 4 * 3600_000);
    expect(await rows()).toMatchObject([{ date_time: "2026-12-16T00:00:00Z", id: 1 }, { date_time: "2026-12-16T04:00:00Z", id: 2 }]);
  });
});

it("the entry module exports only its handler, as workerd requires", () => {
  expect(Object.keys(entry)).toEqual(["default"]);
  expect(Object.keys(worker)).toEqual(["scheduled"]);
});
