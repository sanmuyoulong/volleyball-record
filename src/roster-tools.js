import { escapeHTML as esc, toast } from "./ui.js";
import { parseRosterText } from "./roster-import.js";
import { validateNumbers, playerId } from "./roster-changes.js";
import { repository } from "./console-repository.js";

const cacheKey = "volley-local-rosters-v1";
const cached = () => JSON.parse(localStorage.getItem(cacheKey) || "[]");
function snapshot(team) {
  const roster = team.roster.filter(p => p.number || p.name).map(({number,name,gender,libero}) =>
    ({number,name,gender,libero:!!libero}));
  validateNumbers(roster);
  if (!team.name || !roster.length) throw Error("请先填写队名和至少一名队员。");
  return {name:team.name,coach:team.coach || "",captain:team.captain || "",roster};
}

export function rememberTeam(team, favorite = false) {
  try {
    const saved = snapshot(team);
    if(favorite && cached().some(t=>t.favorite && t.name===saved.name) &&
      !confirm("更新本机常用球队「"+saved.name+"」的名单？")) return;
    const list = cached().filter(t => !(t.name === saved.name && t.favorite === favorite && (favorite || JSON.stringify(t.roster) === JSON.stringify(saved.roster))));
    list.unshift({...saved,favorite,at:new Date().toLocaleDateString()});
    let recent = 0;
    localStorage.setItem(cacheKey, JSON.stringify(list.filter(t => t.favorite || ++recent <= 20)));
    if (favorite) toast("已保存到本机常用球队。");
  } catch (err) { if (favorite) toast(err.message,"error"); }
}

export function dialog(title, body) {
  const box = document.createElement("dialog");
  box.className = "vr-dialog";
  box.setAttribute("aria-label",title);
  box.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="vr-close" aria-label="关闭">×</button></header>${body}`;
  document.body.append(box);
  box.querySelector(".vr-close").onclick = () => box.close();
  box.onclose = () => box.remove();
  box.showModal();
  return box;
}

export function bindRosterTools(slot, {getTeam, apply, max=14, liberos=2, save=true, pasteOnly=false}) {
  slot.innerHTML = `<button type="button" data-paste>粘贴名单</button>${pasteOnly?"":'<button type="button" data-reuse>常用 / 历史</button>'}${save?'<button type="button" data-favorite>存为常用</button>':""}`;
  slot.querySelector("[data-favorite]")?.addEventListener("click",()=>rememberTeam(getTeam(),true));
  slot.querySelector("[data-paste]").onclick=()=>open(false);
  slot.querySelector("[data-reuse]")?.addEventListener("click",()=>open(true));
  async function open(reuse) {
    const team = getTeam();
    const box = dialog(reuse?"复用球队名单":"粘贴名单",`
      <main>${reuse?'<select aria-label="选择球队" class="vr-source"><option value="">选择本机保存或历史比赛中的队伍</option></select>':
      '<textarea rows="5" aria-label="名单内容" placeholder="每行一人，可从微信或 Excel 复制&#10;8 张三 队长&#10;李四 9号&#10;12 王五 自由人"></textarea>'}
      <div class="vr-preview"></div>
      <p class="vr-error" role="alert"></p></main>
      <footer><span>${esc(team.name||"当前球队")} · 仅替换本队名单</span><button class="primary-button blue" disabled>确认带入</button></footer>`);
    const submit = box.querySelector("footer button"), error = box.querySelector(".vr-error");
    const preview = box.querySelector(".vr-preview");
    let result;
    const show = value => {
      result=value;
      const {players,errors=[],captain}=value;
      if(players.length>max) errors.push("该名单超过 "+max+" 人，请先精简。");
      if(!liberos && players.some(p=>p.libero)) errors.push("气排球不设自由人，请先核对名单。");
      try {validateNumbers(players);} catch(e){if(!errors.length)errors.push(e.message);}
      error.textContent=errors.join(" · ");
      submit.disabled=!!errors.length||!players.length;
      preview.innerHTML=players.length?`<strong>已识别 ${players.length} 人</strong><div>${players.map(p=>`<span><b>${esc(p.number)}</b> ${esc(p.name||"待补姓名")}${p.libero?" · L":""}${p.number===captain?" · C":""} ${esc(p.gender||"")}</span>`).join("")}</div>`:"";
    };
    submit.onclick=()=>{
      try {
        apply({...result,players:result.players.map(p=>({...p,pid:playerId()}))});
        box.close();
      } catch(e) {error.textContent=e.message;}
    };
    if(!reuse){
      const area=box.querySelector("textarea");
      area.oninput=()=>show(parseRosterText(area.value,{maximumPlayers:max,maximumLiberos:liberos}));
      area.focus();
      return;
    }
    const select=box.querySelector("select"), options=[];
    const add=(label,t)=>{
      if(!t?.roster?.some(p=>p.number))return;
      options.push(t);
      select.add(new Option(label+" · "+t.name+"（"+t.roster.filter(p=>p.number).length+" 人）",String(options.length)));
    };
    select.onchange=()=>{
      const t=options[Number(select.value)-1];
      show(t?{teamName:t.name,players:t.roster.filter(p=>p.number).map(({name,number,gender,libero})=>({name,number,gender,libero})),captain:t.captain,coach:t.coach}:{players:[]});
    };
    try {
      const local=cached();
      local.filter(t=>t.favorite).forEach(t=>add("常用",t));
      local.filter(t=>!t.favorite).forEach(t=>add("最近 "+t.at,t));
      const library=await repository.list("teams");
      library.filter(t=>!t.archived).forEach(t=>add("队伍库",t));
      const matches=await repository.list("matches");
      matches.filter(m=>!m.archived).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))).forEach(m=>
        m.teams?.forEach(t=>add(m.meta?.competition || "历史比赛",t)));
      if(!options.length)error.textContent="还没有可用名单。录入后可点击「存为常用」。";
    } catch {error.textContent="部分本机名单读取失败，请检查浏览器存储权限。";}
  }
}

// 原有表单作为唯一输入源，按需显示下一行，保留键盘录入和校验。
export function bindRows(root, rows, captain=null) {
  const fields = rows.map(row => ({
    row, number:row.querySelector('[name*="number-"]'), name:row.querySelector('[name*="name-"]')
  }));
  const refresh = () => {
    const filled = fields.filter(f=>f.number.value || f.name.value);
    const last = fields.findLastIndex(f=>f.number.value||f.name.value);
    fields.forEach((f,i)=>{
      f.row.hidden=i>last+1 && !f.row.contains(document.activeElement);
      const clear=f.row.querySelector("[data-clear-row]");
      if(clear)clear.hidden=!(f.number.value||f.name.value);
      const pin=f.row.querySelector("[data-captain]");
      if(pin)pin.setAttribute("aria-pressed",String(!!f.number.value && captain.value===f.number.value));
      const duplicate=f.number.value && filled.some(q=>q!==f&&q.number.value&&Number(q.number.value)===Number(f.number.value));
      f.number.setAttribute("aria-invalid",String(!!duplicate));
    });
    const count=root.querySelector(".vr-count");
    if(count) count.textContent=filled.length+" / "+fields.length+" 人";
  };
  fields.forEach(({row,number,name},i)=>{
    number.inputMode="numeric";
    number.maxLength=3;
    number.enterKeyHint=name.enterKeyHint="next";
    const pin=row.querySelector("[data-captain]");
    if(pin)pin.onclick=()=>{
      if(!number.value) return number.focus();
      captain.value=number.value;
      captain.dispatchEvent(new Event("input",{bubbles:true}));
      refresh();
    };
    for(const el of [number,name]) el.addEventListener("keydown",e=>{
      if(e.key!=="Enter" || e.isComposing)return;
      e.preventDefault();
      const next=el===number ? name : fields[i+1]?.number;
      if(next){next.closest(".roster-row,.statistics-roster-row").hidden=false;next.focus();next.select();}
      else el.blur();
    });
  });
  root.addEventListener("input",refresh);
  refresh();
  return refresh;
}
