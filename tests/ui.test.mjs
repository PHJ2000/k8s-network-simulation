import test from "node:test";
import assert from "node:assert/strict";
import {
  comparison,
  PRESETS,
  validate,
  time,
  dropText,
  rate,
  whole,
  busiest,
  readConfig,
  snapshot,
  timelineCsv,
  reportCsv,
} from "../backend/src/main/resources/static/logic.js";
import { plot } from "../backend/src/main/resources/static/visual.js";

const original = {
  seconds: 90,
  seed: 41,
  sources: [
    { nodes: 84, kbps: 540 },
    { nodes: 60, kbps: 360 },
    { nodes: 48, kbps: 420 },
    { nodes: 40, kbps: 450 },
  ],
  capacityA: 100,
  capacityB: 90,
  bufferMs: 500,
  burstSource: 0,
  burstFrom: 18,
  burstUntil: 57,
  burstPercent: 260,
  affectedLink: 0,
  incidentFrom: 36,
  incidentUntil: 65,
  remainingPercent: 50,
};
const version = "gilmok/1";
const config = (over = {}) => ({ ...structuredClone(original), ...over });
const row = (t, na = 0, nb = 0, lost = 0) => ({
  second: t,
  demand: [na, nb, 0, 0],
  toA: [na, 0, 0, 0],
  a: {
    offered: na,
    delivered: na - lost,
    dropped: lost,
    capacity: 100,
    queued: 0,
    freeSlots: 25,
  },
  b: {
    offered: nb,
    delivered: nb,
    dropped: 0,
    capacity: 100,
    queued: 0,
    freeSlots: 25,
  },
});
const group = (number, n, lost = 0) => ({
  number,
  offered: n,
  delivered: n - lost,
  dropped: lost,
  queued: 0,
  p95Ms: n ? 0 : null,
  maxWaitMs: n ? 0 : null,
});
function example() {
  return {
    version,
    scenario: config(),
    runs: ["FIXED", "RATIO", "ADAPTIVE"].map((strategy) => ({
      strategy,
      summary: {
        ...group(undefined, 75, 3),
        weightedWaitMs: 0,
        peakQueue: 0,
        droppedSeconds: 1,
      },
      groups: [group(0, 20, 3), group(1, 55), group(2, 0), group(3, 0)],
      timeline: Array.from({ length: 90 }, (_, t) =>
        t === 1 ? row(1, 20, 55, 3) : row(t),
      ),
    })),
  };
}

test("presets round-trip as settings, without analytics or results", () => {
  for (const preset of Object.values(PRESETS)) {
    const s = config(preset);
    const value = snapshot({ version, scenario: s, runs: [1] });
    assert.deepEqual(readConfig(value), s);
    assert.deepEqual(Object.keys(JSON.parse(value)), ["version", "scenario"]);
  }
});
test("strict input, boundaries and whole 100ms intervals", () => {
  for (const fields of [
    { seconds: 301 },
    { seconds: 30 },
    { seed: "1" },
    { seed: 1.1 },
    { capacityB: 0 },
    { bufferMs: 1 },
    { bufferMs: 1050 },
    { burstFrom: 57 },
    { incidentUntil: 91 },
    { burstSource: -1 },
    { incidentFrom: 70 },
    { sources: null },
    { other: 0 },
    { sources: [{ nodes: 1, kbps: 10 }] },
    { sources: Array(4).fill({ nodes: 0, kbps: 30 }) },
    { sources: Array(4).fill({ nodes: 1, kbps: 2, extra: true }) },
  ])
    assert.throws(() => validate(config(fields)));
  const low = config({
    seconds: 30,
    seed: 1,
    burstUntil: 30,
    incidentFrom: 0,
    incidentUntil: 30,
    bufferMs: 0,
    remainingPercent: 0,
  });
  assert.deepEqual(validate(low), low);
  const high = config({
    seconds: 300,
    seed: 999999,
    capacityA: 1000,
    bufferMs: 2000,
    burstPercent: 500,
    sources: Array(4).fill({ nodes: 256, kbps: 10000 }),
  });
  assert.deepEqual(validate(high), high);
});
test("wrong version, unrecognized fields and malformed JSON are rejected", () => {
  for (const bad of [
    "null",
    "{",
    "[]",
    JSON.stringify({ scenario: original, version: "gilmok/2" }),
    JSON.stringify({ scenario: original, version, notes: 0 }),
  ])
    assert.throws(() => readConfig(bad));
});
test("presentation distinguishes no demand, tiny losses and no loss", () => {
  assert.equal(time(300), "05:00");
  assert.equal(time(4), "00:04");
  assert.equal(dropText(group(0, 0)), "—");
  assert.equal(dropText(group(0, 1)), "0%");
  assert.equal(dropText(group(0, 100000, 1)), "0.01% 미만");
  assert.equal(rate(5200, 2), 26);
});
test("jump uses earliest highest loss with offered volume fallback", () => {
  const t = [row(0, 45), row(1, 54, 2), row(2, 33, 3, 2), row(3, 33, 3, 2)];
  assert.equal(busiest({ timeline: t }), 2);
  assert.equal(busiest({ timeline: t.slice(0, 2) }), 1);
  assert.deepEqual(whole(t[2]), {
    offered: 36,
    delivered: 34,
    dropped: 2,
    queued: 0,
    capacity: 200,
  });
});
test("server answers are checked before replacing a successful comparison", () => {
  const orig = example();
  assert.equal(comparison(orig, config()), orig);
  assert.throws(() => comparison(orig, config({ seed: 900 })));
  for (const change of [
    (r) => r.runs.pop(),
    (r) => r.runs[0].timeline.pop(),
    (r) => (r.runs[0].strategy = "other"),
    (r) => (r.runs[2].groups[0].p95Ms = 900),
    (r) => r.runs[1].timeline[1].b.queued++,
    (r) => r.runs[1].timeline[1].toA[0]++,
    (r) => r.runs[0].summary.delivered++,
  ]) {
    const value = example();
    change(value);
    assert.throws(() => comparison(value, config()));
  }
});
test("CSV keeps group and total rows distinct with null wait values blank", () => {
  const csv = reportCsv(example())
    .slice(1)
    .trimEnd()
    .split("\r\n")
    .map((s) => s.split(","));
  assert.equal(csv.length, 16);
  assert.ok(csv.every((r) => r.length === 13));
  assert.deepEqual(csv[1], [
    "FIXED",
    "all",
    "90",
    "75",
    "72",
    "3",
    "0",
    "4.000000",
    "0.008000",
    "0",
    "0",
    "0",
    "1",
  ]);
  assert.deepEqual(csv[5].slice(7), ["", "0.000000", "", "", "", ""]);
});
test("CSV splits routed groups and reports both links for every second", () => {
  const csv = timelineCsv(example())
    .slice(1)
    .trimEnd()
    .split("\r\n")
    .map((s) => s.split(","));
  assert.ok(csv.every((r) => r.length === 12));
  assert.equal(csv.length, 541);
  assert.deepEqual(csv[3].slice(-4), ["20", "0", "0", "0"]);
  assert.deepEqual(csv[4].slice(-4), ["0", "55", "0", "0"]);
  assert.deepEqual(csv.at(-1).slice(0, 3), ["ADAPTIVE", "89", "B"]);
});
test("charts omit undefined rates, clamp selection and scale without infinities", () => {
  for (const kind of ["drop", "rate", "queue"])
    for (const size of [242, 980]) {
      const g = plot(example(), kind, size, 184);
      assert.equal(g.relative(-1), 0);
      assert.equal(g.relative(2), 89);
      assert.doesNotMatch(g.svg + g.cursor(1), /NaN|undefined|Infinity/);
      assert.equal(g.cursor(0).includes("<circle"), kind !== "drop");
    }
});
