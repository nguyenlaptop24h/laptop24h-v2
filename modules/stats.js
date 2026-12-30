// modules/stats.js - Thong ke v18 (tong loi nhuan moi chi nhanh + tru chi phi = loi nhuan cuoi)
import { registerRoute } from '../core/router.js';
import { getAll } from '../core/db.js';
import { formatVND } from '../core/ui.js';

registerRoute('#stats', mount);

function loadChartJs() {
  return new Promise((resolve, reject) => {
    if (window.Chart) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

export async function mount(container) {
  container.innerHTML = `
<style>
.st-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:16px;}
.st-panel{background:#fff;border:1px solid #e0e0e0;border-radius:8px;padding:16px;}
.st-panel h3{margin:0 0 12px;font-size:15px;color:#333;border-bottom:2px solid #e0e0e0;padding-bottom:8px;}
.st-panel h3.rep-hdr{border-color:#2196F3;}
.st-panel h3.sale-hdr{border-color:#4CAF50;}
.st-row{display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #f5f5f5;}
.st-row:last-child{border-bottom:none;}
.st-label{color:#666;font-size:13px;}
.st-val{font-size:14px;font-weight:600;color:#333;}
.st-val.green{color:#4CAF50;}
.st-val.red{color:#f44336;}
.st-val.blue{color:#2196F3;}
.st-full{grid-column:1/-1;}
.st-custom{display:none;align-items:center;gap:6px;}
.st-custom.show{display:flex;}
.st-tbl{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px;}
.st-tbl th{background:#f5f5f5;padding:7px 10px;text-align:left;font-weight:600;color:#555;border-bottom:2px solid #e0e0e0;}
.st-tbl td{padding:6px 10px;border-bottom:1px solid #f0f0f0;color:#333;}
.st-tbl tr:last-child td{border-bottom:none;}
.st-tbl tr:hover td{background:#fafafa;}
.st-tbl .cat-badge{display:inline-block;background:#e3f2fd;color:#1565c0;border-radius:4px;padding:1px 7px;font-size:11px;font-weight:600;}
.st-tbl .stock-zero{color:#f44336;font-weight:700;}
.st-tbl .stock-low{color:#ff9800;font-weight:700;}
.st-pg{display:flex;align-items:center;gap:6px;margin-top:10px;justify-content:flex-end;}
.st-pg button{padding:4px 10px;border:1px solid #ddd;background:#fff;border-radius:4px;cursor:pointer;font-size:13px;}
.st-pg button:hover:not(:disabled){background:#f0f0f0;}
.st-pg button:disabled{opacity:0.4;cursor:default;}
.st-pg span{font-size:13px;color:#666;}
.st-chart-wrap{position:relative;height:260px;width:100%;}
.st-tabs{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;position:sticky;top:0;z-index:5;background:#fafafa;padding:4px 0 8px;}
.st-tab{padding:8px 14px;border:1px solid #e0e0e0;background:#fff;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;color:#555;white-space:nowrap;}
.st-tab:hover{background:#f0f7ff;}
.st-tab.active{background:#2196F3;color:#fff;border-color:#2196F3;box-shadow:0 2px 6px rgba(33,150,243,.3);}
@media(max-width:600px){.st-grid{grid-template-columns:1fr;}.st-chart-wrap{height:200px;}.st-tab{flex:1 1 40%;text-align:center;font-size:13px;padding:8px 6px;}}
</style>
    <div class="module-header">
      <h2>Th&#7889;ng k&#234;</h2>
      <div class="module-actions" style="flex-wrap:wrap;gap:8px;">
        <select id="st-period" class="search-input" style="width:160px">
          <option value="today">H&#244;m nay</option>
          <option value="week">7 ng&#224;y qua</option>
          <option value="month" selected>Th&#225;ng n&#224;y</option>
          <option value="last_month">Th&#225;ng tr&#432;&#7899;c</option>
          <option value="year">N&#259;m nay</option>
          <option value="single">Ng&#224;y c&#7909; th&#7875;</option>
          <option value="custom">T&#249; ch&#7885;n ng&#224;y...</option>
          <option value="all">T&#7845;t c&#7843;</option>
        </select>
        <div id="st-single-wrap" class="st-custom">
          <input type="date" id="st-single" class="search-input" style="width:150px">
          <button id="st-apply-single" class="btn btn--primary" style="padding:5px 12px">Xem</button>
        </div>
        <div id="st-custom-wrap" class="st-custom">
          <input type="date" id="st-from" class="search-input" style="width:140px">
          <span>&#8212;</span>
          <input type="date" id="st-to" class="search-input" style="width:140px">
          <button id="st-apply" class="btn btn--primary" style="padding:5px 12px">Xem</button>
        </div>
        <button id="st-refresh" class="btn btn--secondary">L&#224;m m&#7899;i</button>
      </div>
    </div>
    <div id="st-content"><p style="padding:1rem;color:#888">&#272;ang t&#7843;i...</p></div>
  `;

  const periodEl   = container.querySelector('#st-period');
  const customWrap = container.querySelector('#st-custom-wrap');
  const singleWrap = container.querySelector('#st-single-wrap');
  const fromEl     = container.querySelector('#st-from');
  const toEl       = container.querySelector('#st-to');
  const singleEl   = container.querySelector('#st-single');

  const todayStr = new Date().toISOString().slice(0, 10);
  fromEl.value   = todayStr;
  toEl.value     = todayStr;
  singleEl.value = todayStr;

  let _lowStock      = [];
  let _stTab         = 'tong';
  let _curPage       = 1;
  let _chartInstance = null;
  let _techChartInstance = null;
  const PAGE_SIZE    = 10;

  periodEl.addEventListener('change', () => {
    const val = periodEl.value;
    customWrap.classList.toggle('show', val === 'custom');
    singleWrap.classList.toggle('show', val === 'single');
    if (val !== 'custom' && val !== 'single') loadStats();
  });
  container.querySelector('#st-apply').addEventListener('click', loadStats);
  container.querySelector('#st-apply-single').addEventListener('click', loadStats);
  singleEl.addEventListener('change', loadStats);
  container.querySelector('#st-refresh').addEventListener('click', loadStats);
  loadStats();

  // ─── helpers ────────────────────────────────────────────
  function getPeriodRange(period) {
    const now   = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    switch (period) {
      case 'today':
        return { from: today.getTime(), to: Date.now() };
      case 'week':
        return { from: today.getTime() - 6 * 86400000, to: Date.now() };
      case 'month':
        return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: Date.now() };
      case 'last_month': {
        const fm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const to = new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1;
        return { from: fm.getTime(), to };
      }
      case 'year':
        return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: Date.now() };
      case 'single': {
        const d = singleEl.value || todayStr;
        return {
          from: new Date(d + 'T00:00:00').getTime(),
          to:   new Date(d + 'T23:59:59').getTime()
        };
      }
      case 'custom': {
        const f = fromEl.value ? new Date(fromEl.value + 'T00:00:00').getTime() : 0;
        const t = toEl.value   ? new Date(toEl.value   + 'T23:59:59').getTime() : Date.now();
        return { from: f, to: t };
      }
      default:
        return { from: 0, to: Date.now() };
    }
  }

  function inRange(ts, from, to) {
    if (!ts) return false;
    return ts >= from && ts <= to;
  }
  function repMs(r) {
    // Tính tiền khi đơn ĐÃ XONG ("Hoàn thành" hoặc "Đã giao").
    // Ngày tính = ngày HOÀN THÀNH (ưu tiên), rồi ngày NHẬN. KHÔNG dùng ngày giao,
    // để việc bấm "Đã giao" trễ không làm lệch thống kê.
    if (!r) return 0;
    var st = r.status || '';
    if (st !== 'Hoàn thành' && st !== 'Đã giao') return 0;
    var ds = r.completedDate || r.receivedDate || '';
    if (ds) { var t = new Date(ds + 'T00:00:00').getTime(); if (!isNaN(t)) return t; }
    return (r.ts || r.createdAt) || 0;
  }
  // Bán hàng: tính tiền theo NGÀY BÁN (hoàn thành ngày nào tính ngày đó).
  function saleMs(sl) {
    if (sl && sl.date) { var t = new Date(sl.date + 'T00:00:00').getTime(); if (!isNaN(t)) return t; }
    return (sl.ts || sl.createdAt) || 0;
  }

  // ─── revenue chart ──────────────────────────────────────
  async function renderRevenueChart(repF, saleF, from, to, productByKey) {
    const canvas = container.querySelector('#st-chart');
    if (!canvas) return;
    try { await loadChartJs(); } catch (e) {
      canvas.parentElement.innerHTML = '<p style="color:#888;text-align:center;padding:20px">Kh&#244;ng t&#7843;i &#273;&#432;&#7907;c Chart.js</p>';
      return;
    }
    try { if (_chartInstance) { _chartInstance.destroy(); } } catch (_) {}
    _chartInstance = null;
    const _pbk = productByKey || {};
    const repProfitOf = r => (r.cost||0) - (r.partsCost||0) - (r.discount||0);
    const saleProfitOf = sl => { let cap=0; (sl.items||[]).forEach(it=>{ const prod=it.invkey?_pbk[it.invkey]:null; const cost=(it.cost!=null)?it.cost:((prod&&prod.cost!=null)?prod.cost:0); cap += (it.qty||it.quantity||1)*cost; }); return (sl.total||0) - cap; };

    const diffDays = Math.ceil((to - from) / 86400000);
    const labels = [], repData = [], saleData = [], buckets = [];
    const _ld = dt => { const y=dt.getFullYear(), m=String(dt.getMonth()+1).padStart(2,'0'), da=String(dt.getDate()).padStart(2,'0'); return `${y}-${m}-${da}`; };

    if (diffDays <= 1) {
      // Hourly
      const baseDay = new Date(from); baseDay.setHours(0,0,0,0);
      for (let h = 0; h < 24; h++) {
        labels.push(h + ':00');
        const hS = new Date(baseDay); hS.setHours(h,0,0,0);
        const hE = new Date(baseDay); hE.setHours(h,59,59,999);
        buckets.push({ type:'hour', date:_ld(baseDay), from:hS.getTime(), to:hE.getTime() });
        repData.push( repF.filter(r=>inRange(repMs(r), hS.getTime(), hE.getTime())).reduce((s,r)=>s+repProfitOf(r),0));
        saleData.push(saleF.filter(s=>inRange(saleMs(s), hS.getTime(), hE.getTime())).reduce((s,sl)=>s+saleProfitOf(sl),0));
      }
    } else if (diffDays <= 62) {
      // Daily
      const d0 = new Date(from); d0.setHours(0,0,0,0);
      for (let d = new Date(d0); d.getTime() <= to; d.setDate(d.getDate()+1)) {
        labels.push(d.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit'}));
        const dS = d.getTime(), dE = dS + 86399999;
        buckets.push({ type:'day', date:_ld(d), from:dS, to:dE });
        repData.push( repF.filter(r=>inRange(repMs(r),dS,dE)).reduce((s,r)=>s+repProfitOf(r),0));
        saleData.push(saleF.filter(s=>inRange(saleMs(s),dS,dE)).reduce((s,sl)=>s+saleProfitOf(sl),0));
      }
    } else {
      // Monthly
      const m0 = new Date(from); m0.setDate(1); m0.setHours(0,0,0,0);
      let cur = new Date(m0);
      while (cur.getTime() <= to) {
        labels.push((cur.getMonth()+1)+'/'+cur.getFullYear());
        const mS = cur.getTime();
        const nx = new Date(cur.getFullYear(), cur.getMonth()+1, 1);
        const mE = nx.getTime()-1;
        buckets.push({ type:'month', from:mS, to:mE });
        repData.push( repF.filter(r=>inRange(repMs(r),mS,mE)).reduce((s,r)=>s+repProfitOf(r),0));
        saleData.push(saleF.filter(s=>inRange(saleMs(s),mS,mE)).reduce((s,sl)=>s+saleProfitOf(sl),0));
        cur = nx;
      }
    }

    _chartInstance = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Sửa chữa', data: repData,  backgroundColor:'rgba(33,150,243,0.7)', borderColor:'#2196F3', borderWidth:1 },
          { label: 'Bán hàng',  data: saleData, backgroundColor:'rgba(76,175,80,0.7)',  borderColor:'#4CAF50', borderWidth:1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        onClick: (evt) => {
          if (!_chartInstance) return;
          const pts = _chartInstance.getElementsAtEventForMode(evt, 'index', { intersect:false }, true);
          if (!pts.length) return;
          const b = buckets[pts[0].index];
          if (!b) return;
          if (b.type === 'month') {
            periodEl.value = 'custom';
            customWrap.classList.add('show'); singleWrap.classList.remove('show');
            fromEl.value = _ld(new Date(b.from)); toEl.value = _ld(new Date(b.to));
          } else {
            periodEl.value = 'single';
            singleWrap.classList.add('show'); customWrap.classList.remove('show');
            singleEl.value = b.date || _ld(new Date(b.from));
          }
          loadStats();
        },
        onHover: (evt, els) => { if (evt.native && evt.native.target) evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
        plugins: {
          legend: { position: 'top' },
          tooltip: { callbacks: { label: ctx => ctx.dataset.label+': '+formatVND(ctx.parsed.y) } }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: v => v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(0)+'K':v }
          }
        }
      }
    });
  }

  // ─── biểu đồ lợi nhuận KTV theo 6 tháng ────────────────
  async function renderTechChart(repairs, users) {
    const canvas = container.querySelector('#st-tech-chart');
    if (!canvas) return;
    try { await loadChartJs(); } catch (e) { return; }
    try { if (_techChartInstance) _techChartInstance.destroy(); } catch (_) {}
    _techChartInstance = null;
    const noAcc = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toUpperCase().trim();
    const palette = ['#2196F3','#4CAF50','#FF9800','#9C27B0','#E91E63','#00BCD4','#795548','#607D8B'];
    const accts = (users||[]).map((u,i)=>({ key:u._key||u.username||u.name, label:(u.name||u.username||'').trim(), nName:noAcc(u.name), nUser:noAcc(u.username), color:palette[i%palette.length] })).filter(a=>a.label);
    const findKey = tn => { const n=noAcc(tn); if(!n) return null; const a=accts.find(x=>(x.nName&&x.nName===n)||(x.nUser&&x.nUser===n)); return a?a.key:null; };
    const now = new Date(); const labels = []; const mkeys = [];
    for (let i=5;i>=0;i--){ const d=new Date(now.getFullYear(), now.getMonth()-i, 1); labels.push((d.getMonth()+1)+'/'+d.getFullYear()); mkeys.push(d.getFullYear()+'-'+d.getMonth()); }
    const data = {}; accts.forEach(a=>{ data[a.key]=mkeys.map(()=>0); });
    repairs.forEach(r=>{
      if (r.deletedAt) return;
      const k = findKey(r.techName); if (!k || !data[k]) return;
      const ms = repMs(r); if (!ms) return; const d = new Date(ms);
      const idx = mkeys.indexOf(d.getFullYear()+'-'+d.getMonth()); if (idx<0) return;
      data[k][idx] += (r.cost||0) - (r.partsCost||0) - (r.discount||0);
    });
    const used = accts.filter(a => data[a.key].some(v=>v!==0));
    _techChartInstance = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels, datasets: used.map(t=>({ label:t.label, data:data[t.key], borderColor:t.color, backgroundColor:t.color, tension:.3, fill:false, pointRadius:3 })) },
      options: {
        responsive:true, maintainAspectRatio:false,
        plugins:{ legend:{position:'top'}, tooltip:{ callbacks:{ label: ctx => ctx.dataset.label+': '+formatVND(ctx.parsed.y) } } },
        scales:{ y:{ beginAtZero:true, ticks:{ callback: v => v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(0)+'K':v } } }
      }
    });
  }

  // ─── low-stock table ────────────────────────────────────
  function renderLowStockTable(page) {
    _curPage = page;
    const total      = _lowStock.length;
    const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
    const start      = (page - 1) * PAGE_SIZE;
    const slice      = _lowStock.slice(start, start + PAGE_SIZE);

    const rows = slice.map(p => {
      const cat = p.category || p.type || '—';
      const s   = p.stock || 0;
      const cls = s === 0 ? 'stock-zero' : 'stock-low';
      return `<tr>
        <td>${p.code||p.id||'—'}</td>
        <td>${p.name||'—'}</td>
        <td><span class="cat-badge">${cat}</span></td>
        <td class="${cls}">${s}</td>
      </tr>`;
    }).join('');

    const wrap = container.querySelector('#st-lowstock-wrap');
    if (!wrap) return;
    wrap.innerHTML = `
      <table class="st-tbl">
        <thead><tr>
          <th>M&#227; SP</th><th>T&#234;n s&#7843;n ph&#7849;m</th>
          <th>Danh m&#7909;c</th><th>T&#7891;n kho</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="st-pg">
        <button id="st-pg-prev" ${page<=1?'disabled':''}>&#8249; Tr&#432;&#7899;c</button>
        <span>Trang ${page} / ${totalPages} &nbsp;(${total} SP)</span>
        <button id="st-pg-next" ${page>=totalPages?'disabled':''}>Sau &#8250;</button>
      </div>`;
    wrap.querySelector('#st-pg-prev')?.addEventListener('click',()=>renderLowStockTable(_curPage-1));
    wrap.querySelector('#st-pg-next')?.addEventListener('click',()=>renderLowStockTable(_curPage+1));
  }

  // ─── main load ──────────────────────────────────────────
  async function loadStats() {
    const content = container.querySelector('#st-content');
    content.innerHTML = `<p style="padding:1rem;color:#888">&#272;ang t&#7843;i...</p>`;
    const period = periodEl.value;
    const { from, to } = getPeriodRange(period);

    try {
      const [repairs, sales, products, categories, users, expenses] = await Promise.all([
        getAll('repairs'), getAll('sales'), getAll('products'), getAll('categories'), getAll('users'), getAll('expenses')
      ]);

      // ── Chi phí hoạt động trong kỳ ──
      const expenseTotal = (expenses||[]).reduce((s,x)=>{
        if (x.deletedAt || !x.date) return s;
        const t = new Date(String(x.date)+'T00:00:00').getTime();
        if (isNaN(t) || !inRange(t, from, to)) return s;
        return s + (Number(x.amount)||0);
      }, 0);

      const repF  = repairs.filter(r => !r.deletedAt && inRange(repMs(r), from, to));
      const saleF = sales.filter(s   => !s.deletedAt && inRange(saleMs(s), from, to));

      // ── Repairs ──
      const repRevenue  = repF.reduce((s,r)=>s+(r.cost||0),0);
      const repCapital  = repF.reduce((s,r)=>s+(r.partsCost||0),0);
      const repDiscount = repF.reduce((s,r)=>s+(r.discount||0),0);
      const repDeposit  = repF.reduce((s,r)=>s+(r.deposit||0),0);
      const repProfit   = repRevenue - repCapital - repDiscount;
      const repDebt     = repF.filter(r => r.paymentStatus === 'debt').reduce((s,r) => s + Math.max(0, (r.cost||0) - (r.deposit||0) - (r.discount||0)), 0);

      // Đếm phiếu: sinh lời / lợi nhuận = 0 / phiếu bảo hành quay lại
      const repProfitOf = r => (r.cost||0) - (r.partsCost||0) - (r.discount||0);
      const repSucceed  = repF.filter(r => repProfitOf(r) > 0).length;
      const repReturn0  = repF.filter(r => repProfitOf(r) === 0).length;
      const _pdS = v => { if(!v) return null; const d=new Date(String(v).length<=10?String(v)+'T00:00:00':String(v)); return isNaN(d.getTime())?null:d; };
      const repWEndMs = r => { const dd=_pdS(r.deliveredDate); const wm=Number(r.warrantyMonths)||0; if(!dd||wm<=0) return 0; const x=new Date(dd.getTime()); x.setMonth(x.getMonth()+wm); return x.getTime(); };
      const bySerial = {};
      repairs.forEach(r => { if(r.deletedAt) return; const s=(r.serial||'').trim(); if(!s) return; (bySerial[s]=bySerial[s]||[]).push(r); });
      const repWarrantyReturn = repF.filter(r => {
        const s=(r.serial||'').trim(); if(!s) return false;
        const rc=_pdS(r.receivedDate); if(!rc) return false; const rcMs=rc.getTime();
        return (bySerial[s]||[]).some(p => {
          if(p===r) return false;
          if(repProfitOf(p) === 0) return false;   // phiếu LN=0 không phát sinh nghĩa vụ bảo hành
          const prc=_pdS(p.receivedDate); if(!prc) return false;
          return prc.getTime() < rcMs && repWEndMs(p) >= rcMs;
        });
      }).length;

      // ── Thống kê kỹ thuật viên: khớp theo TÀI KHOẢN (tên + tên đăng nhập), GIỐNG "Lợi nhuận của tôi" ──
      const _noAcc = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toUpperCase().trim();
      const _accts = (users||[]).map(u=>({ key:u._key||u.username||u.name, label:(u.name||u.username||'').trim(), nName:_noAcc(u.name), nUser:_noAcc(u.username) })).filter(a=>a.label);
      const _findAcct = tn => { const n=_noAcc(tn); if(!n) return null; return _accts.find(a=> (a.nName&&a.nName===n) || (a.nUser&&a.nUser===n)) || null; };
      const techMap = {};
      _accts.forEach(a=>{ techMap[a.key] = {name:a.label, tickets:0, done:0, revenue:0, capital:0, profit:0}; });
      repF.forEach(r=>{
        const a = _findAcct(r.techName);
        if(!a) return;                       // phiếu chưa ghi tên KTV / tên không khớp tài khoản nào
        const g = techMap[a.key];
        g.tickets++;
        const stt = r.status||'';
        if (stt === 'Hoàn thành' || stt === 'Đã giao') g.done++;
        g.revenue += (r.cost||0);
        g.capital += (r.partsCost||0);
        g.profit  += repProfitOf(r);
      });
      const techArr = Object.values(techMap).filter(t=>t.tickets>0).sort((a,b)=> b.profit - a.profit);

      const statusMap = {};
      repF.forEach(r=>{ const k=r.status||'Tiếp nhận'; statusMap[k]=(statusMap[k]||0)+1; });

      // ── Sales ──
      // Đơn bán lưu sản phẩm theo 'invkey' (= _key của product) → map theo _key
      const productByKey = {};
      products.forEach(p=>{ productByKey[p._key] = p; });

      // ── Giá vốn theo sản phẩm (gồm bán ngoài kho): dựng danh sách dòng bán ──
      // Tách "model" (phần đầu tên) và "cấu hình" (phần spec trong tên).
      const _splitModel = (name)=>{
        const s = String(name||'').trim();
        const m = s.match(/(\bi[3-9]\b|\bi1[0-9]\b|ryzen|\br[3-9]\b|ultra\s?[3-9]|\bm[1-4]\b|celeron|pentium|\d{1,2}\s?gb\b|\d{3,4}\s?gb\b|\d(?:\.\d)?\s?tb\b)/i);
        if (m && m.index > 2) return { base: s.slice(0, m.index).replace(/[-–,\s]+$/,'').trim(), cfg: s.slice(m.index).trim() };
        return { base: s, cfg: '' };
      };
      const pcLines = [];
      sales.forEach(sl=>{
        if (sl.deletedAt) return;
        const ms = saleMs(sl); const d = new Date(ms);
        const yr = d.getFullYear(), mo = d.getMonth()+1;
        const its = sl.items || [];
        let sub = 0; its.forEach(it=>{ sub += Math.max(0,(it.qty||it.quantity||1)*(it.price||0)-(it.discount||0)); });
        const factor = sub>0 ? ((Number(sl.total)||0)/sub) : 0;
        its.forEach(it=>{
          const nm = (it.name||'—').trim();
          const qty = it.qty||it.quantity||1;
          const prod = it.invkey ? productByKey[it.invkey] : null;
          const unitCost = (it.cost!=null) ? it.cost : ((prod&&prod.cost!=null)?prod.cost:0);
          const gross = qty*(it.price||0);
          const net = Math.max(0, gross-(it.discount||0))*factor;
          const sp = _splitModel(nm);
          pcLines.push({ ms, yr, mo, name:nm, base:(sp.base||nm), cfg:sp.cfg, qty, unitCost, unitPrice:(it.price||0), totCost:qty*unitCost, net, profit:net-qty*unitCost, ext:!it.invkey });
        });
      });

      const saleRevenue = saleF.reduce((s,sl)=>s+(sl.total||0),0);
      // Chỉ đơn "Chờ TT" (pending) mới tính công nợ; đơn "Hoàn thành" coi như đã thu đủ
      const saleDebt    = saleF
        .filter(sl => (sl.status || 'done') === 'pending')
        .reduce((s,sl)=> s + Math.max(0, (sl.total||0) - (sl.paid||0)), 0);
      const salePaid    = saleRevenue - saleDebt;

      let saleCapital = 0;
      for (const sl of saleF) {
        for (const it of (sl.items||[])) {
          const prod = it.invkey ? productByKey[it.invkey] : null;
          const cost = (it.cost != null) ? it.cost : ((prod && prod.cost != null) ? prod.cost : 0);
          saleCapital += (it.qty || it.quantity || 1) * cost;
        }
      }
      const saleProfit = saleRevenue - saleCapital;

      // ── Trả góp (payMethod != cash) ──
      const _isInstl   = s => s.payMethod && s.payMethod !== 'cash';
      const instlF     = saleF.filter(_isInstl);
      const instlCount = instlF.length;
      const instlAmt   = instlF.reduce((a,x)=>a+(x.total||0),0);

      // ── Inventory ──
      _lowStock = products
        .filter(p=>(p.stock??0)<=3 && !p.deletedAt)
        .sort((a,b)=>{
          const ca=(a.category||a.type||'').toLowerCase();
          const cb=(b.category||b.type||'').toLowerCase();
          if(ca!==cb) return ca.localeCompare(cb,'vi');
          return (a.name||'').localeCompare(b.name||'','vi');
        });
      _curPage = 1;

      const totalStock = products
        .filter(p=>!p.deletedAt)
        .reduce((s,p)=>s+(p.stock||0)*(p.cost||0),0);

      // ── Hàng còn tồn — phân loại theo danh mục gốc ──
      const catMap = {}; categories.forEach(c=>{ catMap[c._key]=c; });
      const rootCatName = (key)=>{
        let c = catMap[key]; if(!c) return 'Chưa phân loại';
        let g=0; while(c && c.parentKey && catMap[c.parentKey] && g<20){ c=catMap[c.parentKey]; g++; }
        return (c && c.name) ? c.name : 'Chưa phân loại';
      };

      // ── Bán hàng: tách LAPTOP riêng, phần còn lại "Khác" ──
      const isLaptopCat = (key)=> /laptop/i.test(rootCatName(key));
      // Lợi nhuận = Giá bán − (Giá vốn + Giảm giá).  gross=giá bán, disc=giảm giá (đã gồm giảm thêm cấp đơn)
      let lapRev=0, lapCap=0, lapQty=0, othRev=0, othCap=0, othQty=0;
      let lapGross=0, lapDisc=0, othGross=0, othDisc=0;
      for (const sl of saleF) {
        const its = sl.items || [];
        let sub = 0;
        its.forEach(it => { sub += Math.max(0, (it.qty||it.quantity||1)*(it.price||0) - (it.discount||0)); });
        const factor = sub > 0 ? ((Number(sl.total)||0) / sub) : 0;   // phân bổ "Giảm thêm" cấp đơn
        for (const it of its) {
          const prod = it.invkey ? productByKey[it.invkey] : null;
          const cost = (it.cost != null) ? it.cost : ((prod && prod.cost != null) ? prod.cost : 0);
          const qty  = (it.qty || it.quantity || 1);
          const gross = qty*(it.price||0);
          const net   = Math.max(0, qty*(it.price||0) - (it.discount||0)) * factor;
          const disc  = gross - net;
          const cap   = qty*cost;
          if (prod && isLaptopCat(prod.categoryKey)) { lapRev+=net; lapCap+=cap; lapQty+=qty; lapGross+=gross; lapDisc+=disc; }
          else { othRev+=net; othCap+=cap; othQty+=qty; othGross+=gross; othDisc+=disc; }
        }
      }
      const saleGross    = lapGross + othGross;   // tổng giá bán (trước giảm)
      const saleDiscount = lapDisc  + othDisc;    // tổng giảm giá (gồm giảm thêm)
      const inStock = products.filter(p=>!p.deletedAt && (p.stock||0)>0);
      const invItems = inStock.length;
      const invQty = inStock.reduce((s,p)=>s+(p.stock||0),0);
      const invVon = inStock.reduce((s,p)=>s+(p.stock||0)*(p.cost||0),0);
      const invBan = inStock.reduce((s,p)=>s+(p.stock||0)*(p.price||0),0);
      const invGroups = {};
      inStock.forEach(p=>{
        const g = rootCatName(p.categoryKey);
        if(!invGroups[g]) invGroups[g]={items:0,qty:0,von:0,ban:0,list:[]};
        const st=p.stock||0;
        invGroups[g].items++; invGroups[g].qty+=st;
        invGroups[g].von+=st*(p.cost||0); invGroups[g].ban+=st*(p.price||0);
        invGroups[g].list.push(p);
      });
      const invGKeys = Object.keys(invGroups).sort((a,b)=>invGroups[b].von-invGroups[a].von);
      const invCatRows = invGKeys.map(g=>`<tr>
          <td>${g}</td>
          <td style="text-align:center">${invGroups[g].items}</td>
          <td style="text-align:center">${invGroups[g].qty}</td>
          <td style="text-align:right">${formatVND(invGroups[g].von)}</td>
          <td style="text-align:right">${formatVND(invGroups[g].ban)}</td>
        </tr>`).join('') +
        `<tr style="font-weight:700;border-top:2px solid #bbb;background:#fafafa">
          <td>T&#7892;NG</td><td style="text-align:center">${invItems}</td><td style="text-align:center">${invQty}</td>
          <td style="text-align:right">${formatVND(invVon)}</td><td style="text-align:right">${formatVND(invBan)}</td>
        </tr>`;
      const invDetail = invGKeys.map(g=>{
        const prows = invGroups[g].list.slice().sort((a,b)=>(a.name||'').localeCompare(b.name||'','vi'))
          .map(p=>`<tr><td>${p.id||'&mdash;'}</td><td>${p.name||'&mdash;'}</td><td style="text-align:center">${p.stock||0}</td><td style="text-align:right">${formatVND((p.stock||0)*(p.cost||0))}</td><td style="text-align:right">${formatVND(p.price||0)}</td></tr>`).join('');
        return `<details style="margin:4px 0;border:1px solid #eee;border-radius:6px;padding:4px 8px">
          <summary style="cursor:pointer;font-weight:600">${g} &middot; ${invGroups[g].items} m&#7863;t h&#224;ng &middot; ${invGroups[g].qty} c&#225;i &middot; v&#7889;n ${formatVND(invGroups[g].von)}</summary>
          <table class="st-tbl" style="margin-top:6px"><thead><tr><th>M&#227;</th><th>T&#234;n</th><th>T&#7891;n</th><th>V&#7889;n</th><th>&#272;&#417;n gi&#225; b&#225;n</th></tr></thead><tbody>${prows}</tbody></table>
        </details>`;
      }).join('');

      const techRows = techArr.length ? (techArr.map((t,i)=>{
          const rk = i===0?'🥇':i===1?'🥈':i===2?'🥉':String(i+1);
          return `<tr>
            <td><b>${rk} ${t.name}</b></td>
            <td style="text-align:center">${t.tickets}</td>
            <td style="text-align:center;font-weight:600;color:#2196F3">${t.done}</td>
            <td style="text-align:right">${formatVND(t.revenue)}</td>
            <td style="text-align:right">${formatVND(t.capital)}</td>
            <td style="text-align:right;font-weight:700;color:${t.profit>=0?'#4CAF50':'#f44336'}">${formatVND(t.profit)}</td>
          </tr>`;
        }).join('') + `<tr style="font-weight:700;border-top:2px solid #bbb;background:#fafafa">
            <td>TỔNG</td>
            <td style="text-align:center">${techArr.reduce((s,t)=>s+t.tickets,0)}</td>
            <td style="text-align:center">${techArr.reduce((s,t)=>s+t.done,0)}</td>
            <td style="text-align:right">${formatVND(techArr.reduce((s,t)=>s+t.revenue,0))}</td>
            <td style="text-align:right">${formatVND(techArr.reduce((s,t)=>s+t.capital,0))}</td>
            <td style="text-align:right">${formatVND(techArr.reduce((s,t)=>s+t.profit,0))}</td>
          </tr>`)
        : '<tr><td colspan="6" style="text-align:center;color:#888;padding:12px">Không có dữ liệu</td></tr>';

      let lbl = periodEl.options[periodEl.selectedIndex]?.text || '';
      if (period==='single' && singleEl.value)
        lbl = new Date(singleEl.value+'T00:00:00').toLocaleDateString('vi-VN');

      const _isCT = (function(){ try { return (JSON.parse(sessionStorage.getItem('laptop24h_user')||'{}').branch||'') === 'cantho'; } catch(e){ return false; } })();
      content.innerHTML = `
        <div class="st-grid">

          <div class="st-tabs" id="st-tabs">
            <button class="st-tab" data-tab="tong">&#128200; T&#7893;ng quan</button>
            <button class="st-tab" data-tab="sua">&#128295; S&#7917;a ch&#7919;a</button>
            <button class="st-tab" data-tab="ban">&#128187; B&#225;n h&#224;ng</button>
            <button class="st-tab" data-tab="kho">&#128230; Kho h&#224;ng</button>
            <button class="st-tab" data-tab="von">&#128178; Gi&#225; v&#7889;n SP</button>
          </div>

          <!-- BIEU DO -->
          <div class="st-panel st-full" data-group="tong">
            <h3>&#128200; Bi&#7875;u &#273;&#7891; l&#7907;i nhu&#7853;n &mdash; ${lbl} <span style="font-weight:400;font-size:11px;color:#888">(b&#7845;m v&#224;o c&#7897;t &#273;&#7875; xem chi ti&#7871;t ng&#224;y &#273;&#243;)</span></h3>
            <div class="st-chart-wrap"><canvas id="st-chart"></canvas></div>
          </div>

          <!-- TONG LOI NHUAN (moi chi nhanh) -->
          <div class="st-panel st-full" data-group="tong" style="background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:1px solid #bbf7d0">
            <h3>&#128176; T&#7893;ng l&#7907;i nhu&#7853;n &mdash; ${lbl}</h3>
            <div class="st-row"><span class="st-label">&bull; L&#7907;i nhu&#7853;n s&#7917;a ch&#7919;a</span><span class="st-val ${repProfit>=0?'green':'red'}">${formatVND(repProfit)}</span></div>
            <div class="st-row"><span class="st-label">&bull; L&#7907;i nhu&#7853;n b&#225;n h&#224;ng</span><span class="st-val ${saleProfit>=0?'green':'red'}">${formatVND(saleProfit)}</span></div>
            <div class="st-row" style="border-top:1px dashed #cbd5e1;margin-top:4px;padding-top:8px">
              <span class="st-label" style="font-weight:600">L&#7907;i nhu&#7853;n g&#7897;p (S&#7917;a + B&#225;n)</span>
              <span class="st-val ${(repProfit+saleProfit)>=0?'green':'red'}" style="font-size:15px">${formatVND(repProfit+saleProfit)}</span>
            </div>
            <div class="st-row"><span class="st-label">&bull; Chi ph&#237; ho&#7841;t &#273;&#7897;ng</span><span class="st-val red">-${formatVND(expenseTotal)}</span></div>
            <div class="st-row" style="padding-top:8px;border-top:2px solid #86efac;margin-top:4px">
              <span class="st-label" style="font-weight:700;font-size:15px">L&#7907;i nhu&#7853;n cu&#7889;i c&#249;ng</span>
              <span class="st-val ${(repProfit+saleProfit-expenseTotal)>=0?'green':'red'}" style="font-size:22px;font-weight:800">${formatVND(repProfit+saleProfit-expenseTotal)}</span>
            </div>
          </div>

          <!-- SUA CHUA -->
          <div class="st-panel" data-group="sua">
            <h3 class="rep-hdr">&#128295; S&#7917;a ch&#7919;a &mdash; ${lbl}</h3>
            <div class="st-row"><span class="st-label">Doanh thu</span><span class="st-val blue">${formatVND(repRevenue)}</span></div>
            <div class="st-row"><span class="st-label">V&#7889;n linh ki&#7879;n</span><span class="st-val">${formatVND(repCapital)}</span></div>
            <div class="st-row" style="border-top:2px solid #e3f2fd;margin-top:4px;padding-top:8px;">
              <span class="st-label" style="font-weight:600">L&#7907;i nhu&#7853;n</span>
              <span class="st-val ${repProfit>=0?'green':'red'}" style="font-size:15px">${formatVND(repProfit)}</span>
            </div>
            <div class="st-row"><span class="st-label">C&#242;n n&#7907;</span><span class="st-val ${repDebt>0?'red':''}">${formatVND(Math.max(0,repDebt))}</span></div>
            <div class="st-row"><span class="st-label">S&#7889; phi&#7871;u</span><span class="st-val">${repF.length}</span></div>
            <div class="st-row"><span class="st-label">&#10004; Th&#224;nh c&#244;ng (sinh l&#7901;i)</span><span class="st-val green">${repSucceed}</span></div>
            <div class="st-row"><span class="st-label">&#8617; S&#7889; m&#225;y tr&#7843; (LN=0)</span><span class="st-val">${repReturn0}</span></div>
            <div class="st-row"><span class="st-label">&#128737;&#65039; S&#7889; phi&#7871;u b&#7843;o h&#224;nh (quay l&#7841;i)</span><span class="st-val ${repWarrantyReturn>0?'red':''}">${repWarrantyReturn}</span></div>
            ${Object.keys(statusMap).length>0?`
            <div style="margin-top:10px;padding-top:8px;border-top:1px dashed #ddd;">
              ${Object.entries(statusMap).map(([k,v])=>`<div class="st-row"><span class="st-label" style="font-size:12px">${k}</span><span style="font-size:12px;font-weight:600">${v}</span></div>`).join('')}
            </div>`:''}
          </div>

          <!-- BAN HANG -->
          <div class="st-panel" data-group="ban">
            <h3 class="sale-hdr">&#128187; B&#225;n h&#224;ng &mdash; ${lbl}</h3>
            <div class="st-row"><span class="st-label">Doanh thu (gi&#225; b&#225;n)</span><span class="st-val blue">${formatVND(saleGross)}</span></div>
            <div class="st-row"><span class="st-label">Gi&#225; v&#7889;n h&#224;ng b&#225;n</span><span class="st-val">${formatVND(saleCapital)}</span></div>
            <div class="st-row"><span class="st-label">Gi&#7843;m gi&#225;</span><span class="st-val red">-${formatVND(saleDiscount)}</span></div>
            <div class="st-row" style="border-top:2px solid #e8f5e9;margin-top:4px;padding-top:8px;">
              <span class="st-label" style="font-weight:600">L&#7907;i nhu&#7853;n</span>
              <span class="st-val ${saleProfit>=0?'green':'red'}" style="font-size:15px">${formatVND(saleProfit)}</span>
            </div>
            <div class="st-row"><span class="st-label">&#272;&#227; thu</span><span class="st-val green">${formatVND(salePaid)}</span></div>
            <div class="st-row"><span class="st-label">C&#242;n n&#7907;</span><span class="st-val ${saleDebt>0?'red':''}">${formatVND(Math.max(0,saleDebt))}</span></div>
            <div class="st-row"><span class="st-label">S&#7889; &#273;&#417;n h&#224;ng</span><span class="st-val">${saleF.length}</span></div>
            <div class="st-row" style="border-top:1px dashed #ddd;margin-top:4px;padding-top:8px"><span class="st-label">&#128197; S&#7889; phi&#7871;u tr&#7843; g&#243;p</span><span class="st-val">${instlCount}</span></div>
            <div class="st-row"><span class="st-label">&#128197; Ti&#7873;n kh&#225;ch tr&#7843; g&#243;p</span><span class="st-val blue">${formatVND(instlAmt)}</span></div>
            <div style="margin-top:10px;padding-top:8px;border-top:1px dashed #ddd">
              <div style="font-weight:700;font-size:12px;color:#555;margin-bottom:5px">Ph&#226;n lo&#7841;i s&#7843;n ph&#7849;m</div>
              <table class="st-tbl" style="margin-top:0">
                <thead><tr><th>Lo&#7841;i</th><th style="text-align:right">Gi&#225; b&#225;n</th><th style="text-align:right">Gi&#225; v&#7889;n</th><th style="text-align:right">Gi&#7843;m gi&#225;</th><th style="text-align:right">L&#7907;i nhu&#7853;n</th><th style="text-align:center">SL</th></tr></thead>
                <tbody>
                  <tr><td>&#128187; Laptop</td><td style="text-align:right">${formatVND(lapGross)}</td><td style="text-align:right">${formatVND(lapCap)}</td><td style="text-align:right;color:#e53935">-${formatVND(lapDisc)}</td><td style="text-align:right;color:#4CAF50;font-weight:600">${formatVND(lapGross-lapCap-lapDisc)}</td><td style="text-align:center">${lapQty}</td></tr>
                  <tr><td>&#128230; Kh&#225;c</td><td style="text-align:right">${formatVND(othGross)}</td><td style="text-align:right">${formatVND(othCap)}</td><td style="text-align:right;color:#e53935">-${formatVND(othDisc)}</td><td style="text-align:right;color:#4CAF50;font-weight:600">${formatVND(othGross-othCap-othDisc)}</td><td style="text-align:center">${othQty}</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- KY THUAT VIEN (ẩn ở Cần Thơ) -->
          ${_isCT ? '' : `
          <div class="st-panel st-full" data-group="sua">
            <h3>&#128104;&#8205;&#128295; Th&#7889;ng k&#234; k&#7929; thu&#7853;t vi&#234;n &mdash; ${lbl}</h3>
            <div style="font-size:12px;color:#888;margin:-4px 0 6px">Bi&#7875;u &#273;&#7891; l&#7907;i nhu&#7853;n 6 th&#225;ng g&#7847;n nh&#7845;t</div>
            <div class="st-chart-wrap"><canvas id="st-tech-chart"></canvas></div>
            <table class="st-tbl" style="margin-top:14px">
              <thead><tr>
                <th>K&#7929; thu&#7853;t vi&#234;n</th>
                <th style="text-align:center">S&#7889; phi&#7871;u</th>
                <th style="text-align:center">Ho&#224;n th&#224;nh</th>
                <th style="text-align:right">Doanh thu</th>
                <th style="text-align:right">V&#7889;n LK</th>
                <th style="text-align:right">L&#7907;i nhu&#7853;n</th>
              </tr></thead>
              <tbody>${techRows}</tbody>
            </table>
          </div>`}

          <!-- KHO HANG -->
          <div class="st-panel st-full" data-group="kho">
            <h3>&#128230; Kho h&#224;ng &mdash; H&#224;ng s&#7855;p h&#7871;t (&#8804;3)</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
              <div class="st-row"><span class="st-label">S&#7889; s&#7843;n ph&#7849;m s&#7855;p h&#7871;t</span><span class="st-val ${_lowStock.length>0?'red':'green'}">${_lowStock.length} s&#7843;n ph&#7849;m</span></div>
              <div class="st-row"><span class="st-label">Gi&#225; tr&#7883; kho (v&#7889;n)</span><span class="st-val">${formatVND(totalStock)}</span></div>
            </div>
            <div id="st-lowstock-wrap"></div>
          </div>

          <!-- HANG CON TON THEO DANH MUC -->
          <div class="st-panel st-full" data-group="kho">
            <h3>&#128230; H&#224;ng c&#242;n t&#7891;n &mdash; ph&#226;n lo&#7841;i theo danh m&#7909;c</h3>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px;">
              <div class="st-row"><span class="st-label">M&#7863;t h&#224;ng c&#242;n t&#7891;n</span><span class="st-val">${invItems}</span></div>
              <div class="st-row"><span class="st-label">T&#7893;ng s&#7889; l&#432;&#7907;ng</span><span class="st-val">${invQty}</span></div>
              <div class="st-row"><span class="st-label">Gi&#225; tr&#7883; v&#7889;n</span><span class="st-val">${formatVND(invVon)}</span></div>
              <div class="st-row"><span class="st-label">Gi&#225; tr&#7883; b&#225;n</span><span class="st-val blue">${formatVND(invBan)}</span></div>
            </div>
            <table class="st-tbl">
              <thead><tr><th>Danh m&#7909;c</th><th>M&#7863;t h&#224;ng</th><th>SL t&#7891;n</th><th>Gi&#225; tr&#7883; v&#7889;n</th><th>Gi&#225; tr&#7883; b&#225;n</th></tr></thead>
              <tbody>${invCatRows}</tbody>
            </table>
            <div style="margin-top:12px;font-weight:600;color:#555">Chi ti&#7871;t theo danh m&#7909;c (b&#7845;m &#273;&#7875; m&#7903;):</div>
            ${invDetail || '<p style="color:#888;padding:6px 0">Kh&#244;ng c&#243; h&#224;ng t&#7891;n.</p>'}
          </div>

          <!-- GIA VON THEO SAN PHAM -->
          <div class="st-panel st-full" data-group="von">
            <h3>&#128178; Gi&#225; v&#7889;n theo s&#7843;n ph&#7849;m <span style="font-weight:400;font-size:11px;color:#888">(g&#7891;m h&#224;ng b&#225;n ngo&#224;i kho &middot; th&#7889;ng k&#234; theo th&#225;ng / n&#259;m)</span></h3>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 10px">
              <select id="pc-year" class="search-input" style="width:110px"></select>
              <select id="pc-month" class="search-input" style="width:130px">
                <option value="0">C&#7843; n&#259;m</option>
                <option value="1">Th&#225;ng 1</option><option value="2">Th&#225;ng 2</option><option value="3">Th&#225;ng 3</option>
                <option value="4">Th&#225;ng 4</option><option value="5">Th&#225;ng 5</option><option value="6">Th&#225;ng 6</option>
                <option value="7">Th&#225;ng 7</option><option value="8">Th&#225;ng 8</option><option value="9">Th&#225;ng 9</option>
                <option value="10">Th&#225;ng 10</option><option value="11">Th&#225;ng 11</option><option value="12">Th&#225;ng 12</option>
              </select>
              <select id="pc-model" class="search-input" style="width:220px"></select>
              <select id="pc-cfg" class="search-input" style="width:220px"></select>
              <input id="pc-search" class="search-input" placeholder="T&#236;m s&#7843;n ph&#7849;m..." style="width:180px">
            </div>
            <div id="pc-summary"></div>
            <div id="pc-chart-hint" style="display:none;font-size:12px;color:#888;margin:2px 0 4px">Bi&#7875;u &#273;&#7891; gi&#225; v&#7889;n theo t&#7915;ng th&#7901;i &#273;i&#7875;m b&#225;n &mdash; m&#7895;i &#273;i&#7875;m l&#224; 1 phi&#7871;u b&#225;n.</div>
            <div class="st-chart-wrap" id="pc-chart-wrap" style="display:none"><canvas id="pc-chart"></canvas></div>
            <div id="pc-body"></div>
          </div>

          <div class="st-panel st-full" data-group="sua">
            <h3>📋 Lịch sử tạo / cập nhật phiếu sửa</h3>
            <div id="rh-period" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 2px">
              <button class="btn btn--primary rh-p" data-p="today">Hôm nay</button>
              <button class="btn btn--secondary rh-p" data-p="week">Tuần này</button>
              <button class="btn btn--secondary rh-p" data-p="month">Tháng này</button>
              <button class="btn btn--secondary rh-p" data-p="year">Năm nay</button>
            </div>
            <div id="rh-body"></div>
          </div>

        </div>`;

      let _rhPeriod = 'today';
      function rhRange(p){ const n=new Date(),y=n.getFullYear(),m=n.getMonth(),d=n.getDate(); let from; const to=Date.now(); if(p==='today')from=new Date(y,m,d).getTime(); else if(p==='week'){const dow=(n.getDay()+6)%7;from=new Date(y,m,d-dow).getTime();} else if(p==='month')from=new Date(y,m,1).getTime(); else from=new Date(y,0,1).getTime(); return {from,to}; }
      function renderRepairHistory(){
        const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const {from,to}=rhRange(_rhPeriod);
        const list=repairs.filter(x=>!x.deletedAt).map(x=>{const upd=x.updatedAt||0,crt=x.createdAt||x.ts||0;return {x,t:Math.max(upd,crt),isNew:!(upd>crt)};}).filter(o=>o.t>=from&&o.t<=to).sort((a,b)=>b.t-a.t);
        const body=content.querySelector('#rh-body'); if(!body)return;
        if(!list.length){ body.innerHTML='<p style="color:#888;padding:10px">Không có phiếu nào trong kỳ này.</p>'; return; }
        const fmt=ms=>{const d=new Date(ms),p=n=>String(n).padStart(2,'0');return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+' '+p(d.getHours())+':'+p(d.getMinutes());};
        const nNew=list.filter(o=>o.isNew).length, nUpd=list.length-nNew;
        const tr=v=>{v=String(v==null?'':v);return v.length>18?v.slice(0,18)+'…':(v||'∅');};
        const lastH=r=>Array.isArray(r.history)&&r.history.length?r.history[r.history.length-1]:null;
        const whoOf=o=>{const r=o.x;if(o.isNew)return esc(r.createdBy||'');const h=lastH(r);return esc(r.updatedBy||(h&&h.by)||'');};
        const chOf=o=>{const r=o.x;if(o.isNew)return '🆕 <b>Tạo mới</b>';const h=lastH(r);if(!h||!h.ch||!h.ch.length)return '✏️ Cập nhật';return '✏️ '+h.ch.map(c=>'<b>'+esc(c.f)+'</b>: '+esc(tr(c.from))+' → '+esc(tr(c.to))).join(' · ');};
        body.innerHTML='<div style="margin:2px 0 6px;color:#555;font-weight:600">'+list.length+' phiếu · 🆕 '+nNew+' tạo mới · ✏️ '+nUpd+' cập nhật</div><div style="overflow-x:auto"><table class="st-tbl"><thead><tr><th>Thời gian</th><th>Người</th><th>Loại / Nội dung thay đổi</th><th>Khách hàng</th><th>Thiết bị</th><th>Trạng thái</th></tr></thead><tbody>'+list.slice(0,300).map(o=>{const r=o.x;return '<tr><td style="white-space:nowrap">'+fmt(o.t)+'</td><td style="white-space:nowrap">'+whoOf(o)+'</td><td>'+chOf(o)+'</td><td>'+esc(r.customerName)+'</td><td>'+esc(r.device)+'</td><td>'+esc(r.status)+'</td></tr>';}).join('')+'</tbody></table></div>'+(list.length>300?'<p style="color:#888;padding:6px">Hiển thị 300 phiếu mới nhất.</p>':'');
      }
      content.querySelectorAll('.rh-p').forEach(b=>b.addEventListener('click',()=>{ _rhPeriod=b.dataset.p; content.querySelectorAll('.rh-p').forEach(x=>{x.className='btn btn--secondary rh-p';}); b.className='btn btn--primary rh-p'; renderRepairHistory(); }));
      renderRepairHistory();

      // ── Giá vốn theo sản phẩm: wiring ──
      (function initProductCost(){
        const yEl = content.querySelector('#pc-year');
        const mEl = content.querySelector('#pc-month');
        const modEl = content.querySelector('#pc-model');
        const cfgEl = content.querySelector('#pc-cfg');
        const qEl = content.querySelector('#pc-search');
        const sumEl = content.querySelector('#pc-summary');
        const bodyEl = content.querySelector('#pc-body');
        const chartWrap = content.querySelector('#pc-chart-wrap');
        const chartHint = content.querySelector('#pc-chart-hint');
        if (!yEl || !bodyEl) return;
        const esc = s => String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

        // CHỈ thống kê sản phẩm CÓ VỐN (> 0). Sản phẩm chưa có vốn bỏ qua.
        const lines = pcLines.filter(l => l.unitCost > 0);

        let _pcChart = null;

        // Năm có dữ liệu (mới → cũ) + "Tất cả"
        const years = Array.from(new Set(lines.map(l=>l.yr))).filter(y=>y>2000).sort((a,b)=>b-a);
        yEl.innerHTML = '<option value="0">Tất cả năm</option>' + years.map(y=>`<option value="${y}">Năm ${y}</option>`).join('');
        yEl.value = '0';
        mEl.value = '0';

        // Danh sách model (chỉ model có vốn)
        const modelProfit = {};
        lines.forEach(l=>{ modelProfit[l.base] = (modelProfit[l.base]||0) + l.profit; });
        const models = Object.keys(modelProfit).sort((a,b)=> (a||'').localeCompare(b||'','vi'));
        modEl.innerHTML = '<option value="">— Tất cả model —</option>' + models.map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join('');

        function fillCfg(){
          const model = modEl.value;
          if (!model) { cfgEl.innerHTML = '<option value="">Tất cả cấu hình</option>'; cfgEl.disabled = true; return; }
          cfgEl.disabled = false;
          const cfgs = Array.from(new Set(lines.filter(l=>l.base===model).map(l=>l.name))).sort((a,b)=>a.localeCompare(b,'vi'));
          cfgEl.innerHTML = '<option value="">Tất cả cấu hình</option>' + cfgs.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
        }

        async function drawChart(points, title){
          if (!chartWrap) return;
          try { await loadChartJs(); } catch(e){ chartWrap.style.display='none'; return; }
          const canvas = content.querySelector('#pc-chart'); if (!canvas) return;
          try { if (_pcChart) _pcChart.destroy(); } catch(_){}
          _pcChart = null;
          const fmtD = ms => { const d=new Date(ms),p=n=>String(n).padStart(2,'0'); return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear(); };
          const fmtShort = v => { if(v>=1e6){ const m=v/1e6; return (Number.isInteger(m)?String(m):m.toFixed(1))+'tr'; } return v>=1e3?(v/1e3).toFixed(0)+'K':String(v||0); };
          const labels = points.map(p=>fmtD(p.ms));
          // Plugin: ghi số ngay tại mỗi mốc (giá vốn phía trên, giá bán phía dưới)
          const dataLabelPlugin = {
            id:'pcDataLabels',
            afterDatasetsDraw(chart){
              const ctx = chart.ctx;
              ctx.save();
              ctx.font = '700 11px system-ui, Arial, sans-serif';
              ctx.textAlign = 'center';
              chart.data.datasets.forEach((ds,di)=>{
                const meta = chart.getDatasetMeta(di);
                if (meta.hidden) return;
                // Giá bán (di=1) ghi phía TRÊN điểm, giá vốn (di=0) ghi phía DƯỚI điểm
                // → hai nhãn tách ra hai hướng, không chồng lên nhau dù giá gần nhau.
                const above = di===1;
                ctx.fillStyle = ds.borderColor || '#333';
                meta.data.forEach((pt,i)=>{
                  const v = ds.data[i]; if (v==null) return;
                  ctx.textBaseline = above ? 'bottom' : 'top';
                  ctx.fillText(fmtShort(v), pt.x, pt.y + (above ? -9 : 9));
                });
              });
              ctx.restore();
            }
          };
          _pcChart = new Chart(canvas.getContext('2d'), {
            type:'line',
            data:{ labels, datasets:[
              { label:'Giá vốn', data:points.map(p=>p.unitCost), borderColor:'#f44336', backgroundColor:'#f44336', tension:0, pointRadius:4, pointHoverRadius:6, fill:false },
              { label:'Giá bán', data:points.map(p=>p.unitPrice), borderColor:'#2196F3', backgroundColor:'#2196F3', tension:0, pointRadius:3, borderDash:[5,4], fill:false }
            ]},
            plugins:[dataLabelPlugin],
            options:{ responsive:true, maintainAspectRatio:false, layout:{padding:{top:22,bottom:22}},
              plugins:{ legend:{position:'top'},
                title:{ display:true, text:title, font:{size:13} },
                tooltip:{ callbacks:{
                  title: items => { const i=items[0].dataIndex; const p=points[i]; return fmtD(p.ms)+' · SL '+p.qty; },
                  label: ctx => ctx.dataset.label+': '+formatVND(ctx.parsed.y),
                  afterBody: items => { const i=items[0].dataIndex; const p=points[i]; return 'Lợi nhuận: '+formatVND(p.profit); }
                } } },
              scales:{ y:{ beginAtZero:true, ticks:{ callback:v=> v>=1e6?(v/1e6).toFixed(1)+'M':v>=1e3?(v/1e3).toFixed(0)+'K':v } } }
            }
          });
          chartWrap.style.display='block'; if (chartHint) chartHint.style.display='block';
        }

        function render(){
          const year = +yEl.value, month = +mEl.value, model = modEl.value, cfg = cfgEl.value;
          const q = (qEl.value||'').trim().toLowerCase();
          const sel = lines.filter(l=> (year===0 || l.yr===year)
            && (month===0 || l.mo===month)
            && (!model || l.base===model)
            && (!cfg || l.name===cfg)
            && (!q || l.name.toLowerCase().includes(q)) );

          // Gộp theo cấu hình (tên đầy đủ)
          const agg = {};
          sel.forEach(l=>{
            const k = l.name;
            if (!agg[k]) agg[k] = { name:l.name, base:l.base, cfg:l.cfg, qty:0, totCost:0, net:0, profit:0, ext:false, anyInv:false };
            const g = agg[k];
            g.qty += l.qty; g.totCost += l.totCost; g.net += l.net; g.profit += l.profit;
            if (l.ext) g.ext = true; else g.anyInv = true;
          });
          const rows = Object.values(agg).sort((a,b)=> b.profit - a.profit);

          const tQty = rows.reduce((s,r)=>s+r.qty,0);
          const tCost = rows.reduce((s,r)=>s+r.totCost,0);
          const tNet = rows.reduce((s,r)=>s+r.net,0);
          const tProfit = rows.reduce((s,r)=>s+r.profit,0);
          const yLbl = year===0 ? 'Tất cả năm' : ('Năm '+year);
          const lbl = (month===0 ? yLbl : ('Tháng '+month+(year===0?'':'/'+year)));

          sumEl.innerHTML = `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px">
            <div class="st-row"><span class="st-label">Số lượng bán</span><span class="st-val">${tQty}</span></div>
            <div class="st-row"><span class="st-label">Tổng giá vốn</span><span class="st-val">${formatVND(tCost)}</span></div>
            <div class="st-row"><span class="st-label">Doanh thu</span><span class="st-val blue">${formatVND(tNet)}</span></div>
            <div class="st-row"><span class="st-label">Lợi nhuận</span><span class="st-val ${tProfit>=0?'green':'red'}">${formatVND(tProfit)}</span></div>
          </div>`;

          // Biểu đồ giá vốn theo từng thời điểm bán — chỉ khi đã chọn 1 cấu hình cụ thể
          if (cfg) {
            const pts = sel.slice().sort((a,b)=> a.ms - b.ms);
            if (pts.length) drawChart(pts, cfg + ' — ' + lbl);
            else { if (_pcChart){ try{_pcChart.destroy();}catch(_){} _pcChart=null; } chartWrap.style.display='none'; if(chartHint) chartHint.style.display='none'; }
          } else {
            if (_pcChart){ try{_pcChart.destroy();}catch(_){} _pcChart=null; }
            chartWrap.style.display='none'; if(chartHint) chartHint.style.display='none';
          }

          if (!rows.length) { bodyEl.innerHTML = `<p style="color:#888;padding:8px">Không có sản phẩm có vốn — ${lbl}. ${cfg?'':'(Chọn 1 cấu hình để xem biểu đồ giá vốn theo thời điểm bán.)'}</p>`; return; }

          const trows = rows.map(r=>{
            const src = r.ext && !r.anyInv ? '<span class="cat-badge" style="background:#fff3e0;color:#e65100">Ngoài kho</span>'
                      : r.ext && r.anyInv ? '<span class="cat-badge" style="background:#f3e5f5;color:#6a1b9a">Kho+ngoài</span>'
                      : '<span class="cat-badge">Trong kho</span>';
            const canChart = !cfg;
            return `<tr${canChart?' class="pc-rowsel" data-name="'+esc(r.name).replace(/"/g,'&quot;')+'" data-base="'+esc(r.base).replace(/"/g,'&quot;')+'" style="cursor:pointer"':''}>
              <td>${esc(r.base)}</td>
              <td>${esc(r.cfg||'(mặc định)')}</td>
              <td style="text-align:center">${src}</td>
              <td style="text-align:center">${r.qty}</td>
              <td style="text-align:right">${formatVND(r.qty?Math.round(r.totCost/r.qty):0)}</td>
              <td style="text-align:right">${formatVND(r.totCost)}</td>
              <td style="text-align:right">${formatVND(r.net)}</td>
              <td style="text-align:right;font-weight:600;color:${r.profit>=0?'#4CAF50':'#f44336'}">${formatVND(r.profit)}</td>
            </tr>`;
          }).join('');

          bodyEl.innerHTML = `<div style="overflow-x:auto"><table class="st-tbl">
            <thead><tr>
              <th>Model</th><th>Cấu hình</th><th style="text-align:center">Nguồn</th>
              <th style="text-align:center">SL</th><th style="text-align:right">Giá vốn/cái</th>
              <th style="text-align:right">Tổng giá vốn</th><th style="text-align:right">Doanh thu</th><th style="text-align:right">Lợi nhuận</th>
            </tr></thead>
            <tbody>${trows}</tbody>
          </table></div>`
          + `<div style="margin-top:6px;font-size:12px;color:#888">${rows.length} cấu hình · ${lbl}${cfg?'':' · bấm 1 dòng để xem biểu đồ giá vốn theo thời điểm bán'}</div>`;

          // Bấm vào 1 dòng để chọn cấu hình đó → vẽ biểu đồ
          bodyEl.querySelectorAll('.pc-rowsel').forEach(tr=>tr.addEventListener('click',()=>{
            const nm = tr.getAttribute('data-name'), bs = tr.getAttribute('data-base');
            if (modEl.value !== bs){ modEl.value = bs; fillCfg(); }
            cfgEl.value = nm; render();
            chartWrap && chartWrap.scrollIntoView({behavior:'smooth',block:'nearest'});
          }));
        }

        fillCfg();
        yEl.addEventListener('change', render);
        mEl.addEventListener('change', render);
        modEl.addEventListener('change', ()=>{ fillCfg(); render(); });
        cfgEl.addEventListener('change', render);
        let _qt; qEl.addEventListener('input', ()=>{ clearTimeout(_qt); _qt=setTimeout(render,200); });
        render();
      })();

      renderLowStockTable(1);
      renderRevenueChart(repF, saleF, from, to, productByKey);
      renderTechChart(repairs, users);

      // ── Tab menu: chỉ mở phần đang chọn ──
      function applyStTab(){
        const panels = content.querySelectorAll('.st-panel[data-group]');
        // nếu tab hiện không còn (vd ẩn ở CN) thì về 'tong'
        const groups = new Set(Array.from(panels).map(p=>p.dataset.group));
        if (!groups.has(_stTab)) _stTab = 'tong';
        content.querySelectorAll('.st-tab').forEach(b=> b.classList.toggle('active', b.dataset.tab===_stTab));
        panels.forEach(p=>{ p.style.display = (p.dataset.group===_stTab) ? '' : 'none'; });
        try { window.dispatchEvent(new Event('resize')); } catch(_){}
      }
      content.querySelectorAll('.st-tab').forEach(b=> b.addEventListener('click', ()=>{ _stTab = b.dataset.tab; applyStTab(); }));
      applyStTab();

    } catch (e) {
      content.innerHTML = `<p style="padding:1rem;color:red">L&#7895;i: ${e.message}</p>`;
    }
  }
}
