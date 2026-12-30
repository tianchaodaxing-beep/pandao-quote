(() => {
  "use strict";
  const U = Pandao,
    B = Business,
    { h, field, action, money } = U;
  const L = globalThis.PandaoLang || { t: (s) => s, language: "zh" };
  const C = globalThis.QuoteChart;
  const app = U.mount({ id: "quote-tool", title: "报价单生成器", station: "AI 报价台" });

  let list = [];
  let internal = {};
  const tiers = B.DEFAULT_TIERS.map((t) => ({ ...t }));
  let chartMode = "discount";
  let chart = null;
  let points = [];
  let tierPoints = [];
  let currentIndex = -1;
  let appliedTier = 0;
  const LEVELS = [0, 5, 10, 15, 20, 25, 30];

  // 报价抬头：供应方、客户、单号、日期、币种、有效天数
  const head = U.panel("报价信息");
  const form = h("form", { class: "grid", onsubmit: (e) => e.preventDefault() });
  const now = B.dateString(new Date());
  for (const [label, key, val, type] of [
    ["供应方", "seller", "光禾工作室", "text"],
    ["客户", "buyer", "云杉生活", "text"],
    ["报价编号", "reference", "BJ-" + now.replace(/-/g, ""), "text"],
    ["报价日期", "date", now, "date"],
    ["币种", "currency", "人民币", "text"],
    ["有效天数", "valid", 15, "number"],
  ])
    form.append(field(label, key, val, type).wrap);
  form.id = "quote-form";
  head.append(form);

  // 报价项目明细：增删改实时重算
  const items = h("div", { id: "quote-items", class: "items" });
  const count = h("span", { class: "row-count", id: "item-count" });
  const add = action(
    "添加项目",
    () => {
      list.push({ sku: "", name: "", quantity: 1, price: 0, base: 1 });
      reset();
      draw();
      const first = document.getElementById("item-" + (list.length - 1) + "-name");
      if (first) first.focus();
    },
    "quiet",
    "plus",
  );
  const linesPanel = U.panel("报价项目");
  linesPanel.append(h("div", { class: "row-head" }, [count, add]), items);

  // 快捷折扣胶囊与税率胶囊
  const rates = h("div", { class: "rates" });
  for (const [label, k, options] of [
    ["折扣（%）", "discount", [0, 5, 10]],
    ["税率（%）", "tax", [0, 6, 13]],
  ]) {
    const f = field(label, k, 0, "number");
    f.input.setAttribute("form", "quote-form");
    const caps = h("div", { class: "caps" });
    const group = h("div", { class: "rate" }, [f.wrap, caps]);
    for (const v of options) {
      const btn = action(
        v + "%",
        () => {
          f.input.value = v;
          reset();
          refresh();
          U.source("编辑中");
        },
        "ratepick",
      );
      btn.dataset.rate = v;
      btn.setAttribute("aria-label", (k === "tax" ? "税率" : "折扣") + v + "%");
      caps.append(btn);
    }
    rates.append(group);
  }
  const ratesPanel = U.panel("折扣与税率");
  ratesPanel.append(rates);

  // 交付与付款说明
  const note = field(
    "交付与付款说明",
    "note",
    "确认报价后另行约定交付时间与付款方式。",
    "textarea",
  );
  note.wrap.firstElementChild.className = "sr-only";
  const notePanel = U.panel("交付与付款说明");
  notePanel.append(note.wrap);

  app.input.append(
    head,
    linesPanel,
    ratesPanel,
    notePanel,
    U.importPanel(
      "从表格导入项目",
      [{ 商品编号: "SKU-A1", 项目名称: "包装设计", 数量: 1, 单价: 1200 }],
      (data) => {
        reset();
        list = data.rows.map((r) => {
          const quantity = r.数量 ?? "";
          return {
            sku: r.商品编号 ?? "",
            name: r.项目名称 ?? "",
            quantity,
            price: r.单价 ?? "",
            base: quantity,
          };
        });
        draw();
      },
    ),
  );

  app.tools.append(
    action("导出表格", exportQuote, "", "save"),
    action("打印 PDF", printQuote, "", "print"),
    action("保存报价图", saveQuoteImage, "primary", "image"),
  );

  // ---------- 首屏：白瓷报价仪表盘 ----------
  const kpiRow = h("div", { class: "kpi-row", id: "kpi-row" });
  const chartHost = h("div", { class: "chart-host", id: "chart-host" });
  const chartLegend = h("div", { class: "chart-legend", id: "chart-legend" });
  const chipRow = h("div", { class: "chips", id: "level-chips" });
  const modeButtons = [
    ["discount", "按折扣档"],
    ["quantity", "按数量档"],
  ].map(([code, label]) => {
    const b = action(
      label,
      () => {
        chartMode = code;
        refresh();
      },
      "seg",
    );
    b.dataset.mode = code;
    b.setAttribute("aria-pressed", String(code === chartMode));
    return b;
  });
  const chartCard = h("section", { class: "card chart-card", id: "chart-card" }, [
    h("div", { class: "card-head" }, [
      h("h2", { class: "card-title", text: "折扣与毛利趋势" }),
      h(
        "div",
        { class: "seg", id: "chart-mode", role: "group", "aria-label": "横轴切换" },
        modeButtons,
      ),
    ]),
    chartHost,
    h("div", { class: "chart-foot" }, [chartLegend, chipRow]),
  ]);
  const dashboard = h("section", { class: "dashboard", id: "dashboard" }, [
    kpiRow,
    chartCard,
  ]);
  const workspace = app.input.parentElement;
  workspace.parentElement.insertBefore(dashboard, workspace);

  for (const [cls, label] of [
    ["total", "折后成交总额（左轴）"],
    ["margin", "净毛利率（右轴）"],
    ["floor", "底价保本线"],
    ["danger", "低于底价"],
  ])
    chartLegend.append(
      h("span", { class: "legend-item" }, [h("i", { class: "swatch " + cls }), label]),
    );

  // ---------- 深度功能：三个标签 ----------
  const deep = h("section", { class: "deep", id: "deep" });
  const tabBar = h("div", { class: "tabs", role: "tablist", "aria-label": "深度功能" });
  const tabHost = h("div", { class: "tab-host", id: "tab-host" });
  deep.append(tabBar, tabHost);
  workspace.after(deep);
  const tabButtons = [];
  const tabPanels = [];
  for (const [code, label] of [
    ["floor", "内部底价对照"],
    ["tiers", "阶梯报价对比"],
    ["export", "对外文件与隔离"],
  ]) {
    const b = h("button", {
      type: "button",
      class: "tab",
      role: "tab",
      id: "tab-" + code,
      "aria-controls": "panel-" + code,
      text: label,
    });
    b.dataset.tab = code;
    b.addEventListener("click", () => showTab(code));
    tabButtons.push(b);
    tabBar.append(b);
    const p = h("div", {
      class: "tab-panel",
      id: "panel-" + code,
      role: "tabpanel",
      "aria-labelledby": "tab-" + code,
    });
    p.dataset.tab = code;
    tabPanels.push(p);
    tabHost.append(p);
  }
  function showTab(code) {
    for (const b of tabButtons) {
      const on = b.dataset.tab === code;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const p of tabPanels) p.hidden = p.dataset.tab !== code;
  }

  // 标签一：内部底价录入、导入与逐行对照
  const bookTable = h("div", { class: "table-wrap", id: "book-table" });
  const addSku = field("商品编号", "book-sku", "", "text");
  const addFloor = field("内部底价", "book-floor", "", "number");
  const addCost = field("成本单价", "book-cost", "", "number");
  const addBook = action(
    "加入底价表",
    () => {
      const sku = addSku.input.value.trim();
      if (!sku) return U.notice("请填写商品编号", true);
      let floor = null,
        cost = null;
      try {
        floor = B.softNum(addFloor.input.value, "内部底价");
        cost = B.softNum(addCost.input.value, "成本单价");
      } catch (e) {
        return U.notice(e.message, true);
      }
      internal[B.skuKey(sku)] = { sku, floor, cost };
      addSku.input.value = "";
      addFloor.input.value = "";
      addCost.input.value = "";
      drawBook();
      refresh();
      U.notice("已加入底价表");
    },
    "quiet",
    "plus",
  );
  const bookPanel = U.panel("内部底价表（仅内部可见）");
  bookPanel.append(
    h("div", { class: "grid three" }, [addSku.wrap, addFloor.wrap, addCost.wrap]),
    h("div", { class: "actions" }, [addBook]),
    bookTable,
  );
  const checkTable = h("div", { id: "floor-check" });
  const checkSummary = h("p", { class: "summary", id: "floor-summary" });
  const checkPanel = U.panel("报价与底价逐行对照");
  checkPanel.append(checkSummary, checkTable);
  const importBook = U.importPanel(
    "从表格导入内部底价",
    [{ 商品编号: "SKU-A1", 内部底价: 36, 成本单价: 31 }],
    (data) => {
      internal = { ...internal, ...B.internalBook(data.rows) };
      drawBook();
      refresh();
    },
  );
  tabPanels[0].append(bookPanel, checkPanel, importBook);

  // 标签二：三档起订量与折扣并排比价
  const tierInputs = [];
  const tierGrid = h("div", { class: "tier-grid", id: "tier-grid" });
  tiers.forEach((tier, i) => {
    const mult = field("起订倍数", "tier-" + i + "-mult", tier.multiplier, "number");
    const disc = field("折扣（%）", "tier-" + i + "-disc", tier.discount, "number");
    mult.input.addEventListener("input", () => {
      const v = Number(mult.input.value);
      if (Number.isFinite(v) && v > 0) {
        tier.multiplier = v;
        refresh();
      }
    });
    disc.input.addEventListener("input", () => {
      const v = Number(disc.input.value);
      if (Number.isFinite(v) && v >= 0 && v <= 100) {
        tier.discount = v;
        refresh();
      }
    });
    tierInputs.push({ mult, disc });
    tierGrid.append(
      h("div", { class: "tier", id: "tier-" + i }, [
        h("h3", { class: "tier-title", text: "档 " + tier.label }),
        h("div", { class: "grid" }, [mult.wrap, disc.wrap]),
        h("div", { class: "tier-body", id: "tier-body-" + i }),
        action("应用此档", () => applyTier(i), "quiet", "check"),
      ]),
    );
  });
  const tierPanel = U.panel("三档阶梯报价并排比价");
  tierPanel.append(
    h("p", {
      class: "hint",
      text: "每档按倍数放大数量并套用自己的折扣，应用后可直接看首屏趋势。",
    }),
    tierGrid,
  );
  tabPanels[1].append(tierPanel);

  // 标签三：对外文件与内部留档严格分开
  const isolation = h("div", { class: "isolation", id: "isolation" });
  const customerPanel = U.panel("给客户的文件（不含任何内部字段）");
  customerPanel.append(
    h("div", { class: "actions" }, [
      action("导出客户表格", exportQuote, "", "save"),
      action("导出客户 CSV", exportQuoteCsv, "", "file"),
      action("打印客户 A4", printQuote, "", "print"),
      action("保存客户报价图", saveQuoteImage, "", "image"),
    ]),
    isolation,
  );
  const internalPanel = U.panel("内部留档（不要发给客户）");
  internalPanel.append(
    h("div", { class: "actions" }, [
      action("导出内部底价核对单", exportInternal, "", "shield"),
      action("打印内部核对单", printInternal, "", "print"),
    ]),
  );
  const archivePanel = U.panel("本机存档与还原");
  archivePanel.append(
    h("div", { class: "actions" }, [
      action("保存存档 JSON", saveArchive, "", "save"),
      U.fileInput("读取存档 JSON", loadArchive, false, ".json"),
    ]),
    h("p", {
      class: "hint",
      text: "存档只写在本机文件里，断网也能还原整单、底价表和三档设置。",
    }),
  );
  tabPanels[2].append(customerPanel, internalPanel, archivePanel);

  // 内部核对单：只在打印内部文件时出现
  const internalDoc = h("article", { class: "internal-doc", id: "internal-doc" });
  deep.after(internalDoc);

  // ---------- 计算与渲染 ----------
  function read() {
    return B.bill(U.values(form), list, note.input.value);
  }

  function analysisOf(bill) {
    return B.analyze(
      list,
      form.elements.discount.value,
      form.elements.tax.value,
      internal,
      bill.data,
    );
  }

  function statusFor(e) {
    return /项目/.test(String((e && e.message) || ""))
      ? ["warn", "请补齐报价项目"]
      : ["warn", "请补齐客户信息"];
  }

  function currentLevels() {
    const raw = form.elements.discount.value;
    const current = Number(raw);
    const set = new Set(LEVELS);
    if (raw !== "" && Number.isFinite(current) && current >= 0 && current <= 100)
      set.add(current);
    return [...set].sort((a, b) => a - b);
  }

  function kpi(label, value, unit, sub, tone) {
    return h("div", { class: "kpi " + (tone || "") }, [
      h("div", { class: "kpi-label", text: label }),
      h("div", { class: "kpi-value" }, [
        h("strong", { text: value }),
        unit ? h("span", { class: "kpi-unit", text: unit }) : null,
      ]),
      h("div", { class: "kpi-sub", text: sub }),
    ]);
  }

  function renderDashboard(bill, a, error) {
    U.clear(kpiRow);
    if (error || !bill || !a) {
      kpiRow.append(
        kpi("客户应付总额", "—", "", "请先补齐报价资料", "warn"),
        kpi("折后综合毛利率", "—", "", "需要内部底价与成本", ""),
        kpi("触及/低于内部底价行数", "—", "", "—", ""),
        kpi("最大可让利安全空间", "—", "", "—", ""),
      );
      renderChart(null);
      return;
    }
    const d = bill.data;
    const unit = { 人民币: "CNY", 美元: "USD", 韩元: "KRW" }[d.currency] || d.currency;
    const touched = a.belowCount + a.atFloorCount;
    kpiRow.append(
      kpi(
        "客户应付总额",
        money(bill.total),
        unit,
        "未税 " + money(bill.net) + " · 税额 " + money(bill.tax),
        "ok",
      ),
      kpi(
        "折后综合毛利率",
        a.marginPct === null ? "—" : a.marginPct + "%",
        "",
        a.grossTotal === null
          ? "先录入内部成本"
          : "毛利额 " + money(a.grossTotal) + " · 成本 " + money(a.costTotal),
        a.marginPct === null ? "warn" : a.marginPct <= 0 ? "danger" : a.marginPct < 10 ? "warn" : "ok",
      ),
      kpi(
        "触及/低于内部底价行数",
        String(touched),
        "行",
        "低于 " + a.belowCount + " · 触及 " + a.atFloorCount + " · 未录 " + a.unpricedCount,
        a.belowCount ? "danger" : touched || a.unpricedCount ? "warn" : "ok",
      ),
      kpi(
        "最大可让利安全空间",
        a.safeRoom === null ? "—" : money(a.safeRoom),
        a.safeRoom === null ? "" : "元（未税）",
        a.maxSafeDiscount === null
          ? "先录入全部底价"
          : "最多给到 " + a.maxSafeDiscount + "% 折扣 · 当前 " + a.rate + "%",
        a.safeRoom === null ? "warn" : a.safeRoom <= 0 ? "danger" : "ok",
      ),
    );
    renderChart(a);
  }

  function renderChart(a) {
    const levels = currentLevels();
    let pts = [];
    if (a) {
      pts =
        chartMode === "quantity"
          ? B.tierLadder(list, form.elements.tax.value, internal, tiers)
          : B.discountLadder(list, form.elements.tax.value, internal, levels);
    }
    points = pts;
    currentIndex = -1;
    if (chartMode === "quantity") currentIndex = Math.min(appliedTier, pts.length - 1);
    else {
      const current = Number(form.elements.discount.value);
      currentIndex = pts.findIndex((p) => p.level === current);
    }
    for (const b of modeButtons)
      b.setAttribute("aria-pressed", String(b.dataset.mode === chartMode));
    const width = chartHost.clientWidth || 880;
    const height = width < 560 ? 260 : 300;
    const data = C.layout(pts, {
      width,
      height,
      breakEvenTotal: a ? a.breakEvenTotal : null,
      safeLevel: a && chartMode === "discount" ? a.maxSafeDiscount : null,
      levels: chartMode === "quantity" ? tiers.map((t) => t.multiplier) : levels,
      currentIndex,
    });
    if (!chart)
      chart = C.mount(chartHost, data, { money, tip: tipRows, onPick });
    else chart.update(data);
    renderChips();
  }

  function tipRows(i) {
    const p = points[i];
    if (!p) return [];
    return [
      ["档位", p.label],
      ["客户总价", money(p.total)],
      ["综合毛利额", p.gross === null ? "—" : money(p.gross)],
      ["毛利率", p.marginPct === null ? "—" : p.marginPct + "%"],
      [
        "距底价安全边际",
        p.minHeadroom === null ? "未录底价" : money(p.minHeadroom) + " / 件",
      ],
      ["低于底价行数", String(p.belowCount), p.belowCount ? "danger" : ""],
      ["点击", "套用此档"],
    ];
  }

  function onPick(i) {
    try {
      const p = points[i];
      if (!p) return;
      if (chartMode === "quantity") return applyTier(i);
      form.elements.discount.value = p.level;
      reset();
      refresh();
      U.source("编辑中");
      U.notice("已按 " + p.label + " 试算");
    } catch (e) {
      U.notice(e.message, true);
    }
  }

  function renderChips() {
    U.clear(chipRow);
    chipRow.append(h("span", { class: "chips-label", text: "点档位直接试算" }));
    points.forEach((p, i) => {
      const b = action(p.label, () => onPick(i), "chip");
      if (p.belowCount) b.classList.add("danger");
      if (i === currentIndex) b.setAttribute("aria-pressed", "true");
      chipRow.append(b);
    });
  }

  function applyTier(i) {
    const tier = tiers[i];
    if (!tier) return;
    list = list.map((row) => {
      const base = Number(row.base ?? row.quantity);
      const scaled = Number.isFinite(base) && base > 0 ? base * tier.multiplier : NaN;
      return { ...row, quantity: Number.isFinite(scaled) ? B.round(scaled) : row.quantity };
    });
    form.elements.discount.value = tier.discount;
    appliedTier = i;
    reset();
    draw();
    U.source("编辑中");
    U.notice(
      "已套用档 " + tier.label + "：数量 ×" + tier.multiplier + "，折扣 " + tier.discount + "%",
    );
  }

  function cellInput(rec, key, label) {
    const input = h("input", {
      type: "number",
      step: "any",
      min: "0",
      class: "cell-input",
      "aria-label": label,
    });
    input.value = rec[key] === null || rec[key] === undefined ? "" : rec[key];
    input.addEventListener("input", () => {
      const text = input.value;
      let value = null,
        bad = false;
      if (text.trim() !== "") {
        const n = Number(text);
        if (Number.isFinite(n) && n >= 0) value = n;
        else bad = true;
      }
      rec[key] = value;
      input.classList.toggle("invalid", bad);
      if (bad) U.notice(label + "须为不小于 0 的数字", true);
      refresh();
    });
    return input;
  }

  function drawBook() {
    U.clear(bookTable);
    const rows = Object.values(internal).sort((a, b) => a.sku.localeCompare(b.sku));
    if (!rows.length) {
      bookTable.append(
        h("p", { class: "empty", text: "还没有内部底价，可在这里录入或从表格导入。" }),
      );
      return;
    }
    bookTable.append(
      h("table", {}, [
        h("thead", {}, h("tr", {}, ["商品编号", "内部底价", "成本单价", ""].map((t) => h("th", { text: t })))),
        h(
          "tbody",
          {},
          rows.map((rec) =>
            h("tr", {}, [
              h("td", {}, h("span", { class: "mono", text: rec.sku })),
              h("td", { class: "numeric" }, cellInput(rec, "floor", "内部底价")),
              h("td", { class: "numeric" }, cellInput(rec, "cost", "成本单价")),
              h(
                "td",
                { class: "numeric" },
                action(
                  "移除",
                  () => {
                    delete internal[B.skuKey(rec.sku)];
                    drawBook();
                    refresh();
                  },
                  "discard",
                  "close",
                ),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  const CHECK_COLUMNS = [
    { label: "商品编号", value: (l) => l.sku || "—" },
    { label: "项目", value: (l) => l.name },
    { label: "数量", number: true, value: (l) => l.quantity },
    { label: "单价", number: true, value: (l) => money(l.price) },
    { label: "折后单价", number: true, value: (l) => money(l.unitNet) },
    {
      label: "内部底价",
      number: true,
      value: (l) => (l.floor === null ? "未录入" : money(l.floor)),
    },
    {
      label: "成本单价",
      number: true,
      value: (l) => (l.cost === null ? "未录入" : money(l.cost)),
    },
    {
      label: "毛利额",
      number: true,
      value: (l) => (l.gross === null ? "—" : money(l.gross)),
    },
    {
      label: "毛利率",
      number: true,
      value: (l) => (l.marginPct === null ? "—" : l.marginPct + "%"),
    },
    { label: "状态", value: (l) => l.status },
    {
      label: "最低安全折扣",
      number: true,
      value: (l) => (l.safeDiscount === null ? "—" : l.safeDiscount + "%"),
    },
  ];

  function checkTableEl(a) {
    return h("div", { class: "table-wrap" }, [
      h(
        "table",
        {},
        [
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              CHECK_COLUMNS.map((c) =>
                h("th", { class: c.number ? "numeric" : "", text: c.label }),
              ),
            ),
          ),
          h(
            "tbody",
            {},
            a.lines.map((l) =>
              h(
                "tr",
                {
                  class: l.belowFloor ? "row-danger" : l.atFloor ? "row-warn" : "",
                },
                CHECK_COLUMNS.map((c) =>
                  h("td", {
                    class: c.number ? "numeric" : "",
                    text: c.value(l),
                  }),
                ),
              ),
            ),
          ),
        ],
      ),
    ]);
  }

  function metric(label, value, tone) {
    return h("div", { class: "metric " + (tone || "") }, [
      h("span", { text: label }),
      h("b", { text: value }),
    ]);
  }

  function renderDeep(bill, a, error) {
    U.clear(checkTable);
    if (error || !a) {
      checkTable.append(
        h("p", { class: "empty", text: error ? error.message : "请先补齐报价资料" }),
      );
      checkSummary.textContent = "";
    } else {
      checkTable.append(checkTableEl(a));
      checkSummary.textContent =
        "折后 " +
        money(a.net) +
        " · 毛利额 " +
        (a.grossTotal === null ? "—" : money(a.grossTotal)) +
        " · 毛利率 " +
        (a.marginPct === null ? "—" : a.marginPct + "%") +
        " · 低于底价 " +
        a.belowCount +
        " 行 · 最多给到 " +
        (a.maxSafeDiscount === null ? "—" : a.maxSafeDiscount + "%") +
        " 折扣";
    }
    tierPoints = a ? B.tierLadder(list, form.elements.tax.value, internal, tiers) : [];
    tierPoints.forEach((p, i) => {
      const body = document.getElementById("tier-body-" + i);
      if (!body) return;
      U.clear(body).append(
        metric("客户总价", money(p.total)),
        metric("毛利额", p.gross === null ? "—" : money(p.gross)),
        metric("毛利率", p.marginPct === null ? "—" : p.marginPct + "%"),
        metric(
          "低于底价",
          p.belowCount + " 行",
          p.belowCount ? "danger" : p.atFloorCount ? "warn" : "ok",
        ),
      );
    });
    renderIsolation(bill, error);
    drawInternalDoc(a, error);
  }

  function renderIsolation(bill, error) {
    U.clear(isolation);
    if (error || !bill) {
      isolation.append(h("p", { class: "empty", text: "请先补齐报价资料" }));
      return;
    }
    const rows = B.customerRows(bill);
    let ok = true,
      message = "已核对：客户文件 0 个内部字段";
    try {
      B.assertCustomerSafe(rows);
    } catch (e) {
      ok = false;
      message = e.message;
    }
    isolation.append(
      h("div", { class: "iso-col" }, [
        h("h3", { text: "客户文件会出现的列" }),
        h("ul", { class: "cols" }, Object.keys(rows[0]).map((c) => h("li", { text: c }))),
      ]),
      h("div", { class: "iso-col" }, [
        h("h3", { text: "只留在内部文件的字段" }),
        h(
          "ul",
          { class: "cols internal" },
          ["内部底价", "成本单价", "毛利额", "毛利率", "最低安全折扣"].map((c) =>
            h("li", { text: c }),
          ),
        ),
      ]),
      h("p", { class: "iso-result " + (ok ? "ok" : "danger"), text: message }),
    );
  }

  function drawInternalDoc(a, error) {
    U.clear(internalDoc);
    if (!a) {
      internalDoc.append(
        h("p", { class: "empty", text: error ? error.message : "请先补齐报价资料" }),
      );
      return;
    }
    const d = a.data || {};
    const pair = (key, value) =>
      h("div", {}, [h("span", { text: key }), h("strong", { text: value })]);
    internalDoc.append(
      h("header", {}, [
        h("h2", { text: "内部底价核对单" }),
        h("span", { class: "ref", text: d.reference || "" }),
      ]),
      h("section", { class: "parties" }, [
        pair("客户", d.buyer || ""),
        pair("报价日期", d.date || ""),
        pair("币种", d.currency || ""),
        pair("当前折扣", a.rate + "%"),
      ]),
      checkTableEl(a),
      h("p", {
        class: "note",
        text: "内部资料，只供内部留档，不发给客户。",
      }),
    );
  }

  function doc(v) {
    const d = v.data;
    const raw = (text) => h("span", { raw: true, text });
    const pair = (key, value) => h("div", {}, [h("span", { text: key }), raw(value)]);
    return h("article", { id: "print-quote", class: "quote" }, [
      h("header", {}, [
        h("h2", { text: "报价单" }),
        h("span", { class: "ref", raw: true, text: d.reference }),
      ]),
      h("section", { class: "parties" }, [
        pair("供应方", d.seller),
        pair("客户", d.buyer),
        pair("报价日期", d.date),
        pair("有效天数", d.valid),
        pair("币种", d.currency),
      ]),
      U.table(
        [
          { key: "name", label: "项目" },
          { key: "quantity", label: "数量", number: true },
          { key: "price", label: "单价", number: true, value: (r) => money(r.price) },
          { key: "amount", label: "金额", number: true, value: (r) => money(r.amount) },
        ],
        v.lines,
      ),
      h("section", { class: "totals" }, [
        pair("项目合计", money(v.subtotal)),
        pair("折扣", (v.discount ? "−" : "") + money(v.discount) + " (" + d.discount + "%)"),
        pair("税额", money(v.tax) + " (" + d.tax + "%)"),
        h("div", { class: "sum" }, [
          h("span", { text: "报价合计" }),
          raw(money(v.total) + " " + d.currency),
        ]),
      ]),
      h("p", { raw: true, class: "note", text: v.note }),
    ]);
  }

  function render(bill) {
    const v = bill || read(),
      d = v.data;
    U.enable(app);
    U.hero(app.hud, {
      label: "含税总额",
      value: money(v.total),
      unit: { 人民币: "CNY", 美元: "USD", 韩元: "KRW" }[d.currency] || d.currency,
      aux: [
        ["折扣减免", (v.discount ? "−" : "") + money(v.discount)],
        ["税额", money(v.tax)],
      ],
      status: ["ok", "可直接发客户"],
    });
    U.mix(app.mix, {
      label: "含税金额构成",
      parts: [
        ["未税金额", v.net, "blue", money(v.net)],
        ["税额", v.tax, "green", money(v.tax)],
      ],
    });
    for (const [i, row] of v.lines.entries()) {
      const cell = document.getElementById("item-" + i + "-amount");
      if (cell) cell.textContent = money(row.amount);
    }
    U.clear(app.paper).append(doc(v));
  }

  function refresh() {
    for (const btn of rates.querySelectorAll("button")) {
      const input = btn.closest(".rate").querySelector("input");
      btn.setAttribute("aria-pressed", String(btn.dataset.rate === input.value));
    }
    let bill = null,
      a = null,
      error = null;
    try {
      bill = read();
      a = analysisOf(bill);
    } catch (e) {
      error = e;
    }
    if (error) U.errorState(app, error, statusFor(error));
    else render(bill);
    renderDashboard(bill, a, error);
    renderDeep(bill, a, error);
  }

  function draw() {
    U.clear(items);
    list.forEach((row, i) => {
      const box = h("div", { class: "item-editor" });
      for (const [k, label, cls] of [
        ["name", "项目名称", "f-name"],
        ["sku", "商品编号", "f-sku"],
        ["quantity", "数量", "f-qty"],
        ["price", "单价", "f-price"],
      ]) {
        const f = field(
          label,
          "item-" + i + "-" + k,
          row[k] ?? "",
          k === "name" || k === "sku" ? "text" : "number",
        );
        f.wrap.classList.add(cls);
        f.input.addEventListener("input", () => {
          row[k] = f.input.value;
          if (k === "quantity") row.base = f.input.value;
        });
        box.append(f.wrap);
      }
      box.append(
        h("div", { class: "item-sum" }, [
          h("span", { text: "金额" }),
          h("strong", { id: "item-" + i + "-amount", text: "—" }),
        ]),
        action(
          "移除",
          () => {
            list.splice(i, 1);
            reset();
            draw();
          },
          "discard",
          "close",
        ),
      );
      items.append(box);
    });
    count.textContent = list.length + " 项";
    refresh();
  }

  function state() {
    return {
      data: {
        ...U.values(form),
        discount: form.elements.discount.value,
        tax: form.elements.tax.value,
      },
      list: list.map((r) => ({ ...r })),
      note: note.input.value,
      internal: JSON.parse(JSON.stringify(internal)),
      tiers: tiers.map((t) => ({ ...t })),
      chartMode,
    };
  }

  function syncTierInputs() {
    tiers.forEach((tier, i) => {
      if (!tierInputs[i]) return;
      tierInputs[i].mult.input.value = tier.multiplier;
      tierInputs[i].disc.input.value = tier.discount;
    });
  }

  function loadState(v) {
    if (!v) return;
    if (v.data)
      for (const k of Object.keys(v.data)) {
        const el = form.elements[k];
        if (el) el.value = v.data[k];
      }
    if (v.discount !== undefined) form.elements.discount.value = v.discount;
    if (v.tax !== undefined) form.elements.tax.value = v.tax;
    if (v.list)
      list = v.list.map((r) => ({
        sku: r.sku || "",
        name: r.name ?? "",
        quantity: r.quantity ?? "",
        price: r.price ?? "",
        base: r.base ?? r.quantity ?? "",
      }));
    if (v.internal) internal = v.internal;
    if (v.note !== undefined) note.input.value = v.note;
    if (v.chartMode) chartMode = v.chartMode;
    if (v.tiers) {
      v.tiers.forEach((t, i) => {
        if (tiers[i]) Object.assign(tiers[i], t);
      });
      syncTierInputs();
    }
    draw();
    drawBook();
  }

  // ---------- 对外文件与内部留档 ----------
  function exportQuote() {
    const v = read();
    U.exportRows("报价单.xlsx", B.assertCustomerSafe(B.customerRows(v)));
  }

  function exportQuoteCsv() {
    const v = read();
    const rows = B.assertCustomerSafe(B.customerRows(v));
    U.download(
      "报价单-" + String(v.data.reference || "quote") + ".csv",
      B.toCsv(rows),
      "text/csv;charset=utf-8",
    );
    U.notice("客户 CSV 已保存");
  }

  function exportInternal() {
    const a = analysisOf(read());
    U.exportRows("内部底价核对单.xlsx", B.internalRows(a));
  }

  function printQuote() {
    document.body.classList.remove("print-internal");
    render();
    window.print();
  }

  function printInternal() {
    refresh();
    document.body.classList.add("print-internal");
    window.print();
  }

  window.addEventListener("afterprint", () =>
    document.body.classList.remove("print-internal"),
  );

  function saveArchive() {
    const text = B.snapshot(state());
    U.download(
      "报价存档-" + String(form.elements.reference.value || "quote") + ".json",
      text,
      "application/json;charset=utf-8",
    );
    U.notice("存档已保存，可随时还原");
  }

  async function loadArchive(file) {
    const text = await file.text();
    loadState(B.normalizeState(text));
    U.source("文件：" + file.name);
    U.notice("已还原存档");
  }

  // 保存报价图：纯离线 Canvas 渲染 2 倍高清白纸客户报价单 PNG，可直接发微信 / KakaoTalk。
  async function saveQuoteImage() {
    const v = read();
    const sheet = QuoteImage.plan(v, { t: L.t, money });
    const canvas = QuoteImage.draw(document.createElement("canvas"), sheet);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw Error("报价图生成失败");
    U.download(QuoteImage.fileName(v, { t: L.t }), blob, "image/png");
    U.notice("报价图已保存，可直接发给客户");
  }

  const reset = U.presets(
    app.modes,
    B.offers.map((p) => p[0]),
    () => state(),
    (i) => loadState(B.offer(i)),
    (v) => {
      loadState(v);
      U.source("已撤销");
    },
  );

  app.input.addEventListener("input", () => {
    reset();
    refresh();
    U.source("编辑中");
  });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(refresh, 120);
  });

  showTab("floor");
  loadState(B.offer(0));
})();
