// 球衣号可更正。旧存档首次在名单中分配身份，绝不按行号合并不同来源。
export const playerId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const key = n => /^\d{1,3}$/.test(String(n)) ? String(Number(n)) : String(n);
export function validateNumbers(rows) {
  const seen = new Set();
  for (const {number, name} of rows) {
    if (!number && !name) continue;
    if (!/^\d{1,3}$/.test(number)) throw Error("请填写 0–999 的整数号码。");
    if (seen.has(key(number))) throw Error(number + " 号重复，请核对或互换号码。");
    seen.add(key(number));
  }
}

export function canReopen(score) {
  const m = score.match, s = m?.sets?.[0];
  return !!s && m.sets.length === 1 && !m.ended && !s.ended && !m.endingPending &&
    !s.score.some(Boolean) && !s.rallies.length && !s.timeouts.flat().length && !s.substitutions.flat().length &&
    !s.liberoReplacements.flat().length && !m.sanctions.length && !m.auditLog.some(e => e.type !== "match");
}

function applyToRows(rows, changes) {
  const applied = new Map();
  for (const p of rows || []) {
    if (!p.number) continue;
    const edit = changes.find(c => c.before.pid && c.before.pid === p.pid) ||
      changes.find(c => key(c.before.number) === key(p.number) && c.before.name === p.name);
    if (!edit) continue;
    if (key(p.number) !== key(edit.before.number) || p.name !== edit.before.name) throw Error("关联名单信息不一致，请先核对该队员。");
    applied.set(key(p.number), edit);
    Object.assign(p, edit.after);
  }
  validateNumbers(rows || []);
  return applied;
}

function patchTeam(team, changes) {
  const map = applyToRows(team.roster, changes);
  team.captain = map.get(key(team.captain))?.after.number ?? team.captain;
  return map;
}

function patchMatch(m, side, number, team) {
  if (!m) return;
  const patch = (obj, fields) => {
    if (obj) for (const f of fields) if (obj[f] != null) obj[f] = number(obj[f]);
  };
  // 原始审计文字保留原貌，只修改比赛状态和可以恢复的历史快照。
  const text = s => s?.replace(/(\d+)(?=\s*号(?!位))/g, n => number(n));
  const sanctions = new Set(m.sanctions || []);
  for (const s of m.sets) {
    for (const field of ["lineups","onCourt"]) s[field][side] = s[field][side].map(number);
    for (const sub of s.substitutions[side]) patch(sub, ["out","in"]);
    s.subPairs[side] = Object.fromEntries(Object.entries(s.subPairs[side]).map(([starter,pair]) =>
      [number(starter), {...pair, substitute:number(pair.substitute)}]));
    patch(s.liberoState[side].active, ["libero","regular"]);
    for (const entry of s.liberoReplacements[side]) {
      patch(entry, ["libero","regular"]);
      entry.text = text(entry.text);
    }
    for (const record of s.sanctions || []) sanctions.add(record);
    for (const event of s.events) {
      if (event.teamIndex === side || (event.teamIndex == null && event.text?.startsWith(team) &&
        /^(?: 换人：| 自由人替换：|：| 得分| 因对方)/.test(event.text.slice(team.length)))) {
        event.text = team + text(event.text.slice(team.length));
      }
    }
  }
  for (const item of sanctions) if (item.teamIndex === side) item.target = text(item.target);
  const control = m.liberoControl?.[side];
  if (control) {
    control.unavailable = control.unavailable.map(number);
    for (const d of control.redesignations) patch(d, ["number","replaces"]);
  }
  if (m.endConfirmation?.teamCaptains) m.endConfirmation.teamCaptains[side] = number(m.endConfirmation.teamCaptains[side]);
}

function patchScore(score, side, edits, audit) {
  const team = score.teams[side];
  const map = patchTeam(team, edits);
  if (!map.size) return;
  const number = n => map.get(key(n))?.after.number ?? n;
  score.firstLineups[side] = score.firstLineups[side].map(number);
  const m = score.match;
  if (!m) return;
  (score.rosterLog ||= []).push(audit);
  patchMatch(m, side, number, team.name);
  for (const item of m.auditLog) patchMatch(item.before, side, number, team.name);
  const set = m.sets[m.currentSetIndex];
  m.auditLog.push({id:playerId(),type:"roster",label:team.name+" · "+audit.label,meta:audit,
    timestamp:audit.at,at:new Date(audit.at).toLocaleTimeString("zh-CN",{hour12:false}),score:set.score.join(":"),setNumber:set.number,reversible:false,before:null});
}

function patchStats(data, edits, audit) {
  const main = applyToRows(data.players, edits);
  const setters = applyToRows(data.setterStatistics.players, edits);
  const patchLedger = ledger => {
    if (ledger?.setterNumbers) ledger.setterNumbers = ledger.setterNumbers.map(n => n == null ? null :
      key(setters.get(key(n))?.after.number ?? n));
  };
  patchLedger(data.attackAttribution);
  for (const b of Object.values(data.setStatistics?.buckets || {})) patchLedger(b.attackAttribution);
  for (const entry of data.counterHistory || []) {
    const change = (entry.kind === "setter" ? setters : main).get(key(entry.number));
    if (change && entry.name === change.before.name) Object.assign(entry, {name:change.after.name,number:change.after.number});
    patchLedger(entry);
  }
  if (data.capture) data.capture.selectedNumber = "";
  if (main.size || setters.size) (data.rosterLog ||= []).push(audit);
}

// 只在草稿上修改，整场校验通过后由调用方一次性提交。
export function correctRoster(source, side, edits, reason) {
  if (!edits.length || !reason.trim()) throw Error("请填写更正内容和原因。");
  const next = structuredClone(source);
  const audit = {at:new Date().toISOString(),reason:reason.trim(),side,edits,
    label:"名单更正 · "+edits.map(c => c.before.number+" 号 "+(c.before.name || "待补姓名")+" → "+c.after.number+" 号 "+c.after.name).join("、")};
  if (next.scoring) patchScore(next.scoring, side, edits, audit);
  if (next.teams && next.teams[side] !== next.scoring?.teams[side]) patchTeam(next.teams[side], edits);
  const stats = next.statistics?.[side ? "away" : "home"];
  if (stats) patchStats(stats, edits, audit);
  return next;
}
