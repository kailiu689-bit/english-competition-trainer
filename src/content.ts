import approvedData from '../content/approved.json' with { type:'json' };
import { questionShape } from './backup.ts';
import { format, type CurrentKind } from './specification.ts';
import type { Question } from './model';

const modes:Record<CurrentKind,Question['mode']>={
  aTrue:'choice',aHotspot:'hotspot',aEnZh:'choice',aZhEn:'choice',aImageWord:'choice',aWordImage:'choice',
  aCategory:'choice',aContext:'choice',aGap:'fill',aInitial:'spelling',aPictureSpell:'spelling',aCorrect:'fill',aOrder:'order',
  bAudioWord:'choice',bAudioReply:'choice',bAudioImage:'choice',bContextReply:'choice',bHotspot:'hotspot',bTrue:'choice',
  bFill:'spelling',bInitial:'spelling',bOrder:'order',bSentence:'order',bDialogue:'dialogue',bDrag:'pairs',bMatch:'match',
};
const known=(kind:Question['kind']):kind is CurrentKind=>Object.hasOwn(format,kind);
export function validateApproved(content:unknown):Question[] {
  if(!Array.isArray(content))throw new Error('题库必须是 JSON 数组。');
  const ids=new Set<string>();
  return content.map((item:unknown,index)=>{
    const fail=()=>{throw new Error('审核题库第 '+(index+1)+' 项字段、素材声明、审核状态或题型有误。');};
    if(!questionShape(item))return fail();
    const q=item;
    if(!known(q.kind)||ids.has(q.id)||q.mode!==modes[q.kind]||
      !Number.isInteger(q.version)||q.version!<1||
      (q.approval!=='approved'&&q.approval!=='disabled')||
      !['curriculum','foundation','sample'].includes(q.range??'')||
      typeof q.reviewRef!=='string'||!q.reviewRef.trim())return fail();
    const needsImage=['aTrue','aHotspot','aImageWord','aPictureSpell','aCorrect','bHotspot','bTrue','bFill'].includes(q.kind);
    const needsAudio=['bAudioWord','bAudioReply','bAudioImage','bHotspot'].includes(q.kind);
    if((needsImage&&!q.image)||(needsAudio&&(!q.audio||!q.script||!q.translation?.trim()))||
      (q.mode==='order'&&q.tokens.slice().sort().join('\u001f')!==q.correct.slice().sort().join('\u001f'))||
      (q.mode==='spelling'&&(!q.prefix||!q.correct.startsWith(q.prefix)))||
      (q.mode==='fill'&&q.fields.length!==(q.kind==='aCorrect'?2:1))||
      (['aWordImage','bAudioImage'].includes(q.kind)&&(q.mode!=='choice'||q.options.some(o=>typeof o==='string'))))return fail();
    ids.add(q.id);
    return q;
  });
}
export const approved:Question[]=validateApproved(approvedData);
