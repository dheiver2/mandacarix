"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"), {spawnSync}=require("node:child_process");
require("../web/image.js"); require("../web/cpu.js"); require("../web/agents.js"); require("../web/voice.js");
const newMachine=()=>new MX.Machine();

test("The browser loads the exact BIOS area of the ISO and switches to protected mode",()=>{
  const iso=fs.readFileSync("dist/mandacarix.iso");
  assert.equal(iso.toString("ascii",16*2048+1,16*2048+6),"CD001");
  const cat=iso.readUInt32LE(17*2048+71)*2048;
  let sum=0;
  for(let at=cat;at<cat+32;at+=2) sum+=iso.readUInt16LE(at);
  assert.equal(sum%65536,0);
  assert.equal(iso[cat+32],0x88);
  assert.equal(iso.readUInt16LE(cat+34),0x7c0);
  const length=iso.readUInt16LE(cat+38)*512, offset=iso.readUInt32LE(cat+40)*2048;
  const bytes=iso.subarray(offset,offset+length);
  assert.deepEqual(Buffer.from(MX_BOOT,"base64"),bytes);
  assert.equal(bytes.readUInt16LE(510),0xaa55);
  const cpu=new MX86(bytes);
  assert.match(cpu.run(),/dev@mandacarix:~\$ /);
  assert.equal(cpu.mode32,true);
  assert.equal(cpu.ram[0xb8000],77);
  assert.equal(cpu.cr0&1,1);
});
test("PS/2 input and serial output",()=>{
  const c=MX86.bundled(); c.run();
  c.keycodes.push(25,17,32,28);
  assert.match(c.run(),/pwd\n\/home\/dev/);
});
test("Text classification with an abstention path",()=>{
  const c=newMachine();
  for(const [goal,name] of [
    ["meu trabalho","revisao"],["qual o preço do plano","vendas"],["perda de pacotes","rede"],
    ["solicito segunda via do boleto","financeiro"],["latência e wifi","rede"],
    ["quero contratar um plano","vendas"],["analise a soma de 2 4 6","dados"]]) {
    c.send(MX.intent(goal,c.state));assert.equal(c.state.jobs.at(-1).agent,name);
  }
});
test("Priority, round-robin, cancellation, purge and increasing PIDs",()=>{
  const c=newMachine(); c.send("pause"); c.send("agent dados 2"); c.send("urgent sem sinal"); c.send("agent dados 3");
  c.send("step");assert.deepEqual(c.state.jobs.map(j=>j.state),["fila","planejada","fila"]);
  c.send("step"); c.send("step"); assert.equal(c.state.jobs[1].state,"concluida");
  c.send("step"); c.send("step");assert.equal(c.state.jobs[0].state,"planejada");assert.equal(c.state.jobs[2].state,"planejada");
  c.send("kill 3");c.send("purge confirm");assert.equal(c.state.jobs.length,1);
  c.send("resume");c.send("agent dados 5");assert.equal(c.state.jobs.at(-1).pid,4);
});
test("Ollama requests can wait, fail, finish or be cancelled without resurrection",()=>{
  const c=newMachine();c.send("ask ola");assert.equal(c.state.jobs[0].state,"falhou");
  c.send("model on"); c.send("ask conte algo");c.send("kill 2");assert.match(c.send("reply 2 tarde"),/erro/);
  c.send("ask teste"); c.send("reply 3 rm boas-vindas.txt");assert.equal(c.state.jobs[2].result,"rm boas-vindas.txt");
  assert.equal(c.state.files.length,1);
  c.send("agent run zzz");assert.equal(c.state.jobs.at(-1).state,"aguardando");
  c.send("fail 4 sem resposta");assert.equal(c.state.jobs.at(-1).state,"falhou");
});
test("Arithmetic, invalid input, rounding and pipe",()=>{
  const c=newMachine();
  c.send("echo 2 2 3 > a.txt");assert.match(c.send("cat a.txt | agent dados"),/Media: 2,33/);
  assert.match(c.send("agent dados 0 0 2"),/Media: 0,67/);
  assert.match(c.send("agent dados 999999 999999"),/Soma: 1999998/);
  for (const s of ["1000000","-1 2","2.5 4","3,5","nenhum"]) assert.match(c.send("agent dados "+s),/falhou/);
  assert.match(c.send("cat a.txt | rm a.txt"),/erro/);
  assert.equal(c.send("cat a.txt"),"2 2 3");
});
test("Project creation, repair preserves the edited file and is idempotent",()=>{
  const c=newMachine();
  c.send("projeto atlas"); c.send("echo meu codigo > atlas/main.py"); c.send("rm atlas/README.md");
  assert.match(c.send("audit atlas"),/ausente README.md/);
  assert.match(c.send("repair atlas"),/Itens criados: 1/);
  assert.match(c.send("repair atlas"),/Itens criados: 0/);
  assert.equal(c.send("cat atlas/main.py"),"meu codigo");
  assert.match(c.send("projeto atlas"),/falhou/);assert.match(c.send("projeto ../atlas"),/falhou/);
});
test("Read-only system paths and RAM bounds. No partial project",()=>{
  const c=newMachine();assert.equal(c.send("pwd"),"/home/dev");
  assert.match(c.send("mkdir /etc/foo"),/erro/);
  assert.match(c.send("echo xx > ../../proc/version"),/erro/);
  assert.match(c.send("cat /etc/os-release"),/NAME=Mandacarix/);
  c.send("cd /tmp"); c.send("mkdir projeto");c.send("cd projeto");assert.equal(c.send("pwd"),"/tmp/projeto");
  for(let i=0;i<21;i++)c.send("touch f"+i);
  assert.match(c.send("repair incompleto"),/sem espaco/);
  assert.ok(!c.state.files.find(f=>f.path.includes("incompleto")));
  assert.match(c.send("touch ultimo"),/ok/);assert.match(c.send("touch outro"),/erro/);
});
test("Full job table and protocol boundaries",()=>{
  const c=newMachine();
  for (let i=0;i<24;i++) c.send("agent dados "+i);
  assert.equal(c.state.jobs.length,24);
  assert.match(c.send("demo"),/tabela cheia/);
  assert.throws(()=>c.send("ps\nkill 1"));assert.throws(()=>c.send("echo \x1e"));
  assert.throws(()=>c.send("a".repeat(1181)));
  assert.match(c.send("agent run "+"a".repeat(241)),/erro/);
  c.send("purge confirm");assert.equal(c.state.jobs.length,0);
});
test("The i386 binary and the native build agree on a scripted session",t=>{
  if (!fs.existsSync("build/mx")) return t.skip("Run make native to compare");
  const commands=["help","uname -a","pwd","mkdir fontes","cd fontes","echo 4 6 9 > in","cat in | agent dados",
    "wc in","grep 6 in","cd ..","ls","projeto teste","audit teste","agent ls","pause","demo","step","run",
    "kill 2","resume","ps","show 1","history","model on","ask teste","reply 5 oi","purge confirm","whoami","ls /","cat /proc/version"];
  const native=spawnSync("build/mx",{input:commands.join("\n")+"\n\x1e",encoding:"utf8"});
  assert.equal(native.status,0);
  const cpu=MX86.bundled();
  const actual=cpu.run(commands.join("\n")+"\n\x1e");
  assert.equal(actual,native.stdout);
});
test("Voice, multi-step plans, memory, control and safety checks",()=>{
  const c=newMachine();
  for(const s of MX.plan("Mandacarix, crie o projeto Atlas e depois leia o arquivo principal.")) {
    const command=MX.intent(s,c.state); const output=c.send(command);
    if(command.startsWith("cat")) assert.match(output,/def main/);
  }
  for (const [spoken,cmd] of [
    ["verifique o projeto","audit atlas"],["repare o projeto","repair atlas"],["média de dez, vinte e trinta","agent dados media de 10 20 e 30"],
    ["mostre o arquivo main ponto py","cat main.py"],["entre na pasta Atlas","cd atlas"],["listar arquivos","ls"],
    ["cancelar a tarefa vinte e três","kill 23"],["mostrar tarefa dois","show 2"],["Encerrar escuta",":stop"],
    ["desligar microfone",":stop"],["Desligar modelo","model off"],["Selecionar modelo um",":model 1"],
    ["abrir arquivos",":arquivos"],["Status do sistema","agent sistema status"],["listar modelos",":models"],
    ["Apagar arquivo teste ponto txt","rm teste.txt"],["Pergunte à IA qual é a hora","ask qual e a hora"],
    ["quem sou eu","whoami"],["exportar arquivos",":export"],["Confirmar",":yes"],["cancelar",":no"]])
    assert.equal(MX.intent(spoken,c.state),cmd);
  for(const cmd of ["kill 1","rm nota","echo oi > atlas/main.py","purge confirm",":reset"])
    assert.ok(MX.confirmation(cmd,c.state));
  assert.equal(MX.confirmation("cat nota",c.state),"");
  assert.throws(()=>MX.plan("a;b;c;d;e;f;g"));
  assert.throws(()=>MX.zip([{path:"/../../bad",text:"x"}]));
});
test("A final speech event dispatches once. A stopped microphone rejects callbacks",async()=>{
  let calls=[],state,rec;
  global.SpeechRecognition=class {constructor(){rec=this}start(){this.onstart()}abort(){}};
  const v=new Voice({receive:async text=>{calls.push(text);return "feito";},status:x=>state=x,preview:()=>{}});
  v.read=false;v.start("browser");assert.equal(state,"listening");
  const event=final=>({results:[{0:{transcript:"mostrar processos"},isFinal:final}]});
  const stale=rec.onresult;
  stale(event(false));assert.equal(calls.length,0);
  stale(event(true));await new Promise(r=>setImmediate(r));
  v.stop(); stale(event(true)); assert.deepEqual(calls,["mostrar processos"]); assert.equal(state,"off");
  v.start("device");await new Promise(r=>setImmediate(r));assert.equal(v.active,false);
  delete global.SpeechRecognition;
});
test("Local speech synthesis suspends capture during playback",async()=>{
  let utter,rec;
  global.speechSynthesis={getVoices:()=>[{lang:"pt-BR",localService:true}],cancel(){},speak(x){utter=x}};
  global.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
  global.SpeechRecognition=class {constructor(){rec=this}start(){this.onstart()}abort(){this.stopped=true}};
  const v=new Voice({receive:async t=>"resposta",status(){},preview(){}});
  v.start("browser"); await v.accept("pedido",v.seq);
  assert.equal(utter.lang,"pt-BR");assert.equal(utter.text,"resposta");assert.ok(rec.stopped);
  utter.onend();v.stop();
  delete global.SpeechRecognition;delete global.speechSynthesis;delete global.SpeechSynthesisUtterance;
});
test("Audio transport is mono WAV PCM at 16 kHz",()=>{
  const x=new DataView(pcmWave(new Float32Array(48000).fill(.5),48000));
  assert.equal(x.getUint32(24,true),16000);assert.equal(x.byteLength,32044);
  assert.equal(x.getUint16(22,true),1);assert.equal(x.getUint16(34,true),16);
  assert.equal(x.getInt16(44,true),16384);
});
test("One instruction enables an event-driven autonomous audit",()=>{
  const c=newMachine();
  assert.match(c.send("watch desconhecido"),/erro/);
  c.send("projeto iris"); c.send(MX.intent("monitore o projeto iris",c.state));
  assert.equal(c.state.watched,"iris");
  assert.doesNotMatch(c.send("touch outro"),/monitor/);
  const s=c.send("rm iris/main.py");
  assert.match(s,/ausente main.py/);
  assert.equal(c.state.jobs.at(-1).agent,"dev");
  assert.equal(c.state.jobs.at(-1).goal,"audit iris");
  c.send("repair iris"); c.send(MX.intent("parar monitoramento",c.state));
  assert.equal(c.state.watched,"");
  assert.doesNotMatch(c.send("rm iris/main.py"),/monitor/);
});
