(function () {
  'use strict';

  var TIERS = ['消费级', '工业级', '军规级', '受限级', '保密级', '隐秘级'];
  var NEXT = {};
  for (var i = 0; i < TIERS.length - 1; i++) NEXT[TIERS[i]] = TIERS[i + 1];
  var WEAR_BOUNDS = [['FN', 0.07], ['MW', 0.15], ['FT', 0.38], ['WW', 0.45], ['BS', 1.000001]];
  var WEAR_ZH = { FN: '崭新出厂', MW: '略有磨损', FT: '久经沙场', WW: '破损不堪', BS: '战痕累累' };
  var RARITY_ZH = { 'Covert': '隐秘级', 'Classified': '保密级', 'Restricted': '受限级', 'Mil-Spec Grade': '军规级', 'Industrial Grade': '工业级', 'Consumer Grade': '消费级', 'Extraordinary': '金色', 'Contraband': '违禁品' };
  var RARITY_COLOR = {
    '消费级': '#d8e3ee', '工业级': '#7cc4ff', '军规级': '#4b8cff', '受限级': '#a868ff',
    '保密级': '#ff6bd6', '隐秘级': '#ff5a5a', '金色': '#ffd700', '违禁品': '#e4ae39'
  };
  function raritySpan(name) {
    var c = RARITY_COLOR[name] || '#e6ebf2';
    return '<span class="rarity" style="color:' + c + ';font-weight:600">' + esc(name) + '</span>';
  }

  // ---------- 市场价（SteamDT，价格数据内联在页面里） ----------
  var PRICES = window.CS2_PRICES || null;
  var PLATFORM_ZH = { BUFF: '网易 BUFF', YOUPIN: '悠悠有品', C5: 'C5GAME', HALOSKINS: 'HaloSkins', STEAM: 'Steam 市场' };
  var curPlatform = '';
  function marketPrice(id, tier) {
    if (!PRICES || !PRICES.items || !curPlatform) return null;
    var it = PRICES.items[id];
    if (!it) return null;
    var t = it[tier];
    if (!t) return null;
    var v = t[curPlatform];
    return (v == null || isNaN(v)) ? null : Number(v);
  }
  var TIER_LIST = ['FN', 'MW', 'FT', 'WW', 'BS'];

  var POOLS = window.CS2_POOLS || [];
  var WEAR = window.CS2_WEAR || [];
  var poolByName = {};
  POOLS.forEach(function (p) { poolByName[p.name] = p; });

  function $(s, root) { return (root || document).querySelector(s); }
  function $all(s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n, d) { return (n == null || isNaN(n)) ? '—' : Number(n).toFixed(d == null ? 2 : d); }
  function pct(n, d) { return (n * 100).toFixed(d == null ? 2 : d) + '%'; }

  // ---------- 核心逻辑 ----------
  function wearTier(f) {
    for (var i = 0; i < WEAR_BOUNDS.length; i++) {
      if (f < WEAR_BOUNDS[i][1]) return WEAR_BOUNDS[i][0];
    }
    return 'BS';
  }

  // 一件饰品（磨损区间 min–max）能开出哪些磨损档
  function possibleTiersOf(a, b) {
    var out = [], prev = 0;
    for (var i = 0; i < WEAR_BOUNDS.length; i++) {
      var name = WEAR_BOUNDS[i][0];
      var hi = Math.min(WEAR_BOUNDS[i][1], 1);
      if (b > prev && a < hi) out.push(name);
      prev = hi;
    }
    return out;
  }

  function canAlchemy(pool, rarity) {
    if (!pool || !pool.tiers[rarity] || !pool.tiers[rarity].length) return false;
    if (rarity === '隐秘级') return !!(pool.rare && pool.rare.length);
    var nxt = NEXT[rarity];
    return !!(nxt && pool.tiers[nxt] && pool.tiers[nxt].length);
  }

  function nextOutcomes(pool, rarity, stattrak) {
    if (rarity === '隐秘级') {
      var outs = (pool.rare || []).slice();
      if (stattrak) outs = outs.filter(function (o) { return o.cat !== 'Gloves'; });
      return outs;
    }
    var nxt = NEXT[rarity];
    return (nxt && pool.tiers[nxt]) ? pool.tiers[nxt].slice() : [];
  }

  function analyze(materials, stattrak) {
    var errors = [];
    if (!materials.length) return { errors: errors, empty: true };
    var rarities = {};
    materials.forEach(function (m) { rarities[m.rarity] = true; });
    var rs = Object.keys(rarities);
    if (rs.length !== 1) {
      errors.push('材料稀有度不一致：' + rs.join(' / ') + '（炼金要求全部同稀有度）');
      return { errors: errors };
    }
    var rarity = rs[0];
    var need = rarity === '隐秘级' ? 5 : 10;
    if (materials.length !== need) {
      errors.push('材料数量 ' + materials.length + ' / ' + need + ' 件（' + rarity + (rarity === '隐秘级' ? ' 需要 5 件' : ' 需要 10 件') + '）');
    }
    var avg = 0;
    materials.forEach(function (m) {
      var d = m.max - m.min;
      var a = d > 0 ? (m.float - m.min) / d : 0;
      m._adj = a;
      if (m.float < m.min - 1e-9 || m.float > m.max + 1e-9) {
        errors.push('磨损值超出范围：' + m.zh + ' 的 ' + m.float + ' 不在 [' + m.min + ', ' + m.max + ']');
      }
      avg += a;
    });
    avg /= materials.length;
    var counts = {};
    materials.forEach(function (m) { counts[m.collection] = (counts[m.collection] || 0) + 1; });
    var outcomes = [];
    Object.keys(counts).forEach(function (cname) {
      var pool = poolByName[cname];
      var outs = nextOutcomes(pool, rarity, stattrak);
      if (!outs.length) {
        errors.push('收藏品「' + cname + '」在 ' + rarity + (stattrak ? '（暗金 StatTrak）' : '') + ' 没有可产出项，不能参与炼金');
        return;
      }
      var share = counts[cname] / materials.length;
      outs.forEach(function (o) {
        var f = o.min + avg * (o.max - o.min);
        outcomes.push({
          item: o, collection: cname, prob: share / outs.length,
          float: f, tier: wearTier(f)
        });
      });
    });
    outcomes.sort(function (a, b) {
      if (b.prob !== a.prob) return b.prob - a.prob;
      return a.item.zh.localeCompare(b.item.zh, 'zh');
    });
    return { errors: errors, n: materials.length, need: need, rarity: rarity, avgNorm: avg, outcomes: outcomes };
  }

  function tierRangeForAvg(it, tier) {
    var lo = 0, hi = 1, prev = 0;
    for (var i = 0; i < WEAR_BOUNDS.length; i++) {
      if (WEAR_BOUNDS[i][0] === tier) { lo = prev; hi = Math.min(WEAR_BOUNDS[i][1], 1); break; }
      prev = WEAR_BOUNDS[i][1];
    }
    var d = it.max - it.min;
    if (d <= 0) return [0, 1];
    var a = Math.max(0, (lo - it.min) / d);
    var b = Math.min(1, (hi - it.min) / d);
    return [a, b];
  }

  // ---------- 搜索索引 ----------
  var MAT_INDEX = [];
  var OUT_INDEX = [];
  (function buildIndexes() {
    var seenM = {};
    POOLS.forEach(function (p) {
      TIERS.forEach(function (t) {
        if (!canAlchemy(p, t)) return;
        (p.tiers[t] || []).forEach(function (it) {
          var k = p.name + '|' + t + '|' + it.id + '|' + (it.phase || '');
          if (seenM[k]) return;
          seenM[k] = 1;
          MAT_INDEX.push({ kind: 'mat', collection: p.name, rarity: t, it: it });
        });
        nextOutcomes(p, t, false).forEach(function (o) {
          OUT_INDEX.push({ kind: 'out', collection: p.name, rarity: t, it: o });
        });
      });
    });
  })();

  function normText(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[^0-9a-z\u4e00-\u9fff]/g, '');
  }
  function queryTokens(q) {
    return String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean).map(normText).filter(Boolean);
  }
  function searchEntries(index, q) {
    var toks = queryTokens(q);
    if (!toks.length) return [];
    var out = [];
    for (var i = 0; i < index.length; i++) {
      var e = index[i], it = e.it;
      var hay = normText(it.zh + ' ' + it.en + ' ' + (it.cat || ''));
      var ok = true;
      for (var j = 0; j < toks.length; j++) {
        if (hay.indexOf(toks[j]) < 0) { ok = false; break; }
      }
      if (ok) out.push(e);
    }
    out.sort(function (a, b) {
      var az = normText(a.it.zh), bz = normText(b.it.zh);
      var ap = az.indexOf(toks[0]) === 0 ? 0 : 1, bp = bz.indexOf(toks[0]) === 0 ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return a.it.zh.localeCompare(b.it.zh, 'zh');
    });
    return out;
  }
  function itemFullName(it) {
    return it.zh + (it.phase ? ' [' + it.phase + ']' : '');
  }

  // ---------- 售价存储（localStorage） ----------
  var PRICE_KEY = 'cs2_alchemy_prices_v1';
  var priceStore = {};
  try {
    var raw = localStorage.getItem(PRICE_KEY);
    if (raw) priceStore = JSON.parse(raw) || {};
  } catch (e) { priceStore = {}; }
  function savePrices() {
    try { localStorage.setItem(PRICE_KEY, JSON.stringify(priceStore)); } catch (e) {}
  }
  function getPrice(id, tier) {
    var s = priceStore[id];
    if (!s) return null;
    var v = s[tier];
    return (v == null || v === '' || isNaN(v)) ? null : Number(v);
  }
  function setPrice(id, tier, val) {
    if (!priceStore[id]) priceStore[id] = {};
    if (val === '' || val == null || isNaN(val)) delete priceStore[id][tier];
    else priceStore[id][tier] = Number(val);
    savePrices();
  }

  // ---------- 通用：填充收藏品下拉 ----------
  function poolOptions(sel) {
    sel.innerHTML = POOLS.map(function (p) {
      return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>';
    }).join('');
  }
  function tierOptions(sel, pool) {
    var html = '';
    TIERS.forEach(function (t) {
      if (canAlchemy(pool, t)) {
        html += '<option value="' + t + '">' + t + ' → ' + (t === '隐秘级' ? '匕首/手套' : NEXT[t]) + '</option>';
      }
    });
    sel.innerHTML = html;
  }
  function itemLabel(it) {
    var extra = it.phase ? ' [' + it.phase + ']' : '';
    return it.zh + extra + '  (' + it.min + '–' + it.max + ')';
  }

  // ================= 标签页 1：计算器 =================
  var materials = [];
  var calcPoolSel = $('#calc-pool'), calcTierSel = $('#calc-tier'), calcItemSel = $('#calc-item');
  var calcFloatIn = $('#calc-float'), calcCostIn = $('#calc-cost');
  var calcStChk = $('#calc-st'), calcFeeIn = $('#calc-fee'), calcPlatformSel = $('#calc-platform');

  function initPlatforms() {
    var plats = (PRICES && PRICES.platforms) || [];
    if (!plats.length) {
      calcPlatformSel.innerHTML = '<option value="">无价格数据</option>';
      calcPlatformSel.disabled = true;
      var pi = $('#calc-price-info'); if (pi) pi.textContent = '未加载价格数据';
      return;
    }
    calcPlatformSel.innerHTML = plats.map(function (p) {
      return '<option value="' + esc(p) + '">' + esc(PLATFORM_ZH[p] || p) + '</option>';
    }).join('');
    if (!curPlatform || plats.indexOf(curPlatform) < 0) curPlatform = plats.indexOf('BUFF') >= 0 ? 'BUFF' : plats[0];
    calcPlatformSel.value = curPlatform;
    var pi2 = $('#calc-price-info');
    if (pi2 && PRICES.updated) {
      var d = new Date(PRICES.updated * 1000);
      var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      pi2.textContent = '更新于 ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
  }
  function initCalc() {
    initPlatforms();
    poolOptions(calcPoolSel);
    calcPoolSel.value = '猎杀者收藏品';
    refreshCalcTiers();
    renderMaterials();
    computeCalc();
  }
  function refreshCalcTiers() {
    var pool = poolByName[calcPoolSel.value];
    tierOptions(calcTierSel, pool);
    refreshCalcItems();
  }
  function refreshCalcItems() {
    var pool = poolByName[calcPoolSel.value];
    var tier = calcTierSel.value;
    var items = (pool && pool.tiers[tier]) || [];
    calcItemSel.innerHTML = items.map(function (it, i) {
      return '<option value="' + i + '">' + esc(itemLabel(it)) + '</option>';
    }).join('');
    updateItemHint();
  }
  function currentItem() {
    var pool = poolByName[calcPoolSel.value];
    var tier = calcTierSel.value;
    var items = (pool && pool.tiers[tier]) || [];
    var idx = parseInt(calcItemSel.value, 10);
    return items[idx] || null;
  }
  function updateItemHint() {
    var it = currentItem();
    var h = $('#calc-item-hint');
    if (!it) { h.textContent = ''; return; }
    var d = it.max - it.min;
    var need = calcTierSel.value === '隐秘级' ? 5 : 10;
    h.innerHTML = '<b>' + esc(itemFullName(it)) + '</b> · 收藏品：' + esc(calcPoolSel.value) + ' · 档位：' + esc(calcTierSel.value) +
      ' · 磨损区间 <b>' + it.min + ' – ' + it.max + '</b>（跨度 ' + d.toFixed(2) + '，0 = 最崭新端，1 = 最旧端）' +
      ' · 该档需要 <b>' + need + '</b> 件材料';
  }
  function addMaterial() {
    var it = currentItem();
    if (!it) return;
    var tier = calcTierSel.value;
    var f = calcFloatIn.value === '' ? it.min : Number(calcFloatIn.value);
    var msg = $('#calc-msg');
    if (isNaN(f) || f < it.min - 1e-9 || f > it.max + 1e-9) {
      msg.className = 'hint msg-error';
      msg.textContent = '磨损值必须在 [' + it.min + ', ' + it.max + '] 之间';
      return;
    }
    // 没填成本时自动带出当前平台的同磨损档市场价
    var c = calcCostIn.value === '' ? (marketPrice(it.id, wearTier(f)) || 0) : Number(calcCostIn.value);
    var curRarity = materials.length ? materials[0].rarity : null;
    if (curRarity && curRarity !== tier) {
      msg.className = 'hint msg-error';
      msg.textContent = '当前已有 ' + curRarity + ' 材料，不能混入 ' + tier + '（先清空）';
      return;
    }
    var need = tier === '隐秘级' ? 5 : 10;
    if (materials.length >= need) {
      msg.className = 'hint msg-error';
      msg.textContent = '已达 ' + need + ' 件上限，先删除一件再添加';
      return;
    }
    materials.push({
      id: it.id, zh: it.zh, en: it.en, min: it.min, max: it.max,
      collection: calcPoolSel.value, rarity: tier, float: f, price: isNaN(c) ? 0 : c
    });
    msg.className = 'hint'; msg.textContent = '';
    calcFloatIn.value = '';
    renderMaterials();
    computeCalc();
  }
  function renderMaterials() {
    var need = materials.length && materials[0].rarity === '隐秘级' ? 5 : 10;
    $('#calc-count').textContent = materials.length;
    $('#calc-need').textContent = need;
    var box = $('#calc-materials');
    if (!materials.length) {
      box.innerHTML = '<div class="hint">还没有材料。选择收藏品 → 档位 → 物品，填磨损值后点「添加」。</div>';
      return;
    }
    box.innerHTML = materials.map(function (m, i) {
      var bad = m.float < m.min - 1e-9 || m.float > m.max + 1e-9;
      var mp = marketPrice(m.id, wearTier(m.float));
      return '<div class="mat-row' + (bad ? ' bad' : '') + '" data-i="' + i + '">' +
        '<span class="idx">' + (i + 1) + '</span>' +
        '<span class="name"><span class="zh">' + esc(m.zh) + '</span>' +
        '<span class="meta"> · ' + esc(m.collection) + ' · 磨损 ' + m.min + '–' + m.max + '</span></span>' +
        '<input type="number" class="m-float" step="0.000001" min="0" max="1" value="' + m.float + '" title="磨损值">' +
        '<input type="number" class="m-cost" step="0.01" min="0" value="' + (m.price ? m.price : '') + '" placeholder="' + (mp != null ? mp : '0') + '" title="成本 ¥' + (mp != null ? '（' + (PLATFORM_ZH[curPlatform] || curPlatform) + '市场价 ' + mp + '）' : '') + '">' +
        '<button class="del" title="删除">×</button>' +
        '</div>';
    }).join('');
  }
  function computeCalc() {
    var msgs = $('#calc-msg');
    if (!materials.length) {
      $('#calc-summary').innerHTML = '';
      $('#calc-out-body').innerHTML = '<tr><td colspan="7" class="empty">在左侧添加材料后自动计算</td></tr>';
      if (msgs.className.indexOf('msg-error') >= 0) { msgs.className = 'hint'; msgs.textContent = ''; }
      return;
    }
    var stattrak = calcStChk.checked;
    var fee = Number(calcFeeIn.value);
    if (isNaN(fee) || fee < 0) fee = 0;
    var res = analyze(materials, stattrak);
    // 错误提示
    var errHtml = '';
    if (res.errors && res.errors.length) {
      errHtml = res.errors.map(esc).join('<br>');
    }
    if (res.empty || !res.outcomes || !res.outcomes.length) {
      $('#calc-summary').innerHTML = '';
      $('#calc-out-body').innerHTML = '<tr><td colspan="7" class="empty">' + (errHtml || '无法计算') + '</td></tr>';
      if (errHtml) { msgs.className = 'hint msg-error'; msgs.innerHTML = errHtml; }
      return;
    }
    // 成本 & 期望
    var cost = 0;
    materials.forEach(function (m) { cost += Number(m.price) || 0; });
    var pricedCount = 0, ev = 0;
    var rows = res.outcomes.map(function (o) {
      var ov = getPrice(o.item.id, o.tier);
      var mp = marketPrice(o.item.id, o.tier);
      var p = ov != null ? ov : mp;
      var net = null;
      if (p != null) { pricedCount++; net = p * (1 - fee / 100); ev += o.prob * net; }
      return { o: o, price: p, net: net, ov: ov, mp: mp };
    });
    var allPriced = pricedCount === res.outcomes.length;
    var stats = [];
    stats.push(['材料数', res.n + ' / ' + res.need, '']);
    stats.push(['材料平均磨损', res.avgNorm.toFixed(4), '', '每件材料在自己磨损区间中的相对位置取平均：0 = 全部取最崭新端，1 = 全部取最旧端']);
    stats.push(['总成本', '¥' + fmt(cost), '']);
    if (allPriced) {
      var profit = ev - cost;
      var roi = cost > 0 ? profit / cost : null;
      var nets = rows.map(function (r) { return r.net; });
      var worst = Math.min.apply(null, nets);
      var best = Math.max.apply(null, nets);
      var pProfit = 0;
      rows.forEach(function (r) { if (r.net > cost) pProfit += r.o.prob; });
      stats.push(['期望收益(税后)', '¥' + fmt(ev), '']);
      stats.push(['期望利润', (profit >= 0 ? '+' : '') + '¥' + fmt(profit), profit >= 0 ? 'good' : 'bad']);
      stats.push(['期望收益率', roi == null ? '—' : pct(roi, 1), roi != null ? (roi >= 0 ? 'good' : 'bad') : '']);
      stats.push(['最好产出', '¥' + fmt(best), 'good']);
      stats.push(['最差产出', '¥' + fmt(worst), 'bad']);
      stats.push(['最差利润', (worst - cost >= 0 ? '+' : '') + '¥' + fmt(worst - cost), worst - cost >= 0 ? 'good' : 'bad']);
      stats.push(['盈利概率', pct(pProfit, 1), '']);
    } else {
      stats.push(['期望收益', '缺 ' + (res.outcomes.length - pricedCount) + ' 个售价', '']);
    }
    $('#calc-summary').innerHTML = stats.map(function (s) {
      var title = s[3] ? ' title="' + esc(s[3]) + '"' : '';
      return '<div class="stat ' + s[2] + '"' + title + '><div class="k">' + esc(s[0]) + '</div><div class="v">' + esc(s[1]) + '</div></div>';
    }).join('');

    var html = rows.map(function (r) {
      var o = r.o;
      var inp = '<input class="price-input' + (r.ov == null && r.mp != null ? ' auto' : '') + '" type="number" step="0.01" min="0" data-id="' + esc(o.item.id) +
        '" data-tier="' + o.tier + '" value="' + (r.ov == null ? '' : r.ov) + '" placeholder="' + (r.mp != null ? r.mp : '—') + '"' +
        ' title="' + (r.mp != null ? (PLATFORM_ZH[curPlatform] || curPlatform) + ' 市场价：¥' + r.mp + '；填写可覆盖，清空恢复市场价' : '手动填写售价') + '">';
      return '<tr>' +
        '<td><span class="zh">' + esc(itemFullName(o.item)) + '</span></td>' +
        '<td>' + esc(o.collection) + '</td>' +
        '<td class="num">' + pct(o.prob, 2) + '</td>' +
        '<td class="num">' + o.float.toFixed(6) + '</td>' +
        '<td><span class="tier ' + o.tier + '">' + WEAR_ZH[o.tier] + '</span></td>' +
        '<td class="num">' + inp + '</td>' +
        '<td class="num">' + (r.net == null ? '—' : '¥' + fmt(r.net)) + '</td>' +
        '</tr>';
    }).join('');
    $('#calc-out-body').innerHTML = html;
    // 错误消息（数量不足等）显示在左侧提示
    if (errHtml) {
      msgs.className = 'hint msg-error';
      msgs.innerHTML = errHtml;
    } else {
      msgs.className = 'hint';
      msgs.textContent = '';
    }
  }

  function loadDemo() {
    var pool = poolByName['猎杀者收藏品'];
    if (!pool) return;
    var tier = '保密级';
    var byId = {};
    (pool.tiers[tier] || []).forEach(function (it) { byId[it.id] = it; });
    var spec = [
      ['skin-a503e5d8d0b7', 0.03, 4], ['skin-6fcc0ba62469', 0.024, 3],
      ['skin-bc6a17b8b04c', 0.03, 2], ['skin-196d87753c91', 0.054, 1]
    ];
    var arr = [];
    spec.forEach(function (s) {
      var it = byId[s[0]];
      if (!it) return;
      for (var i = 0; i < s[2]; i++) {
        arr.push({
          id: it.id, zh: it.zh, en: it.en, min: it.min, max: it.max,
          collection: pool.name, rarity: tier, float: s[1],
          price: marketPrice(it.id, wearTier(s[1])) || 0
        });
      }
    });
    if (!arr.length) return;
    materials = arr;
    calcPoolSel.value = pool.name;
    refreshCalcTiers();
    calcTierSel.value = tier;
    refreshCalcItems();
    renderMaterials();
    computeCalc();
    var msg = $('#calc-msg');
    msg.className = 'hint msg-ok';
    msg.textContent = '已载入示例：10 件猎杀者收藏品 保密级（材料平均磨损 = 0.0600，两个产出都是崭新出厂）。成本和售价已按当前平台的市场价自动带出，可手动修改。';
  }

  // ================= 标签页 2：卡磨损阈值 =================
  var thPoolSel = $('#th-pool'), thTierSel = $('#th-tier');
  var thTargetOut = $('#th-target-out'), thTargetFloat = $('#th-target-float'), thMsg = $('#th-msg');
  function fmtWear(x) { return String(Math.round(x * 10000) / 10000); }
  function floorTo(x, d) {
    var p = Math.pow(10, d);
    return Math.floor((x + 1e-9) * p) / p;
  }
  function tierUpper(t) {
    var up = 1;
    for (var i = 0; i < WEAR_BOUNDS.length; i++) {
      if (WEAR_BOUNDS[i][0] === t) up = Math.min(WEAR_BOUNDS[i][1], 1);
    }
    return up;
  }
  function initThreshold() {
    poolOptions(thPoolSel);
    thPoolSel.value = '猎杀者收藏品';
    thRefreshTiers();
  }
  function thRefreshTiers() {
    tierOptions(thTierSel, poolByName[thPoolSel.value]);
    thRefreshOutcomes();
  }
  function thRefreshOutcomes() {
    var pool = poolByName[thPoolSel.value];
    var tier = thTierSel.value;
    var outs = nextOutcomes(pool, tier, false);
    var prev = parseInt(thTargetOut.value, 10);
    thTargetOut.innerHTML = outs.map(function (o, i) {
      return '<option value="' + i + '">' + esc(itemFullName(o)) + '（' + o.min + ' – ' + o.max + '）</option>';
    }).join('');
    if (!isNaN(prev) && prev < outs.length) thTargetOut.value = prev;
    thRender();
  }
  function thRender() {
    var pool = poolByName[thPoolSel.value];
    var tier = thTierSel.value;
    var need = tier === '隐秘级' ? 5 : 10;
    var mats = (pool && pool.tiers && pool.tiers[tier]) || [];
    var outs = nextOutcomes(pool, tier, false);
    var idx = parseInt(thTargetOut.value, 10);
    var target = (idx >= 0 && idx < outs.length) ? outs[idx] : null;
    var tf = Number(thTargetFloat.value);
    var valid = target && !isNaN(tf) && tf >= target.min - 1e-9 && tf <= target.max + 1e-9;
    var avg = null, xMax = null, targetTier = null;
    if (valid) {
      avg = (tf - target.min) / (target.max - target.min);
      if (target.max === target.min) avg = 0;
      xMax = Math.min(1, 10 * avg);
      targetTier = wearTier(tf);
      var up = tierUpper(targetTier);
      var margin = floorTo(Math.max(0, up - tf), 4);
      var boundNote = '';
      for (var bi = 0; bi < WEAR_BOUNDS.length; bi++) {
        var bound = Math.min(WEAR_BOUNDS[bi][1], 1);
        if (Math.abs(tf - bound) < 1e-9 && bi + 1 < TIER_LIST.length) {
          boundNote = '（' + fmtWear(bound) + ' 正好是边界值：达到 ' + fmtWear(bound) + ' 就算「' + WEAR_ZH[TIER_LIST[bi + 1]] +
            '」，要「' + WEAR_ZH[TIER_LIST[bi]] + '」需要小于 ' + fmtWear(bound) + '）';
        }
      }
      var avgShow = floorTo(avg, 6);
      var xShow = floorTo(xMax, 6);
      var nineTxt;
      if (xMax >= 1) {
        var worstOut = target.min + 0.1 * (target.max - target.min);
        nineTxt = '一打九（其余 9 件都取各自最崭新端）：第 10 件高磨损材料没有限制，哪怕取到最旧端，产物磨损最多 ' +
          floorTo(worstOut, 4).toFixed(4) + ' ≤ 目标 ' + tf.toFixed(4);
      } else {
        var verify = target.min + (xMax / 10) * (target.max - target.min);
        nineTxt = '一打九（其余 9 件都取各自最崭新端）：第 10 件高磨损材料的相对磨损上限 <b>' + xShow.toFixed(6) +
          '</b>（按它自己的磨损区间换算成实际磨损上限，见材料表最后一列）；按上限代入验证：产物磨损 = ' + floorTo(verify, 4).toFixed(4) +
          ' ≤ 目标 ' + tf.toFixed(4);
      }
      thMsg.className = 'hint msg-ok';
      thMsg.innerHTML = '目标「<b>' + esc(itemFullName(target)) + '</b>」目标磨损 <b>' + tf.toFixed(4) + '</b> → 材料平均磨损上限 <b>' + avgShow.toFixed(6) +
        '</b>（0 = 全部取最崭新端，1 = 全部取最旧端）· 该产出处于「' + WEAR_ZH[targetTier] + '」，距 ' + fmtWear(up) + ' 边界还剩 ' + margin.toFixed(4) + boundNote +
        '<br>' + nineTxt + '。若 9 件填充料来自别的收藏品，目标产出的概率 = 10% ÷ ' + outs.length + ' = ' + (10 / outs.length).toFixed(2) + '%';
    } else if (target) {
      thMsg.className = 'hint msg-error';
      thMsg.textContent = '目标磨损值必须在 ' + target.min + ' – ' + target.max + ' 之间（「' + itemFullName(target) + '」允许的范围）';
    } else {
      thMsg.className = 'hint';
      thMsg.textContent = '';
    }

    // 材料表
    var matHtml = mats.map(function (m) {
      var fCell = '—', tCell = '—', nCell = '—';
      if (avg != null) {
        var f = floorTo(m.min + avg * (m.max - m.min), 4);
        var mt = wearTier(f);
        fCell = f.toFixed(4);
        tCell = '<span class="tier ' + mt + '">' + WEAR_ZH[mt] + '</span>';
        var fm = floorTo(m.min + xMax * (m.max - m.min), 4);
        var nmt = wearTier(fm);
        nCell = fm.toFixed(4) + ' <span class="tier ' + nmt + '">' + WEAR_ZH[nmt] + '</span>';
      }
      return '<tr>' +
        '<td><span class="zh">' + esc(itemFullName(m)) + '</span></td>' +
        '<td class="num">' + m.min + ' – ' + m.max + '</td>' +
        '<td class="num">' + fCell + '</td>' +
        '<td>' + tCell + '</td>' +
        '<td class="num">' + nCell + '</td>' +
        '</tr>';
    }).join('');
    $('#th-mat-body').innerHTML = matHtml || '<tr><td colspan="5" class="empty">该品级没有材料</td></tr>';
    $('#th-mat-title').innerHTML = '材料 · ' + raritySpan(tier) + '（需要 ' + need + ' 件，全部来自本收藏品）';

    // 产出表
    var probTxt = outs.length ? (100 / outs.length).toFixed(2) + '%' : '—';
    var html = outs.map(function (o) {
      var fCell = '—', tCell = '—';
      if (avg != null) {
        var f = floorTo(o.min + avg * (o.max - o.min), 4);
        var tr = wearTier(f);
        fCell = f.toFixed(4);
        tCell = '<span class="tier ' + tr + '">' + WEAR_ZH[tr] + '</span>';
      }
      return '<tr>' +
        '<td><span class="zh">' + esc(itemFullName(o)) + '</span></td>' +
        '<td class="num">' + probTxt + '</td>' +
        '<td class="num">' + o.min + ' – ' + o.max + '</td>' +
        '<td class="num">' + fCell + '</td>' +
        '<td>' + tCell + '</td>' +
        '</tr>';
    }).join('');
    $('#th-body').innerHTML = html || '<tr><td colspan="5" class="empty">该收藏品此档位没有可用产出</td></tr>';
    var outTierName = tier === '隐秘级' ? '金色' : NEXT[tier];
    $('#th-out-title').innerHTML = '产出 · ' + raritySpan(outTierName) +
      '（共 ' + outs.length + ' 种，每种概率相同）';
  }

  // ================= 标签页：找配方 =================
  var optPlatformSel = $('#opt-platform'), optFeeIn = $('#opt-fee'), optTypeSel = $('#opt-type');
  var optProfitChk = $('#opt-profit'), optSafeChk = $('#opt-safe');
  var optBody = $('#opt-body'), optMsg = $('#opt-msg');
  var TIER_LO_HI = { FN: [0, 0.07], MW: [0.07, 0.15], FT: [0.15, 0.38], WW: [0.38, 0.45], BS: [0.45, 1] };
  var optResults = [], optShown = [], optDirty = true, optBusy = false;
  var optOutCache = {};

  function assumedFloat(o, W) {
    var b = TIER_LO_HI[W];
    var lo = b[0], hi = b[1];
    if (o.max <= lo + 1e-9 || o.min >= hi - 1e-9) return null;
    var f = (W === 'BS') ? o.max : Math.min(o.max, hi - 0.0001);
    if (f < o.min) f = o.min;
    if (f <= lo + 1e-9 || (W !== 'BS' && f >= hi - 1e-9)) return null;
    return f;
  }
  function getOutcomeInfos(unit) {
    var key = unit.pool.name + '|' + unit.matRarity;
    if (optOutCache[key]) return optOutCache[key];
    var infos = (unit.outs || []).map(function (o) {
      return { o: o, prices: TIER_LIST.map(function (W) { return marketPrice(o.id, W); }) };
    });
    optOutCache[key] = infos;
    return infos;
  }
  function buildUnits() {
    var byRarity = {};
    TIERS.forEach(function (t) { byRarity[t] = []; });
    POOLS.forEach(function (p) {
      TIERS.forEach(function (t) {
        if (!canAlchemy(p, t)) return;
        var items = p.tiers[t] || [];
        var outs = nextOutcomes(p, t, false);
        if (!items.length || !outs.length) return;
        var need = t === '隐秘级' ? 5 : 10;
        var bestByW = {};
        items.forEach(function (it) {
          TIER_LIST.forEach(function (W) {
            var pr = marketPrice(it.id, W);
            if (pr == null || pr <= 0) return;
            var af = assumedFloat(it, W);
            if (af == null) return;
            if (!bestByW[W] || pr < bestByW[W].price) {
              bestByW[W] = { pool: p, matRarity: t, W: W, item: it, price: pr, float: af, need: need, outs: outs };
            }
          });
        });
        var list = Object.keys(bestByW).map(function (W) { return bestByW[W]; });
        if (!list.length) return;
        list.forEach(function (u) { u.norm = (u.float - u.item.min) / (u.item.max - u.item.min); });
        list.sort(function (a, b) { return a.price - b.price; });
        var keep = [list[0]];
        var lowNorm = list.slice().sort(function (a, b) { return a.norm - b.norm; })[0];
        if (lowNorm && lowNorm !== keep[0]) keep.push(lowNorm);
        keep.forEach(function (u) { byRarity[t].push(u); });
      });
    });
    return byRarity;
  }
  function evalRecipe(parts, feePct) {
    var N = 0, cost = 0, avgSum = 0, i, j, k;
    for (i = 0; i < parts.length; i++) {
      N += parts[i].count;
      cost += parts[i].count * parts[i].unit.price;
      avgSum += parts[i].count * parts[i].unit.norm;
    }
    var avg = avgSum / N;
    var feeMul = 1 - feePct / 100;
    var ev = 0, worstNet = Infinity;
    var probs = [], nets = [];
    for (j = 0; j < parts.length; j++) {
      var u = parts[j].unit;
      var infos = getOutcomeInfos(u);
      var share = parts[j].count / N;
      for (k = 0; k < infos.length; k++) {
        var info = infos[k];
        var o = info.o;
        var f = o.min + avg * (o.max - o.min);
        var t = wearTier(f);
        var pr = info.prices[TIER_LIST.indexOf(t)];
        if (pr == null) return null;
        var net = pr * feeMul;
        var prob = share / infos.length;
        ev += prob * net;
        if (net < worstNet) worstNet = net;
        probs.push(prob); nets.push(net);
      }
    }
    var pProfit = 0;
    for (i = 0; i < probs.length; i++) if (nets[i] > cost) pProfit += probs[i];
    var profit = ev - cost;
    return { cost: cost, ev: ev, profit: profit, roi: cost > 0 ? profit / cost : null, worstProfit: worstNet - cost, pProfit: pProfit, avg: avg, parts: parts };
  }
  function optRun() {
    if (optBusy) return;
    if (!PRICES || !PRICES.items || !curPlatform) {
      optMsg.className = 'hint msg-error';
      optMsg.textContent = '还没有价格数据，无法搜索配方。';
      return;
    }
    optBusy = true; optDirty = false;
    optMsg.className = 'hint'; optMsg.textContent = '正在计算配方…';
    optBody.innerHTML = '';
    setTimeout(function () {
      var t0 = Date.now();
      var fee = Number(optFeeIn.value);
      if (isNaN(fee) || fee < 0) fee = 0;
      optOutCache = {};
      var unitsBy = buildUnits();
      var results = [];
      var pureCount = 0, mixedCount = 0;
      TIERS.forEach(function (t) {
        var units = unitsBy[t];
        units.forEach(function (u) {
          pureCount++;
          var res = evalRecipe([{ unit: u, count: u.need }], fee);
          if (res) results.push({ type: 'pure', res: res });
        });
        for (var i = 0; i < units.length; i++) {
          for (var j = i + 1; j < units.length; j++) {
            var a = units[i], b = units[j];
            if (a.pool === b.pool && a.W === b.W) continue;
            var N = a.need;
            for (var k = 1; k < N; k++) {
              mixedCount++;
              var res2 = evalRecipe([{ unit: a, count: k }, { unit: b, count: N - k }], fee);
              if (res2) results.push({ type: 'mixed', res: res2 });
            }
          }
        }
      });
      results.sort(function (x, y) { return y.res.profit - x.res.profit; });
      optResults = results;
      optBusy = false;
      var pos = 0, safe = 0;
      results.forEach(function (r) { if (r.res.profit > 0) pos++; if (r.res.worstProfit > 0) safe++; });
      optMsg.className = 'hint';
      optMsg.textContent = '共评估 纯收藏品配方 ' + pureCount + ' 个、混合配方 ' + mixedCount + ' 个，其中正期望 ' + pos + ' 个、保底稳赚 ' + safe +
        ' 个（耗时 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒，按 ' + (PLATFORM_ZH[curPlatform] || curPlatform) + ' 市场价）';
      optRender();
    }, 30);
  }
  function optRender() {
    var type = optTypeSel.value, onlyProfit = optProfitChk.checked, onlySafe = optSafeChk.checked;
    var list = optResults.filter(function (r) {
      if (type !== 'all' && r.type !== type) return false;
      if (onlyProfit && r.res.profit <= 0) return false;
      if (onlySafe && r.res.worstProfit <= 0) return false;
      return true;
    });
    optShown = list.slice(0, 100);
    if (!optShown.length) {
      optBody.innerHTML = '<tr><td colspan="9" class="empty">没有符合条件的配方' +
        (optResults.length ? '（共评估 ' + optResults.length + ' 个，可取消筛选条件）' : '') + '</td></tr>';
      return;
    }
    optBody.innerHTML = optShown.map(function (r, idx) {
      var res = r.res;
      var partsHtml = res.parts.map(function (p) {
        var u = p.unit;
        return p.count + ' × ' + esc(u.pool.name) + ' · ' + esc(u.matRarity) + ' → <b>' + esc(itemFullName(u.item)) +
          '</b>（' + WEAR_ZH[u.W] + '，磨损≈' + u.float.toFixed(4) + '，¥' + u.price + '）';
      }).join('<br>');
      var tag = r.type === 'pure' ? '<span class="sr-tag mat">纯</span>' : '<span class="sr-tag out">混</span>';
      return '<tr>' +
        '<td>' + (idx + 1) + '</td>' +
        '<td class="opt-recipe"><div class="opt-r1">' + tag + partsHtml + '</div>' +
        '<div class="opt-r2">材料平均磨损 ' + res.avg.toFixed(4) + ' · 共 ' + res.parts[0].unit.need + ' 件</div></td>' +
        '<td class="num">¥' + fmt(res.cost) + '</td>' +
        '<td class="num">¥' + fmt(res.ev) + '</td>' +
        '<td class="num ' + (res.profit >= 0 ? 'good' : 'bad') + '">' + (res.profit >= 0 ? '+' : '') + '¥' + fmt(res.profit) + '</td>' +
        '<td class="num ' + (res.roi != null && res.roi >= 0 ? 'good' : 'bad') + '">' + (res.roi == null ? '—' : pct(res.roi, 1)) + '</td>' +
        '<td class="num ' + (res.worstProfit >= 0 ? 'good' : 'bad') + '">' + (res.worstProfit >= 0 ? '+' : '') + '¥' + fmt(res.worstProfit) + '</td>' +
        '<td class="num">' + pct(res.pProfit, 1) + '</td>' +
        '<td><button type="button" class="opt-load" data-i="' + idx + '">载入计算器</button></td>' +
        '</tr>';
    }).join('');
  }
  function optLoad(r) {
    if (!r) return;
    var arr = [];
    r.res.parts.forEach(function (p) {
      var u = p.unit;
      for (var i = 0; i < p.count; i++) {
        arr.push({
          id: u.item.id, zh: u.item.zh, en: u.item.en, min: u.item.min, max: u.item.max,
          collection: u.pool.name, rarity: u.matRarity, float: u.float, price: u.price
        });
      }
    });
    materials = arr;
    var first = r.res.parts[0].unit;
    switchTab('calc');
    calcPoolSel.value = first.pool.name;
    refreshCalcTiers();
    calcTierSel.value = first.matRarity;
    refreshCalcItems();
    var items = first.pool.tiers[first.matRarity] || [];
    for (var k = 0; k < items.length; k++) {
      if (items[k].id === first.item.id) { calcItemSel.value = k; break; }
    }
    updateItemHint();
    renderMaterials();
    computeCalc();
    var msg = $('#calc-msg');
    msg.className = 'hint msg-ok';
    msg.textContent = '已载入' + (r.type === 'pure' ? '纯收藏品' : '混合') + '配方，可继续手动调整材料磨损值和价格（售价按市场价自动带出）。';
  }
  function optEnsure() {
    if (optDirty || !optResults.length) optRun();
  }
  function initOpt() {
    if (PRICES && PRICES.platforms) {
      optPlatformSel.innerHTML = PRICES.platforms.map(function (p) {
        return '<option value="' + esc(p) + '">' + esc(PLATFORM_ZH[p] || p) + '</option>';
      }).join('');
      optPlatformSel.value = curPlatform;
      var oi = $('#opt-info');
      if (oi && PRICES.updated) oi.textContent = '市场价格更新于 ' + new Date(PRICES.updated * 1000).toLocaleString();
    }
    optPlatformSel.addEventListener('change', function () {
      curPlatform = optPlatformSel.value;
      if (calcPlatformSel) calcPlatformSel.value = curPlatform;
      optDirty = true;
      renderMaterials();
      computeCalc();
      if ($('#tab-opt').classList.contains('active')) optRun();
    });
    optFeeIn.addEventListener('change', function () { optDirty = true; if ($('#tab-opt').classList.contains('active')) optRun(); });
    optTypeSel.addEventListener('change', optRender);
    optProfitChk.addEventListener('change', optRender);
    optSafeChk.addEventListener('change', optRender);
    $('#opt-run').addEventListener('click', optRun);
    optBody.addEventListener('click', function (ev) {
      var btn = ev.target.closest('.opt-load');
      if (!btn) return;
      optLoad(optShown[parseInt(btn.getAttribute('data-i'), 10)]);
    });
  }

  // ================= 标签页 3：磨损查询 =================
  var wearSearch = $('#wear-search');
  var wearCol = $('#wear-col'), wearRarity = $('#wear-rarity');
  var wearCatBtn = $('#wear-cat-btn'), wearCatMenu = $('#wear-cat-menu');
  var DATES = window.CS2_DATES || {};
  var WEAPON_ZH = {};
  // 主战武器：AK / AWP / M4A1-S / M4A4 / 格洛克 / USP / 沙鹰
  var MAIN_WEAPONS = ['AK-47', 'AWP', 'M4A1消音版', 'M4A4', '格洛克18型', 'USP消音版', '沙漠之鹰'];
  // 类别二级筛选状态：group = all / knife / glove / main / other; weapon = 选中的具体武器
  var wearCatSel = { group: 'all', weapon: '' };
  var wearCatWeapons = { knife: [], glove: [], main: [], other: [] };
  var RARITY_ORDER = ['金色', '隐秘级', '保密级', '受限级', '军规级', '工业级', '消费级', '违禁品'];
  var RARITY_RANK = {};
  RARITY_ORDER.forEach(function (x, i) { RARITY_RANK[x] = i; });
  function rarityRankOf(r) {
    var x = RARITY_ZH[r.rarity] || r.rarity;
    return (x in RARITY_RANK) ? RARITY_RANK[x] : 99;
  }
  function weaponZhOf(r) {
    var p = String(r.zh || '').split('|')[0].replace(/[（(]★[)）]/g, '').trim();
    return p || r.weapon;
  }
  function rowDate(r) {
    var best = '';
    r.col.split('; ').forEach(function (x) {
      var d = DATES[x] || '';
      if (d > best) best = d;
    });
    return best;
  }
  function initWear() {
    // 类别分组：刀 / 手套（有二级子类目）、主战武器、非主战
    var weapons = {};
    WEAR.forEach(function (r) {
      var wz = weaponZhOf(r);
      WEAPON_ZH[r.weapon] = wz;
      var d = rowDate(r);
      if (!weapons[wz] || d > weapons[wz]) weapons[wz] = d;
    });
    var byDate = function (a, b) {
      if (weapons[a] !== weapons[b]) return weapons[a] < weapons[b] ? 1 : -1;
      return a.localeCompare(b, 'zh');
    };
    var knives = [], gloves = [], mains = [], others = [];
    WEAR.forEach(function (r) {
      var wz = weaponZhOf(r);
      var bucket = r.cat === 'Knives' ? knives : r.cat === 'Gloves' ? gloves : (MAIN_WEAPONS.indexOf(wz) >= 0 ? mains : others);
      if (bucket.indexOf(wz) < 0) bucket.push(wz);
    });
    knives.sort(byDate); gloves.sort(byDate); others.sort(byDate);
    mains.sort(function (a, b) { return MAIN_WEAPONS.indexOf(a) - MAIN_WEAPONS.indexOf(b); });
    wearCatWeapons = { knife: knives, glove: gloves, main: mains, other: others };
    updateWearCatBtn();
    // 收藏品 / 武器箱：按问世时间从近到远
    var cols = {};
    WEAR.forEach(function (r) {
      r.col.split('; ').forEach(function (x) { if (x) cols[x] = DATES[x] || ''; });
    });
    Object.keys(cols).sort(function (a, b) {
      if (cols[a] !== cols[b]) return cols[a] < cols[b] ? 1 : -1;
      return a.localeCompare(b, 'zh');
    }).forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c; wearCol.appendChild(o);
    });
    // 品级
    var rars = {};
    WEAR.forEach(function (r) { rars[RARITY_ZH[r.rarity] || r.rarity] = 1; });
    var names = Object.keys(rars);
    names.sort(function (a, b) {
      var ia = RARITY_ORDER.indexOf(a), ib = RARITY_ORDER.indexOf(b);
      if (ia < 0) ia = 999;
      if (ib < 0) ib = 999;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b, 'zh');
    }).forEach(function (x) {
      var o = document.createElement('option'); o.value = x; o.textContent = x; wearRarity.appendChild(o);
    });
    wearRender();
  }
  function wearCatLabel() {
    var s = wearCatSel;
    if (s.group === 'all') return '全部';
    if (s.group === 'main') return s.weapon ? '主战 · ' + s.weapon : '主战';
    if (s.group === 'other') return s.weapon ? '非主战 · ' + s.weapon : '非主战';
    if (s.group === 'knife') return s.weapon ? '刀 · ' + s.weapon : '刀（全部）';
    if (s.group === 'glove') return s.weapon ? '手套 · ' + s.weapon : '手套（全部）';
    return '全部';
  }
  function updateWearCatBtn() {
    wearCatBtn.innerHTML = esc(wearCatLabel()) + '<span class="cat-arrow">▾</span>';
  }
  function wearCatRenderMenu() {
    var s = wearCatSel;
    var html = '';
    html += '<div class="cat-item' + (s.group === 'all' ? ' sel' : '') + '" data-group="all">全部</div>';
    function subMenu(group, title, allLabel, list, gridCls) {
      var itemCls = s.group === group ? ' sel' : '';
      var h = '<div class="cat-item' + itemCls + '" data-group="' + group + '">' + esc(title) + '<span class="cat-arrow">▸</span>';
      h += '<div class="cat-sub' + (gridCls ? ' ' + gridCls : '') + '">';
      h += '<div class="cat-sub-item' + (s.group === group && !s.weapon ? ' sel' : '') + '" data-group="' + group + '" data-weapon="">' + esc(allLabel) + '</div>';
      list.forEach(function (w) {
        h += '<div class="cat-sub-item' + (s.group === group && s.weapon === w ? ' sel' : '') + '" data-group="' + group + '" data-weapon="' + esc(w) + '">' + esc(w) + '</div>';
      });
      h += '</div></div>';
      return h;
    }
    // 顺序：刀、手套 → 主战 → 非主战
    html += subMenu('knife', '刀', '全部刀具', wearCatWeapons.knife, 'cols2');
    html += subMenu('glove', '手套', '全部手套', wearCatWeapons.glove, 'cols2');
    html += subMenu('main', '主战', '全部主战', wearCatWeapons.main, 'cols2');
    html += subMenu('other', '非主战', '全部非主战', wearCatWeapons.other, 'cols3');
    wearCatMenu.innerHTML = html;
  }
  function weaponMatch(r) {
    var s = wearCatSel;
    if (s.group === 'all') return true;
    var wz = weaponZhOf(r);
    if (s.group === 'main') return MAIN_WEAPONS.indexOf(wz) >= 0 && (!s.weapon || wz === s.weapon);
    if (s.group === 'other') return r.cat !== 'Knives' && r.cat !== 'Gloves' && MAIN_WEAPONS.indexOf(wz) < 0 && (!s.weapon || wz === s.weapon);
    if (s.group === 'knife') return r.cat === 'Knives' && (!s.weapon || wz === s.weapon);
    if (s.group === 'glove') return r.cat === 'Gloves' && (!s.weapon || wz === s.weapon);
    return true;
  }
  function wearRender() {
    var toks = queryTokens(wearSearch.value);
    var col = wearCol.value;
    var rarity = wearRarity.value;
    var list = WEAR.filter(function (r) {
      if (!weaponMatch(r)) return false;
      if (col && r.col.split('; ').indexOf(col) < 0) return false;
      if (rarity && (RARITY_ZH[r.rarity] || r.rarity) !== rarity) return false;
      if (toks.length) {
        var hay = normText(r.zh + ' ' + r.en + ' ' + r.pi + ' ' + r.col + ' ' + r.weapon + ' ' + weaponZhOf(r) + ' ' + r.pattern + ' ' + (RARITY_ZH[r.rarity] || ''));
        for (var i = 0; i < toks.length; i++) {
          if (hay.indexOf(toks[i]) < 0) return false;
        }
      }
      return true;
    });
    // 按品级从高到低排列（金色刀/手套 → 隐秘级 → 保密级 → … → 违禁品），同级按类别名排
    list.sort(function (a, b) {
      var ra = rarityRankOf(a), rb = rarityRankOf(b);
      if (ra !== rb) return ra - rb;
      var wa = weaponZhOf(a), wb = weaponZhOf(b);
      if (wa !== wb) return wa.localeCompare(wb, 'zh');
      return a.zh.localeCompare(b.zh, 'zh');
    });
    $('#wear-count').textContent = '显示 ' + list.length + ' / ' + WEAR.length + ' 条';
    var html = list.map(function (r) {
      var badges = r.tiers.split('/').map(function (t) {
        return '<span class="tier ' + t + '">' + (WEAR_ZH[t] || t) + '</span>';
      }).join(' ');
      return '<tr>' +
        '<td>' + esc(r.zh) + '</td>' +
        '<td>' + esc(weaponZhOf(r)) + '</td>' +
        '<td>' + raritySpan(RARITY_ZH[r.rarity] || r.rarity) + '</td>' +
        '<td class="num">' + r.min + '</td>' +
        '<td class="num">' + r.max + '</td>' +
        '<td>' + badges + '</td>' +
        '<td class="col-cell" title="' + esc(r.col) + '">' + esc(r.col || '—') + '</td>' +
        '</tr>';
    }).join('');
    $('#wear-body').innerHTML = html || '<tr><td colspan="7" class="empty">没有匹配的饰品</td></tr>';
  }

  // ================= 初始化 & 事件 =================
  function switchTab(name) {
    $all('#tabs button').forEach(function (x) {
      x.classList.toggle('active', x.getAttribute('data-tab') === name);
    });
    $all('.tab').forEach(function (x) {
      x.classList.toggle('active', x.id === 'tab-' + name);
    });
    if (name === 'fav') favRender();
    if (name === 'opt') optEnsure();
  }
  function initTabs() {
    $all('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
    });
  }

  // ================= 按产物名称搜索（计算器 + 卡磨损阈值） =================
  var calcSearchIn = $('#calc-search'), calcSearchBox = $('#calc-search-results');
  var thSearchIn = $('#th-search'), thSearchBox = $('#th-search-results');
  var calcSearchList = [], thSearchList = [];

  // ---------- 搜索历史 & 收藏（localStorage） ----------
  var HIST_KEY = 'cs2_search_history_v1', FAV_KEY = 'cs2_favorites_v1';
  function loadList(k) {
    try { var s = localStorage.getItem(k); var a = s ? JSON.parse(s) : []; return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveList(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var histList = loadList(HIST_KEY);
  var favList = loadList(FAV_KEY);
  function eKey(e) { return [e.kind, e.collection, e.rarity, e.it.id, e.it.phase || ''].join('|'); }
  function toEntry(e) {
    return {
      kind: e.kind, collection: e.collection, rarity: e.rarity,
      it: { id: e.it.id, zh: e.it.zh, en: e.it.en, min: e.it.min, max: e.it.max, phase: e.it.phase || null, cat: e.it.cat || '' }
    };
  }
  function findFavIdx(e) {
    var k = eKey(e);
    for (var i = 0; i < favList.length; i++) if (eKey(favList[i]) === k) return i;
    return -1;
  }
  function toggleFav(e) {
    var idx = findFavIdx(e);
    if (idx >= 0) favList.splice(idx, 1);
    else favList.unshift(toEntry(e));
    saveList(FAV_KEY, favList);
  }
  function addHist(e) {
    var k = eKey(e);
    histList = [toEntry(e)].concat(histList.filter(function (x) { return eKey(x) !== k; })).slice(0, 30);
    saveList(HIST_KEY, histList);
  }
  function clearHist() { histList = []; saveList(HIST_KEY, []); }

  function searchRowHtml(e, i) {
    var it = e.it;
    var tag, metaHtml;
    var rar = raritySpan(e.rarity);
    if (e.kind === 'mat') {
      tag = '<span class="sr-tag mat">材料</span>';
      metaHtml = '材料 · ' + esc(e.collection) + ' · ' + rar + ' · 磨损 ' + it.min + '–' + it.max;
    } else if (e.rarity === '隐秘级') {
      tag = '<span class="sr-tag out">产出</span>';
      metaHtml = '产出 · ' + esc(e.collection) + ' · ' + rar + '→匕首/手套 · 磨损 ' + it.min + '–' + it.max;
    } else {
      tag = '<span class="sr-tag out">产出</span>';
      metaHtml = '产出 · ' + esc(e.collection) + ' · 由' + rar + '炼出 · 磨损 ' + it.min + '–' + it.max;
    }
    var fav = findFavIdx(e) >= 0;
    return '<div class="search-item" data-i="' + i + '"><span><span class="sr-name">' + tag + esc(itemFullName(it)) + '</span></span>' +
      '<span class="sr-meta">' + metaHtml + '</span>' +
      '<button type="button" class="fav-btn' + (fav ? ' on' : '') + '" data-i="' + i + '" title="' + (fav ? '取消收藏' : '收藏') + '">' +
      (fav ? '★' : '☆') + '</button></div>';
  }

  function renderSearch(box, list, total, q) {
    if (!q || !q.trim()) { box.hidden = true; box.innerHTML = ''; return; }
    var html;
    if (!list.length) {
      html = '<div class="search-empty">没找到「' + esc(q) + '」相关的枪皮</div>';
    } else {
      html = list.map(searchRowHtml).join('');
      if (total > list.length) {
        html += '<div class="search-more">共 ' + total + ' 条，只显示前 ' + list.length + ' 条，继续输入可缩小范围</div>';
      }
    }
    box.innerHTML = html;
    box.hidden = false;
  }

  // 搜索框为空时显示：最近搜索（收藏统一放到顶部「收藏」页）
  function renderQuickList(box, which) {
    var h = histList.filter(function (e) { return which === 'calc' || e.kind === 'out'; }).slice(0, 10);
    var html = '<div class="search-sec-title">最近搜索<button type="button" class="clear-hist">清空</button></div>';
    if (!h.length) html += '<div class="search-empty sm">暂无搜索记录（点搜索结果后会自动记录）</div>';
    else html += h.map(function (e, i) { return searchRowHtml(e, i); }).join('');
    if (favList.length) {
      html += '<div class="search-more">已收藏 ' + favList.length + ' 项，可在顶部「收藏」页查看</div>';
    }
    box.innerHTML = html;
    box.hidden = false;
    return h;
  }

  function calcSearchRender() {
    var q = calcSearchIn.value;
    if (!q.trim()) { calcSearchList = renderQuickList(calcSearchBox, 'calc'); return; }
    var mats = searchEntries(MAT_INDEX, q);
    var outs = searchEntries(OUT_INDEX, q);
    var all = mats.concat(outs);
    calcSearchList = all.slice(0, 60);
    renderSearch(calcSearchBox, calcSearchList, all.length, q);
  }
  function thSearchRender() {
    var q = thSearchIn.value;
    if (!q.trim()) { thSearchList = renderQuickList(thSearchBox, 'th'); return; }
    var all = searchEntries(OUT_INDEX, q);
    thSearchList = all.slice(0, 60);
    renderSearch(thSearchBox, thSearchList, all.length, q);
  }

  function pickCalcSearch(e) {
    if (!e) return;
    addHist(e);
    if (e.kind === 'out') {
      jumpThreshold(e.collection, e.rarity);
      calcSearchBox.hidden = true;
      return;
    }
    calcPoolSel.value = e.collection;
    refreshCalcTiers();
    calcTierSel.value = e.rarity;
    refreshCalcItems();
    var pool = poolByName[e.collection];
    var items = (pool && pool.tiers[e.rarity]) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === e.it.id && (items[i].phase || '') === (e.it.phase || '')) { calcItemSel.value = i; break; }
    }
    updateItemHint();
    calcSearchBox.hidden = true;
    calcFloatIn.focus();
  }

  function jumpThreshold(collection, materialRarity) {
    switchTab('threshold');
    thPoolSel.value = collection;
    thRefreshTiers();
    var pool = poolByName[collection];
    if (pool && canAlchemy(pool, materialRarity)) {
      thTierSel.value = materialRarity;
      thRefreshOutcomes();
    }
  }

  function pickThSearch(e) {
    if (!e) return;
    addHist(e);
    jumpThreshold(e.collection, e.rarity);
    thSearchBox.hidden = true;
  }

  function handleSearchBoxClick(ev, box, listRef, which, pickFn, rerenderFn) {
    var favBtn = ev.target.closest('.fav-btn');
    if (favBtn) {
      var idx = parseInt(favBtn.getAttribute('data-i'), 10);
      var e = listRef[idx];
      if (e) { toggleFav(e); rerenderFn(); }
      return;
    }
    if (ev.target.closest('.clear-hist')) {
      clearHist(); rerenderFn();
      return;
    }
    var row = ev.target.closest('.search-item');
    if (!row) return;
    var ent = listRef[parseInt(row.getAttribute('data-i'), 10)];
    if (ent) pickFn(ent);
  }

  function initSearch() {
    calcSearchIn.addEventListener('input', calcSearchRender);
    calcSearchIn.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (calcSearchIn.value.trim() && calcSearchList.length) pickCalcSearch(calcSearchList[0]);
      }
    });
    calcSearchIn.addEventListener('focus', function () { calcSearchRender(); });
    calcSearchBox.addEventListener('click', function (ev) {
      handleSearchBoxClick(ev, calcSearchBox, calcSearchList, 'calc', pickCalcSearch, calcSearchRender);
    });
    thSearchIn.addEventListener('input', thSearchRender);
    thSearchIn.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (thSearchIn.value.trim() && thSearchList.length) pickThSearch(thSearchList[0]);
      }
    });
    thSearchIn.addEventListener('focus', function () { thSearchRender(); });
    thSearchBox.addEventListener('click', function (ev) {
      handleSearchBoxClick(ev, thSearchBox, thSearchList, 'th', pickThSearch, thSearchRender);
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.search-box')) {
        calcSearchBox.hidden = true;
        thSearchBox.hidden = true;
      }
    });
  }

  // ---------- 收藏页 ----------
  function favRender() {
    var body = $('#fav-body');
    if (!body) return;
    if (!favList.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">还没有收藏。在搜索框的结果右边点 ☆ 就能收藏。</td></tr>';
      return;
    }
    body.innerHTML = favList.map(function (e, i) {
      var it = e.it;
      var tag = e.kind === 'mat' ? '<span class="sr-tag mat">材料</span>' : '<span class="sr-tag out">产出</span>';
      var btnTxt = e.kind === 'mat' ? '用于计算器' : '查看磨损阈值';
      return '<tr>' +
        '<td><span class="zh">' + esc(itemFullName(it)) + '</span></td>' +
        '<td>' + tag + '</td>' +
        '<td>' + esc(e.collection) + '</td>' +
        '<td>' + raritySpan(e.rarity) + '</td>' +
        '<td class="num">' + it.min + ' – ' + it.max + '</td>' +
        '<td><button type="button" class="fav-use" data-i="' + i + '">' + btnTxt + '</button> ' +
        '<button type="button" class="fav-del ghost" data-i="' + i + '">取消收藏</button></td>' +
        '</tr>';
    }).join('');
  }
  function initFav() {
    $('#fav-body').addEventListener('click', function (ev) {
      var use = ev.target.closest('.fav-use');
      if (use) {
        var e = favList[parseInt(use.getAttribute('data-i'), 10)];
        if (!e) return;
        if (e.kind === 'mat') { switchTab('calc'); pickCalcSearch(e); }
        else { jumpThreshold(e.collection, e.rarity); }
        return;
      }
      var del = ev.target.closest('.fav-del');
      if (del) {
        var e2 = favList[parseInt(del.getAttribute('data-i'), 10)];
        if (e2) { toggleFav(e2); favRender(); }
      }
    });
  }

  function initCalcEvents() {
    calcPoolSel.addEventListener('change', refreshCalcTiers);
    calcTierSel.addEventListener('change', refreshCalcItems);
    calcItemSel.addEventListener('change', updateItemHint);
    $('#calc-add').addEventListener('click', addMaterial);
    calcFloatIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') addMaterial(); });
    $('#calc-clear').addEventListener('click', function () {
      materials = []; renderMaterials(); computeCalc();
      var msg = $('#calc-msg'); msg.className = 'hint'; msg.textContent = '';
    });
    $('#calc-demo').addEventListener('click', loadDemo);
    calcStChk.addEventListener('change', computeCalc);
    calcFeeIn.addEventListener('change', computeCalc);
    calcPlatformSel.addEventListener('change', function () {
      curPlatform = calcPlatformSel.value;
      if (optPlatformSel) optPlatformSel.value = curPlatform;
      optDirty = true;
      renderMaterials();
      computeCalc();
    });

    var box = $('#calc-materials');
    box.addEventListener('change', function (e) {
      var row = e.target.closest('.mat-row');
      if (!row) return;
      var i = parseInt(row.getAttribute('data-i'), 10);
      if (e.target.classList.contains('m-float')) materials[i].float = Number(e.target.value);
      if (e.target.classList.contains('m-cost')) materials[i].price = Number(e.target.value) || 0;
      renderMaterials();
      computeCalc();
    });
    box.addEventListener('click', function (e) {
      if (!e.target.classList.contains('del')) return;
      var row = e.target.closest('.mat-row');
      var i = parseInt(row.getAttribute('data-i'), 10);
      materials.splice(i, 1);
      renderMaterials();
      computeCalc();
    });

    $('#calc-out-body').addEventListener('change', function (e) {
      if (!e.target.classList.contains('price-input')) return;
      setPrice(e.target.getAttribute('data-id'), e.target.getAttribute('data-tier'), e.target.value);
      computeCalc();
    });
  }

  function initThresholdEvents() {
    thPoolSel.addEventListener('change', thRefreshTiers);
    thTierSel.addEventListener('change', thRefreshOutcomes);
    thTargetOut.addEventListener('change', thRender);
    thTargetFloat.addEventListener('input', thRender);
  }

  function initWearEvents() {
    wearSearch.addEventListener('input', wearRender);
    wearCol.addEventListener('change', wearRender);
    wearRarity.addEventListener('change', wearRender);
    wearCatBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var show = wearCatMenu.hidden;
      wearCatMenu.hidden = !show;
      if (show) wearCatRenderMenu();
    });
    wearCatMenu.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var t = ev.target.closest('.cat-sub-item') || ev.target.closest('.cat-item');
      if (!t) return;
      wearCatSel = { group: t.getAttribute('data-group') || 'all', weapon: t.getAttribute('data-weapon') || '' };
      wearCatMenu.hidden = true;
      updateWearCatBtn();
      wearRender();
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('#wear-cat-filter')) wearCatMenu.hidden = true;
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTabs();
    initSearch();
    initFav();
    initCalc();
    initOpt();
    initCalcEvents();
    initThreshold();
    initThresholdEvents();
    initWear();
    initWearEvents();
  });
})();
