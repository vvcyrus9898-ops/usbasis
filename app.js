/* 美股股指期货贴水 — frontend v2 */
(function () {
  "use strict";
  var base = location.pathname.replace(/\/[^\/]*$/, "/");
  var ORDER = ["ES", "NQ", "YM", "RTY"];
  var cur = localStorage.getItem("usb_var") || "ES";
  if (ORDER.indexOf(cur) < 0) cur = "ES";
  var quotes = null, hist = null, range = "1y", metric = "spread";

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function num(n, d) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    return Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(n, d) {
    if (n === null || n === undefined) return "—";
    d = d === undefined ? 2 : d;
    return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(d) + "%";
  }
  function bp(n) {
    if (n === null || n === undefined) return "—";
    return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(Math.round(n)) + "bp";
  }
  function cls(n) { return n > 0 ? "pos" : n < 0 ? "neg" : ""; }
  function bj(ts) {
    if (!ts) return "—";
    return new Date(ts * 1000).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  }

  function renderTabs() {
    $("tabs").innerHTML = ORDER.map(function (v) {
      var p = quotes ? quotes.varieties[v] : null;
      return '<button class="tab' + (v === cur ? " on" : "") + '" data-v="' + v + '"><b>' + v + "</b><small>" + esc(p ? p.name_cn : "") + "</small></button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#tabs .tab"), function (el) {
      el.onclick = function () {
        cur = el.getAttribute("data-v"); localStorage.setItem("usb_var", cur);
        renderAll(); loadHistory();
      };
    });
  }

  function frontRow(p) {
    for (var i = 0; i < p.contracts.length; i++) if (p.contracts[i].is_front) return p.contracts[i];
    return null;
  }

  function renderSummary() {
    var p = quotes.varieties[cur], a = p.anchor, f = frontRow(p), s = quotes.sofr || {};
    if (a) {
      $("asof").innerHTML = '<span class="badge' + (a.mode === "close" ? " close" : "") + '">' + esc(a.label_cn) + "</span> 北京时间 <b>" + esc(a.bj) + "</b>（美东 " + esc(a.et) + "）";
    } else {
      $("asof").innerHTML = '<span class="badge warn">无法获取</span> 暂时取不到能对齐的指数和期货数据';
    }
    var sofrTxt = s.value !== null && s.value !== undefined ? s.value.toFixed(2) + "%（" + esc(s.date) + "）" : "无法获取";
    $("kpis").innerHTML =
      kpi("指数 " + esc(p.spot_symbol), a ? num(a.spot, 2) : "—", "同步时点价格") +
      kpi("当季 " + (f ? esc(f.contract) : ""), f ? num(f.fut, 2) : "—", f ? "剩余 " + f.days_left + " 天" : "") +
      kpi("当季年化贴水", f ? '<span class="' + cls(f.ann_raw) + '">' + pct(f.ann_raw) + "</span>" : "—", "扣分红 " + (f ? pct(f.ann_divadj) : "—") + "（负 = 升水）") +
      kpi("隐含融资 − SOFR", f ? '<span>' + bp(f.spread_bp) + "</span>" : "—", "隐含 " + (f ? pct(f.fin_rate).replace("+", "") : "—") + " · SOFR " + sofrTxt);
    var live = "指数最新 " + num(p.spot_live, 2) + "（" + bj(p.spot_live_ts) + "）";
    if (f && f.live !== null && f.live !== undefined) {
      var ch = f.prev_close ? (f.live / f.prev_close - 1) * 100 : null;
      live += " · " + esc(f.contract) + " 最新 " + num(f.live, 2) + (ch !== null ? ' <span class="' + cls(ch) + '">' + pct(ch) + "</span>" : "") + "（" + bj(f.live_ts) + "，雅虎延迟约 10 分钟）";
    }
    live += "<br>最新价只作参考，贴水按上面的同步时点计算。北京时间。";
    if (f && a && f.days_left > 0) {
      var bpp = 1 / a.spot * 365 / f.days_left * 10000;
      live += "<br>当季剩 " + f.days_left + " 天：期货每差 1 点 ≈ " + Math.round(bpp) + "bp，盘中几十 bp 的跳动属正常，看趋势请用下方日线。";
    }
    $("live").innerHTML = live;
  }

  function kpi(k, v, s) {
    return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + "</div></div>";
  }

  function cell(k, v, c) { return '<div class="cell"><div class="k">' + k + '</div><div class="v ' + (c || "") + '">' + v + "</div></div>"; }

  function renderContracts() {
    var p = quotes.varieties[cur];
    $("cts").innerHTML = p.contracts.map(function (r) {
      var head = '<div class="ct-h"><span><b>' + esc(r.contract) + "</b> " + esc(r.contract_cn) + (r.is_front ? ' <span class="badge">当季</span>' : "") +
        '</span><span class="m">到期 ' + esc(r.expiry) + " · " + r.days_left + " 天</span></div>";
      if (r.status === "unlisted" || r.status === "error") {
        return '<div class="ct off">' + head + '<div class="note">' + esc(r.note_cn) + "</div></div>";
      }
      if (r.status === "stale") {
        return '<div class="ct dim">' + head + '<div class="grid">' +
          cell("期货（旧价）", num(r.fut, 2)) + cell("年化贴水", "—") + cell("隐含融资", "—") +
          '</div><div class="note"><span class="badge warn">成交稀少</span> ' + esc((r.note_cn || "").replace("成交稀少", "")) + "，不计算年化</div></div>";
      }
      return '<div class="ct">' + head + '<div class="grid">' +
        cell("期货", num(r.fut, 2)) +
        cell("贴水率", pct(r.basis, 2), cls(r.basis)) +
        cell("年化贴水", pct(r.ann_raw), cls(r.ann_raw)) +
        cell("扣分红年化", pct(r.ann_divadj), cls(r.ann_divadj)) +
        cell("隐含融资", r.fin_rate === undefined ? "—" : r.fin_rate.toFixed(2) + "%") +
        cell("比 SOFR", bp(r.spread_bp)) +
        "</div>" + (r.lag_min > 0 ? '<div class="note">该合约取对齐时点前 ' + r.lag_min + " 分钟的成交</div>" : "") + "</div>";
    }).join("");
  }

  function renderAll() { if (!quotes) return; renderTabs(); renderSummary(); renderContracts(); renderStats(); }

  function loadQuotes() {
    return fetch(base + "api/quotes", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      quotes = d; renderAll();
    }).catch(function () { $("asof").textContent = "行情无法获取，稍后自动重试"; });
  }

  function loadHistory() {
    var v = cur;
    return fetch(base + "api/history?var=" + v + "&range=" + range, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (v !== cur) return;
      hist = d; drawChart(); renderStats();
    }).catch(function () { $("histNote").textContent = "历史数据无法获取"; });
  }

  function series(key) {
    return (hist.points || []).filter(function (p) {
      return p[key] && (metric === "ann" ? p[key].ann !== null : p[key].spread_bp !== null && p[key].spread_bp !== undefined);
    }).map(function (p) { return { d: p.date, v: metric === "ann" ? p[key].ann : p[key].spread_bp, c: p[key].c }; });
  }

  function drawChart() {
    var svg = $("chart");
    if (!hist) return;
    var fs = series("front"), ns = series("next");
    var W = Math.round(Math.max(300, Math.min(960, svg.clientWidth || 640))), H = W < 500 ? 230 : 300, L = 46, R = 8, T = 18, B = 26;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    if (fs.length + ns.length < 2) {
      svg.innerHTML = '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" fill="#6b6b70" font-size="14">历史数据不足（后台每天自动存档）</text>';
      return;
    }
    var dates = {}; fs.concat(ns).forEach(function (p) { dates[p.d] = 1; });
    var ds = Object.keys(dates).sort(), idx = {};
    ds.forEach(function (d, i) { idx[d] = i; });
    var vals = fs.concat(ns).map(function (p) { return p.v; });
    var mn = Math.min.apply(null, vals.concat([0])), mx = Math.max.apply(null, vals.concat([0]));
    var pad = (mx - mn) * 0.08 || 1; mn -= pad; mx += pad;
    function X(i) { return L + (W - L - R) * (ds.length === 1 ? 0.5 : i / (ds.length - 1)); }
    function Y(v) { return T + (H - T - B) * (1 - (v - mn) / (mx - mn)); }
    var unit = metric === "ann" ? "%" : "bp", s = "";
    for (var k = 0; k <= 4; k++) {
      var v = mn + (mx - mn) * k / 4, y = Y(v);
      s += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) + '" stroke="#f0f0f3"/>';
      s += '<text x="' + (L - 5) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#6b6b70">' + (metric === "ann" ? v.toFixed(1) : Math.round(v)) + unit + "</text>";
    }
    s += '<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(0).toFixed(1) + '" stroke="#b8b8c0"/>';
    var step = Math.max(1, Math.ceil(ds.length / (W < 500 ? 4 : 6)));
    for (var i = 0; i < ds.length; i += step) {
      s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="#6b6b70">' + ds[i].slice(2, 7) + "</text>";
    }
    function path(arr, color, w) {
      if (!arr.length) return "";
      var d = "", prev = -9;
      arr.forEach(function (p) {
        var i = idx[p.d];
        d += (i - prev > 7 ? "M" : "L") + X(i).toFixed(1) + "," + Y(p.v).toFixed(1) + " ";
        prev = i;
      });
      return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linejoin="round"/>';
    }
    s += path(ns, "#93c5fd", 1.6) + path(fs, "#7c3aed", 2);
    s += '<text x="' + (L + 4) + '" y="' + (T + 10) + '" font-size="11" fill="#7c3aed">— 当季</text><text x="' + (L + 52) + '" y="' + (T + 10) + '" font-size="11" fill="#60a5fa">— 次季</text>';
    svg.innerHTML = s;
  }

  function percentile(arr, x) {
    if (x === null || x === undefined || !arr.length) return null;
    var below = 0, eq = 0;
    arr.forEach(function (v) { if (v < x) below++; else if (v === x) eq++; });
    return Math.round((below + eq / 2) / arr.length * 100);
  }

  function renderStats() {
    if (!hist || !quotes || hist.var !== cur) return;
    var fs = series("front").map(function (p) { return p.v; });
    var f = frontRow(quotes.varieties[cur]);
    var curV = f ? (metric === "ann" ? f.ann_raw : f.spread_bp) : null;
    var n = fs.length, minN = hist.min_pct_samples || 60;
    var pc = n >= minN ? percentile(fs, curV) : null;
    var med = null;
    if (n) { var srt = fs.slice().sort(function (a, b) { return a - b; }); med = srt[Math.floor(n / 2)]; }
    var f2 = function (v) { return metric === "ann" ? pct(v) : bp(v); };
    $("stats").innerHTML =
      kpi("当前（当季）", f2(curV), f ? esc(f.contract) : "") +
      kpi("历史分位", pc === null ? "—" : pc + "%", n >= minN ? "样本 " + n + " 天" : "样本 " + n + " 天，不足 " + minN + " 天不显示") +
      kpi("区间中位数", med === null ? "—" : f2(med), (hist.first || "") + " 起");
    var sc = hist.src_count || {};
    $("histNote").innerHTML = (metric === "ann" ? "年化贴水，负 = 升水。" : "隐含融资利率 − 当日 SOFR，单位 bp（股息率按固定估算值）。") +
      "当季样本 " + hist.n_front + " 天、次季 " + hist.n_next + " 天；期货价格来源：结算价 " + (sc.S || 0) + " 条，雅虎日收盘 " + (sc.Y || 0) + " 条。分位 = 当前值在区间历史中的位置（0% 最低，100% 最高）。" + esc(hist.note_cn);
  }

  function loadChecks() {
    return fetch(base + "api/checks", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      var fr = d.fred || {}, ms = d.massive || {};
      var fok = 0, fn = 0, fflag = 0;
      (fr.rows || []).forEach(function (r) { if (r.latest) { fn++; if (r.latest.flagged) fflag++; else fok++; } });
      var sum = "数据核对：";
      sum += fn ? "FRED 指数收盘 " + fok + "/" + fn + " 一致" : "FRED 指数收盘 待核对";
      sum += ms.status === "ok" ? " · Massive 期货结算价 " + ms.checked + " 条，超阈值 " + ms.flagged + " 条" : " · Massive " + (ms.status === "not_configured" ? "未配置" : "暂不可用");
      if (d.updated_bj) sum += "（北京时间 " + esc(d.updated_bj) + "）";
      $("checksSum").innerHTML = sum + (fflag || ms.flagged ? ' <span class="badge warn">有差异</span>' : "");
      var h = '<p class="note">阈值 ±' + (d.threshold_pct || 0.2).toFixed(2) + "%。FRED 部分序列晚一天公布；FRED 没有罗素2000价格指数，RTY 指数无法核对。</p>";
      h += '<div class="tblwrap"><table><tr><th>指数</th><th>日期</th><th>FRED</th><th>雅虎</th><th>差异</th></tr>';
      (fr.rows || []).forEach(function (r) {
        var l = r.latest;
        h += "<tr><td>" + esc(r.var) + "</td>" + (l ? "<td>" + esc(l.date) + "</td><td>" + num(l.fred, 2) + "</td><td>" + num(l.yahoo, 2) + "</td><td>" + dcell(l) + "</td>"
          : '<td colspan="4">' + (r.status === "no_series" ? "无 FRED 序列" : "待公布") + "</td>") + "</tr>";
      });
      h += "</table></div>";
      var rows = (ms.rows || []).filter(function (r) { return r.latest; });
      h += '<div class="tblwrap"><table><tr><th>合约</th><th>日期</th><th>雅虎</th><th>结算价</th><th>差异</th></tr>';
      rows.forEach(function (r) {
        var l = r.latest;
        h += "<tr><td>" + esc(r.contract) + "</td><td>" + esc(l.date) + "</td><td>" + num(l.yahoo, 2) + "</td><td>" + num(l.massive, 2) + "</td><td>" + dcell(l) + "</td></tr>";
      });
      if (!rows.length) h += '<tr><td colspan="5">暂无可比数据</td></tr>';
      h += "</table></div>";
      var none = (ms.rows || []).filter(function (r) { return !r.latest; }).map(function (r) { return r.contract; });
      if (none.length) h += '<p class="note">无可比日期（成交稀少或未上市）：' + esc(none.join("、")) + "</p>";
      $("checksBody").innerHTML = h;
    }).catch(function () { $("checksSum").textContent = "数据核对：无法获取"; });
  }
  function dcell(l) {
    if (l.diff_pct === null || l.diff_pct === undefined) return "—";
    var s = pct(l.diff_pct, 3);
    return l.flagged ? '<b style="color:#b45309">' + s + "</b>" : s;
  }

  function bindBtns(id, attr, set) {
    Array.prototype.forEach.call(document.querySelectorAll("#" + id + " .btn"), function (el) {
      el.onclick = function () {
        Array.prototype.forEach.call(document.querySelectorAll("#" + id + " .btn"), function (b) { b.classList.remove("on"); });
        el.classList.add("on"); set(el.getAttribute(attr));
      };
    });
  }
  bindBtns("rangeBtns", "data-r", function (v) { range = v; loadHistory(); });
  bindBtns("metricBtns", "data-m", function (v) { metric = v; drawChart(); renderStats(); });

  var rz = null;
  window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(drawChart, 200); });
  renderTabs();
  loadQuotes().then(function () { loadHistory(); loadChecks(); });
  setInterval(loadQuotes, 60000);
  setInterval(loadHistory, 30 * 60000);
})();
