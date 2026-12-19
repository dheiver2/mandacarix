"use strict";
// Unit fixture for the controller. It exercises event wiring, never opens a
// browser or asks for permissions. Nodes have no rendering or audio backend.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("Abrir.html","utf8");
const flush=()=>new Promise(r=>setImmediate(r));
class Element {
  constructor() {
    this.dataset={};this.style={setProperty(){}};this.events={};this.children=[];
    this.hidden=false;this.value="";this.attributes={};this.parts={};this.txt="";
  }
  append(...els){this.children.push(...els);}
  replaceChildren(...els){this.children=els;this.txt="";}
  add(x){this.append(x);}
  get childElementCount(){return this.children.length;}
  get textContent(){return this.txt+this.children.map(e=>e.textContent).join("");}
  set textContent(v){this.txt=v;this.children=[];}
  focus(){}
  addEventListener(name,fn){this.events[name]=fn;}
  querySelector(name){return this.parts[name]??=new Element();}
  setAttribute(k,v){this.attributes[k]=v;}
}
function init(hosted=false) {
  const ids=Object.fromEntries(Array.from(html.matchAll(/\bid="([\w-]+)"/g),x=>[x[1],new Element()]));
  const menu=Array.from(html.matchAll(/data-view="(\w+)"/g),x=>{
    const b=new Element();b.dataset.view=x[1];return b;
  });
  const doc=new Element();
  Object.assign(doc,{getElementById:id=>ids[id],createElement:()=>new Element(),createTextNode:text=>({textContent:text}),
    querySelectorAll:q=>q==="[data-view]"?menu:[]});
  const calls=[];
  const ctx=vm.createContext({
    document:doc,window:new Element(),innerWidth:1280,location:hosted?{protocol:"http:",hostname:"127.0.0.1"}:{protocol:"file:"},
    TextEncoder,atob,console,AbortController,Option:class {constructor(t,v){this.textContent=t;this.value=v}},
    setTimeout:(f,n)=>setTimeout(f,n).unref(),clearTimeout,setInterval:()=>0,
    fetch:async (path,options)=>{
      calls.push({path,options});
      const reply={"/status":{whisper:false,qemu:false},"/models":{models:["local-cpu"]},
        "/ask":{answer:"rm boas-vindas.txt",tools:["listar_arquivos"]}};
      return {ok:true,json:async()=>reply[path]};
    }
  });
  for(const match of html.matchAll(/<script defer src="([^"]+)"/g)) {
    vm.runInContext(fs.readFileSync(match[1],"utf8"),ctx,{filename:match[1]});
  }
  return {ids, calls, ctx, async issue(text){
    ids.input.value=text;
    ids.command.events.submit({preventDefault(){}});
    await flush();await flush();
  }};
}

test("Desktop starts from files, chains goals, shows job and file lists, then clears",async()=>{
  const app=init();await flush();
  const {ids}=app;assert.equal(ids.boot.textContent,"Núcleo ativo");
  await app.issue("Crie o projeto Atlas e depois leia o arquivo principal");
  assert.match(ids.log.textContent,/def main/);assert.equal(ids.pids.textContent,"1 tarefa");
  await app.issue("abrir arquivos");assert.match(ids.page.textContent,/atlas\/README.md/);
  await app.issue("abrir tarefas");assert.match(ids.page.textContent,/#1/);
  await app.issue("abrir agentes");assert.match(ids.page.textContent,/triagem/);
  await app.issue("abrir ajuda");assert.match(ids.page.textContent,/Comandos de voz/);
  await app.issue("abrir terminal");assert.equal(ids.page.hidden,true);
  await app.issue("limpar tela");assert.equal(ids.log.textContent,"");assert.equal(app.calls.length,0);
});
test("User-confirmed removal, decline and recovery",async()=>{
  const app=init();await flush();
  const {ids}=app;
  await app.issue("escreva teste no arquivo nota ponto txt");
  await app.issue("apagar arquivo nota ponto txt");assert.equal(ids.confirm.hidden,false);
  await app.issue("não");assert.equal(ids.confirm.hidden,true);
  await app.issue("cat nota.txt");assert.ok(ids.log.textContent.endsWith("teste"));
  await app.issue("echo outro > nota.txt");assert.equal(ids.confirm.hidden,false);
  await app.issue("confirmar");await app.issue("cat nota.txt");assert.ok(ids.log.textContent.endsWith("outro"));
  await app.issue("rm nota.txt");await app.issue("confirmar");await app.issue("cat nota.txt");
  assert.ok(ids.log.textContent.endsWith("encontrado"));
  await app.issue("reiniciar sistema");await app.issue("confirmar");
  assert.equal(ids.log.textContent,"");assert.equal(ids.pids.textContent,"0 tarefas");
});
test("A spoken final event follows the same controller path",async()=>{
  const app=init();await flush();
  let rec;
  app.ctx.SpeechRecognition=class {constructor(){rec=this}start(){this.onstart()}abort(){}};
  app.ids.mic.onclick();
  rec.onresult({results:[{0:{transcript:"Calcule a média de 18, 24 e 30"},isFinal:true}]});
  await flush();await flush();
  assert.match(app.ids.log.textContent,/Media: 24,00/);assert.equal(app.ids.pids.textContent,"1 tarefa");
  app.ids.mic.onclick();assert.equal(app.ids.mic.attributes["aria-pressed"],"false");
});
test("Local model is opt-in, tool responses are not interpreted as commands",async()=>{
  const app=init(true);await flush(); await flush();
  await app.issue("projeto local");assert.equal(app.calls.length,1);
  await app.issue("listar modelos");await app.issue("selecionar modelo um");
  await app.issue("Pergunte à IA qual o conteúdo dos arquivos");await flush();
  assert.match(app.ids.log.textContent,/Ferramentas/);
  assert.equal(app.calls.filter(x=>x.path==="/ask").length,1);
  await app.issue("cat boas-vindas.txt");assert.match(app.ids.log.textContent,/Diga um objetivo/);
  assert.equal(app.ids.confirm.hidden,true);
  await app.issue("desativar modelo");assert.equal(app.ids.models.value,"");
});
