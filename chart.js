(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.QuoteChart = api;
})(globalThis, function () {
  "use strict";
  // 折扣/阶梯双折线图：layout() 只做几何计算（Node 可测），mount() 才需要 DOM。
  const NS = "http://www.w3.org/2000/svg";
  const PAD = { top: 26, right: 66, bottom: 44, left: 72 };
  const COLORS = {
    total: "#2563eb",
    margin: "#10b981",
    floor: "#ef4444",
    grid: "#eef1f5",
    axis: "#e5e7eb",
    ink: "#0f172a",
    muted: "#64748b",
  };
  const finite = (v) => typeof v === "number" && Number.isFinite(v);

  // 刻度取整：两个轴用同一段数，网格线与两侧的整数刻度都对齐。
  function niceScale(min, max, intervals) {
    if (!(max > min)) max = min + 1;
    const raw = (max - min) / intervals;
    const exp = Math.floor(Math.log10(raw));
    let best = null;
    for (let e = exp - 1; e <= exp + 1; e++) {
      const base = Math.pow(10, e);
      for (const f of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
        const step = f * base;
        const lo = Math.floor(min / step + 1e-9) * step;
        const hi = lo + step * intervals;
        if (hi < max - 1e-9) continue;
        if (!best || hi < best.hi) best = { lo, hi, step };
      }
    }
    if (!best) {
      const step = raw > 0 ? raw : 1;
      const lo = Math.floor(min / step + 1e-9) * step;
      best = { lo, hi: lo + step * intervals, step };
    }
    return best;
  }
  const clean = (v) => Math.round(v * 1e6) / 1e6;

  function layout(points, options) {
    const opts = options || {};
    const pts = points || [];
    const width = Math.max(320, Math.round(opts.width || 880));
    const height = Math.max(220, Math.round(opts.height || 300));
    const plot = {
      x: PAD.left,
      y: PAD.top,
      w: width - PAD.left - PAD.right,
      h: height - PAD.top - PAD.bottom,
    };
    const n = pts.length;
    const xs = pts.map((p, i) =>
      n > 1 ? plot.x + (plot.w * i) / (n - 1) : plot.x + plot.w / 2,
    );
    const breakEven = finite(opts.breakEvenTotal) ? opts.breakEvenTotal : null;
    const totals = pts.map((p) => p.total).filter(finite);
    const INTERVALS = 5;
    const left = niceScale(
      0,
      Math.max(1, ...(totals.length ? totals : [1]), breakEven || 0),
      INTERVALS,
    );
    const margins = pts.map((p) => p.marginPct).filter(finite);
    const marginPool = margins.length ? margins : [0, 10];
    const right = niceScale(
      Math.min(0, ...marginPool),
      Math.max(...marginPool),
      INTERVALS,
    );
    const yLeft = (v) =>
      plot.y + plot.h - ((v - left.lo) / (left.hi - left.lo || 1)) * plot.h;
    const yRight = (v) =>
      plot.y + plot.h - ((v - right.lo) / (right.hi - right.lo || 1)) * plot.h;
    const ticks = [];
    for (let i = 0; i <= INTERVALS; i++) {
      ticks.push({
        y: plot.y + plot.h - (i / INTERVALS) * plot.h,
        left: clean(left.lo + left.step * i),
        right: clean(right.lo + right.step * i),
      });
    }
    const series = [
      {
        key: "total",
        axis: "left",
        color: COLORS.total,
        points: pts.map((p, i) => ({
          i,
          x: xs[i],
          y: finite(p.total) ? yLeft(p.total) : null,
        })),
      },
      {
        key: "margin",
        axis: "right",
        color: COLORS.margin,
        points: pts.map((p, i) => ({
          i,
          x: xs[i],
          y: finite(p.marginPct) ? yRight(p.marginPct) : null,
        })),
      },
    ];
    const dots = pts.map((p, i) => ({
      i,
      x: xs[i],
      total: series[0].points[i].y,
      margin: series[1].points[i].y,
      below: (p.belowCount || 0) > 0,
      atFloor: (p.atFloorCount || 0) > 0,
      current: i === opts.currentIndex,
      label: p.label,
    }));
    let safe = null;
    const levels = Array.isArray(opts.levels) ? opts.levels : null;
    if (finite(opts.safeLevel) && levels && levels.length === n && n > 1) {
      for (let i = 0; i < n - 1; i++) {
        const a = levels[i],
          b = levels[i + 1];
        if (b > a && opts.safeLevel >= a && opts.safeLevel <= b) {
          const t = (opts.safeLevel - a) / (b - a);
          safe = { x: xs[i] + (xs[i + 1] - xs[i]) * t, value: opts.safeLevel };
          break;
        }
      }
      if (!safe)
        safe =
          opts.safeLevel > levels[n - 1]
            ? { x: xs[n - 1], value: opts.safeLevel, clamped: true }
            : { x: xs[0], value: opts.safeLevel, clamped: true };
    }
    const bands = pts.map((p, i) => ({
      i,
      x0: i === 0 ? plot.x : (xs[i - 1] + xs[i]) / 2,
      x1: i === n - 1 ? plot.x + plot.w : (xs[i] + xs[i + 1]) / 2,
      cx: xs[i],
    }));
    return {
      width,
      height,
      plot,
      n,
      xs,
      left,
      right,
      ticks,
      series,
      dots,
      bands,
      breakEven:
        breakEven === null ? null : { value: breakEven, y: yLeft(breakEven) },
      safe,
      colors: COLORS,
    };
  }

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined) continue;
      if (k === "text") node.textContent = String(v);
      else node.setAttribute(k, String(v));
    }
    if (parent) parent.append(node);
    return node;
  }

  function mount(host, data, handlers) {
    const h = handlers || {};
    const fmt = h.money || ((v) => String(v));
    let cur = data;
    const tip = document.createElement("div");
    tip.className = "chart-tip";
    tip.hidden = true;
    host.replaceChildren();
    let svg = null,
      cross = null,
      glow = null,
      active = -1;

    function render(d) {
      cur = d;
      if (svg) svg.remove();
      svg = el("svg", {
        viewBox: "0 0 " + d.width + " " + d.height,
        class: "chart-svg",
        role: "img",
        "aria-label": "折扣与毛利趋势图：折后成交总额与净毛利率",
      });
      for (const t of d.ticks) {
        el(
          "line",
          {
            x1: d.plot.x,
            x2: d.plot.x + d.plot.w,
            y1: t.y,
            y2: t.y,
            stroke: d.colors.grid,
            "stroke-width": 1,
          },
          svg,
        );
        el(
          "text",
          {
            x: d.plot.x - 10,
            y: t.y + 4,
            "text-anchor": "end",
            class: "chart-axis",
            text: fmt(t.left),
          },
          svg,
        );
        el(
          "text",
          {
            x: d.plot.x + d.plot.w + 10,
            y: t.y + 4,
            class: "chart-axis",
            text: Math.round(t.right * 10) / 10 + "%",
          },
          svg,
        );
      }
      el(
        "line",
        {
          x1: d.plot.x,
          x2: d.plot.x + d.plot.w,
          y1: d.plot.y + d.plot.h,
          y2: d.plot.y + d.plot.h,
          stroke: d.colors.axis,
          "stroke-width": 1,
        },
        svg,
      );
      for (const dot of d.dots)
        el(
          "text",
          {
            x: dot.x,
            y: d.plot.y + d.plot.h + 22,
            "text-anchor": "middle",
            class: "chart-axis" + (dot.current ? " is-current" : ""),
            text: dot.label,
          },
          svg,
        );
      if (d.breakEven) {
        el(
          "line",
          {
            x1: d.plot.x,
            x2: d.plot.x + d.plot.w,
            y1: d.breakEven.y,
            y2: d.breakEven.y,
            stroke: d.colors.floor,
            "stroke-width": 1.5,
            "stroke-dasharray": "6 5",
          },
          svg,
        );
        el(
          "text",
          {
            x: d.plot.x + d.plot.w,
            y: d.breakEven.y - 7,
            "text-anchor": "end",
            class: "chart-floor",
            text: "底价保本线 " + fmt(d.breakEven.value),
          },
          svg,
        );
      }
      if (d.safe) {
        el(
          "line",
          {
            x1: d.safe.x,
            x2: d.safe.x,
            y1: d.plot.y,
            y2: d.plot.y + d.plot.h,
            stroke: d.colors.floor,
            "stroke-width": 1,
            "stroke-dasharray": "3 4",
            opacity: 0.75,
          },
          svg,
        );
        el(
          "text",
          {
            x: d.safe.x,
            y: d.plot.y - 8,
            "text-anchor": "middle",
            class: "chart-floor",
            text: "底价红线 " + d.safe.value + "%",
          },
          svg,
        );
      }
      for (const s of d.series) {
        const path = s.points
          .filter((p) => p.y !== null)
          .map(
            (p, i) =>
              (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1),
          )
          .join(" ");
        if (path)
          el(
            "path",
            {
              d: path,
              fill: "none",
              stroke: s.color,
              "stroke-width": 2.2,
              "stroke-linejoin": "round",
              "stroke-linecap": "round",
            },
            svg,
          );
      }
      for (const dot of d.dots) {
        if (dot.total !== null)
          el(
            "circle",
            {
              cx: dot.x,
              cy: dot.total,
              r: dot.current ? 5.5 : 4,
              fill: "#ffffff",
              stroke: dot.below ? d.colors.floor : d.colors.total,
              "stroke-width": dot.current ? 3 : 2,
            },
            svg,
          );
        if (dot.margin !== null)
          el(
            "circle",
            {
              cx: dot.x,
              cy: dot.margin,
              r: dot.current ? 5 : 3.6,
              fill: "#ffffff",
              stroke: dot.below ? d.colors.floor : d.colors.margin,
              "stroke-width": dot.current ? 3 : 2,
            },
            svg,
          );
      }
      glow = el(
        "rect",
        {
          x: 0,
          y: d.plot.y,
          width: 0,
          height: d.plot.h,
          fill: "rgba(37,99,235,0.07)",
          stroke: "none",
          opacity: 0,
        },
        svg,
      );
      cross = el(
        "line",
        {
          x1: 0,
          x2: 0,
          y1: d.plot.y,
          y2: d.plot.y + d.plot.h,
          stroke: d.colors.muted,
          "stroke-width": 1,
          opacity: 0,
        },
        svg,
      );
      for (const band of d.bands)
        el(
          "rect",
          {
            x: band.x0,
            y: d.plot.y,
            width: Math.max(1, band.x1 - band.x0),
            height: d.plot.h,
            fill: "transparent",
            stroke: "none",
            class: "chart-band",
            "data-index": band.i,
          },
          svg,
        );
      host.append(svg, tip);
      hide();
    }

    function indexAt(event) {
      if (!svg || !cur.n) return -1;
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return -1;
      const x = ((event.clientX - rect.left) / rect.width) * cur.width;
      let best = -1,
        bestGap = Infinity;
      for (const band of cur.bands) {
        if (x >= band.x0 && x <= band.x1) return band.i;
        const gap = Math.abs(band.cx - x);
        if (gap < bestGap) {
          bestGap = gap;
          best = band.i;
        }
      }
      return best;
    }

    function show(i) {
      if (!cur.dots[i]) return hide();
      active = i;
      const dot = cur.dots[i];
      const rect = svg.getBoundingClientRect();
      const scale = rect.width ? rect.width / cur.width : 1;
      const band = cur.bands[i];
      glow.setAttribute("x", band.x0);
      glow.setAttribute("width", Math.max(1, band.x1 - band.x0));
      glow.setAttribute("opacity", 1);
      cross.setAttribute("x1", dot.x);
      cross.setAttribute("x2", dot.x);
      cross.setAttribute("opacity", 0.9);
      const rows = (h.tip && h.tip(i)) || [];
      tip.replaceChildren();
      for (const row of rows) {
        const line = document.createElement("div");
        line.className = "chart-tip-row";
        const key = document.createElement("span");
        key.textContent = row[0];
        const value = document.createElement("b");
        value.textContent = row[1];
        if (row[2]) value.className = row[2];
        line.append(key, value);
        tip.append(line);
      }
      tip.hidden = false;
      const px = dot.x * scale;
      const hostWidth = host.clientWidth || rect.width || cur.width;
      const flip = px > hostWidth * 0.62;
      tip.style.left = flip ? "" : Math.max(8, px + 14) + "px";
      tip.style.right = flip ? Math.max(8, hostWidth - px + 14) + "px" : "";
      tip.style.top = Math.max(8, cur.plot.y * scale) + "px";
    }

    function hide() {
      active = -1;
      if (cross) cross.setAttribute("opacity", 0);
      if (glow) glow.setAttribute("opacity", 0);
      tip.hidden = true;
    }

    function onMove(e) {
      const i = indexAt(e);
      if (i < 0) return hide();
      show(i);
    }
    function onLeave() {
      hide();
    }
    function onClick(e) {
      const i = indexAt(e);
      if (i < 0 || !h.onPick) return;
      h.onPick(i);
    }

    render(data);
    host.addEventListener("mousemove", onMove);
    host.addEventListener("mouseleave", onLeave);
    host.addEventListener("click", onClick);
    return {
      update(next) {
        render(next);
      },
      show,
      hide,
      destroy() {
        host.removeEventListener("mousemove", onMove);
        host.removeEventListener("mouseleave", onLeave);
        host.removeEventListener("click", onClick);
        host.replaceChildren();
      },
      get active() {
        return active;
      },
    };
  }

  return { PAD, COLORS, layout, mount };
});
