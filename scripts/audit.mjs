import { imageFile, illustration } from '../src/illustrations.ts';
import { decodeBackup,mergeBackup } from '../src/backup.ts';
import { approved,validateApproved } from '../src/content.ts';
import { format, kinds, levelQuota, paperQuota } from '../src/specification.ts';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { bank } from '../src/bank.ts';
import { hasInput, isCorrect, answered, makePaper, present, questionMedia, scoreDisplay, trackOf, updateMistake } from '../src/model.ts';

const ids=new Set();
const shapes=new Set();
const counts={ A:0, B:0 };
const byKind={};
const assets=new Set();
for(const q of bank){
  assert(!ids.has(q.id),q.id); ids.add(q.id);
  counts[trackOf(q)]++;
  byKind[q.kind]=(byKind[q.kind]??0)+1;
  const fingerprint=JSON.stringify([q.kind,q.text,q.script,q.image?.key,q.terms,q.lines,q.spots?.map(p=>p.label),q.fields,q.options?.map(o=>typeof o==="string"?o:o.key).sort(),q.correct]);
  assert(!shapes.has(fingerprint),'Duplicate '+q.id); shapes.add(fingerprint);
  assert(q.unit>=1&&q.unit<=6&&q.explanation.length>3,q.id);
  const shown=present(q);
  const answer=shown.mode==='order'?shown.correct.reduce((chosen,t)=>[...chosen,shown.tokens.findIndex((candidate,i)=>candidate===t&&!chosen.includes(i))],[]):
    shown.mode==='spelling'?shown.correct.slice(shown.prefix?.length??0):shown.correct;
  assert(isCorrect(shown,shown.mode==='fill'?{value:'',fields:shown.correct}:{value:answer}),'Expected answer rejected '+q.id);
  assert(!isCorrect(shown,undefined),'Blank answer accepted '+q.id);
  if(q.mode==='match') {
    assert(!isCorrect(q,{value:q.correct,errors:1}));
    assert(isCorrect(q,{value:q.correct,errors:1},false));
  }
  for(const media of questionMedia(q)) {
    assets.add(imageFile(media.key));
    assert(illustration(media.key), 'Expected a generated illustration for '+media.key);
  }
  if(q.mode==='hotspot'&&q.image) {
    const layout=illustration(q.image.key)?.spots;
    assert(q.spots.every(p=>layout?.[p.label]?.x>0&&layout[p.label].x<100&&layout[p.label].y>0&&layout[p.label].y<100),q.id);
  }
  if(q.audio){assert(q.script&&q.translation,q.id);assets.add(q.audio+'.mp3');}
  const spoken=q.pronunciation??(q.mode==='spelling'?q.correct:undefined);
  if(spoken)assets.add('word-'+spoken+'.mp3');
}
for(const asset of assets)await access('public/media/'+asset);
assert.deepEqual(Object.keys(byKind).sort(),[...kinds].sort());
assert.equal(kinds.filter(k=>k[0]==='a').reduce((n,k)=>n+format[k][2],0),350);
assert.equal(kinds.filter(k=>k[0]==='b').reduce((n,k)=>n+format[k][2],0),200);
assert.throws(()=>makePaper(bank,'A',[]),/当前可用 0 道/);
for(const [count,total,expected] of [[34,35,'97.14'],[19,20,'95'],[35,35,'100']]){
  assert.equal(scoreDisplay({correct:count,questions:Array(total)}),expected);
}
const correction=bank.find(q=>q.kind==='aCorrect');
const partial={value:'',fields:[correction.correct[0],'']};
assert(hasInput(partial));assert(!answered(correction,partial));assert(!isCorrect(correction,partial));
const repeated=bank.find(q=>q.kind==='aOrder'&&q.skill==='photo');
assert(!isCorrect(repeated,{value:[0,1,2,3,2]}));

const difficulty={A:new Set(),B:new Set()};
for(const track of ['A','B']){
  const history=[];
  for(let round=0;round<40;round++){
    const questions=makePaper(bank,track,history,true);
    assert.equal(questions.length,track==='A'?35:20);
    assert.equal(new Set(questions.map(q=>q.id)).size,questions.length);
    const levels=[0,1,2].map(l=>questions.filter(q=>q.level===l).length);
    difficulty[track].add(levels.join('/'));
    assert.deepEqual(levels,levelQuota(track,round));
    for(const [kind,quota] of paperQuota(track,round))assert.equal(questions.filter(q=>q.kind===kind).length,quota);

    if(track==='B'){
      assert.equal(questions.filter(q=>q.kind==='bAudioWord').length,round%2?3:2);
      assert.equal(questions.filter(q=>q.kind==='bDialogue').length,round%2?0:1);
    }
    history.unshift({track,mode:'exam',status:'finished',questions,fixture:true});
  }
}
const approvedPaperTests={A:0,B:0};
for(const track of ['A','B']){
  const history=[];
  const size=track==='A'?35:20;
  for(const kind of kinds.filter(k=>k.startsWith(track.toLowerCase()))){
    assert.equal(approved.filter(q=>q.kind===kind&&q.approval==='approved').length,format[kind][2],kind);
  }
  for(let round=0;round<40;round++){
    const questions=makePaper(approved,track,history);
    assert.equal(questions.length,size);
    assert.equal(new Set(questions.map(q=>q.id)).size,size);
    assert(questions.every(q=>q.approval==='approved'));
    assert.deepEqual([0,1,2].map(level=>questions.filter(q=>q.level===level).length),levelQuota(track,round));
    for(const [kind,quota] of paperQuota(track,round))assert.equal(questions.filter(q=>q.kind===kind).length,quota);
    history.unshift({track,mode:'exam',status:'finished',questions});
  }
  approvedPaperTests[track]=history.length;
}
const q=bank[0], state={history:[],mistakes:{}}, now=Date.parse('2026-12-08T13:00:00+08:00');
updateMistake(state,q,false,now);
updateMistake(state,q,true,now);
updateMistake(state,q,true,now+1000);
assert.equal(state.mistakes[q.id].streak,1);
assert.equal(state.mistakes[q.id].due,'2026-12-09');
updateMistake(state,q,true,now+86400000);
updateMistake(state,q,true,now+3*86400000);
assert.equal(state.mistakes[q.id].streak,3);
for(const q of approved.filter(question=>question.approval==='approved')){
  for(const media of questionMedia(q)){
    assert(illustration(media.key),'Missing illustration metadata for '+q.id);
    await access('public/media/'+imageFile(media.key));
  }
  if(q.audio)await access('public/media/'+q.audio+'.mp3');
  if(q.pronunciation)await access('public/media/word-'+q.pronunciation+'.mp3');
  await access(q.reviewRef);
}
assert.throws(()=>validateApproved([bank[0]]));
const allowed={...bank[0],reviewRef:'verification-only',approval:'approved'};
assert.throws(()=>validateApproved([allowed,allowed]));
const date=Date.parse('2026-12-08T13:00:00+08:00');
const record={id:'verification-1', track:'A', mode:'exam', questions:[bank[0]], index:0, answers:{},
  plays:{}, failed:[], started:date, deadline:date+600000, pausedAt:null, paused:0,
  elapsedByQuestion:{}, visitedAt:date, ended:date+10, status:'finished', correct:0, elapsed:10};
const previous={...state,history:[record]};
const backup=decodeBackup(JSON.stringify({app:'english-competition-trainer',version:2,
  history:[{...record,elapsed:20},{...record,id:'verification-2'}],mistakes:state.mistakes}));
const merged=mergeBackup(previous,backup);
assert.deepEqual(merged.counts,{added:1,duplicate:1,conflict:1});
assert.equal(merged.state.history.find(r=>r.id===record.id).elapsed,10);
assert.equal(mergeBackup(merged.state,backup).counts.added,0);
const legacy=decodeBackup(JSON.stringify({app:'english-competition-trainer',version:1,
  history:[record],mistakes:{},active:record}));
assert(!Object.hasOwn(legacy,'active'));
console.log(JSON.stringify({counts,total:bank.length,byKind,testAssets:assets.size,approved:approved.filter(q=>q.approval==='approved').length,audioQuestions:bank.filter(q=>q.audio).length,
  testedPapers:80,approvedPaperTests,difficulty:{A:[...difficulty.A],B:[...difficulty.B]}},null,2));
