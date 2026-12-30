const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const B = require("../core.js");
const Q = require("../quote-image.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const css = read("style.css");
const printBlock = css.slice(css.lastIndexOf("@media print"));

test("方案B：官方 3D 熊猫离线内联且无圆圈贴纸框", () => {
  const html = read("index.html");
  const avatar = html.match(/data:image\/png;base64,([^"]+)/)[1];
  assert.equal(
    crypto.createHash("sha256").update(Buffer.from(avatar, "base64")).digest("hex"),
    "fd8d593e7527d7b0e12e492ad7e389a3257b41caca16b1ee7453a062fd3971b2",
  );
  const rule = css.match(/\.hero-panda\s*\{([^}]*)\}/)[1];
  assert.doesNotMatch(rule, /border-radius|background|border:/);
  assert.match(rule, /bottom:\s*-\d+px/, "熊猫要探身叠加在卡片边缘");
  assert.match(css, /\.hero-panda img\s*\{[^}]*drop-shadow/);
  assert.match(read("ui.js"), /pandaSource\(\)/);
});

test("方案B：明净白瓷配色与商业软件骨架", () => {
  for (const token of ["--bg: #f6f7f9", "--card: #ffffff", "--line: #e5e7eb", "--blue: #2563eb", "--green: #10b981"])
    assert.ok(css.includes(token), token);
  assert.match(css, /--side-w:\s*210px/);
  const ui = read("ui.js");
  for (const item of ["利润测算", "报价核对", "会议任务", "全部工具 (12)", "数据在本机处理"])
    assert.ok(ui.includes(item), item);
  const app = read("app.js");
  assert.ok(app.includes('action("导出表格"') && app.includes('action("打印 PDF"') && app.includes('action("保存报价图"'));
  assert.ok(app.includes("[0, 5, 10]") && app.includes("[0, 6, 13]"));
});

test("报价图：2 倍高清白纸排版，不含按钮、工具栏和邮箱", () => {
  const base = {
    seller: "光禾工作室", buyer: "云杉生活", date: "2026-12-30", currency: "人民币",
    valid: 15, reference: "BJ-20261230", discount: 10, tax: 6,
  };
  const bill = B.bill(base, B.offer(0).list, "确认报价后另行约定交付时间与付款方式。");
  const sheet = Q.plan(bill, {});
  assert.equal(sheet.width, 750);
  assert.equal(sheet.scale, 2);
  assert.equal(sheet.pixelWidth, 1500);
  assert.equal(sheet.pixelHeight, sheet.height * 2);
  const texts = sheet.ops.filter((o) => o.op === "text").map((o) => o.text).join("\n");
  assert.ok(texts.includes("报价单") && texts.includes("云杉生活") && texts.includes("1,431.00"));
  assert.doesNotMatch(texts, /mailto|@|导出表格|打印|保存报价图|撤销|演示数据|工具栏/);
  const more = Q.plan(
    B.bill(base, B.offer(1).list, "确认报价后另行约定交付时间与付款方式。"),
    {},
  );
  assert.ok(more.height > sheet.height, "项目变多时报价图要变高");
  assert.equal(Q.fileName(bill, {}), "报价单-BJ-20261230.png");
  assert.equal(typeof Q.draw, "function");
  assert.throws(() => Q.draw(null, sheet));
});

test("报价图：中文标签可随界面语言切换", () => {
  const base = {
    seller: "Studio", buyer: "Shop", date: "2026-12-30", currency: "CNY",
    valid: 15, reference: "Q01", discount: 0, tax: 0,
  };
  const bill = B.bill(base, B.offer(0).list, "");
  const en = Q.plan(bill, { t: (s) => ({ 报价单: "Quote", 供应方: "Supplier", 客户: "Customer" })[s] || s });
  const texts = en.ops.filter((o) => o.op === "text").map((o) => o.text);
  assert.ok(texts.includes("Quote") && texts.includes("Supplier") && texts.includes("Customer"));
  assert.ok(
    en.ops.some((o) => o.op === "rect" && String(o.color).toLowerCase() === "#2563eb"),
    "保留皇家蓝标识线",
  );
});

test("打印：单页干净白底，隐藏侧栏、按钮和品牌邮箱", () => {
  assert.match(printBlock, /@page\s*\{[\s\S]*?size:\s*A4/);
  for (const sel of [".side", ".topbar", ".input-col", ".hero", ".mix", ".card-head", ".btn", "footer"])
    assert.ok(
      new RegExp(sel.replace(".", "\\.") + "[\\s\\S]{0,500}?display:\\s*none").test(printBlock),
      sel + " 打印时必须隐藏",
    );
  assert.doesNotMatch(printBlock, /mailto/);
  assert.match(printBlock, /\.quote\s*\{[\s\S]*?border:\s*0/);
  assert.match(css, /@media print/);
});

test("中英切换与授权页脚", () => {
  const ui = read("ui.js");
  assert.ok(ui.includes('["zh", "中文"]') && ui.includes('["en", "English"]'));
  assert.ok(ui.includes('"pandao-language"'), "沿用 i18n 的语言按钮，不另造一套");
  assert.ok(ui.includes("个人与非商用免费 · 商用授权联系 "));
  assert.ok(ui.includes("mailto:tianchaodaxing@gmail.com"));
  const i18n = read("i18n.js");
  for (const key of ['"保存报价图": "Save quote image"', '"可直接发客户": "Ready to send"', '"请补齐客户信息": "Complete customer details"'])
    assert.ok(i18n.includes(key), key);
});

test("来源只显示导入文件，状态牌随资料变化", () => {
  const ui = read("ui.js");
  assert.ok(ui.includes('el.hidden = !/^文件：/.test(text)'));
  assert.equal(ui.includes("演示数据"), false, "界面不留演示数据标记");
  const app = read("app.js");
  assert.ok(app.includes('["ok", "可直接发客户"]'));
  assert.ok(app.includes('["warn", "请补齐客户信息"]'));
  assert.ok(app.includes('["warn", "请补齐报价项目"]'));
});

test("全站零外部请求", () => {
  for (const file of ["index.html", "style.css", "core.js", "i18n.js", "ui.js", "app.js", "quote-image.js"]) {
    const text = read(file);
    assert.doesNotMatch(text, /(?:src\s*[:=]\s*["']https?:|<link[^>]+href\s*=\s*["']https?:|url\(\s*["']?https?:|@import|fonts\.googleapis|cdn\.)/i, file);
    assert.doesNotMatch(text, /url\(\s*["']?https?:/, file);
    assert.doesNotMatch(text, /@import/, file);
  }
  assert.ok(read("index.html").includes('src="vendor/xlsx.full.min.js"'));
});
