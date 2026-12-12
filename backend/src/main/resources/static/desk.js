import {
  STRATEGY,
  METRICS,
  PRESETS,
  FIELDS,
  SOURCES,
  format,
  time,
  rate,
  whole,
  dropText,
  waitText,
  busiest,
  validate,
  comparison,
  readConfig,
  snapshot,
  timelineCsv,
  reportCsv,
} from "./logic.js";
import { mapSvg, plot } from "./visual.js";

const $ = (id) => document.getElementById(id);
const shapes = {
  lab: "M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7 14h10",
  edit: "M3 7h8m5 0h5M3 17h3m5 0h10M16 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  open: "M3 18V5h7l2 3h9v4M3 20l3-8h16l-3 8H3Z",
  save: "M4 4h12l4 4v12H4ZM8 4v6h8V4M8 20v-6h8v6",
  close: "m6 6 12 12M6 18 18 6",
  help: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3v.2",
  check: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0Zm-15 0 3 3 7-7",
  next: "M18 5v14M6 5l9 7-9 7Z",
  back: "M6 5v14M18 5l-9 7 9 7Z",
  play: "M7 4v16l13-8Z",
  pause: "M8 5v14M16 5v14",
  pin: "M13 2 4 14h7l-1 8 10-13h-8Z",
  table: "M3 4h18v16H3ZM3 9h18M3 14h18M9 9v11m6-11v11",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6Zm11-3h1",
  code: "M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18",
};
const icon = (key) =>
  `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="${key === "play" ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${key === "pause" ? 4 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[key]}"/></svg>`;
document
  .querySelectorAll("[data-i]")
  .forEach((n) => (n.outerHTML = icon(n.dataset.i)));
const dialog = $("dialog");
let base = null,
  result = null,
  kind = "drop",
  selected = "ADAPTIVE",
  sec = 0,
  interval = null,
  graph = null,
  active = "peak",
  lastRequest = null,
  waiting = false,
  frameNo = 0,
  toastId = 0;
const current = () => result.runs.find((r) => r.strategy === selected);
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastId);
  toastId = setTimeout(() => ($("toast").hidden = true), 3700);
}
function showModal(title, body) {
  stop();
  $("dialogTitle").textContent = title;
  $("dialogBody").innerHTML = body;
  $("dialogError").textContent = "";
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  if ($("cancel")) $("cancel").onclick = () => dialog.close();
}
function showError(text) {
  if (dialog.open) {
    $("dialogError").textContent = text;
    $("dialogError").focus();
  } else {
    $("error").querySelector("span").textContent = text;
    $("error").hidden = false;
  }
}
function lock(on) {
  waiting = on;
  $("ready").inert = on;
  $("retry").disabled = on;
  $("busy").hidden = !on;
  $("edit").disabled = on || !result;
  $("example").disabled = on || !base;
  $("export").disabled = on || !result;
  $("import").disabled = on;
  $("help").disabled = on;
  $("close").disabled = on;
  if (dialog.open)
    dialog
      .querySelectorAll("button,input,select")
      .forEach((el) => (el.disabled = on));
}
async function fetchLab(path, body) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : null,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw Error(
      response.status === 429
        ? "다른 계산이 진행 중입니다. 잠시 뒤 다시 시도하세요."
        : response.status === 422
          ? "실험 설정의 항목과 허용 범위를 확인하세요."
          : "실험 서버에 연결하지 못했습니다.",
    );
  return response.json();
}
async function execute(config = null, name = "peak") {
  if (waiting) return;
  stop();
  $("error").hidden = true;
  const previous = result;
  lastRequest = { config, name };
  lock(true);
  try {
    if (!base) base = validate(await fetchLab("example"));
    const input = validate(config || base);
    result = comparison(await fetchLab("compare", input), input);
    active = name;
    if (dialog.open) dialog.close();
    render();
    if (previous && name === "custom")
      toast("세 정책을 같은 조건으로 다시 계산했습니다.");
  } catch (error) {
    result = previous;
    $("example").value = active;
    showError(
      (error instanceof TypeError || error.name === "TimeoutError"
        ? "서버 연결을 확인한 뒤 다시 시도하세요."
        : error.message) + (result ? " 마지막 성공 결과를 유지합니다." : ""),
    );
  } finally {
    lock(false);
  }
}
function render() {
  $("ready").hidden = false;
  const s = result.scenario;
  if (active === "custom" && !$("custom")) {
    const option = new Option("직접 설정", "custom");
    option.id = "custom";
    $("example").add(option);
  } else if (active !== "custom") $("custom")?.remove();
  $("example").value = active;
  $("caption").textContent =
    `가상 노드 ${format(s.sources.reduce((n, g) => n + g.nodes, 0))}대 · 경로 A ${s.capacityA} Mbps · 경로 B ${s.capacityB} Mbps · 시드 ${s.seed}`;
  $("period").textContent = s.seconds + "초 전체";
  $("position").max = String(s.seconds - 1);
  const block = (a, b, color) =>
    `<rect x="${(a * 100) / s.seconds}" y="0" width="${((b - a) * 100) / s.seconds}" height="9" rx="0.7" fill="${color}"/>`;
  $("marks").innerHTML =
    (s.burstPercent > 100 ? block(s.burstFrom, s.burstUntil, "#ffdfb6") : "") +
    (s.remainingPercent < 100
      ? block(s.incidentFrom, s.incidentUntil, "#c7dbf7ba")
      : "");
  $("basis").textContent =
    `기간 ${s.seconds}초 · 시드 ${s.seed} · 경로 A/B ${s.capacityA}/${s.capacityB} Mbps · 대기열 ${s.bufferMs} ms 기준. ` +
    s.sources
      .map((g, i) => `그룹 ${i + 1}은 ${g.nodes}대 × ${format(g.kbps)} kbps`)
      .join(", ") +
    ". " +
    (s.burstPercent === 100
      ? "수요 증가 없음. "
      : `${s.burstFrom}~${s.burstUntil}초에 ${s.burstSource === 4 ? "전체" : "그룹 " + (s.burstSource + 1)} 수요를 ${s.burstPercent}%로 설정했습니다. `) +
    (s.remainingPercent === 100
      ? "용량 감소 없음."
      : `${s.incidentFrom}~${s.incidentUntil}초에 경로 ${s.affectedLink ? "B" : "A"} 용량을 ${s.remainingPercent}%로 제한했습니다.`);
  sec = busiest(current());
  options();
  totals();
  chart();
  update(sec);
}
function options() {
  $("options").innerHTML = result.runs
    .map((run) => {
      const { summary: s, strategy: k } = run;
      return `<button class="option ${k}" aria-pressed="${selected === k}" data-policy="${k}">
   <span class="option-top"><span class="key">${STRATEGY[k].label}</span>${k === selected ? icon("check") : ""}</span>
   <strong>${dropText(s)}</strong>
   <span class="option-summary"><span>${format(rate(s.delivered, result.scenario.seconds), 2)} Mbps</span><span>P95 ${waitText(s.p95Ms)}</span></span>
   </button>`;
    })
    .join("");
  $("options")
    .querySelectorAll("button")
    .forEach(
      (el) =>
        (el.onclick = () => {
          selected = el.dataset.policy;
          options();
          totals();
          update(sec);
          $("options")
            .querySelector("[aria-pressed=true]")
            .focus({ preventScroll: true });
        }),
    );
  $("explain-policy").textContent = STRATEGY[selected].about;
  $("policy").textContent = STRATEGY[selected].label;
}
function totals() {
  const columns = [
    ["생성", (s) => format(s.offered)],
    ["전달", (s) => format(s.delivered)],
    ["폐기", (s) => format(s.dropped)],
    ["종료 시 대기", (s) => format(s.queued)],
    ["폐기율", dropText],
    ["폐기가 있던 구간", (s) => s.droppedSeconds + "초"],
    [
      "평균 대기",
      (s) =>
        s.delivered ? format(s.weightedWaitMs / s.delivered, 1) + " ms" : "—",
    ],
    ["P95 대기", (s) => waitText(s.p95Ms)],
    ["최장 대기", (s) => (s.delivered ? waitText(s.maxWaitMs) : "—")],
    ["최대 대기열", (s) => format(s.peakQueue)],
  ];
  const row = (tag, func) =>
    result.runs
      .map(
        (run) =>
          `<${tag} class="${run.strategy}" data-selected="${selected === run.strategy}">${func(run)}</${tag}>`,
      )
      .join("");
  $("summary").innerHTML =
    '<table><thead><tr><th scope="col">지표</th>' +
    row("th", (r) => STRATEGY[r.strategy].label) +
    "</tr></thead><tbody>" +
    columns
      .map(
        ([label, fn]) =>
          '<tr><th scope="row">' +
          label +
          "</th>" +
          row("td", (r) => fn(r.summary)) +
          "</tr>",
      )
      .join("") +
    "</tbody></table>";
  const run = current(),
    s = run.summary;
  $("conservation").textContent =
    `${STRATEGY[selected].label} · 생성 ${format(s.offered)} = 전달 ${format(s.delivered)} + 폐기 ${format(s.dropped)} + 대기 ${format(s.queued)} 프레임`;
  $("group-title").textContent = STRATEGY[selected].label + " · 그룹별 전달률";
  $("groups").className = selected;
  $("groups").innerHTML = run.groups
    .map((g) => {
      const percent = g.offered ? (g.delivered * 100) / g.offered : 0;
      return `<div><div class="group-line"><strong>그룹 ${g.number + 1} · ${g.offered ? format(percent, 2) + "%" : "수요 없음"}</strong><span>폐기 ${format(g.dropped)} · P95 ${waitText(g.p95Ms)}</span></div><progress aria-label="그룹 ${g.number + 1} 전달률" max="100" value="${percent}"></progress></div>`;
    })
    .join("");
  $("jump").innerHTML =
    icon("pin") + (s.dropped ? "폐기량 최대 시점" : "수요 최대 시점");
}
function chart(event) {
  if (!result) return;
  const printing = event?.type === "beforeprint" || matchMedia("print").matches;
  const width = printing
    ? 672
    : Math.max(242, Math.floor($("chart").clientWidth));
  const height = printing ? 149 : 184;
  graph = plot(result, kind, width, height);
  $("chart-title").textContent = "시간별 " + METRICS[kind].label;
  $("chart").innerHTML = graph.svg;
  update(sec, printing);
}
function update(second, printing = false) {
  if (!result || !graph) return;
  const s = result.scenario;
  sec = Math.max(0, Math.min(s.seconds - 1, second));
  const item = current().timeline[sec],
    stats = whole(item);
  $("position").value = String(sec);
  $("clock").textContent = time(sec) + " / " + time(s.seconds);
  $("position").setAttribute(
    "aria-valuetext",
    `${sec}초에서 ${sec + 1}초 사이, 전달 ${format(stats.delivered)}, 폐기 ${format(stats.dropped)}`,
  );
  $("prev").disabled = sec === 0;
  $("next").disabled = sec === s.seconds - 1;
  const burst =
    sec >= s.burstFrom && sec < s.burstUntil && s.burstPercent !== 100;
  const incident =
    sec >= s.incidentFrom &&
    sec < s.incidentUntil &&
    s.remainingPercent !== 100;
  $("signals").innerHTML =
    (burst ? '<span class="peak">수요 ' + s.burstPercent + "%</span>" : "") +
    (incident
      ? `<span class="incident">${s.affectedLink ? "B" : "A"} 용량 ${s.remainingPercent}%</span>`
      : "") +
    (!burst && !incident ? "<span>기본 조건</span>" : "");
  $("map").innerHTML = mapSvg(s, item, !printing && $("map").clientWidth < 590);
  const number = (title, n, unit, flag = false) =>
    `<div><small>${title}</small><b class="${flag ? "warning" : ""}">${n}<span>${unit}</span></b></div>`;
  $("moment").innerHTML =
    number(time(sec) + " 수요", format(rate(stats.offered), 2), "Mbps") +
    number("전달", format(stats.delivered), "프레임") +
    number("폐기", format(stats.dropped), "프레임", stats.dropped > 0) +
    number("남은 대기열", format(stats.queued), "프레임");
  const metric = METRICS[kind];
  $("legend").innerHTML =
    result.runs
      .map((run) => {
        const n = metric.value(whole(run.timeline[sec]));
        return `<span class="legend-item ${run.strategy}"><span class="trace-line"></span>${STRATEGY[run.strategy].label}<strong>${kind === "drop" ? dropText(whole(run.timeline[sec])) : n == null ? "—" : format(n, 2) + metric.unit}</strong></span>`;
      })
      .join("") +
    (s.burstPercent > 100 ? '<span class="track-hint">수요 집중</span>' : "") +
    (s.remainingPercent < 100
      ? '<span class="track-hint second">용량 감소</span>'
      : "");
  $("focus-line").innerHTML = graph.cursor(sec);
}
function stop() {
  clearInterval(interval);
  interval = null;
  $("play").setAttribute("aria-label", "재생");
  $("play").innerHTML = icon("play");
  $("map").classList.remove("playing");
}
function play() {
  if (!result) return;
  if (sec === result.scenario.seconds - 1) update(0);
  $("map").classList.add("playing");
  $("play").setAttribute("aria-label", "일시 정지");
  $("play").innerHTML = icon("pause");
  interval = setInterval(
    () => {
      update(sec + 1);
      if (sec === result.scenario.seconds - 1) stop();
    },
    1000 / Number($("speed").value),
  );
}
function seek(n) {
  stop();
  update(n);
}
$("play").onclick = () => (interval ? stop() : play());
$("prev").onclick = () => seek(sec - 1);
$("next").onclick = () => seek(sec + 1);
$("speed").onchange = () => {
  if (interval) {
    stop();
    play();
  }
};
$("jump").onclick = () => {
  seek(busiest(current()));
  $("position").focus({ preventScroll: true });
  $("map").scrollIntoView({ block: "center" });
};
$("position").oninput = (e) => seek(e.target.valueAsNumber);
$("example").onchange = () => {
  const key = $("example").value;
  if (Object.hasOwn(PRESETS, key)) execute({ ...base, ...PRESETS[key] }, key);
};
$("chart").onclick = (e) => {
  const box = $("chart").getBoundingClientRect();
  seek(graph.relative((e.clientX - box.left) / box.width));
};
document.querySelectorAll("[data-metric]").forEach(
  (button) =>
    (button.onclick = () => {
      kind = button.dataset.metric;
      document
        .querySelectorAll("[data-metric]")
        .forEach((el) =>
          el.setAttribute("aria-pressed", String(el === button)),
        );
      chart();
    }),
);
$("close").onclick = () => dialog.close();
dialog.oncancel = (e) => {
  if (waiting) e.preventDefault();
};
$("retry").onclick = () => execute(lastRequest.config, lastRequest.name);
window.addEventListener("resize", () => {
  cancelAnimationFrame(frameNo);
  frameNo = requestAnimationFrame(chart);
});
window.addEventListener("beforeprint", (e) => {
  stop();
  chart(e);
});
window.addEventListener("afterprint", () => requestAnimationFrame(chart));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
execute();
function buttonBar(label) {
  return `<div class="dialog-actions"><button class="plain" type="button" id="cancel">취소</button><button class="primary" type="submit" id="run">${label}</button></div>`;
}
function numeric(id, spec, value, aria) {
  const [title, min, max, step = 1] = spec;
  return `<input type="number" required min="${min}" max="${max}" step="${step}" id="${id}" value="${value}" inputmode="numeric" aria-label="${aria || title}" title="${min}~${max} · ${step} 간격">`;
}
function editScenario(s, importing = false) {
  const field = (key) =>
    `<label>${FIELDS[key][0]}${numeric("param-" + key, FIELDS[key], s[key])}</label>`;
  const list = (key, values) =>
    `<label>${FIELDS[key][0]}<select id="param-${key}">${values.map((v, i) => `<option value="${i}" ${s[key] === i ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
  const sets = (title, content, size = "") =>
    `<fieldset><legend>${title}</legend><div class="field-set ${size}">${content}</div></fieldset>`;
  const form = `<form id="form">
 ${sets("재생 조건", field("seconds") + field("seed"))}
 <fieldset><legend>가상 수요</legend>
 <div class="node-grid"><span>그룹</span><span>노드 수</span><span>노드당 kbps</span>
 ${s.sources
   .map(
     (g, i) =>
       `<b>그룹 ${i + 1}</b>${Object.keys(SOURCES)
         .map((k) =>
           numeric(
             "src-" + i + "-" + k,
             SOURCES[k],
             g[k],
             "그룹 " + (i + 1) + " " + SOURCES[k][0],
           ),
         )
         .join("")}`,
   )
   .join("")}</div></fieldset>
 ${sets("두 전송 경로", field("capacityA") + field("capacityB") + field("bufferMs"), "three")}
 ${sets("수요가 몰리는 시간", list("burstSource", ["그룹 1", "그룹 2", "그룹 3", "그룹 4", "전체"]) + field("burstFrom") + field("burstUntil") + field("burstPercent"), "four")}
 ${sets("경로 용량을 낮추는 시간", list("affectedLink", ["경로 A", "경로 B"]) + field("incidentFrom") + field("incidentUntil") + field("remainingPercent"), "four")}
 <p class="preview" id="preview"></p>
 <p>두 구간의 종료 시각은 포함하지 않습니다. 수요 100%는 증가 없음, 유지 용량 0%는 일시 중단입니다. 기간을 줄이면 시작과 종료 시각도 확인하세요.</p>
 ${buttonBar(importing ? "불러와 실행" : "세 정책 실행")}</form>`;
  showModal(importing ? "저장된 실험 검토" : "실험 설정", form);
  const values = () => {
    const cfg = {
      sources: s.sources.map((_, i) => ({
        nodes: $("src-" + i + "-nodes").valueAsNumber,
        kbps: $("src-" + i + "-kbps").valueAsNumber,
      })),
    };
    for (const k of Object.keys(FIELDS)) {
      const el = $("param-" + k);
      cfg[k] = el.tagName === "SELECT" ? Number(el.value) : el.valueAsNumber;
    }
    return validate(cfg);
  };
  const preview = () => {
    try {
      const config = values();
      const count = config.sources.reduce((n, g) => n + g.nodes, 0);
      const total = config.sources.reduce((n, g) => n + g.nodes * g.kbps, 0);
      $("preview").textContent =
        `총 ${format(count)}대 · 기본 수요 ${format(total / 1000, 3)} Mbps · 기본 경로 용량 합계 ${format(config.capacityA + config.capacityB)} Mbps`;
    } catch (err) {
      $("preview").textContent = err.message;
    }
  };
  $("form").oninput = () => {
    $("dialogError").textContent = "";
    preview();
  };
  preview();
  $("form").onsubmit = (e) => {
    e.preventDefault();
    try {
      execute(values(), "custom");
    } catch (err) {
      showError(err.message);
    }
  };
}
function load() {
  showModal(
    "실험 설정 불러오기",
    '<p>길목에서 저장한 버전 1.0 설정 JSON을 선택하세요. 이 브라우저에서 형식을 확인한 다음 숫자 설정만 실험 서버에 보냅니다.</p><form id="load"><input type="file" accept=".json,application/json" id="file" required aria-label="실험 설정 JSON">' +
      buttonBar("내용 검토") +
      "</form>",
  );
  $("load").onsubmit = async (event) => {
    event.preventDefault();
    const selected = $("file").files[0];
    try {
      if (!selected || selected.size > 4096)
        throw Error("4 KiB 이하 JSON을 선택하세요.");
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(
        await selected.arrayBuffer(),
      );
      if (dialog.open && $("file")?.files[0] === selected)
        editScenario(readConfig(raw), true);
    } catch (err) {
      showError(
        err instanceof SyntaxError || err instanceof TypeError
          ? "UTF-8 JSON 파일을 확인하세요."
          : err.message,
      );
    }
  };
}
function save(name, content, type) {
  const url = URL.createObjectURL(
    new Blob([content], { type: type + ";charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function exportsMenu() {
  const items = [
    [
      "settings",
      "code",
      "실험 설정 JSON",
      "시드와 설정만 저장합니다. 나중에 같은 실험을 재현할 수 있습니다.",
    ],
    [
      "groups",
      "table",
      "누적 통계 CSV",
      "전체와 그룹별 생성·전달·폐기·대기량, 처리량과 P95를 저장합니다.",
    ],
    [
      "time",
      "table",
      "초 단위 경로 CSV",
      "각 정책의 경로 A와 B를 한 행씩 기록합니다. 모든 수량은 프레임 단위입니다.",
    ],
    [
      "report",
      "print",
      "보고서 인쇄",
      "선택한 경로도와 지표, 실험 조건과 세 정책의 비교 결과를 인쇄합니다.",
    ],
  ];
  showModal(
    "결과 저장",
    items
      .map(
        ([id, shape, title, description]) =>
          `<button class="file-action" id="file-${id}">${icon(shape)}<span>${title}<small>${description}</small></span></button>`,
      )
      .join("") +
      "<p>누적 통계의 all 행은 전체 합계입니다. 같은 파일의 그룹별 행과 중복해서 더하지 마세요.</p>",
  );
  const stem = "gilmok-" + result.scenario.seed;
  $("file-settings").onclick = () =>
    save(stem + ".json", snapshot(result), "application/json");
  $("file-groups").onclick = () =>
    save(stem + "-groups.csv", reportCsv(result), "text/csv");
  $("file-time").onclick = () =>
    save(stem + "-links.csv", timelineCsv(result), "text/csv");
  $("file-report").onclick = () => {
    dialog.close();
    requestAnimationFrame(() => window.print());
  };
}
function help() {
  showModal(
    "실험 안내",
    `<h3>시작하기</h3><p>네 그룹의 가상 노드가 두 경로를 통해 한 수신 지점으로 프레임을 보냅니다. 정책 카드를 누르면 같은 초에서 경로를 비교합니다. 재생 막대와 경로도 아래의 그래프로 관심 시점을 고를 수 있습니다.</p>
 <h3>그림 읽기</h3><p>선 굵기는 해당 초에 경로로 들어가는 양의 상대 크기입니다. 경로 안 숫자는 초당 전달량과 그 초의 최대 용량입니다. 막대는 구간 종료 시점의 대기 프레임과 대기열 크기를 보여 줍니다. 폐기 발생은 그 초에 용량을 넘겨 버린 프레임이 있다는 뜻입니다.</p>
 <h3>세 가지 정책</h3><ul>${Object.values(STRATEGY)
   .map((p) => "<li><b>" + p.label + "</b> · " + p.about + "</li>")
   .join("")}</ul>
 <h3>지표와 단위</h3><p>프레임은 1,250바이트입니다. 100ms마다 수요를 만들고 용량만큼 전달하며 대기열이 가득 차면 초과분은 폐기합니다. 대기열은 기본 용량으로 처리할 때 걸리는 시간으로 설정합니다.</p><p>폐기율은 생성한 프레임 중 버려진 비율입니다. P95는 전달 프레임의 대기 시간 95백분위이며 전파 지연은 포함하지 않습니다. 전달되지 않은 프레임은 대기 통계에서 제외됩니다. 전달된 프레임의 95% 이상이 즉시 처리되면 평균이 0보다 높아도 P95는 0ms입니다. 최장 대기를 같이 확인하세요. 분모가 없을 때는 —로 표시합니다.</p>
 <h3>해석과 보관</h3><p>실제 장비나 트래픽을 사용하지 않습니다. 같은 시드와 설정은 세 정책에서 동일한 수요를 만듭니다. 결과는 가상 조건의 상대 비교에만 사용하세요. 실험 서버는 설정을 저장하지 않습니다. 모니터링에 연결했다면 마지막 실험의 집계 지표는 남을 수 있습니다.</p>`,
  );
}
$("help").onclick = help;
$("export").onclick = exportsMenu;
$("import").onclick = load;
$("edit").onclick = $("duplicate").onclick = () =>
  editScenario(result.scenario);
