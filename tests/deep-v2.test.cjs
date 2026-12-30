const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const B = require("../core.js");
const Q = require("../quote-image.js");
const C = require("../chart.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const base = {
  seller: "Studio",
  buyer: "Shop",
  reference: "Q01",
  date: "2026-12-30",
  currency: "CNY",
  valid: 15,
};
const offer = B.offer(1);
const items = offer.list;
const internal = offer.internal;
const LEVELS = [0, 5, 10, 15, 20, 25, 30];

test("深度 v2：折扣低于内部底价时逐行红标并给出最低安全报价", () => {
  const safe = B.analyze(items, 5, 0, internal, base);
  assert.equal(safe.belowCount, 0);
  assert.equal(safe.lines[0].status, "安全");
  assert.equal(safe.maxSafeDiscount, 14.28);
  const deep = B.analyze(items, 20, 0, internal, base);
  assert.ok(deep.belowCount >= 1, "20% 折扣必须出现低于底价的行");
  const line = deep.lines.find((l) => l.belowFloor);
  assert.equal(line.status, "低于底价");
  assert.ok(line.unitNet < line.floor);
  assert.equal(line.floor, internal[line.sku].floor);
  assert.ok(line.safeDiscount < 20);
  // 按最低安全折扣报价时不再低于底价
  const at = B.analyze(items, line.safeDiscount, 0, internal, base);
  assert.equal(at.belowCount, 0);
  // 底价即最低安全单价
  const floorQuote = B.analyze(
    items.map((i) => ({ ...i, price: internal[i.sku].floor })),
    0,
    0,
    internal,
    base,
  );
  assert.equal(floorQuote.belowCount, 0);
  assert.ok(floorQuote.lines.every((l) => l.atFloor));
});

test("深度 v2：未录底价的行不参与底价红线", () => {
  const a = B.analyze(items, 5, 0, {}, base);
  assert.equal(a.unpricedCount, items.length);
  assert.equal(a.belowCount, 0);
  assert.equal(a.maxSafeDiscount, null);
  assert.equal(a.safeRoom, null);
  assert.equal(a.marginPct, null);
  assert.equal(a.breakEvenTotal, null);
  assert.ok(a.lines.every((l) => l.status === "未录底价"));
});

test("深度 v2：折扣档与数量档阶梯折算", () => {
  const ladder = B.discountLadder(items, 0, internal, LEVELS);
  assert.equal(ladder.length, 7);
  assert.equal(ladder[0].total, 10100);
  assert.equal(ladder[1].total, 9595);
  for (let i = 1; i < ladder.length; i++) {
    assert.ok(ladder[i].total < ladder[i - 1].total, "折扣越深成交额越低");
    assert.ok(ladder[i].marginPct < ladder[i - 1].marginPct, "折扣越深毛利率越低");
  }
  assert.equal(ladder.find((p) => p.level === 15).belowCount, 1);
  assert.equal(ladder.find((p) => p.level === 10).belowCount, 0);
  const tiers = B.tierLadder(items, 0, internal, B.DEFAULT_TIERS);
  assert.equal(tiers.length, 3);
  assert.equal(tiers[0].total, 10100);
  assert.equal(tiers[1].total, 19190);
  assert.equal(tiers[2].total, 27270);
  assert.ok(tiers[2].total > tiers[1].total);
  assert.equal(B.scaleItems(items, 2)[0].quantity, 400);
  assert.throws(() => B.scaleItems(items, 0), /大于 0/);
});

test("深度 v2：对外客户文件 100% 不含内部底价、成本与毛利", () => {
  const bill = B.bill(
    { ...base, discount: 5, tax: 0 },
    items,
    "确认报价后另行约定交付时间与付款方式。",
  );
  const rows = B.customerRows(bill);
  assert.ok(B.assertCustomerSafe(rows));
  const headers = Object.keys(rows[0]).join(",");
  const csv = B.toCsv(rows);
  assert.doesNotMatch(headers + csv, /底价|成本|毛利|进价/);
  assert.ok(csv.includes("报价编号") && csv.includes("报价合计"));
  // 客户报价图同样不得出现内部字段
  const sheet = Q.plan(bill, {});
  const texts = sheet.ops
    .filter((o) => o.op === "text")
    .map((o) => o.text)
    .join("\n");
  assert.doesNotMatch(texts, /底价|成本|毛利|进价/);
  assert.ok(texts.includes("报价单"));
  // 内部核对单才带内部字段
  const inside = B.internalRows(B.analyze(items, 5, 0, internal, base));
  const insideHeaders = Object.keys(inside[0]).join(",");
  assert.match(insideHeaders, /内部底价/);
  assert.match(insideHeaders, /成本单价/);
  assert.match(insideHeaders, /毛利额/);
  assert.match(insideHeaders, /最低安全折扣/);
  assert.equal(inside.length, bill.lines.length);
  // 拦截器会把内部字段挡下来
  assert.throws(() => B.assertCustomerSafe([{ 内部底价: 36 }]), /内部字段/);
  assert.throws(() => B.assertCustomerSafe([{ cost: 1 }]), /内部字段/);
  assert.throws(() => B.assertCustomerSafe([{ 毛利率: "20%" }]), /内部字段/);
});

test("深度 v2：本机 JSON 存档可完整还原", () => {
  const state = {
    data: { ...base, discount: 5, tax: 6 },
    list: items,
    note: "付款方式另行约定。",
    internal,
    tiers: B.DEFAULT_TIERS,
    chartMode: "quantity",
  };
  const back = B.normalizeState(B.snapshot(state));
  assert.equal(back.version, 2);
  assert.equal(back.data.reference, "Q01");
  assert.equal(back.data.discount, 5);
  assert.equal(back.data.tax, 6);
  assert.equal(back.list.length, items.length);
  assert.equal(back.list[0].sku, items[0].sku);
  assert.deepEqual(back.internal, internal);
  assert.equal(back.tiers.length, 3);
  assert.equal(back.chartMode, "quantity");
  assert.equal(back.note, "付款方式另行约定。");
  const before = B.bill(state.data, state.list, state.note);
  const after = B.bill(back.data, back.list, back.note);
  assert.equal(after.total, before.total);
  assert.equal(after.tax, before.tax);
  assert.throws(() => B.normalizeState("{"));
  assert.throws(() => B.normalizeState({ list: [] }), /没有报价项目/);
  assert.throws(() => B.normalizeState(null), /存档/);
});

test("深度 v2：内部底价表按商品编号归一导入", () => {
  const book = B.internalBook([
    { 商品编号: " sku-a1 ", 内部底价: "36", 成本单价: "" },
    { 商品编号: "", 内部底价: 1 },
    { 商品编号: "SKU-B", 内部底价: "", 成本单价: "" },
  ]);
  assert.deepEqual(Object.keys(book), ["SKU-A1"]);
  assert.deepEqual(book["SKU-A1"], { sku: "sku-a1", floor: 36, cost: null });
  assert.throws(
    () => B.internalBook([{ 商品编号: "X", 内部底价: "-1" }]),
    /不小于 0/,
  );
});

test("深度 v2：双折线图几何与底价红线", () => {
  const points = B.discountLadder(items, 0, internal, LEVELS);
  const a = B.analyze(items, 5, 0, internal, base);
  const d = C.layout(points, {
    width: 900,
    height: 300,
    breakEvenTotal: a.breakEvenTotal,
    safeLevel: a.maxSafeDiscount,
    levels: LEVELS,
    currentIndex: 1,
  });
  assert.equal(d.n, 7);
  assert.equal(d.series.length, 2);
  assert.deepEqual(
    d.series.map((s) => s.key),
    ["total", "margin"],
  );
  for (const s of d.series)
    for (const p of s.points) {
      assert.ok(p.x >= d.plot.x && p.x <= d.plot.x + d.plot.w);
      assert.ok(p.y >= d.plot.y - 1 && p.y <= d.plot.y + d.plot.h + 1);
    }
  for (let i = 1; i < d.series[0].points.length; i++)
    assert.ok(
      d.series[0].points[i].y > d.series[0].points[i - 1].y,
      "成交额下降时折线应向下走",
    );
  assert.ok(d.breakEven && d.breakEven.value === a.breakEvenTotal);
  assert.ok(d.safe && Math.abs(d.safe.value - a.maxSafeDiscount) < 1e-9);
  assert.equal(d.dots[1].current, true);
  assert.equal(d.dots[3].below, true);
  assert.equal(d.bands.length, 7);
  assert.equal(C.layout([], {}).n, 0);
});

test("深度 v2：首屏仪表盘与三标签结构", () => {
  const app = read("app.js");
  for (const token of [
    'id: "dashboard"',
    'class: "kpi-row"',
    "chart-host",
    "内部底价对照",
    "阶梯报价对比",
    "对外文件与隔离",
    "print-internal",
    "assertCustomerSafe",
  ])
    assert.ok(app.includes(token), token);
  const css = read("style.css");
  for (const token of [".kpi-row", ".chart-tip", ".internal-doc", "body.print-internal .internal-doc"])
    assert.ok(css.includes(token), token);
});

test("深度 v2：新文件零外部请求并已挂载", () => {
  for (const file of ["chart.js", "core.js", "app.js", "style.css", "index.html"]) {
    const text = read(file);
    assert.doesNotMatch(
      text,
      /(?:src\s*[:=]\s*["']https?:|<link[^>]+href\s*=\s*["']https?:|url\(\s*["']?https?:|@import|fonts\.googleapis|cdn\.)/i,
      file,
    );
  }
  assert.ok(read("index.html").includes('src="chart.js"'));
  assert.ok(read("app.js").includes("QuoteChart"));
});
