(function (root) {
  "use strict";
  const h = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") node.textContent = v;
      else if (k === "raw") {
        if (v) node.setAttribute("data-user-content", "");
      } else if (k === "class") node.className = v;
      else if (k.startsWith("on") && typeof v === "function")
        node.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined)
        node.setAttribute(k, String(v));
    }
    for (const child of [].concat(children)) {
      if (child !== null && child !== undefined)
        node.append(
          child instanceof Node ? child : document.createTextNode(String(child)),
        );
    }
    if (!attrs.raw && root.PandaoLang) root.PandaoLang.apply(node);
    return node;
  };
  function clear(node) {
    node.replaceChildren();
    return node;
  }
  function panel(title) {
    return h("section", { class: "card" }, h("h2", { class: "card-title", text: title }));
  }
  function field(label, name, value = "", type = "text", options = null) {
    const input = options
      ? h(
          "select",
          { name, id: name },
          options.map((o) =>
            h("option", {
              value: typeof o === "string" ? o : o[0],
              text: typeof o === "string" ? o : o[1],
            }),
          ),
        )
      : h(type === "textarea" ? "textarea" : "input", {
          name,
          id: name,
          type: type === "textarea" ? null : type,
          value: type === "textarea" ? null : value,
          step: type === "number" ? "any" : null,
        });
    input.value = value;
    const wrap = h("label", { class: "field" }, [h("span", { text: label }), input]);
    return { wrap, input };
  }
  function button(text, fn, primary = false) {
    return h("button", {
      type: "button",
      class: "btn" + (primary ? " primary" : ""),
      text,
      onclick: run(fn),
    });
  }
  function actions(...buttons) {
    return h("div", { class: "actions" }, buttons);
  }
  function notice(message, error = false) {
    const n = document.querySelector("#notice");
    if (!n) return;
    n.textContent = message;
    n.className = "notice show" + (error ? " error" : "");
    clearTimeout(n.timer);
    n.timer = setTimeout(() => (n.className = "notice"), 4500);
  }
  function run(fn) {
    return (...args) => {
      try {
        const n = document.querySelector("#notice");
        if (n) n.className = "notice";
        const r = fn(...args);
        if (r && typeof r.then === "function")
          r.catch((e) => notice(e.message, true));
      } catch (e) {
        notice(e.message, true);
      }
    };
  }
  // 来源标记：只在导入文件后显示文件名。
  function source(text) {
    const el = document.querySelector("#source");
    if (!el) return;
    el.textContent = text;
    el.hidden = !/^文件：/.test(text);
  }
  const symbols = {
    copy: "M8 8h12v13H8z M16 5V3H4v13h1",
    save: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
    plus: "M5 12h14M12 5v14",
    close: "M6 6l12 12M6 18 18 6",
    print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1",
    check: "M4 12l5 5L20 6",
    file: "M5 3h10l4 4v14H5zM9 11h6M9 15h6",
    arrow: "M4 12h16m-6-6 6 6-6 6",
    undo: "M9 5l-5 5 5 5M5 10h9a6 6 0 0 1 6 6v2",
    edit: "M4 16 16 4l4 4-12 12H4zM14 6l4 4",
    calc: "M4 3h16v18H4zM8 7h8M8 12h1m5 0h1m-7 4h1m5 0h1",
    cloud: "M5 18a5 5 0 0 1 1-10 6 6 0 0 1 12 1 4.5 4.5 0 0 1 0 9M12 21V11m-4 4 4-4 4 4",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    image: "M4 5h16v14H4zM8.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM5 17l4-4 4 4 3-3 5 5",
    shield: "M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z",
    menu: "M4 7h16M4 12h16M4 17h16",
  };
  function icon(type) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const line = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    line.setAttribute("d", symbols[type] || symbols.file);
    svg.append(line);
    return svg;
  }
  // 红＋蓝双瓣 PANDAO 标识：内联矢量，零外部请求。
  function logo() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 32 32");
    svg.setAttribute("aria-hidden", "true");
    for (const [cx, cy, fill, stroke] of [
      [12.5, 12.5, "#EF4444", "none"],
      [19.5, 19.5, "#2563EB", "#FFFFFF"],
    ]) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", cx);
      dot.setAttribute("cy", cy);
      dot.setAttribute("r", "8.5");
      dot.setAttribute("fill", fill);
      if (stroke !== "none") {
        dot.setAttribute("stroke", stroke);
        dot.setAttribute("stroke-width", "2");
      }
      svg.append(dot);
    }
    return svg;
  }
  function action(label, fn, style = "", glyph = "") {
    const el = button(label, fn);
    el.className = "btn " + style;
    if (glyph) el.prepend(icon(glyph));
    if (style === "discard" || style === "undo") el.title = label;
    if (style === "discard") el.setAttribute("aria-label", label);
    return el;
  }
  function pandaSource() {
    const tpl = document.getElementById("panda");
    return tpl && tpl.content.firstElementChild
      ? tpl.content.firstElementChild.src
      : "";
  }
  function mount(meta) {
    document.title = meta.title + " · PANDAO";
    document.body.className = meta.id;

    const input = h("div", { class: "input-col" });
    const output = h("div", { class: "output-col" });
    const hud = h("section", {
      class: "card hero",
      id: "hud",
      "aria-live": "polite",
    });
    const mixCard = h("section", { class: "card mix", id: "mix" });
    const paper = h("div", { class: "paper-body", id: "paper" });
    const paperCard = h("section", { class: "card paper-card" }, [
      h("div", { class: "card-head" }, h("h2", { class: "card-title", text: "白纸报价单预览" })),
      paper,
    ]);
    output.append(hud, mixCard, paperCard);

    const TOOL_URLS = {
      利润测算: "https://tianchaodaxing-beep.github.io/pandao-profit/",
      报价核对: "https://tianchaodaxing-beep.github.io/pandao-quote/",
      会议任务: "https://tianchaodaxing-beep.github.io/pandao-meeting/",
      "全部工具 (12)": "https://github.com/tianchaodaxing-beep/pandao-open-tools",
    };
    const nav = h(
      "nav",
      { class: "nav", "aria-label": "工具导航" },
      [
        ["利润测算", "calc", false],
        ["报价核对", "file", true],
        ["会议任务", "check", false],
        ["全部工具 (12)", "grid", false],
      ].map(([label, glyph, current]) => {
        const children = [icon(glyph), label];
        if (current) {
          const item = h("button", { type: "button", class: "nav-item" }, children);
          item.setAttribute("aria-current", "page");
          item.append(h("i", { class: "nav-dot" }));
          return item;
        }
        return h(
          "a",
          {
            class: "nav-item",
            href: TOOL_URLS[label],
            target: "_blank",
            rel: "noopener",
          },
          children,
        );
      }),
    );

    const langSlot = h("div", { class: "lang", id: "lang-slot" });
    const side = h("aside", { class: "side", id: "side" }, [
      h("div", { class: "brand" }, [logo(), h("span", { text: "PANDAO" })]),
      nav,
      h("div", { class: "side-foot" }, [
        h("div", { class: "side-local" }, [
          icon("shield"),
          h("span", { text: "数据在本机处理" }),
        ]),
        langSlot,
      ]),
    ]);
    const scrim = h("div", { class: "scrim", id: "scrim" });

    const modes = h("nav", { class: "modes", "aria-label": "常用模板" });
    const tools = h("div", { class: "tools" });
    const menuBtn = h(
      "button",
      {
        type: "button",
        class: "menu-btn",
        "aria-label": "打开导航",
        "aria-expanded": "false",
      },
      icon("menu"),
    );
    const topbar = h("header", { class: "topbar" }, [
      menuBtn,
      h("div", { class: "topbar-title" }, [
        h("h1", { text: meta.title }),
        h("span", { class: "source", id: "source", hidden: true }),
      ]),
      modes,
      tools,
    ]);
    const footer = h("footer", {}, [
      h("span", { class: "license" }, [
        "个人与非商用免费 · 商用授权联系 ",
        h("a", {
          href: "mailto:tianchaodaxing@gmail.com",
          text: "tianchaodaxing@gmail.com",
        }),
      ]),
    ]);
    const shell = h("main", { class: "shell" }, [
      topbar,
      h("div", { id: "notice", role: "status", "aria-live": "polite", class: "notice" }),
      h("div", { class: "workspace" }, [input, output]),
      footer,
    ]);
    document.body.append(side, scrim, shell);

    function toggleNav(open) {
      const on = open === undefined ? !document.body.classList.contains("nav-open") : open;
      document.body.classList.toggle("nav-open", on);
      menuBtn.setAttribute("aria-expanded", String(on));
    }
    menuBtn.addEventListener("click", () => toggleNav());
    scrim.addEventListener("click", () => toggleNav(false));

    const langButtons = [
      ["zh", "中文"],
      ["en", "English"],
    ].map(([code, label]) => {
      const b = h("button", { type: "button", class: "lang-btn", text: label });
      b.dataset.lang = code;
      b.addEventListener("click", () => setLang(code));
      return b;
    });
    langSlot.append(...langButtons);
    function syncLang() {
      const current = root.PandaoLang ? root.PandaoLang.language : "zh";
      for (const b of langButtons)
        b.setAttribute("aria-pressed", String(b.dataset.lang === current));
    }
    function setLang(code) {
      const hidden = document.getElementById("pandao-language");
      if (hidden && root.PandaoLang && root.PandaoLang.language !== code)
        hidden.click();
      syncLang();
    }
    document.addEventListener("pandao-language", syncLang);
    const relocate = () => {
      const hidden = document.getElementById("pandao-language");
      if (hidden && hidden.parentElement !== langSlot) langSlot.append(hidden);
      syncLang();
    };
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", relocate, { once: true });
    else relocate();

    return { input, output, hud, mix: mixCard, paper, modes, tools, side };
  }
  function presets(host, names, read, write, restore) {
    let snapshot;
    const buttons = names.map((name, i) =>
      action(
        name,
        () => {
          snapshot = read();
          write(i);
          mark(i);
          undo.hidden = false;
        },
        "preset",
      ),
    );
    function mark(i) {
      buttons.forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
    }
    const undo = action(
      "撤销",
      () => {
        restore(snapshot);
        mark(-1);
        undo.hidden = true;
      },
      "undo",
      "undo",
    );
    undo.hidden = true;
    host.append(...buttons, undo);
    mark(0);
    return () => mark(-1);
  }
  // 顶卡：含税总额大字＋折扣减免＋税额＋状态牌，3D 熊猫自然探身叠加在卡片右上。
  function hero(el, data) {
    const panda =
      el.querySelector(".hero-panda") ||
      h("div", { class: "hero-panda" }, h("img", { alt: "", src: pandaSource() }));
    clear(el);
    const status = data.status || ["ok", "可直接发客户"];
    el.append(
      h("div", { class: "hero-body" }, [
        h("div", { class: "hero-label", text: data.label }),
        h("div", { class: "hero-value" }, [
          h("strong", { id: "primary-value", text: data.value }),
          h("span", { class: "hero-unit", text: data.unit || "" }),
        ]),
        h(
          "div",
          { class: "hero-aux" },
          (data.aux || []).map(([name, value]) =>
            h("div", {}, [h("span", { text: name }), h("strong", { text: value })]),
          ),
        ),
        h("span", { class: "pill " + status[0] }, [
          h("b", { class: "pill-dot", text: "●" }),
          " " + status[1],
        ]),
      ]),
      panda,
    );
    el.dataset.tone = status[0];
  }
  // 中卡：含税构成比例条。
  function mix(el, data) {
    const parts = data.parts || [];
    const total = parts.reduce((s, p) => s + Math.max(0, p[1]), 0);
    clear(el).append(
      h("h2", { class: "card-title", text: data.label }),
      h(
        "div",
        { class: "mix-bar" },
        parts
          .filter((p) => p[1] > 0)
          .map(([, value, color]) => {
            const seg = h("i", { class: color });
            seg.style.flexGrow = String(value / (total || 1));
            return seg;
          }),
      ),
      h(
        "div",
        { class: "mix-legend" },
        parts.map(([name, value, color, caption]) =>
          h("span", {}, [
            h("i", { class: color }),
            h("span", { text: name }),
            h("b", {
              text:
                caption !== undefined
                  ? caption
                  : total
                    ? Math.round((value / total) * 1000) / 10 + "%"
                    : "—",
            }),
          ]),
        ),
      ),
    );
  }
  function errorState(app, e, status) {
    hero(app.hud, {
      label: "含税总额",
      value: "—",
      unit: "",
      aux: [],
      status: status || ["warn", "请补齐客户信息"],
    });
    mix(app.mix, { label: "含税金额构成", parts: [] });
    clear(app.paper).append(h("p", { class: "empty", text: e.message }));
    app.tools.querySelectorAll("button").forEach((b) => (b.disabled = true));
  }
  function enable(app) {
    app.tools.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
  function importPanel(title, template, fn) {
    const panel = dataPanel(title, template, fn);
    panel.className = "card import";
    return panel;
  }
  function table(columns, rows) {
    const head = h(
      "thead",
      {},
      h(
        "tr",
        {},
        columns.map((c) =>
          h("th", { class: c.number ? "numeric" : "", text: c.label || c }),
        ),
      ),
    );
    const body = h(
      "tbody",
      {},
      rows.map((row) =>
        h(
          "tr",
          {},
          columns.map((c) =>
            h("td", {
              raw: !(c.translate || c.key === "status" || c.key === "state"),
              class: c.wrap ? "wrap" : c.number ? "numeric" : "",
              text:
                typeof c === "string"
                  ? (row[c] ?? "")
                  : typeof c.value === "function"
                    ? c.value(row)
                    : (row[c.key] ?? ""),
            }),
          ),
        ),
      ),
    );
    return h("div", { class: "table-wrap" }, h("table", {}, [head, body]));
  }
  function metrics(items) {
    return h(
      "div",
      { class: "metrics" },
      items.map((i) =>
        h("div", { class: "metric" }, [
          h("div", { class: "label", text: i[0] }),
          h("div", { class: "value", text: i[1] }),
          h("div", { class: "unit", text: i[2] || "" }),
        ]),
      ),
    );
  }
  function number(value, label, min = -Infinity, max = Infinity) {
    if (value === null || value === undefined || String(value).trim() === "")
      throw Error("请填写" + label);
    const n = Number(String(value).replace(/,/g, ""));
    if (!Number.isFinite(n) || n < min || n > max)
      throw Error(
        label +
          "须为" +
          (min === -Infinity
            ? "有效数字"
            : min + "至" + (max === Infinity ? "更大" : max) + "之间的数字"),
      );
    return n;
  }
  function money(n) {
    return new Intl.NumberFormat("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }
  function values(form) {
    return Object.fromEntries(new FormData(form));
  }
  function download(name, data, type = "text/plain;charset=utf-8") {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function safeCell(value) {
    return typeof value === "string" && /^[\s]*[=+@-]/.test(value)
      ? "'" + value
      : value;
  }
  function exportRows(name, rows) {
    if (root.PandaoLang) {
      name = root.PandaoLang.t(name);
      rows = root.PandaoLang.headers(rows);
    }
    if (!rows.length) throw Error("没有可导出的结果");
    const safe = rows.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)])),
    );
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(safe), "结果");
    XLSX.writeFile(book, name.endsWith(".xlsx") ? name : name + ".xlsx");
  }
  async function readRows(file, dateHeaders = [], expectedHeaders = []) {
    if (!file) throw Error("请选择表格");
    if (file.size > 10 * 1024 * 1024) throw Error("请选择小于10 MB的表格");
    if (!/\.(xlsx|xls|csv|tsv)$/i.test(file.name))
      throw Error("请选择 Excel 或 CSV 表格");
    let book;
    if (/\.(csv|tsv)$/i.test(file.name)) {
      const bytes = await file.arrayBuffer();
      let txt = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      if (txt.includes("\uFFFD"))
        txt = new TextDecoder("gb18030").decode(bytes);
      book = XLSX.read(txt, { type: "string", raw: true });
    } else
      book = XLSX.read(await file.arrayBuffer(), {
        type: "array",
        cellDates: dateHeaders.length > 0,
      });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw Error("表格没有工作表");
    const data = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    if (!data.length) throw Error("表格没有数据");
    if (data.length > 20001) throw Error("单次最多读取20,000行，请拆分文件");
    const headers = data.shift().map((x) =>
      String(x)
        .replace(/^\uFEFF/, "")
        .trim(),
    );
    if (root.PandaoLang)
      for (let i = 0; i < headers.length; i++)
        headers[i] = root.PandaoLang.canonicalHeader(headers[i], expectedHeaders);
    if (headers.some((x) => !x) || new Set(headers).size !== headers.length)
      throw Error("第一行须为非空且不重复的列名");
    const rows = data
      .filter((r) => r.some((x) => String(x).trim()))
      .map((r) =>
        Object.fromEntries(
          headers.map((k, i) => {
            const v = r[i];
            const value =
              dateHeaders.includes(k) && v instanceof Date
                ? [
                    v.getFullYear(),
                    String(v.getMonth() + 1).padStart(2, "0"),
                    String(v.getDate()).padStart(2, "0"),
                  ].join("-")
                : (v ?? "");
            return [k, value];
          }),
        ),
      );
    if (!rows.length) throw Error("表格没有数据行，请填写模板后重新选择");
    return { headers, rows, name: file.name };
  }
  function fileInput(label, onRead, multiple = false, accept = ".xlsx,.xls,.csv,.tsv") {
    const input = h("input", { type: "file", accept, multiple });
    input.addEventListener(
      "change",
      run(async () => {
        const fs = Array.from(input.files);
        if (!fs.length) return;
        await onRead(multiple ? fs : fs[0]);
      }),
    );
    return h("label", { class: "field filedrop" }, [h("span", { text: label }), input]);
  }
  function dataPanel(title, template, onRead) {
    const p = panel(title);
    p.append(
      fileInput("选择表格", async (f) => {
        const data = await readRows(f, [], Object.keys(template[0]));
        await onRead(data);
        source("文件：" + f.name);
        notice("已读取 " + data.rows.length + " 行");
      }),
      actions(
        button("下载输入模板", run(() => exportRows("输入模板.xlsx", template))),
      ),
    );
    return p;
  }
  root.Pandao = {
    h,
    clear,
    panel,
    field,
    button,
    actions,
    notice,
    run,
    source,
    mount,
    action,
    presets,
    hero,
    mix,
    errorState,
    enable,
    importPanel,
    icon,
    logo,
    table,
    metrics,
    number,
    money,
    values,
    download,
    safeCell,
    exportRows,
    readRows,
    fileInput,
    dataPanel,
  };
})(globalThis);
