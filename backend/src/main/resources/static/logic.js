export const STRATEGY = {
  FIXED: {
    label: "고정 경로",
    color: "#9c5516",
    about:
      "그룹 1·2는 A로, 3·4는 B로 보냅니다. 용량이 바뀌어도 배정은 같습니다.",
  },
  RATIO: {
    label: "용량 비례",
    color: "#5149b3",
    about: "처음 설정한 A와 B의 용량 비율에 따라 모든 그룹의 수요를 나눕니다.",
  },
  ADAPTIVE: {
    label: "대기열 반영",
    color: "#007763",
    about:
      "100ms마다 남은 대기열과 현재 용량을 보고 두 경로의 예상 처리 시간을 맞춥니다.",
  },
};
export const METRICS = {
  drop: {
    label: "폐기율",
    unit: "%",
    value: (o) => (o.offered ? (100 * o.dropped) / o.offered : null),
  },
  queue: { label: "남은 대기열", unit: "개", value: (o) => o.queued },
  rate: { label: "처리량", unit: " Mbps", value: (o) => o.delivered / 100 },
};
export const PRESETS = {
  peak: {},
  outage: {
    capacityA: 95,
    capacityB: 130,
    remainingPercent: 0,
    incidentFrom: 25,
    incidentUntil: 48,
    burstSource: 2,
    burstFrom: 38,
    burstUntil: 68,
    burstPercent: 175,
  },
  quiet: {
    capacityA: 200,
    capacityB: 200,
    remainingPercent: 100,
    burstPercent: 110,
  },
  overload: {
    capacityA: 68,
    capacityB: 62,
    burstSource: 4,
    burstFrom: 10,
    burstUntil: 58,
    burstPercent: 265,
    affectedLink: 1,
    incidentFrom: 22,
    incidentUntil: 77,
    remainingPercent: 65,
  },
};
export const FIELDS = {
  seconds: ["기간(초)", 30, 300],
  seed: ["시드", 1, 999999],
  capacityA: ["경로 A (Mbps)", 1, 1000],
  capacityB: ["경로 B (Mbps)", 1, 1000],
  bufferMs: ["대기열(ms)", 0, 2000, 100],
  burstSource: ["집중 그룹", 0, 4],
  burstFrom: ["시작(초)", 0, 299],
  burstUntil: ["종료(초)", 1, 300],
  burstPercent: ["수요(%)", 100, 500],
  affectedLink: ["변경 경로", 0, 1],
  incidentFrom: ["시작(초)", 0, 299],
  incidentUntil: ["종료(초)", 1, 300],
  remainingPercent: ["유지 용량(%)", 0, 100],
};
export const SOURCES = {
  nodes: ["노드 수", 0, 256],
  kbps: ["노드당 kbps", 0, 10000],
};
export const h = (value) =>
  String(value ?? "").replace(
    /[<>"&']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "&": "&amp;" })[
        c
      ],
  );
export const format = (n, precision = 0) =>
  n == null
    ? "—"
    : n.toLocaleString("ko-KR", { maximumFractionDigits: precision });
export const time = (sec) =>
  String(Math.floor(sec / 60)).padStart(2, "0") +
  ":" +
  String(sec % 60).padStart(2, "0");
export const drop = (n) => (n.offered ? (n.dropped / n.offered) * 100 : null);
export const rate = (total, duration = 1) => total / 100 / duration;
export const dropText = (n) =>
  !n.offered
    ? "—"
    : n.dropped > 0 && drop(n) < 0.01
      ? "0.01% 미만"
      : format(drop(n), 2) + "%";
export const waitText = (t) => (t == null ? "—" : format(t) + " ms");
export function whole(row) {
  const { a, b } = row;
  return {
    offered: a.offered + b.offered,
    delivered: a.delivered + b.delivered,
    dropped: a.dropped + b.dropped,
    queued: a.queued + b.queued,
    capacity: a.capacity + b.capacity,
  };
}
export function busiest(run) {
  const scores = run.timeline.map((row) => whole(row).dropped);
  if (Math.max(...scores) > 0) return scores.indexOf(Math.max(...scores));
  const volume = run.timeline.map((row) => whole(row).offered);
  return volume.indexOf(Math.max(...volume));
}
function fields(value, shape, label, extra = []) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (k) => !Object.hasOwn(shape, k) && !extra.includes(k),
    )
  ) {
    throw Error(label + "의 항목을 확인하세요.");
  }
  const out = {};
  for (const [key, [name, min, max, step = 1]] of Object.entries(shape)) {
    const n = value[key];
    if (!Number.isInteger(n) || n < min || n > max || (n - min) % step !== 0) {
      throw Error(
        label +
          " · " +
          name +
          "은 " +
          format(min) +
          "~" +
          format(max) +
          " 범위의 " +
          step +
          " 간격 정수입니다.",
      );
    }
    out[key] = n;
  }
  return out;
}
export function validate(raw) {
  const s = fields(raw, FIELDS, "실험", ["sources"]);
  if (!Array.isArray(raw.sources) || raw.sources.length !== 4)
    throw Error("네 개의 가상 노드 그룹이 필요합니다.");
  s.sources = raw.sources.map((g, i) => fields(g, SOURCES, "그룹 " + (i + 1)));
  if (!s.sources.some((g) => g.nodes))
    throw Error("노드가 최소 한 개는 있어야 합니다.");
  if (!(s.burstFrom < s.burstUntil && s.burstUntil <= s.seconds))
    throw Error("수요 집중은 시작보다 늦게, 실험 종료 안에 끝나야 합니다.");
  if (!(s.incidentFrom < s.incidentUntil && s.incidentUntil <= s.seconds))
    throw Error("용량 변경은 시작보다 늦게, 실험 종료 안에 끝나야 합니다.");
  return s;
}
export function readConfig(text) {
  const raw = JSON.parse(text);
  if (
    raw?.version !== "gilmok/1" ||
    Object.keys(raw).some((key) => !["scenario", "version"].includes(key))
  )
    throw Error("길목 1.0 설정 파일만 불러올 수 있습니다.");
  return validate(raw.scenario);
}
export const snapshot = (result) =>
  JSON.stringify(
    { version: result.version, scenario: validate(result.scenario) },
    null,
    2,
  ) + "\n";
const csv = (rows) =>
  "\ufeff" +
  rows.map((r) => r.map((v) => v ?? "").join(",")).join("\r\n") +
  "\r\n";
export function timelineCsv(result) {
  const rows = [
    [
      "strategy",
      "second",
      "link",
      "capacity_frames",
      "link_offered",
      "link_delivered",
      "link_dropped",
      "link_queued",
      "group1_offer",
      "group2_offer",
      "group3_offer",
      "group4_offer",
    ],
  ];
  for (const run of result.runs)
    for (const tick of run.timeline) {
      for (const [id, key] of ["a", "b"].entries()) {
        const link = tick[key];
        rows.push([
          run.strategy,
          tick.second,
          key.toUpperCase(),
          link.capacity,
          link.offered,
          link.delivered,
          link.dropped,
          link.queued,
          ...tick.demand.map((n, i) =>
            id === 0 ? tick.toA[i] : n - tick.toA[i],
          ),
        ]);
      }
    }
  return csv(rows);
}
export function reportCsv(result) {
  const rows = [
    [
      "strategy",
      "group",
      "seconds",
      "offered",
      "delivered",
      "dropped",
      "queued",
      "drop_pct",
      "throughput_mbps",
      "p95_ms",
      "max_wait_ms",
      "peak_queue",
      "seconds_with_drop",
    ],
  ];
  for (const run of result.runs)
    for (const g of [run.summary, ...run.groups]) {
      rows.push([
        run.strategy,
        g.number == null ? "all" : g.number + 1,
        result.scenario.seconds,
        g.offered,
        g.delivered,
        g.dropped,
        g.queued,
        drop(g)?.toFixed(6),
        rate(g.delivered, result.scenario.seconds).toFixed(6),
        g.p95Ms,
        g.delivered ? g.maxWaitMs : null,
        g.peakQueue,
        g.droppedSeconds,
      ]);
    }
  return csv(rows);
}

// Fail closed on an incompatible or truncated server answer. The last valid
// comparison must remain available to scrub and export even after a retry.
export function comparison(value, input) {
  const fail = () => {
    throw Error("서버 결과가 올바르지 않습니다. 버전을 확인해 주세요.");
  };
  const numbers = (obj, keys) => {
    if (!obj || keys.some((k) => !Number.isSafeInteger(obj[k]) || obj[k] < 0))
      fail();
  };
  const counts = ["offered", "delivered", "dropped", "queued"];
  const summary = (g) => {
    numbers(g, counts);
    if (g.offered !== g.delivered + g.dropped + g.queued) fail();
    if (g.delivered) {
      numbers(g, ["p95Ms", "maxWaitMs"]);
      if (g.p95Ms > g.maxWaitMs) fail();
    } else if (g.p95Ms !== null || g.maxWaitMs !== null) fail();
  };
  if (
    value?.version !== "gilmok/1" ||
    !Array.isArray(value.runs) ||
    value.runs.length !== 3
  )
    fail();
  if (
    JSON.stringify(validate(value.scenario)) !== JSON.stringify(validate(input))
  )
    fail();
  for (const [index, r] of value.runs.entries()) {
    if (
      r?.strategy !== Object.keys(STRATEGY)[index] ||
      !Array.isArray(r.groups) ||
      r.groups.length !== 4 ||
      !Array.isArray(r.timeline) ||
      r.timeline.length !== input.seconds
    )
      fail();
    summary(r.summary);
    numbers(r.summary, ["weightedWaitMs", "peakQueue", "droppedSeconds"]);
    r.groups.forEach((g, i) => {
      summary(g);
      if (g.number !== i) fail();
    });
    for (const key of counts)
      if (r.groups.reduce((n, g) => n + g[key], 0) !== r.summary[key]) fail();
    let pending = [0, 0];
    const totals = { offered: 0, delivered: 0, dropped: 0, queued: 0 };
    r.timeline.forEach((t, k) => {
      if (t?.second !== k) fail();
      for (const arr of [t.demand, t.toA]) {
        if (!Array.isArray(arr) || arr.length !== 4) fail();
        numbers(arr, [0, 1, 2, 3]);
      }
      if (
        t.demand.some(
          (n, i) => n < t.toA[i] || n !== value.runs[0].timeline[k].demand[i],
        )
      )
        fail();
      [t.a, t.b].forEach((link, i) => {
        numbers(link, [...counts, "capacity", "freeSlots"]);
        if (
          link.delivered > link.capacity ||
          link.offered + pending[i] !==
            link.delivered + link.dropped + link.queued
        )
          fail();
        if (
          link.offered !==
          t.demand.reduce((sum, n, g) => sum + (i ? n - t.toA[g] : t.toA[g]), 0)
        )
          fail();
        pending[i] = link.queued;
        for (const key of ["offered", "delivered", "dropped"])
          totals[key] += link[key];
      });
    });
    totals.queued = pending[0] + pending[1];
    if (counts.some((key) => totals[key] !== r.summary[key])) fail();
  }
  return value;
}
