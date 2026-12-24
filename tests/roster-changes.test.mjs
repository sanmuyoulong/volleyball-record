import test from "node:test";
import assert from "node:assert/strict";
import { parseRosterText } from "../src/roster-import.js";
import { correctRoster, canReopen } from "../src/roster-changes.js";
import { initialState, createSet } from "../src/state.js";
import { normalizeStatistics, sampleStatistics, adjustStatistic } from "../src/statistics-state.js";
import { undoCounterChange } from "../src/statistics-history.js";

const change = (number, name, next) => ({before:{number,name},after:{number:next,name,pid:"user-"+number}});
const swap = [change("1","程野","2"),change("2","陆骁","1")];

test("微信格式、中英文分隔、身份和仅号码名单",()=>{
  const data=parseRosterText("８号：沈舟 队长\n唐越 12号 自由人\n9，陈明 女\n6");
  assert.deepEqual(data.errors,[]);
  assert.equal(data.captain,"8");
  assert.deepEqual(data.players.map(p=>p.number),["8","12","9","6"]);
  assert.equal(data.players[1].name,"唐越");
  assert.ok(data.players[1].libero);
  assert.equal(data.players[2].gender,"女");
  assert.equal(data.players[3].name,"");
});
test("保留 Excel 表头、反序列，拒绝等价重号和歧义行",()=>{
  assert.equal(parseRosterText("姓名\t号码\t性别\n陈明\t7\t男").players[0].number,"7");
  assert.match(parseRosterText("8 张三\n08 李四").errors[0],/重复/);
  assert.ok(parseRosterText("7 张三 2").errors.length);
  assert.ok(parseRosterText("7 王五 L",{maximumLiberos:0}).errors.length);
});
function fixture(){
  const scoring=initialState(), data=sampleStatistics();
  const lineup=["1","2","3","4","5","6"];
  scoring.teams.forEach((team,i)=>{
    team.name=i?"客队":"主队";team.captain="1";
    team.roster=data.players.map(({name,number})=>({number,name}));
  });
  scoring.firstLineups=[lineup.slice(),lineup.slice()];
  const set=createSet(1,scoring.firstLineups,0);
  scoring.match={sets:[set],currentSetIndex:0,auditLog:[],sanctions:[],liberoControl:[{unavailable:["1"],redesignations:[{number:"2",replaces:"1"}]},{}]};
  return {scoring,teams:structuredClone(scoring.teams),statistics:{home:data,away:sampleStatistics()}};
}
test("更正同步首发、跨局换人、自由人、队长、判罚和撤销快照，不污染对手",()=>{
  const record=fixture(),m=record.scoring.match,set=m.sets[0];
  assert.ok(canReopen(record.scoring));
  set.score=[10,8];
  assert.ok(!canReopen(record.scoring));
  set.subPairs[0]={"1":{substitute:"8",returned:false}};
  set.substitutions[0].push({out:"1",in:"8",score:"10:8"});
  set.liberoState[0].active={regular:"1",libero:"2"};
  set.liberoReplacements[0].push({regular:"1",libero:"2",text:"2 号替换 1 号"});
  const card={teamIndex:0,target:"1 号球员"};
  m.sanctions.push(card);set.sanctions.push(card);
  m.auditLog.push({before:structuredClone(m)});
  m.sets.push(structuredClone(set));
  m.endConfirmation={teamCaptains:["1","1"]};
  const out=correctRoster(record,0,swap,"误录");
  const result=out.scoring.match;
  assert.deepEqual(out.scoring.firstLineups[0].slice(0,2),["2","1"]);
  assert.deepEqual(result.endConfirmation.teamCaptains,["2","1"]);
  assert.equal(out.teams[0].captain,"2");
  assert.equal(result.sanctions[0].target,"2 号球员");
  assert.equal(result.liberoControl[0].redesignations[0].number,"1");
  for(const s of [...result.sets,result.auditLog[0].before.sets[0]]){
    assert.deepEqual(s.score,[10,8]);assert.equal(s.subPairs[0]["2"].substitute,"8");
    assert.equal(s.substitutions[0][0].out,"2");
    assert.equal(s.liberoState[0].active.libero,"1");
    assert.equal(s.liberoReplacements[0][0].text,"1 号替换 2 号");
    assert.deepEqual(s.onCourt[0].slice(0,2),["2","1"]);
    assert.deepEqual(s.onCourt[1].slice(0,2),["1","2"]);
  }
  assert.equal(record.teams[0].captain,"1");
  assert.deepEqual(out.statistics.away,record.statistics.away);
});
test("更正二传后分局进攻归属和撤销仍能恢复",()=>{
  const record=fixture(), stats=record.statistics.home;
  stats.setStatistics.selected="2";stats.attackAttribution.activeSetter=0;
  adjustStatistic(stats,2,"attack","success",1);
  const out=correctRoster(record,0,swap,"误录");
  const s=normalizeStatistics(JSON.parse(JSON.stringify(out.statistics.home)));
  assert.equal(s.setterStatistics.players[0].number,"2");
  assert.equal(s.players[0].number,"2");
  assert.equal(s.players[0].counts.attack.success,14);
  assert.equal(s.setStatistics.buckets["2"].attackAttribution.rows[2].success.at(-1).setter,0);
  assert.equal(undoCounterChange(s).row,2);
  assert.equal(s.players[2].counts.attack.success,8);
  assert.equal(s.rosterLog[0].reason,"误录");
});
test("关联名单冲突或者缺失原因时不修改原记录",()=>{
  const initial=fixture(), before=structuredClone(initial);
  assert.throws(()=>correctRoster(initial,0,[swap[0]],"误录"),/重复/);
  assert.throws(()=>correctRoster(initial,0,swap," "),/原因/);
  assert.deepEqual(initial,before);
});
