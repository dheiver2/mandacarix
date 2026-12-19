"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const create=(tag,cls="",text="")=>{
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    node.textContent=text;
    return node;
  };
  const hosted=location.protocol==="http:" && location.hostname==="127.0.0.1";
  const shell=$("screen"), log=$("log"), page=$("page"), input=$("input");
  const terminalHistory=[];
  const controllers=new Map();
  let machine,bridge=false,remote=false,pending=null,lastReply="",view="terminal";
  let historyIndex=0,model="",models=[],ready=false,serial=Promise.resolve();
  let queue=Promise.resolve(),generation=0,loadingModel=false;
  const agents=[
    ["triagem","Escolhe o especialista com um modelo de texto treinado em português.","agent run Falha no sinal da fibra"],
    ["dev","Cria, audita e repara projetos Python. Preserva os arquivos existentes.","projeto exemplo"],
    ["dados","Calcula soma, média, mínimo e máximo de inteiros sem sinal.","agent dados 12 23 45"],
    ["sistema","Consulta o espaço em RAM e quantos ciclos de agente ocorreram.","agent sistema status"],
    ["rede","Orienta a triagem de conectividade, sem acesso a equipamentos.","agent rede alarme LOS"],
    ["vendas","Prepara perguntas para qualificar um pedido comercial.","agent vendas quero contratar fibra"],
    ["financeiro","Gera um roteiro de conferência, sem movimentação financeira.","agent financeiro boleto duplicado"],
    ["revisao","Pede contexto quando a classificação não é conclusiva.","agent revisao objetivo indefinido"],
    ["ia","Consulta um modelo local com ferramentas de leitura e estatística.","ask Resuma os arquivos deste projeto"]
  ];
  const how=[
    ["Criar e conferir","Crie o projeto Atlas e depois leia o arquivo principal"],
    ["Auditar a estrutura","Verifique o projeto Atlas"],["Restaurar o que falta","Repare o projeto Atlas"],
    ["Auditar mudanças","Monitore o projeto Atlas"],["Encerrar monitor","Parar monitoramento"],
    ["Explorar a memória","Abrir arquivos"],["Listar o volume","Listar arquivos"],
    ["Abrir uma pasta","Entrar na pasta atlas"],["Criar uma pasta","Criar pasta testes"],
    ["Criar texto","Escreva olá mundo no arquivo nota ponto txt"],
    ["Ler texto","Leia o arquivo nota ponto txt"],["Excluir com confirmação","Apagar arquivo nota ponto txt"],
    ["Analisar uma lista","Calcule a média de dez, vinte e trinta"],
    ["Guardar um resultado","Salve o resultado no arquivo resumo ponto txt"],
    ["Organizar a fila","Pausar fila e depois urgente sinal da fibra caiu"],
    ["Avançar","Próximo passo"],["Executar pendências","Retomar fila"],
    ["Ver os processos","Mostrar processos"],["Consultar uma tarefa","Ver tarefa um"],
    ["Cancelar com confirmação","Cancelar tarefa um"],["Ver registros","Mostrar histórico"],
    ["Conhecer os agentes","Abrir agentes"],["Usar o modelo","Listar modelos"],["Escolher","Selecionar modelo um"],
    ["Perguntar ao modelo","Pergunte à IA quais arquivos existem"],["Desligar o modelo","Desativar modelo"],
    ["Baixar o volume em ZIP","Exportar arquivos"],["Ativar resposta falada","Ativar leitura"],
    ["Desativar a leitura","Silêncio"],["Repetir a última resposta","Repita"],
    ["Encerrar o microfone","Parar de ouvir"],["Voltar ao terminal","Abrir terminal"]
  ];
  async function post(route,data={},signal) {
    if (!hosted) throw Error("Use o inicializador do seu sistema com Python 3.10 ou superior.");
    const audio=data instanceof ArrayBuffer;
    const response=await fetch("/"+route,{method:"POST",signal,
      headers:{"X-Mandacarix":"1","Content-Type":audio?"audio/wav":"application/json"},
      body:audio?data:JSON.stringify(data)});
    const answer=await response.json();
    if (!response.ok) throw Error(answer.error||"Ponte local indisponível.");
    return answer;
  }
  const voice=new Voice({post,
    status(mode,text) {
      $("status").textContent=text;
      $("speech").dataset.mode=mode;
      $("mic").setAttribute("aria-pressed",String(voice.active));
      $("mic").querySelector("span").textContent=voice.active?"Desligar microfone":"Ativar microfone";
      $("engine").disabled=voice.active;
    },
    preview(text) { $("transcript").textContent=text; },
    receive(text) { return submit(text,true); }
  });
  function privacy() {
    $("privacy").textContent=$("engine").value==="browser"?
      "O navegador pode enviar áudio ao provedor. Ative apenas se concordar.":
      $("engine").value==="whisper"?"Áudio enviado só à ponte local do Whisper. Sem gravação em disco.":
      "Exige pacote pt-BR do navegador. Sem envio automático a outro serviço.";
  }
  function mic() { if (voice.active) voice.stop(); else if (ready) voice.start($("engine").value); }
  function displayPath(path) { return path.replace(/^\/home\/dev(?=\/|$)/,"~"); }
  function focus() { if (innerWidth>720) input.focus({preventScroll:true}); }
  function terminalLine(cmd,answer,trace="",error=false,path=machine.state.cwd) {
    const el=create("div","entry"), head=create("div","command");
    head.append(create("b","","dev@mandacarix"),create("span","",":"+displayPath(path)+"$ "),document.createTextNode(cmd));
    el.append(head);
    if (trace) el.append(create("div","trace",trace));
    if (answer) el.append(create("div",error?"fail":"",answer));
    log.append(el);
    while (log.childElementCount>160) log.firstElementChild.remove();
    if (view==="terminal") shell.scrollTop=shell.scrollHeight;
  }
  function action(text,cmd) { const b=create("button","",text); b.dataset.cmd=cmd; return b; }
  function row(title,details,buttons=[]) {
    const r=create("div","item"),body=create("div","text");
    body.append(create("strong","",title),create("small","",details));
    r.append(body,...buttons); page.append(r);
  }
  function header(title,detail,buttons=[]) {
    page.append(create("h1","",title),create("p","",detail));
    if (buttons.length) { const t=create("div","tools"); t.append(...buttons); page.append(t); }
  }
  function render() {
    const s=machine.state, n=s.jobs.length;
    $("cwd").textContent=s.cwd;
    $("prompt").textContent=":"+displayPath(s.cwd);
    $("pids").textContent=n===1?"1 tarefa":n+" tarefas";
    $("steps").textContent=s.steps+" ciclos";
    $("queue").textContent=s.paused?"Fila pausada":"Fila automática";
    $("models").value=model;
    $("cpu").textContent=remote?"QEMU · i386":"i386 · "+machine.cpu.count.toLocaleString("pt-BR")+" instruções";
    $("confirm").hidden=!pending;
    $("confirm").querySelector("span").textContent=pending?.question||"";
    if (view==="terminal") return;
    page.replaceChildren();
    if (view==="processos") {
      header("Tarefas",n+" de 24 posições ocupadas. O escalonador alterna entre as tarefas da mesma prioridade.",
        [action(s.paused?"Retomar fila":"Pausar fila",s.paused?"resume":"pause"),action("Próximo passo","step"),
         action("Limpar finalizadas","limpar histórico")]);
      if (!n) row("Fila vazia","Adicione duas tarefas de exemplo para acompanhar a execução.",[action("Rodar demonstração","demo")]);
      for (const j of s.jobs.slice().reverse()) {
        const inspect=[action("Ver no terminal","show "+j.pid)];
        if (!["concluida","cancelada","falhou","validando"].includes(j.state)) inspect.push(action("Cancelar","kill "+j.pid));
        row("#"+j.pid+(j.urgent?" ↑":"")+"  "+j.agent+" · "+j.state,j.goal+(j.result?"\n"+j.result:""),inspect);
      }
    } else if (view==="arquivos") {
      header("Arquivos","Volume temporário da sessão. Exporte antes de fechar a janela. "+(s.watched?"Monitor ativo em "+s.watched+".":"O conteúdo do computador fica fora deste volume."),
        [action("Exportar ZIP","exportar arquivos"),action("Ver raiz","ls /")]);
      for (const f of s.files) row(f.path+(f.dir?"/":""),f.dir?"Diretório":f.text.length+" bytes",
        [action(f.dir?"Entrar":"Ler",(f.dir?"cd ":"cat ")+f.path),...(f.dir?[]:[action("Excluir","rm "+f.path)])]);
    } else if (view==="agentes") {
      header("Agentes","O roteador usa "+s.vocab+" termos. As tarefas percorrem o planejamento, a execução e a validação.");
      for (const [name,desc,cmd] of agents) row(name,desc,[action("Executar exemplo",cmd)]);
    } else {
      header("Comandos de voz","Ative o microfone com F2 ou pelo botão e conceda permissão. Fale uma instrução por vez ou use “e depois”. Para ações sensíveis, diga “confirmar” ou “cancelar”.",
        [action("Referência do shell","help")]);
      for (const [name,text] of how) row(name,"“"+text+"”",[action("Usar",text)]);
    }
  }
  function change(to) {
    const names={terminal:"dev@mandacarix",processos:"Tarefas",arquivos:"Arquivos",agentes:"Agentes",ajuda:"Ajuda"};
    view=to;
    document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));
    $("tab-icon").setAttribute("href","#i-"+view);
    $("title").textContent=names[view]; $("wipe").hidden=view!=="terminal";
    $("welcome").hidden=view!=="terminal" || $("welcome").dataset.closed==="1";
    log.hidden=view!=="terminal"; page.hidden=view==="terminal";
    render();
    shell.scrollTop=view==="terminal"?shell.scrollHeight:0;
    if (view==="terminal") focus();
    return {terminal:"Terminal aberto.",processos:"Tarefas. "+machine.state.jobs.length+" registradas.",
      arquivos:"Arquivos. "+machine.state.files.map(f=>f.path).join(", "),
      agentes:"Agentes. "+agents.map(a=>a[0]).join(", "),
      ajuda:"Ajuda. Diga criar projeto Atlas, mostrar processos, listar arquivos ou parar de ouvir."}[view];
  }
  function send(cmd) {
    const invoke=async()=>{
      if (!remote) return machine.send(cmd);
      const r=MX.snapshot((await post("serial",{line:cmd})).out);
      machine.state=r.state;
      return r.text.slice(cmd.length).trim();
    };
    const result=serial.then(invoke,invoke);
    serial=result.catch(()=>{});
    return result;
  }
  function save() {
    const blob=new Blob([MX.zip(machine.state.files)],{type:"application/zip"});
    const link=document.createElement("a");
    link.href=URL.createObjectURL(blob); link.download="mandacarix-arquivos.zip";
    document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    return "Exportação solicitada. Verifique os downloads do navegador.";
  }
  async function discover() {
    if (!bridge) throw Error("Abra pelo inicializador com Python 3.10+ e inicie o Ollama local para usar modelos.");
    models=(await post("models")).models;
    $("models").replaceChildren(new Option("Somente agentes internos",""));
    models.forEach((m,i)=>$("models").add(new Option((i+1)+" · "+m,m)));
    if (model && !models.includes(model)) { model=""; await send("model off"); }
    return models.length?models.map((m,i)=>(i+1)+". "+m).join("\n"):"Nenhum modelo local encontrado. Confira o Ollama.";
  }
  async function useModel(n) {
    if (!models.length) await discover();
    if (!models[n-1]) throw Error("Modelo indisponível. Diga listar modelos.");
    model=models[n-1]; await send("model on");
    $("model-note").textContent="O modelo pode ler o volume virtual. As respostas não viram comandos.";
    return "Modelo local ativado. "+model;
  }
  async function drain() {
    if (loadingModel || !model) return;
    const j=machine.state.jobs.find(j=>j.state==="aguardando");
    if (!j) return;
    loadingModel=true;
    const controller=new AbortController(),epoch=generation;
    const timer=setTimeout(()=>controller.abort(),120000);
    controllers.set(j.pid,controller);
    try {
      let text,trace="",failed=false;
      try {
        const files=Object.fromEntries(machine.state.files.filter(f=>!f.dir).map(f=>[f.path,f.text]));
        const res=await post("ask",{model,goal:j.goal,files},controller.signal);
        text=res.answer.trim();
        trace=res.tools.length?"Ferramentas → "+res.tools.join(" → "):"Resposta do modelo local";
        if (!MX.ascii(text)) throw Error("Saída incompatível com o console ASCII.");
      } catch(e) {
        failed=true;
        text=controller.signal.aborted?"Consulta interrompida ou tempo esgotado.":e.message;
      }
      if (epoch!==generation || !machine.state.jobs.some(x=>x.pid===j.pid && x.state==="aguardando")) return;
      const msg=MX.ascii(text).slice(0,1100);
      await send((failed?"fail ":"reply ")+j.pid+" "+msg);
      const updated=machine.state.jobs.find(x=>x.pid===j.pid);
      if (!updated || updated.state==="cancelada") return;
      terminalLine("show "+j.pid,text,trace,failed); render();
      lastReply=text;
      voice.announce(text);
    } finally {
      clearTimeout(timer); controllers.delete(j.pid); loadingModel=false;
      if (epoch===generation && machine.state.jobs.some(x=>x.state==="aguardando" && x.pid!==j.pid))
        setTimeout(()=>drain().catch(report),0);
    }
  }
  function report(e) {
    change("terminal"); terminalLine("sistema",e.message,"",true); return e.message;
  }
  async function perform(cmd,source) {
    if (cmd.startsWith(":")) {
      const a=cmd.slice(1);
      if (["terminal","processos","arquivos","agentes","ajuda"].includes(a)) return change(a);
      if (a==="stop") { voice.stop(); return "Microfone desligado."; }
      if (a==="mute") { voice.read=false; return "Leitura desativada."; }
      if (a==="speak") { voice.read=true; return "Leitura ativada."; }
      if (a==="repeat") return lastReply||"Ainda não há resposta.";
      if (a==="no" || a==="yes") return "Não existe confirmação pendente.";
      if (a==="reset") {
        if (remote) throw Error("Para reiniciar o QEMU, encerre e reabra a ponte.");
        ++generation;
        controllers.forEach(c=>c.abort());
        machine=new MX.Machine(); model=""; terminalHistory.length=0; historyIndex=0;
        log.replaceChildren(); $("welcome").dataset.closed=""; change("terminal");
        return "Sistema reiniciado.";
      }
      if (a==="fetch") {
        $("welcome").dataset.closed=""; log.replaceChildren(); change("terminal");
        return "Mandacarix 0.1, arquitetura i386. Nove agentes. Volume em memória.";
      }
      let msg="";
      if (a==="models") msg=await discover();
      if (a.startsWith("model ")) msg=await useModel(Number(a.slice(6)));
      if (a==="export") msg=save();
      change("terminal"); terminalLine(source,msg); return msg;
    }
    if (cmd.length>272 || (cmd.startsWith("agent run ") && cmd.length>250))
      throw Error("Resuma o objetivo para até 240 caracteres.");
    change("terminal");
    if (cmd==="clear") {
      log.replaceChildren(); $("welcome").hidden=true; $("welcome").dataset.closed="1";
      return "Tela limpa.";
    }
    if (cmd==="model on") {
      const msg=await useModel(1); terminalLine(cmd,msg); render(); return msg;
    }
    if (cmd.startsWith("model ") && cmd!=="model off") throw Error("Use ativar modelo ou desligar modelo.");
    if (cmd==="model off") {
      model=""; controllers.forEach(c=>c.abort());
      for (const j of machine.state.jobs.filter(j=>j.state==="aguardando"))
        await send("fail "+j.pid+" Ponte desligada.");
      $("model-note").textContent="Modelo de linguagem desativado.";
    }
    const before=machine.state, path=before.cwd;
    const answer=await send(cmd);
    const s=machine.state;
    if (cmd.startsWith("kill ") && !answer.startsWith("erro:")) controllers.get(Number(cmd.split(" ")[1]))?.abort();
    const created=s.jobs.filter(j=>!before.jobs.some(x=>x.pid===j.pid));
    const job=created.at(-1);
    const bad=/(?:^|\n)(erro:|(?:cat|ls|rm|cd): )/.test(answer)||created.some(j=>j.state==="falhou");
    const trace=created.map(j=>"PID "+j.pid+" · "+(j.urgent?"urgente · ":"")+
      (j.state==="fila"?"na fila":("triagem → "+j.agent+" → "+j.state))).join("\n");
    const shown=MX.ascii(source)===cmd?cmd:source+"   →   "+cmd;
    terminalLine(shown,answer||"Sem tarefas prontas.",trace,bad,path);
    render(); drain().catch(report);
    if (bad) return {error:true,text:job?.result||answer};
    if (answer.includes("[monitor]")) return answer;
    if (job?.state==="aguardando") return "Consultando o modelo local. Tarefa "+job.pid+".";
    if (job?.state==="fila") return "Tarefa "+job.pid+" na fila pausada.";
    if (created.length===1 && job.result) return job.result;
    return answer||"Operação concluída.";
  }
  async function dispatch(text) {
    const parts=MX.plan(text);

    if (!parts.length) return "Não entendi o pedido.";
    let results=[];
    for (const part of parts) {
      let cmd=MX.intent(part,machine.state);
      if (!cmd) continue;
      if (pending) {
        const previous=pending; pending=null; render();
        if (cmd===":no") return "Operação cancelada.";
        if (cmd===":yes" && parts.length===1 && Date.now()<previous.expires) {
          const reply=await perform(previous.cmd,previous.source);
          return reply.text||reply;
        }
        if (cmd===":yes") return "Confirmação expirada. Repita o pedido.";
      }
      const question=MX.confirmation(cmd,machine.state);
      if (question) {
        pending={question,cmd,source:part,expires:Date.now()+30000};
        const item=pending;
        setTimeout(()=>{ if (item===pending) { pending=null; render(); } },30050);
        render();
        return results.concat(question,"Diga confirmar ou cancelar.").join(" ");
      }
      const out=await perform(cmd,part);
      results.push(out.text||out);
      if (out.error || cmd===":stop") break;
      if (out.toString().startsWith("Consultando o modelo") || out.toString().endsWith("na fila pausada.")) {
        if (part!==parts.at(-1)) results.push("O restante depende da conclusão dessa tarefa. Repita após o resultado.");
        break;
      }
    }
    return results.join("\n");
  }
  function submit(text,spoken=false) {
    text=text.trim();
    if (!ready || !text) return Promise.resolve("");
    const task=async()=>{
      if (!spoken) {
        terminalHistory.push(text); if (terminalHistory.length>80) terminalHistory.shift();
        historyIndex=terminalHistory.length;
      }
      const reply=await dispatch(text).catch(report);
      lastReply=reply;
      if (!spoken && voice.active) voice.speak(reply);
      return reply;
    };
    queue=queue.then(task,task);
    return queue;
  }
  function setup() {
    $("command").addEventListener("submit",e=>{
      e.preventDefault(); const value=input.value; input.value=""; submit(value); focus();
    });
    document.addEventListener("click",e=>{
      const b=e.target.closest("button");
      if (!b) return;
      if (b.dataset.cmd) submit(b.dataset.cmd);
      if (b.dataset.view && ready) change(b.dataset.view);
    });
    $("wipe").onclick=()=>submit("clear");
    $("mic").onclick=mic;
    $("engine").onchange=privacy;
    $("models").onchange=e=>submit(e.target.value?"selecionar modelo "+e.target.selectedIndex:"model off");
    document.addEventListener("keydown",e=>{
      if (e.key==="F2") { e.preventDefault(); mic(); }
      if (e.key==="Escape") { if (pending) submit("cancelar"); else voice.stop(); }
      if (e.ctrlKey && e.key==="l") { e.preventDefault(); submit("clear"); }
    });
    input.addEventListener("keydown",e=>{
      if (e.key==="ArrowUp" || e.key==="ArrowDown") {
        e.preventDefault();
        historyIndex=Math.max(0,Math.min(terminalHistory.length,historyIndex+(e.key==="ArrowUp"?-1:1)));
        input.value=terminalHistory[historyIndex]||"";
        input.setSelectionRange(input.value.length,input.value.length);
      }
      if (e.key==="Tab" && input.value && !e.shiftKey) {
        const [prefix]=input.value.split(" ").slice(-1);
        const pool=[...machine.state.files.map(f=>f.path.replace(machine.state.cwd+"/","")),
          "agent","show","cat","grep","touch","echo","mkdir","projeto","history","uname","resume","pause","help"];
        const match=pool.filter(x=>x.startsWith(prefix));
        if (match.length===1 && prefix) { e.preventDefault(); input.value=input.value.slice(0,-prefix.length)+match[0]; }
      }
    });
    window.addEventListener("pagehide",()=>voice.stop());
  }
  async function start() {
    machine=new MX.Machine();
    for (let i=0;i<47;i++) {
      const e=create("i"), h=4+Math.abs(Math.sin(i*1.27)*Math.cos(i*.33))*48*(1-Math.abs(i-23)/28);
      e.style.setProperty("--h",Math.round(h)+"px");e.style.setProperty("--d",-(i%7)*.14+"s");
      $("bars").append(e);
    }
    const clock=()=>$("clock").textContent=new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    clock(); setInterval(clock,10000);
    if (hosted) {
      const status=await post("status").catch(()=>null);
      if (status) {
        bridge=true;
        if (status.whisper) {
          $("engine").add(new Option("Whisper local","whisper")); $("engine").value="whisper";
        }
        if (status.qemu) {
          remote=true;
          machine.state=MX.snapshot((await post("serial",{line:""})).out).state;
          $("kernel").textContent="0.1.0 · ISO no QEMU";
        }
      }
    }
    privacy();
    $("model-note").textContent=bridge?"Opcional. Somente a ponte em 127.0.0.1.":"Para usar Ollama ou Whisper, abra pelo inicializador com Python.";
    $("boot").textContent=remote?"ISO no QEMU":"Núcleo ativo";
    setup(); render(); focus(); ready=true;
  }
  start().catch(e=>{$("boot").textContent="Falha ao iniciar"; $("status").textContent=e.message;});
})();
