import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import {
  readConfig,
  busiest,
} from "../backend/src/main/resources/static/logic.js";

const url = new URL(process.env.GILMOK_URL || "http://127.0.0.1:8827/");
assert.ok(
  url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname),
);
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
});
async function test(width) {
  const page = await browser.newPage({
    viewport: { width, height: 850 },
    acceptDownloads: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (req) => {
    if (
      !req.url().startsWith("blob:") &&
      new URL(req.url()).origin !== url.origin
    )
      errors.push(req.url());
  });
  const click = (id) => page.locator("#" + id).click();
  const text = (id) => page.locator("#" + id).textContent();
  async function run(action) {
    const pending = page.waitForResponse(
      (r) => r.url().endsWith("/api/compare") && r.status() === 200,
    );
    await action();
    const json = await (await pending).json();
    await page.locator("#busy").waitFor({ state: "hidden" });
    await page.locator("#chart svg").waitFor();
    assert.ok(await page.locator("#error").isHidden());
    assert.ok(await page.locator("#dialog").isHidden());
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.doesNotMatch(await text("ready"), /NaN|Infinity|undefined/);
    return json;
  }
  const select = (key) => run(() => page.selectOption("#example", key));
  const upload = async (bytes) => {
    await page.setInputFiles("#file", {
      name: "check.json",
      mimeType: "application/json",
      buffer: bytes,
    });
    await click("run");
  };
  const download = async (key) => {
    const ready = page.waitForEvent("download");
    await click("file-" + key);
    const file = await ready;
    return readFile(await file.path());
  };
  const initial = await run(() => page.goto(url.href));
  assert.deepEqual(
    initial.runs.map((r) => r.summary.dropped),
    [267403, 90710, 69640],
  );
  const pos = () => page.inputValue("#position").then(Number);
  assert.equal(await pos(), busiest(initial.runs[2]));
  const anchor = await pos();
  await page.click("[data-policy=FIXED]");
  assert.equal(await pos(), anchor);
  assert.match(await text("group-title"), /고정 경로/);
  await click("jump");
  assert.equal(await pos(), busiest(initial.runs[0]));
  await page.locator("#position").press("Home");
  assert.ok(await page.isDisabled("#prev"));
  await click("next");
  assert.equal(await pos(), 1);
  await click("prev");
  assert.equal(await pos(), 0);
  await page.selectOption("#speed", "8");
  await click("play");
  await page.waitForFunction(
    () => Number(document.querySelector("#position").value) >= 2,
  );
  await click("play");
  assert.equal(await page.getAttribute("#play", "aria-label"), "재생");
  await page.locator("#position").press("End");
  await click("prev");
  await click("play");
  await page.waitForSelector("#play[aria-label=재생]");
  assert.ok(await page.isDisabled("#next"));
  for (const [metric, title] of [
    ["queue", "남은 대기열"],
    ["rate", "처리량"],
    ["drop", "폐기율"],
  ]) {
    await page.click("[data-metric=" + metric + "]");
    assert.ok((await text("chart-title")).includes(title));
  }
  await click("chart");
  assert.ok((await pos()) > 0 && (await pos()) < 89);
  await page.route(
    "**/api/compare",
    (route) => route.fulfill({ status: 429, body: "{}" }),
    { times: 1 },
  );
  await page.selectOption("#example", "outage");
  await page.waitForSelector("#error");
  assert.match(await text("error"), /마지막 성공/);
  assert.equal(await page.inputValue("#example"), "peak");
  const outage = await run(() => click("retry"));
  assert.equal(await page.inputValue("#example"), "outage");
  assert.equal(outage.scenario.remainingPercent, 0);
  assert.ok(outage.runs[0].summary.maxWaitMs >= 23000);
  assert.equal(outage.runs[2].timeline[30].a.offered, 0);
  assert.equal(outage.runs[2].summary.dropped, 0);
  await page.route(
    "**/api/compare",
    (route) =>
      route.fulfill({ json: { ...initial, runs: initial.runs.slice(0, 2) } }),
    { times: 1 },
  );
  await page.selectOption("#example", "quiet");
  await page.waitForSelector("#error");
  assert.match(await text("error"), /서버 결과/);
  assert.equal(await page.inputValue("#example"), "outage");
  const quiet = await run(() => click("retry"));
  assert.ok(quiet.runs.every((r) => r.summary.dropped === 0));
  const overload = await select("overload");
  assert.ok(overload.runs.every((r) => r.summary.dropped > 0));
  await click("edit");
  await page.fill("#param-seconds", "30");
  await click("run");
  assert.match(await text("dialogError"), /종료/);
  await page.fill("#param-seconds", "300");
  await page.fill("#param-seed", "999999");
  await page.fill("#param-burstPercent", "500");
  await page.fill("#param-bufferMs", "2000");
  for (let i = 0; i < 4; i++) {
    await page.fill("#src-" + i + "-kbps", "10000");
    await page.fill("#src-" + i + "-nodes", "256");
  }
  const custom = await run(() => click("run"));
  assert.match(await text("caption"), /1,024/);
  assert.equal(await page.inputValue("#example"), "custom");
  await click("export");
  const saved = await download("settings");
  assert.deepEqual(readConfig(saved.toString()), custom.scenario);
  const groups = (await download("groups"))
    .toString()
    .trim()
    .split("\r\n")
    .map((r) => r.split(","));
  const links = (await download("time"))
    .toString()
    .trim()
    .split("\r\n")
    .map((r) => r.split(","));
  assert.equal(links.length, 1801);
  assert.equal(groups.length, 16);
  let ri = 1,
    gi = 1;
  for (const r of custom.runs) {
    for (const s of [r.summary, ...r.groups]) {
      const cells = groups[gi++];
      assert.equal(cells[0], r.strategy);
      assert.deepEqual(cells.slice(3, 7).map(Number), [
        s.offered,
        s.delivered,
        s.dropped,
        s.queued,
      ]);
      assert.equal(cells[10], String(s.maxWaitMs ?? ""));
    }
    for (const t of r.timeline) {
      for (const key of ["a", "b"]) {
        const l = t[key],
          cells = links[ri++];
        assert.deepEqual(cells.slice(0, 3), [
          r.strategy,
          String(t.second),
          key.toUpperCase(),
        ]);
        assert.deepEqual(cells.slice(3, 8).map(Number), [
          l.capacity,
          l.offered,
          l.delivered,
          l.dropped,
          l.queued,
        ]);
        assert.equal(
          cells
            .slice(8)
            .map(Number)
            .reduce((a, b) => a + b),
          l.offered,
        );
      }
    }
  }
  await page.keyboard.press("Escape");
  await select("peak");
  await click("import");
  await upload(Buffer.alloc(4097));
  assert.match(await text("dialogError"), /4 KiB/);
  await upload(Buffer.from([255, 254, 255]));
  await page.getByText("UTF-8 JSON 파일을 확인하세요.").waitFor();
  await upload(saved);
  await page.waitForSelector("#param-seed");
  const replay = await run(() => click("run"));
  assert.deepEqual(replay, custom);
  await click("duplicate");
  for (let i = 0; i < 4; i++) await page.fill("#src-" + i + "-kbps", "0");
  await run(() => click("run"));
  assert.match(await text("groups"), /수요 없음/);
  assert.equal(await page.locator(".option strong").first().textContent(), "—");
  await click("help");
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "OK",
    width,
    "px · playback, retry, custom settings, 1815 exported rows, import and zero demand",
  );
}
try {
  for (const width of [1376, 390, 320]) await test(width);
} finally {
  await browser.close();
}
