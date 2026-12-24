import { mountScoreStrip } from "./home-stage.js";

const stage = document.querySelector("[data-demo-stage]");
const teams = ["海风队", "山城队"];
const goals = [stage.querySelector("[data-demo-point]"), stage.querySelector("[data-away-point]")];
const numbers = [stage.querySelector("[data-demo-score]"), stage.querySelector("[data-away-score]")];
const feedback = stage.querySelector("[data-demo-event]");
const serve = stage.querySelector("[data-demo-serve]");
const lines = stage.querySelector("[data-demo-lines]");
const strip = mountScoreStrip(lines, () => point(0));
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let scores = [18, 17];
let server = 0;

function paint() {
  strip.set(scores);
  serve.textContent = teams[server] + "发球";
  scores.forEach((score, team) => {
    numbers[team].textContent = score;
    goals[team].disabled = score >= 24;
  });
}
function stop() {
  strip.stop();
}
function point(team) {
  stop();
  if (scores[team] >= 24) return;
  const keepsServe = server === team;
  server = team;
  scores[team]++;
  paint();
  feedback.textContent = scores.every(score => score >= 24)
    ? "演示结束，可重播"
    : teams[team] + (keepsServe ? "得分，继续发球" : "得分，轮转发球");
  numbers[team].getAnimations().forEach(animation => animation.cancel());
  if (!motion.matches) numbers[team].animate([
    { transform: "translateY(5px)", opacity: .55 },
    { transform: "translateY(-2px)", color: team ? "#ffbd88" : "#8ecfff", offset: .45 },
    { transform: "none", opacity: 1 }
  ], { duration: 300, easing: "ease-out" });
}
function play() {
  stop();
  scores = [18, 17];
  server = 0;
  paint();
  feedback.textContent = "点击彩色格，试记一分";
  strip.replay();
}
goals.forEach((button, team) => button.onclick = () => point(team));
lines.onclick = event => {
  const cell = event.target.closest("[data-sheet-team]");
  if (cell) {
    const team = Number(cell.dataset.sheetTeam);
    const keyboard = cell.matches(":focus-visible");
    point(team);
    if (keyboard) requestAnimationFrame(() => (lines.querySelector(`[data-sheet-team="${team}"]`) || stage.querySelector("[data-demo-reset]")).focus());
  }
};
stage.addEventListener("pointerdown", stop);
stage.addEventListener("focusin", stop);
stage.querySelector("[data-demo-reset]").onclick = play;
motion.addEventListener("change", () => {
  stop();
  numbers.forEach(number => number.getAnimations().forEach(animation => animation.cancel()));
});
paint();
