import { format, kinds, levelQuota, paperQuota, type CurrentKind } from './specification.ts';
const currentLabels = Object.fromEntries(kinds.map(k=>[k,format[k][1]])) as Record<CurrentKind,string>;
export const labels = { ...currentLabels, aSpell:'完整拼写（旧版）', aPair:'词义配对（旧版）', aOdd:'选不同类（旧版）' };
export type Kind = keyof typeof labels;
export type Track = 'A' | 'B';
export type Level = 0 | 1 | 2;
export type Media = { key: string; alt: string };
export type Option = string | Media;
type Body =
  | { mode: 'choice'; options: Option[]; correct: number }
  | { mode: 'spelling'; prefix?: string; correct: string; equivalents?: string[]; strict?: boolean }
  | { mode: 'fill'; fields: { label:string; prefix?:string; suffix?:string }[]; correct: string[]; strict?:boolean }
  | { mode: 'order'; tokens: string[]; correct: string[]; prefix?:string }
  | { mode: 'pairs' | 'match'; terms: string[]; targets: Option[]; correct: number[] }
  | { mode: 'dialogue'; lines: string[]; options: string[]; correct: number[] }
  | { mode: 'hotspot'; spots: { x: number; y: number; label: string }[]; correct: number };
export type Question = Body & {
  id: string; kind: Kind; unit: number; level: Level; skill: string; prompt: string;
  text?: string; image?: Media; audio?: string; script?: string; translation?:string; explanation: string;
  version?:number; approval?:'fixture'|'draft'|'approved'|'disabled'; pronunciation?:string;
  range?:'curriculum'|'foundation'|'sample'; mediaSource?:string; reviewRef?:string;
};
export type Answer = { value: string | number | (number | null)[]; errors?: number; fields?:string[] };
export type Mode = 'exam' | 'practice' | 'review';
export type Session = {
  id: string; track: Track; mode: Mode; questions: Question[]; index: number;
  answers: Record<string, Answer>; plays: Record<string, number>; failed: string[];
  started: number; deadline: number | null; pausedAt: number | null; paused: number;
  elapsedByQuestion: Record<string, number>; visitedAt: number;
  visitedAudio?:string[]; checked?:string[]; scoreVersion?:number; fixture?:boolean;
  slot?:number; field?:number; cursor?:[number,number,number]; lastClock?:number;
};
export type Result = Session & { ended: number; status: 'finished' | 'abandoned' | 'audio' | 'system'; correct: number; elapsed: number };
export type Mistake = { question: Question; track: Track; first: string; due: string; streak: number; lastSuccess?: string; misses: number };
export type State = { pin?: { salt: string; hash: string }; active?: Session; history: Result[]; mistakes: Record<string, Mistake>; lastExport?:number; dailyMinutes?:number };
export const titles: Record<Track,string> = { A: '趣味单词比拼', B: '英语综合能力比拼' };

export const trackOf = (q: Question): Track => q.kind[0] === 'a' ? 'A' : 'B';
export const shuffle = <T>(items: T[]): T[] => {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j = Math.floor(Math.random() * (i+1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
};

export function present(q: Question): Question {
  if (q.mode === 'choice' || q.mode === 'dialogue') {
    const order = shuffle(q.options.map((_,i)=>i));
    return q.mode === 'choice'
      ? { ...q, options: order.map(i=>q.options[i]), correct: order.indexOf(q.correct) }
      : { ...q, options: order.map(i=>q.options[i]), correct: q.correct.map(i=>order.indexOf(i)) };
  }
  if (q.mode === 'order') return { ...q, tokens: shuffle(q.tokens) };
  if (q.mode === 'pairs' || q.mode === 'match') {
    const order = shuffle(q.targets.map((_,i)=>i));
    return { ...q, targets: order.map(i=>q.targets[i]), correct: q.correct.map(i=>order.indexOf(i)) };
  }
  return q;
}

export const isEligible = (q:Question, fixtures=false) => q.approval === (fixtures?'fixture':'approved');
export function questionMedia(q:Question): Media[] {
  const options=q.mode==='choice'?q.options:q.mode==='pairs'||q.mode==='match'?q.targets:[];
  return [...(q.image?[q.image]:[]), ...options.filter((o):o is Media=>typeof o!=='string'),
    ...(q.mode==='hotspot'&&!q.image?q.spots.map(p=>({key:p.label,alt:''})):[])];
}
export function makePaper(bank: Question[], track: Track, history: Result[], fixtures=false): Question[] {
  const all = history.filter(p => p.track===track && p.mode==='exam' && !!p.fixture===fixtures &&
    (fixtures || p.questions.every(q=>q.approval==='approved')));
  const rounds=all.length;
  const config=paperQuota(track,rounds);
  const levels=levelQuota(track,rounds);
  const lastSeen=new Map<string,number>();
  all.forEach((paper,i)=>paper.questions.forEach(q=>{if(!lastSeen.has(q.id))lastSeen.set(q.id,i);}));
  const seen = new Set(history.filter(h=>h.track===track).flatMap(h=>Object.keys(h.answers??{})));
  const rank = (q:Question) => {
    const last=lastSeen.get(q.id);
    if(last===undefined)return seen.has(q.id)?1:0;
    return last<3?1000+(3-last)*100:2+1/(last+1);
  };
  type Pick = { questions:Question[]; counts:number[]; cost:number };
  let combinations=new Map<string,Pick>([['0/0/0',{questions:[],counts:[0,0,0],cost:0}]]);
  for(const [kind,count] of config){
    if(!count)continue;
    const candidates=[...new Map(shuffle(bank.filter(q=>q.kind===kind&&isEligible(q,fixtures))).map(q=>[q.id,q])).values()]
      .sort((a,b)=>rank(a)-rank(b));
    if(candidates.length<count)throw new Error(format[kind][0]+' '+format[kind][1]+'：需要 '+count+' 道，当前可用 '+candidates.length+' 道。');
    const pool=[0,1,2].map(l=>candidates.filter(q=>q.level===l));
    const next=new Map<string,Pick>();
    for(let first=0;first<=Math.min(count,pool[0].length);first++){
      for(let second=0;second<=Math.min(count-first,pool[1].length);second++){
        const third=count-first-second;
        if(third>pool[2].length)continue;
        const take=[first,second,third];
        const group=take.flatMap((size,i)=>pool[i].slice(0,size));
        const cost=group.reduce((sum,q)=>sum+rank(q),0);
        for(const current of combinations.values()){
          const counts=current.counts.map((n,i)=>n+take[i]);
          const key=counts.join('/');
          const total=current.cost+cost;
          if(!next.has(key)||next.get(key)!.cost>total){
            next.set(key,{counts,cost:total,questions:[...current.questions,...group]});
          }
        }
      }
    }
    combinations=next;
  }
  // A one-level move costs less than moving between basic and advanced.
  const distance=(p:Pick)=>Math.abs(p.counts[0]-levels[0])+Math.abs(p.counts[2]-levels[2]);
  const best=[...combinations.values()].sort((a,b)=>distance(a)-distance(b)||a.cost-b.cost)[0];
  return shuffle(best.questions).map(present);
}

const normal = (word:string) => word.trim().toLowerCase();
export function isCorrect(q: Question, answer?: Answer, exam = true): boolean {
  if (!answer) return false;
  const { value } = answer;
  if (q.mode === 'spelling') {
    const normalize=q.strict?(v:string)=>v.trim():normal;
    return typeof value==='string' && [q.correct,...(q.equivalents??[])].some(word=>
      normalize((q.prefix??'')+value.trim())===normalize(word));
  }
  if(q.mode==='fill'){
    const fields=answer.fields;
    const normalize=q.strict?(v:string)=>v.trim():normal;
    return fields?.length===q.correct.length && q.correct.every((part,i)=>normalize(fields[i])===normalize(part));
  }
  if (q.mode === 'choice' || q.mode === 'hotspot') return value === q.correct;
  if (!Array.isArray(value) || value.length !== q.correct.length) return false;
  if (q.mode === 'order') {
    const seq = q.correct;
    return new Set(value).size===value.length && value.every((item,i)=>item !== null && q.tokens[item] === seq[i]);
  }
  return (q.mode !== 'match' || !exam || !answer.errors) && value.every((part,i)=>part === q.correct[i]);
}
export function answered(q: Question, a?: Answer) {
  if (!a) return false;
  if(q.mode==='fill')return a.fields?.length===q.fields.length&&a.fields.every(item=>item.trim()!=='');
  const v = a.value;
  return Array.isArray(v) ? Array.isArray(q.correct) && v.length === q.correct.length && v.every(i=>i !== null) : typeof v === 'number' || v.trim() !== '';
}
export function hasInput(a?:Answer) {
  if(!a)return false;
  if(a.fields)return a.fields.some(v=>v.trim());
  if(Array.isArray(a.value))return a.value.some(v=>v!==null);
  return typeof a.value==='number'||a.value.trim()!=='';
}
export function scoreDisplay(r:{correct:number;questions:unknown[]}) {
  return (100*r.correct/r.questions.length).toFixed(2).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
}
export function chinaDay(now: number) { return new Date(now + 8*3600000).toISOString().slice(0,10); }
const addDays = (day:string,n:number) => new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
export function updateMistake(state: State, q: Question, right: boolean, now: number) {
  const day = chinaDay(now);
  const old = state.mistakes[q.id];
  if (!right) {
    state.mistakes[q.id] = { question:q, track:trackOf(q), first:day, due:day, streak:0, misses:(old?.misses ?? 0)+1 };
  } else if (old && old.streak < 3 && old.lastSuccess !== day) {
    old.streak += 1;
    old.lastSuccess = day;
    const next = addDays(old.first, [1,3,6][old.streak-1]);
    old.due = next > day ? next : addDays(day,1);
  }
}
