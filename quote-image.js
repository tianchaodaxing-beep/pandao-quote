(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.QuoteImage = api;
})(globalThis, function () {
  "use strict";
  // 客户报价图：纯离线 Canvas 渲染，2 倍高清白纸版式，不含按钮、工具栏和邮箱。
  // plan() 只做排版计算（Node 可测），draw() 才需要画布。
  const PAPER = { width: 750, padding: 48, scale: 2 };
  const INK = "#0F172A";
  const BODY = "#334155";
  const MUTED = "#64748B";
  const LINE = "#E5E7EB";
  const HAIR = "#EEF1F5";
  const SOFT = "#F6F7F9";
  const BLUE = "#2563EB";
  const FONT =
    '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Malgun Gothic",system-ui,sans-serif';

  function charWidth(ch, size) {
    const c = ch.codePointAt(0);
    if (c >= 0x2e80) return size;
    if (c === 32) return size * 0.3;
    if (c >= 0x30 && c <= 0x39) return size * 0.56;
    if (c >= 0x41 && c <= 0x5a) return size * 0.66;
    if (c >= 0x61 && c <= 0x7a) return size * 0.54;
    if (c >= 0x2000) return size * 0.9;
    return size * 0.5;
  }

  function textWidth(text, size) {
    let w = 0;
    for (const ch of String(text)) w += charWidth(ch, size);
    return w;
  }

  function units(text) {
    const out = [];
    let buf = "";
    for (const ch of String(text)) {
      const c = ch.codePointAt(0);
      if (ch === "\n") {
        if (buf) out.push(buf);
        buf = "";
        out.push("\n");
      } else if (c >= 0x2e80) {
        if (buf) out.push(buf);
        buf = "";
        out.push(ch);
      } else if (ch === " ") {
        if (buf) out.push(buf);
        buf = "";
        out.push(" ");
      } else buf += ch;
    }
    if (buf) out.push(buf);
    return out;
  }

  function wrap(text, size, maxWidth) {
    const lines = [];
    let line = "";
    let width = 0;
    for (const unit of units(text)) {
      if (unit === "\n") {
        lines.push(line.replace(/\s+$/, ""));
        line = "";
        width = 0;
        continue;
      }
      const w = textWidth(unit, size);
      if (line && width + w > maxWidth) {
        lines.push(line.replace(/\s+$/, ""));
        line = unit === " " ? "" : unit;
        width = unit === " " ? 0 : w;
        continue;
      }
      line += unit;
      width += w;
    }
    if (line.trim()) lines.push(line.replace(/\s+$/, ""));
    return lines.length ? lines : [""];
  }

  function defaultMoney(n) {
    return new Intl.NumberFormat("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }

  function plan(bill, options) {
    const opts = options || {};
    const t = opts.t || ((s) => s);
    const fmt = opts.money || defaultMoney;
    const W = PAPER.width;
    const P = PAPER.padding;
    const CW = W - P * 2;
    const d = bill.data;
    const ops = [];
    const text = (x, y, value, size, color, extra) =>
      ops.push(
        Object.assign(
          { op: "text", x, y, text: String(value), size, weight: 400, color, align: "left" },
          extra || {},
        ),
      );
    const rect = (x, y, w, h, color, radius) =>
      ops.push({ op: "rect", x, y, w, h, color, radius: radius || 0 });
    const line = (x1, y1, x2, y2, color, width) =>
      ops.push({ op: "line", x1, y1, x2, y2, color, width: width || 1 });
    let y = P;

    text(P, y + 30, t("报价单"), 32, INK, { weight: 700 });
    text(W - P, y + 16, t("报价编号") + "  " + d.reference, 13, MUTED, {
      align: "right",
    });
    y += 46;
    rect(P, y, 52, 4, BLUE, 2);
    y += 30;

    const pairs = [
      [t("供应方"), d.seller],
      [t("客户"), d.buyer],
      [t("报价日期"), d.date],
      [t("有效天数"), d.valid + " " + t("天")],
      [t("币种"), d.currency],
    ];
    const colW = (CW - 28) / 2;
    for (let i = 0; i < pairs.length; i += 2) {
      const cells = pairs.slice(i, i + 2).map(([label, value]) => ({
        label,
        lines: wrap(String(value), 16, colW),
      }));
      const rowH = 20 + Math.max.apply(null, cells.map((c) => c.lines.length)) * 22 + 10;
      cells.forEach((cell, n) => {
        const x = P + n * (colW + 28);
        text(x, y + 12, cell.label, 12, MUTED);
        cell.lines.forEach((l, k) =>
          text(x, y + 34 + k * 22, l, 16, INK, { weight: 600 }),
        );
      });
      y += rowH;
    }
    y += 8;

    const nameX = P + 16;
    const qtyRight = P + CW * 0.58;
    const priceRight = P + CW * 0.79;
    const amountRight = P + CW - 16;
    const nameW = qtyRight - nameX - 24;
    rect(P, y, CW, 38, SOFT, 6);
    text(nameX, y + 25, t("项目"), 12, MUTED, { weight: 600 });
    text(qtyRight, y + 25, t("数量"), 12, MUTED, { align: "right", weight: 600 });
    text(priceRight, y + 25, t("单价"), 12, MUTED, { align: "right", weight: 600 });
    text(amountRight, y + 25, t("金额"), 12, MUTED, { align: "right", weight: 600 });
    y += 38;
    for (const row of bill.lines) {
      const lines = wrap(row.name, 14, nameW).slice(0, 3);
      const rowH = Math.max(40, 18 + lines.length * 20);
      lines.forEach((l, n) => text(nameX, y + 26 + n * 20, l, 14, INK));
      text(qtyRight, y + 26, row.quantity, 14, INK, { align: "right" });
      text(priceRight, y + 26, fmt(row.price), 14, INK, { align: "right" });
      text(amountRight, y + 26, fmt(row.amount), 14, INK, {
        align: "right",
        weight: 600,
      });
      y += rowH;
      line(P + 16, y, P + CW - 16, y, HAIR);
    }
    y += 16;

    const blockW = 300;
    const bx = W - P - blockW;
    const totalRow = (label, value) => {
      text(bx, y + 16, label, 13, MUTED);
      text(W - P, y + 16, value, 14, INK, { align: "right", weight: 600 });
      y += 28;
    };
    totalRow(t("项目合计"), fmt(bill.subtotal));
    totalRow(
      t("折扣") + " (" + d.discount + "%)",
      (bill.discount ? "−" : "") + fmt(bill.discount),
    );
    totalRow(t("税额") + " (" + d.tax + "%)", fmt(bill.tax));
    y += 2;
    line(bx, y, W - P, y, LINE);
    y += 12;
    text(bx, y + 28, t("报价合计"), 15, INK, { weight: 600 });
    const amountText = fmt(bill.total);
    const currencyText = " " + d.currency;
    const currencyW = textWidth(currencyText, 15);
    text(W - P, y + 28, currencyText, 15, MUTED, { align: "right", weight: 600 });
    text(W - P - currencyW, y + 28, amountText, 26, INK, {
      align: "right",
      weight: 700,
    });
    y += 48;

    if (String(bill.note || "").trim()) {
      y += 6;
      text(P, y + 12, t("交付与付款说明"), 12, MUTED);
      y += 26;
      for (const l of wrap(bill.note, 13, CW)) {
        text(P, y + 12, l, 13, BODY);
        y += 22;
      }
    }

    const height = Math.ceil(y + P);
    return {
      width: W,
      height,
      scale: PAPER.scale,
      pixelWidth: W * PAPER.scale,
      pixelHeight: height * PAPER.scale,
      ops,
    };
  }

  function draw(canvas, sheet) {
    if (!canvas || typeof canvas.getContext !== "function")
      throw Error("需要画布才能生成报价图");
    const s = sheet.scale || PAPER.scale;
    canvas.width = Math.round(sheet.width * s);
    canvas.height = Math.round(sheet.height * s);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("需要画布才能生成报价图");
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.textBaseline = "alphabetic";
    for (const o of sheet.ops) {
      if (o.op === "rect") {
        ctx.fillStyle = o.color;
        if (o.radius && typeof ctx.roundRect === "function") {
          ctx.beginPath();
          ctx.roundRect(o.x, o.y, o.w, o.h, o.radius);
          ctx.fill();
        } else ctx.fillRect(o.x, o.y, o.w, o.h);
      } else if (o.op === "line") {
        ctx.strokeStyle = o.color;
        ctx.lineWidth = o.width;
        ctx.beginPath();
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
      } else {
        ctx.font = (o.weight >= 600 ? "600 " : "400 ") + o.size + "px " + FONT;
        ctx.fillStyle = o.color;
        ctx.textAlign = o.align === "right" ? "right" : "left";
        ctx.fillText(o.text, o.x, o.y);
      }
    }
    return canvas;
  }

  function fileName(bill, options) {
    const t = (options && options.t) || ((s) => s);
    const reference = String(bill.data.reference).replace(/[\\/:*?"<>|\s]+/g, "-");
    return t("报价单") + "-" + (reference || "quote") + ".png";
  }

  return { PAPER, plan, draw, wrap, textWidth, fileName };
});
