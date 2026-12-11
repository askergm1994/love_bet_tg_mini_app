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

  function render() {
    if (i >= qs.length) return finishScreen();
    const q = qs[i];
    const pct = Math.round((i / qs.length) * 100);
    const body = q.type === "number" ? numberBody(q) : `<div class="options">${q.options.map(o => `
        <button class="option ${answers[q.q] === o.id ? "on" : ""}" data-opt="${o.id}">
          ${o.img ? `<img src="${ctx.esc(o.img)}" alt="">` : `<span class="emoji">${o.emoji || ""}</span>`}
          ${ctx.esc(o.label)}</button>`).join("")}</div>`;
    root.innerHTML = `${ctx.header}<h1>${title}</h1>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <p class="muted">Вопрос ${i + 1} из ${qs.length}${i === 0 ? " · " + hint : ""}</p>
      ${q.bonus ? `<span class="bonus-tag">Запасной вопрос — понадобится только при ничьей</span>` : ""}
      <div class="qtext">${ctx.esc(q.text)}</div>${body}
      <div class="nav" style="margin-top:16px">${i > 0 ? `<button class="btn secondary" id="prev">‹ Назад</button>` : ""}
        ${q.type === "number" ? `<button class="btn" id="next">Дальше</button>` : ""}</div>`;
    ctx.bind(root);
    root.querySelectorAll("[data-opt]").forEach(b => b.onclick = () => save(q, b.dataset.opt));
    const prev = root.querySelector("#prev");
    if (prev) prev.onclick = () => { i--; render(); };
    if (q.type === "number") {
      const num = root.querySelector("#num"), rng = root.querySelector("#rng");
      num.oninput = () => (rng.value = num.value);
      rng.oninput = () => (num.value = rng.value);
      root.querySelector("#next").onclick = () => {
        const n = Number(num.value);
        if (num.value === "" || !Number.isInteger(n) || n < q.min || n > q.max) return ctx.toast(`Введи целое число от ${q.min} до ${q.max}`);
        save(q, n);
      };
    }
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
