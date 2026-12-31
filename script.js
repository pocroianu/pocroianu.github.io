/* Vanilla JS, no dependencies. Shared by index.html and 404.html. */
(function () {
  "use strict";
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var motion = matchMedia("(prefers-reduced-motion: reduce)");
  var themeListeners = [];

  var display = $("spec-display");
  if (display) {
    function updateDisplay() {
      display.textContent = screen.width + " \u00d7 " + screen.height;
    }
    updateDisplay();
    window.addEventListener("resize", updateDisplay);
  }

  /* ---------- Theme ---------- */
  var toggle = $("theme-toggle");
  function syncTheme() {
    var dark = root.getAttribute("data-theme") !== "light";
    if (toggle) toggle.setAttribute("aria-label", "Switch to " + (dark ? "light" : "dark") + " theme");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--bg").trim();
    themeListeners.forEach(function (fn) { fn(); });
  }
  if (toggle) toggle.addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) {}
    syncTheme();
  });

  /* Calls fn(true/false) as el enters and leaves the viewport. */
  function onVisible(el, fn) {
    if (!("IntersectionObserver" in window)) return fn(true);
    new IntersectionObserver(function (es) { fn(es[es.length - 1].isIntersecting); }).observe(el);
  }
  function fitCanvas(canvas) {
    var r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * d);
    canvas.height = Math.round(r.height * d);
    canvas.getContext("2d").setTransform(d, 0, 0, d, 0, 0);
    return { w: r.width, h: r.height };
  }

  /* ---------- Isometric board ----------
     # block   o raised highlight   d sunk panel   . ground */
  var SCENES = {
    games: [
      "...###.....###...",
      "..#############..",
      ".###############.",
      ".###o#######o###.",
      "###ooo#####o#o###",
      "####o##ddd##o####",
      "#################",
      "######.....######",
      "#####.......#####",
      "####.........####",
      ".##...........##."
    ],
    tools: [
      "###########",
      "#ddddddddd#",
      "#ddddddood#",
      "#ddddddddd#",
      "###########",
      "#o#o#o#o#d#",
      "###########",
      "#o#o#o#o#d#",
      "###########",
      "#o#o#o#o#d#",
      "###########",
      "#o#o#o#o#d#",
      "###########"
    ],
    code: [
      "#################",
      "#o#o#o###########",
      "#################",
      "#ddddddddddddddd#",
      "#doodddddddddddd#",
      "#ddooddddddddddd#",
      "#dddoodddddddddd#",
      "#ddooddddddddddd#",
      "#doodddooooodddd#",
      "#ddddddddddddddd#",
      "#################"
    ],
    lost: [
      "#...#.ooooo.#...#",
      "#...#.o...o.#...#",
      "#...#.o...o.#...#",
      "#####.o...o.#####",
      "....#.o...o.....#",
      "....#.o...o.....#",
      "....#.ooooo.....#"
    ],
    empty: []
  };
  var HEIGHT = { ".": 0, "#": 1.5, o: 2.2, d: 0.8 };
  var COLS = 21, ROWS = 17, SLAB = 0.8, TILT = 0.56;

  function hexToRgb(h) {
    h = h.trim().replace("#", "");
    return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); });
  }

  function Board(canvas) {
    var ctx = canvas.getContext("2d"), tiles = [], colors = {};
    var tw = 0, ox = 0, oy = 0, size, hover = null, brush = null, visible = false, raf = 0, last = 0;

    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++)
      tiles.push({ c: c, r: r, kind: ".", h: 0, v: 0, rgb: null, wait: 0, next: "." });

    function readColors() {
      var s = getComputedStyle(root), g = function (n) { return hexToRgb(s.getPropertyValue(n)); };
      colors = { a: g("--iso-ground-a"), b: g("--iso-ground-b"), "#": g("--iso-block"), o: g("--iso-raised"), d: g("--iso-sunk") };
    }
    function colorOf(t) { return t.kind === "." ? ((t.c + t.r) % 2 ? colors.a : colors.b) : colors[t.kind]; }

    function layout() {
      size = fitCanvas(canvas);
      var span = (COLS + ROWS) / 2;
      tw = Math.min(size.w / span, size.h / (span * TILT + (2.9 + SLAB) * 0.5));
      ox = (size.w - span * tw) / 2 + ROWS * tw / 2;
      oy = size.h - (span * TILT + SLAB * 0.5) * tw;
      paint();
    }
    /* Centre of a tile's top face. */
    function pos(t) {
      return { x: ox + (t.c - t.r) * tw / 2, y: oy + (t.c + t.r + 1) * tw * TILT / 2 - t.h * tw * 0.5 };
    }
    function shade(rgb, k) { return "rgb(" + rgb.map(function (v) { return Math.round(v * k); }).join(",") + ")"; }
    function quad(fill, p) {
      ctx.fillStyle = ctx.strokeStyle = fill;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]);
      for (var i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    function paint() {
      if (!size) return;
      ctx.clearRect(0, 0, size.w, size.h);
      ctx.lineWidth = 0.6; ctx.lineJoin = "round";
      var a = tw / 2, b = tw * TILT / 2;
      tiles.forEach(function (t) {
        var p = pos(t), x = p.x, y = p.y, rgb = t.rgb || (t.rgb = colorOf(t).slice());
        var side = (t.h + SLAB) * tw * 0.5;
        quad(shade(rgb, 0.6), [x - a, y, x, y + b, x, y + b + side, x - a, y + side]);
        quad(shade(rgb, 0.8), [x + a, y, x, y + b, x, y + b + side, x + a, y + side]);
        quad(shade(rgb, 1), [x, y - b, x + a, y, x, y + b, x - a, y]);
      });
    }

    function goal(t) {
      var h = HEIGHT[t.kind];
      if (hover && !motion.matches) {
        var d = Math.pow(t.c - hover.c, 2) + Math.pow(t.r - hover.r, 2);
        h += 0.7 * Math.exp(-d / 3.5);
      }
      return h;
    }
    function step(now) {
      raf = 0;
      var dt = Math.min((now - last) / 1000, 0.032), busy = false;
      last = now;
      tiles.forEach(function (t) {
        if (t.wait > 0) {
          busy = true; t.wait -= dt;
          if (t.wait <= 0) t.kind = t.next;
        }
        var g = goal(t), col = colorOf(t);
        t.v += ((g - t.h) * 190 - t.v * 15) * dt;
        t.h += t.v * dt;
        if (Math.abs(g - t.h) > 0.002 || Math.abs(t.v) > 0.01) busy = true; else { t.h = g; t.v = 0; }
        for (var i = 0; i < 3; i++) {
          var diff = col[i] - t.rgb[i];
          if (Math.abs(diff) > 0.6) { t.rgb[i] += diff * Math.min(1, dt * 12); busy = true; } else t.rgb[i] = col[i];
        }
      });
      paint();
      if (busy && visible) raf = requestAnimationFrame(step);
    }
    /* The loop sleeps once every tile has settled. */
    function wake() {
      if (motion.matches) {
        tiles.forEach(function (t) {
          if (t.wait > 0) { t.kind = t.next; t.wait = 0; }
          t.h = HEIGHT[t.kind]; t.v = 0; t.rgb = colorOf(t).slice();
        });
        paint();
      } else if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(step); }
    }

    function build(name) {
      var map = SCENES[name] || [], w = map.length ? map[0].length : 0;
      var x0 = (COLS - w) >> 1, y0 = (ROWS - map.length) >> 1;
      tiles.forEach(function (t) {
        var row = map[t.r - y0];
        t.next = (row && row[t.c - x0]) || ".";
        t.wait = 0.02 + Math.hypot(t.c - COLS / 2, t.r - ROWS / 2) * 0.035;
      });
      wake();
    }

    /* Front-most tile whose top or sides contain the point. */
    function pick(e) {
      var r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      for (var i = tiles.length - 1; i >= 0; i--) {
        var p = pos(tiles[i]), dx = Math.abs(px - p.x) / (tw / 2);
        if (dx > 1) continue;
        var half = (1 - dx) * tw * TILT / 2;
        if (py >= p.y - half && py <= p.y + half + (tiles[i].h + SLAB) * tw * 0.5) return tiles[i];
      }
      return null;
    }
    function place(t) {
      if (!t || t.kind === brush) return;
      t.kind = brush; t.wait = 0;
      if (!motion.matches) t.v += brush === "." ? -4 : 9;
      wake();
    }
    canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button) return;
      var t = pick(e);
      if (!t) return;
      brush = t.kind === "." ? "#" : ".";
      canvas.setPointerCapture(e.pointerId);
      place(t);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var t = pick(e);
      if (brush) place(t);
      if (t !== hover) { hover = t; wake(); }
    });
    ["pointerup", "pointercancel"].forEach(function (n) { canvas.addEventListener(n, function () { brush = null; }); });
    canvas.addEventListener("pointerleave", function () { hover = null; wake(); });
    /* Touch: a tap places a block, a swipe still scrolls the page. */
    canvas.addEventListener("click", function (e) {
      if (e.pointerType === "mouse" || e.pointerType === undefined) return;
      var t = pick(e);
      if (t) { brush = t.kind === "." ? "#" : "."; place(t); brush = null; }
    });

    readColors(); layout();
    themeListeners.push(function () { readColors(); wake(); });
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(canvas); else addEventListener("resize", layout);
    onVisible(canvas, function (v) { visible = v; if (v) wake(); });
    build(canvas.dataset.scene);
    return { build: build };
  }

  var iso = document.querySelector("canvas.iso");
  if (iso) {
    var board = Board(iso), buttons = document.querySelectorAll(".board-controls button");
    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        buttons.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
        board.build(b.dataset.scene);
      });
    });
  }
  syncTheme();
  if (!$("projects")) return;

  /* Wattmeter preview: 30 days at 130 bani per kWh. */
  const pcHours = $("pc-hours");
  if (pcHours) {
    const bars = Array.from({ length: 24 }, () => $("power-bars").appendChild(document.createElement("i")));
    function updatePower() {
      const hours = pcHours.valueAsNumber;
      const wh = 350 * hours + 45 * (24 - hours);
      $("pc-hours-out").textContent = hours + " h";
      $("pc-cost").textContent = (Math.round(wh * 30 * 130 / 1000) / 100).toFixed(2) + " lei";
      bars.forEach((bar, i) => bar.classList.toggle("idle", i >= hours));
    }
    pcHours.addEventListener("input", updatePower);
    updatePower();
  }


  /* ---------- Salary preview: one tile per 100 lei ---------- */
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };
  var gross = $("gross"), coins = $("coins");
  for (var i = 0; i < 250; i++) coins.appendChild(document.createElement("i"));
  function salary() {
    var g = +gross.value, cas = g * 0.25, cass = g * 0.1, tax = (g - cas - cass) * 0.1, net = g - cas - cass - tax;
    $("gross-out").textContent = fmt(g) + " lei";
    gross.setAttribute("aria-valuetext", fmt(g) + " lei gross, " + fmt(net) + " lei net");
    $("s-net").textContent = fmt(net); $("s-cas").textContent = fmt(cas);
    $("s-cass").textContent = fmt(cass); $("s-tax").textContent = fmt(tax);
    for (var i = 0; i < 250; i++) {
      var mid = i * 100 + 50, el = coins.children[i];
      if (mid > g) el.removeAttribute("data-k");
      else el.dataset.k = mid < net ? "net" : mid < net + cas ? "cas" : mid < net + cas + cass ? "cass" : "tax";
    }
  }
  gross.addEventListener("input", salary); salary();

  /* ---------- Pension preview: points accumulate year by year ---------- */
  var years = $("years"), ratio = $("ratio"), stairs = $("stairs");
  for (i = 0; i < 45; i++) stairs.appendChild(document.createElement("i"));
  function pension() {
    var y = +years.value, k = +ratio.value;
    $("years-out").textContent = y;
    $("ratio-out").textContent = Math.round(k * 100) + "%";
    $("pension-out").textContent = fmt(y * k * 81.03) + " lei";
    for (var i = 0; i < 45; i++) {
      stairs.children[i].style.setProperty("--h", (i + 1) * k / 90);
      stairs.children[i].classList.toggle("off", i >= y);
    }
  }
  years.addEventListener("input", pension); ratio.addEventListener("input", pension); pension();

  /* ---------- EU tile map ----------
     code, name, column, row, then income tax / social security / health (%)
     from eu-salaries-gross-to-net/src/utils/salaryCalculations.js */
  var EU = [
    ["SE", "Sweden", 4, 1, 32, 7, 0], ["FI", "Finland", 5, 1, 30, 8, 1],
    ["DK", "Denmark", 3, 2, 35, 8, 0], ["EE", "Estonia", 6, 2, 20, 2, 13],
    ["IE", "Ireland", 1, 3, 25, 4, 0], ["LV", "Latvia", 6, 3, 20, 11, 0],
    ["NL", "Netherlands", 3, 3, 28, 12, 10], ["DE", "Germany", 4, 3, 25, 19, 8], ["PL", "Poland", 5, 3, 17, 14, 9],
    ["LT", "Lithuania", 6, 4, 15, 9, 6],
    ["BE", "Belgium", 2, 4, 30, 13, 7], ["LU", "Luxembourg", 3, 4, 25, 11, 3], ["CZ", "Czech Republic", 4, 4, 15, 11, 4], ["SK", "Slovakia", 5, 4, 19, 10, 4],
    ["FR", "France", 2, 5, 25, 13, 8], ["AT", "Austria", 4, 5, 25, 18, 3], ["HU", "Hungary", 5, 5, 15, 18, 7], ["RO", "Romania", 6, 5, 10, 25, 10],
    ["PT", "Portugal", 1, 6, 28, 11, 0], ["ES", "Spain", 2, 6, 24, 6, 0], ["IT", "Italy", 3, 6, 27, 10, 0], ["SI", "Slovenia", 4, 6, 25, 22, 0], ["HR", "Croatia", 5, 6, 20, 15, 5], ["BG", "Bulgaria", 6, 6, 10, 13, 8],
    ["MT", "Malta", 3, 7, 25, 10, 0], ["GR", "Greece", 6, 7, 22, 16, 7], ["CY", "Cyprus", 7, 7, 15, 8, 2]
  ];
  var map = $("eu-map");
  function showCountry(d) {
    $("eu-name").textContent = d[1];
    $("eu-net").textContent = (100 - d[4] - d[5] - d[6]) + "%";
    $("eu-detail").textContent = "stays with you. Income tax takes " + d[4] + "%, social security " + d[5] + "%" + (d[6] ? ", health " + d[6] + "%." : ".");
  }
  EU.forEach(function (d) {
    var net = 100 - d[4] - d[5] - d[6], p = (net - 48) / 27;
    var label = document.createElement("label"), input = document.createElement("input");
    input.type = "radio"; input.name = "country"; input.checked = d[0] === "RO";
    input.setAttribute("aria-label", d[1] + ", " + net + "% net");
    label.append(input, d[0]);
    label.style.gridArea = d[3] + " / " + d[2];
    label.style.setProperty("--p", Math.round(p * 100) + "%");
    input.addEventListener("change", function () { showCountry(d); });
    label.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") { input.checked = true; showCountry(d); } });
    map.appendChild(label);
  });

  /* ---------- Bunnies ---------- */
  (function () {
    var canvas = $("bunnies"), ctx = canvas.getContext("2d"), S = 5;
    var ART = [".ww...ww.", ".wp...pw.", ".wp...pw.", ".wwwwwww.", "wwwwwwwww", "wwkwwwkww", "wwwwpwwww", ".wwwwwww.", "wwwwwwwww", "wwwwwwwww", ".ww...ww."];
    var INK = { w: "#fff8ee", p: "#e0532f", k: "#0c2b2e" };
    var sprite = document.createElement("canvas"), sc = sprite.getContext("2d"), W = 9 * S, H = 11 * S;
    sprite.width = W; sprite.height = H;
    ART.forEach(function (row, y) { row.split("").forEach(function (ch, x) { if (INK[ch]) { sc.fillStyle = INK[ch]; sc.fillRect(x * S, y * S, S, S); } }); });

    var list = [], size = fitCanvas(canvas), visible = false, paused = false, raf = 0, last = 0;
    /* Bunnies stay beside the text on wide screens and below it on narrow ones. */
    function left() { return innerWidth >= 900 ? size.w * 0.53 : 0; }
    function top() { return innerWidth >= 900 ? 0 : Math.max(0, size.h - 220); }
    function add(n) {
      for (var i = 0; i < n && list.length < 3000; i++)
        list.push({ x: left() + Math.random() * (size.w - left() - W), y: top() + Math.random() * (size.h - top() - H) * 0.7, vx: (Math.random() - 0.5) * 320, vy: Math.random() * -200 });
      $("bunny-count").textContent = fmt(list.length);
    }
    function draw() {
      ctx.clearRect(0, 0, size.w, size.h);
      list.forEach(function (b) { ctx.drawImage(sprite, Math.round(b.x), Math.round(b.y)); });
    }
    function step(now) {
      raf = 0;
      var dt = Math.min((now - last) / 1000, 0.032), x0 = left(), x1 = size.w - W, y0 = top(), y1 = size.h - H;
      last = now;
      list.forEach(function (b) {
        b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < x0) { b.x = x0; b.vx = Math.abs(b.vx); } else if (b.x > x1) { b.x = x1; b.vx = -Math.abs(b.vx); }
        if (b.y > y1) { b.y = y1; b.vy = -(0.55 + Math.random() * 0.45) * Math.sqrt(1800 * (y1 - y0) * 0.85); }
        else if (b.y < y0) { b.y = y0; b.vy = Math.abs(b.vy) * 0.5; }
      });
      draw(); run();
    }
    function run() { if (visible && !paused && !raf) { raf = requestAnimationFrame(step); } }
    function start() { last = performance.now(); run(); }
    function setPaused(p) {
      paused = p;
      $("bunny-pause").textContent = p ? "Play" : "Pause";
      if (!p) start();
    }
    $("bunny-pause").addEventListener("click", function () { setPaused(!paused); });
    $("bunny-add").addEventListener("click", function () { add(25); draw(); });
    add(12); setPaused(motion.matches); draw();
    addEventListener("resize", function () {
      if (Math.abs(canvas.clientWidth - size.w) < 1) return; /* mobile URL bar */
      size = fitCanvas(canvas);
      list.forEach(function (b) { b.x = left() + Math.random() * (size.w - left() - W); b.y = top(); });
      draw();
    });
    onVisible(canvas, function (v) { visible = v; if (v) start(); });
  })();

  /* ---------- Timeline axis and scroll reveals ---------- */
  document.querySelector(".timeline").style.setProperty("--now", Math.max(2026, new Date().getFullYear()));

  if ("IntersectionObserver" in window && !motion.matches) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.remove("pre"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -12% 0px" });
    document.querySelectorAll("[data-reveal]").forEach(function (el) {
      if (el.getBoundingClientRect().top > innerHeight) { el.classList.add("pre"); io.observe(el); }
    });
    /* Never leave content hidden on paper. */
    addEventListener("beforeprint", function () { document.querySelectorAll(".pre").forEach(function (el) { el.classList.remove("pre"); }); });
  }
})();
