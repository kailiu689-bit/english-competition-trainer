import { labels, type Question, type State } from './model.ts';
const object = (x:unknown): x is Record<string,unknown> => !!x && typeof x==='object' && !Array.isArray(x);
const finite = (x:unknown): x is number => typeof x==='number' && Number.isFinite(x) && x>=0;
const integer = (x:unknown): x is number => finite(x) && Number.isInteger(x);
const str = (x:unknown): x is string => typeof x==='string' && x.length<=3000;
const stringList = (x:unknown): x is string[] => Array.isArray(x) && x.every(str);
const id = (x:unknown): x is string => str(x) && /^[A-Za-z0-9-]{1,80}$/.test(x);
const track = (x:unknown) => x==='A' || x==='B';
const date = (x:unknown) => str(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x));
const media = (x:unknown) => object(x) && id(x.key) && str(x.alt);
const options = (x:unknown): x is unknown[] => Array.isArray(x) && x.every(o=>str(o)||media(o));
const pick = (x:unknown,n:number) => integer(x) && x<n;
const picks = (x:unknown,n:number,m:number) => Array.isArray(x) && x.length===m && new Set(x).size===m && x.every(v=>pick(v,n));
export function questionShape(q:unknown): q is Question {
  if (!object(q) || !id(q.id) || !str(q.kind) || !Object.hasOwn(labels,q.kind) || !pick(q.level,3) ||
    !pick(q.unit,7) || !str(q.prompt) || !str(q.skill) || !str(q.explanation) ||
    (q.text!==undefined && !str(q.text)) || (q.image!==undefined && !media(q.image)) ||
    (q.audio!==undefined && (!id(q.audio)||!str(q.script)))) return false;
  if (q.mode==='choice') return options(q.options) && pick(q.correct,q.options.length);
  if (q.mode==='spelling') return str(q.correct) && (q.prefix===undefined || str(q.prefix));
  if(q.mode==='fill') return stringList(q.correct) && Array.isArray(q.fields) && q.correct.length===q.fields.length &&
    q.fields.every(f=>object(f)&&str(f.label)&&(f.prefix===undefined||str(f.prefix))&&(f.suffix===undefined||str(f.suffix)));
  if (q.mode==='order') return stringList(q.tokens) && stringList(q.correct) && q.tokens.length===q.correct.length;
  if (q.mode==='hotspot') return Array.isArray(q.spots) && q.spots.every(s=>object(s)&&id(s.label)&&finite(s.x)&&finite(s.y)&&s.x<=100&&s.y<=100) && pick(q.correct,q.spots.length);
  if (q.mode==='match'||q.mode==='pairs') return stringList(q.terms) && options(q.targets) && picks(q.correct,q.targets.length,q.terms.length);
  if (q.mode==='dialogue') return stringList(q.lines) && stringList(q.options) && picks(q.correct,q.options.length,q.lines.filter(l=>l.endsWith('___')).length);
  return false;
}
function records(x:unknown, check:(x:unknown)=>boolean) {
  return object(x) && Object.entries(x).every(([k,v])=>id(k) && check(v));
}
function answer(x:unknown) {
  return object(x) && (x.errors===undefined || integer(x.errors)) && (x.fields===undefined || stringList(x.fields)) &&
    (str(x.value)||integer(x.value)||(Array.isArray(x.value)&&x.value.every(v=>v===null||integer(v))));
}
function session(s:unknown): s is Record<string,unknown> {
  return object(s) && id(s.id) && track(s.track) && ['exam','practice','review'].some(v=>v===s.mode)
    && Array.isArray(s.questions) && s.questions.length>0 && s.questions.every(questionShape)
    && new Set(s.questions.map(q=>q.id)).size===s.questions.length && pick(s.index,s.questions.length)
    && finite(s.started) && (s.deadline===null || finite(s.deadline)) && (s.mode==='exam' ? finite(s.deadline) : s.deadline===null)
    && finite(s.paused) && (s.pausedAt===null || finite(s.pausedAt)) && finite(s.visitedAt)
    && records(s.answers,answer) && records(s.plays,integer) && Array.isArray(s.failed) && s.failed.every(id)
    && records(s.elapsedByQuestion,finite);
}
export function decodeBackup(data:string): Pick<State,'history'|'mistakes'|'dailyMinutes'> {
  const x:unknown = JSON.parse(data);
  if (!object(x)||x.app!=='english-competition-trainer'||![1,2].some(version=>version===x.version)||
    !Array.isArray(x.history)||!x.history.every(r=>session(r) && finite(r.ended) && finite(r.elapsed)
      && integer(r.correct) && r.correct <= (r.questions as unknown[]).length && ['finished','abandoned','audio','system'].some(v=>v===r.status)) ||
    !records(x.mistakes,m=>object(m)&&questionShape(m.question)&&track(m.track)&&date(m.first)&&date(m.due)&&
      integer(m.streak)&&m.streak<=3&&integer(m.misses)&&(m.lastSuccess===undefined||date(m.lastSuccess)))) {
    throw new Error('备份格式不正确，原有记录保持不变。');
  }
  return {history:x.history,mistakes:x.mistakes,dailyMinutes:integer(x.dailyMinutes)&&x.dailyMinutes>=5&&x.dailyMinutes<=60?x.dailyMinutes:undefined} as Pick<State,'history'|'mistakes'|'dailyMinutes'>;
}

function canonical(value:unknown): string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(object(value))return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort()
    .map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value)??'null';
}
export function mergeBackup(state:State,incoming:ReturnType<typeof decodeBackup>) {
  const history=new Map(state.history.map(r=>[r.id,r]));
  const mistakes=new Map(Object.entries(state.mistakes));
  const counts={added:0,duplicate:0,conflict:0};
  const merge=<T>(map:Map<string,T>,key:string,value:T)=>{
    if(!map.has(key)){map.set(key,value);counts.added++;return;}
    if(canonical(map.get(key))===canonical(value))counts.duplicate++;
    else counts.conflict++;
  };
  incoming.history.forEach(r=>merge(history,r.id,r));
  Object.entries(incoming.mistakes).forEach(([key,value])=>merge(mistakes,key,value));
  return {counts,state:{...state,history:[...history.values()].sort((a,b)=>b.ended-a.ended),
    mistakes:Object.fromEntries(mistakes),dailyMinutes:state.dailyMinutes??incoming.dailyMinutes}};
}
