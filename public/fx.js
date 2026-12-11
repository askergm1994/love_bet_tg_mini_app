// Лёгкие анимации без библиотек: сердечки-«монетки» у баланса и сердечко после догадки.
// Если в системе включено «Уменьшить движение», вместо полёта просто меняем число.

const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const wait = ms => new Promise(r => setTimeout(r, ms));
const center = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.3s-7.6-4.7-10.1-9.4C.2 8.4 2.3 3.9 6.4 3.9c2.3 0 3.8 1.3 5.6 3.4 1.8-2.1 3.3-3.4 5.6-3.4 4.1 0 6.2 4.5 4.5 8-2.5 4.7-10.1 9.4-10.1 9.4z"/></svg>`;

// Плавно пересчитывает число на балансе.
function countTo(el, from, to, ms) {
  const t0 = performance.now();
  return new Promise(done => {
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      el.textContent = `${Math.round(from + (to - from) * (1 - Math.pow(1 - k, 2)))} ♥`;
      k < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
}

// «−70 ♥» / «+20 ♥» рядом с балансом.
function delta(bal, n) {
  const c = center(bal);
  const d = document.createElement("div");
  d.className = `fx-delta ${n < 0 ? "minus" : "plus"}`;
  d.textContent = `${n > 0 ? "+" : "−"}${Math.abs(n)} ♥`;
  d.style.left = `${c.x}px`; d.style.top = `${c.y + 18}px`;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1300);
}

// Сердечки летят по дуге от a к b, одно за другим, как монетки.
function flight(a, b, count, spend) {
  const lasts = [];
  for (let i = 0; i < count; i++) {
    const h = document.createElement("div");
    h.className = "fx-coin";
    h.innerHTML = HEART;
    h.style.left = `${a.x}px`; h.style.top = `${a.y}px`;
    document.body.appendChild(h);
    const dx = b.x - a.x + (Math.random() - .5) * 46, dy = b.y - a.y + (Math.random() - .5) * 20;
    const lift = spend ? -40 - Math.random() * 50 : 30 + Math.random() * 40; // монетка сначала подпрыгивает, потом падает
    const spin = (Math.random() - .5) * 120;
    const anim = h.animate([
      { transform: "translate(-50%,-50%) scale(.4)", opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * .25}px), calc(-50% + ${lift}px)) scale(1) rotate(${spin / 2}deg)`, opacity: 1, offset: .3 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${spend ? .5 : .8}) rotate(${spin}deg)`, opacity: spend ? 0 : .9 },
    ], { duration: 720, delay: i * 60, easing: "cubic-bezier(.45,0,.75,1)", fill: "both" });
    anim.onfinish = () => h.remove();
    lasts.push(anim.finished.catch(() => {}));
  }
  return Promise.all(lasts);
}

// Баланс меняется с from на to. target — куда «утекают» сердечки (кнопка покупки), иначе вниз экрана.
export async function balanceFx(from, to, target) {
  const bal = document.querySelector(".balance");
  if (!bal || from == null || from === to) return;
  const n = to - from;
  if (reduced()) { bal.textContent = `${to} ♥`; delta(bal, n); return; }
  const spend = n < 0;
  const a = center(bal);
  const far = target && document.body.contains(target) ? center(target) : { x: innerWidth / 2, y: innerHeight + 30 };
  const count = Math.max(4, Math.min(14, Math.round(Math.abs(n) / 6)));
  bal.classList.add(spend ? "fx-drain" : "fx-fill");
  delta(bal, n);
  bal.textContent = `${from} ♥`;
  await Promise.all([
    spend ? flight(a, far, count, true) : flight(far, a, count, false),
    countTo(bal, from, to, 600 + count * 60),
  ]);
  bal.classList.remove("fx-drain", "fx-fill");
}

// После догадки: угадал — сердечко всплывает, не угадал — трескается и разваливается.
export async function guessFx(el, hit) {
  if (!el) return;
  const c = center(el);
  const box = document.createElement("div");
  box.className = `fx-guess ${hit ? "hit" : "miss"}${reduced() ? " still" : ""}`;
  box.style.left = `${c.x}px`; box.style.top = `${c.y}px`;
  box.innerHTML = hit
    ? `<div class="whole">${HEART}</div>${reduced() ? "" : Array.from({ length: 6 }, (_, i) => `<i style="--a:${i * 60 + 30}deg">${HEART}</i>`).join("")}`
    : `<div class="half l">${HEART}</div><div class="half r">${HEART}</div>`;
  document.body.appendChild(box);
  await wait(reduced() ? 700 : 1000);
  box.remove();
}

// Счётчик «угадал / мимо»: короткий «прыжок» числа, которое изменилось.
export function bump(el) {
  if (!el || reduced()) return;
  el.classList.remove("fx-bump"); void el.offsetWidth; el.classList.add("fx-bump");
}
