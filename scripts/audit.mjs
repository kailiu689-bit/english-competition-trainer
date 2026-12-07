import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { bank } from '../src/bank.ts';
import { isCorrect, labels, makePaper, present, trackOf, updateMistake } from '../src/model.ts';

const ids=new Set();
const shapes=new Set();
const counts={ A:0, B:0 };
const byKind={};
const assets=new Set();
for(const q of bank){
  assert(!ids.has(q.id),q.id); ids.add(q.id);
  counts[trackOf(q)]++;
  byKind[q.kind]=(byKind[q.kind]??0)+1;
  const fingerprint=JSON.stringify([q.kind,q.text,q.script,q.image?.key,q.terms,q.lines,q.spots?.map(p=>p.label),q.options?.map(o=>typeof o==="string"?o:o.key).sort(),q.correct]);
  assert(!shapes.has(fingerprint),'Duplicate '+q.id); shapes.add(fingerprint);
  assert(q.unit>=1&&q.unit<=6&&q.explanation.length>3,q.id);
  const shown=present(q);
  const answer=shown.mode==='order'?shown.correct.reduce((chosen,t)=>[...chosen,shown.tokens.findIndex((candidate,i)=>candidate===t&&!chosen.includes(i))],[]):
    shown.mode==='spelling'?shown.correct.slice(shown.prefix?.length??0):shown.correct;
  assert(isCorrect(shown,{value:answer}),'Expected answer rejected '+q.id);
  assert(!isCorrect(shown,undefined),'Blank answer accepted '+q.id);
  if(q.mode==='match') {
    assert(!isCorrect(q,{value:q.correct,errors:1}));
    assert(isCorrect(q,{value:q.correct,errors:1},false));
  }
  if(q.image)assets.add(q.image.key+'.png');
  if(q.mode==='hotspot')q.spots.forEach(p=>assets.add(p.label+'.png'));
  if(q.mode==='choice'||q.mode==='pairs'||q.mode==='match') (q.mode==='choice'?q.options:q.targets)
    .filter(x=>typeof x!=='string').forEach(o=>assets.add(o.key+'.png'));
  if(q.audio)assets.add(q.audio+'.mp3');
  if(q.mode==='spelling')assets.add('word-'+q.correct+'.mp3');
}
for(const asset of assets)await access('public/media/'+asset);
assert.equal(Object.keys(byKind).length,Object.keys(labels).length);
const difficulty={A:new Set(),B:new Set()};
for(const track of ['A','B']){
  const history=[];
  for(let round=0;round<40;round++){
    const questions=makePaper(bank,track,history);
    assert.equal(questions.length,track==='A'?35:20);
    assert.equal(new Set(questions.map(q=>q.id)).size,questions.length);
    const levels=[0,1,2].map(l=>questions.filter(q=>q.level===l).length);
    difficulty[track].add(levels.join('/'));
    if(track==='B'){
      assert.equal(questions.filter(q=>q.kind==='bAudioWord').length,round%2?3:2);
      assert.equal(questions.filter(q=>q.kind==='bDialogue').length,round%2?0:1);
    }
    history.unshift({track,mode:'exam',status:'finished',questions});
  }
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
console.log(JSON.stringify({counts,total:bank.length,byKind,fixtures:assets.size,audioQuestions:bank.filter(q=>q.audio).length,
  testedPapers:80,difficulty:{A:[...difficulty.A],B:[...difficulty.B]}},null,2));
