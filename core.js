(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Business = api;
})(globalThis, function () {
  "use strict";
  function num(value, label, min = -Infinity, max = Infinity) {
    if (value === null || value === undefined || String(value).trim() === "")
      throw Error("请填写" + label);
    const n = Number(String(value).replace(/,/g, ""));
    if (!Number.isFinite(n) || n < min || n > max)
      throw Error(label + "不是有效数字");
    return n;
  }
  const round = (n) => {
    if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER / 100)
      throw Error("数值超出可计算范围");
    return Math.round((n + Number.EPSILON) * 100) / 100;
  };
  function profit(row) {
    const price = num(row.price, "售价", 0),
      quantity = num(row.quantity, "数量", 0.000001),
      purchase = num(row.purchase, "采购成本", 0),
      exchange = num(row.exchange, "汇率", 0.000001),
      shipping = num(row.shipping, "物流成本", 0),
      other = num(row.other, "其他单件成本", 0),
      feeRate = num(row.feeRate, "平台费率", 0, 100),
      ads = num(row.ads, "广告费用", 0),
      fixed = num(row.fixed, "固定费用", 0);
    const revenue = price * quantity,
      cost = (purchase * exchange + shipping + other) * quantity,
      fees = (revenue * feeRate) / 100;
    const result = revenue - cost - fees - ads - fixed;
    const margin = revenue ? (result / revenue) * 100 : null;
    const unitContribution =
      price * (1 - feeRate / 100) - purchase * exchange - shipping - other;
    return {
      revenue: round(revenue),
      cost: round(cost),
      fees: round(fees),
      ads: round(ads),
      fixed: round(fixed),
      profit: round(result),
      margin: margin === null ? null : round(margin),
      unitProfit: round(result / quantity),
      breakEvenQuantity:
        unitContribution > 0
          ? Math.ceil((ads + fixed) / unitContribution)
          : null,
    };
  }
  function quote(items, discount, tax) {
    if (!items.length) throw Error("请添加报价项目");
    discount = num(discount, "折扣", 0, 100);
    tax = num(tax, "税率", 0, 100);
    const lines = items.map((i) => {
      const name = String(i.name || "").trim();
      if (!name) throw Error("请填写项目名称");
      const qty = num(i.quantity, "数量", 0.000001),
        price = num(i.price, "单价", 0);
      return { ...i, name, quantity: qty, price, amount: round(qty * price) };
    });
    const subtotal = round(lines.reduce((s, i) => s + i.amount, 0)),
      deduction = round((subtotal * discount) / 100),
      net = round(subtotal - deduction),
      taxAmount = round((net * tax) / 100);
    return {
      lines,
      subtotal,
      discount: deduction,
      net,
      tax: taxAmount,
      total: round(net + taxAmount),
    };
  }
  function inventory(row) {
    const sku = String(row.sku || "").trim();
    if (!sku) throw Error("请填写商品编号");
    const daily = num(row.daily, "日均销量", 0),
      stock = num(row.stock, "现有库存", 0),
      inbound = num(row.inbound, "在途库存", 0),
      committed = num(row.committed, "已占用库存", 0),
      lead = num(row.lead, "采购周期", 0),
      safety = num(row.safety, "安全库存天数", 0),
      review = num(row.review, "补货间隔", 0),
      pack = num(row.pack, "包装数量", 0.000001),
      moq = num(row.moq, "起订量", 0);
    const position = stock + inbound - committed,
      reorder = daily * (lead + safety),
      target = daily * (lead + safety + review),
      gap = Math.max(target - position, 0),
      suggestion = gap > 0 ? Math.ceil(Math.max(gap, moq) / pack) * pack : 0;
    return {
      sku,
      position: round(position),
      reorder: round(reorder),
      target: round(target),
      suggestion: round(suggestion),
      coverage:
        daily > 0 ? round(Math.max(stock - committed, 0) / daily) : null,
      status:
        daily === 0
          ? "无销量参考"
          : position <= reorder
            ? "需要补货"
            : "库存充足",
    };
  }
  function normalize(value, fold = true) {
    const s = String(value ?? "")
      .normalize("NFKC")
      .trim();
    return fold ? s.toLocaleLowerCase() : s;
  }
  function reconcile(left, right, config) {
    if (!config.keys || !config.keys.length)
      throw Error("请选择至少一个匹配列");
    const tolerance = num(config.tolerance, "允许差额", 0);
    const folds = config.ignoreCase !== false;
    const maps = [new Map(), new Map()],
      invalid = [];
    [left, right].forEach((rows, side) =>
      rows.forEach((r, index) => {
        const parts = config.keys.map((k) => normalize(r[k[side]], folds));
        if (parts.some((v) => !v)) {
          invalid.push({
            key: "第" + (index + 2) + "行",
            status: "缺少匹配值",
            leftCount: side === 0 ? 1 : 0,
            rightCount: side === 1 ? 1 : 0,
            leftAmount: side === 0 ? r[config.leftAmount] : "",
            rightAmount: side === 1 ? r[config.rightAmount] : "",
            difference: "",
            left: side === 0 ? r : null,
            right: side === 1 ? r : null,
          });
          return;
        }
        const key = JSON.stringify(parts);
        if (!maps[side].has(key)) maps[side].set(key, []);
        maps[side].get(key).push(r);
      }),
    );
    const results = [...invalid];
    for (const key of new Set([...maps[0].keys(), ...maps[1].keys()])) {
      const a = maps[0].get(key) || [],
        b = maps[1].get(key) || [];
      let status,
        difference = "",
        la = "",
        ra = "";
      if (a.length > 1 || b.length > 1) status = "匹配值重复";
      else if (!a.length) status = "仅右表存在";
      else if (!b.length) status = "仅左表存在";
      else if (config.leftAmount && config.rightAmount) {
        try {
          la = num(a[0][config.leftAmount], "左表金额");
          ra = num(b[0][config.rightAmount], "右表金额");
          difference = round(la - ra);
          status = Math.abs(la - ra) <= tolerance + 1e-9 ? "一致" : "金额不同";
        } catch (e) {
          status = "金额无效";
          la = a[0][config.leftAmount];
          ra = b[0][config.rightAmount];
        }
      } else status = "匹配成功";
      results.push({
        key: JSON.parse(key).join(" / "),
        status,
        leftCount: a.length,
        rightCount: b.length,
        leftAmount: la,
        rightAmount: ra,
        difference,
        left: a.length === 1 ? a[0] : null,
        right: b.length === 1 ? b[0] : null,
      });
    }
    return results;
  }
  function cleanRows(rows) {
    const seen = new Set(),
      result = [];
    let duplicates = 0;
    for (const row of rows) {
      const clean = Object.fromEntries(
        Object.entries(row).map(([k, v]) => [
          k,
          typeof v === "string" ? v.normalize("NFKC").trim() : v,
        ]),
      );
      const signature = JSON.stringify(clean);
      if (seen.has(signature)) {
        duplicates++;
        continue;
      }
      seen.add(signature);
      result.push(clean);
    }
    return { rows: result, duplicates };
  }
  function dateString(date, offsetDays = 0) {
    if (offsetDays) {
      date = new Date(date.getTime());
      date.setDate(date.getDate() + offsetDays);
    }
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }
  function dateIn(text, base) {
    const valid = (s) => {
      const d = new Date(s + "T12:00:00");
      return Number.isNaN(d.getTime()) || dateString(d) !== s ? "" : s;
    };
    let m = text.match(/(20\d{2})[年\/.\-](\d{1,2})[月\/.\-](\d{1,2})日?/);
    if (m)
      return valid(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
    const d = new Date(base + "T12:00:00");
    if (Number.isNaN(d.getTime())) throw Error("请选择有效会议日期");
    m = text.match(/(\d{1,2})月(\d{1,2})日/);
    if (m) {
      // Compare calendar days without daylight saving adjustments.
      const year = d.getFullYear();
      const meeting = Date.UTC(year, d.getMonth(), d.getDate());
      const candidate = Date.UTC(year, Number(m[1]) - 1, Number(m[2]));
      const dueYear = meeting - candidate > 180 * 86400000 ? year + 1 : year;
      return valid(
        String(dueYear) + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0"),
      );
    }
    if (/后天|明天|今天/.test(text)) {
      d.setDate(
        d.getDate() + (/后天/.test(text) ? 2 : /明天/.test(text) ? 1 : 0),
      );
      return dateString(d);
    }
    m = text.match(/(本周|这周|下周|周|星期)([一二三四五六日天])/);
    if (m) {
      const target = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }[
          m[2]
        ],
        current = d.getDay(),
        monday = (current + 6) % 7,
        targetMonday = (target + 6) % 7;
      let delta = targetMonday - monday;
      if (m[1] === "下周") delta += 7;
      else if ((m[1] === "周" || m[1] === "星期") && delta < 0) delta += 7;
      d.setDate(d.getDate() + delta);
      return dateString(d);
    }
    return "";
  }
  function tasks(text, base) {
    if (!String(text).trim()) throw Error("请粘贴会议内容");
    const out = [];
    const lines = String(text)
      .replace(/\r/g, "")
      .split(/\n|[；;]/)
      .map((x) => x.trim())
      .filter(Boolean);
    for (const [index, line] of lines.entries()) {
      if (
        /^(?:(?:本次|此次|这次)?讨论|(?:会议|话题|主题|议题)(?:内容|主题)?)/.test(
          line,
        ) &&
        !/负责|待办|需要|请|安排|TODO|行动项/i.test(line)
      )
        continue;
      if (
        !/负责|待办|需要|请|安排|跟进|提交|完成|确认|处理|制作|检查|整理|采购|联系|更新|TODO|行动项/i.test(
          line,
        )
      )
        continue;
      if (/^(已经|已)(完成|处理)|^(没有|无需|不需要)(任务|处理)/.test(line))
        continue;
      const ownerMatch =
        line.match(/负责人[：:]\s*([^，,。；;\s]+)/) ||
        line.match(/(?:^|[，,。\s])@([\p{L}\p{N}_-]+)/u) ||
        line.match(/(?:^|[：:，,\s])(?:由|请)?([\p{L}]{2,12})负责/u);
      let owner = ownerMatch ? ownerMatch[1] : "";
      if (/^(需要|请|我们|大家|本周|下周|今天|明天)$/.test(owner)) owner = "";
      const deadlineText = (line.match(
        /20\d{2}[年\/.\-]\d{1,2}[月\/.\-]\d{1,2}日?|\d{1,2}月\d{1,2}日|(?:本周|这周|下周|周|星期)[一二三四五六日天]|后天|明天|今天/,
      ) || [""])[0];
      out.push({
        id: out.length + 1,
        task: line.replace(/^[-*\d、.)\s]+/, ""),
        owner,
        due: dateIn(line, base),
        deadlineText,
        status: "待处理",
        source: line,
        line: index + 1,
      });
    }
    return out;
  }
  function tokenize(text) {
    const norm = String(text).normalize("NFKC").toLocaleLowerCase();
    const words =
      norm.match(/[a-z0-9]+|[\uac00-\ud7af]{2,}|[\u4e00-\u9fff]+/g) || [];
    const tokens = [];
    for (const word of words) {
      if (/^[\u4e00-\u9fff]+$/.test(word)) {
        if (word.length === 1) tokens.push(word);
        else
          for (let i = 0; i < word.length - 1; i++)
            tokens.push(word.slice(i, i + 2));
      } else tokens.push(word);
    }
    return tokens;
  }
  function chunks(documents) {
    const result = [];
    for (const doc of documents) {
      const lines = String(doc.text).replace(/\r/g, "").split("\n");
      let text = "",
        start = 1,
        endLine = 1;
      const flush = () => {
        if (text.trim())
          result.push({
            name: doc.name,
            start,
            end: Math.max(start, endLine),
            text: text.trim(),
            tokens: tokenize(text),
          });
        text = "";
      };
      for (let i = 0; i < lines.length; i++) {
        const fragments = lines[i].match(/[\s\S]{1,1000}/g) || [""];
        for (const fragment of fragments) {
          if (text.length + fragment.length > 1100 && text) flush();
          if (!text) start = i + 1;
          endLine = i + 1;
          text += fragment + "\n";
        }
        if (!lines[i].trim() && text.length > 180) flush();
      }
      flush();
    }
    return result;
  }
  function search(documents, query, limit = 10) {
    const terms = [...new Set(tokenize(query))];
    if (!terms.length) throw Error("请输入至少一个文字或数字关键词");
    const corpus = chunks(documents);
    if (!corpus.length) return [];
    const average =
      corpus.reduce((s, c) => s + c.tokens.length, 0) / corpus.length || 1;
    const frequency = new Map(
      terms.map((t) => [t, corpus.filter((c) => c.tokens.includes(t)).length]),
    );
    const phrase = normalize(query);
    return corpus
      .map((c) => {
        let score = 0,
          matched = 0;
        const counts = new Map();
        for (const t of c.tokens) counts.set(t, (counts.get(t) || 0) + 1);
        for (const t of terms) {
          const count = counts.get(t) || 0;
          if (count) {
            matched++;
            const df = frequency.get(t);
            const idf = Math.log(1 + (corpus.length - df + 0.5) / (df + 0.5));
            score +=
              (idf * count * 2.2) /
              (count + 1.2 * (0.25 + (0.75 * c.tokens.length) / average));
          }
        }
        if (phrase && normalize(c.text).includes(phrase)) score += 2;
        return { ...c, score, matched };
      })
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, limit);
  }
  const offers=[
    ["通用服务",0,0,[["产品拍摄",10,120],["后期修图",1,300]]],
    ["跨境供货",5,0,[["折叠收纳箱",200,42],["加固外箱",20,12],["国际运输",1,1460]]],
    ["定制开发",10,6,[["需求梳理与原型",1,2400],["功能开发",8,1200],["部署与培训",1,1800]]]
  ];
  // 虚构通用示例的商品编号与内部底价：只用于演示，不含任何真实公司报价或客户资料。
  const offerSkus=[
    ["FW-01","FW-02"],
    ["SKU-A1","SKU-A2","SKU-A3"],
    ["DEV-01","DEV-02","DEV-03"]
  ];
  const offerFloors=[
    [{"floor":78,"cost":72},{"floor":210,"cost":190}],
    [{"floor":36,"cost":31},{"floor":9.5,"cost":8.2},{"floor":1180,"cost":1050}],
    [{"floor":1900,"cost":1650},{"floor":950,"cost":820},{"floor":1400,"cost":1200}]
  ];
  function offer(i){
    const [,discount,tax,items]=offers[i];
    const book={};
    offerSkus[i].forEach((sku,n)=>{book[sku]={sku,floor:offerFloors[i][n].floor,cost:offerFloors[i][n].cost};});
    return {discount,tax,list:items.map(([name,quantity,price],n)=>({sku:offerSkus[i][n],name,quantity,price})),internal:book};
  }
  function bill(data,list,note){
    const v=quote(list,data.discount,data.tax);
    num(data.valid,"有效天数",1,3650);
    if(!Number.isInteger(+data.valid)) throw Error("有效天数须为整数");
    if(!data.seller.trim()||!data.buyer.trim()||!data.reference.trim()||!data.date||!data.currency.trim())
      throw Error("请填写供应方、客户、编号、日期和币种");
    return {data,...v,note,share:v.total?round(100*v.tax/v.total):null};
  }
  // ---------- 深度 v2：内部底价、阶梯报价与对外隔离 ----------
  // 内部字段一律只走 internalRows()；客户文件只走 customerRows() 并由 assertCustomerSafe() 把关。
  const INTERNAL_FIELD=/(底价|成本|毛利|进价|internal|floor|cost|margin|profit)/i;
  const DEFAULT_TIERS=[
    {label:"A",multiplier:1,discount:0},
    {label:"B",multiplier:2,discount:5},
    {label:"C",multiplier:3,discount:10}
  ];
  const skuKey=(value)=>String(value??"").normalize("NFKC").trim().toUpperCase();
  const isBlank=(value)=>value===null||value===undefined||String(value).trim()==="";
  function softNum(value,label){
    if(isBlank(value))return null;
    const n=Number(String(value).replace(/,/g,""));
    if(!Number.isFinite(n)||n<0)throw Error(label+"须为不小于 0 的数字");
    return n;
  }
  function internalBook(rows){
    const book={};
    for(const row of rows||[]){
      const sku=String((row&&(row.商品编号??row.sku))??"").trim();
      if(!sku)continue;
      const floor=softNum(row.内部底价??row.floor,"内部底价");
      const cost=softNum(row.成本单价??row.cost,"成本单价");
      if(floor===null&&cost===null)continue;
      book[skuKey(sku)]={sku,floor,cost};
    }
    return book;
  }
  function analyze(items,discount,tax,internal,data){
    const base=quote(items,discount,tax);
    const rate=num(discount,"折扣",0,100);
    const taxRate=num(tax,"税率",0,100);
    const book=internal||{};
    const lines=base.lines.map((line)=>{
      const record=book[skuKey(line.sku)]||null;
      const floor=record?record.floor:null;
      const cost=record?(record.cost!==null?record.cost:record.floor):null;
      const unitNet=round(line.price*(1-rate/100));
      const amountNet=round(unitNet*line.quantity);
      const belowFloor=floor!==null&&unitNet<floor-0.005;
      const atFloor=floor!==null&&!belowFloor&&unitNet<=floor+0.005;
      const headroom=floor!==null?round(unitNet-floor):null;
      const safeDiscount=floor!==null&&line.price>0
        ?Math.max(0,Math.floor((1-floor/line.price)*100*100+1e-6)/100)
        :null;
      const gross=cost!==null?round((unitNet-cost)*line.quantity):null;
      return {
        sku:String(line.sku??"").trim(),
        name:line.name,
        quantity:line.quantity,
        price:line.price,
        amount:line.amount,
        unitNet,amountNet,floor,cost,belowFloor,atFloor,headroom,safeDiscount,gross,
        marginPct:gross!==null&&amountNet?round((gross/amountNet)*100):null,
        status:floor===null?"未录底价":belowFloor?"低于底价":atFloor?"触及底价":"安全"
      };
    });
    const priced=lines.filter((l)=>l.floor!==null);
    const costKnown=lines.length>0&&lines.every((l)=>l.cost!==null);
    const net=base.net;
    const grossTotal=costKnown?round(lines.reduce((s,l)=>s+l.gross,0)):null;
    const costTotal=costKnown?round(lines.reduce((s,l)=>s+l.cost*l.quantity,0)):null;
    const floorTotal=lines.length&&priced.length===lines.length
      ?round(priced.reduce((s,l)=>s+l.floor*l.quantity,0))
      :null;
    const marginPct=grossTotal!==null&&net?round((grossTotal/net)*100):null;
    const belowCount=lines.filter((l)=>l.belowFloor).length;
    const atFloorCount=lines.filter((l)=>l.atFloor).length;
    const unpricedCount=lines.length-priced.length;
    const maxSafeDiscount=priced.length?round(Math.min(...priced.map((l)=>l.safeDiscount))):null;
    const safeRoom=floorTotal!==null?round(net-floorTotal):null;
    const minHeadroom=priced.length?round(Math.min(...priced.map((l)=>l.headroom))):null;
    const breakEvenTotal=floorTotal!==null?round(floorTotal*(1+taxRate/100)):null;
    return {
      ...base,rate,taxRate,data:data||null,lines,
      grossTotal,costTotal,floorTotal,marginPct,
      belowCount,atFloorCount,unpricedCount,
      maxSafeDiscount,safeRoom,minHeadroom,breakEvenTotal,costKnown
    };
  }
  const levelLabel=(level)=>level===0?"原价":(100-level)/10+" 折";
  function discountLadder(items,tax,internal,levels){
    return (levels||[]).map((level)=>{
      const a=analyze(items,level,tax,internal);
      return {
        level,label:levelLabel(level),
        total:a.total,net:a.net,gross:a.grossTotal,marginPct:a.marginPct,
        belowCount:a.belowCount,atFloorCount:a.atFloorCount,
        minHeadroom:a.minHeadroom,breakEvenTotal:a.breakEvenTotal,
        safe:a.belowCount===0
      };
    });
  }
  function scaleItems(items,multiplier){
    const m=Number(multiplier);
    if(!Number.isFinite(m)||m<=0)throw Error("数量倍数须为大于 0 的数字");
    return items.map((i)=>({...i,quantity:round(num(i.quantity,"数量",0.000001)*m)}));
  }
  function tierLadder(items,tax,internal,tiers){
    return (tiers||[]).map((tier)=>{
      const a=analyze(scaleItems(items,tier.multiplier),tier.discount,tax,internal);
      return {
        ...tier,
        label:(tier.label||"")+" ×"+tier.multiplier+" · "+levelLabel(tier.discount),
        total:a.total,net:a.net,gross:a.grossTotal,marginPct:a.marginPct,
        belowCount:a.belowCount,atFloorCount:a.atFloorCount,
        minHeadroom:a.minHeadroom,breakEvenTotal:a.breakEvenTotal,
        safe:a.belowCount===0
      };
    });
  }
  function customerRows(bill){
    const d=bill.data;
    const rows=bill.lines.map((r)=>({
      报价编号:d.reference,
      客户:d.buyer,
      币种:d.currency,
      项目:r.name,
      数量:r.quantity,
      单价:r.price,
      金额:r.amount,
      供应方:d.seller,
      报价日期:d.date,
      有效天数:d.valid,
      交付与付款说明:bill.note
    }));
    rows.push({项目:"折扣",金额:-bill.discount});
    rows.push({项目:"税额",金额:bill.tax});
    rows.push({项目:"报价合计",金额:bill.total});
    return rows;
  }
  function assertCustomerSafe(rows){
    for(const row of rows||[]){
      for(const key of Object.keys(row)){
        if(INTERNAL_FIELD.test(key))throw Error("对外文件不得包含内部字段："+key);
      }
    }
    return rows;
  }
  function internalRows(analysis){
    const d=analysis.data||{};
    return analysis.lines.map((l)=>({
      商品编号:l.sku,
      项目:l.name,
      数量:l.quantity,
      单价:l.price,
      折后单价:l.unitNet,
      折后金额:l.amountNet,
      内部底价:l.floor===null?"未录入":l.floor,
      成本单价:l.cost===null?"未录入":l.cost,
      毛利额:l.gross===null?"—":l.gross,
      毛利率:l.marginPct===null?"—":l.marginPct+"%",
      状态:l.status,
      最低安全折扣:l.safeDiscount===null?"—":l.safeDiscount+"%",
      报价编号:d.reference||"",
      客户:d.buyer||""
    }));
  }
  function toCsv(rows,headers){
    const cols=headers||(rows&&rows.length?Object.keys(rows[0]):[]);
    const esc=(v)=>{
      const s=String(v??"").replace(/"/g,'""');
      return /[",\n\r]/.test(s)?'"'+s+'"':s;
    };
    const line=(arr)=>arr.map(esc).join(",");
    return "\uFEFF"+[line(cols),...(rows||[]).map((r)=>line(cols.map((c)=>r[c])))].join("\r\n");
  }
  function normalizeState(raw){
    const src=typeof raw==="string"?JSON.parse(raw):raw;
    if(!src||typeof src!=="object")throw Error("不是有效的报价存档");
    const data=src.data||{};
    const clean={
      seller:String(data.seller??"").trim(),
      buyer:String(data.buyer??"").trim(),
      reference:String(data.reference??"").trim(),
      date:String(data.date??"").trim(),
      currency:String(data.currency??"").trim(),
      valid:data.valid??15,
      discount:data.discount??0,
      tax:data.tax??0
    };
    const list=(Array.isArray(src.list)?src.list:[]).map((row)=>({
      sku:String((row&&row.sku)??"").trim(),
      name:String((row&&row.name)??""),
      quantity:(row&&row.quantity)??"",
      price:(row&&row.price)??""
    }));
    if(!list.length)throw Error("存档没有报价项目");
    const book={};
    for(const [key,value] of Object.entries(src.internal||{})){
      if(!value||typeof value!=="object")continue;
      const sku=String(value.sku??key).trim();
      if(!sku)continue;
      const floor=softNum(value.floor,"内部底价");
      const cost=softNum(value.cost,"成本单价");
      if(floor===null&&cost===null)continue;
      book[skuKey(sku)]={sku,floor,cost};
    }
    const tiers=(Array.isArray(src.tiers)&&src.tiers.length?src.tiers:DEFAULT_TIERS)
      .slice(0,3)
      .map((t,i)=>({
        label:String((t&&t.label)??"ABC"[i]),
        multiplier:Math.max(0.1,Number((t&&t.multiplier)??1)||1),
        discount:Math.min(100,Math.max(0,Number((t&&t.discount)??0)||0))
      }));
    return {
      version:2,
      data:clean,
      list,
      note:String(src.note??""),
      internal:book,
      tiers,
      chartMode:src.chartMode==="quantity"?"quantity":"discount"
    };
  }
  function snapshot(state){
    return JSON.stringify(normalizeState(state),null,2);
  }
  return {
    offers,offer,bill,
    num,
    round,
    profit,
    quote,
    inventory,
    normalize,
    reconcile,
    cleanRows,
    dateString,
    dateIn,
    tasks,
    tokenize,
    chunks,
    search,
    INTERNAL_FIELD,
    DEFAULT_TIERS,
    skuKey,
    softNum,
    internalBook,
    analyze,
    levelLabel,
    discountLadder,
    scaleItems,
    tierLadder,
    customerRows,
    assertCustomerSafe,
    internalRows,
    toCsv,
    normalizeState,
    snapshot,
  };
});

