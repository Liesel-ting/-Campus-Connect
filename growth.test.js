'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
process.env.CAMPUS_ACCOUNTS_DB=':memory:';
process.env.CAMPUS_DATA_MODE='demo';
delete process.env.LLM_API_KEY;
const {server} = require('./server');
const {analyze,opportunities} = require('./connect-growth');
const {getCatalog} = require('./connect-catalog');

async function run() {
  const catalog = getCatalog();
  assert.equal(opportunities(catalog,{},new Set()).length,0);
  const sample = catalog.activities[0];
  const official = {...sample,demo:false,archive:false,registrationStart:null,registrationDeadline:'2099-01-01',eventStartTime:'2099-01-02',eventEndTime:null};
  const data = {dataMode:'official',activities:[official,{...official,id:'past',registrationDeadline:'2000-01-01'}]};
  const plan = await analyze({goal:'就业',dimensions:[],evidence:[]},{},async()=>({skills:['练习'],category:'实践',items:[{id:'fake'},{id:'past'},{id:sample.id,reason:'练习'}]}),()=>data);
  assert.deepEqual(plan.items.map(x=>x.id),[sample.id]);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
    const click=selector=>page.locator(selector).first().click();
    const act=action=>click('[data-growth="'+action+'"]');
    const panel=i=>click('.g-row:nth-child('+i+')');
    const counts=async expected=>assert.deepEqual(await page.locator('.g-row b').allTextContents(),expected);
    await page.route('**/api/connect/growth',route=>route.fulfill({status:503,json:{error:'尚未配置 AI 服务'}}));
    await page.goto(base+'/#/');
    await click('#auth-dialog .auth-guest');
    await page.waitForSelector('#auth-dialog',{state:'hidden'});
    await page.evaluate(()=>localStorage.setItem('campus-connect:v1',JSON.stringify({userStates:{expired:{isScheduled:true},career:{isScheduled:true}}})));
    await page.reload();
    await click('#nav-growth');
    await page.waitForSelector('.g-chart');
    await counts(['0','0','1']);
    for (const w of [1280,768,390,320]) {
      await page.setViewportSize({width:w,height:844});
      assert.equal(await page.locator('#mobile-growth').isVisible(),w<844);
      assert.equal(await page.locator('#nav-growth').isVisible(),w>=844);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.g-chart text')].every(t=>t.getBBox().x>=0 && t.getBBox().x+t.getBBox().width<=340)));
    }
    for(const goal of ['考研','保研','出国','就业']) await click('[data-key="'+goal+'"]');
    await panel(3);
    await act('yes');
    await act('cancel');
    await counts(['0','0','1']);
    await act('yes');
    await page.check('dialog [name=award]');
    await click('dialog .primary');
    await page.waitForSelector('dialog [role=alert]:not(:empty)');
    await page.fill('dialog textarea','测试一等奖');
    await page.setInputFiles('dialog input[type=file]',{name:'项目.txt',mimeType:'text/plain',buffer:Buffer.from('测试')});
    await act('remove');
    await page.setInputFiles('dialog input[type=file]',{name:'项目.txt',mimeType:'text/plain',buffer:Buffer.from('测试')});
    await click('dialog .primary');
    await page.waitForSelector('.g-dialog',{state:'detached'});
    await counts(['1','1','0']);
    await page.reload();
    await page.waitForSelector('.g-chart');
    await counts(['1','1','0']);
    await panel(2);
    assert.equal(await page.locator('[download]').count(),1);
    await act('edit');
    await page.fill('dialog textarea','修改');
    await click('dialog .primary');
    await page.waitForSelector('.g-dialog',{state:'detached'});
    await panel(1);
    assert.ok(!(await page.locator('#g-panel').innerText()).includes('一等奖'));
    await act('close');
    await act('panel');
    await click('.g-plan');
    await page.waitForSelector('#g-panel .is-error');
    await click('#mobile-schedule');
    await click('#mobile-growth');
    await page.waitForSelector('.g-chart');
    const api=page.context().request;
    const post=async(path,data)=>api.post(base+'/api/connect/account/'+path,{data});
    const register=async handle=>(await (await post('register',{handle,password:'TestPassword123'})).json()).account.id;
    const owner=await register('growth001');
    await post('data',{userStates:{expired:{isScheduled:true}}});
    await page.reload();
    await page.waitForSelector('.g-chart');
    await counts(['0','0','1']);
    await panel(3);
    await act('no');
    await page.waitForFunction(()=>document.querySelectorAll('.g-row b')[2]?.innerText==='0');
    await page.reload();
    await page.waitForSelector('.g-chart');
    await counts(['0','0','0']);
    assert.equal((await post('growth',{owner,version:0,content:{records:[],awards:[]}})).status(),409);
    await post('logout',{});
    const other=await register('growth002');
    assert.equal((await post('growth',{owner})).status(),403);
    assert.equal((await (await post('growth',{owner:other})).json()).content,null);
    const db = require('node:path').resolve(__dirname,'../校讯通数据库原型/campus-auto.sqlite3');
    if (require('node:fs').existsSync(db)) {
      delete process.env.CAMPUS_DATA_MODE;
      process.env.CAMPUS_SQLITE_PATH=db;
      const live = getCatalog();
      let charts=0;
      await page.unroute('**/api/connect/growth');
      await page.route('**/api/connect/growth',async route=>{
        const input=route.request().postDataJSON();
        const json=await analyze(input,{},async(config,prompt,payload)=>{
          if (payload.candidates) return {analysis:'测试',skills:['行动'],category:'竞赛',
            items:payload.candidates.slice(0,2).map(a=>({id:a.id,reason:'测试'}))};
          charts++;
          return {dimensions:['算法设计','沟通能力','软件工程','用户体验','数据管理','团队协作'].map(name=>({name,value:60,target:80,refs:[0]}))};
        });
        await route.fulfill({json});
      });
      await page.reload();
      await page.waitForSelector('.g-chart text',{state:'attached'});
      await page.waitForFunction(()=>document.querySelector('.g-chart text')?.textContent==='算法设计');
      await click('[data-key="考研"]');
      await page.waitForFunction(()=>document.querySelector('.g-chart text')?.textContent==='算法设计');
      await click('[data-key="就业"]');
      await page.waitForFunction(()=>document.querySelector('.g-chart text')?.textContent==='算法设计');
      assert.equal(charts,2);
      await panel(2);
      await act('new');
      await page.setInputFiles('dialog input[type=file]',{name:'proof.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
      await page.waitForSelector('dialog summary img');
      await click('dialog .primary');
      await page.waitForSelector('#g-panel summary img');
      await page.waitForFunction(()=>document.querySelector('.g-chart text')?.textContent==='算法设计' && !document.querySelector('.g-profile .loading'));
      assert.equal(charts,3);
      await click('.g-hit');
      assert.match(await page.locator('#g-basis').innerText(),/proof.png/);
      await click('.g-plan');
      if (opportunities(live,{},new Set()).length) {
        await click('#g-panel article a');
        await click('.back');
        const scheduledId = await page.locator('#g-panel [data-action=schedule]').first().getAttribute('data-id');
        await click('#g-panel [data-action=schedule]');
        await page.waitForSelector('#g-panel [data-action=schedule]:disabled');
        await click('#mobile-schedule');
        await page.waitForSelector('.month-group a[href="#/schedule/'+encodeURIComponent(scheduledId)+'?from=my-schedule"]');
      } else await page.getByText(/暂无合适活动/).waitFor();
      console.log('Official catalog and simulated AI checks passed');
    }
    for (const hash of ['welcome','favorites','sources','profile','']) {
      await page.goto(base+'/#/'+hash);
      await page.waitForFunction(p=>document.body.dataset.page===p,hash||'home');
    }
    assert.deepEqual(errors,[]);
    console.log('Growth checks passed');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
