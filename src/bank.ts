import type { Kind, Level, Media, Question } from './model';

type Details = Pick<Question, 'id'|'kind'|'unit'|'level'|'skill'|'prompt'|'explanation'|'audio'|'script'|'translation'|'text'|'image'|'pronunciation'|'approval'|'version'|'range'|'mediaSource'>;
const questions: Question[] = [];
const art = (key:string): Media => ({ key, alt:'题目配图' });
function add(kind:Kind, unit:number, level:Level, skill:string, prompt:string, explanation:string, body:OmitBody, extra:Partial<Details> = {}) {
  const family = ['aTrue','aGap','aPictureSpell','aCorrect','bFill'].includes(kind) ? kind+'-v2' : kind;
  const id = family + '-' + String(questions.filter(q=>q.kind === kind).length+1).padStart(2,'0');
  questions.push({ id, kind, unit, level, skill, prompt, explanation, version:2, approval:'fixture', range:'sample',
    mediaSource:'见 MEDIA.md', ...body, ...extra,
    ...(extra.script ? { audio:id } : {}) } as Question);
}
type Strip<T> = T extends Question ? Omit<T,keyof Details> : never;
type OmitBody = Strip<Question>;

type Row = [number,Level,string,string,string,string,string,string?];
function choices(kind:Kind, prompt:string, rows:Row[]) {
  for (const [u,l,text,answer,b,c,d,explanation] of rows) {
    add(kind,u,l,answer,prompt,explanation ?? '正确答案是 '+answer+'。',{ mode:'choice',options:kind[0]==='a'?[answer,b,c]:[answer,b,c,d],correct:0 },{text});
  }
}

choices('aEnZh','选出单词或短语的中文意思',[
  [4,0,'driver','司机','农民','医生','老师','drive 表示驾驶，driver 是司机。'],
  [1,1,'clean the room','打扫房间','打开窗户','读一本书','做午饭'],
  [2,0,'strong','强壮的','矮的','安静的','友好的'],
  [3,1,'story','故事','歌曲','画','游戏'],
  [3,1,'library','图书馆','医院','操场','公园'],
  [4,1,'help each other','互相帮助','互相等待','独自玩耍','一起唱歌'],
  [5,2,'take an umbrella','带一把伞','穿一件外套','打开窗户','摘下帽子'],
  [6,1,'sweater','毛衣','围巾','衬衫','短裤'],
  [6,0,'coat','外套','鞋子','帽子','裙子'],
]);
choices('aZhEn','选出中文提示对应的英语',[
  [1,0,'农民','farmer','driver','cook','teacher'],
  [1,1,'做晚饭','cook dinner','wash the dishes','read a story','clean the room'],
  [2,1,'友善的','kind','strong','tall','quiet'],
  [3,0,'公园','park','school','shop','hospital'],
  [4,2,'帮助一位老人过马路','help an old man cross the road','help an old man read a book','walk around the park','wait for a bus'],
  [5,1,'多云的','cloudy','windy','rainy','sunny'],
  [6,1,'戴上你的帽子','put on your hat','take off your hat','wash your coat','put away your shoes'],
  [6,0,'裙子','skirt','shirt','sweater','sock'],
]);
const pictures: [number,Level,string,string,string[]][] = [
  [3,0,'hospital','医院',['school','shop','library']], [5,1,'umbrella','雨伞',['sun','snow','cloud']],
  [6,0,'coat','外套',['shoe','sock','hat']], [1,1,'bus','公共汽车',['car','bike','train']],
  [2,1,'book','书',['ball','pencil','kite']], [5,2,'snowman','雪人',['snow','sun','cloud']],
  [6,1,'scarf','围巾',['shirt','coat','shoe']], [3,1,'school','学校',['hospital','train','shop']],
];
for (const [u,l,k,zh,distractors] of pictures) {
  add('aImageWord',u,l,k,'看图选单词',k+' 表示'+zh+'。',{mode:'choice',options:[k,...distractors.slice(0,2)],correct:0},{image:art(k)});
}
for (const [u,l,k,zh,distractors] of pictures.slice(0,6)) {
  add('aWordImage',u,l,k,'选出与单词对应的图片',k+' 表示'+zh+'。',{mode:'choice',options:[k,...distractors.slice(0,2)].map(art),correct:0},{text:k});
}
choices('aCategory','选择符合要求的一项',[
  [1,0,'哪一个词表示职业？','driver','dinner','family','room'],
  [5,1,'哪一个是描述天气的形容词？','windy','winter','window','water'],
  [3,1,'哪一项是地点？','library','pencil','story','sweater'],
  [2,2,'哪一项可以表示正在进行的活动？','reading','friendly','quiet','strong'],
]);
choices('aContext','选择最合适的词补全句子',[
  [1,0,'Dad drives a bus. He is a ___.','driver','farmer','cook','teacher','drives a bus 表示开公共汽车，所以是司机。'],
  [2,1,'The box is very heavy. Jack is ___, so he can lift it.','strong','quiet','short','young','能抬起很重的箱子，这里强调强壮。'],
  [3,1,'Keep quiet. People are reading in the ___.','library','playground','kitchen','bus stop','安静读书的地点是图书馆。'],
  [5,1,'Take your umbrella. It is ___ outside.','rainy','dry','sunny','warm','带伞的提示与下雨相符。'],
  [6,2,'These ___ are too small for my feet.','shoes','scarves','coats','hats','feet 指脚，穿在脚上的是鞋。'],
  [4,0,'At the hospital, the ___ looks after sick people.','doctor','driver','farmer','cook'],
]);
type Word = [number,Level,string,string];
function spell(kind:Kind, rows:Word[], initial:boolean) {
  for (const [u,l,word,zh] of rows) add(kind,u,l,word,initial?'根据中文和首字母补全单词':'根据中文写出完整单词',zh+'是 '+word+'。',{mode:'spelling',prefix:initial?word[0]:undefined,correct:word},{text:zh});
}
spell('aInitial',[[4,0,'cook','厨师'],[2,1,'strong','强壮的'],[3,1,'library','图书馆'],[5,1,'rainy','下雨的'],[6,2,'sweater','毛衣'],[1,1,'doctor','医生']],true);

function order(kind:Kind,rows:Word[],sentence=false) {
  for (const [u,l,word,zh] of rows) {
    const prefix=kind==='bOrder'&&l===2?word[0]:undefined;
    const correct = sentence ? word.match(/[^ ?.!]+|[?.!]/g)! : [...word.slice(prefix?1:0)];
    add(kind,u,l,word,sentence?'把词块排成一句完整的话':'把字母排成正确的单词',zh+' · '+word,{mode:'order',tokens:[...correct],correct,prefix},{text:zh,pronunciation:sentence?undefined:word});
  }
}
order('aOrder',[[3,0,'photo','照片'],[3,1,'park','公园'],[5,1,'sunny','晴朗的'],[6,2,'scarf','围巾']]);

const scenes = [
  [['book', '书'],['pencil','铅笔'],['ball','球']],
  [['coat','外套'],['hat','帽子'],['shoe','鞋']],
  [['bike','自行车'],['bus','公共汽车'],['car','汽车']],
  [['sun','太阳'],['snowman','雪人'],['umbrella','雨伞']],
] as const;
function hotspot(kind:Kind, unit:number, level:Level, scene:number, correct:number, script?:string, translation?:string) {
  const item=scenes[scene][correct];
  add(kind,unit,level,item[0],script?'听录音，在图中点出正确的位置':'根据英文提示，在图中点击对应物品',
    item[0]+' 表示'+item[1]+'。',{mode:'hotspot',spots:scenes[scene].map(([label],i)=>({label,x:[22,51,79][i],y:[66,36,66][i]})),correct},
    script?{script,translation,image:art('scene-'+scene)}:{text:item[0],image:art('scene-'+scene)});
}
hotspot('aHotspot',2,0,0,1);
hotspot('aHotspot',6,1,1,0);
hotspot('aHotspot',1,1,2,2);
hotspot('aHotspot',5,2,3,1);
hotspot('aHotspot',2,1,0,2);
hotspot('aHotspot',6,0,1,1);
hotspot('aHotspot',3,1,2,1);
hotspot('aHotspot',5,1,3,2);

const trueFalse = (kind:Kind,u:number,l:Level,text:string,key:string,matches:boolean,why:string) =>
  add(kind,u,l,text,'判断英文和图片是否相符',why,{mode:'choice',options:['√ 相符','× 不相符'],correct:matches?0:1},{text,image:art(key)});
trueFalse('aTrue',3,0,'hospital','hospital',true,'hospital 指医院。');
trueFalse('aTrue',5,1,'kite','cloud',false,'图里是 cloud 云，不是 kite 风筝。');
trueFalse('aTrue',6,1,'sock','shoe',false,'图里是 shoe 鞋，不是 sock 袜子。');
trueFalse('aTrue',2,1,'pencil','pencil',true,'pencil 指铅笔。');
trueFalse('aTrue',5,0,'snowman','snowman',true,'snowman 指雪人。');
trueFalse('aTrue',6,1,'shirt','coat',false,'coat 是外套，shirt 是衬衫。');
trueFalse('aTrue',3,2,'bus','train',false,'图里是 train 火车，bus 是公共汽车。');
trueFalse('aTrue',6,1,'scarf','scarf',true,'scarf 指围巾。');
trueFalse('aTrue',2,1,'book','kite',false,'图里是 kite 风筝，book 是书。');
trueFalse('aTrue',5,2,'sun','snow',false,'图里是 snow 雪，sun 是太阳。');
trueFalse('aTrue',3,1,'shop','shop',true,'shop 指商店。');
trueFalse('aTrue',2,0,'ball','ball',true,'ball 指球。');
function gap(u:number,l:Level,zh:string,prefix:string,letter:string,suffix:string) {
  const word=prefix+letter+suffix;
  add('aGap',u,l,word,'根据中文补上缺失的字母',zh+'是 '+word+'，缺失字母为 '+letter+'。',
    {mode:'fill',fields:[{label:'缺失字母',prefix,suffix}],correct:[letter]},{text:zh,pronunciation:word});
}
gap(1,0,'打扫','cl','e','an'); gap(2,1,'安静的','qu','i','et'); gap(3,1,'公园','p','a','rk');
gap(5,1,'多云的','cl','o','udy'); gap(6,2,'毛衣','sw','e','ater'); gap(4,1,'司机','dr','i','ver');
gap(3,1,'照片','ph','o','to'); gap(6,0,'袜子（单数）','s','o','ck');
function pictureSpell(kind:'aPictureSpell'|'bFill',u:number,l:Level,word:string,key:string,text:string,why:string) {
  add(kind,u,l,word,'根据图片、句子和首字母补全单词',why,
    {mode:'spelling',prefix:word[0],correct:word},{text,image:art(key),pronunciation:word});
}
pictureSpell('aPictureSpell',3,0,'hospital','hospital','A doctor works in a h___.','医生在医院工作，hospital 表示医院。');
pictureSpell('aPictureSpell',5,1,'kite','kite','We can fly a k___ in the park.','fly a kite 表示放风筝。');
pictureSpell('aPictureSpell',6,1,'coat','coat','It is cold. Please put on your c___.','天冷时穿外套，coat 指外套。');
pictureSpell('aPictureSpell',2,1,'book','book','Look! He has a b___ in his hand.','book 表示书。');
pictureSpell('aPictureSpell',5,2,'snowman','snowman','It is snowing. Let us make a s___.','make a snowman 表示堆雪人。');
pictureSpell('aPictureSpell',3,1,'shop','shop','I can buy food in this s___.','shop 表示商店，可以在那里买东西。');
function correction(u:number,l:Level,key:string,text:string,old:string,word:string,why:string) {
  add('aCorrect',u,l,word,'找出图句中错误的单词并写出正确词',why,
    {mode:'fill',fields:[{label:'错误的单词'},{label:'正确的单词'}],correct:[old,word]},
    {text,image:art(key),pronunciation:word});
}
correction(5,0,'snowman','Look! I can see a kite.','kite','snowman','图里是雪人 snowman，把 kite（风筝）改成 snowman。');
correction(6,1,'coat','This is my shirt.','shirt','coat','图里是外套 coat，把 shirt（衬衫）改成 coat。');
correction(3,2,'hospital','There is a school next to the park.','school','hospital','图标对应医院 hospital，不是 school（学校）。');
correction(2,1,'pencil','There is a book on the desk.','book','pencil','图里是铅笔 pencil，把 book 改为 pencil。');
function pairs(kind:Kind,u:number,l:Level, terms:string[], answers:OptionData[], match=false) {
  const options = answers.map(item=>Array.isArray(item)?art(item[0]):item);
  add(kind,u,l,terms.join(' / '),match?'依次点击单词和图片，找出对应组合':'把每个词和对应的选项配成一组',
    terms.map((a,i)=>a+' = '+(Array.isArray(answers[i])?answers[i][1]:answers[i])).join('，')+'。',
    {mode:match?'match':'pairs',terms,targets:options,correct:terms.map((_,i)=>i)});
}
type OptionData = string | [string,string];
function listening(kind:Kind,u:number,l:Level,script:string,answer:OptionData,options:OptionData[],explanation:string,translation:string) {
  add(kind,u,l,Array.isArray(answer)?answer[0]:answer,
    kind==='bAudioWord'?'听录音，选出听到的单词':kind==='bAudioImage'?'听录音，选出符合描述的图片':'听问题，选出最合适的回答',
    explanation,{mode:'choice',options:[answer,...options].map(x=>Array.isArray(x)?art(x[0]):x),correct:0},{script,translation});
}
listening('bAudioWord',1,0,'Driver.','driver',['dinner','doctor','draw'],'录音读的是 driver，意思是司机。','司机。');
listening('bAudioWord',2,1,'Story.','story',['sorry','store','study'],'story 是故事，注意开头的 /st/。','故事。');
listening('bAudioWord',3,1,'Library.','library',['lovely','lively','little'],'录音读的是 library，意思是图书馆。','图书馆。');
listening('bAudioWord',5,1,'Cloudy.','cloudy',['colour','cold','crowd'],'cloudy 是多云的，末尾有 /i/。','多云的。');
listening('bAudioWord',6,2,'Shirt.','shirt',['skirt','short','shoe'],'shirt 是衬衫，开头是 /ʃ/。','衬衫。');
listening('bAudioWord',6,0,'Coat.','coat',['cat','cap','cup'],'coat 是外套，注意中间的 /əʊ/。','外套。');

listening('bAudioReply',1,0,'What does your uncle do?','He is a cook.',['He is in the park.','He is tall.','He likes football.'],'What does ... do? 问职业。','你叔叔是做什么工作的？');
listening('bAudioReply',2,1,'What does Lily like doing?','She likes reading.',['She has two books.','She is in the library.','It is a story.'],'like doing 问喜欢做什么。','莉莉喜欢做什么？');
listening('bAudioReply',3,1,'Where is the library?','It is next to the park.',['I go there on Monday.','I like books.','There are ten books.'],'Where 问地点。','图书馆在哪里？');
listening('bAudioReply',5,2,'Is it cold outside today?','Yes, it is.',['Yes, I can.','No, there are not.','Yes, they are.'],'Is it 开头的一般疑问句用 Yes, it is. 回答。','今天外面冷吗？');
listening('bAudioReply',6,1,'Whose coat is this?','It is mine.',['It is cold today.','It is on the chair.','It is green.'],'Whose 问归属，mine 表示我的。','这是谁的外套？');

listening('bAudioImage',6,0,'Point to the hat.',['hat','帽子'],[['shirt','衬衫'],['coat','外套'],['sock','袜子']],'hat 表示帽子。','指出帽子。');
listening('bAudioImage',3,1,'There is a hospital near the park. Choose the hospital.',['hospital','医院'],[['school','学校'],['shop','商店'],['library','图书馆']],'要求选的是 hospital（医院）。','公园附近有一家医院。请选择医院。');
listening('bAudioImage',5,1,'It is raining. I need an umbrella.',['umbrella','雨伞'],[['sun','太阳'],['cloud','云'],['snow','雪花']],'umbrella 表示雨伞。','下雨了。我需要一把伞。');
listening('bAudioImage',1,2,'My aunt cycles to work. Which one does she ride?',['bike','自行车'],[['bus','公交车'],['train','火车'],['car','汽车']],'cycles 表示骑自行车，ride 的对象是 bike。','我姑姑骑车上班。她骑的是哪一个？');

choices('bContextReply','根据情景选择最合适的一句',[
  [1,0,'你想介绍这位是你的爸爸。','This is my father.','That is her sister.','He is my friend.','Where is my dad?'],
  [2,1,'同学问你平时喜欢做什么。你喜欢画画。','I like drawing.','I can see a picture.','The pen is mine.','I have a yellow bag.'],
  [3,1,'你想问附近有没有图书馆。','Is there a library near here?','Do you like this library?','Where are my books?','Can you lend me a book?'],
  [4,1,'邻居提着大包，你想主动帮忙。','Can I help you?','Where are my bags?','Can I have this bag?','How many bags are there?'],
  [5,2,'你想问今天外面天气怎样。','What is the weather like today?','What day is it today?','Where are you going today?','What are you wearing today?'],
  [6,1,'你想问椅子上那件外套是谁的。','Whose coat is on the chair?','Where is your coat?','What colour is the chair?','Is this your chair?'],
]);
hotspot('bHotspot',2,0,0,2,'Please point to the ball.','请指出球。');
hotspot('bHotspot',6,1,1,2,'Touch the shoe to the right of the hat.','请点击帽子右边的鞋。');
hotspot('bHotspot',1,1,2,0,'Can you find the bike on the left?','你能找到左边的自行车吗？');
hotspot('bHotspot',5,2,3,2,'Tap the thing you can use to stay dry in the rain.','点一下可以在雨中挡雨的东西。');

function judgment(u:number,l:Level,text:string,key:string,correct:boolean,explanation:string) {
  add('bTrue',u,l,key,'判断句子是否与图片相符',explanation,
    {mode:'choice',options:['相符','不相符'],correct:correct?0:1},{text,image:art(key)});
}
judgment(6,0,'This is a scarf.','scarf',true,'图中是围巾 scarf。');
judgment(3,1,'This is a school.','hospital',false,'配图是医院 hospital。');
judgment(5,2,'I can see a snowman.','cloud',false,'图中是 cloud（云），没有 snowman（雪人）。');

pictureSpell('bFill',3,0,'bus','bus','Let us go there by b___.','by bus 表示乘公共汽车。');
pictureSpell('bFill',6,1,'scarf','scarf','It is windy. I can wear this s___ around my neck.','scarf 指围巾，围在脖子上。');
pictureSpell('bFill',5,2,'umbrella','umbrella','It may rain. Take an u___ with you.','umbrella 指雨伞，元音音素前用 an。');
pictureSpell('bFill',2,1,'reading','book','My friend likes r___ this story.','likes 后可接动名词 reading，表示喜欢读。');
pictureSpell('bFill',5,1,'snowman','snowman','The children are making a s___ in the snow.','make a snowman 表示堆雪人。');
pictureSpell('bFill',3,1,'school','school','We go to s___ to learn and play.','go to school 表示上学。');
spell('bInitial',[[3,0,'story','故事（单数）'],[1,1,'farmer','农民'],[5,1,'windy','有风的'],[6,2,'sweater','毛衣'],[3,1,'library','图书馆']],true);
order('bOrder',[[4,0,'cook','厨师'],[4,1,'help','帮助'],[6,1,'shirt','衬衫'],[5,2,'weather','天气']]);
order('bSentence',[
  [1,0,'Is this your father?','这是你的爸爸吗？'],[2,1,'She likes reading.','她喜欢阅读。'],
  [3,1,'Where is the library?','图书馆在哪里？'],[5,2,'What is the weather like today?','今天天气怎样？'],
  [6,1,'These are my shoes.','这些是我的鞋。'],
],true);
function dialogue(u:number,l:Level,lines:string[],options:string[],correct:number[],why:string) {
  add('bDialogue',u,l,options[0],'为每一处空白选出合适的答句',why,{mode:'dialogue',lines,options,correct});
}
dialogue(3,1,['A: Where is the library?','B: ___','A: Is it far from here?','B: ___'],
  ['It is next to the park.','No, it is very near.','I have two books.'],[0,1],'先回答地点，再回答距离远不远。');
dialogue(6,2,['A: Whose coat is this?','B: ___','A: Are these your shoes too?','B: ___'],
  ['It is my coat.','Yes, they are.','It is very cold.'],[0,1],'Whose 问归属；Are these ...? 可用 Yes, they are. 回答。');
dialogue(2,0,['A: What do you like doing?','B: ___','A: Do you read every day?','B: ___'],
  ['I like reading.','Yes, I do.','He is my friend.'],[0,1],'先回答爱好，再回答是否每天阅读。');

pairs('bDrag',3,0,['school','hospital','shop'],[['school','学校'],['hospital','医院'],['shop','商店']]);
pairs('bDrag',5,1,['umbrella','snowman','cloud'],[['umbrella','雨伞'],['snowman','雪人'],['cloud','云']]);
pairs('bDrag',6,2,['coat','scarf','shirt'],[['coat','外套'],['scarf','围巾'],['shirt','衬衫']]);
pairs('bMatch',2,0,['ball','book','pencil'],[['ball','球'],['book','书'],['pencil','铅笔']],true);
pairs('bMatch',6,1,['hat','shoe','sock'],[['hat','帽子'],['shoe','鞋'],['sock','袜子']],true);
pairs('bMatch',1,2,['train','bus','bike','car'],[['train','火车'],['bus','公共汽车'],['bike','自行车'],['car','汽车']],true);

export const bank = questions;
