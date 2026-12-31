// model.ts
var names = { cpu: "Processor", gpu: "Graphics", ram: "Memory", disk: "Physical drive", volume: "Volume", board: "Motherboard", os: "Operating system", screen: "Browser display" };
function valid(value) {
  if (!value || typeof value !== "object")
    return false;
  const a = value;
  return typeof a.kind === "string" && Object.hasOwn(names, a.kind) && typeof a.title === "string" && !!a.title.trim() && (a.meter === null || typeof a.meter === "number" && a.meter >= 0 && a.meter <= 100) && Array.isArray(a.rows) && a.rows.length > 0 && a.rows.every((r) => r && typeof r.label === "string" && typeof r.value === "string");
}
function parse(input) {
  if (!Array.isArray(input))
    throw Error("Missing snapshot");
  const items = input.filter(valid);
  if (!items.length)
    throw Error("Empty snapshot");
  return items;
}
function metric(c) {
  return c.kind === "cpu" || c.kind === "gpu" ? "Load" : "Used";
}

// client.ts
var get = (id) => document.getElementById(id);
var refresh = get("refresh");
var save = get("save");
var nav = document.querySelector("nav");
var make = (tag, text = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
var hosted = !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
var tabs = ["Overview", "Storage", "System"];
if (hosted) {
  nav.remove();
  const panel = make("section");
  panel.id = "panel0";
  panel.setAttribute("aria-label", "Browser readings");
  get("panels").append(panel);
} else
  tabs.forEach((name, i) => {
    const b = make("button", name);
    b.id = "tab" + i;
    Object.assign(b.dataset, { bwTap: "tab", bwGroup: "specs", bwPanel: String(i) });
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(i === 0));
    b.setAttribute("aria-controls", "panel" + i);
    b.addEventListener("keydown", (e) => {
      if (["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const n = e.key === "Home" ? 0 : e.key === "End" ? 2 : (i + (e.key === "ArrowRight" ? 1 : 2)) % 3;
        get("tab" + n).focus();
        get("tab" + n).click();
      }
    });
    nav.append(b);
    const panel = make("section");
    panel.id = "panel" + i;
    panel.hidden = i !== 0;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", b.id);
    Object.assign(panel.dataset, { bwPanelGroup: "specs", bwPanelId: String(i) });
    get("panels").append(panel);
  });
function render(c) {
  const el = make("article");
  el.className = c.kind;
  const header = make("div", names[c.kind]);
  header.className = "label";
  el.append(header, make("h2", c.title));
  if (c.meter !== null) {
    const line = make("div", metric(c));
    line.className = "metric";
    line.append(make("strong", c.meter + "%"));
    const bar = make("progress");
    bar.max = 100;
    bar.value = c.meter;
    bar.setAttribute("aria-label", metric(c) + " for " + c.title);
    el.append(line, bar);
  }
  const dl = make("dl");
  for (const row of c.rows)
    dl.append(make("dt", row.label), make("dd", row.value));
  el.append(dl);
  return el;
}
function limited() {
  const nav = navigator;
  const cards = [];
  if (nav.hardwareConcurrency)
    cards.push({ kind: "cpu", title: "Browser CPU allocation", meter: null, rows: [{ label: "Logical processors", value: String(nav.hardwareConcurrency) }] });
  if ("deviceMemory" in nav && typeof nav.deviceMemory === "number")
    cards.push({ kind: "ram", title: "Browser estimate", meter: null, rows: [{ label: "Rounded, capped", value: nav.deviceMemory + " GiB" }] });
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl && ext)
      cards.push({ kind: "gpu", title: "WebGL renderer", meter: null, rows: [{ label: "Renderer", value: String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) }] });
  } catch {}
  return cards;
}
var report = "";
async function scan() {
  refresh.disabled = save.disabled = true;
  get("status").textContent = "Reading hardware…";
  let cards = [];
  let local = false;
  if (hosted)
    cards = limited();
  else
    try {
      const response = await fetch("/snapshot", { headers: { "X-Specview": "1" }, signal: AbortSignal.timeout(20000) });
      if (!response.ok)
        throw Error();
      cards = parse(await response.json());
      local = true;
    } catch {
      cards = limited();
    }
  const notice = get("notice");
  notice.hidden = local;
  notice.textContent = local ? "" : hosted ? "Your browser may round or hide hardware details. Disk information and live usage are unavailable here." : "Browser-only estimates. Run run.cmd on Windows and open http://127.0.0.1:4192/ for full hardware details.";
  cards.push({ kind: "screen", title: screen.width + " × " + screen.height + " CSS pixels", rows: [{ label: "Pixel ratio", value: String(devicePixelRatio) }, { label: "Color depth", value: screen.colorDepth + " bits" }], meter: null });
  const now = new Date;
  get("status").textContent = (local ? "Windows snapshot" : "Browser snapshot") + " at " + now.toLocaleTimeString();
  const groups = hosted ? [["cpu", "ram", "gpu", "screen"]] : [["cpu", "ram", "gpu"], ["disk", "volume"], ["os", "board", "screen"]];
  groups.forEach((keys, i) => {
    const panel = get("panel" + i);
    const section = keys.flatMap((key) => cards.filter((c) => c.kind === key));
    panel.replaceChildren(...section.map(render));
    if (!section.length)
      panel.append(make("p", "No readings available for this category."));
  });
  report = ["Specview", now.toISOString(), notice.textContent, ...cards.map((c) => [names[c.kind] + " / " + c.title, ...c.rows.map((r) => r.label + "  " + r.value), c.meter === null ? "" : metric(c) + "  " + c.meter + "%"].join(`
`))].join(`

`);
  save.disabled = refresh.disabled = false;
}
refresh.onclick = scan;
save.onclick = () => {
  const link = make("a");
  link.href = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
  link.download = "specview.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
scan();
