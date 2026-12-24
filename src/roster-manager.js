import { dialog, rememberTeam } from "./roster-tools.js";
import { correctRoster, validateNumbers, playerId, canReopen } from "./roster-changes.js";
import { escapeHTML as esc, toast } from "./ui.js";
import { saveRecoverySnapshot } from "./state.js";

export function manageRoster({score, stats, update, reopen, initialSide=0}) {
  const ctx=window.__managedRecord;
  let side=stats ? Number(stats.meta.teamSide==="away") : initialSide;
  const source=()=>score ? {scoring:score} : {statistics:{[side?"away":"home"]:stats}};
  const team=()=>score ? score.teams[side] : {name:stats.meta[side?"awayTeam":"homeTeam"],roster:stats.players};
  const box=dialog(score?.match?.ended?"赛后名单纠错":"名单管理",`
    <main>
    <div class="vr-tabs">${score?score.teams.map((t,i)=>`<button data-side="${i}">${esc(t.name)}</button>`).join(""):esc(team().name)}</div>
    <section class="vr-edit"></section>
    <p class="vr-error" role="alert"></p></main>
    <footer></footer>`);
  const main=box.querySelector(".vr-edit"),footer=box.querySelector("footer"),error=box.querySelector(".vr-error");
  const fail=e=>{error.textContent=e.message;error.scrollIntoView({block:"nearest"});};
  const rows=()=>{
    const main=team().roster.filter(p=>p.number);
    return stats ? main.concat(stats.setterStatistics.players.filter(s=>s.number &&
      !main.some(p=>Number(s.number)===Number(p.number) && s.name===p.name))) : main;
  };
  const backupKey="volley-statistics-before-correction";
  function list() {
    error.textContent="";
    box.querySelectorAll("[data-side]").forEach(btn=>{
      btn.disabled=false;
      btn.setAttribute("aria-pressed",String(Number(btn.dataset.side)===side));
      btn.onclick=()=>{side=Number(btn.dataset.side);list();};
    });
    const set=score?.match.sets[score.match.currentSetIndex];
    const log=score ? (score.rosterLog||[]).filter(a=>a.side===side) : stats.rosterLog||[];
    main.innerHTML=`<p>修改误录信息会同步更新本场记录，不计入换人次数。</p>
      ${rows().map((p,i)=>`<button class="vr-person" data-index="${i}"><b>${esc(p.number)}</b><strong>${esc(p.name||"待补姓名")}</strong>
      <span>${stats?.setterStatistics.players.includes(p)?"独立二传 ":""}${p.libero?"自由人 ":""}${team().captain===p.number?"队长 ":""}${set?set.onCourt[side].includes(p.number)?"场上":"替补":""}</span><em>编辑</em></button>`).join("")}
      ${!rows().length?"<p>还没有可更正的队员，请先填写名单。</p>":""}
      ${log.length?`<details><summary>更正记录 · ${log.length}</summary>${[...log].reverse().map(a=>`<p>${esc(new Date(a.at).toLocaleString())} · ${esc(a.label)} · ${esc(a.reason)}</p>`).join("")}</details>`:""}`;
    main.querySelectorAll("[data-index]").forEach(b=>b.onclick=()=>edit(rows()[Number(b.dataset.index)]));
    footer.innerHTML=`<button class="ghost-button compact" data-keep>存为常用</button>
      ${score && canReopen(score) && reopen ? '<button class="primary-button blue" data-back>返回赛前修改</button>' : ""}
      ${ctx?.record.rosterBackup || (!ctx && stats && localStorage.getItem(backupKey)) ? '<button class="text-button" data-snapshot>导出上次更正前备份</button>':""}`;
    footer.querySelector("[data-keep]").onclick=()=>rememberTeam(team(),true);
    footer.querySelector("[data-back]")?.addEventListener("click",()=>{box.close();reopen();});
    footer.querySelector("[data-snapshot]")?.addEventListener("click",()=>{
      const a=document.createElement("a");
      const obj=ctx ? {type:"volley-console-backup",version:1,exportedAt:new Date().toISOString(),data:{teams:[],events:[],matches:[{...ctx.record.rosterBackup,tournamentId:null}],meta:[]}} :
        {type:"volley-technical-statistics",version:1,data:JSON.parse(localStorage.getItem(backupKey))};
      a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:"application/json"}));
      a.download="上次更正前-独立比赛.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    });
  }
  function edit(p) {
    box.querySelectorAll("[data-side]").forEach(b=>b.disabled=true);
    main.innerHTML=`<p>更正 ${esc(p.number)} 号 · ${esc(p.name||"待补姓名")}</p>
      <div class="vr-fields"><label>球衣号码<input inputmode="numeric" maxlength="3" value="${esc(p.number)}"></label>
      <label>姓名<input maxlength="50" value="${esc(p.name)}"></label></div>
      <label>更正原因<input maxlength="100" placeholder="例如，报名表号码误录"></label>
      <div class="vr-preview"></div>`;
    const [number,name,reason]=main.querySelectorAll("input"),preview=main.querySelector(".vr-preview");
    footer.innerHTML='<button class="ghost-button" data-cancel>返回名单</button><button class="primary-button blue" data-confirm>确认更正</button>';
    footer.querySelector("[data-cancel]").onclick=list;
    const submit=footer.querySelector("[data-confirm]");
    let edits=[];
    const refresh=()=>{
      error.textContent="";
      const n=number.value.trim(),v=name.value.trim();
      const population=team().roster.includes(p)?team().roster:stats.setterStatistics.players;
      const pair=population.find(q=>q!==p && q.number && n && Number(q.number)===Number(n));
      const editOf=(q,num,label)=>({before:{pid:q.pid,number:q.number,name:q.name},after:{pid:q.pid||playerId(),number:num,name:label}});
      edits=[editOf(p,n,v)];
      if(pair)edits.push(editOf(pair,p.number,pair.name));
      preview.innerHTML=edits.map(({before,after})=>`<p>${esc(before.number)} 号 ${esc(before.name)} → <b>${esc(after.number)} 号 ${esc(after.name)}</b></p>`).join("")+
        (pair?'<label class="vr-swap"><input type="checkbox"> 该号码已占用，确认互换两人号码</label>':"")+
        '<p>保留比分、轮次和已记录的数据。保存前会自动备份。</p>';
      submit.textContent=pair?"确认互换":"确认更正";
    };
    preview.onchange=()=>{error.textContent="";};
    number.oninput=name.oninput=refresh;
    refresh();number.select();
    submit.onclick=async()=>{
      try {
        if(!name.value.trim() || !number.value.trim())throw Error("请补全姓名和号码。");
        if(name.value.trim()===p.name && number.value.trim()===p.number)throw Error("尚未修改。");
        if(edits.length>1 && !preview.querySelector("input").checked)throw Error("号码已占用，请勾选互换或使用其他号码。");
        validateNumbers(edits.map(e=>e.after));
        const why=reason.value.trim();
        const changes=structuredClone(edits);
        const change=record=>correctRoster(record,side,changes,why);
        submit.disabled=true;
        const next=change(source());
        let value=score?next.scoring:next.statistics[side?"away":"home"];
        if(ctx) {
          box.inert=true;
          try {value=await ctx.commitRoster(change);} finally {box.inert=false;}
        }
        else if(score) {
          if(!saveRecoverySnapshot("名单更正前",true))throw Error("未能保存快照，请先导出备份并释放空间。");
        } else localStorage.setItem(backupKey,JSON.stringify(stats));
        update(value);
        box.close();
        toast("名单已更正，原有数据已保留。");
      } catch(e){submit.disabled=false;fail(e);}
    };
  }
  list();
}
