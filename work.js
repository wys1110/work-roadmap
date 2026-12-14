(() => {
  'use strict';
  const project = 'https://ljutcgmgtqfkwkxdbiyb.supabase.co';
  const callback = 'https://wys1110.github.io/work-roadmap/';
  const api=project+'/functions/v1/work-roadmap-api';
  const $=id=>document.getElementById(id);
  const challengeKey='work-roadmap.pkce.v1';
  const resumeKey='work-roadmap.reload.v1';
  const maxAge=3600000;
  const expired='로그인 시간이 끝났습니다. 다시 로그인해 주세요.';
  let expiresAt=0, historyKey=null;
  const hint=$('hint'), login=$('login'), list=$('list'), board=$('planPage');
  let session, timer, generation=0, year=2027, page='home', lastRevision=0, saving=false, refreshQueued=false;
  let loadedAt=0;
  const editor=window.PlanBoard.create(board,{read,save,onAuth:()=>lock('로그인 시간이 끝났습니다. 다시 로그인해 주세요.')});
  const base64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
  function route(hash) {
    if (hash.startsWith('#2026')) year=2026;
    else if (hash.startsWith('#2027')) year=2027;
    page=hash.match(/(?:#|-)(tasks|ideas|prompts)$/)?.[1]||'home';
    const suffix=page==='home'?'':'-'+page;
    for(const el of $('tabs').children)el.hash=String(year)+(el.id==='home'?'':'-'+el.id);
    const isLibrary=page==='ideas'||page==='prompts';
    $('years').hidden=isLibrary;
    $('title').textContent=page==='home'?year+'년 연간 로드맵':page==='tasks'?year+'년 업무 정리':$(page).textContent;
    document.title=$('title').textContent+' · Work Roadmap';
    for(const el of $('years').children) {
      el.hash=el.textContent.slice(0,4)+suffix;
      el.removeAttribute('aria-current');
      if (el.hash.startsWith('#'+year)) el.setAttribute('aria-current','page');
    }
    for(const el of $('tabs').children) {
      if (el.id===page) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    }
  }
  // Keep the encrypted envelope separate from its per-login key. Neither
  // browser location by itself contains a usable credential or board data.
  function forgetResume(){
    historyKey=null;
    try {sessionStorage.removeItem(resumeKey);}catch{}
    try {if(history.state?.roadmapKey)history.replaceState(null,'');}catch{}
  }
  function bindHistory(){
    if(!historyKey || history.state?.roadmapKey===historyKey)return;
    try {history.replaceState({roadmapKey:historyKey},'');}catch{forgetResume();}
  }
  const toBytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const encode=bytes=>btoa(String.fromCharCode(...bytes));
  async function remember(credential,until,seq){
    const raw=crypto.getRandomValues(new Uint8Array(32));
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
    const plain=new TextEncoder().encode(JSON.stringify({credential,until}));
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
    if(seq!==generation)return;
    sessionStorage.setItem(resumeKey,encode(iv)+encode(new Uint8Array(data)));
    historyKey=encode(raw);
    bindHistory();
  }
  async function recalled(){
    const nav=performance.getEntriesByType?.('navigation')?.[0];
    if(nav?nav.type!=='reload':performance.navigation?.type!==1)return;
    const raw=history.state?.roadmapKey, saved=sessionStorage.getItem(resumeKey);
    if(!raw || !saved || saved.length>20000)return;
    const key=await crypto.subtle.importKey('raw',toBytes(raw),'AES-GCM',false,['decrypt']);
    const iv=toBytes(saved.slice(0,16));
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,toBytes(saved.slice(16)));
    return {...JSON.parse(new TextDecoder().decode(bytes)),raw};
  }
  function lock(message,keepResume=false){
    clearTimeout(timer);
    if(!keepResume)forgetResume();
    expiresAt=0;
    historyKey=null;
    ++generation;
    session=null;
    refreshQueued=false;
    lastRevision=0;
    editor.clear();clearEntry();
    list.replaceChildren(); $('library').replaceChildren(); $('metrics').replaceChildren();
    $('notice').textContent='';
    for(const id of ['tabs','workspace','logout']) $(id).hidden=true;
    $('gate').hidden=false;
    if (message) hint.textContent=message;
    login.disabled=false;
  }
  async function post(body,credential=session) {
    const headers={'Content-Type':'application/json'};
    if(credential) headers.Authorization='Bearer '+credential;
    const result=await fetch(api,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',
      cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});
    if(result.status===401 || result.status===403)throw Error(result.status===401?'AUTH_REQUIRED':'ACCESS_DENIED');
    const value=await result.json();
    if(!result.ok||value.error) throw Error(value.error||'REQUEST_FAILED');
    return value;
  }
  async function signIn() {
    forgetResume();
    login.disabled=true;
    try {
      hint.textContent='로그인 서버에 연결하고 있습니다.';
      const ready=await post({operation:'status'});
      if(!ready.loginEnabled) return lock('Google 로그인 복귀 주소를 설정 중입니다. 설정이 끝나면 다시 시도해 주세요.');
      const verifier=base64(crypto.getRandomValues(new Uint8Array(48)));
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
      sessionStorage.setItem(challengeKey,JSON.stringify({verifier,created:Date.now(),hash:location.hash}));
      const url=new URL(project+'/auth/v1/authorize');
      url.search=new URLSearchParams({provider:'google',redirect_to:callback,code_challenge:base64(new Uint8Array(hash)),code_challenge_method:'s256'});
      hint.textContent='Google 로그인을 여는 중입니다.';
      location.assign(url.href);
    } catch { lock('로그인 서버에 연결할 수 없습니다. 네트워크와 브라우저 설정을 확인해 주세요.'); }
  }
  function element(tag,text,cls) {
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  }
  const entryDialog=$('entryDialog'),fields=$('entryFields'),entryError=$('entryError');
  let editing=null;
  const makeButton=(text,cls,run)=>{
    const b=element('button',text,cls);
    b.type='button';b.onclick=run;return b;
  };
  function scheduleButton(data,item){
    const button=makeButton(item?'일정 수정':'일정 추가',item?'subtle':'primary',()=>{
      if(!saving)editor.editFromList(data,year,button);
    });
    button.dataset.command=item?'edit-event':'add-event';
    if(item)button.dataset.key=item.id;
    return button;
  }
  const types={
    steps:{title:'체크 항목',fields:[['항목 이름',90]]},
    ideas:{title:'아이디어',fields:[['제목',70],['내용',500],['소요 시간',32,'시간 미정']]},
    prompts:{title:'설문 문항',fields:[['구분',32,'일반'],['질문',240],['응답 형식 또는 선택지',300,'자유 응답']]}
  };
  function entryBusy(value){
    for(const el of $('entryForm').elements)el.disabled=value;
    $('entrySave').textContent=value?'저장 중…':'저장';
  }
  function clearEntry(){
    if(entryDialog.open)entryDialog.close();
    editing=null;fields.replaceChildren();$('entryContext').textContent='';
    entryError.textContent='';entryError.hidden=true;
  }
  function dismissEntry(){
    if(saving)return;
    const refresh=editing?.reload;
    clearEntry();
    if(refresh&&session)void load(false);
  }
  $('entryClose').onclick=$('entryCancel').onclick=dismissEntry;
  entryDialog.oncancel=e=>{e.preventDefault();dismissEntry();};
  function editEntry(data,item,index=-1){
    if(saving||!session||editing)return;
    const kind=item?'steps':page, def=types[kind];
    const values=index<0?[]:item?[item.steps[index]]:data.kit[kind][index];
    editing={kind,item,index,data};
    $('entryTitle').textContent=def.title+(index<0?' 추가':' 수정');
    $('entryContext').textContent=item?item.title+' · 이 일정에만 적용됩니다.':'모든 연도에 함께 적용됩니다.';
    for(const [i,[name,max,initial]] of def.fields.entries()){
      const label=element('label',null,'roadmap-editor-field');
      const input=element(max>120?'textarea':'input');
      input.value=values[i]??initial??'';input.required=true;input.maxLength=max;
      input.id='entry-field-'+i;input.spellcheck=false;
      if(max>120)input.rows=i===1?4:2;
      label.append(element('span',name),input);fields.append(label);
    }
    entryBusy(false);entryDialog.showModal();
    $(kind==='prompts'?'entry-field-1':'entry-field-0').focus();
  }
  $('entryForm').onsubmit=async e=>{
    e.preventDefault();
    if(!editing||saving||editing.stale||!session)return;
    const {data,item,index,kind}=editing;
    const value=[...fields.querySelectorAll('input,textarea')].map(el=>el.value.trim());
    if(value.some(v=>!v)){entryError.textContent='빈 칸을 채워 주세요.';entryError.hidden=false;return;}
    const key=JSON.stringify(value);
    if(editing.key!==key){editing.key=key;editing.token=crypto.randomUUID();}
    const request={kind,index,value,requestId:editing.token,seq:item?item.seq:data.kit.seq};
    if(item){request.id=item.id;request.baseRevision=data.revision;}
    const seq=++generation,hash=location.hash;
    saving=true;entryBusy(true);$('reload').disabled=true;entryError.hidden=true;
    try{
      const result=await post({operation:'edit',year,request});
      if(!session||seq!==generation||hash!==location.hash)return;
      clearEntry();
      if(item){metrics(result);renderList(result);lastRevision=result.revision;}
      else renderLibrary(result);
      notice('');
      const pos=index<0?(item?result.events.find(x=>x.id===item.id)?.steps.length:result.kit[kind].length)-1:index;
      const target=$(item?'edit-'+item.id+'-'+pos:'card-'+kind+'-'+pos);
      if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}
    }catch(err){
      if(!session||seq!==generation||!editing)return;
      if(['AUTH_REQUIRED','ACCESS_DENIED'].includes(err.message))return lock('다시 로그인해 주세요.');
      editing.stale=err.message==='ROADMAP_CONFLICT';
      editing.reload=editing.stale||err.message==='STORE_UNAVAILABLE'||!['INVALID_ROADMAP','ROADMAP_LIMIT','PRIVATE_LABEL'].includes(err.message);
      entryError.textContent=editing.stale?'다른 화면의 변경이 먼저 저장됐습니다. 입력 내용을 복사한 뒤 닫으면 최신 내용을 불러옵니다.':
        err.message==='PRIVATE_LABEL'?'개인정보나 내부 정보가 없는 표현으로 바꿔 주세요.':
        err.message==='ROADMAP_LIMIT'?'한 일정에 체크 항목을 30개까지 추가할 수 있습니다.':
        err.message==='INVALID_ROADMAP'?'입력한 내용을 확인해 주세요.':'저장 여부를 확인하지 못했습니다. 다시 시도해 주세요.';
      entryError.hidden=false;
    }finally{
      saving=false;entryBusy(false);$('reload').disabled=false;
      if(editing?.stale)$('entrySave').disabled=true;
      if(session&&hash!==location.hash)void load(true);
      else if(session&&refreshQueued&&!editing)void load(false);
    }
  };
  const completed=e=>e.mask.toString(2).split('1').length-1;
  function metrics(data){
    const counts=$('metrics'), total=data.events.reduce((sum,e)=>sum+e.steps.length,0);
    const done=data.events.reduce((sum,e)=>sum+completed(e),0);
    const pct=total?Math.round(done*1000/total)/10:0;
    const group=(title,value)=>{
      const b=element('div',null,'measure');
      b.append(element('span',title),element('strong',value));return b;
    };
    const progress=element('progress');
    progress.max=total||1;progress.value=done;progress.setAttribute('aria-label','준비 항목 완료율');
    const cta=element('a',null,'measure meter');
    cta.href='#'+year+'-tasks';
    cta.append(element('span','준비 체크'),element('strong',total?pct+'%':'—'),progress,element('span',done+' / '+total));
    counts.replaceChildren(group('활동',data.activities.length+'개'),group('일정',data.events.length+'건'),cta);
    counts.hidden=false;
  }
  const period=e=>e.month==null?'기타':e.month+'월'+(e.endMonth?'~'+e.endMonth+'월':'');
  function renderList(data){
    const open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.id));
    const focus=list.contains(document.activeElement)?document.activeElement?.id:'';
    const names=new Map(data.activities.map(a=>[a.id,a.name]));
    const body=element('div',null,'entries');
    const choices=element('div',null,'choices');
    const title=element('h2','일정별 체크리스트');
    const select=(id,placeholder,pairs)=>{
      const el=element('select');el.id=id;el.setAttribute('aria-label',placeholder);
      el.add(new Option(placeholder,''));
      for(const [value,label] of pairs)el.add(new Option(label,value));
      const previous=$(id)?.value;
      if(previous&&[...el.options].some(o=>o.value===previous))el.value=previous;
      el.onchange=()=>draw();
      return el;
    };
    const months=select('fMonth','모든 월',Array.from({length:12},(_,i)=>[i+1,(i+1)+'월']));
    const categories=select('fGroup','모든 활동',data.activities.map(a=>[a.id,a.name+' ('+data.events.filter(e=>e.activityId===a.id).length+')']));
    const count=element('span');count.setAttribute('aria-live','polite');
    const filters=element('div',null,'list-filters');filters.append(months,categories);
    const label=element('div',null,'list-title');label.append(title,count);
    choices.append(label,filters,scheduleButton(data));
    function draw(){
      body.replaceChildren();
      const items=data.events.filter(e=>(!categories.value||categories.value===e.activityId)&&(!months.value||
        (e.month&&e.month<=+months.value&&(e.endMonth||e.month)>=+months.value))).sort((a,b)=>(a.month??13)-(b.month??13));
      count.textContent=items.length+'건';
      if(!items.length)body.append(element('p','이 조건에 맞는 일정이 없습니다.'));
      for(const item of items){
        const details=element('details');details.dataset.id=item.id;details.open=open.has(item.id);
        details.ontoggle=()=>details.open?open.add(item.id):open.delete(item.id);
        const summary=element('summary');
        const namesBlock=element('div',null,'item-title');
        const activityName=names.get(item.activityId);
        const activityLabel=element('small',activityName);
        activityLabel.dataset.tone=PlanBoard.activityTone(activityName);
        namesBlock.append(activityLabel,element('strong',item.title));
        const number=completed(item);
        summary.append(element('span',period(item),'period'),namesBlock,
          element('span',number+' / '+item.steps.length,'badge'+(number===item.steps.length?' complete':'')));
        const steps=element('div',null,'steps');
        for(const [i,label] of item.steps.entries()){
          const box=element('input');box.type='checkbox';box.id='step-'+item.id+'-'+i;
          box.checked=!!(item.mask&(1<<i));
          box.onchange=()=>updateCheck(item,data,i,box);
          const row=element('label');row.append(box,element('span',label));
          const edit=makeButton('수정','edit-step',()=>editEntry(data,item,i));
          edit.id='edit-'+item.id+'-'+i;edit.setAttribute('aria-label',label+' 수정');
          const line=element('div',null,'step-line');line.append(row,edit);steps.append(line);
        }
        const tools=element('div',null,'item-tools');
        tools.append(makeButton('항목 추가','subtle',()=>editEntry(data,item)),scheduleButton(data,item));
        details.append(summary,steps,tools);body.append(details);
      }
    }
    draw();
    list.replaceChildren(choices,body);
    if(focus)$(focus)?.focus({preventScroll:true});
  }
  async function updateCheck(item,data,index,box){
    if(saving||!session){box.checked=!box.checked;return;}
    const request={id:item.id,seq:item.seq,baseRevision:data.revision,mask:item.mask^(1<<index),requestId:crypto.randomUUID()};
    const seq=++generation, hash=location.hash;
    saving=true;$('reload').disabled=true;
    for(const el of list.querySelectorAll('input,select,button'))el.disabled=true;
    list.setAttribute('aria-busy','true');
    notice('저장 중…');
    let error='';
    try {
      const result=await post({operation:'check',year,request});
      if(seq!==generation||!session||hash!==location.hash)return;
      lastRevision=result.revision;metrics(result);renderList(result);
      $(box.id)?.focus({preventScroll:true});notice('');
    } catch(e) {
      if(seq!==generation||!session)return;
      if(['AUTH_REQUIRED','ACCESS_DENIED'].includes(e.message))return lock('다시 로그인해 주세요.');
      box.checked=!box.checked;
      error=e.message==='ROADMAP_CONFLICT'?'다른 화면에서 먼저 변경했습니다. 최신 상태를 확인해 주세요.':'저장 여부를 확인할 수 없습니다. 새로고침해 주세요.';
    } finally {
      saving=false;$('reload').disabled=false;list.removeAttribute('aria-busy');
      for(const el of list.querySelectorAll('input,select,button'))el.disabled=false;
      if(session&&hash!==location.hash)void load(true);
      else if(session&&(refreshQueued||error)){
        refreshQueued=false;await load(false);
        if(error&&session&&hash===location.hash)notice(error);
      }
    }
  }
  function renderLibrary(data){
    const prompts=page==='prompts';
    const library=$('library'),grid=element('div',null,'cards');
    const copy=(text,label)=>{
      const btn=element('button',label,'copy');
      btn.onclick=async()=>{
        try{await navigator.clipboard.writeText(text);btn.textContent='복사됨';}
        catch{const range=document.createRange();range.selectNodeContents(btn.closest('article')??grid);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);notice('선택한 내용을 직접 복사해 주세요.');}
      };
      return btn;
    };
    const header=element('div',null,'choices');
    const lines=[];
    for(const [i,[a,b,c]] of (prompts?data.kit.prompts:data.kit.ideas).entries()){
      const card=element('article'),meta=element('div',null,'card-meta');
      const text=prompts?b+'\n'+c:a+'\n'+b;
      lines.push(text);
      meta.append(element('span',prompts?a:c,'badge'),element('span',String(i+1).padStart(2,'0')));
      const actions=element('div',null,'card-actions');
      const edit=makeButton('수정','edit-card',()=>editEntry(data,null,i));
      edit.id='card-'+page+'-'+i;edit.setAttribute('aria-label',(prompts?'문항 ':'아이디어 ')+(i+1)+' 수정');
      actions.append(copy(text,prompts?'문항 복사':'아이디어 복사'),edit);
      card.append(meta,element('h2',prompts?b:a),element('p',prompts?c:b),actions);
      grid.append(card);
    }
    header.append(element('p',prompts?'문항을 골라 복사하세요. 여기서는 응답을 받지 않습니다.':'가볍게 시도해 볼 수 있는 활동입니다.'));
    const controls=element('div',null,'item-tools');
    if(prompts)controls.append(copy(lines.join('\n\n'),'전체 복사'));
    controls.append(makeButton(prompts?'문항 추가':'아이디어 추가','primary',()=>editEntry(data,null)));
    header.append(controls);
    library.replaceChildren(header,grid);
  }
  function read(y){return post({operation:'read',year:y});}
  async function save(request,y){
    const cred=session;
    const originalHash=location.hash;
    ++generation; saving=true; $('reload').disabled=true;
    try {
      let result=await post({operation:'save',year:y,request},cred);
      if (refreshQueued && session===cred && y===year) {
        refreshQueued=false;
        const latest=await read(y);
        if(latest.revision>result.revision)result=latest;
      }
      if(session===cred && y===year){
        lastRevision=result.revision;metrics(result);
        if(page==='tasks'){
          const added=request.action.type==='add-event', id=added?result.events.at(-1)?.id:request.action.id;
          if(added){$('fMonth').value='';$('fGroup').value='';}
          renderList(result);
          const details=[...list.querySelectorAll('details')].find(d=>d.dataset.id===id);
          if(details){details.open=true;details.scrollIntoView({block:'nearest'});}
          notice(request.action.type.startsWith('delete-')?'삭제했습니다.':'저장했습니다.');
        }
      }
      return result;
    } finally {
      saving=false; $('reload').disabled=false;
      if (session && originalHash!==location.hash) setTimeout(()=>load(true),0);
      else if(session && refreshQueued) setTimeout(()=>load(false),0);
    }
  }
  function notice(message=''){$('notice').textContent=message;$('notice').hidden=!message;}
  async function load(reset){
    if(!session)return;
    if(Date.now()>=expiresAt)return lock(expired);
    if(saving){refreshQueued=true;return;}
    if(!reset&&(editor.locked()||editing))return;
    refreshQueued=false;
    const seq=++generation;
    if(reset){
      editor.clear();clearEntry(); list.replaceChildren(); lastRevision=0;
      route(location.hash);
      board.hidden=page!=='home';list.hidden=page!=='tasks';
      $('metrics').hidden=true;$('library').replaceChildren();
      $('library').hidden=page!=='ideas'&&page!=='prompts';
      notice('불러오는 중…');
    }
    $('reload').disabled=true;
    try {
      const data=await (page==='ideas'||page==='prompts'?post({operation:'library',year}):read(year));
      if(seq!==generation || !session || data.revision<lastRevision || editor.locked() || editing)return;
      if(Date.now()>=expiresAt)return lock(expired);
      $('gate').hidden=true;
      for(const id of ['tabs','workspace','logout']) $(id).hidden=false;
      notice();
      if(page==='tasks'||page==='home'){
        metrics(data);
        if(page==='tasks')renderList(data);
        else if(data.revision!==lastRevision)editor.show(data,year);
      }else renderLibrary(data);
      lastRevision=data.revision??0;
      loadedAt=Date.now();
    } catch(e){
      if(seq!==generation)return;
      if(['AUTH_REQUIRED','ACCESS_DENIED'].includes(e.message))lock('로그인이 만료됐습니다. 다시 로그인해 주세요.');
      else if(!$('gate').hidden)lock('연결을 확인한 뒤 새로고침하거나 다시 로그인해 주세요.',true);
      else notice('최신 내용을 가져오지 못했습니다. 네트워크를 확인하고 새로고침해 주세요.');
    } finally { if(seq===generation) $('reload').disabled=false; }
  }
  function enter(credential,until){
    const remaining=until-Date.now();
    if(typeof credential!=='string'||!credential||!Number.isSafeInteger(until)||remaining<=0||remaining>maxAge)return lock(expired);
    session=credential;
    expiresAt=until;
    timer=setTimeout(()=>lock(expired),remaining);
    return load(true);
  }
  async function start(){
    if(window.top!==window.self || window.opener) {hint.textContent='주소를 새 탭에서 직접 열어 주세요.';return;}
    const seq=generation;
    const query=new URLSearchParams(location.search);
    const code=query.get('code');
    if(!code && !location.search && !location.hash.includes('=')){
      let previous;
      try{previous=await recalled();}catch{}
      if(seq!==generation)return;
      if(!previous){forgetResume();login.disabled=false;return;}
      hint.textContent='로그인 상태를 확인하고 있습니다.';
      historyKey=previous.raw;
      bindHistory();
      return enter(previous.credential,previous.until);
    }
    forgetResume();
    history.replaceState(null,'',location.pathname);
    let pending;
    try{
      pending=JSON.parse(sessionStorage.getItem(challengeKey));
      sessionStorage.removeItem(challengeKey);
    }catch{}
    if(!code || !pending || Date.now()-pending.created>600000) return lock('로그인을 완료하지 못했습니다. 이 탭에서 다시 시도해 주세요.');
    hint.textContent='접근 권한을 확인하고 있습니다.';
    try{
      const result=await post({operation:'login',verifier:pending.verifier,code});
      if(seq!==generation)return;
      if(!result.session || !Number.isSafeInteger(result.ttl) || result.ttl<=0)throw Error('AUTH_REQUIRED');
      const until=Date.now()+Math.min(maxAge,result.ttl);
      history.replaceState(null,'',location.pathname+(/^#(202[67](-(tasks|ideas|prompts))?|tasks|ideas|prompts)$/.test(pending.hash)?pending.hash:'#2027'));
      try{await remember(result.session,until,seq);}catch{forgetResume();}
      if(seq===generation)await enter(result.session,until);
    }catch(e){
      lock(e.message==='ACCESS_DENIED'?'접근 권한이 없는 계정입니다.':e.message==='AUTH_REQUIRED'?'로그인이 만료됐습니다. 다시 로그인해 주세요.':'인증 서버에 연결하지 못했습니다. 네트워크를 확인해 주세요.');
    }
  }
  $('planEditor').addEventListener('close',()=>{
    if(session&&page==='tasks'&&!saving)void load(false);
  });
  login.onclick=signIn;
  $('logout').onclick=()=>{
    const credential=session;
    lock('로그아웃했습니다.');
    if(credential) post({operation:'logout'},credential).catch(()=>{});
  };
  $('reload').onclick=()=>load(false);
  window.addEventListener('hashchange',()=>{bindHistory();if(saving){refreshQueued=true;return;}load(true);});
  window.addEventListener('focus',()=>{if(session&&Date.now()>=expiresAt)return lock(expired);if(saving||Date.now()-loadedAt>5000)load(false);});
  window.addEventListener('pagehide',()=>{lock('다시 로그인해 주세요.',true);});
  window.addEventListener('pageshow',e=>{if(e.persisted)lock('다시 로그인해 주세요.');});
  start();
})();
