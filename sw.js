/* Uso sem internet. Com rede, busca sempre a versão nova; sem rede (ou lenta, 4 s), usa a cópia guardada. */
const C='mesa-3',A=['./','app.enc','libs/jspdf.umd.min.js','manifest.webmanifest','icones/icone-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'no-cache'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('mesa-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
 const meu=u.origin===location.origin&&u.pathname.startsWith(new URL(registration.scope).pathname),fonte=/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);if(!meu&&!fonte)return;
 const chave=q.mode==='navigate'?registration.scope:q;
 e.respondWith((async()=>{const c=await caches.open(C),g=await c.match(chave);if(fonte&&g)return g;
  const rede=fetch(q,meu&&q.mode!=='navigate'?{cache:'no-cache'}:undefined).then(r=>{if(r.ok||r.type==='opaque')e.waitUntil(c.put(chave,r.clone()));return r});
  if(!g)return rede;return Promise.race([rede.then(r=>r.ok?r:g).catch(()=>g),new Promise(s=>setTimeout(()=>s(g),4000))])})())});
