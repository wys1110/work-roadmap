(() => {
  'use strict';
  const project = 'https://ljutcgmgtqfkwkxdbiyb.supabase.co';
  const callback = 'https://wys1110.github.io/work-roadmap/';
  const api=project+'/functions/v1/work-roadmap-api';
  const $=id=>document.getElementById(id);
  const challengeKey='work-roadmap.pkce.v1';
  const hint=$('hint'), login=$('login'), list=$('list'), board=$('cultureRoadmapPage');
  let session, timer, generation=0, year=2027, showingList=false, lastRevision=0, saving=false, refreshQueued=false;
  let loadedAt=0;
  const editor=window.CultureRoadmap.create(board,{read,save,onAuth:()=>lock('로그인 시간이 끝났습니다. 다시 로그인해 주세요.')});
  const base64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
  function route(hash) {
    if (hash.startsWith('#2026')) year=2026;
    else if (hash.startsWith('#2027')) year=2027;
    showingList=['#tasks','#2026-tasks','#2027-tasks'].includes(hash);
    $('home').hash=String(year);
    $('tasks').hash=year+'-tasks';
    $('title').textContent=year+(showingList?' 업무 정리':' 연간 로드맵');
    document.title=$('title').textContent+' · Work Roadmap';
    for(const el of $('years').children) {
      el.hash=el.textContent.slice(0,4)+(showingList?'-tasks':'');
      el.removeAttribute('aria-current');
      if (el.hash.startsWith('#'+year)) el.setAttribute('aria-current','page');
    }
    for(const el of $('tabs').children) {
      if (el=== $(showingList?'tasks':'home')) el.setAttribute('aria-current','page');
      else el.removeAttribute('aria-current');
    }
  }
  function lock(message){
    clearTimeout(timer);
    ++generation;
    session=null;
    refreshQueued=false;
    lastRevision=0;
    editor.clear();
    list.replaceChildren();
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
    const value=await result.json();
    if(!result.ok||value.error) throw Error(value.error||'REQUEST_FAILED');
    return value;
  }
  async function signIn() {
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
  function renderList(data){
    list.replaceChildren();
    const names=new Map(data.activities.map(a=>[a.id,a.name]));
    const table=document.createElement('table');
    table.setAttribute('aria-label',year+'년 월별 업무');
    const tr=table.createTHead().insertRow();
    for(const label of ['기간','활동','일정']){
      const th=document.createElement('th');th.scope='col';th.textContent=label;tr.append(th);
    }
    const rows=table.createTBody();
    for(const item of [...data.events].sort((a,b)=>(a.month??13)-(b.month??13))){
      const row=rows.insertRow();
      row.insertCell().textContent=item.month==null?(item.period||'기타'):item.month+'월'+(item.endMonth?' – '+item.endMonth+'월':'');
      row.insertCell().textContent=names.get(item.activityId);
      row.insertCell().textContent=item.title;
    }
    list.append(table);
    if(!data.events.length) {
      const empty=document.createElement('p');empty.textContent='등록된 일정이 없습니다.';list.append(empty);
    }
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
      if(session===cred && y===year) lastRevision=result.revision;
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
    if(saving){refreshQueued=true;return;}
    if(!reset&&editor.locked())return;
    refreshQueued=false;
    const seq=++generation;
    if(reset){
      editor.clear(); list.replaceChildren(); lastRevision=0;
      route(location.hash);
      board.hidden=showingList;list.hidden=!showingList;
      notice('불러오는 중…');
    }
    $('reload').disabled=true;
    try {
      const data=await read(year);
      if(seq!==generation || !session || data.revision<lastRevision || editor.locked())return;
      notice();
      if(showingList)renderList(data);
      else if(data.revision!==lastRevision)editor.show(data,year);
      lastRevision=data.revision;
      loadedAt=Date.now();
    } catch(e){
      if(seq!==generation)return;
      if(['AUTH_REQUIRED','ACCESS_DENIED'].includes(e.message))lock('로그인이 만료됐습니다. 다시 로그인해 주세요.');
      else notice('최신 내용을 가져오지 못했습니다. 네트워크를 확인하고 새로고침해 주세요.');
    } finally { if(seq===generation) $('reload').disabled=false; }
  }
  async function start(){
    if(window.top!==window.self || window.opener) {hint.textContent='주소를 새 탭에서 직접 열어 주세요.';return;}
    const query=new URLSearchParams(location.search);
    const code=query.get('code');
    if(!code && !location.search && !location.hash.includes('=')){login.disabled=false;return;}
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
      if(!result.session || !result.ttl)throw Error('AUTH_REQUIRED');
      session=result.session;
      timer=setTimeout(()=>lock('로그인 시간이 끝났습니다. 다시 로그인해 주세요.'),result.ttl);
      history.replaceState(null,'',location.pathname+(/^#(202[67](-tasks)?|tasks)$/.test(pending.hash)?pending.hash:'#2027'));
      $('gate').hidden=true;
      for(const id of ['tabs','workspace','logout']) $(id).hidden=false;
      await load(true);
    }catch(e){
      lock(e.message==='ACCESS_DENIED'?'접근 권한이 없는 계정입니다.':e.message==='AUTH_REQUIRED'?'로그인이 만료됐습니다. 다시 로그인해 주세요.':'인증 서버에 연결하지 못했습니다. 네트워크를 확인해 주세요.');
    }
  }
  login.onclick=signIn;
  $('logout').onclick=()=>{
    const credential=session;
    lock('로그아웃했습니다.');
    if(credential) post({operation:'logout'},credential).catch(()=>{});
  };
  $('reload').onclick=()=>load(false);
  window.addEventListener('hashchange',()=>{if(saving){refreshQueued=true;return;}load(true);});
  window.addEventListener('focus',()=>{if(saving||Date.now()-loadedAt>5000)load(false);});
  window.addEventListener('pagehide',()=>{if(session)lock('다시 로그인해 주세요.');});
  window.addEventListener('pageshow',e=>{if(e.persisted)lock('다시 로그인해 주세요.');});
  start();
})();
