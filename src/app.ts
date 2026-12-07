import './style.css';
import { bank } from './bank';
import { answered, chinaDay, isCorrect, labels, makePaper, present, shuffle, titles, trackOf, updateMistake } from './model';
import type { Answer, Mode, Option, Question, Result, Session, State, Track } from './model';
import { exportBackup, load, newPin, save, unlock } from './storage';
import { decodeBackup } from './backup';

const app = document.querySelector<HTMLDivElement>('#app')!;
const base = new URL(import.meta.env.BASE_URL,location.href).href;
const mediaURL = (key:string,extension:string)=>new URL('media/'+encodeURIComponent(key)+'.'+extension,base).href;
const html = (value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const time = (ms:number)=>{
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
const units = ['全部单元','家庭与职业','朋友与兴趣','社区与场所','职业与互助','天气与生活','服装与季节'];
const media = (o:Option,index?:number)=>typeof o==='string'?html(o):
  '<img class="art" draggable="false" src="'+html(mediaURL(o.key,'png'))+'" alt="'+html(index===undefined?o.alt:'图片 '+(index+1))+'">';
const button = (action:string,label:string,cls='',attributes='')=>'<button type="button" data-do="'+html(action)+'" class="'+cls+'" '+attributes+'>'+label+'</button>';
let audioEngine: AudioContext | undefined;
const loadedAudio = new Map<string,AudioBuffer>();
let source: AudioBufferSourceNode | undefined;
let playStarted = 0;
let playGeneration = 0;
function engine() { return audioEngine ??= new AudioContext(); }
async function cacheAudio(key:string) {
  if(loadedAudio.has(key))return;
  const context=engine();
  const url=mediaURL(key,'mp3');
  const cached='caches' in window ? await caches.match(url,{ignoreVary:true}) : undefined;
  const response=cached??await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error('无法读取音频');
  const decoded=await context.decodeAudioData(await response.arrayBuffer());
  if(!decoded.duration)throw new Error('音频为空');
  loadedAudio.set(key,decoded);
}
async function resumeAudio() {
  const context=engine();
  if(context.state==='running') return true;
  return new Promise<boolean>(resolve=>{
    const limit=window.setTimeout(()=>resolve(false),800);
    void context.resume().then(()=>resolve(context.state==='running'),()=>resolve(false)).finally(()=>clearTimeout(limit));
  });
}
function startBuffer(key:string,onEnd:()=>void) {
  const context=engine();
  const next=context.createBufferSource();
  next.buffer=loadedAudio.get(key)!;
  next.connect(context.destination);
  next.onended=onEnd;
  source=next;
  playStarted=context.currentTime;
  next.start();
}
let state:State;
let unlocked = false;
let route = 'home';
let selectedTrack:Track='A';
let prep: { track:Track; questions:Question[]; ready:boolean } | undefined;
let report:Result|undefined;
let reviewIndex:number|null=null;
let selection:number|null=null;
let feedback:string | undefined;
let status = '';
let writingError = false;
let offline = false;
let audioId:string|undefined;
let listening = false;
let failedAudio = false;
let audioWatchdog: number | undefined;
let autoAttempted = new Set<string>();
let storagePending: Promise<void> = Promise.resolve();

function persist() {
  const snapshot = structuredClone(state);
  storagePending = storagePending.catch(()=>{}).then(()=>save(snapshot)).catch(()=>{
    writingError=true;
    const warning = document.querySelector('#storage-warning');
    if (warning) warning.textContent='本机保存失败。请保留当前页面，并到设置导出备份。';
  });
}
function current() { return state.active?.questions[state.active.index]; }
function scoreDisplay(r:Result) { return (100*r.correct/r.questions.length).toFixed(r.track==='A'?1:0).replace(/\.0$/,''); }
function setRoute(page:string) {
  route=page; status=''; render();
}
function header() {
  return '<header><div class="brand"><span class="brand-icon" aria-hidden="true">Aa</span><span>英语训练场<span class="build">开发测试版</span></span></div>'+
    (unlocked && route!=='session' ? '<nav aria-label="主菜单">'+button('home','首页',route==='home'?'tab active':'tab')+
       button('mistakes','错题本',route==='mistakes'?'tab active':'tab')+button('reports','成绩',route==='reports'?'tab active':'tab')+
       button('settings','设置',route==='settings'?'tab active':'tab')+'</nav>':'')+'</header>';
}
function home() {
  const counts = {A:bank.filter(q=>trackOf(q)==='A').length,B:bank.filter(q=>trackOf(q)==='B').length};
  return '<section class="hero"><p class="eyebrow">ENGLISH PRACTICE</p><h1>今天练哪一项？</h1><p>先答准，再提速。</p><span class="offline">'+
    (offline?'● 离线可用':'○ 正在准备离线资源')+'</span></section>'+
    (state.active?'<div class="resume"><strong>有一场训练待继续</strong>'+button('resume','继续作答','primary')+'</div>':'')+
    '<div class="tracks">'+(['A','B'] as const).map((track,i)=>
      '<section class="track track-'+track.toLowerCase()+'"><span class="track-icon" aria-hidden="true">'+(i?'↗':'Ab')+'</span><h2>'+titles[track]+
      '</h2><p>'+ (i?'练听力、句型和情景表达':'练词义、拼写和词汇辨别')+'</p><div class="track-meta"><strong>'+
      (i?20:35)+' 题</strong><span>·</span><strong>10 分钟</strong><span>·</span><span>'+counts[track]+' 道测试题</span></div>'+
      '<div class="actions">'+button('prep:'+track,'模拟竞赛','primary',state.active?'disabled':'')+
      button('practice:'+track,'专项训练','secondary',state.active?'disabled':'')+'</div></section>').join('')+'</div>'+
    '<p class="note">当前题库与题型配比仍在核对中。成绩只保存在这台设备上。</p>';
}
function lock() {
  return '<section class="panel small"><p class="eyebrow">家庭访问</p><h1>'+(state.pin?'输入家庭密码':'设置家庭密码')+'</h1>'+
    '<p>'+(state.pin?'解锁后继续使用这台设备上的记录。':'首次使用请设置一个本机密码，至少 4 个字符。')+'</p>'+
    '<form data-form="lock"><label>家庭密码<input name="password" type="password" required minlength="4" maxlength="128" autocomplete="'+
    (state.pin?'current-password':'new-password')+'"></label>'+
    (state.pin?'':'<label>再输入一次<input name="confirmation" type="password" required minlength="4" maxlength="128" autocomplete="new-password"></label>')+
    '<button class="primary" type="submit">'+(state.pin?'解锁':'设置并进入')+'</button></form></section>';
}
function preparePage() {
  if (!prep) return '';
  const listeningQuestions = prep.questions.filter(q=>q.audio);
  return '<section class="panel small"><p class="eyebrow">开始之前</p><h1>'+titles[prep.track]+'</h1><p>'+
    prep.questions.length+' 题 · 10 分钟 · 允许返回检查</p>'+
    (listeningQuestions.length?'<p>请先试听，确认设备能正常出声。</p>'+button('sample','播放试听','secondary',prep.ready?'':'disabled')+
      '<p>'+ (prep.ready?'本场音频已备齐。':'正在检查本场听力资源。')+'</p>':'')+
    '<div class="actions">'+button('home','返回','secondary')+button('start','开始计时','primary',prep.ready?'':'disabled')+'</div></section>';
}
function practice() {
  const kinds = (Object.keys(labels) as (keyof typeof labels)[]).filter(k=>k[0]===selectedTrack.toLowerCase());
  return '<section class="panel small"><p class="eyebrow">专项训练</p><h1>'+titles[selectedTrack]+'</h1>'+
    '<form data-form="practice" class="filters"><label>教材单元<select name="unit">'+units.map((u,i)=>'<option value="'+i+'">'+u+'</option>').join('')+
    '</select></label><label>题型<select name="kind"><option value="">全部题型</option>'+kinds.map(k=>'<option value="'+k+'">'+labels[k]+'</option>').join('')+
    '</select></label><label>难度<select name="level"><option value="">不限</option><option value="0">基础</option><option value="1">竞赛标准</option><option value="2">强化</option></select></label>'+
    '<label>题数<select name="count"><option>5</option><option>10</option><option>20</option><option value="all">全部</option></select></label>'+
    '<label class="inline"><input type="checkbox" name="weak">优先练薄弱知识点</label><div class="actions">'+button('home','返回','secondary')+
    '<button type="submit" class="primary">开始训练</button></div></form></section>';
}
function mistakePage() {
  const today=chinaDay(Date.now());
  const items = Object.values(state.mistakes).sort((a,b)=>a.due.localeCompare(b.due));
  return '<section class="panel"><h1>错题本</h1><p>到期顺序按北京时间计算，未到期也能提前复练。</p>'+
    (!items.length?'<p class="empty">做错的题会出现在这里。</p>':'')+(['A','B'] as const).map(track=>{
      const group=items.filter(m=>m.track===track);
      const due=group.filter(m=>m.streak<3&&m.due<=today).length;
      return '<h2>'+titles[track]+'</h2><div class="actions">'+button('due:'+track,'复练到期题（'+due+'）','primary',state.active||!due?'disabled':'')+'</div>'+
        group.map(m=>'<article class="row"><div><strong>'+html(m.question.skill)+'</strong><div>'+labels[m.question.kind]+
        ' · '+(m.streak>=3?'已掌握':html(m.due)+' 复练 · 跨日答对 '+m.streak+'/3')+'</div></div>'+
        button('mistake:'+m.question.id,'练这题','secondary',state.active?'disabled':'')+'</article>').join('');
    }).join('')+'</section>';
}
function reports() {
  return '<section class="panel"><p class="eyebrow">家长报告</p><h1>训练成绩</h1>'+(['A','B'] as const).map(track=>{
    const group=state.history.filter(r=>r.track===track);
    const exams=group.filter(r=>r.mode==='exam'&&r.status==='finished');
    const best=[...exams].sort((a,b)=>b.correct-a.correct || a.elapsed-b.elapsed)[0];
    const ties=best?exams.filter(r=>r.correct===best.correct&&r.elapsed===best.elapsed).length:0;
    const coverage=new Set(exams.flatMap(r=>r.questions.map(q=>q.id))).size;
    const tally:Record<string,{right:number;total:number}>={};
    exams.forEach(r=>r.questions.forEach(q=>{
      const s=tally[labels[q.kind]]??={right:0,total:0};
      s.total++; if(isCorrect(q,r.answers[q.id])) s.right++;
    }));
    const byUnit=units.slice(1).map((name,index)=>{
      const items=exams.flatMap(r=>r.questions.filter(q=>q.unit===index+1).map(q=>isCorrect(q,r.answers[q.id])));
      return items.length ? name+' '+items.filter(Boolean).length+'/'+items.length : '';
    }).filter(Boolean);
    const weak=Object.entries(tally).sort((a,b)=>(a[1].right/a[1].total)-(b[1].right/b[1].total)).filter(x=>x[1].right<x[1].total).slice(0,4);
    return '<div class="report-group"><h2>'+titles[track]+'</h2><p>有效模拟 '+exams.length+' 场 · 已练 '+coverage+
      ' 道'+(best?' · 最佳 '+scoreDisplay(best)+' 分 / '+time(best.elapsed)+(ties>1?' · '+ties+' 场并列':''):'')+'</p>'+
      (weak.length?'<p>可多练习 '+weak.map(([k,v])=>html(k)+' '+v.right+'/'+v.total).join('、')+'</p>':'')+
      (byUnit.length?'<p>单元答对数 '+byUnit.join('、')+'</p>':'')+
      group.map(r=>'<article class="row"><div><strong>'+scoreDisplay(r)+' 分 · '+time(r.elapsed)+'</strong><div>'+chinaDay(r.ended)+
      ' · '+({exam:'模拟',practice:'专项',review:'复练'}[r.mode])+(r.status==='finished'?'':r.status==='abandoned'?' · 已退出':' · 听力异常')+
      '</div></div>'+button('result:'+r.id,'查看','secondary')+'</article>').join('')+'</div>';
  }).join('')+'</section>';
}
function settings() {
  return '<section class="panel small"><h1>本机设置</h1><p>通过备份，把训练记录移到另一台设备或从文件恢复。</p>'+
    '<div class="actions">'+button('export','导出备份','secondary')+button('lock','锁定本机','secondary')+'</div>'+
    '<hr><form data-form="restore"><label>选择备份文件<input name="file" type="file" accept=".json,application/json" required></label>'+
    '<label>家庭密码<input name="password" type="password" autocomplete="current-password" required></label>'+
    '<p class="note">恢复会替换这台设备现有的训练记录和进行中的答卷，请先导出备份。</p><button type="submit" class="primary">恢复备份</button></form></section>';
}
function setAnswer(value:Answer['value'],errors?:number,redraw=true) {
  const s=state.active!, q=current()!;
  if (s.pausedAt!==null || feedback) return;
  s.answers[q.id]={value,errors}; persist();
  if(redraw) render();
}
function questionUI(q:Question,a?:Answer) {
  const v = a?.value, parts = Array.isArray(v)?v:[];
  if (q.mode==='choice') return '<div class="choice">'+q.options.map((o,i)=>button('choice:'+i,'<span class="letter">'+String.fromCharCode(65+i)+'</span>'+media(o,i),
    'option'+(v===i?' chosen':''),'aria-pressed="'+(v===i)+'"')).join('')+'</div>';
  if (q.mode==='spelling') return '<div class="spell"><label for="word-input">你的答案</label><div class="spell-line">'+
    (q.prefix?'<span class="prefix" aria-label="固定首字母">'+html(q.prefix)+'</span>':'')+
    '<input id="word-input" lang="en" inputmode="none" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" value="'+html(v)+'" aria-label="拼写答案"></div>'+
    '<div class="keyboard" aria-label="英文键盘">'+['qwertyuiop','asdfghjkl','zxcvbnm'].map(row=>'<div>'+[...row].map(c=>button('key:'+c,c,'key')).join('')+'</div>').join('')+
    '<div>'+button('key:back','⌫ 删除','key wide')+button('key:clear','清空','key wide')+'</div></div></div>';
  if (q.mode==='order') return '<div class="word-line" aria-label="已排列词块">'+parts.map((p,i)=>p===null?'':button('undo:'+i,html(q.tokens[p]),'chip chosen')).join('')+
    (!parts.length?'<span>点下面的词块，把它们排在这里。</span>':'')+'</div><div class="chips">'+q.tokens.map((t,i)=>button('token:'+i,html(t),'chip',parts.includes(i)?'disabled':'')).join('')+
    button('clear','清空','secondary')+'</div>';
  if (q.mode==='hotspot') return '<div class="scene" aria-label="点击图中物品">'+q.spots.map((p,i)=>button('choice:'+i,media({key:p.label,alt:'点选位置 '+(i+1)}),
    'spot'+(v===i?' chosen':''),'style="left:'+p.x+'%;top:'+p.y+'%" aria-pressed="'+(v===i)+'"')).join('')+'</div>';
  if (q.mode==='dialogue') {
    let slot=0;
    return '<div class="dialogue">'+q.lines.map(line=>{
      if (!line.endsWith('___')) return '<p>'+html(line)+'</p>';
      const i=slot++;
      return '<p>'+html(line.slice(0,-3))+button('slot:'+i,parts[i]==null?'选择答句':html(q.options[parts[i]!]),
        'chip'+(selection===i?' chosen':''),'aria-pressed="'+(selection===i)+'"')+'</p>';
    }).join('')+'</div><div class="chips">'+q.options.map((o,i)=>button('pair:'+i,html(o),'chip',parts.includes(i)&&parts[selection??0]!==i?'disabled':'')).join('')+
      button('clear','清空','secondary')+'</div>';
  }
  const matched = q.mode==='match';
  const chosenParts = new Set(parts.filter(p=>p!==null));
  return '<div class="pair-instructions">'+(matched?'选中一张单词卡，再点对应图片。':'可拖动单词到图片上，也可以先点单词再点目标。')+
    '</div><div class="pair-grid"><div class="chips">'+q.terms.map((word,i)=>matched&&parts[i]!=null?'':button('slot:'+i,html(word),'chip'+(selection===i?' chosen':''),
      'draggable="'+(!matched)+'" data-drag="'+i+'" aria-pressed="'+(selection===i)+'"')).join('')+'</div><div class="targets">'+
    q.targets.map((o,i)=>matched&&chosenParts.has(i)?'':button('pair:'+i,media(o,i)+(matched?'':'<small>'+html(q.terms[parts.indexOf(i)]??'待配对')+'</small>'),'option','data-drop="'+i+'"')).join('')+
    '</div>'+(matched&&parts.length&&parts.every(p=>p!=null)?'<p>已完成配对。</p>':'')+
    (!matched?button('clear','清空','secondary'):'')+'</div>';
}
function sessionPage(s:Session) {
  const q=current()!;
  const done=s.questions.filter(x=>answered(x,s.answers[x.id])).length;
  const exam=s.mode==='exam';
  return '<section class="session"><div class="session-top"><span>'+titles[s.track]+' · '+({exam:'模拟竞赛',practice:'专项训练',review:'错题复练'}[s.mode])+
    '</span><strong id="timer" aria-label="剩余时间"></strong></div><div class="progress" aria-hidden="true"><i style="width:'+
    100*done/s.questions.length+'%"></i></div><article class="panel question"><p class="eyebrow">第 '+(s.index+1)+' / '+s.questions.length+' 题 · '+labels[q.kind]+
    '</p><h1>'+html(q.prompt)+'</h1>'+
    (s.pausedAt!==null?'<p>已暂停训练。</p>'+button('pause','继续训练','primary'):
    (q.text?'<p class="stem">'+html(q.text)+'</p>':'')+(q.image?'<div class="stem-image">'+media(q.image)+'</div>':'')+
    (q.audio?'<div class="listen">'+button('play','▶ 播放听力','secondary','id="play-button"')+'<span id="audio-status" role="status"></span></div>':'')+
    questionUI(q,s.answers[q.id])+
    (feedback?'<div class="feedback" role="status">'+html(feedback)+(q.script?'<p>原文 '+html(q.script)+'</p>':'')+'</div>':''))+
    '</article><div class="session-actions">'+button('prev','上一题','secondary',s.index===0||s.pausedAt!==null?'disabled':'')+
    (exam?button('next',s.index===s.questions.length-1?'检查答卷':'下一题','primary'):button(feedback?'next':'check',feedback?'继续':'确认答案','primary',s.pausedAt!==null?'disabled':''))+
    '</div><div class="session-bottom">'+(exam?button('card','答题卡 · '+done+'/'+s.questions.length,'secondary'):
      button('pause','暂停','secondary',s.pausedAt!==null?'disabled':''))+button('quit','退出训练','quiet')+(exam?button('submit','交卷','quiet'):'')+'</div></section>';
}
function answerCard() {
  const s=state.active!;
  return '<section class="panel"><h1>检查答卷</h1><p>点题号返回修改。绿色表示已答完。</p><div class="answer-card">'+
    s.questions.map((q,i)=>button('jump:'+i,String(i+1),'chip'+(answered(q,s.answers[q.id])?' chosen':''),'aria-label="第 '+(i+1)+' 题'+
    (answered(q,s.answers[q.id])?' 已答':' 未答')+'"')).join('')+'</div><div class="actions">'+button('resume','返回答题','secondary')+
    button('submit','交卷','primary')+'</div></section>';
}
function correctText(q:Question) {
  if(q.mode==='choice') { const o=q.options[q.correct]; return typeof o==='string'?o:'图片 '+(q.correct+1); }
  if(q.mode==='hotspot') return q.spots[q.correct].label;
  if(q.mode==='spelling') return q.correct;
  if(q.mode==='order') return q.correct.join(q.correct.every(x=>x.length===1)?'':' ').replace(/ ([?.!])/g,'$1');
  if(q.mode==='dialogue') return q.correct.map(i=>q.options[i]).join(' / ');
  return q.terms.map((t,i)=>t+' → '+(typeof q.targets[q.correct[i]]==='string'?q.targets[q.correct[i]]:'第 '+(q.correct[i]+1)+' 个目标')).join('；');
}
function resultPage(r:Result) {
  const items=r.questions.map((q,i)=>({q,i,ok:isCorrect(q,r.answers[q.id],r.mode==='exam')}));
  return '<section class="panel result"><p class="eyebrow">'+titles[r.track]+'</p><h1>'+scoreDisplay(r)+'<small> 分</small></h1><p>答对 '+r.correct+' / '+r.questions.length+
    ' · 用时 '+time(r.elapsed)+(r.status==='audio'?' · 听力异常，已排除出最佳成绩':r.status==='abandoned'?' · 已退出':'')+
    '</p>'+button('home','返回首页','primary')+'<h2>逐题回看</h2>'+items.map(({q,i,ok})=>
      '<article class="row"><div><strong>第 '+(i+1)+' 题 · '+(r.failed.includes(q.id)?'听力异常':ok?'答对':'待巩固')+'</strong><div>'+labels[q.kind]+
      ' · '+time(r.elapsedByQuestion[q.id]??0)+'</div></div>'+button('detail:'+i,reviewIndex===i?'收起':'解析','secondary')+'</article>'+
      (reviewIndex===i?'<div class="feedback"><strong>'+html(q.prompt)+'</strong>'+(q.text?'<p>'+html(q.text)+'</p>':'')+
      '<p>正确答案 '+html(correctText(q))+'</p><p>'+html(q.explanation)+'</p>'+
      (q.script?'<p>听力原文 '+html(q.script)+'</p><audio controls preload="none" src="'+html(mediaURL(q.audio!,'mp3'))+'"></audio>':
      q.mode==='spelling'?'<audio controls preload="none" aria-label="单词发音" src="'+html(mediaURL('word-'+q.correct,'mp3'))+'"></audio>':'')+
      (!ok&&!state.active?'<div class="actions">'+button('variant:'+i,'练相近题','secondary')+'</div>':'')+
      '</div>':'')).join('')+'</section>';
}
function render() {
  if (!state) return;
  const pages:Record<string,()=>string>={home,prep:preparePage,practice,mistakes:mistakePage,reports,settings,session:()=>sessionPage(state.active!),
    card:answerCard,result:()=>resultPage(report!)};
  app.innerHTML=header()+'<main>'+(!unlocked?lock():pages[route]())+'<p id="notice" class="notice" role="status">'+html(status)+
    '</p><p id="storage-warning" class="notice" role="alert">'+(writingError?'本机保存失败。请保留当前页面，并到设置导出备份。':'')+'</p></main>'+
    '<footer><span>本机训练 · 无账号联网</span><a href="https://github.com/kailiu689-bit/english-competition-trainer/blob/main/MEDIA.md">素材署名</a></footer>';
  tick();
}
function note(message:string) {
  status=message;
  const slot=document.querySelector('#notice'); if(slot) slot.textContent=message;
}
function audioStatus() {
  const s=state.active, q=current();
  const message=document.querySelector('#audio-status');
  const control=document.querySelector<HTMLButtonElement>('#play-button');
  if(!s||!q?.audio||!message||!control) return;
  const left=2-(s.plays[q.id]??0);
  control.disabled=s.mode==='exam'&&left<=0&&!listening;
  control.textContent=listening?'■ 停止播放':failedAudio?'↻ 重试听力':'▶ 播放听力';
  message.textContent=failedAudio?'播放未完成，可以重试':s.mode==='exam'?'剩余 '+left+' 次':'可重复播放';
}
function stopAudio(count=true) {
  const s=state.active, q=current();
  if(count&&source&&audioEngine&&audioEngine.currentTime-playStarted>0.05&&s?.mode==='exam'&&q?.id===audioId) {
    const id=q!.id;
    s.plays[id]=(s.plays[id]??0)+1;
    s.failed=s.failed.filter(x=>x!==id);
    persist();
  }
  clearTimeout(audioWatchdog);
  if(source){
    source.onended=null;
    source.stop();
    source.disconnect();
    source=undefined;
  }
  playGeneration++;
  listening=false;
  audioId=undefined;
}
async function play(q:Question, automatic=false) {
  if (!q.audio) return;
  const s=state.active;
  if (!s || current()?.id!==q.id || s.pausedAt!==null) return;
  if (listening&&audioId===q.id) { stopAudio(); audioStatus(); return; }
  if (s.mode==='exam'&&(s.plays[q.id]??0)>=2) return;
  const generation=++playGeneration;
  failedAudio=false; audioId=q.id; listening=true;
  audioStatus();
  const stillHere=()=>generation===playGeneration && state.active?.id===s.id;
  const handleFailure=()=>{
    if(!stillHere()) return;
    stopAudio(false);
    failedAudio=true;
    if(!s.failed.includes(q.id)) s.failed.push(q.id);
    persist(); audioStatus();
  };
  try {
    const resumed=resumeAudio();
    if(!loadedAudio.has(q.audio))await cacheAudio(q.audio);
    const ready=await resumed;
    if(!stillHere())return;
    if(!ready){
      stopAudio(false); audioStatus();
      note(automatic?'点击播放听力。':'设备限制了播放，请再点一次。');
      return;
    }
    startBuffer(q.audio,()=>{
      if(!stillHere())return;
      if(s.mode==='exam') s.plays[q.id]=(s.plays[q.id]??0)+1;
      s.failed=s.failed.filter(x=>x!==q.id);
      stopAudio(false); failedAudio=false; persist(); audioStatus();
    });
    audioWatchdog=window.setTimeout(handleFailure,loadedAudio.get(q.audio)!.duration*1000+5000);
  } catch { handleFailure(); }
}
function autoPlay() {
  const s=state.active,q=current();
  if(!s||!q?.audio||s.mode!=='exam') return;
  const key=s.id+q.id;
  if(!autoAttempted.has(key)){ autoAttempted.add(key); void play(q,true); }
}
function account(s:Session, now:number) {
  const key=s.questions[s.index].id;
  s.elapsedByQuestion[key]=(s.elapsedByQuestion[key]??0)+Math.max(0,Math.min(s.deadline??now,s.pausedAt??now)-s.visitedAt);
  s.visitedAt=now;
}
function move(index:number) {
  const s=state.active!;
  stopAudio(); failedAudio=false; account(s,Date.now());
  s.index=index; selection=null; feedback=undefined;
  route='session'; status=''; persist(); render(); autoPlay();
}
function start(track:Track,mode:Mode,questions:Question[]) {
  if(state.active||!questions.length) return;
  stopAudio(false);
  const now=Date.now();
  state.active={id:crypto.randomUUID(),track,mode,questions,index:0,answers:{},plays:{},failed:[],
    started:now,deadline:mode==='exam'?now+600_000:null,pausedAt:null,paused:0,elapsedByQuestion:{},visitedAt:now};
  feedback=undefined; selection=null; failedAudio=false;
  status=''; route='session'; persist(); render(); autoPlay();
}
function finish(abandoned=false) {
  const s=state.active;
  if(!s) return;
  stopAudio();
  const ended=Date.now();
  account(s,ended);
  const invalid=s.failed.length>0;
  const correct=s.questions.filter(q=>isCorrect(q,s.answers[q.id],s.mode==='exam')).length;
  if(!abandoned) for(const q of s.questions){
    if(!s.failed.includes(q.id)) updateMistake(state,q,isCorrect(q,s.answers[q.id],s.mode==='exam'),ended);
  }
  const record:Result={...s,ended,status:abandoned?'abandoned':invalid?'audio':'finished',correct,
    elapsed:Math.max(0,Math.min(s.pausedAt??ended,s.deadline??ended)-s.started-s.paused)};
  state.history.unshift(record); delete state.active; persist();
  report=record; reviewIndex=null; feedback=undefined;
  if(unlocked) setRoute(abandoned?'home':'result'); else render();
}
function tick() {
  if (!state) return;
  const s=state.active;
  if (s?.deadline&&s.deadline<=Date.now()){ finish(); return; }
  const timer=document.querySelector('#timer');
  if(timer&&s) {
    const now=s.pausedAt??Date.now();
    const remaining=(s.deadline??now)-now;
    timer.textContent=time(s.deadline?remaining:now-s.started-s.paused);
    timer.classList.toggle('urgent',!!s.deadline&&remaining<=10_000);
    timer.classList.toggle('soon',!!s.deadline&&remaining<=60_000);
  }
  audioStatus();
}
async function prepare(track:Track) {
  if(state.active) return;
  try {
    const questions=makePaper(bank,track,state.history);
    const next={track,questions,ready:!questions.some(q=>q.audio)};
    prep=next; setRoute('prep');
    if(next.ready)return;
    await Promise.all(['sample',...questions.flatMap(q=>q.audio?[q.audio]:[])].map(cacheAudio));
    if(prep===next&&route==='prep'){ next.ready=true; render(); }
  } catch { note('素材检查未通过，请返回后重试。'); }
}
function pairTarget(index:number) {
  const q=current()!, s=state.active!;
  if(selection===null){note('请先点选一个单词或对话空格。');return;}
  if(q.mode!=='pairs'&&q.mode!=='match'&&q.mode!=='dialogue') return;
  const previous=s.answers[q.id];
  const values=Array.isArray(previous?.value)?[...previous.value]:q.correct.map(()=>null);
  if(q.mode==='match'){
    if(q.correct[selection]!==index){
      setAnswer(values,(previous?.errors??0)+1); note('这两个没有配成一组，再试一次。'); return;
    }
  } else {
    const old=values.indexOf(index);
    if(old!==-1&&old!==selection) values[old]=values[selection];
  }
  values[selection]=index; selection=null; status='';
  setAnswer(values,previous?.errors);
}
app.addEventListener('click',async e=>{
  const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
  if(!b||!unlocked) return;
  const [action,v]=b.dataset.do!.split(':');
  const s=state.active;
  if(['home','mistakes','reports','settings'].includes(action)) {
    if(route==='prep'){ stopAudio(false); prep=undefined; }
    setRoute(action); return;
  }
  if(action==='prep'){void prepare(v as Track); return;}
  if(action==='practice'){selectedTrack=v as Track;setRoute('practice');return;}
  if(action==='sample'&&prep?.ready){
    const pending=prep;
    stopAudio(false);
    if(await resumeAudio()&&prep===pending&&route==='prep'){
      startBuffer('sample',()=>{stopAudio(false);note('试听结束。');});
      note('正在试听。');
    }else if(prep===pending)note('试听未开始，请再点一次。');
    return;
  }
  if(action==='start'&&prep?.ready){const {track,questions}=prep;prep=undefined;start(track,'exam',questions);return;}
  if(action==='export'){exportBackup(state);return;}
  if(action==='lock'){sessionStorage.removeItem('unlocked');unlocked=false;route='home';render();return;}
  if(action==='result'){
    report=state.history.find(r=>r.id===v); if(report){reviewIndex=null;setRoute('result');}return;
  }
  if(action==='detail'){reviewIndex=reviewIndex===+v?null:+v;render();return;}
  if(action==='variant'&&report&&!state.active){
    const q=report.questions[+v];
    const options=shuffle(bank.filter(candidate=>candidate.id!==q.id&&trackOf(candidate)===report!.track));
    const similar=options.find(candidate=>candidate.skill===q.skill) ??
      options.find(candidate=>candidate.kind===q.kind&&candidate.unit===q.unit) ??
      options.find(candidate=>candidate.kind===q.kind);
    if(similar)start(report.track,'review',[present(similar)]);
    return;
  }
  if(action==='mistake'&&Object.hasOwn(state.mistakes,v)){
    const m=state.mistakes[v];start(m.track,'review',[present(m.question)]);return;
  }
  if(action==='due'){
    const items=Object.values(state.mistakes).filter(m=>m.track===v&&m.streak<3&&m.due<=chinaDay(Date.now()));
    start(v as Track,'review',items.map(m=>present(m.question)));return;
  }
  if(!s) return;
  if(action==='resume'){setRoute('session');autoPlay();return;}
  if(action==='jump'){move(+v);return;}
  if(action==='prev'){move(Math.max(0,s.index-1));return;}
  if(action==='card'){stopAudio();setRoute('card');return;}
  if(action==='quit'){if(confirm('退出本场训练？这场成绩不会计入最佳成绩。'))finish(true);return;}
  if(action==='submit'){
    const missing=s.questions.filter(q=>!answered(q,s.answers[q.id])).length;
    if(confirm(missing?'还有 '+missing+' 道未答完，确认交卷？':'确认交卷？'))finish();
    return;
  }
  if(action==='pause'&&s.mode!=='exam'){
    const now=Date.now();
    if(s.pausedAt===null) {stopAudio(); account(s,now); s.pausedAt=now;}
    else{ s.paused+=now-s.pausedAt;s.pausedAt=null;s.visitedAt=now;}
    persist();render();return;
  }
  const q=current()!;
  const a=s.answers[q.id];
  const parts=Array.isArray(a?.value)?[...a.value]:[];
  if(action==='next') {
    if(!feedback&&s.mode!=='exam'&&!answered(q,a)){note('请先完成这道题。');return;}
    if(s.index<s.questions.length-1)move(s.index+1);
    else if(s.mode==='exam'){stopAudio();setRoute('card');}
    else finish();
    return;
  }
  if(action==='check'){
    if(!answered(q,a)){note('请先完成这道题。');return;}
    if(isCorrect(q,a,false)){
      if(s.index<s.questions.length-1)move(s.index+1);else finish();
    }else{feedback='正确答案 '+correctText(q)+'。'+q.explanation;render();}
    return;
  }
  if(action==='play'){void play(q);return;}
  if(feedback||s.pausedAt!==null)return;
  if(action==='choice')setAnswer(+v);
  if(action==='token')setAnswer([...parts,+v]);
  if(action==='undo')setAnswer(parts.filter((_,i)=>i!==+v));
  if(action==='clear'){selection=null;setAnswer([]);}
  if(action==='slot'){selection=+v;render();}
  if(action==='pair')pairTarget(+v);
  if(action==='key'){
    const input=document.querySelector<HTMLInputElement>('#word-input')!;
    const from=input.selectionStart??input.value.length,to=input.selectionEnd??from;
    if(v==='clear')input.value='';
    else if(v==='back')input.setRangeText('',from===to?Math.max(0,from-1):from,to,'end');
    else input.setRangeText(v,from,to,'end');
    input.focus();setAnswer(input.value,undefined,false);
  }
});
app.addEventListener('pointerdown',e=>{
  if((e.target as HTMLElement).closest('.keyboard button')) e.preventDefault();
});
app.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement;
  if(input.id==='word-input'&&state.active){input.value=input.value.replace(/[^a-zA-Z '\-]/g,'');setAnswer(input.value,undefined,false);}
});
let touchTerm: { term:number; x:number; y:number } | undefined;
app.addEventListener('pointerdown',e=>{
  const term=(e.target as HTMLElement).closest<HTMLElement>('[data-drag][draggable="true"]');
  if(e.pointerType==='touch'&&term)touchTerm={term:+term.dataset.drag!,x:e.clientX,y:e.clientY};
});
app.addEventListener('pointercancel',()=>{touchTerm=undefined;});
app.addEventListener('pointerup',e=>{
  if(!touchTerm)return;
  const start=touchTerm;
  touchTerm=undefined;
  if(Math.hypot(start.x-e.clientX,start.y-e.clientY)<14)return;
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-drop]');
  if(target&&current()?.mode==='pairs'){selection=start.term;pairTarget(+target.dataset.drop!);}
});
app.addEventListener('dragstart',e=>{
  const button=(e.target as HTMLElement).closest<HTMLElement>('[data-drag]');
  if(button?.getAttribute('draggable')==='true') e.dataTransfer?.setData('text/plain',button.dataset.drag!);
});
app.addEventListener('dragover',e=>{if((e.target as HTMLElement).closest('[data-drop]'))e.preventDefault();});
app.addEventListener('drop',e=>{
  const item=(e.target as HTMLElement).closest<HTMLElement>('[data-drop]');
  if(!item||current()?.mode!=='pairs')return;
  e.preventDefault();
  const value=e.dataTransfer?.getData('text/plain')??'';
  if(/^\d$/.test(value)&&+value<(current() as Extract<Question,{mode:'pairs'|'match'}>).terms.length){selection=+value;pairTarget(+item.dataset.drop!);}
});
app.addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.target as HTMLFormElement;
  const data=new FormData(form);
  const password=String(data.get('password')??'');
  const submit=form.querySelector<HTMLButtonElement>('button[type=submit]');
  if(submit)submit.disabled=true;
  try {
    if(form.dataset.form==='lock'){
      if(state.pin&&!await unlock(state.pin,password)){note('密码不正确，请重试。');return;}
      if(!state.pin){
        if(password!==data.get('confirmation')){note('两次输入的密码不同。');return;}
        const pin=await newPin(password);
        await save({...state,pin});state.pin=pin;
      }
      sessionStorage.setItem('unlocked',state.pin.hash);unlocked=true;setRoute('home');
    }
    if(form.dataset.form==='practice'){
      const unit=Number(data.get('unit')),kind=data.get('kind'),level=data.get('level');
      const matches=shuffle(bank.filter(q=>trackOf(q)===selectedTrack&&(!unit||q.unit===unit)&&(!kind||q.kind===kind)&&(level===''||q.level===Number(level))));
      if(data.has('weak')){
        const priority:Record<string,number>={};
        Object.values(state.mistakes).filter(m=>m.track===selectedTrack&&m.streak<3).forEach(m=>priority[m.question.kind]=(priority[m.question.kind]??0)+m.misses);
        matches.sort((a,b)=>(priority[b.kind]??0)-(priority[a.kind]??0));
      }
      if(!matches.length){note('这个组合没有测试题，请调整筛选。');return;}
      start(selectedTrack,'practice',matches.slice(0,data.get('count')==='all'?matches.length:Number(data.get('count'))).map(present));
    }
    if(form.dataset.form==='restore'){
      if(!state.pin||!await unlock(state.pin,password)){note('密码不正确。');return;}
      const file=data.get('file');
      if(!(file instanceof File)||file.size>25_000_000){note('请选择不超过 25 MB 的 JSON 备份。');return;}
      const restored=decodeBackup(await file.text());
      if(!confirm('恢复备份会替换本机训练记录，确认继续？'))return;
      await storagePending;
      const next={...restored,pin:state.pin};
      await save(next);state=next;setRoute('settings');note('备份恢复成功。');
    }
  }catch(err){note(form.dataset.form==='restore'?'无法恢复这个备份，现有记录未修改。':'操作未完成，请重试。');console.error(err);}
  finally{if(submit)submit.disabled=false;}
});
async function init() {
try {
  state=await load();
  for(const q of state.active?.questions??[])if(q.audio)void cacheAudio(q.audio).catch(()=>{});
  unlocked=!!state.pin&&sessionStorage.getItem('unlocked')===state.pin.hash;
  render();
  setInterval(tick,250);
  if(import.meta.env.PROD&&'serviceWorker' in navigator){
    void navigator.serviceWorker.register(new URL('sw.js',base)).then(()=>navigator.serviceWorker.ready).then(()=>{
      offline=true;
      const badge=document.querySelector('.offline');if(badge)badge.textContent='● 离线可用';
    }).catch(()=>note('离线准备未完成，联网时可继续使用。'));
  }
}catch{app.textContent='打不开本机训练记录。请关闭阻止浏览器存储的设置后重试。';}

}
void init();
