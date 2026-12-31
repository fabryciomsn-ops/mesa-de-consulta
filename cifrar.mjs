// Abre e fecha o pacote cifrado do aplicativo. Precisa só do Node 18 ou mais novo.
//   node cifrar.mjs abrir    app.enc -> pasta app/ (para editar; o Git ignora essa pasta)
//   node cifrar.mjs fechar   pasta app/ -> app.enc (depois faça commit de app.enc)
//   node cifrar.mjs trocar   muda a senha do app.enc
// A senha é perguntada, ou lida da variável MESA_SENHA (nova: MESA_SENHA_NOVA).
import{webcrypto as W}from'node:crypto';import{gzipSync,gunzipSync}from'node:zlib';import fs from'node:fs';import path from'node:path';import readline from'node:readline/promises';
const R=import.meta.dirname??path.dirname(new URL(import.meta.url).pathname),E=path.join(R,'app.enc'),A=path.join(R,'app'),IT=600000;
const pede=async(v,q)=>{let s=process.env[v];if(!s){const r=readline.createInterface({input:process.stdin,output:process.stdout});s=await r.question(q);r.close()}return s.trim().normalize('NFC')};
const chave=async(s,sal,it,u)=>W.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:sal,iterations:it},await W.subtle.importKey('raw',new TextEncoder().encode(s),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,[u]);
const le=async s=>{const b=fs.readFileSync(E),sal=b.subarray(5,21),it=b.readUInt32BE(21);try{return{sal,it,F:JSON.parse(gunzipSync(Buffer.from(await W.subtle.decrypt({name:'AES-GCM',iv:b.subarray(25,37)},await chave(s,sal,it,'decrypt'),b.subarray(37)))))}}catch{console.error('Senha incorreta ou pacote danificado.');process.exit(1)}};
const grava=async(s,sal,it,F)=>{const iv=W.getRandomValues(Buffer.alloc(12)),h=Buffer.alloc(4);h.writeUInt32BE(it);const c=await W.subtle.encrypt({name:'AES-GCM',iv},await chave(s,sal,it,'encrypt'),gzipSync(JSON.stringify(F),{level:9}));fs.writeFileSync(E,Buffer.concat([Buffer.from('MESA1'),sal,h,iv,Buffer.from(c)]))};
const novo=()=>W.getRandomValues(Buffer.alloc(16)),forte=s=>{if(s.length<12){console.error('Use uma senha com 12 caracteres ou mais.');process.exit(1)}};
// dentro do pacote: index.html, dados/X como "X", fontes/X como "fontes/X" e a chave da gravação local
const c=process.argv[2];
if(c==='abrir'){const{F}=await le(await pede('MESA_SENHA','Senha: '));if(fs.existsSync(A)&&!process.argv.includes('--substituir')){console.error('A pasta app/ já existe. Para trocar pelo conteúdo do pacote, use: node cifrar.mjs abrir --substituir');process.exit(1)}
 for(const[n,t]of Object.entries(F)){if(n==='chave-local')continue;const p=path.join(A,n==='index.html'||n.startsWith('fontes/')?n:'dados/'+n);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,t)}console.log('Pronto: edite a pasta app/ e depois rode "node cifrar.mjs fechar".')}
else if(c==='fechar'){const s=await pede('MESA_SENHA','Senha: ');let v={sal:novo(),it:IT,F:{}};if(fs.existsSync(E))v=await le(s);else forte(s);
 const F={'chave-local':v.F['chave-local']??Buffer.from(W.getRandomValues(new Uint8Array(32))).toString('base64'),'index.html':fs.readFileSync(path.join(A,'index.html'),'utf8')};
 for(const d of['dados','fontes'])for(const n of fs.readdirSync(path.join(A,d)))if(/\.(json|csv|txt|py)$/.test(n))F[d==='dados'?n:'fontes/'+n]=fs.readFileSync(path.join(A,d,n),'utf8');
 await grava(s,v.sal,v.it,F);console.log('app.enc atualizado:',Object.keys(F).length-1,'arquivos,',Math.round(fs.statSync(E).size/1024),'KB')}
else if(c==='trocar'){const v=await le(await pede('MESA_SENHA','Senha atual: ')),n=await pede('MESA_SENHA_NOVA','Senha nova: ');forte(n);await grava(n,novo(),IT,v.F);console.log('Senha trocada. Envie o app.enc novo.')}
else console.log('Use: node cifrar.mjs abrir | fechar | trocar');
