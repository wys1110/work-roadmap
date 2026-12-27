window.mount=async function(ui,entry){
  const bytes=new TextEncoder().encode(JSON.stringify(ui));
  const digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
  if(digest!=='3ML3MyhnNxSN9wsL/pBwss9LlbC8KfHijL+dleozF0s='||entry.until<=Date.now())throw Error('INVALID');
  const style=document.createElement('style');
  style.textContent=ui.css;
  document.querySelectorAll('link[rel=stylesheet]').forEach(el=>el.remove());
  document.head.append(style);
  document.body.innerHTML=ui.body;
  const script=document.createElement('script');
  script.entry=entry;
  script.textContent=ui.js;
  document.head.append(script);
  delete script.entry;
  script.remove();
};
