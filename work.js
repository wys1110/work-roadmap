(() => {
  'use strict';
  const api="https://entry-portal-7c49e2.vercel.app/api/access";
  const $=id=>document.getElementById(id);
  const challengeKey='work-roadmap.pkce.v1';
  const resumeKey='work-roadmap.reload.v1';
  const maxAge=3600000;
  let historyKey=null,session,generation=0;
  const hint=$('hint'),login=$('login');
  function lock(message,keep=false){
    if(!keep)forgetResume();
    ++generation;
    login.disabled=false;
    hint.textContent=message;
  }
  window.addEventListener('pagehide',()=>{++generation});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  const base64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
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
      const url=new URL(api);
      url.searchParams.set('c',base64(new Uint8Array(hash)));
      hint.textContent='Google 로그인을 여는 중입니다.';
      location.assign(url.href);
    } catch { lock('로그인 서버에 연결할 수 없습니다. 네트워크와 브라우저 설정을 확인해 주세요.'); }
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
      try{
        const result=await post({operation:'resume'},previous.credential);
        if(seq===generation)await mount(result.ui,{api,credential:previous.credential,until:previous.until,historyKey});
      }catch(e){lock('다시 로그인하거나 새로고침해 주세요.',!['AUTH_REQUIRED','ACCESS_DENIED'].includes(e.message));}
      return;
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
      history.replaceState(null,'',location.pathname+(/^#[a-z0-9-]{1,64}$/.test(pending.hash)?pending.hash:''));
      try{await remember(result.session,until,seq);}catch{forgetResume();}
      if(seq===generation)await mount(result.ui,{api,credential:result.session,until,historyKey});
    }catch(e){
      lock(e.message==='ACCESS_DENIED'?'접근 권한이 없는 계정입니다.':e.message==='AUTH_REQUIRED'?'로그인이 만료됐습니다. 다시 로그인해 주세요.':'인증 서버에 연결하지 못했습니다. 네트워크를 확인해 주세요.');
    }
  }
  login.onclick=signIn;
  start();
})();
