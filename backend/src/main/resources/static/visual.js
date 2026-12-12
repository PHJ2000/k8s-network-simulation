import { STRATEGY, METRICS, whole, time, rate, format } from "./logic.js";
const ink = "#f1f6fb",
  muted = "#bdcbd9",
  green = "#6be2c8",
  apricot = "#ffc17c",
  accent = ["#63e3c1", "#91b9ff"];
const rect = (x, y, w, height, r, fill, stroke = "none") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${height}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
const text = (x, y, v, size = 14, color = ink, anchor = "start", bold = 500) =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${bold}">${v}</text>`;
const line = (d, color, width = 1, cls = "", dash = "") =>
  `<path d="${d}" stroke="${color}" stroke-width="${width}" class="${cls}" stroke-dasharray="${dash || "none"}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
const mesh = (x, y) =>
  [0, 1, 2, 3]
    .map((i) =>
      rect(
        x + (i % 2) * 9,
        y + (i > 1 ? 9 : 0),
        6.5,
        6.5,
        1.7,
        i === 1 ? green : "#a0b7cc",
      ),
    )
    .join("");
function wire(path, frames, peak, color) {
  if (!frames) return line(path, "#394d63", 1, "", "2 7");
  const thickness = 1.5 + 5.5 * Math.sqrt(frames / Math.max(1, peak));
  return (
    line(path, color + "52", thickness + 2) +
    line(path, color, Math.max(1.5, thickness * 0.55), "flow", "5 11")
  );
}
function group(box, x, y, index, profile, frames, compact) {
  const { nodes } = profile;
  const value = rate(frames);
  const number = format(value, value < 100 ? 1 : 0);
  if (compact) {
    return (
      rect(x, y, 82, 66, 10, "#22394c", "#40576c") +
      text(x + 41, y + 17, "그룹 " + (index + 1), 11.5, muted, "middle") +
      text(x + 41, y + 36, format(nodes) + "대", 14, ink, "middle", 670) +
      text(x + 41, y + 54, number + " Mbps", 11, green, "middle", 600)
    );
  }
  return (
    rect(x, y, box, 54, 10, "#213749", "#40546a") +
    mesh(x + 12, y + 12) +
    text(x + 38, y + 22, "그룹 " + (index + 1), 14, ink, "start", 650) +
    text(x + box - 12, y + 22, format(nodes) + "대", 13, muted, "end") +
    text(x + 38, y + 42, number + " Mbps", 13, green, "start", 600)
  );
}
function route(x, y, w, r, id, small) {
  const color = accent[id],
    label = "경로 " + (id ? "B" : "A");
  const busy = r.dropped > 0,
    disabled = r.capacity === 0;
  const fill = disabled ? "#fbbba0" : busy ? apricot : color;
  const state = disabled
    ? "중단"
    : busy
      ? "폐기 발생"
      : r.queued
        ? "대기 중"
        : "원활";
  const n = rate(r.delivered);
  const line1 = format(n, n < 10 ? 2 : 1) + " / " + format(rate(r.capacity), 2);
  const size = r.freeSlots + r.queued;
  const ratio = size ? r.queued / size : 0;
  const pad = small ? 12 : 16;
  return (
    rect(x, y, w, 108, 13, "#1b3145", busy ? "#af744d" : "#44627c") +
    rect(x + pad, y + 15, 8, 8, 2, color) +
    text(x + pad + 15, y + 24, label, 14, ink, "start", 680) +
    text(x + w - pad, y + 24, state, 12, fill, "end", 610) +
    text(x + pad, y + 49, line1, small ? 14 : 16, ink, "start", 680) +
    text(x + w - pad, y + 49, "Mbps", 11.5, muted, "end") +
    rect(x + pad, y + 61, w - pad * 2, 7, 3.5, "#354c61") +
    (ratio
      ? rect(x + pad, y + 61, Math.max(1, ratio * (w - pad * 2)), 7, 3.5, fill)
      : "") +
    text(x + pad, y + 91, "대기", 12, muted) +
    text(
      x + w - pad,
      y + 91,
      format(r.queued) + " / " + format(size),
      small ? 12 : 13,
      ink,
      "end",
      590,
    )
  );
}
function target(x, y, w, served, small) {
  const count = rate(served);
  const result = format(count, count < 100 ? 2 : 1);
  if (small) {
    return (
      rect(x, y, w, 54, 12, "#d8fbf1") +
      text(x + 15, y + 32, "수신", 14, "#116653", "start", 680) +
      text(x + w - 15, y + 33, result + " Mbps", 17, "#14443e", "end", 740)
    );
  }
  return (
    rect(x, y, w, 105, 16, "#d8fbf1") +
    text(x + w / 2, y + 28, "수신", 14, "#166052", "middle", 680) +
    text(x + w / 2, y + 62, result, 27, "#0d413a", "middle", 720) +
    text(x + w / 2, y + 86, "Mbps", 13, "#315a55", "middle")
  );
}
export function mapSvg(config, row, compact) {
  const t = whole(row),
    flows = row.toA.map((x, i) => [x, row.demand[i] - x]);
  const max = Math.max(1, ...flows.flat());
  const paths = [],
    elements = [];
  const viewBox = compact ? "0 0 360 350" : "0 0 800 292";
  const small = compact;
  for (let i = 0; i < 4; i++) {
    const x = small ? i * 92 + 1 : 3;
    const y = small ? 9 : i * 70 + 15;
    for (let j = 0; j < 2; j++) {
      const stop = small
        ? 89 + 182 * j + (i - 1.5) * 16
        : 82 + 130 * j + (i - 1.5) * 13;
      const path = small
        ? `M${x + 41} 75C${x + 41} 110 ${stop} 107 ${stop} 136`
        : `M154 ${y + 27}C232 ${y + 27} 240 ${stop} 302 ${stop}`;
      paths.push(wire(path, flows[i][j], max, accent[j]));
    }
    elements.push(group(151, x, y, i, config.sources[i], row.demand[i], small));
  }
  for (let j = 0; j < 2; j++) {
    const link = j ? row.b : row.a;
    const x = small ? j * 182 + 2 : 302,
      y = small ? 136 : 28 + 130 * j;
    elements.push(route(x, y, small ? 174 : 234, link, j, small));
    const path = small
      ? `M${x + 87} 244C${x + 87} 270 ${120 + 120 * j} 262 ${120 + 120 * j} 289`
      : `M536 ${y + 54}C597 ${y + 54} 597 ${126 + 41 * j} 647 ${126 + 41 * j}`;
    paths.push(
      wire(
        path,
        link.delivered,
        Math.max(row.a.delivered, row.b.delivered),
        accent[j],
      ),
    );
  }
  elements.push(
    small
      ? target(67, 289, 226, t.delivered, true)
      : target(647, 94, 150, t.delivered, false),
  );
  const desc = `수신 ${format(rate(t.delivered), 2)} Mbps. 경로 A와 B의 대기열은 각각 ${row.a.queued}개와 ${row.b.queued}개입니다.`;
  return `<svg viewBox="${viewBox}" role="img" aria-label="${desc}">${paths.join("")}${elements.join("")}</svg>`;
}

export function plot(result, kind, width, height) {
  const metric = METRICS[kind];
  const chart = result.runs.map((run) =>
    run.timeline.map((r) => metric.value(whole(r))),
  );
  const highest = Math.max(0, ...chart.flat().map((v) => v ?? 0));
  const base = Math.max(1, highest) / 4;
  const unit = 10 ** Math.floor(Math.log10(base));
  const step =
    ([1, 2, 2.5, 4, 5, 6, 8, 10].find((t) => unit * t >= base) || 10) * unit;
  const top = kind === "drop" ? Math.min(100, step * 4) : step * 4;
  const max = top.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  const left = Math.max(48, (max.length + metric.unit.length) * 7 + 10),
    right = width - 20;
  const floor = height - 28;
  const count = result.scenario.seconds;
  const x = (t) => Math.round((left + (t * (right - left)) / count) * 10) / 10;
  const y = (v) => Math.round((floor - (v / top) * (floor - 13)) * 10) / 10;
  const pieces = [];
  const phase = (a, b, color) =>
    rect(x(a), 13, x(b) - x(a), floor - 13, 0, color);
  const s = result.scenario;
  if (s.burstPercent > 100)
    pieces.push(phase(s.burstFrom, s.burstUntil, "#fff1e3"));
  if (s.remainingPercent < 100)
    pieces.push(phase(s.incidentFrom, s.incidentUntil, "#d9e8fc99"));
  for (let i = 0; i < 5; i++) {
    const val = (i * top) / 4;
    pieces.push(
      line(`M${left} ${y(val)}H${right}`, "#dae2ea"),
      text(
        left - 8,
        y(val) + 4,
        format(val, 2) + metric.unit,
        11.5,
        "#586980",
        "end",
      ),
    );
  }
  const intervals = Math.min(8, Math.max(2, Math.floor((right - left) / 62)));
  for (let i = 0; i <= intervals; i++) {
    const when = Math.round((i * count) / intervals);
    pieces.push(text(x(when), height - 5, time(when), 12, "#52677b", "middle"));
  }
  for (let j = 0; j < 3; j++) {
    let path = "",
      gap = true;
    for (const [i, value] of chart[j].entries()) {
      if (value === null) {
        gap = true;
        continue;
      }
      path += (gap ? "M" + x(i) + " " : "V") + y(value) + "H" + x(i + 1);
      gap = false;
    }
    if (path)
      pieces.push(
        line(
          path,
          STRATEGY[result.runs[j].strategy].color,
          j === 2 ? 2.8 : 2.1,
          "",
          ["6 4", "1 4", ""][j],
        ),
      );
  }
  return {
    svg: `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${pieces.join("")}<g id="focus-line"></g></svg>`,
    relative: (r) =>
      Math.max(
        0,
        Math.min(
          count - 1,
          Math.floor(((r * width - left) * count) / (right - left)),
        ),
      ),
    cursor: (pos) =>
      line(`M${x(pos + 0.5)} 12V${floor}`, "#283f59", 1.5, "", "3 4") +
      chart
        .map((series, i) =>
          series[pos] === null
            ? ""
            : `<circle cx="${x(pos + 0.5)}" cy="${y(series[pos])}" r="4.5" fill="${STRATEGY[result.runs[i].strategy].color}" stroke="white" stroke-width="1.5"/>`,
        )
        .join(""),
  };
}
