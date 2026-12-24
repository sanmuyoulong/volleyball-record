import { state, roman, isLiberoNumber, allDesignatedLiberoNumbers } from "./state.js";
import { scoreTeamOrder } from "./court-sides.js";
import { escapeHTML as esc } from "./ui.js";

export function rotationPositions(set, team) {
  const slots=set.onCourt[team];
  return slots.map((_,i)=>slots[(set.rotationIndex[team]+i)%slots.length]);
}

const preference="volley-rotation-collapsed";
export function courtHTML(set) {
  let opened=true;
  try { opened=localStorage.getItem(preference)!=="1"; } catch {}
  const order=scoreTeamOrder(set,state.scoreSidesSwapped);
  const half=(team, right)=>{
    const roster=state.teams[team], slots=rotationPositions(set,team);
    const points=slots.length===5 ? [[22,76],[78,83],[78,50],[78,17],[22,24]] :
      [[22,83],[78,83],[78,50],[78,17],[22,17],[22,50]];
    return `<section class="vr-half" data-club="${team}" aria-label="${esc(roster.name)}">${slots.map((n,i)=>{
      const [x,y]=points[i];
      const p=roster.roster.find(p=>p.number===n);
      const libero=isLiberoNumber(team,n), captain=roster.captain===n;
      const serving=!set.ended && set.servingTeam===team && !i && !libero;
      const role=[captain?"队长":"",libero?"自由人":"",serving?"发球":""].filter(Boolean).join(" · ");
      const active=set.liberoState?.[team]?.active;
      const sub=set.substitutions[team].findLast(change=>change.in===n);
      const entry=active?.libero===n ? "替换 "+active.regular+" 号" :
        sub ? "本队 "+sub.score+" 时换下 "+sub.out+" 号" : "首发";
      const detail=[roster.name,n+" 号 "+(p?.name||"待补姓名"),roman[i]+" 号位",role,entry].filter(Boolean).join(" · ");
      return `<button type="button" class="vr-player ${libero?"vr-libero":""} ${serving?"vr-serving":""}" style="left:${right?100-x:x}%;top:${right?100-y:y}%" data-pin="${team}-${esc(n)}" data-position="${i+1}" aria-label="${esc(detail)}" aria-pressed="false"><b>${esc(n)}${captain||libero?`<i>${captain?"C":""}${libero?"L":""}</i>`:""}</b><small>${roman[i]}</small></button>`;
    }).join("")}</section>`;
  };
  return `<details class="vr-rotation" ${opened?"open":""}><summary><b>场上位置</b><span>第 ${set.number} 局 · ${set.ended?"本局结束":esc(state.teams[set.servingTeam].name)+" 发球"}</span></summary>
    <div class="vr-field">${half(order[0],false)}${half(order[1],true)}<span class="vr-net">球网</span></div>
    <div class="vr-readout" aria-live="polite">点号码查看队员　·　C 队长${state.selectedRule==="air"?"":"　L 自由人"}</div></details>`;
}

export function bindCourt(root, previous) {
  const court=root.querySelector(".vr-rotation");
  court.ontoggle=()=>{if(court.isConnected)try{localStorage.setItem(preference,court.open?"0":"1");}catch{}};
  const buttons=court.querySelectorAll("[data-pin]");
  const animate=court.open && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  for(const pin of buttons){
    pin.onclick=()=>{
      buttons.forEach(b=>b.setAttribute("aria-pressed",String(b===pin)));
      court.querySelector(".vr-readout").textContent=pin.getAttribute("aria-label");
    };
    const old=previous.get(pin.dataset.pin);
    if(!old || !animate || !old.width)continue;
    const now=pin.getBoundingClientRect();
    const dx=old.x-now.x,dy=old.y-now.y;
    if(dx||dy)pin.animate([{translate:dx+"px "+dy+"px"},{translate:"0 0"}],{duration:300,easing:"ease-out"});
  }
}

export function bindLineups(root) {
  root.querySelectorAll(".lineup-card").forEach((card,t)=>{
    const slots=Array.from(card.querySelectorAll(".court-position input")).sort((a,b)=>Number(a.name.split("-").at(-1))-Number(b.name.split("-").at(-1)));
    const save=()=>card.querySelector("input").dispatchEvent(new Event("input",{bubbles:true}));
    const exclude=allDesignatedLiberoNumbers(t);
    const players=state.teams[t].roster.filter(p=>p.number && !exclude.includes(p.number));
    const old=state.match?.sets.at(-1);
    card.insertAdjacentHTML("beforeend",`<div class="vr-line-guide"><strong></strong>${old?'<button type="button" class="text-button">沿用上局首发</button>':""}</div>
      <div class="vr-picks">${players.map(p=>`<button type="button" aria-label="${esc(p.number+" 号 "+p.name)}">${esc(p.number)}</button>`).join("")}</div>
      <small class="vr-pick-hint">点号码依次填入，连续点两个已排位置可互换</small>`);
    const choices=card.querySelectorAll(".vr-picks button");
    let active=0,selected=null;
    function refresh(){
      slots.forEach((el,i)=>el.parentElement.classList.toggle("vr-selected",i===active));
      card.querySelector(".vr-line-guide strong").textContent="当前选中 "+roman[active]+" 号位";
      choices.forEach(b=>b.setAttribute("aria-pressed",String(slots.some(el=>el.value===b.textContent))));
    }
    function advance(){
      selected=null;
      const empty=slots.findIndex(el=>!el.value);
      active=empty<0?(active+1)%slots.length:empty;
      refresh();save();
    }
    slots.forEach((el,i)=>{
      el.maxLength=3;
      el.onfocus=()=>{active=i;refresh();};
      el.onclick=()=>{
        if(selected!==null && selected!==i && slots[selected].value && el.value){
          [el.value,slots[selected].value]=[slots[selected].value,el.value];
          selected=null;save();
        }else selected=i;
        active=i;refresh();el.select();
      };
      el.oninput=()=>{selected=null;refresh();};
    });
    choices.forEach(b=>b.onclick=()=>{
      const prev=slots.find(el=>el.value===b.textContent);
      if(prev)prev.value=slots[active].value;
      slots[active].value=b.textContent;
      advance();
    });
    if(old)card.querySelector(".vr-line-guide button").onclick=()=>{
      slots.forEach((el,i)=>el.value=exclude.includes(old.lineups[t][i])?"":old.lineups[t][i]);active=0;selected=null;refresh();
    };
    refresh();
  });
}
