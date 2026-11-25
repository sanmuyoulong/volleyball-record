import { escapeHTML } from "./ui.js";

// Both the live scoresheet and the homepage use the same marks and hit targets.
export function pointCell(point, score, { team, name, writable, last = false, penalty = false }) {
  if (writable && point === score + 1) {
    return `<button class="point-cell next-point" type="button" data-sheet-team="${team}" aria-label="${escapeHTML(name)}得分，记录第 ${point} 分">${point}</button>`;
  }
  const classes = ["point-cell", point <= score && "marked", last && "last", penalty && "penalty"].filter(Boolean).join(" ");
  return `<span class="${classes}">${point}</span>`;
}
