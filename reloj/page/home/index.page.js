import * as hmUI from "@zos/ui";
import { Vibrator, VIBRATOR_SCENE_STRONG_REMINDER, VIBRATOR_SCENE_SHORT_MIDDLE } from "@zos/sensor";
import { setPageBrightTime, pauseDropWristScreenOff } from "@zos/display";
import { DAYS } from "../../utils/data";

// Pantalla redonda de 480 x 480
const ORANGE = 0xff7a33, WHITE = 0xffffff, GREY = 0x9a958c, GREEN = 0x2f9e5a, DARK = 0x2a2826, BLUE = 0x5b9bd5;
const KIND_LABEL = { warm: "ENTRADA EN CALOR", main: "PRINCIPAL", bi: "BISERIE", core: "CORE · PLUS", cardio: "CINTA · PLUS", extra: "EXTRA · PLUS" };

// Arma la lista de pasos del día: cada serie es un paso.
// Biseries y circuitos de entrada en calor van intercalados (A1, B1, A2, B2...).
function buildSteps(day) {
  const steps = [];
  day.blocks.forEach((b) => {
    const interleave = b.kind === "bi" || (b.kind === "warm" && b.circuit);
    const total = (e) => e.reps.length;
    if (interleave) {
      const n = Math.max(...b.ex.map(total));
      for (let i = 0; i < n; i++) b.ex.forEach((e) => { if (i < total(e)) steps.push({ b, e, i }); });
    } else {
      b.ex.forEach((e) => { for (let i = 0; i < total(e); i++) steps.push({ b, e, i }); });
    }
  });
  return steps;
}
const fmt = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const target = (e, i) => {
  const r = e.reps[i];
  return /^[\d–-]+$/.test(r) ? r + " reps" : r;
};

let widgets = [];
let timer = null;
let vibrator = null;
const state = { day: null, steps: [], pos: 0, restLeft: 0 };

function clear() {
  if (timer) { clearTimeout(timer); timer = null; }
  widgets.forEach((w) => hmUI.deleteWidget(w));
  widgets = [];
}
function add(type, opts) { const w = hmUI.createWidget(type, opts); widgets.push(w); return w; }
function text(x, y, w, h, size, color, str, wrap) {
  return add(hmUI.widget.TEXT, {
    x, y, w, h, text_size: size, color, text: str,
    align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
    text_style: wrap ? hmUI.text_style.WRAP : hmUI.text_style.ELLIPSIS,
  });
}
function button(x, y, w, h, label, color, onClick, size) {
  return add(hmUI.widget.BUTTON, {
    x, y, w, h, radius: Math.floor(h / 2), text: label, text_size: size || 32, color: WHITE,
    normal_color: color, press_color: DARK, click_func: onClick,
  });
}
function buzz(mode) {
  try { if (!vibrator) vibrator = new Vibrator(); vibrator.setMode(mode); vibrator.start(); } catch (e) {}
}
function keepScreenOn(ms) {
  try { setPageBrightTime({ brightTime: ms }); } catch (e) {}
  try { pauseDropWristScreenOff({ duration: ms }); } catch (e) {}
}

// ---------- pantallas ----------
function showDays() {
  clear();
  text(90, 40, 300, 50, 30, ORANGE, "RUTINA");
  DAYS.forEach((d, i) => button(80, 105 + i * 84, 320, 70, d.name, DARK, () => startDay(i), 30));
}
function startDay(i) {
  state.day = DAYS[i];
  state.steps = buildSteps(state.day);
  state.pos = 0;
  showStep();
}
function showStep() {
  clear();
  keepScreenOn(60000);
  if (state.pos >= state.steps.length) return showDone();
  const { b, e, i } = state.steps[state.pos];
  const plus = b.kind === "core" || b.kind === "cardio" || b.kind === "extra";
  text(90, 34, 300, 36, 24, plus ? BLUE : GREY, (state.pos + 1) + "/" + state.steps.length + " · " + KIND_LABEL[b.kind]);
  text(40, 72, 400, 112, 36, WHITE, e.name, true);
  text(90, 186, 300, 36, 26, GREY, e.reps.length > 1 ? "Serie " + (i + 1) + " de " + e.reps.length : "");
  text(60, 222, 360, 76, 60, ORANGE, target(e, i));
  text(70, 298, 340, 36, 22, GREY, e.note || (e.rest ? "Descanso " + fmt(e.rest) : ""));
  button(24, 210, 56, 56, "<", DARK, () => { if (state.pos > 0) { state.pos--; showStep(); } }, 36);
  button(400, 210, 56, 56, ">", DARK, () => { state.pos++; showStep(); }, 36);
  button(110, 345, 260, 80, "HECHA", GREEN, () => done(), 34);
}
function done() {
  const { e } = state.steps[state.pos];
  state.pos++;
  if (e.rest > 0 && state.pos < state.steps.length) showRest(e.rest);
  else showStep();
}
function showRest(sec) {
  clear();
  state.restLeft = sec;
  keepScreenOn((sec + 20) * 1000);
  text(90, 50, 300, 40, 28, GREY, "DESCANSO");
  const big = text(40, 105, 400, 140, 110, ORANGE, fmt(sec));
  const nx = state.steps[state.pos];
  text(50, 250, 380, 80, 26, WHITE, "Sigue: " + nx.e.name + (nx.e.reps.length > 1 ? " · serie " + (nx.i + 1) : ""), true);
  button(80, 345, 150, 72, "+15\"", DARK, () => { state.restLeft += 15; keepScreenOn((state.restLeft + 20) * 1000); big.setProperty(hmUI.prop.TEXT, fmt(state.restLeft)); }, 30);
  button(250, 345, 150, 72, "Saltar", DARK, () => showStep(), 30);
  const tick = () => {
    state.restLeft--;
    if (state.restLeft <= 0) { buzz(VIBRATOR_SCENE_STRONG_REMINDER); showStep(); return; }
    if (state.restLeft === 3) buzz(VIBRATOR_SCENE_SHORT_MIDDLE);
    big.setProperty(hmUI.prop.TEXT, fmt(state.restLeft));
    timer = setTimeout(tick, 1000);
  };
  timer = setTimeout(tick, 1000);
}
function showDone() {
  clear();
  text(60, 140, 360, 80, 44, GREEN, "¡Día completo!");
  text(60, 220, 360, 50, 26, GREY, state.day.name);
  button(110, 320, 260, 76, "Volver", DARK, () => showDays(), 32);
}

Page({
  build() { showDays(); },
  onDestroy() { clear(); try { vibrator && vibrator.stop(); } catch (e) {} },
});
