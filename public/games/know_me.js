// Экран этапа «Узнай меня»: вопросы по одному, 4 варианта или число. Ответ сохраняется сразу,
// поэтому этап можно закрыть и продолжить позже.
export function playStage(root, v, ctx) {
  const t = ctx.t;
  const qs = v.questions;
  const answers = { ...(v.answers || {}) };
  let i = qs.findIndex(q => answers[q.q] == null);
  if (i < 0) i = qs.length; // всё отвечено — экран «Готово»
  const title = v.stage.kind === "self" ? t("about_you") : t("guess_choice", { name: v.partner ? ctx.esc(v.partner.name) : t("partner_word") });
  const hint = v.stage.kind === "self" ? t("hint_self") : t("hint_guess");

  const total = qs.filter(q => !q.bonus).length; // в счётчике только основные вопросы: «3/10»
  // Угадывание: сервер сразу говорит, угадал ли игрок; такую догадку уже не поменять.
  const guess = v.stage.kind === "guess";
  let live = guess && v.liveCheck; // партнёр ещё не ответил о себе — догадки проверятся в конце
  const checks = { ...(v.checks || {}) };
  let busy = false;
  const tally = () => { const c = Object.values(checks); return { hit: c.filter(x => x.hit).length, miss: c.filter(x => !x.hit).length }; };

  function render() {
    if (i >= qs.length) return finishScreen();
    const q = qs[i];
    const answered = qs.filter(x => answers[x.q] != null).length;
    const pct = Math.round((answered / qs.length) * 100);
    const counter = q.bonus ? t("spare_q") : t("q_of", { i: i + 1, n: total });
    // картинки показываем, только если они есть у всех 4 вариантов, иначе у всех эмодзи
    const pics = q.type === "choice" && q.options.every(o => o.img);
    const ck = guess ? checks[q.q] : null;
    const optCls = o => !ck ? (answers[q.q] === o.id ? "on" : "")
      : `locked ${answers[q.q] === o.id ? (ck.hit ? "hit" : "miss") : ck.right === o.id ? "right" : ""}`;
    const mark = o => !ck ? "" : answers[q.q] === o.id ? `<span class="mark">${ck.hit ? "✓" : "✗"}</span>` : ck.right === o.id ? `<span class="mark">✓</span>` : "";
    const body = q.type === "number" ? numberBody(q) : `<div class="options">${q.options.map(o => `
        <button class="option ${pics ? "pic" : ""} ${optCls(o)}" data-opt="${ctx.esc(o.id)}">${mark(o)}
          ${pics ? `<img src="${ctx.esc(o.img)}" alt="" loading="eager" decoding="async">` : `<span class="emoji">${o.emoji || ""}</span>`}
          <span class="label">${ctx.esc(o.label)}</span></button>`).join("")}</div>`;
    const canNext = q.type === "number" || answers[q.q] != null;
    root.innerHTML = `${ctx.header}<h1>${title}</h1>
      <div class="qhead"><span class="counter">${counter}</span><span class="muted">${t("left", { n: qs.length - answered })}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      ${live ? `<div class="tally"><span class="t-hit">❤️ ${t("t_hit")} <b id="th">${tally().hit}</b></span>
        <span class="t-miss">💔 ${t("t_miss")} <b id="tm">${tally().miss}</b></span></div>` : ""}
      ${i === 0 ? `<p class="muted">${hint}</p>` : ""}
      ${guess && !live && i === 0 ? `<p class="muted">${t("hint_guess_later")}</p>` : ""}
      ${q.bonus ? `<span class="bonus-tag">${t("tie_only")}</span>` : ""}
      <div class="qtext">${ctx.esc(q.text)}</div>${body}
      <div class="nav" style="margin-top:16px">${i > 0 ? `<button class="btn secondary" id="prev">${t("back")}</button>` : ""}
        ${canNext ? `<button class="btn big" id="next">${t("next")}</button>` : ""}</div>`;
    ctx.bind(root);
    root.querySelectorAll("[data-opt]").forEach(b => b.onclick = () => { if (!ck && !busy) save(q, b.dataset.opt); });
    const prev = root.querySelector("#prev");
    if (prev) prev.onclick = () => { i--; render(); };
    const next = root.querySelector("#next");
    if (q.type === "number") {
      const num = root.querySelector("#num"), rng = root.querySelector("#rng");
      num.oninput = () => (rng.value = num.value);
      rng.oninput = () => (num.value = rng.value);
      next.onclick = () => {
        const n = Number(num.value);
        if (num.value === "" || !Number.isInteger(n) || n < q.min || n > q.max) return ctx.toast(t("int_range", { min: q.min, max: q.max }));
        save(q, n);
      };
    } else if (next) next.onclick = () => { i++; render(); };
    // подгружаем картинки следующего вопроса заранее
    const nq = qs[i + 1];
    if (nq && nq.options) nq.options.forEach(o => { if (o.img) new Image().src = o.img; });
  }

  function numberBody(q) {
    const cur = answers[q.q] ?? "";
    const mid = cur === "" ? Math.round((q.min + q.max) / 2) : cur;
    return `<div class="number"><input type="number" id="num" inputmode="numeric" min="${q.min}" max="${q.max}" value="${cur}" placeholder="${q.min}–${q.max}">
      <input type="range" id="rng" min="${q.min}" max="${q.max}" value="${mid}"></div>`;
  }

  async function save(q, value) {
    ctx.haptic();
    busy = true;
    let r;
    try { r = await ctx.api("POST", "/answer", { q: q.q, value }); } catch (e) { busy = false; return; }
    answers[q.q] = String(value);
    if (guess && r && typeof r.hit === "boolean") {
      // показываем отметку на этом же вопросе, анимацию сердечка, потом сами идём дальше
      checks[q.q] = { hit: r.hit, right: r.right };
      live = true; // партнёр успел ответить о себе — дальше проверяем сразу
      render();
      ctx.haptic(r.hit ? "ok" : "bad");
      const el = root.querySelector(`[data-opt="${CSS.escape(String(value))}"]`);
      ctx.fx.bump(root.querySelector(r.hit ? "#th" : "#tm"));
      await ctx.fx.guessFx(el, r.hit);
      await new Promise(res => setTimeout(res, 250));
      busy = false;
      if (!el || !el.isConnected) return; // игрок уже ушёл с этого вопроса
    }
    busy = false;
    i = qs.indexOf(q) + 1;
    render();
  }

  // Последний ответ — и часть сразу отправляется: без лишнего экрана «Отправить».
  async function finishScreen() {
    root.innerHTML = `${ctx.header}<div class="card hero level"><div class="big">💌</div><h1>${t("sending")}</h1></div>`;
    try { ctx.done(await ctx.api("POST", "/finish-stage")); }
    catch (err) {
      root.innerHTML = `${ctx.header}<div class="card center"><p>${t("send_retry")}</p></div>
        <button class="btn big" id="finish">${t("send")}</button><button class="btn secondary" id="prev">${t("check")}</button>`;
      ctx.bind(root);
      root.querySelector("#prev").onclick = () => { i = 0; render(); };
      root.querySelector("#finish").onclick = () => finishScreen();
    }
  }

  render();
}
