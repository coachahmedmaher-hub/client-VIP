/* Draws a client's workout, lets them log kg / reps per set, and keeps their history on this device. */
(function () {
  const t = (k, v) => window.I18N.t(k, v), mu = m => window.I18N.mus(m);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(n) ? null : n; };
  const vidOf = e => e.video || (window.VIDEOS || {})[String(e.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")] || "";
  const yt = e => vidOf(e) || ("https://www.youtube.com/results?search_query=" + encodeURIComponent(e.name + " exercise proper form"));
  const ytId = u => { const m = String(u || "").match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})/); return m ? m[1] : ""; };
  const ytPic = (e, q) => { const id = ytId(vidOf(e)); return id ? `https://i.ytimg.com/vi/${id}/${q || "hqdefault"}.jpg` : ""; };
  const restSec = r => { const m = String(r || "").match(/(\d+(?:\.\d+)?)\s*(min|m\b)?/i); if (!m) return 60; return m[2] ? Math.round(+m[1] * 60) : +m[1]; };
  const slug = n => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const photosOf = e => (e.photo ? [].concat(e.photo) : ((window.PHOTOS || {})[slug(e.name)] || [])).map(f => /^https?:|\//.test(f) ? f : "images/" + f);
  function lightbox(srcs, title) {
    let box = document.getElementById("lightbox");
    if (!box) { box = document.createElement("div"); box.id = "lightbox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); document.body.appendChild(box);
      box.addEventListener("click", e => { if (e.target === box || e.target.closest(".lbclose")) box.hidden = true; });
      document.addEventListener("keydown", e => { if (e.key === "Escape") box.hidden = true; }); }
    box.innerHTML = `<div class="lbin"><div class="lbhead"><b dir="ltr">${esc(title)}</b><button type="button" class="lbclose" aria-label="Close">✕</button></div>
      <div class="lbimgs">${srcs.map(s => `<img src="${esc(s)}" alt="${esc(title)}" loading="lazy" draggable="false">`).join("")}</div></div>`;
    box.hidden = false; box.querySelector(".lbclose").focus();
  }
  const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  const store = {
    get(id) { try { return JSON.parse(localStorage.getItem("amw-log:" + id)) || { sessions: [], draft: {} }; } catch (e) { return { sessions: [], draft: {} }; } },
    put(id, v) { try { localStorage.setItem("amw-log:" + id, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  /* ---------- sync with the coach's workout sheet (same web app as nutrition) ---------- */
  const pad2 = n => String(n).padStart(2, "0");
  const isoOf = lbl => { const t = Date.parse(lbl); if (isNaN(t)) return ""; const x = new Date(t); return x.getFullYear() + "-" + pad2(x.getMonth() + 1) + "-" + pad2(x.getDate()); };
  const labelOf = iso => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const OB = "amw-outbox", obGet = () => { try { return JSON.parse(localStorage.getItem(OB)) || []; } catch (e) { return []; } },
    obPut = q => { try { localStorage.setItem(OB, JSON.stringify(q)); } catch (e) {} };
  const same = (a, b) => a._id === b._id && a.dl === b.dl;
  let flushing = false;
  function flush() {
    const API = String(window.AM_NUT_API || "").trim(); if (!API || flushing) return;
    const q = obGet(); if (!q.length) return; flushing = true; const p = q[0];
    fetch(API, { method: "POST", body: JSON.stringify(p) }).then(r => r.json()).then(j => {
      flushing = false;
      if (j && (j.ok || j.err === "bad" || j.err === "big")) {            // sent (or unusable) → next one; anything else waits for next time
        obPut(obGet().filter(x => !same(x, p)));
        if (j.ok) { const L = store.get(p._id), ss = L.sessions.find(x => x.d === p.dl); if (ss) { ss.sy = 1; store.put(p._id, L); } }
        flush();
      }
    }).catch(() => { flushing = false; });
  }
  function queue(p) { const q = obGet().filter(x => !same(x, p)); q.push(p); obPut(q.slice(-80)); flush(); }
  window.addEventListener("online", flush);
  const histP = {};
  function history(code) {
    const API = String(window.AM_NUT_API || "").trim(); if (!API || !code) return Promise.resolve([]);
    return histP[code] = histP[code] || fetch(API, { method: "POST", body: JSON.stringify({ action: "whist", code }) }).then(r => r.json())
      .then(j => (j && j.ok && j.sessions) || []).catch(() => { delete histP[code]; return []; });
  }
  const pulled = {};

  const bestSet = sets => (sets || []).reduce((b, s) => { const k = num(s[0]) || 0, r = num(s[1]) || 0, sc = (k || 1) * r; return sc > b.sc ? { sc, k, r } : b; }, { sc: 0, k: 0, r: 0 });

  let timer = null;
  function restTimer(sec) {
    const pill = document.getElementById("restpill");
    clearInterval(timer);
    let left = sec;
    const draw = () => { pill.querySelector("b").textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      pill.style.setProperty("--p", (1 - left / sec) * 100 + "%"); };
    pill.hidden = false; draw();
    timer = setInterval(() => { left--; draw(); if (left <= 0) { clearInterval(timer); pill.classList.add("ding"); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
      setTimeout(() => { pill.hidden = true; pill.classList.remove("ding"); }, 2200); } }, 1000);
    pill.querySelector("button").onclick = () => { clearInterval(timer); pill.hidden = true; };
  }

  function renderDay(root, W, id, gender, onBack, tabs, redraw) {
    const log = store.get(id);
    const td = today(), tail = log.sessions[log.sessions.length - 1];
    const todaySess = tail && tail.d === td ? tail : null;
    const last = [...log.sessions].reverse().find(x => x.d !== td) || null;
    const pick = e => { const v = e.alt && e.alt[gender]; if (!v || !v.name) return e; const o = { ...e };
      for (const k of ["name", "video", "reps", "note", "muscles"]) if (v[k] && (!Array.isArray(v[k]) || v[k].length)) o[k] = v[k]; return o; };
    const list = [...W.exercises.map(pick).map((e, i) => ({ ...e, key: "ex" + i + "|" + e.name, n: i + 1 })), ...(W.core ? [{ ...W.core, key: "core|" + W.core.name, isCore: true }] : [])];
    const allMus = [...new Set(list.flatMap(e => e.muscles || []))];
    const draft = log.draft && log.draft.d === td ? log.draft
      : todaySess ? { d: td, ex: Object.fromEntries(Object.entries(todaySess.ex).map(([k, a]) => [k, a.map(x => [x[0], x[1], x[0] !== "" || x[1] !== ""])])), cardio: !!todaySess.cardio, cn: todaySess.cn || {}, n: todaySess.n || {} }
      : { d: td, ex: {}, cardio: false };
    draft.n = draft.n || {}; draft.cn = draft.cn || {}; draft.skip = draft.skip || {};
    const nSets = e => Math.max(1, +(draft.n[e.key] != null ? draft.n[e.key] : e.sets) || 1);
    const totalSets = list.reduce((s, e) => s + nSets(e), 0) + (W.cardio ? 1 : 0);
    const first = (W.client || "").split(" ")[0];

    const card = e => {
      const prev = last && last.ex[e.key];
      const rows = Array.from({ length: nSets(e) }, (_, s) => {
        const d = (draft.ex[e.key] || [])[s] || ["", "", false], p = prev && prev[s], pl = e.plan && e.plan[s];
        return `<div class="srow${d[2] ? " done" : ""}" data-s="${s}" dir="ltr">
          <span class="sn">${s + 1}</span>
          <label class="fld"><input inputmode="decimal" class="kg" value="${esc(d[0])}" placeholder="${p && p[0] !== "" && p[0] != null ? esc(p[0]) : pl && pl[0] ? esc(pl[0]) : "—"}" aria-label="${t("set")} ${s + 1} ${t("kg")}"><em>${t("kg")}</em></label>
          <span class="x">×</span>
          <label class="fld"><input inputmode="numeric" class="rp" value="${esc(d[1])}" placeholder="${p && p[1] ? esc(p[1]) : pl && pl[1] ? esc(pl[1]) : esc(String(e.reps).split(/[–-]/)[0])}" aria-label="${t("set")} ${s + 1} ${t("rp")}"><em>${t("rp")}</em></label>
          <button type="button" class="tick" aria-pressed="${!!d[2]}" aria-label="${t("set")} ${s + 1} done"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-10"/></svg></button>
        </div>`; }).join("");
      const lastTxt = prev ? prev.filter(x => x && (x[0] !== "" || x[1] !== "")).map(x => `${x[0] || "BW"}×${x[1] || "–"}`).join("  ·  ") : "";
      return `<article class="ex${e.isCore ? " corecard" : ""}" data-key="${esc(e.key)}">
        <div class="exhead">
          <span class="exnum" aria-hidden="true">${e.isCore ? "C" : String(e.n).padStart(2, "0")}</span>
          <div class="exttl"><span class="exkind">${e.isCore ? t("core") : t("exN", { n: e.n })}</span><h3 dir="ltr">${esc(e.name)}</h3>
            <div class="chips">${(e.muscles || []).map(m => `<span class="mchip">${esc(mu(m))}</span>`).join("")}</div></div>
          <div class="exfig">${Anatomy.pair(e.muscles, gender, "sm")}</div>
        </div>
        <div class="badges">
          <span class="bd"><b>${esc(e.sets)}</b>${t("sets")}</span>
          <span class="bd"><b dir="ltr">${esc(e.reps)}</b>${t("reps")}${e.perSide ? ` · ${t("perSide")}` : ""}</span>
          <span class="bd"><b dir="ltr">${esc(e.rest || "60 sec")}</b>${t("rest")}</span>
          ${photosOf(e).length ? `<button type="button" class="vid pho" data-ph="${esc(JSON.stringify(photosOf(e)))}" data-tt="${esc(e.name)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 8"/></svg>${t("photo")}</button>` : ""}
          <a class="vid" href="${esc(yt(e))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="#ff0033"/><path d="M10 9v6l5-3z" fill="#fff"/></svg>${t("video")}</a>
        </div>
        ${e.note ? `<p class="cue" dir="ltr">${esc(e.note)}</p>` : ""}
        ${e.plan && e.plan.length ? `<p class="planline"><span>${t("plan")}:</span> <b dir="ltr">${esc(e.plan.map(x => `${x[0] || "BW"}×${x[1]}`).join("  ·  "))}</b></p>` : ""}
        <p class="lastline">${prev ? `<span>${t("last")}:</span> <b dir="ltr">${esc(lastTxt)}</b>` : `<span>${t("firstTime")}</span>`}</p>
        <div class="sets">${rows}</div>
        <div class="exfoot"><button type="button" class="restbtn" data-sec="${restSec(e.rest)}">⏱ ${t("restBtn", { s: restSec(e.rest) })}</button><span class="cmp" aria-live="polite"></span></div>
      </article>`;
    };

    const hist = log.sessions.slice(-6).reverse();
    root.innerHTML = `
      <div class="wwrap">
        <div class="wtop"><button type="button" class="ghost" id="wback">${t("back")}</button></div>
        <section class="whero">
          <div class="whero-txt">
            <span class="eyebrow">${esc(t("hi", { name: first }))}</span>
            <h1 dir="ltr">${esc(W.title || "Workout")}</h1>
            ${W.subtitle ? `<p class="wsub" dir="ltr">${esc(W.subtitle)}</p>` : ""}
            <div class="tg"><span>${t("targets")}</span><div class="chips">${allMus.map(m => `<span class="mchip">${esc(mu(m))}</span>`).join("")}</div></div>
          </div>
          <div class="whero-fig">${Anatomy.figure("back", allMus, gender, { cls: "lg" })}${Anatomy.figure("front", allMus, gender, { cls: "lg" })}</div>
        </section>
        ${tabs || ""}
        <div class="prog" id="prog"><div class="bar"><i id="pbar"></i></div><span id="ptxt"></span></div>
        <button type="button" class="livebtn" id="wlive"><span class="lvdot"></span>${t("lvStart")}<small>${t("lvStartSub")}</small></button>
        <div class="savebar lvsaved"${tail ? "" : " hidden"}><p class="smsg" id="smsg" role="status" aria-live="polite">${tail ? t("savedOn", { d: esc(tail.d) }) + (tail.score != null ? ` · 🏆 ${tail.score}/100` : "") : ""}</p>
          ${window.SITE && window.SITE.whatsapp ? `<button type="button" class="wabtn" id="wsend" ${tail && tail.d === td ? "" : "hidden"}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.6-.3Z"/></svg>${t("sendCoach")}</button>` : ""}</div>
        <p class="devnote">${t("device")}</p>
        <article class="hist"><h3>${t("history")}</h3>${hist.length ? `<ul>${hist.map(s => { const v = Object.values(s.ex).flat().reduce((a, x) => a + (num(x && x[0]) || 0) * (num(x && x[1]) || 0), 0);
          return `<li><span>${esc(s.d)}</span><b dir="ltr">${s.score != null ? "🏆 " + s.score + "/100 · " : ""}${Math.round(v).toLocaleString("en-US")} kg</b></li>`; }).join("")}</ul>` : `<p>${t("noHistory")}</p>`}</article>
      </div>`;

    const saveDraft = () => { log.draft = draft; store.put(id, log); };
    const progress = () => {
      let d = 0; list.forEach(e => (draft.ex[e.key] || []).forEach(x => { if (x && x[2]) d++; })); if (draft.cardio) d++;
      root.querySelector("#pbar").style.width = (totalSets ? d / totalSets * 100 : 0) + "%";
      root.querySelector("#ptxt").textContent = d >= totalSets ? t("allDone") : t("progress", { d, t: totalSets });
      root.querySelector("#prog").classList.toggle("full", d >= totalSets);
    };
    root.querySelectorAll(".ex").forEach(cardEl => {
      const key = cardEl.dataset.key;
      cardEl.querySelectorAll(".srow").forEach(row => {
        const s = +row.dataset.s, kg = row.querySelector(".kg"), rp = row.querySelector(".rp"), tk = row.querySelector(".tick");
        const sync = mark => { const arr = draft.ex[key] = draft.ex[key] || []; const cur = arr[s] || ["", "", false];
          const done = mark === undefined ? (cur[2] || rp.value !== "") : mark;
          arr[s] = [kg.value.trim(), rp.value.trim(), done]; row.classList.toggle("done", done); tk.setAttribute("aria-pressed", String(done)); saveDraft(); progress(); };
        kg.addEventListener("input", () => sync());
        rp.addEventListener("input", () => sync());
        tk.addEventListener("click", () => { const now = tk.getAttribute("aria-pressed") !== "true";
          if (now && !rp.value && rp.placeholder && rp.placeholder !== "—") rp.value = rp.placeholder;
          if (now && !kg.value && kg.placeholder && kg.placeholder !== "—") kg.value = kg.placeholder;
          sync(now); if (now) restTimer(+cardEl.querySelector(".restbtn").dataset.sec); });
      });
      cardEl.querySelector(".restbtn").addEventListener("click", e => restTimer(+e.currentTarget.dataset.sec));
      const ph = cardEl.querySelector(".pho"); if (ph) ph.addEventListener("click", () => lightbox(JSON.parse(ph.dataset.ph), ph.dataset.tt));
    });
    const cdt = root.querySelector("#cdtick");
    if (cdt) cdt.addEventListener("click", () => { draft.cardio = !draft.cardio; cdt.setAttribute("aria-pressed", String(draft.cardio)); root.querySelector("#cardio").classList.toggle("done", draft.cardio); saveDraft(); progress(); });
    root.querySelector("#wback").addEventListener("click", onBack);
    let C_push = () => {};
    const doSave = score => {
      const ex = {}; list.forEach(e => { const a = (draft.ex[e.key] || []).slice(0, nSets(e)).filter(Boolean); if (a.some(x => x[0] !== "" || x[1] !== "")) ex[e.key] = (draft.ex[e.key] || []).slice(0, nSets(e)).map(x => x ? [x[0], x[1]] : ["", ""]); });
      if (!Object.keys(ex).length) return false;
      const cn = {}; for (const k in draft.cn) if (String(draft.cn[k] || "").trim()) cn[k] = String(draft.cn[k]).trim();
      const sess = { d: td, ex, cardio: !!draft.cardio, cn, n: draft.n, score: score != null ? score : null }, tl = log.sessions[log.sessions.length - 1];
      if (tl && tl.d === td) log.sessions[log.sessions.length - 1] = sess; else log.sessions.push(sess);
      log.draft = draft; const ok = store.put(id, log);
      root.querySelectorAll(".ex").forEach(cardEl => { const k = cardEl.dataset.key, now = ex[k], before = last && last.ex[k], c = cardEl.querySelector(".cmp");
        if (!now || !before) { c.textContent = ""; return; } const a = bestSet(now), b = bestSet(before);
        c.className = "cmp " + (a.sc > b.sc ? "up" : a.sc < b.sc ? "down" : "eq"); c.textContent = a.sc > b.sc ? t("better") : a.sc < b.sc ? t("lower") : t("same"); });
      const m = root.querySelector("#smsg"); if (m) { m.textContent = ok ? t("saved") : "⚠"; m.classList.add("ok"); }
      C_push(sess);
      sendCoach(sess);
      document.body.classList.add("party"); setTimeout(() => document.body.classList.remove("party"), 1600);
      return true;
    };

    function waText(sess) {
      const L = [`🏋️ ${W.client} — ${W.title || "Workout"}`, `📅 ${sess.d}`, ...(sess.score != null ? [`🏆 Session score: ${sess.score}/100`] : []), ""];
      list.forEach(e => { const now = sess.ex[e.key]; if (!now) return;
        const sets = now.filter(x => x && (x[0] !== "" || x[1] !== "")).map(x => `${x[0] || "BW"}×${x[1] || "–"}`).join(", ");
        const before = last && last.ex[e.key]; let mark = "";
        if (before) { const a = bestSet(now).sc, b = bestSet(before).sc; mark = a > b ? " ▲" : a < b ? " ▼" : " ="; }
        L.push(`• ${e.name}: ${sets}${mark}`); if (sess.cn && sess.cn[e.key]) L.push(`   📝 ${sess.cn[e.key]}`); });
      const skipped = list.filter(e => !sess.ex[e.key]).map(e => e.name);
      if (skipped.length) L.push("", `Not logged: ${skipped.join(", ")}`);
      if (W.cardio) L.push("", `Cardio (${W.cardio.minutes} min): ${sess.cardio ? "done ✅" : "not done"}`);
      return L.join("\n");
    }
    function sendCoach(sess) {
      if (!window.SITE || !window.SITE.whatsapp || !sess) return;
      const url = "https://wa.me/" + window.SITE.whatsapp.replace(/\D/g, "") + "?text=" + encodeURIComponent(waText(sess));
      const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
      const b = root.querySelector("#wsend"); if (b) b.hidden = false;
      const m = root.querySelector("#smsg"); if (m) m.textContent = t("sentNote");
    }
    const ws = root.querySelector("#wsend");
    if (ws) ws.addEventListener("click", () => { const tl = log.sessions[log.sessions.length - 1]; if (tl && tl.d === td) sendCoach(tl); });
    progress();
    /* send saved sessions to the coach's sheet, and bring back sessions saved on another phone */
    const dk = id.indexOf(":") >= 0 ? id.slice(id.indexOf(":") + 1) : "main", CODE = window.AMW_CODE || "";
    const names = Object.fromEntries(list.map(e => [e.key, e.name]));
    const payload = ss => ({ action: "wsess", _id: id, code: CODE, name: W.client || "", day: W.title || "", dk, d: isoOf(ss.d), dl: ss.d, planned: totalSets, names,
      sess: { ex: ss.ex, cardio: !!ss.cardio, cn: ss.cn || {}, n: ss.n || {}, score: ss.score != null ? ss.score : null } });
    C_push = ss => { if (CODE && isoOf(ss.d)) queue(payload(ss)); };
    if (CODE) {
      log.sessions.forEach(ss => { if (!ss.sy) C_push(ss); });
      if (!pulled[id]) { pulled[id] = 1;
        history(CODE).then(listS => { let ch = false;
          listS.filter(x => x.dk === dk && x.data).forEach(x => { const lbl = x.data.dl || labelOf(x.d);
            if (!log.sessions.some(ss => ss.d === lbl)) { log.sessions.push({ d: lbl, ex: x.data.ex || {}, cardio: !!x.data.cardio, cn: x.data.cn || {}, n: x.data.n || {}, score: x.data.score, sy: 1 }); ch = true; } });
          if (ch) { log.sessions.sort((a, b) => isoOf(a.d) < isoOf(b.d) ? -1 : 1); store.put(id, log); (redraw || (() => renderDay(root, W, id, gender, onBack, tabs, redraw)))(); }
        }); }
    }
    const live = () => openLive({ W, list, draft, last, log, nSets, saveDraft, doSave, gender, td, redraw: redraw || (() => renderDay(root, W, id, gender, onBack, tabs, redraw)) });
    root.querySelector("#wlive").addEventListener("click", live);
    try { if (sessionStorage.getItem("amw-live") === id) live(); } catch (e) {}
    window.__amwLiveId = id;
  }

  /* ---------- live session: one exercise at a time (client on their own, or the coach next to them) ---------- */
  function openLive(C) {
    const { W, list, draft, last, nSets, saveDraft, gender } = C;
    try { sessionStorage.setItem("amw-live", window.__amwLiveId); } catch (e) {}
    const steps = [];
    if (W.warmup !== "") steps.push({ kind: "warm", sec: "lvSecWarm", name: t("warmup"), note: W.warmup || t("warmupDef") });
    list.forEach(e => steps.push({ kind: "ex", sec: e.isCore ? "lvSecCore" : "lvSecRes", e }));
    if (W.cardio) steps.push({ kind: "cardio", sec: "lvSecCardio", name: W.cardio.machine || "Treadmill", c: W.cardio });
    draft.warm = !!draft.warm;
    const exSteps = steps.filter(x => x.kind === "ex");
    const setsOf = e => { const a = draft.ex[e.key] = draft.ex[e.key] || []; return a; };
    const doneN = e => setsOf(e).slice(0, nSets(e)).filter(x => x && x[2]).length;
    const stepDone = x => x.kind === "warm" ? draft.warm : x.kind === "cardio" ? !!draft.cardio : (doneN(x.e) >= nSets(x.e) || !!draft.skip[x.e.key]);
    let cur = Math.max(0, steps.findIndex(x => !stepDone(x))); if (cur < 0 || !steps.length) cur = 0;
    const firstOpen = e => { for (let s = 0; s < nSets(e); s++) if (!(setsOf(e)[s] || [])[2]) return s; return Math.max(0, nSets(e) - 1); };
    let set = steps[cur] && steps[cur].kind === "ex" ? firstOpen(steps[cur].e) : 0, finished = false, notesOpen = false;
    const lastOf = e => last && last.ex[e.key];
    const lo = r => { const m = String(r || "").match(/\d+(?:\.\d+)?/); return m ? m[0] : ""; };
    const defVals = (e, s) => { const p = lastOf(e) && lastOf(e)[s], pl = e.plan && e.plan[s], prevToday = setsOf(e)[s - 1];
      if (p && (p[0] !== "" || p[1] !== "")) return [p[0] || "", p[1] || lo(e.reps)];
      if (pl) return [pl[0] || "", pl[1] || lo(e.reps)];
      if (prevToday) return [prevToday[0], prevToday[1]];
      return ["", lo(e.reps)]; };
    const valsOf = (e, s) => { const v = setsOf(e)[s]; return v && (v[0] !== "" || v[1] !== "" || v[2]) ? v : [...defVals(e, s), false]; };
    const kgStep = k => k >= 20 ? 2.5 : k >= 5 ? 1 : 0.5;
    const best = e => { let b = null; (C.log.sessions || []).forEach(ss => (ss.ex[e.key] || []).forEach(x => { const k = num(x && x[0]) || 0, r = num(x && x[1]) || 0; if (r && (!b || k > b[0] || (k === b[0] && r > b[1]))) b = [k, r]; })); return b; };
    const fmtSet = x => `${x[0] !== "" && x[0] != null && +x[0] ? "<bdi>" + esc(x[0]) + "</bdi> " + t("kg") : t("lvBW")} · <bdi>${esc(x[1] || "–")}</bdi> ${t("reps")}`;
    const ico = {
      back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>',
      menu: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
      timer: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6"/></svg>',
      skip: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>',
      next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M6 5v14l10-7z"/><path d="M19 5v14" stroke-linecap="round"/></svg>',
      check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="m5 12 5 5 9-10"/></svg>',
      undo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5"/></svg>',
      zoom: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg>',
      chev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>' };
    let box = document.getElementById("live");
    if (!box) { box = document.createElement("div"); box.id = "live"; document.body.appendChild(box); }
    box.hidden = false; document.body.classList.add("inlive");

    const thumb = (e, big) => { const ph = photosOf(e), yp = ytPic(e, "mqdefault"); return ph.length ? `<img src="${esc(ph[0])}" alt="" loading="lazy" draggable="false">` : yp ? `<img src="${esc(yp)}" alt="" loading="lazy" draggable="false">` : `<div class="lvfig">${Anatomy.pair(e.muscles, gender, big ? "" : "sm")}</div>`; };
    const listHtml = () => { let h = "", sec = "";
      steps.forEach((x, i) => {
        if (x.sec !== sec) { if (sec) h += `</div>`; sec = x.sec; h += `<div class="lvsec"><h4 class="${x.sec}">${t(x.sec)}</h4>`; }
        const dn = x.kind === "ex" ? doneN(x.e) : (stepDone(x) ? 1 : 0), tot = x.kind === "ex" ? nSets(x.e) : 1, ok = stepDone(x), sk = x.kind === "ex" && draft.skip[x.e.key];
        h += `<button type="button" class="lvitem${i === cur && !finished ? " on" : ""}${ok ? " ok" : ""}" data-go="${i}">
          <span class="lvth${ok ? " ok" : ""}">${x.kind === "ex" ? thumb(x.e) : `<span class="lvemo">${x.kind === "warm" ? "🔥" : "🏃"}</span>`}${ok ? `<i>${ico.check}</i>` : ""}</span>
          <span class="lvit"><b dir="ltr">${esc(x.kind === "ex" ? x.e.name : x.name)}</b><span class="lvpb"><i style="width:${tot ? dn / tot * 100 : 0}%"></i></span></span>
          <span class="lvcnt">${sk ? t("lvSkipped") : `<bdi dir="ltr">${dn}/${tot}</bdi>`}${i === cur && !finished ? '<em class="lvlive"></em>' : ""}</span></button>`; });
      return h + (sec ? "</div>" : ""); };

    const stepper = (cls, lbl, val, step) => `<div class="lvstep ${cls}"><span class="lvlbl">${lbl}</span>
      <button type="button" class="lvpm" data-d="${step}" aria-label="+">+</button>
      <input class="lvnum" inputmode="decimal" value="${esc(val)}" placeholder="${cls === "kg" ? t("lvBW") : "0"}" aria-label="${esc(lbl)}">
      <button type="button" class="lvpm" data-d="-${step}" aria-label="−">−</button></div>`;

    const paneHtml = () => {
      if (finished) { const tot = exSteps.reduce((a, x) => a + nSets(x.e), 0), dn = exSteps.reduce((a, x) => a + doneN(x.e), 0);
        const vol = exSteps.reduce((a, x) => a + setsOf(x.e).slice(0, nSets(x.e)).reduce((b, v) => b + (v && v[2] ? (num(v[0]) || 0) * (num(v[1]) || 0) : 0), 0), 0);
        const S = score(), g = S.sc >= 90 ? ["lvSc1", "var(--good)"] : S.sc >= 75 ? ["lvSc2", "var(--good)"] : S.sc >= 60 ? ["lvSc3", "var(--accent)"] : ["lvSc4", "var(--bad)"];
        const up = S.rows.filter(r => r.dir > 0).length, eq = S.rows.filter(r => r.dir === 0).length, dw = S.rows.filter(r => r.dir < 0).length;
        return `<div class="lvfin"><div class="lvbig">🏁</div><h2>${t("lvFinT")}</h2>
          <div class="lvring" style="--p:${S.sc};--c:${g[1]}"><b>${S.sc}</b><small>/100</small></div><div class="lvgrade" style="color:${g[1]}">${t(g[0])}</div>
          <p>${t("lvFinSub", { d: dn, t: tot })}${S.rows.length ? " · " + t("lvImp", { u: up, s: eq, d: dw }) : ""}</p>
          <div class="lvstats"><div><b>${dn}/${tot}</b><span>${t("sets")}</span></div><div><b dir="ltr">${Math.round(vol).toLocaleString("en-US")}</b><span>${t("kg")} · ${t("lvVol")}</span></div></div>
          <div class="lvparts">${S.parts.map(p => `<div><span>${t(p.k)}</span><i><b style="width:${p.v * 100}%"></b></i><em dir="ltr">${Math.round(p.v * p.w)}/${p.w}</em></div>`).join("")}</div>
          ${S.rows.length ? `<div class="lvcmp">${S.rows.map(r => `<div class="${r.dir > 0 ? "up" : r.dir < 0 ? "dn" : "eq"}"><span dir="ltr">${esc(r.name)}</span><b>${r.txt}</b></div>`).join("")}</div>` : ""}
          <button type="button" class="savebtn" id="lvsave">${t("lvSave")}</button><button type="button" class="ghost" id="lvbackto">${t("lvBackTo")}</button></div>`; }
      const x = steps[cur], ex = exSteps.indexOf(x);
      const head = `<div class="lvtop"><span class="lveyebrow">${x.kind === "ex" ? t("lvExOf", { n: ex + 1, t: exSteps.length }) + " · " + t("lvSetOf", { n: set + 1, t: nSets(x.e) }) : t(x.sec)}</span>
        <div class="lvprog"><i style="width:${(steps.filter(stepDone).length / steps.length) * 100}%"></i></div></div>`;
      if (x.kind !== "ex") {
        const c = x.c;
        return head + `<h2 class="lvname" dir="ltr">${esc(x.name)}</h2>
          ${x.kind === "warm" ? `<p class="lvcue" dir="auto">${esc(x.note)}</p>` : `<div class="cdstats lvcd"><div><b>${esc(c.minutes)}</b><span>${t("min")}</span><em>${t("time")}</em></div>${c.speed != null && c.speed !== "" ? `<div><b>${esc(c.speed)}</b><span>${t("kmh")}</span><em>${t("speed")}</em></div>` : ""}${c.incline != null && c.incline !== "" ? `<div><b>${esc(c.incline)}</b><span>%</span><em>${t("incline")}</em></div>` : ""}</div>`}
          <div class="lvdonebig${stepDone(x) ? " ok" : ""}">${stepDone(x) ? ico.check + " " + t("lvDoneTag") : ""}</div>`; }
      const e = x.e, p = lastOf(e), b = best(e), ph = photosOf(e);
      const pv = p && (p[set] || p.find(v => v && (v[0] !== "" || v[1] !== "")));
      const rows = Array.from({ length: nSets(e) }, (_, s) => { const v = valsOf(e, s), dn = !!v[2];
        if (s === set) return `<div class="lvset cur${dn ? " ok" : ""}"><div class="lvsethead"><span class="lvsn">${s + 1}</span><b>${t("set").toUpperCase()} ${s + 1}</b><span class="lvtag${dn ? " ok" : ""}">${dn ? t("lvDoneTag") : t("lvInProg")}</span></div>
          <div class="lvsteps">${stepper("rp", t("lvRepsL"), v[1], 1)}${stepper("kg", t("lvKgL"), v[0], kgStep(num(v[0]) || 0))}</div></div>`;
        return `<button type="button" class="lvset${dn ? " ok" : ""}" data-set="${s}"><span class="lvsn">${dn ? ico.check : s + 1}</span><span class="lvsv">${fmtSet(v)}</span>${ico.chev}</button>`; }).join("");
      return head + `<div class="lvhead2"><h2 class="lvname" dir="ltr">${esc(e.name)}</h2><a class="vid lvvid" href="${esc(yt(e))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="#ff0033"/><path d="M10 9v6l5-3z" fill="#fff"/></svg>${t("video")}</a></div>
        <p class="lvlast">${pv ? `<b>${t("lvLast")}</b> · <span>${fmtSet(pv)}</span>` : e.plan && e.plan[set] ? `<b>${t("plan")}</b> · <span>${fmtSet(e.plan[set])}</span>` : `<span>${t("firstTime")}</span>`}${b ? ` <span class="lvrec">🏆 ${b[0] ? "<bdi>" + b[0] + "</bdi> " + t("kg") : t("lvBW")} × <bdi>${b[1]}</bdi></span>` : ""}</p>
        <div class="badges lvbadges"><span class="bd"><b>${nSets(e)}</b>${t("sets")}</span><span class="bd"><b dir="ltr">${esc(e.reps)}</b>${t("reps")}${e.perSide ? ` · ${t("perSide")}` : ""}</span><span class="bd"><b dir="ltr">${esc(e.rest || "60 sec")}</b>${t("rest")}</span></div>
        <div class="lvgrid"><div class="lvcfg"><h3>${t("lvCfg")}</h3>${rows}
          <div class="lvaddrm"><button type="button" class="lvpill" id="lvadd">+ ${t("lvAdd")}</button><button type="button" class="lvpill" id="lvrm"${nSets(e) <= 1 ? " disabled" : ""}>🗑 ${t("lvRm")}</button></div></div>
          <div class="lvmedia">${ph.length ? `<img src="${esc(ph[0])}" alt="" draggable="false">` : ytPic(e) ? `<button type="button" class="lvyt" id="lvplay" data-id="${esc(ytId(vidOf(e)))}" aria-label="${t("video")}"><img src="${esc(ytPic(e))}" alt="" draggable="false"><span class="lvplay"><svg viewBox="0 0 68 48" width="68" height="48"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3Z" fill="#f00"/><path d="M45 24 27 14v20z" fill="#fff"/></svg></span></button>` : `<div class="lvfigbig">${Anatomy.pair(e.muscles, gender, "")}</div>`}
            ${ph.length ? `<button type="button" class="lvzoom" id="lvzoom">${ico.zoom} ${t("lvZoom")}</button>` : ""}<div class="chips">${(e.muscles || []).map(m => `<span class="mchip">${esc(mu(m))}</span>`).join("")}</div></div></div>
        <div class="lvnotes${notesOpen ? " open" : ""}"><button type="button" class="lvnh" id="lvnt"><b>${t("lvNotes")}</b>${(e.note || draft.cn[e.key]) ? '<i class="lvndot"></i>' : ""}${ico.chev}</button>
          <div class="lvnb"><span class="lvlbl">${t("lvCoachN")}</span><p class="lvcue" dir="ltr">${esc(e.note || "—")}</p>
            <span class="lvlbl">${t("lvClientN")}</span><textarea id="lvcn" rows="3" placeholder="${t("lvClientPh")}" dir="auto">${esc(draft.cn[e.key] || "")}</textarea></div></div>`;
    };
    /* session score out of 100: finished sets 40 · progress against last time (or the plan) 40 · reaching the target reps 20 */
    function score() {
      const doneSets = e => setsOf(e).slice(0, nSets(e)).filter(v => v && v[2]);
      const load = v => ((num(v[0]) || 0) || 1) * (num(v[1]) || 0);      // body weight counts as 1 × reps
      const extra = steps.filter(x => x.kind !== "ex"), planned = exSteps.reduce((a, x) => a + nSets(x.e), 0) + extra.length;
      const got = exSteps.reduce((a, x) => a + doneSets(x.e).length, 0) + extra.filter(stepDone).length;
      const rows = [], prog = [], qual = [];
      exSteps.forEach(x => { const e = x.e, now = doneSets(e); if (!now.length) return;
        const lo0 = num(lo(e.reps)); if (lo0) now.forEach(v => qual.push(Math.min(1, (num(v[1]) || 0) / lo0)));
        const base = (lastOf(e) || []).filter(v => v && (v[0] !== "" || v[1] !== ""));
        const ref = base.length ? base : (e.plan || []).slice(0, now.length).map(p => [p[0], p[1]]);
        if (!ref.length) { rows.push({ name: e.name, dir: 0, txt: t("lvNew"), isNew: 1 }); return; }
        const bn = bestSet(now.map(v => [v[0], v[1]])), bb = bestSet(ref), vn = now.reduce((a, v) => a + load(v), 0), vb = ref.reduce((a, v) => a + load(v), 0);
        const r = ((bb.sc ? bn.sc / bb.sc : 1) + (vb ? vn / vb : 1)) / 2; prog.push(Math.max(0, Math.min(1, 0.85 + (r - 1) * 3)));
        // what changed, in words: heaviest weight first, then reps at that weight, then total volume
        const top = a => Math.max(...a.map(v => num(v[0]) || 0)), repsAt = (a, k) => Math.max(...a.filter(v => (num(v[0]) || 0) === k).map(v => num(v[1]) || 0));
        const kn = top(now), kb = top(ref), dk = Math.round((kn - kb) * 100) / 100, dr = dk ? 0 : repsAt(now, kn) - repsAt(ref, kb), dv = vb ? Math.round((vn / vb - 1) * 100) : 0;
        const dir = dk ? Math.sign(dk) : dr ? Math.sign(dr) : Math.abs(dv) >= 1 ? Math.sign(dv) : 0;
        const txt = dk ? `${dk > 0 ? "▲ +" : "▼ "}<bdi>${dk}</bdi> ${t("kg")}` : dr ? `${dr > 0 ? "▲ +" : "▼ "}<bdi>${dr}</bdi> ${t("reps")}` : dir ? `${dir > 0 ? "▲ +" : "▼ "}<bdi>${dv}%</bdi> ${t("lvVol")}` : `= ${t("lvSame")}`;
        rows.push({ name: e.name, dir, txt: (base.length ? "" : "🎯 ") + txt }); });
      const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
      const P = [{ k: "lvPc", w: 40, v: planned ? got / planned : 0 }, { k: "lvPp", w: 40, v: avg(prog) }, { k: "lvPq", w: 20, v: avg(qual) }].filter(p => p.v != null);
      const tw = P.reduce((a, p) => a + p.w, 0), sc = Math.round(P.reduce((a, p) => a + p.w * p.v, 0) / tw * 100);
      P.forEach(p => { p.w = Math.round(p.w * 100 / tw); });
      return { sc, parts: P, rows };
    }
    const barHtml = () => { if (finished) return "";
      const x = steps[cur], dn = x.kind === "ex" ? !!(valsOf(x.e, set)[2]) : stepDone(x);
      return `<button type="button" class="lvb" id="lvprev"${cur === 0 && set === 0 ? " disabled" : ""} aria-label="${t("lvPrev")}">${ico.back}</button>
        <button type="button" class="lvb" id="lvtm" aria-label="${t("restLeft")}">${ico.timer}</button>
        <button type="button" class="lvmain${dn ? " undo" : ""}" id="lvdone">${dn ? ico.undo + " " + t(x.kind === "ex" ? "lvUndo" : "lvUndo2") : ico.check + " " + t(x.kind === "ex" ? "lvSetDone" : "lvDone")}</button>
        <button type="button" class="lvb" id="lvskip" aria-label="${t("lvSkip")}"${x.kind !== "ex" ? " disabled" : ""}>${ico.skip}</button>
        <button type="button" class="lvb" id="lvnext" aria-label="${t("lvNext")}">${ico.next}</button>`; };

    const draw = () => {
      box.innerHTML = `<header class="lvhd"><button type="button" class="lvb lvx" id="lvexit" aria-label="${t("back")}">${ico.back}</button>
          <button type="button" class="lvb lvmenu" id="lvmenu" aria-label="${t("lvList")}">${ico.menu}</button>
          <b class="lvwho" dir="auto">${esc(W.client || "")}</b><span class="lvpill2"><i></i>${t("lvLive")}</span></header>
        <div class="lvbody"><aside class="lvlist" id="lvlist"><h3 class="lvlh">${t("lvExercises")}</h3>${listHtml()}</aside><div class="lvshade" id="lvshade"></div>
          <section class="lvpane" id="lvpane">${paneHtml()}</section></div>
        <footer class="lvbar">${barHtml()}</footer>`;
      wire();
    };
    const go = (i, s) => { cur = Math.max(0, Math.min(steps.length - 1, i)); finished = false; notesOpen = false;
      set = steps[cur].kind === "ex" ? (s != null ? s : firstOpen(steps[cur].e)) : 0; draw(); box.querySelector("#lvpane").scrollTop = 0; };
    const nextStep = () => { const j = steps.findIndex((x, i) => i > cur && !stepDone(x)), k = j >= 0 ? j : steps.findIndex(x => !stepDone(x));
      if (k < 0) { finished = true; draw(); } else go(k); };
    const writeCur = (kg, rp, done) => { const e = steps[cur].e, a = setsOf(e), v = valsOf(e, set);
      a[set] = [kg != null ? kg : v[0], rp != null ? rp : v[1], done != null ? done : !!v[2]]; for (let i = 0; i < a.length; i++) if (!a[i]) a[i] = ["", "", false]; saveDraft(); };
    function wire() {
      const $ = q => box.querySelector(q);
      $("#lvexit").onclick = close;
      $("#lvmenu").onclick = () => box.classList.toggle("lvopen");
      $("#lvshade").onclick = () => box.classList.remove("lvopen");
      box.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { box.classList.remove("lvopen"); go(+b.dataset.go); });
      if (finished) { $("#lvsave").onclick = () => { const ok = C.doSave(score().sc); if (ok !== false) close(); };
        $("#lvbackto").onclick = () => go(steps.length - 1); return; }
      const x = steps[cur];
      $("#lvprev").onclick = () => { if (x.kind === "ex" && set > 0) { set--; draw(); } else if (cur > 0) { const p = steps[cur - 1]; go(cur - 1, p.kind === "ex" ? nSets(p.e) - 1 : 0); } };
      $("#lvnext").onclick = () => { if (cur < steps.length - 1) go(cur + 1); else { finished = true; draw(); } };
      $("#lvtm").onclick = () => restTimer(x.kind === "ex" ? restSec(x.e.rest) : 60);
      $("#lvdone").onclick = () => {
        if (x.kind !== "ex") { if (x.kind === "warm") draft.warm = !draft.warm; else draft.cardio = !draft.cardio; saveDraft(); if (stepDone(x)) nextStep(); else draw(); return; }
        const e = x.e, v = valsOf(e, set);
        if (v[2]) { writeCur(null, null, false); draw(); return; }
        delete draft.skip[e.key]; writeCur(v[0], v[1] || lo(e.reps), true);
        const more = firstOpen(e) !== set || !((setsOf(e)[firstOpen(e)] || [])[2]);
        if (doneN(e) < nSets(e)) { set = firstOpen(e); restTimer(restSec(e.rest)); draw(); }
        else { const lastOne = steps.every(stepDone); if (!lastOne) restTimer(restSec(e.rest)); setTimeout(nextStep, 450); draw(); }
      };
      if (x.kind !== "ex") return;
      const e = x.e;
      $("#lvskip").onclick = () => { draft.skip[e.key] = true; saveDraft(); nextStep(); };
      box.querySelectorAll("[data-set]").forEach(b => b.onclick = () => { set = +b.dataset.set; draw(); });
      box.querySelectorAll(".lvstep").forEach(st => { const inp = st.querySelector(".lvnum"), isKg = st.classList.contains("kg");
        const put = val => { if (isKg) writeCur(val, null, null); else writeCur(null, val, null); };
        st.querySelectorAll(".lvpm").forEach(b => b.onclick = () => { const cur0 = num(inp.value) || 0, d = +b.dataset.d, stp = isKg ? kgStep(d > 0 ? cur0 : Math.max(0, cur0 - 0.01)) : 1;
          let nv = Math.max(0, Math.round((cur0 + (d > 0 ? stp : -stp)) * 100) / 100); inp.value = isKg && nv === 0 ? "" : String(nv); put(inp.value); });
        inp.oninput = () => put(inp.value.trim()); });
      $("#lvadd").onclick = () => { draft.n[e.key] = nSets(e) + 1; saveDraft(); set = nSets(e) - 1; draw(); };
      $("#lvrm").onclick = () => { if (nSets(e) <= 1) return; draft.n[e.key] = nSets(e) - 1; (setsOf(e)).length = Math.min(setsOf(e).length, nSets(e)); saveDraft(); set = Math.min(set, nSets(e) - 1); draw(); };
      $("#lvnt").onclick = () => { notesOpen = !notesOpen; $(".lvnotes").classList.toggle("open", notesOpen); };
      $("#lvcn").oninput = ev => { draft.cn[e.key] = ev.target.value; saveDraft(); };
      const z = $("#lvzoom"); if (z) z.onclick = () => lightbox(photosOf(e), e.name);
      const pl = $("#lvplay"); if (pl) pl.onclick = () => { pl.outerHTML = `<div class="lvframe"><iframe src="https://www.youtube-nocookie.com/embed/${pl.dataset.id}?autoplay=1&playsinline=1&rel=0" title="${esc(e.name)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`; };
    }
    function close() { box.hidden = true; box.innerHTML = ""; box.classList.remove("lvopen"); document.body.classList.remove("inlive");
      try { sessionStorage.removeItem("amw-live"); } catch (e) {} C.redraw(); }
    draw();
  }
  function render(root, W, id, gender, onBack) {
    if (!W.days || !W.days.length) return renderDay(root, W, id, gender, onBack, "");
    let idx = 0;
    try { idx = +localStorage.getItem("amw-day:" + id) || 0; } catch (e) {}
    if (idx >= W.days.length) idx = 0;
    const go = (i, jump) => {
      try { localStorage.setItem("amw-day:" + id, String(i)); } catch (e) {}
      const D = W.days[i];
      const merged = { ...W, exercises: D.exercises || [], core: D.core || null, cardio: D.cardio || null, warmup: D.warmup || W.warmup,
        title: D.name || W.title, subtitle: D.subtitle || "", notes: [...(D.notes || []), ...(W.notes || [])] };
      const tabs = `<nav class="daytabs" aria-label="${t("days")}">${W.days.map((d, j) => `<button type="button" class="dtab${j === i ? " on" : ""}" data-day="${j}" aria-pressed="${j === i}"><b>${t("dayN", { n: j + 1 })}</b><small dir="ltr">${esc(d.name || "")}</small></button>`).join("")}</nav>${W.restNote ? `<p class="restnote" dir="ltr">${esc(W.restNote)}</p>` : ""}`;
      renderDay(root, merged, id + ":d" + i, gender, onBack, tabs, () => go(i, false));
      root.querySelectorAll(".dtab").forEach(b => b.addEventListener("click", () => go(+b.dataset.day, true)));
      if (jump) { const n = root.querySelector(".daytabs"); n && n.scrollIntoView({ block: "start" }); }
    };
    go(idx, false);
  }
  window.Workout = { render };
})();
