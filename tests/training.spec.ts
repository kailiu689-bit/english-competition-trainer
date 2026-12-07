import { expect,test,type Page } from '@playwright/test';
const signIn = async (page:Page)=>{
  await page.goto('./');
  await page.getByLabel('家庭密码',{exact:true}).fill('testing-only-5831');
  await page.getByLabel('再输入一次').fill('testing-only-5831');
  await page.getByRole('button',{name:'设置并进入'}).click();
  await expect(page.getByRole('heading',{name:'今天练哪一项？'})).toBeVisible();
};
const start = async (page:Page,track:'A'|'B')=>{
  await page.locator('.track-'+track.toLowerCase()).getByRole('button',{name:'模拟竞赛'}).click();
  await page.getByRole('button',{name:'开始计时'}).click();
};
const answer = (page:Page)=>page.locator('.option').first();
const stored = (page:Page)=>page.evaluate(async ()=>new Promise<any>((resolve,reject)=>{
  const request=indexedDB.open('english-competition-trainer',1);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
    const get=request.result.transaction('local').objectStore('local').get('state');
    get.onsuccess=()=>{request.result.close();resolve(get.result);};
    get.onerror=()=>reject(get.error);
  };
}));
test('A35 can be revised after refresh, completed offline, and restored from backup',async({page,context},info)=>{
  const errors:string[] = [];
  page.on('pageerror',error=>errors.push(error.message));
  await signIn(page);
  await expect(page.getByText('● 离线可用')).toBeVisible({timeout:20_000});
  await start(page,'A');
  await expect(page.getByText(/第 1 \/ 35 题/)).toBeVisible();
  const deadline=(await stored(page)).active.deadline;
  await page.getByRole('button',{name:'答题卡',exact:false}).click();
  await expect(page.locator('.answer-card button')).toHaveCount(35);
  const before = (await stored(page)).active;
  const index=before.questions.findIndex((q:any)=>q.mode==='choice');
  await page.locator('.answer-card button').nth(index).click();
  await answer(page).click();
  await expect(answer(page)).toHaveAttribute('aria-pressed','true');
  await expect.poll(async()=>Object.keys((await stored(page)).active.answers).length).toBe(1);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button',{name:'继续作答'}).click();
  await expect(answer(page)).toHaveAttribute('aria-pressed','true');
  await expect.poll(async()=>(await stored(page)).active.deadline).toBe(deadline);
  await page.locator('.option').nth(1).click();
  await expect(page.locator('.option').nth(1)).toHaveAttribute('aria-pressed','true');
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'交卷',exact:true}).click();
  await expect(page.getByRole('heading',{name:'逐题回看'})).toBeVisible();
  await expect.poll(async()=>(await stored(page)).history.length).toBe(1);
  const history=(await stored(page)).history;
  expect(history[0].questions).toHaveLength(35);
  expect(history[0].answers[before.questions[index].id].value).toBe(1);
  await page.getByRole('button',{name:'设置',exact:true}).click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'导出备份'}).click();
  const backup=await download;
  const path=info.outputPath('backup.json');
  await backup.saveAs(path);
  await page.locator('input[type=file]').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await page.getByLabel('家庭密码').fill('testing-only-5831');
  await page.getByRole('button',{name:'恢复备份'}).click();
  await expect(page.getByRole('status').filter({hasText:'无法恢复这个备份'})).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(path);
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'恢复备份'}).click();
  await expect(page.getByRole('status').filter({hasText:'备份恢复成功'})).toBeVisible();
  await expect.poll(async()=>(await stored(page)).history[0].id).toBe(history[0].id);
  await page.getByRole('button',{name:'锁定本机'}).click();
  await expect(page.getByRole('heading',{name:'输入家庭密码'})).toBeVisible();
  expect(errors).toEqual([]);
});
test('B20 packages playable speech, keeps playback count and auto submits at deadline',async({page,context})=>{
  await page.clock.install();
  // Exercise the real browser decoder and inject completion, since no speaker is available to the test.
  await page.addInitScript(()=>{
    type Probe=Window & { e2eSource?:AudioBufferSourceNode; rejectNextSource?:boolean };
    const probe=window as Probe;
    const create=AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource=function(){
      if(probe.rejectNextSource){
        probe.rejectNextSource=false;
        throw new Error('test playback failure');
      }
      return probe.e2eSource=create.call(this);
    };
  });
  const decoded = ()=>page.evaluate(()=>{
    const a=(window as Window & {e2eSource?:AudioBufferSourceNode}).e2eSource;
    return !!a?.buffer && a.buffer.duration>0.5 && a.buffer.length>1000;
  });
  const ended = ()=>page.evaluate(()=>{
    (window as Window & {e2eSource?:AudioBufferSourceNode}).e2eSource!.dispatchEvent(new Event('ended'));
  });
  await signIn(page);
  await expect(page.getByText('● 离线可用')).toBeVisible({timeout:20_000});
  await page.locator('.track-b').getByRole('button',{name:'模拟竞赛'}).click();
  await expect(page.getByText('本场音频已备齐。')).toBeVisible();
  await page.getByRole('button',{name:'播放试听'}).click();
  await expect(page.getByRole('status').filter({hasText:'正在试听'})).toBeVisible();
  await page.getByRole('button',{name:'开始计时'}).click();
  await expect.poll(async()=>(await stored(page))?.active?.questions.length).toBe(20);
  const paper=(await stored(page)).active;
  const target=paper.questions.findIndex((q:any,i:number)=>q.kind==='bAudioWord'&&i>0);
  await page.getByRole('button',{name:'答题卡',exact:false}).click();
  await expect(page.locator('.answer-card button')).toHaveCount(20);
  await context.setOffline(true);
  await page.evaluate(()=>{
    const probe=window as Window & {e2eSource?:AudioBufferSourceNode;rejectNextSource?:boolean};
    delete probe.e2eSource;
    probe.rejectNextSource=true;
  });
  await page.locator('.answer-card button').nth(target).click();
  const play=page.locator('#play-button');
  await expect(play).toHaveText('↻ 重试听力');
  expect((await stored(page)).active.plays[paper.questions[target].id]).toBeUndefined();
  await play.click();
  await expect.poll(decoded).toBe(true);
  await ended();
  await expect.poll(async()=>(await stored(page)).active.plays[paper.questions[target].id]).toBe(1);
  await play.click();
  await expect.poll(decoded).toBe(true);
  await ended();
  await expect.poll(async()=>(await stored(page)).active.plays[paper.questions[target].id]).toBe(2);
  await expect(play).toBeDisabled();
  await page.getByRole('button',{name:'答题卡',exact:false}).click();
  await page.locator('.answer-card button').nth(target).click();
  await expect(play).toBeDisabled();
  await page.clock.setSystemTime(new Date(paper.deadline-500));
  await page.clock.fastForward(1200);
  await expect(page.getByRole('heading',{name:'逐题回看'})).toBeVisible();
  await expect.poll(async()=>(await stored(page)).history.length).toBe(1);
  expect((await stored(page)).history[0].status).toBe('finished');
});
test('special practice handles editing, wrong answer feedback and the review book',async({page})=>{
  await signIn(page);
  await page.locator('.track-a').getByRole('button',{name:'专项训练'}).click();
  await page.getByLabel('题型').selectOption('aInitial');
  await page.getByLabel('难度').selectOption('0');
  await page.getByRole('button',{name:'开始训练'}).click();
  await expect(page.getByText('厨师',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'o',exact:true}).click();
  await page.getByRole('button',{name:'删除',exact:false}).click();
  await expect(page.getByRole('textbox',{name:'拼写答案'})).toHaveValue('');
  await page.getByRole('textbox',{name:'拼写答案'}).fill('at');
  await page.getByRole('button',{name:'确认答案'}).click();
  await expect(page.getByText(/正确答案 cook/)).toBeVisible();
  await page.getByRole('button',{name:'继续',exact:true}).click();
  await page.getByRole('button',{name:'错题本',exact:true}).click();
  await expect(page.getByText('cook',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'练这题'}).click();
  await page.getByRole('textbox',{name:'拼写答案'}).fill('ook');
  await page.getByRole('button',{name:'确认答案'}).click();
  await expect(page.getByRole('heading',{name:/100/})).toBeVisible();
  expect((await stored(page)).mistakes['aInitial-01'].streak).toBe(1);
});
