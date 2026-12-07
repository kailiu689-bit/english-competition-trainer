export const labels = {
  aEnZh: '英译中', aZhEn: '中译英', aImageWord: '看图选词', aWordImage: '看词选图',
  aCategory: '词类辨别', aContext: '语境选词', aInitial: '首字母拼写', aSpell: '完整拼写',
  aOrder: '乱序拼词', aHotspot: '图片热点', aCorrect: '句子改错', aPair: '词义配对', aOdd: '选不同类',
  bAudioWord: '听音选单词', bAudioReply: '听音选答句', bAudioImage: '听音选图片',
  bContextReply: '情景选答句', bHotspot: '听音点图', bTrue: '句图判断', bFill: '情景填空',
  bInitial: '首字母拼写', bOrder: '乱序字母拼写', bSentence: '连词成句',
  bDialogue: '对话补全', bDrag: '拖拽配对', bMatch: '单词消消乐',
} as const;
export type Kind = keyof typeof labels;
export type Track = 'A' | 'B';
export type Level = 0 | 1 | 2;
export type Media = { key: string; alt: string };
export type Option = string | Media;
type Body =
  | { mode: 'choice'; options: Option[]; correct: number }
  | { mode: 'spelling'; prefix?: string; correct: string }
  | { mode: 'order'; tokens: string[]; correct: string[] }
  | { mode: 'pairs' | 'match'; terms: string[]; targets: Option[]; correct: number[] }
  | { mode: 'dialogue'; lines: string[]; options: string[]; correct: number[] }
  | { mode: 'hotspot'; spots: { x: number; y: number; label: string }[]; correct: number };
export type Question = Body & {
  id: string; kind: Kind; unit: number; level: Level; skill: string; prompt: string;
  text?: string; image?: Media; audio?: string; script?: string; explanation: string;
};
export type Answer = { value: string | number | (number | null)[]; errors?: number };
export type Mode = 'exam' | 'practice' | 'review';
export type Session = {
  id: string; track: Track; mode: Mode; questions: Question[]; index: number;
  answers: Record<string, Answer>; plays: Record<string, number>; failed: string[];
  started: number; deadline: number | null; pausedAt: number | null; paused: number;
  elapsedByQuestion: Record<string, number>; visitedAt: number;
};
export type Result = Session & { ended: number; status: 'finished' | 'abandoned' | 'audio'; correct: number; elapsed: number };
export type Mistake = { question: Question; track: Track; first: string; due: string; streak: number; lastSuccess?: string; misses: number };
export type State = { pin?: { salt: string; hash: string }; active?: Session; history: Result[]; mistakes: Record<string, Mistake> };
export const titles: Record<Track,string> = { A: '趣味单词比拼', B: '英语综合能力比拼' };

const A = Object.fromEntries(Object.keys(labels).filter(k => k[0] === 'a').map((k,i) => [k,[5,4,4,3,2,3,3,1,2,2,2,2,2][i]]));
const B1 = { bAudioWord:2,bAudioReply:2,bAudioImage:1,bContextReply:4,bHotspot:2,bTrue:1,bFill:1,bInitial:2,bOrder:1,bSentence:1,bDialogue:1,bDrag:1,bMatch:1 };
const B2 = { bAudioWord:3,bAudioReply:2,bAudioImage:2,bContextReply:3,bHotspot:1,bTrue:0,bFill:2,bInitial:2,bOrder:1,bSentence:2,bDialogue:0,bDrag:1,bMatch:1 };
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

export function makePaper(bank: Question[], track: Track, history: Result[]): Question[] {
  const all = history.filter(p => p.track === track && p.mode === 'exam' && p.status !== 'abandoned');
  const n = all.length;
  const config = track === 'A' ? A : n % 2 ? B2 : B1;
  const levels = track === 'B' ? [6,12,2] : n % 2 ? [10,21,4] : [11,21,3];
  const recent = new Set(all.slice(0,3).flatMap(h=>h.questions.map(q=>q.id)));
  const seen = new Set(history.filter(h=>h.track === track).flatMap(h=>h.questions.map(q=>q.id)));
  const rank = (q: Question) => recent.has(q.id) ? 2 : seen.has(q.id) ? 1 : 0;
  const slots = Object.entries(config).flatMap(([kind,count])=>Array.from({length:count},()=>kind));
  const pools = new Map(Object.keys(config).map(k=>[k,shuffle(bank.filter(q=>q.kind===k)).sort((a,b)=>rank(a)-rank(b))]));
  for (const [kind,count] of Object.entries(config)) {
    if ((pools.get(kind)?.length ?? 0) < count) throw new Error('该赛项的题量暂不足以组卷。');
  }
  const ordered = slots.sort((a,b)=>pools.get(a)!.length-pools.get(b)!.length);
  const picked: Question[] = [];
  const remaining = [...levels];
  let attempts = 0;
  const search = (i: number): boolean => {
    if (i === ordered.length) return true;
    if (++attempts > 30_000) return false;
    const used = new Set(picked.map(q=>q.id));
    const byLevel = new Map<Level,Question>();
    for (const q of pools.get(ordered[i])!) {
      if (remaining[q.level] && !used.has(q.id) && !byLevel.has(q.level)) byLevel.set(q.level,q);
    }
    for (const q of byLevel.values()) {
      picked.push(q); remaining[q.level]--;
      if (search(i+1)) return true;
      picked.pop(); remaining[q.level]++;
    }
    return false;
  };
  if (!search(0)) {
    for (const [kind,count] of Object.entries(config)) picked.push(...pools.get(kind)!.slice(0,count));
  }
  return shuffle(picked).map(present);
}

const normal = (word:string) => word.trim().toLowerCase();
export function isCorrect(q: Question, answer?: Answer, exam = true): boolean {
  if (!answer) return false;
  const { value } = answer;
  if (q.mode === 'spelling') return typeof value === 'string' && normal((q.prefix ?? '') + value.trim()) === normal(q.correct);
  if (q.mode === 'choice' || q.mode === 'hotspot') return value === q.correct;
  if (!Array.isArray(value) || value.length !== q.correct.length) return false;
  if (q.mode === 'order') {
    const seq = q.correct;
    return value.every((item,i)=>item !== null && q.tokens[item] === seq[i]);
  }
  return (q.mode !== 'match' || !exam || !answer.errors) && value.every((part,i)=>part === q.correct[i]);
}
export function answered(q: Question, a?: Answer) {
  if (!a) return false;
  const v = a.value;
  return Array.isArray(v) ? Array.isArray(q.correct) && v.length === q.correct.length && v.every(i=>i !== null) : typeof v === 'number' || v.trim() !== '';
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
