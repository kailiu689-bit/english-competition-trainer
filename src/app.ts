import './style.css';
import { approved } from './content';
import { illustration, imageFile } from './illustrations';
import { answered, chinaDay, hasInput, isCorrect, isEligible, labels, makePaper, present, questionMedia, scoreDisplay, shuffle, titles, trackOf, updateMistake } from './model';
import type { Answer, Mode, Option, Question, Result, Session, State, Track } from './model';
import { exportBackup, load, newPin, reserveTab, save, unlock } from './storage';
import { decodeBackup, mergeBackup } from './backup';
import { format, kinds, levelQuota, paperQuota, scoringVersion } from './specification';

const app = document.querySelector<HTMLDivElement>('#app')!;
const base = new URL(import.meta.env.BASE_URL,location.href).href;
const fixtureMode=import.meta.env.MODE==='verification'&&['127.0.0.1','localhost'].includes(location.hostname);
let availableBank=approved;
let eligibleBank=availableBank.filter(q=>isEligible(q,fixtureMode));
const mediaURL = (key:string,extension:string)=>new URL('media/'+encodeURIComponent(extension==='png'?imageFile(key):key+'.'+extension),base).href;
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
  next.start();
  source=next;
}
let state:State;
let unlocked = false;
let route = 'home';
let selectedTrack:Track='A';
let prep: { track:Track; questions:Question[]; ready:boolean; difficulty:string; error?:string } | undefined;
let report:Result|undefined;
const reviewOverride=new Map<number,boolean>();
let targetSelection:number|null=null;
let caps=false;
let starting=false;
let restoring=false;
let pinFailures=0;
let pinRetryAt=0;
let feedback:string | undefined;
let status = '';
let writingError = false;
let offline = false;
let audioId:string|undefined;
let listening = false;
let failedAudio = false;
let audioWatchdog: number | undefined;
let storagePending: Promise<void> = Promise.resolve();

function persist() {
  const snapshot = structuredClone(state);
  storagePending=storagePending.then(()=>save(snapshot)).then(()=>{
    if(writingError){writingError=false;render();}
  }).catch(()=>{
    writingError=true;
    const warning = document.querySelector('#storage-warning');
    if(warning)warning.innerHTML='本机保存失败，请保留当前页面。 '+button('retry-save','重试保存','secondary');
  });
}
function current() { return state.active?.questions[state.active.index]; }
function eligibleHistory(r:Result) {
  return fixtureMode ? !!r.fixture : r.questions.every(q=>q.approval==='approved')&&!r.fixture;
}
function bestScore(track:Track) {
  return state.history.filter(r=>r.track===track&&r.mode==='exam'&&r.status==='finished'&&eligibleHistory(r))
    .sort((a,b)=>b.correct/b.questions.length-a.correct/a.questions.length||a.elapsed-b.elapsed)[0];
}
function questionCanChange() {
  const s=state.active;
  if(!s||s.pausedAt!==null||feedback)return false;
  if(s.deadline!==null&&Date.now()>=s.deadline){finish();return false;}
  return s.mode==='exam'||!s.checked?.includes(current()!.id);
}
function setRoute(page:string) {
  route=page; status=''; render();
}
function header() {
  return '<header><div class="brand"><span class="brand-icon" aria-hidden="true">Aa</span><span>英语训练场<span class="build">开发测试版</span></span></div>'+
    (unlocked && route!=='session' ? '<nav aria-label="主菜单">'+button('home','首页',route==='home'?'tab active':'tab')+
       button('mistakes','错题本',route==='mistakes'?'tab active':'tab')+button('reports','成绩',route==='reports'?'tab active':'tab')+
       button('settings','设置',route==='settings'?'tab active':'tab')+'</nav>':'')+'</header>';
}
function practicePool(track:Track) {
  return eligibleBank.filter(q=>trackOf(q)===track);
}
function canOpenExam(track:Track) {
  const pool=practicePool(track);
  const round=state.history.filter(r=>r.track===track&&r.mode==='exam'&&eligibleHistory(r)).length;
  return paperQuota(track,round).every(([kind,count])=>pool.filter(q=>q.kind===kind).length>=count);
}
function home() {
  const counts = {A:practicePool('A').length,B:practicePool('B').length};
  const due=Object.values(state.mistakes).filter(m=>m.streak<3&&m.due<=chinaDay(Date.now())&&isEligible(m.question,fixtureMode)).length;
  return '<section class="hero"><p class="eyebrow">ENGLISH PRACTICE</p><h1>今天练哪一项？</h1><p>先答准，再提速。</p><span class="offline">'+
    (offline?'● 离线可用':'○ 正在准备离线资源')+'</span></section>'+
    (state.active?'<div class="resume"><strong>有一场训练待继续</strong>'+button('resume','继续作答','primary')+'</div>':'')+
    '<div class="tracks">'+(['A','B'] as const).map((track,i)=>
      '<section class="track track-'+track.toLowerCase()+'"><span class="track-icon" aria-hidden="true">'+(i?'↗':'Ab')+'</span><h2>'+titles[track]+
      '</h2><p>'+ (i?'练听力、句型和情景表达':'练词义、拼写和词汇辨别')+'</p><div class="track-meta"><strong>'+
      (i?20:35)+' 题</strong><span>·</span><strong>10 分钟</strong><span>·</span><span>'+counts[track]+
      (fixtureMode?' 道验证样题':' 道已审核题')+'</span></div>'+
      (bestScore(track)?'<p>最佳 '+scoreDisplay(bestScore(track)!)+'% · '+time(bestScore(track)!.elapsed)+'</p>':'')+
      '<div class="actions">'+button('prep:'+track,'模拟竞赛','primary',state.active||!canOpenExam(track)?'disabled':'')+
      button('practice:'+track,'专项训练','secondary',state.active||!counts[track]?'disabled':'')+'</div>'+
      (!counts[track]?'<p class="note">本赛项暂无已审核题，审核通过后开放。</p>':
        !canOpenExam(track)?'<p class="note">专项训练已开放，模拟题库尚未配齐。</p>':'')+'</section>').join('')+'</div>'+
    '<section class="panel daily"><h2>今日练习建议</h2><p>建议 '+(state.dailyMinutes??15)+' 分钟 · '+(due?'先复练 '+due+' 道到期题。':counts.A||counts.B?'可以从已开放的专项开始。':'题库开放后即可开始练习。')+
    '</p>'+button('mistakes','查看错题','secondary')+'</section>'+
    '<p class="note">'+(fixtureMode?'验收样题仅供验证功能。':'模拟与专项只使用已审核题。')+'成绩只保存在这台设备上。</p>';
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
    prep.questions.length+' 题 · 10 分钟 · 允许返回检查</p><p>'+html(prep.difficulty)+'</p>'+
    (listeningQuestions.length?'<p>请先试听，确认设备能正常出声。</p>'+button('sample','播放试听','secondary',prep.ready?'':'disabled')+
      '<p>'+ (prep.ready?'本场音频已备齐。':prep.error?'请重试素材检查。':'正在检查本场听力资源。')+'</p>':'')+
    '<div class="actions">'+button('home','返回','secondary')+(prep.error?button('retry-prep','重试准备','secondary'):'')+
    button('start','开始计时','primary',prep.ready?'':'disabled')+'</div></section>';
}
function practice() {
  const pool=practicePool(selectedTrack);
  const types=kinds.filter(k=>k[0]===selectedTrack.toLowerCase());
  const openTypes=new Set(pool.map(q=>q.kind));
  return '<section class="panel small"><p class="eyebrow">专项训练</p><h1>'+titles[selectedTrack]+'</h1>'+
    (!pool.length?'<p role="status">本赛项暂无已审核题，审核通过后开放。</p>'+
      button('home','返回','secondary')+'</section>':
    '<form data-form="practice" class="filters"><label>教材单元<select name="unit">'+units.map((u,i)=>'<option value="'+i+'">'+u+'</option>').join('')+
    '</select></label><label>题型<select name="kind"><option value="">全部题型</option>'+types.map(k=>'<option value="'+k+'" '+(openTypes.has(k)?'':'disabled')+'>'+
      labels[k]+(openTypes.has(k)?'':'（暂未开放）')+'</option>').join('')+
    '</select></label><label>难度<select name="level"><option value="">不限</option><option value="0">基础</option><option value="1">竞赛标准</option><option value="2">强化</option></select></label>'+
    '<label>题数<select name="count"><option>5</option><option>10</option><option>20</option><option value="all">全部</option></select></label>'+
    '<label class="inline"><input type="checkbox" name="weak">优先练薄弱知识点</label><p id="available" role="status">可用 '+pool.length+' 题</p><div class="actions">'+button('home','返回','secondary')+
    '<button type="submit" class="primary" aria-describedby="available">开始训练</button></div></form></section>');
}
function mistakePage() {
  const today=chinaDay(Date.now());
  const items = Object.values(state.mistakes).sort((a,b)=>a.due.localeCompare(b.due));
  return '<section class="panel"><h1>错题本</h1><p>到期顺序按北京时间计算，未到期也能提前复练。</p>'+
    (!items.length?'<p class="empty">做错的题会出现在这里。</p>':'')+(['A','B'] as const).map(track=>{
      const group=items.filter(m=>m.track===track);
      const due=group.filter(m=>m.streak<3&&m.due<=today&&isEligible(m.question,fixtureMode)).length;
      return '<h2>'+titles[track]+'</h2><div class="actions">'+button('due:'+track,'复练到期题（'+due+'）','primary',state.active||!due?'disabled':'')+'</div>'+
        group.map(m=>'<article class="row"><div><strong>'+html(m.question.skill)+'</strong><div>'+labels[m.question.kind]+
        ' · '+(m.streak>=3?'已掌握':html(m.due)+' 复练 · 跨日答对 '+m.streak+'/3')+'</div></div>'+
        button('mistake:'+m.question.id,'练这题','secondary',state.active||!isEligible(m.question,fixtureMode)?'disabled':'')+'</article>').join('');
    }).join('')+'</section>';
}
function reports() {
  return '<section class="panel"><p class="eyebrow">家长报告</p><h1>训练成绩</h1>'+(['A','B'] as const).map(track=>{
    const group=state.history.filter(r=>r.track===track);
    const exams=group.filter(r=>r.mode==='exam'&&r.status==='finished'&&eligibleHistory(r));
    const best=bestScore(track);
    const ties=best?exams.filter(r=>r.correct===best.correct&&r.elapsed===best.elapsed).length:0;
    const pool=new Set(eligibleBank.filter(q=>trackOf(q)===track).map(q=>q.id));
    const coverage=new Set(exams.flatMap(r=>Object.keys(r.answers).filter(id=>pool.has(id)))).size;
    const fastest=exams.filter(r=>r.correct===r.questions.length).sort((a,b)=>a.elapsed-b.elapsed)[0];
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
      ' / '+pool.size+' 道 · 满分最快 '+(fastest?time(fastest.elapsed):'暂无')+(best?' · 最佳 '+scoreDisplay(best)+' 分 / '+time(best.elapsed)+(ties>1?' · '+ties+' 场并列':''):'')+'</p>'+
      (weak.length?'<p>可多练习 '+weak.map(([k,v])=>html(k)+' '+v.right+'/'+v.total).join('、')+'</p>':'')+
      (byUnit.length?'<p>单元答对数 '+byUnit.join('、')+'</p>':'')+
      group.map(r=>'<article class="row"><div><strong>'+scoreDisplay(r)+' 分 · '+time(r.elapsed)+'</strong><div>'+chinaDay(r.ended)+
      ' · '+({exam:'模拟',practice:'专项',review:'复练'}[r.mode])+(r.status==='finished'?'':r.status==='abandoned'?' · 已退出':r.status==='audio'?' · 听力异常':' · 系统异常')+(!eligibleHistory(r)?' · 旧版或验证记录':'')+
      '</div></div>'+button('result:'+r.id,'查看','secondary')+'</article>').join('')+'</div>';
  }).join('')+'</section>';
}
function settings() {
  const when=state.lastExport?new Date(state.lastExport).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'尚未导出';
  return '<section class="panel small"><h1>本机设置</h1><p>上次备份 '+html(when)+'。建议定期备份，换设备可手动导入。</p>'+
    '<div class="actions">'+button('export','导出备份','secondary')+button('lock','锁定本机','secondary')+'</div>'+
    '<hr><form data-form="daily"><label>每日建议时长（分钟）<input name="minutes" type="number" min="5" max="60" required value="'+
    (state.dailyMinutes??15)+'"></label><button type="submit" class="secondary">保存时长</button></form>'+
    '<hr><form data-form="restore"><label>选择备份文件<input name="file" type="file" accept=".json,application/json" required></label>'+
    '<label>家庭密码<input name="password" type="password" autocomplete="current-password" required></label>'+
    '<p class="note">导入前先预检。重复记录跳过，冲突保留本机版本。</p><button type="submit" class="primary">'+
    '预检与恢复</button></form></section>';
}
function setAnswer(value:Answer['value'],errors?:number,redraw=true,fields?:string[]) {
  if(!questionCanChange())return;
  const s=state.active!, q=current()!;
  s.answers[q.id]={value,errors,fields};
  s.lastClock=Date.now();
  persist();
  if(redraw) render();
  if(s.mode!=='exam'&&(q.mode==='choice'||q.mode==='hotspot')) checkCurrent();
}
function englishKeyboard() {
  return '<div class="keyboard" aria-label="英文键盘">'+['qwertyuiop','asdfghjkl','zxcvbnm'].map(row=>
    '<div>'+[...row].map(c=>button('key:'+c,caps?c.toUpperCase():c,'key')).join('')+'</div>').join('')+
    '<div>'+button('caps',caps?'小写':'大写','key')+button('key:space','空格','key wide')+button('key:.','.','key')+
    button('key:?','?','key')+button('key:!','!','key')+button("key:'","'",'key')+
    button('key:back','⌫ 删除','key wide')+button('key:clear','清空','key wide')+'</div></div>';
}
function inputFields(fields:Array<{label:string;prefix?:string;suffix?:string}>,values:string[],locked:boolean) {
  return '<div class="spell">'+fields.map(({label,prefix,suffix},i)=>
    '<label for="word-input-'+i+'">'+html(label)+'</label><div class="spell-line">'+
    (prefix?'<span class="prefix" aria-label="固定提示">'+html(prefix)+'</span>':'')+
    '<input class="word-input" data-field="'+i+'" id="word-input-'+i+'" lang="en" inputmode="none" autocomplete="off" autocorrect="off" '+
    'autocapitalize="none" spellcheck="false" value="'+html(values[i])+'" '+(locked?'readonly':'')+'>'+
    (suffix?'<span class="prefix" aria-label="固定提示">'+html(suffix)+'</span>':'')+'</div>').join('')+
    (locked?'':englishKeyboard())+'</div>';
}
function questionUI(q:Question,a?:Answer) {
  const v = a?.value, parts = Array.isArray(v)?v:[];
  if (q.mode==='choice') return '<div class="choice">'+q.options.map((o,i)=>button('choice:'+i,'<span class="letter">'+String.fromCharCode(65+i)+'</span>'+media(o,i),
    'option'+(v===i?' chosen':''),'aria-pressed="'+(v===i)+'"')).join('')+'</div>';
  const s=state.active!;
  const locked=s.mode!=='exam'&&!!s.checked?.includes(q.id);
  const selection=s.slot??null;
  if(q.mode==='spelling')return inputFields([{label:'拼写答案',prefix:q.prefix}],[typeof v==='string'?v:''],locked);
  if(q.mode==='fill')return inputFields(q.fields,a?.fields??[],locked);
  if(q.mode==='order'){
    const slots=q.correct.map((_,i)=>button('order-slot:'+i,parts[i]==null?'·':html(q.tokens[parts[i]!]),
      'chip'+(selection===i?' chosen':''),'aria-label="第 '+(i+1)+' 格 '+(parts[i]==null?'未填':'已填')+'"')).join('');
    return '<div class="word-line" aria-label="答题格">'+(q.prefix?'<span class="prefix">'+html(q.prefix)+'</span>':'')+
      slots+'</div><div class="chips">'+q.tokens.map((t,i)=>
      button((parts.includes(i)?'return-token:':'token:')+i,html(t),'chip'+(parts.includes(i)?' used':''))).join('')+
      button('clear','清空','secondary')+'</div>';
  }
  if(q.mode==='hotspot'){
    const artwork=q.image?illustration(q.image.key):undefined;
    const ratio=artwork ? ' style="--scene-ratio:'+artwork.width+'/'+artwork.height+'"' : '';
    return '<div class="scene" aria-label="点击图中物品"'+ratio+'>'+
      (q.image?'<img class="scene-art" alt="情景图" src="'+html(mediaURL(q.image.key,'png'))+'">':'')+
      q.spots.map((p,i)=>{
        const point=artwork?.spots?.[p.label]??p;
        return button('choice:'+i,q.image?'<span class="dot" aria-hidden="true"></span>':
          media({key:p.label,alt:'点选位置 '+(i+1)}),'spot'+(q.image?' image-spot':'')+(v===i?' chosen':''),
          'aria-label="图中位置 '+(i+1)+'" style="left:'+point.x+'%;top:'+point.y+'%" aria-pressed="'+(v===i)+'"');
      }).join('')+'</div>';
  }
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
  return '<div class="pair-instructions">'+(matched?'选一张图片和它对应的单词，可以从任一侧开始。':'可拖动单词到图片上，也可以先点单词再点目标。')+
    '</div><div class="pair-grid"><div class="chips">'+q.terms.map((word,i)=>matched&&parts[i]!=null?'':button('slot:'+i,html(word),'chip'+(selection===i?' chosen':''),
      'draggable="'+(!matched)+'" data-drag="'+i+'" aria-pressed="'+(selection===i)+'"')).join('')+'</div><div class="targets">'+
    q.targets.map((o,i)=>matched&&chosenParts.has(i)?'':button('pair:'+i,media(o,i)+(matched?'':'<small>'+html(q.terms[parts.indexOf(i)]??'待配对')+'</small>'),'option'+(targetSelection===i?' chosen':''),'data-drop="'+i+'"')).join('')+
    '</div>'+(matched?'<p>已配对 '+parts.flatMap((p,i)=>p==null?[]:[html(q.terms[i])]).join('、')+'</p>':'')+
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
    (q.text?'<p class="stem">'+html(q.text)+'</p>':'')+(q.image&&q.mode!=='hotspot'?'<div class="stem-image">'+media(q.image)+'</div>':'')+
    (q.audio?'<div class="listen">'+button('play','▶ 播放听力','secondary','id="play-button"')+'<span id="audio-status" role="status"></span></div>':'')+
    questionUI(q,s.answers[q.id])+
    (feedback?'<div class="feedback" role="status">'+html(feedback)+(q.script?'<p>原文 '+html(q.script)+'</p>':'')+'</div>':''))+
    '</article><div class="session-actions">'+button('prev','上一题','secondary',s.index===0||s.pausedAt!==null?'disabled':'')+
    (exam?button('next',s.index===s.questions.length-1?'检查答卷':'下一题','primary'):button(feedback||s.checked?.includes(q.id)?'next':'check',feedback||s.checked?.includes(q.id)?'继续':'确认答案','primary',s.pausedAt!==null?'disabled':''))+
    '</div><div class="session-bottom">'+(exam?button('card','答题卡 · '+done+'/'+s.questions.length,'secondary'):
      button('pause','暂停','secondary',s.pausedAt!==null?'disabled':''))+button('quit','退出训练','quiet')+'</div>'+
    '<p id="connection" class="note">'+(navigator.onLine?'':'离线，可继续本场训练')+'</p><p id="time-warning" role="status"></p></section>';
}
function answerCard() {
  const s=state.active!;
  const groups=[
    ['已完成',s.questions.flatMap((q,i)=>answered(q,s.answers[q.id])?[i]:[])],
    ['部分完成',s.questions.flatMap((q,i)=>!answered(q,s.answers[q.id])&&hasInput(s.answers[q.id])?[i]:[])],
    ['未答',s.questions.flatMap((q,i)=>!hasInput(s.answers[q.id])?[i]:[])],
  ] as const;
  return '<section class="panel"><div class="session-top"><h1>检查答卷</h1><strong id="timer"></strong></div>'+
    '<p id="time-warning" role="status"></p>'+groups.map(([name,items])=>
      '<h2>'+name+'（'+items.length+'）</h2><div class="answer-card">'+items.map(i=>
        button('jump:'+i,String(i+1),'chip'+(name==='已完成'?' chosen':'')+(s.index===i?' current':''),
          'aria-label="第 '+(i+1)+' 题 '+name+(s.index===i?' 当前':'')+'"'+(s.index===i?' aria-current="step"':''))).join('')+'</div>'
    ).join('')+'<div class="actions">'+button('resume','返回答题','secondary')+button('submit','交卷','primary')+'</div></section>';
}
function correctText(q:Question) {
  if(q.mode==='choice') { const o=q.options[q.correct]; return typeof o==='string'?o:'图片 '+(q.correct+1); }
  if(q.mode==='hotspot') return q.spots[q.correct].label;
  if(q.mode==='spelling') return q.correct;
  if(q.mode==='fill') return q.fields.map((field,i)=>(field.prefix??'')+q.correct[i]+(field.suffix??'')).join(' / ');
  if(q.mode==='order') return (q.prefix??'')+q.correct.join(q.correct.every(x=>x.length===1)?'':' ').replace(/ ([?.!])/g,'$1');
  if(q.mode==='dialogue') return q.correct.map(i=>q.options[i]).join(' / ');
  return q.terms.map((t,i)=>t+' → '+(typeof q.targets[q.correct[i]]==='string'?q.targets[q.correct[i]]:'第 '+(q.correct[i]+1)+' 个目标')).join('；');
}
function givenText(q:Question,a?:Answer) {
  if(!hasInput(a))return '未答';
  const v=a!.value;
  if(q.mode==='choice'&&typeof v==='number'){
    const selected=q.options[v]; return typeof selected==='string'?selected:'图片 '+(v+1);
  }
  if(q.mode==='spelling')return (q.prefix??'')+v;
  if(q.mode==='fill')return q.fields.map((f,i)=>(f.prefix??'')+(a!.fields?.[i]||'□')+(f.suffix??'')).join(' / ');
  if(q.mode==='hotspot'&&typeof v==='number')return q.spots[v]?.label??'未答';
  if(!Array.isArray(v))return String(v);
  if(q.mode==='order')return (q.prefix??'')+v.map(i=>i==null?'□':q.tokens[i]).join(q.kind==='bSentence'?' ':'');
  if(q.mode==='dialogue')return v.map(i=>i==null?'□':q.options[i]).join(' / ');
  if(q.mode!=='pairs'&&q.mode!=='match')return '未答';

  return v.map((i,j)=>q.terms[j]+' → '+(i==null?'未配':typeof q.targets[i]==='string'?q.targets[i]:'图片 '+(i+1))).join('；')+
    (a?.errors?'；错配 '+a.errors+' 次':'');
}
function resultPage(r:Result) {
  const items=r.questions.map((q,i)=>({q,i,ok:isCorrect(q,r.answers[q.id],r.mode==='exam')}));
  return '<section class="panel result"><p class="eyebrow">'+titles[r.track]+'</p><h1>'+scoreDisplay(r)+'<small> 分</small></h1><p>答对 '+r.correct+' / '+r.questions.length+
    ' · 正确率 '+scoreDisplay(r)+'% · 用时 '+time(r.elapsed)+
    (r.status==='audio'?' · 听力异常':r.status==='abandoned'?' · 已退出':r.status==='system'?' · 系统异常':'')+
    (r.mode==='exam'&&r.status==='finished'&&eligibleHistory(r)&&bestScore(r.track)?.elapsed===r.elapsed&&bestScore(r.track)?.correct===r.correct?' · 最佳成绩':'')+
    '</p><div class="actions">'+button('home','返回首页','primary')+
    (r.status==='finished'&&r.correct<r.questions.length?button('redo-result','复练本场错题','secondary'):'')+'</div><h2>逐题回看</h2>'+items.map(({q,i,ok})=>
      '<article class="row"><div><strong>第 '+(i+1)+' 题 · '+(r.failed.includes(q.id)?'听力异常':ok?'答对':'待巩固')+'</strong><div>'+labels[q.kind]+
      ' · '+time(r.elapsedByQuestion[q.id]??0)+'</div></div>'+button('detail:'+i,(reviewOverride.get(i)??!ok)?'收起':'解析','secondary')+'</article>'+
      ((reviewOverride.get(i)??!ok)?'<div class="feedback"><strong>'+html(q.prompt)+'</strong>'+(q.text?'<p>'+html(q.text)+'</p>':'')+
      (q.image?'<div class="stem-image">'+media(q.image)+'</div>':'')+
      '<p>你的答案 '+html(givenText(q,r.answers[q.id]))+'</p><p>正确答案 '+html(correctText(q))+'</p><p>'+html(q.explanation)+'</p>'+
      (q.script?'<p>听力原文 '+html(q.script)+'</p>'+(q.translation?'<p>中文 '+html(q.translation)+'</p>':'')+
      '<audio controls preload="none" src="'+html(mediaURL(q.audio!,'mp3'))+'"></audio>':
      q.pronunciation||q.mode==='spelling'?'<audio controls preload="none" aria-label="单词发音" src="'+
      html(mediaURL('word-'+(q.pronunciation??q.correct),'mp3'))+'"></audio>':'')+
      (!ok&&!state.active&&isEligible(q,fixtureMode)?'<div class="actions">'+button('variant:'+i,'练相近题','secondary')+'</div>':'')+
      '</div>':'')).join('')+'</section>';
}
function render() {
  if (!state) return;
  const pages:Record<string,()=>string>={home,prep:preparePage,practice,mistakes:mistakePage,reports,settings,session:()=>sessionPage(state.active!),
    card:answerCard,result:()=>resultPage(report!)};
  app.innerHTML=header()+'<main>'+(!unlocked?lock():pages[route]())+'<p id="notice" class="notice" role="status">'+html(status)+
    '</p><p id="storage-warning" class="notice" role="alert">'+(writingError?'本机保存失败，请保留当前页面。 '+button('retry-save','重试保存','secondary'):'')+'</p></main>'+
    '<footer><span>本机训练 · 无账号联网</span><a href="https://github.com/kailiu689-bit/english-competition-trainer/blob/main/MEDIA.md">素材署名</a></footer>';
  tick();
  if(route==='session'&&state.active?.cursor&&document.activeElement===document.body){
    const [field,start,end]=state.active.cursor;
    const input=document.querySelector<HTMLInputElement>('#word-input-'+field);
    if(input){input.focus({preventScroll:true});input.setSelectionRange(start,end);}
  }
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
function stopAudio() {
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
  let charged=false;
  const handleFailure=()=>{
    if(!stillHere()) return;
    if(charged)s.plays[q.id]=Math.max(0,s.plays[q.id]-1);
    stopAudio();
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
      stopAudio(); audioStatus();
      note(automatic?'点击播放听力。':'设备限制了播放，请再点一次。');
      return;
    }
    startBuffer(q.audio,()=>{
      if(!stillHere())return;
      s.failed=s.failed.filter(x=>x!==q.id);
      stopAudio(); failedAudio=false; persist(); audioStatus();
    });
    if(s.mode==='exam'){
      s.plays[q.id]=(s.plays[q.id]??0)+1;
      charged=true;
      persist();
      audioStatus();
    }
    audioWatchdog=window.setTimeout(handleFailure,loadedAudio.get(q.audio)!.duration*1000+5000);
  } catch { handleFailure(); }
}
function autoPlay() {
  const s=state.active,q=current();
  if(!s||!q?.audio||s.mode!=='exam')return;
  const visited=s.visitedAudio??=[];
  if(!visited.includes(q.id)){
    visited.push(q.id);
    persist();
    void play(q,true);
  }
}
function account(s:Session, now:number) {
  const key=s.questions[s.index].id;
  if(route==='session')s.elapsedByQuestion[key]=(s.elapsedByQuestion[key]??0)+Math.max(0,Math.min(s.deadline??now,s.pausedAt??now)-s.visitedAt);
  s.visitedAt=now;
}
function move(index:number) {
  const s=state.active!;
  stopAudio(); failedAudio=s.failed.includes(s.questions[index].id); account(s,Date.now());
  s.index=index; delete s.slot; delete s.cursor; delete s.field;
  targetSelection=null; feedback=undefined;
  route='session'; status=''; persist(); render(); autoPlay();
}
async function start(track:Track,mode:Mode,questions:Question[]) {
  if(state.active||!questions.length||starting||restoring)return;
  if(mode==='exam'&&!navigator.onLine){note('当前离线。已开赛的答卷可以继续，新比赛需要联网准备。');return;}
  if(!questions.every(q=>isEligible(q,fixtureMode))){note('当前没有可用的已审核试题。');return;}
  starting=true;
  await storagePending;
  const now=Date.now();
  const next:Session={id:crypto.randomUUID(),track,mode,questions,index:0,answers:{},plays:{},failed:[],
    started:now,deadline:mode==='exam'?now+600_000:null,pausedAt:null,paused:0,
    elapsedByQuestion:{},visitedAt:now,lastClock:now,scoreVersion:scoringVersion,fixture:fixtureMode,visitedAudio:[],checked:[]};
  try { await save({...state,active:next}); }
  catch { note('本机存储不可用。请先导出备份，修复后重试。');starting=false;return; }
  starting=false;
  state.active=next;
  stopAudio(); prep=undefined; feedback=undefined; targetSelection=null; failedAudio=false;
  status=''; route='session'; render(); autoPlay();
}
function finish(abandoned=false,system=false) {
  const s=state.active;
  if(!s)return;
  stopAudio();
  const ended=Date.now();
  account(s,ended);
  const timedOut=s.deadline!==null&&ended>=s.deadline;
  const correct=s.questions.filter(q=>isCorrect(q,s.answers[q.id],s.mode==='exam')).length;
  const status:Result['status']=system?'system':s.failed.length?'audio':abandoned&&!timedOut?'abandoned':'finished';
  if(status==='finished')for(const q of s.questions){
    if(!s.checked?.includes(q.id))updateMistake(state,q,isCorrect(q,s.answers[q.id],s.mode==='exam'),ended);
  }
  const record:Result={...s,ended,status,correct,
    elapsed:Math.max(0,Math.min(s.pausedAt??ended,s.deadline??ended)-s.started-s.paused)};
  if(!state.history.some(r=>r.id===s.id))state.history.unshift(record);
  delete state.active; persist();
  report=record; reviewOverride.clear(); feedback=undefined;
  if(unlocked)setRoute(status==='abandoned'?'home':'result'); else render();
}
function tick() {
  if(!state)return;
  const s=state.active;
  const now=Date.now();
  if(s?.deadline){
    if(now>=s.deadline){finish();return;}
    if(s.lastClock&&now<s.lastClock-10_000){finish(false,true);return;}
  }
  const timer=document.querySelector('#timer');
  const warning=document.querySelector('#time-warning');
  if(timer&&s){
    const at=s.pausedAt??now;
    const remaining=(s.deadline??at)-at;
    timer.textContent=time(s.deadline?remaining:at-s.started-s.paused);
    timer.classList.toggle('urgent',!!s.deadline&&remaining<=10_000);
    timer.classList.toggle('soon',!!s.deadline&&remaining<=60_000);
    const message=s.deadline&&remaining<=10_000?'最后 10 秒':s.deadline&&remaining<=60_000?'剩余不到 1 分钟':'';
    if(warning&&warning.textContent!==message)warning.textContent=message;
  }
  audioStatus();
}
async function checkImage(key:string) {
  const image=new Image();
  image.src=mediaURL(key,'png');
  await image.decode();
  if(!image.naturalWidth)throw new Error('配图不可用');
}
async function prepare(track:Track) {
  if(state.active||starting||restoring)return;
  if(!navigator.onLine){note('当前离线。请联网后再开始新比赛。');return;}
  let questions:Question[];
  try{questions=makePaper(availableBank,track,state.history,fixtureMode);}
  catch(err){note(err instanceof Error?err.message:'当前题量不足。');return;}
  const counts=[0,1,2].map(level=>questions.filter(q=>q.level===level).length);
  const round=state.history.filter(r=>r.track===track&&r.mode==='exam'&&eligibleHistory(r)).length;
  const expected=levelQuota(track,round);
  const difficulty='基础 / 标准 / 强化 '+counts.join(' / ')+(counts.some((n,i)=>n!==expected[i])?'（库存不足，采用相邻难度）':'');
  const next:NonNullable<typeof prep>={track,questions,ready:false,difficulty};
  prep=next; setRoute('prep');
  try {
    const images=[...new Set(questions.flatMap(q=>questionMedia(q).map(m=>m.key)))];
    const sounds=questions.flatMap(q=>q.audio?[q.audio]:[]);
    await Promise.all([...images.map(checkImage),...(sounds.length?['sample',...sounds].map(cacheAudio):[]),storagePending]);
    if(prep===next&&route==='prep'){next.ready=true;render();}
  } catch {
    if(prep===next&&route==='prep'){next.error='素材准备失败。请检查网络后重试，计时还未开始。';render();note(next.error);}
  }
}
function checkCurrent() {
  const q=current()!,s=state.active!;
  if(s.mode==='exam'||s.pausedAt!==null)return;
  if(!answered(q,s.answers[q.id])){note('请先完成这道题。');return;}
  const checked=s.checked??=[];
  if(checked.includes(q.id))return;
  checked.push(q.id);
  const correct=isCorrect(q,s.answers[q.id],false);
  if(s.failed.length===0)updateMistake(state,q,correct,Date.now());
  persist();
  if(correct){
    if(s.index<s.questions.length-1)move(s.index+1);else finish();
  }else{
    feedback='正确答案 '+correctText(q)+'。'+q.explanation;
    render();
  }
}
function pairTarget(index:number) {
  if(!questionCanChange())return;
  const q=current()!,s=state.active!;
  if(q.mode!=='pairs'&&q.mode!=='match'&&q.mode!=='dialogue')return;
  const selected=s.slot;
  if(selected===undefined){
    if(q.mode==='match'){targetSelection=index;render();return;}
    note('请先点选一个单词或对话空格。');return;
  }
  const previous=s.answers[q.id];
  const values=Array.isArray(previous?.value)&&previous.value.length===q.correct.length?[...previous.value]:q.correct.map(()=>null);
  delete s.slot; targetSelection=null;
  if(q.mode==='match'&&q.correct[selected]!==index){
    setAnswer(values,(previous?.errors??0)+1); note('这两个没有配成一组，再试一次。'); return;
  }
  const old=values.indexOf(index);
  if(old!==-1&&old!==selected)values[old]=values[selected];
  values[selected]=index; status='';
  setAnswer(values,previous?.errors);
}
app.addEventListener('click',async e=>{
  const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
  if(!b||!unlocked||starting||restoring)return;
  const [action,v]=b.dataset.do!.split(':');
  const s=state.active;
  if(['home','mistakes','reports','settings'].includes(action)) {
    if(route==='prep'){ stopAudio(); prep=undefined; }
    setRoute(action); return;
  }
  if(action==='retry-save'){persist();return;}
  if(action==='prep'){void prepare(v as Track); return;}
  if(action==='retry-prep'&&prep){void prepare(prep.track);return;}
  if(action==='practice'){selectedTrack=v as Track;setRoute('practice');return;}
  if(action==='sample'&&prep?.ready){
    const pending=prep;
    stopAudio();
    if(await resumeAudio()&&prep===pending&&route==='prep'){
      startBuffer('sample',()=>{stopAudio();note('试听结束。');});
      note('正在试听。');
    }else if(prep===pending)note('试听未开始，请再点一次。');
    return;
  }
  if(action==='start'&&prep?.ready){void start(prep.track,'exam',prep.questions);return;}
  if(action==='export'){const now=Date.now();exportBackup(state,now);state.lastExport=now;persist();render();return;}
  if(action==='lock'){stopAudio();sessionStorage.removeItem('unlocked');unlocked=false;route='home';render();return;}
  if(action==='result'){
    report=state.history.find(r=>r.id===v); if(report){reviewOverride.clear();setRoute('result');}return;
  }
  if(action==='detail'&&report){
    const index=+v,q=report.questions[index];
    if(q){
      const open=reviewOverride.get(index)??!isCorrect(q,report.answers[q.id],report.mode==='exam');
      reviewOverride.set(index,!open);render();
    }
    return;
  }
  if(action==='redo-result'&&report?.status==='finished'){
    const questions=report.questions.filter(q=>isEligible(q,fixtureMode)&&!isCorrect(q,report!.answers[q.id],report!.mode==='exam'));
    if(questions.length)void start(report.track,'review',questions.map(present));
    else note('当前没有可复练的已审核题。');
    return;
  }
  if(action==='variant'&&report&&!state.active){
    const q=report.questions[+v];
    const options=shuffle(eligibleBank.filter(candidate=>candidate.id!==q.id&&trackOf(candidate)===report!.track));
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
    const items=Object.values(state.mistakes).filter(m=>m.track===v&&m.streak<3&&m.due<=chinaDay(Date.now())&&isEligible(m.question,fixtureMode));
    start(v as Track,'review',items.map(m=>present(m.question)));return;
  }
  if(!s) return;
  if(s.deadline&&Date.now()>=s.deadline){finish();return;}
  if(action==='resume'){s.visitedAt=Date.now();setRoute('session');autoPlay();return;}
  if(action==='jump'){move(+v);return;}
  if(action==='prev'){move(Math.max(0,s.index-1));return;}
  if(action==='card'){stopAudio();account(s,Date.now());persist();setRoute('card');return;}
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
    else if(s.mode==='exam'){stopAudio();account(s,Date.now());persist();setRoute('card');}
    else finish();
    return;
  }
  if(action==='check'){checkCurrent();return;}
  if(action==='play'){void play(q);return;}
  if(!questionCanChange())return;
  if(action==='choice')setAnswer(+v);
  if(q.mode==='order'&&(action==='token'||action==='return-token'||action==='order-slot')){
    const slots=parts.length===q.correct.length?parts:q.correct.map(()=>null);
    if(action==='return-token'){
      const old=slots.indexOf(+v);
      if(old!==-1){slots[old]=null;s.slot=old;}
    }
    if(action==='order-slot')s.slot=+v;
    if(action==='token'){
      const to=s.slot??slots.indexOf(null);
      if(to>=0){slots[to]=+v;s.slot=slots.indexOf(null);if(s.slot<0)delete s.slot;}
    }
    setAnswer(slots);
  }
  if(action==='clear'&&q.mode!=='match'){delete s.slot;setAnswer([]);}
  if(action==='slot'){
    s.slot=+v;
    if(q.mode==='match'&&targetSelection!==null)pairTarget(targetSelection);
    else{persist();render();}
  }
  if(action==='pair')pairTarget(+v);
  if(action==='caps'){caps=!caps;render();}
  if(action==='key'){
    const input=document.querySelector<HTMLInputElement>('#word-input-'+(s.field??0));
    if(!input)return;
    const from=input.selectionStart??input.value.length,to=input.selectionEnd??from;
    if(v==='clear')input.value='';
    else if(v==='back')input.setRangeText('',from===to?Math.max(0,from-1):from,to,'end');
    else input.setRangeText(v==='space'?' ':caps?v.toUpperCase():v,from,to,'end');
    input.focus();saveWordInput(input);
  }
});
function saveWordInput(input:HTMLInputElement) {
  const q=current()!,s=state.active!,field=Number(input.dataset.field);
  input.value=input.value.replace(/[^a-zA-Z .?!'\-]/g,'');
  s.field=field;
  s.cursor=[field,input.selectionStart??0,input.selectionEnd??0];
  if(q.mode==='fill'){
    const values=s.answers[q.id]?.fields?.slice()??q.fields.map(()=>'');
    values[field]=input.value;
    setAnswer('',undefined,false,values);
  }
  if(q.mode==='spelling')setAnswer(input.value,undefined,false);
}
app.addEventListener('pointerdown',e=>{
  if((e.target as HTMLElement).closest('.keyboard button')) e.preventDefault();
});
app.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement;
  if(input.classList.contains('word-input')&&questionCanChange())saveWordInput(input);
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
  if(target&&current()?.mode==='pairs'){state.active!.slot=start.term;pairTarget(+target.dataset.drop!);}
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
  if(/^\d$/.test(value)&&+value<(current() as Extract<Question,{mode:'pairs'|'match'}>).terms.length){state.active!.slot=+value;pairTarget(+item.dataset.drop!);}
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
      if(Date.now()<pinRetryAt){note('尝试次数过多，请稍后重试。');return;}
      if(state.pin&&!await unlock(state.pin,password)){
        pinFailures++;
        if(pinFailures>=5){pinRetryAt=Date.now()+30_000;pinFailures=0;note('请在 30 秒后重试。');}
        else note('密码不正确，请重试。');
        return;
      }
      pinFailures=0;
      if(!state.pin){
        if(password!==data.get('confirmation')){note('两次输入的密码不同。');return;}
        const pin=await newPin(password);
        await save({...state,pin});state.pin=pin;
      }
      sessionStorage.setItem('unlocked',state.pin.hash);unlocked=true;setRoute('home');
    }
    if(form.dataset.form==='practice'){
      const matches=shuffle(practiceMatches(data));
      if(data.has('weak')){
        const priority:Record<string,number>={};
        Object.values(state.mistakes).filter(m=>m.track===selectedTrack&&m.streak<3).forEach(m=>priority[m.question.kind]=(priority[m.question.kind]??0)+m.misses);
        matches.sort((a,b)=>(priority[b.kind]??0)-(priority[a.kind]??0));
      }
      if(!matches.length){updatePracticeAvailability(form);return;}
      const count=data.get('count')==='all'?matches.length:Number(data.get('count'));
      if(matches.length<count&&!confirm('仅有 '+matches.length+' 道可用题，用这些题开始？'))return;
      await start(selectedTrack,'practice',matches.slice(0,count).map(present));
    }
    if(form.dataset.form==='daily'){
      state.dailyMinutes=Number(data.get('minutes'));persist();note('已保存建议时长。');
    }
    if(form.dataset.form==='restore'){
      if(state.active||starting){note('请先完成当前场次，再导入备份。');return;}
      restoring=true;
      if(!state.pin||!await unlock(state.pin,password)){note('密码不正确。');return;}
      const file=data.get('file');
      if(!(file instanceof File)||file.size>25_000_000){note('请选择不超过 25 MB 的 JSON 备份。');return;}
      const restored=decodeBackup(await file.text());
      const merge=mergeBackup(state,restored);
      const {added,duplicate,conflict}=merge.counts;
      const summary='新增 '+added+' 项、重复 '+duplicate+' 项、冲突 '+conflict+' 项。';
      note(summary);
      if(!confirm(summary+' 冲突将保留本机版本。确认合并？'))return;
      await storagePending;
      await save(merge.state);state=merge.state;setRoute('settings');note('备份恢复成功。'+summary);
    }
  }catch(err){note(form.dataset.form==='restore'?'无法恢复这个备份，现有记录未修改。':'操作未完成，请重试。');console.error(err);}
  finally{
    restoring=false;
    if(form.dataset.form==='practice'&&form.isConnected)updatePracticeAvailability(form);
    else if(submit)submit.disabled=false;
  }
});
async function init() {
try {
  if(!await reserveTab()){
    app.innerHTML='<main class="panel"><h1>这一标签页不能作答</h1><p>请返回已经打开的训练页。如页面已关闭，请重新加载。浏览器需要支持本机标签页锁。</p><button type="button" class="secondary" id="reload">重新加载</button></main>';
    document.querySelector('#reload')?.addEventListener('click',()=>location.reload());
    return;
  }
  if(import.meta.env.MODE==='verification'&&fixtureMode){
    availableBank=(await import('./bank')).bank;
    eligibleBank=availableBank.filter(q=>isEligible(q,true));
  }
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
function practiceMatches(data:FormData) {
  const unit=Number(data.get('unit')),kind=data.get('kind'),level=data.get('level');
  return practicePool(selectedTrack).filter(q=>(!unit||q.unit===unit)&&
    (!kind||q.kind===kind)&&(level===''||q.level===Number(level)));
}
function updatePracticeAvailability(form:HTMLFormElement) {
  const count=practiceMatches(new FormData(form)).length;
  const label=form.querySelector('#available');
  const submit=form.querySelector<HTMLButtonElement>('button[type=submit]');
  if(submit)submit.disabled=count===0;
  if(label)label.textContent=count?'可用 '+count+' 题':'当前筛选没有已审核题。可切换到全部单元或不限难度。';
}
app.addEventListener('change',e=>{
  const form=(e.target as HTMLElement).closest<HTMLFormElement>('form[data-form=practice]');
  if(form)updatePracticeAvailability(form);
});
app.addEventListener('focusin',e=>{
  const input=e.target as HTMLInputElement;
  if(state?.active&&input.classList.contains('word-input'))state.active.field=Number(input.dataset.field);
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
for(const event of ['online','offline']){
  window.addEventListener(event,()=>{
    const connection=document.querySelector('#connection');
    if(connection)connection.textContent=navigator.onLine?'':'离线，可继续本场训练';
  });
}
void init();
