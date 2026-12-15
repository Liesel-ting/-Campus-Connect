'use strict';
const growth = (() => {

  const defaults = {
    就业:'专业技能 项目实践 团队协作 职业探索 沟通表达 竞赛成果',
    考研:'专业基础 数学能力 英语能力 科研潜力 自主学习 学术实践',
    保研:'学术基础 科研实践 竞赛成果 综合素质 英语能力 项目成果',
    出国:'学术背景 语言能力 科研实践 跨文化交流 社会实践 项目成果',
  };
  const labels = ['已参加活动','已获奖记录','待确认记录','下一阶段能力诊断'];
  let session, dialog, guestDB;
  const active = s => session === s && route().page === 'growth';
  const date = t => new Date(Date.parse(t)+28800000).toISOString().slice(0,10).replaceAll('-','.');
  const button = (action,label,id='',css='button') =>
    `<button type="button" class="${css}" data-growth="${action}" data-key="${esc(id)}">${label}</button>`;

  async function storage(owner, input = {}) {
    if (owner) return accountRequest('/growth',{ owner, ...input });
    guestDB ||= new Promise((resolve,reject) => {
      const req = indexedDB.open('campus-growth',1);
      req.onupgradeneeded = () => req.result.createObjectStore('guest');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await guestDB;
    return new Promise((resolve,reject) => {
      const tx = db.transaction('guest','readwrite');
      const store = tx.objectStore('guest');
      const key = input.slot || 'archive';
      const request = store.get(key);
      let result;
      request.onsuccess = () => {
        result = request.result || {version:0};
        if (input.content) {
          if (input.version !== result.version) return tx.abort();
          result = {version:result.version+1,content:input.content};
          store.put(result,key);
        } else if (input.value) store.put({value:input.value},key);
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(Error('保存失败，请检查存储空间或刷新页面。'));
    });
  }
  function pending(s) {
    const known = new Set(s.records.map(r=>r.activityId));
    return [...activities.values()].filter(a=>stateOf(a.id).isScheduled && !known.has(a.id) &&
      happened(a.eventEndDate ? a.eventEndDate+'T23:59:59.999+08:00' : a.eventEndTime)).sort((a,b)=>Date.parse(b.eventEndTime)-Date.parse(a.eventEndTime));
  }
  function completed(s) {
    return s.records.filter(r=>r.completed).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  }
  function evidence(s) {
    return [...completed(s),...s.awards].map(({activityId,title,note,files,category,description,time,award})=>({
      activityId,title,note,category,description,time,award,attachmentCount:files.length,materials:files.map(f=>f.text).filter(Boolean),
    }));
  }
  function fallback(s) {
    const level = ['大一','大二','大三','大四','研究生'].indexOf(profile?.grade);
    const weights = {就业:[9,10,6,7,5,3],考研:[10,9,8,5,8,4],保研:[10,9,7,5,6,8],出国:[9,10,8,7,5,6]};
    return defaults[s.goal].split(' ').map((name,i)=>({
      name,value:0,target:32+Math.max(0,level)*8+weights[s.goal][i]*3,refs:[],
    }));
  }
  async function analyze(s,kind,force=false) {
    const plan = kind === 'plan';
    const ignored = Object.keys(userStates).filter(id=>stateOf(id).isIgnored);
    // Ignore the browser-only edit timestamp when restoring an account's analysis.
    const cacheProfile = s.owner && profile ? {...profile, updatedAt:undefined} : profile;
    const version = JSON.stringify([s.records.filter(r=>r.completed).length,s.awards.map(a=>a.updatedAt),cacheProfile,s.goal,plan && [catalogVersion,ignored,s.chart.data]]);
    if (!force && s[kind]?.version === version && (!plan || Date.now()-s[kind].started<3600000)) return;
    const job = s[kind] = { version, started:Date.now(), busy:true, data:s[kind]?.data };
    const slot = s.goal+'-'+kind;
    const input = {goal:s.goal,profile,evidence:evidence(s),ignored,dimensions:plan ? s.chart.data?.dimensions || fallback(s) : undefined};
    draw(s);
    try {
      const {value} = await storage(s.owner,{slot});
      if (s[kind] !== job || s !== session) return;
      if (value) job.data = value.data;
      if (!force && value?.version === version && (!plan || Date.now()-value.time<3600000)) return;
      draw(s);
      const response = await fetch('/api/connect/growth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (s[kind] !== job || s !== session) return;
      job.data = data;
      await storage(s.owner,{slot,value:{version,data,time:Date.now()}});
    } catch (err) {
      job.error = err.message === '尚未配置 AI 服务' ? err.message : 'AI 分析暂不可用';
    } finally {
      job.busy = false;
      if (s[kind] === job) {
        if (active(s) && !plan && s.panel===3) analyze(s,'plan');
        draw(s);
      }
    }
  }
  function status(job,kind) {
    if (!job || job.busy) return '<div class="notice loading" role="status">正在分析…</div>';
    return job.error ? `<div class="notice is-error" role="status">${job.error}${job.data?'，显示上次结果':''} ${button('retry','重试',kind,'text-button')}</div>` : '';
  }


  function radar(dims) {
    const point = (i,r) => [170+Math.sin(i*Math.PI/3)*r,140-Math.cos(i*Math.PI/3)*r];
    const polygon = (r,css='') => `<polygon class="${css}" points="${dims.map((d,i)=>point(i,typeof r==='number'?r:d[r])).join(' ')}"/>`;
    const names = dims.map(({name},i)=>{
      const [x] = point(i,110);
      const [,y] = point(i,i%3===0 ? 126 : 136);
      const left = i%3===0 ? 132 : i<3 ? 264 : 0;
      return `<g tabindex="0" role="button" aria-label="${esc(name)}" class="g-hit" data-node="${i}">
        <rect x="${left}" y="${Math.max(0, Math.min(222,y-29))}" width="76" height="58" fill="transparent"/>
        <text x="${x}" y="${y}" dominant-baseline="central" text-anchor="${i%3===0?'middle':i<3?'start':'end'}">${esc(name)}</text>
      </g>`;
    }).join('');
    const nodes = dims.map(({value},i)=>{
      const [x,y] = point(i,value);
      return `<g data-node="${i}"><circle class="g-dot" cx="${x}" cy="${y}" r="3.2"/>
        ${value>0 ? `<circle fill="transparent" cx="${x}" cy="${y}" r="12"/>` : ''}</g>`;
    }).join('');
    return `<svg class="g-chart" viewBox="0 0 340 280" role="group" aria-label="能力画像">
      ${[25,50,75,100].map(r=>polygon(r)).join('')}
      ${dims.map((d,i)=>`<line x1="170" y1="140" x2="${point(i,100)[0]}" y2="${point(i,100)[1]}"/>`).join('')}
      <g class="g-traces">${polygon('target','g-target')}${polygon('value','g-area')}${nodes}${names}</g></svg>`;
  }

  // Goals can change all six axes. Cross-fade each contour with its own labels.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let lastPicture = '';
  function updateRadar(s) {
    const plot = main.querySelector('.g-radar');
    const dimensions = s.chart?.data?.dimensions || fallback(s);
    const picture = radar(dimensions);
    if (plot.firstElementChild && lastPicture === picture) return;
    lastPicture = picture;
    const previous = plot.querySelector('.g-chart');
    const selected = previous?.querySelector('.g-hit:focus')?.dataset.node;
    plot.innerHTML = picture;
    main.querySelector('#g-basis').textContent = '';
    if (selected !== undefined) plot.querySelector(`.g-hit[data-node="${selected}"]`).focus({preventScroll:true});
    if (!previous || reducedMotion.matches || !plot.animate) return;
    previous.classList.replace('g-chart','g-previous');
    previous.setAttribute('aria-hidden','true');
    previous.setAttribute('inert','');
    previous.querySelectorAll('.g-hit').forEach(label=>{
      label.removeAttribute('tabindex');
      label.classList.remove('g-hit');
    });
    plot.append(previous);
    const fade = previous.animate([{opacity:1},{opacity:0}],{duration:190,easing:'ease-out',fill:'forwards'});
    fade.onfinish = () => previous.remove();
    plot.querySelector('.g-chart .g-traces').animate([{opacity:0},{opacity:1}],{duration:280,easing:'ease-out'});
  }
  function explain(target) {
    const s = session;
    const d = (s.chart.data?.dimensions || fallback(s))[target.dataset.node];
    const items = evidence(s);
    const names = d.basis || d.refs.map(i=>items[i]?.title).filter(Boolean);
    main.querySelector('#g-basis').textContent = d.name+' · '+(names.join('、') || '暂无相关经历依据');
  }
  function diagnosis(s) {
    const plan = s.plan?.data;
    const html = status(s.plan,'plan');
    if (!plan) return html;
    const matches = plan.items.filter(({id})=>{
      const a = activities.get(id);
      return a && !a.archive && !a.demo && !happened(a.registrationDeadline) && !happened(a.eventStartTime) &&
        !s.records.some(r=>r.activityId===id) && !stateOf(id).isIgnored;
    });
    return html+`<h3>当前经历分析</h3><p>${esc(plan.analysis)}</p><h3>下一阶段重点能力</h3>
      <ul>${plan.skills.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><h3>重点关注赛事 / 活动</h3>`+
      (matches.map(({id,reason})=>`<article><a href="#/activity/${encodeURIComponent(id)}?from=growth">${esc(activities.get(id).title)}</a>
      <p>推荐理由：${esc(reason)}</p><button class="button" data-action="schedule" data-id="${esc(id)}"
      ${stateOf(id).isScheduled?'disabled>已加入日程':'>加入日程'}</button></article>`).join('') || `<p>暂无合适活动，建议关注${esc(plan.category)}。</p>`);
  }
  function fileList(files,editing=false) {
    return files.map(({name,url},i)=>{
      if (!/^data:[^,]*;base64,/i.test(url)) return '';
      const img = /^data:image\/(png|jpeg|webp|gif);base64,/i.test(url);
      const href = img ? url : 'data:application/octet-stream;base64,'+url.slice(url.indexOf(',')+1);
      return `<div class="g-file">${img?`<details><summary><img src="${esc(url)}" alt="预览 ${esc(name)}" width="56" height="56"></summary><img loading="lazy" src="${esc(url)}" alt="${esc(name)}"></details>`:''}
       <a href="${esc(href)}" download="${esc(name)}">${esc(name)}</a>${editing?button('remove','移除',i,'text-button'):''}</div>`;
    }).join('');
  }
  function detail(s,lists) {
    const i = s.panel;
    if (i < 0) return '';
    const body = i===3 ? diagnosis(s) : lists[i].map((r,index)=>{
      if (i===0) return `<article class="g-completed"><time class="event-day">${date(r.time)}</time><span>${esc(r.title)}</span></article>`;
      if (i===1) return `<article class="g-award"><div><strong>${esc(r.title)}</strong>${r.note?`<p>${esc(r.note)}</p>`:''}${fileList(r.files)}</div>${button('edit','编辑',index,'text-button')}</article>`;
      return `<article class="g-pending"><div><strong>${esc(r.title)}</strong><div class="quiet">${date(r.eventEndTime)}</div></div>
        <div class="g-confirm"><p>是否已完成本次活动？</p>${button('yes','是',r.id,'button primary')} ${button('no','不是',r.id)}</div></article>`;
    }).join('');
    return `<section class="activity-panel" id="g-panel" aria-labelledby="g-title" data-panel="${i}"><div class="section-title"><h2 id="g-title">${labels[i]}</h2>${button('close','关闭','','text-button')}</div>
      <div class="g-content">${i===1?button('new','新增获奖记录'):''}${body||'<p class="empty">暂无记录</p>'}</div></section>`;
  }
  function draw(s) {
    if (!active(s)) return;
    const lists = [completed(s),s.awards,pending(s)];
    if (!main.querySelector('.growth')) {
      main.innerHTML = `<section class="growth"><div class="page-head"><h1>成长档案</h1></div>
      <div class="g-catalog"></div>
      <div class="g-grid"><section class="g-profile surface"><h2>能力画像</h2>
      <div class="g-goals" role="group" aria-label="发展目标">${Object.keys(defaults).map(g=>button('goal',g,g,'g-goal')).join('')}</div>
      <div class="g-radar"></div><div class="g-legend"><span>已有经历覆盖</span><span>阶段目标参考</span></div>
      <div id="g-basis" class="quiet" aria-live="polite"></div><div class="g-status"></div></section>
      <section class="g-records"><h2>成长记录</h2><div>${lists.map((_,i)=>button('panel',`${labels[i]}<b></b>`,i,'g-row')).join('')}
      ${button('panel','AI 诊断下一阶段锻炼能力',3,'button g-plan')}</div></section></div></section>`;
    }
    const catalog = main.querySelector('.g-catalog');
    catalog.innerHTML = catalogStatus==='error' ? '<div role="alert" class="notice is-error">日程读取失败 <button class="text-button" data-action="load">重试</button></div>' : '';
    main.querySelectorAll('.g-goal').forEach(el => el.setAttribute('aria-pressed',String(el.dataset.key===s.goal)));
    updateRadar(s);
    const feedback = main.querySelector('.g-status');
    const message = status(s.chart,'chart');
    if (feedback.innerHTML !== message) {
      const retrying = feedback.contains(document.activeElement);
      feedback.innerHTML = message;
      if (retrying) main.querySelector('.g-goal[aria-pressed=true]').focus({preventScroll:true});
    }
    main.querySelectorAll('.g-row b').forEach((el,i) => {
      const count = String(lists[i].length);
      if (el.textContent !== count) {
        if (el.textContent && !reducedMotion.matches) el.animate?.([{opacity:.35},{opacity:1}],{duration:210,easing:'ease-out'});
        el.textContent = count;
      }
    });
    main.querySelectorAll('[data-growth=panel]').forEach(el => {
      el.setAttribute('aria-expanded', String(+el.dataset.key === s.panel));
      if (+el.dataset.key === s.panel) el.setAttribute('aria-controls','g-panel');
      else el.removeAttribute('aria-controls');
    });

    // Analysis can resolve while a file preview is open. Keep untouched records mounted.
    const panel = main.querySelector('#g-panel');
    if (s.panel<0) { panel?.remove(); return; }
    const unchanged = panel?.dataset.panel===String(s.panel);
    const version = s.panel===2 ? JSON.stringify(lists[2].map(a=>[a.id,a.title,a.eventEndTime])) : String(s.version);
    if (s.panel!==3 && unchanged && panel.dataset.version===version) return;
    const focused = panel?.contains(document.activeElement) ? document.activeElement : null;
    panel?.remove();
    main.querySelector('.growth').insertAdjacentHTML('beforeend',detail(s,lists));
    const next = main.querySelector('#g-panel');
    next.dataset.version = version;
    if (!unchanged) next.classList.add('g-enter');
    if (focused) {
      const link = focused.hash && Array.from(next.querySelectorAll('a')).find(a=>a.hash===focused.hash);
      const chosen = focused.dataset.id && Array.from(next.querySelectorAll('[data-id]')).find(el=>el.dataset.id===focused.dataset.id);
      (link || chosen?.closest('article').querySelector('a') || next.querySelector('[data-growth=close]')).focus({preventScroll:true});
    }
  }
  async function open() {
    if (!accountReady || catalogStatus==='loading') {
      main.innerHTML='<p class="empty loading">正在加载…</p>';
      return;
    }
    const preference = profile?.careerDirections?.map(x=>x==='升学考研'?'考研':x).find(x=>Object.hasOwn(defaults,x)) || '就业';
    const s = session ||= { owner:account?.id, panel:-1 };
    if (!s.records) {
      main.innerHTML='<p class="empty loading">正在加载…</p>';
      if (s.loading) return;
      s.loading=true;
      try {
        const {version,content} = await storage(s.owner);
        Object.assign(s,{version},content || {records:[],awards:[]});
      } catch {
        if (active(s)) main.innerHTML = `<p class="empty">档案读取失败 ${button('reload','重试')}</p>`;
        return;
      } finally { s.loading=false; }
    }
    if (!active(s)) return;
    if (s.preference!==preference) {
      s.goal=s.preference=preference;
      s.chart=s.plan=null;
    }
    analyze(s,'chart');
    if (s.panel===3 && !s.chart.busy) analyze(s,'plan');
    draw(s);
  }


  async function save(s,activity,completed,note='',files=[],award=null,index=-1) {
    if (s.saving || !active(s)) return;
    const records = [...s.records], awards = [...s.awards];
    if (activity) {
      if (!pending(s).some(a=>a.id===activity.id)) throw Error('日程已更新，请重新确认。');
      const {id,title,eventStartTime,eventEndTime,category,description} = activity;
      records.push({activityId:id,title,category,description:description?.slice(0,800),time:eventStartTime||eventEndTime,
        completed,note,files,confirmedAt:Date.now()});
    }
    if (award) {
      const item = {...award,award:true,files,note,updatedAt:Date.now()};
      if (index<0) awards.unshift(item);
      else awards[index]=item;
    }
    const content = {records,awards};
    if (JSON.stringify(content).length>21000000) throw Error('档案容量不足，请压缩附件。');
    s.saving=true;
    try {
      const {version} = await storage(s.owner,{version:s.version,content});
      Object.assign(s,{version,records,awards,plan:null});
      if (active(s) && (completed || award)) analyze(s,'chart');
      draw(s);
    } finally { s.saving=false; }
  }

  async function readFile(file) {
    const url = await new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = ()=>resolve(reader.result);
      reader.onerror = ()=>reject(Error('附件读取失败'));
      reader.readAsDataURL(file);
    });
    const text = /\.(txt|md|csv|json)$/i.test(file.name) ? (await file.text()).slice(0,3000) : '';
    return {name:file.name,url,text,size:file.size};
  }

  function edit(s,activity,index=-1) {
    // A new edit can begin while the previous dialog is fading out.
    document.querySelectorAll('.g-dialog:not([open])').forEach(el=>el.remove());
    const old = s.awards[index];
    const files = [...(old?.files || [])];
    const box = dialog = document.createElement('dialog');
    const opener = document.activeElement;
    box.className='g-dialog';
    box.setAttribute('aria-labelledby','g-heading');
    box.innerHTML=`<form class="form"><h2 id="g-heading">${activity?esc(activity.title):old?'编辑获奖记录':'新增获奖记录'}</h2>
      ${activity?'':labeled('活动或奖项名称',`<input type="text" name="title" maxlength="120" value="${esc(old?.title)}">`)}
      ${labeled(activity?'文字记录':'获奖情况',`<textarea name="note" maxlength="3000">${esc(old?.note)}</textarea>`)}
      ${labeled('图片或附件（合计不超过 5 MB）','<input type="file" name="attachments" multiple>')}<div id="g-files" aria-live="polite"></div>
      ${activity?'<label class="check"><input type="checkbox" name="award">同时添加为获奖记录</label>':''}
      <div class="notice is-error" role="alert"></div><div class="actions"><button class="button primary">保存</button>
      ${button('cancel','取消')}</div></form>`;
    document.body.append(box);
    const form = box.querySelector('form');
    const picker = form.querySelector('[type=file]');
    const submit = form.querySelector('.primary');
    const error = form.querySelector('[role=alert]');
    const refresh = ()=>box.querySelector('#g-files').innerHTML=fileList(files,true);
    refresh();
    picker.onchange=async ()=>{
      error.textContent='';
      picker.disabled=submit.disabled=true;
      try {
        const added = [...picker.files];
        if (added.some(file=>!file.size)) throw Error('无法上传空文件。');
        if ([...files,...added].reduce((n,f)=>n+f.size,0)>5*1024*1024) throw Error('单条记录附件合计不能超过 5 MB。');
        files.push(...await Promise.all(added.map(readFile)));
        refresh();
      } catch (e) { error.textContent=e.message; }
      finally { picker.value=''; picker.disabled=submit.disabled=false; }
    };
    box.onclick=e=>{
      if (s.saving) return;
      const {growth,key} = e.target.dataset;
      if (growth==='cancel') box.close();
      if (growth==='remove') {
        files.splice(+key,1);
        refresh();
        (box.querySelectorAll('[data-growth=remove]')[Math.min(+key,files.length-1)] || picker).focus();
      }
    };
    box.oncancel=e=>{ if (s.saving) e.preventDefault(); };
    box.onclose=()=>{
      const closing = box.getAnimations?.() || [];
      if (closing.length) Promise.allSettled(closing.map(animation=>animation.finished)).then(()=>box.remove());
      else box.remove();
      if (dialog!==box) return;
      dialog=null;
      if (!active(s)) return;
      const replacement = Array.from(main.querySelectorAll('[data-growth]')).find(el =>
        el.dataset.growth===opener.dataset.growth && el.dataset.key===opener.dataset.key);
      (replacement || main.querySelector('[data-growth=close]'))?.focus();
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if (submit.disabled || s.saving) return;
      const fields = new FormData(form);
      const title = activity?.title || fields.get('title').trim();
      const note = fields.get('note').trim();
      const award = !activity || fields.has('award');
      if (award && !note && !files.length) {
        form.elements.note.focus();
        error.textContent='请填写获奖情况或上传证明材料。';
        return;
      }
      submit.textContent='保存中…';
      submit.disabled=picker.disabled=true;
      try {
        await save(s,activity,true,note,files,award?{title:title||files[0]?.name||note.slice(0,30),activityId:activity?.id||old?.activityId}:null,index);
        box.close();
        if (active(s)) announce('记录已保存。');
      } catch (err) { error.textContent=err.message; }
      finally { submit.disabled=picker.disabled=false; submit.textContent='保存'; }
    };
    box.showModal();
  }

  document.addEventListener('keydown',e=>{
    if (e.target.matches('.g-hit') && ['Enter',' '].includes(e.key)) { e.preventDefault(); explain(e.target); }
  });
  for (const type of ['focusin','pointerover','click']) document.addEventListener(type,e=>{
    const node = e.target.closest?.('.g-chart [data-node]');
    if (node) explain(node);
  });
  document.addEventListener('click',async e=>{
    const btn = e.target.closest('#main [data-growth]');
    if (!btn || !session || session.saving) return;
    const s = session;
    const {growth:action,key} = btn.dataset;
    switch (action) {
      case 'reload': return open();
      case 'goal':
        if (key===s.goal) return;
        s.goal=key;
        s.chart=s.plan=null;
        analyze(s,'chart');
        return;
      case 'close': {
        const index=s.panel;
        s.panel=-1;
        draw(s);
        main.querySelector('[data-growth=panel][data-key="'+index+'"]')?.focus();
        return;
      }
      case 'panel':
        s.panel=+key;
        if (s.panel===3 && !s.chart.busy) analyze(s,'plan',Boolean(s.plan?.error));
        draw(s);
        main.querySelector('[data-growth=close]').focus({preventScroll:true});
        main.querySelector('#g-panel').scrollIntoView({block:'nearest'});
        return;
      case 'retry': return analyze(s,key,true);
      case 'new': return edit(s);
      case 'edit': return edit(s,null,+key);
      case 'yes': return edit(s,activities.get(key));
      case 'no':
        try { await save(s,activities.get(key),false); }
        catch (err) { alert(err.message); }
    }
  });
  window.addEventListener('hashchange',()=>dialog?.close());
  setInterval(()=>{
    if (session?.records && active(session) && !dialog && !document.hidden) {
      const count = main.querySelectorAll('.g-row b')[2];
      if (count && +count.textContent!==pending(session).length) draw(session);
    }
  },30000);
  return {open,reset(){ session=null; dialog?.close(); }};

})();
