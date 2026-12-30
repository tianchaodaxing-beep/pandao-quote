const test=require('node:test'); const assert=require('node:assert/strict'); const B=require('../core.js');
test("逐项合计折扣和税额核对",()=>{const r=B.quote([{name:'货物',quantity:2,price:100},{name:'服务',quantity:1,price:50}],10,6);assert.deepEqual([r.subtotal,r.discount,r.net,r.tax,r.total],[250,25,225,13.5,238.5]);});
test("逐行舍入后再合计",()=>{assert.equal(B.quote([{name:'一',quantity:3,price:.333},{name:'二',quantity:3,price:.333}],0,0).total,2);});
test("全部折扣得到零金额",()=>{assert.equal(B.quote([{name:'服务',quantity:1,price:100}],100,6).total,0);});
test("零价格有效",()=>{assert.equal(B.quote([{name:'赠品',quantity:1,price:0}],0,0).total,0);});
test("空项目列表被拒绝",()=>{assert.throws(()=>B.quote([],0,0));});
test("缺失项目名被拒绝",()=>{assert.throws(()=>B.quote([{name:' ',quantity:1,price:10}],0,0));});
test("负数量和过大折扣被拒绝",()=>{assert.throws(()=>B.quote([{name:'一',quantity:-1,price:10}],0,0));assert.throws(()=>B.quote([{name:'一',quantity:1,price:10}],101,0));});
test("税率非数字被拒绝",()=>{assert.throws(()=>B.quote([{name:'一',quantity:1,price:10}],0,'未知'));});

const fs=require("node:fs"),path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
test("个人与非商用授权、双语页脚及版本",()=>{
 assert.match(read("LICENSE"),/Personal & Non-Commercial License/);
 assert.ok(read("LICENSE").includes("tianchaodaxing@gmail.com"));
 assert.ok(read("ui.js").includes("个人与非商用免费 · 商用授权联系 "));
 assert.ok(read("ui.js").includes("mailto:tianchaodaxing@gmail.com"));
 assert.ok(read("i18n.js").includes("Free noncommercial use · Licensing"));
 assert.equal(JSON.parse(read("package.json")).version,"1.1.0");
});
test("离线头像与本地脚本",()=>{
 const html=read("index.html"),avatar=html.match(/data:image\/png;base64,([^"]+)/)[1];
 assert.equal(require("node:crypto").createHash("sha256").update(Buffer.from(avatar,"base64")).digest("hex"),"fd8d593e7527d7b0e12e492ad7e389a3257b41caca16b1ee7453a062fd3971b2");
 assert.doesNotMatch(html+read("app.js")+read("ui.js"),/(?:src\s*[:=]\s*["']https?:|<link[^>]+href\s*=\s*["']https?:|url\(\s*["']?https?:|@import|fonts\.googleapis|cdn\.)/i);
 assert.match(read("style.css"),/@media print/);
});
test("跨年日期回归",()=>assert.equal(B.dateIn("1月5日前","2026-12-29"),"2027-01-05"));
const base={seller:"Studio",buyer:"Shop",date:"2026-12-29",currency:"CNY",valid:15,reference:"Q01",discount:10,tax:6};
test("三套报价模板及折税",()=>{
 assert.equal(B.offers.length,3);
 assert.deepEqual([0,1,2].map(i=>{const t=B.offer(i);return B.bill({...base,...t},t.list,"").total}),[1500,9595,13165.2]);
});
test("预设切换后保留原模板",()=>{const a=B.offer(0);a.list[0].price=0;assert.equal(B.offer(0).list[0].price,120)});
test("税额占含税总额，折后计税",()=>{
 const q=B.bill(base,B.offer(0).list,"付款");assert.deepEqual([q.total,q.tax,q.discount,q.share,q.note],[1431,81,150,5.66,"付款"]);
});
test("全额折扣无虚构税占比",()=>{assert.equal(B.bill({...base,discount:100},B.offer(1).list,"").share,null)});
test("客户、抬头和有效期校验",()=>{
 for(const key of ["seller","buyer","date","currency","reference","valid"])assert.throws(()=>B.bill({...base,[key]:""},B.offer(0).list,""));
});
