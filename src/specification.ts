export const format = {
  aTrue: ['T01','图词判断',70,7], aHotspot: ['T02','看单词点图',40,4],
  aEnZh: ['T03','英译中',50,5], aZhEn: ['T04','中译英',30,3],
  aImageWord: ['T05','看图选词',30,3], aWordImage: ['T06','看词选图',20,2],
  aCategory: ['T07','词类辨别',10,1], aContext: ['T08','语境选词',10,1],
  aGap: ['T09','中文提示补字母',20,2], aInitial: ['T10','首字母拼写',20,2],
  aPictureSpell: ['T11','图文语境补词',20,2], aCorrect: ['T12','图句改错',10,1],
  aOrder: ['T13','乱序字母',20,2],
  bAudioWord: ['B01','听音选单词',24,2,3], bAudioReply: ['B02','听音选答句',19,2,2],
  bAudioImage: ['B03','听音选图',15,1,2], bContextReply: ['B04','情景选答句',36,4,3],
  bHotspot: ['B05','听音点图',14,2,1], bTrue: ['B06','句图判断',8,1,0],
  bFill: ['B07','情景填空',12,1,2], bInitial: ['B08','中文首字母拼写',16,2,2],
  bOrder: ['B09','乱序字母拼写',8,1,1], bSentence: ['B10','连词成句',20,1,2],
  bDialogue: ['B11','对话补全',8,1,0], bDrag: ['B12','拖拽配对',10,1,1],
  bMatch: ['B13','单词消消乐',10,1,1],
} as const;
export type CurrentKind = keyof typeof format;
export const kinds = Object.keys(format) as CurrentKind[];
export function paperQuota(track:'A'|'B',round:number) {
  return kinds.filter(k=>k[0]===track.toLowerCase()).map(k=>
    [k,format[k][track==='B'&&round%2?4:3]!] as const);
}
export function levelQuota(track:'A'|'B',round:number) {
  return track==='B'?[6,12,2]:round%2?[10,21,4]:[11,21,3];
}
export const scoringVersion = 2;
