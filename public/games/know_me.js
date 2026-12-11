// Экран этапа «Узнай меня»: вопросы по одному, 4 варианта или число. Ответ сохраняется сразу,
// поэтому этап можно закрыть и продолжить позже.
export function playStage(root, v, ctx) {
  const qs = v.questions;
  const answers = { ...(v.answers || {}) };
  let i = qs.findIndex(q => answers[q.q] == null);
  if (i < 0) i = qs.length; // всё отвечено — экран «Готово»
  const title = v.stage.kind === "self" ? "Расскажи о себе" : `Угадай выбор: ${ctx.esc(v.partner.name)}`;
  const hint = v.stage.kind === "self" ? "Отвечай честно — партнёр будет угадывать твои ответы. Он их не увидит до конца игры."
    : "Выбирай то, что, по-твоему, выбрал(а) партнёр.";

  const total = qs.filter(q => !q.bonus).length; // в счётчике только основные вопросы: «3/10»

  function render() {
    if (i >= qs.length) return finishScreen();
    const q = qs[i];
    const answered = qs.filter(x => answers[x.q] != null).length;
    const pct = Math.round((answered / qs.length) * 100);
    const counter = q.bonus ? "Запасной вопрос" : `Вопрос ${i + 1}/${total}`;
    // картинки показываем, только если они есть у всех 4 вариантов, иначе у всех эмодзи
    const pics = q.type === "choice" && q.options.every(o => o.img);
    const body = q.type === "number" ? numberBody(q) : `<div class="options">${q.options.map(o => `
        <button class="option ${pics ? "pic" : ""} ${answers[q.q] === o.id ? "on" : ""}" data-opt="${ctx.esc(o.id)}">
          ${pics ? `<img src="${ctx.esc(o.img)}" alt="" loading="eager" decoding="async">` : `<span class="emoji">${o.emoji || ""}</span>`}
          <span class="label">${ctx.esc(o.label)}</span></button>`).join("")}</div>`;
    const canNext = q.type === "number" || answers[q.q] != null;
    root.innerHTML = `${ctx.header}<h1>${title}</h1>
      <div class="qhead"><span class="counter">${counter}</span><span class="muted">осталось ${qs.length - answered}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      ${i === 0 ? `<p class="muted">${hint}</p>` : ""}
      ${q.bonus ? `<span class="bonus-tag">Понадобится только при ничьей</span>` : ""}
      <div class="qtext">${ctx.esc(q.text)}</div>${body}
      <div class="nav" style="margin-top:16px">${i > 0 ? `<button class="btn secondary" id="prev">‹ Назад</button>` : ""}
        ${canNext ? `<button class="btn" id="next">Дальше ›</button>` : ""}</div>`;
    ctx.bind(root);
    root.querySelectorAll("[data-opt]").forEach(b => b.onclick = () => save(q, b.dataset.opt));
    const prev = root.querySelector("#prev");
    if (prev) prev.onclick = () => { i--; render(); };
    const next = root.querySelector("#next");
    if (q.type === "number") {
      const num = root.querySelector("#num"), rng = root.querySelector("#rng");
      num.oninput = () => (rng.value = num.value);
      rng.oninput = () => (num.value = rng.value);
      next.onclick = () => {
        const n = Number(num.value);
        if (num.value === "" || !Number.isInteger(n) || n < q.min || n > q.max) return ctx.toast(`Введи целое число от ${q.min} до ${q.max}`);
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
    try { await ctx.api("POST", "/answer", { q: q.q, value }); } catch (e) { return; }
    answers[q.q] = String(value);
    i++;
    render();
  }

  function finishScreen() {
    root.innerHTML = `${ctx.header}<h1>Готово!</h1>
      <div class="card center"><div style="font-size:48px">💌</div><p>Все ответы сохранены. Отправляем? После этого изменить их будет нельзя.</p></div>
      <button class="btn" id="finish">Отправить ответы</button>
      <button class="btn secondary" id="prev">‹ Проверить ответы</button>`;
    ctx.bind(root);
    root.querySelector("#prev").onclick = () => { i = 0; render(); };
    root.querySelector("#finish").onclick = async e => {
      e.target.disabled = true;
      try { ctx.done(await ctx.api("POST", "/finish-stage")); } catch (err) { e.target.disabled = false; }
    };
  }

  render();
}
