"use strict";
// The UART is the only interface to the kernel. UI values come from the
// snapshot, never from optimistic copies of tasks or files.
const MX = (() => {
  const ascii = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^\x20-\x7e]/g," ").replace(/\s+/g," ").trim();
  function snapshot(output) {
    const pos=output.lastIndexOf("@S\t");
    if (pos<0 || !output.endsWith("@E\n")) throw Error("Resposta incompleta do núcleo");
    const [header,...lines]=output.slice(pos,-3).trimEnd().split("\n");
    const [,steps,paused,llm,vocab,cwd,watched]=header.split("\t");
    const state={steps:+steps,paused:!!+paused,llm:!!+llm,vocab:+vocab,cwd,watched:watched||"",jobs:[],files:[]};
    for (const line of lines) {
      const a=line.split("\t");
      if (a[0]==="@J") state.jobs.push({pid:+a[1],state:a[2],urgent:!!+a[3],agent:a[4],
        hits:+a[5],margin:+a[6],goal:a[7],result:a[8]||""});
      if (a[0]==="@F") state.files.push({dir:!!+a[1],path:a[2],
        text:(a[3]||"").replace(/\\(\\|n)/g,(_,c)=>c==="n"?"\n":"\\")});
    }
    state.jobs.sort((a,b)=>a.pid-b.pid);
    return {state,text:output.slice(0,pos).replace(/dev@mandacarix:[^\n]*\$ $/,"").trimEnd()};
  }
  class Machine {
    constructor() {
      this.cpu=MX86.bundled();
      this.state=snapshot(this.cpu.run("\x1e")).state;
    }
    send(line) {
      if (!/^[ -~]{1,1180}$/.test(line)) throw Error("Comando inválido para o console ASCII");
      const r=snapshot(this.cpu.run(line+"\n\x1e"));
      this.state=r.state;
      return r.text.slice(line.length).trim();
    }
  }

  const numberWords=["zero","um","dois","tres","quatro","cinco","seis","sete","oito","nove",
    "dez","onze","doze","treze","quatorze","quinze","dezesseis","dezessete","dezoito","dezenove",
    "vinte","trinta","quarenta","cinquenta","sessenta","setenta","oitenta","noventa","cem"];
  const numMap=Object.fromEntries(numberWords.map((n,i)=>[n,i<=20?i:(i-18)*10]));
  Object.assign(numMap,{uma:1,duas:2,catorze:14});
  function spokenNumbers(text) {
    return text.replace(/\buma (?=serie|lista|amostra|media)/g,"").replace(/\b(vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa) e (um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b/g,
      (_,a,b)=>String(numMap[a]+numMap[b])).replace(/\b[a-z]+\b/g,w=>Object.hasOwn(numMap,w)?String(numMap[w]):w);
  }
  function spokenPath(p) {
    return p.replace(/\bbarra\b/g,"/").replace(/\bponto\b/g,".").replace(/\b(traco|hifen)\b/g,"-")
      .replace(/\b(underline|sublinhado)\b/g,"_").replace(/\s*([./_-])\s*/g,"$1")
      .replace(/\.p[iy]$/,".py").replace(/(^|\/)readme\.md$/,"$1README.md")
      .replace(/^(pasta pessoal|inicio|home)$/,"~").replace(/^raiz$/,"/")
      .replace(/\s+/g,"-");
  }
  function lastProject(state) {
    return state.jobs.filter(j=>j.agent==="dev" && j.state==="concluida").at(-1)?.goal.replace(/^(?:projeto|audit|repair) /,"");
  }
  const aliases = new Map(Object.entries({
    "neofetch":":fetch","mostrar sistema":":fetch","abrir terminal":":terminal","mostrar terminal":":terminal","terminal":":terminal",
    "abrir processos":":processos","abrir tarefas":":processos","mostrar tarefas":":processos",
    "abrir arquivos":":arquivos","mostrar arquivos":":arquivos","abrir explorador":":arquivos",
    "abrir agentes":":agentes","mostrar agentes":":agentes","abrir ajuda":":ajuda",
    "ajuda":":ajuda","o que voce faz":":ajuda","comandos de voz":":ajuda",
    "listar agentes":"agent ls","quais sao os agentes":"agent ls","processos":"ps","listar tarefas":"ps",
    "ver processos":"ps","mostrar processos":"ps","listar processos":"ps","como esta a fila":"ps",
    "ver a fila":"ps","ver fila":"ps","mostrar fila":"ps","fila":"ps",
    "ver historico":"history","mostrar historico":"history","ler historico":"history",
    "limpar historico":"purge confirm","apagar historico":"purge confirm","limpar a tela":"clear",
    "limpar tela":"clear","limpar terminal":"clear","mostrar memoria":"free","ver memoria":"free","memoria":"free","monitor de processos":"top","guia do terminal":"help",
    "quem sou eu":"whoami","versao do sistema":"uname -a","qual a versao":"uname -a",
    "onde estou":"pwd","pasta atual":"pwd","voltar uma pasta":"cd ..","voltar":"cd ..",
    "listar arquivos":"ls","liste os arquivos":"ls","listar pastas":"ls","listar":"ls",
    "mostrar monitoramento":"watch","parar monitoramento":"unwatch","desligar monitoramento":"unwatch","pausar fila":"pause","pause a fila":"pause","pausar a fila":"pause","pausar":"pause",
    "continuar":"resume","retomar fila":"resume","retomar a fila":"resume","retomar":"resume",
    "proximo passo":"step","avancar um passo":"step","executar fila":"run","rodar fila":"run",
    "demonstracao":"demo","rodar demonstracao":"demo","executar demonstracao":"demo",
    "status do sistema":"agent sistema status","estado do sistema":"agent sistema status",
    "exportar arquivos":":export","baixar arquivos":":export","exportar projeto":":export",
    "ouvir de novo":":repeat","repita":":repeat","repetir":":repeat","repita a resposta":":repeat",
    "pare de ouvir":":stop","parar de ouvir":":stop","pare de escutar":":stop","parar escuta":":stop","parar microfone":":stop","encerrar escuta":":stop","desligar microfone":":stop",
    "silencio":":mute","desativar leitura":":mute","ativar leitura":":speak","voltar a falar":":speak",
    "listar modelos":":models","atualizar modelos":":models","ativar modelo":"model on","usar modelo local":"model on",
    "desligar modelo":"model off","desativar modelo":"model off","desconectar modelo":"model off",
    "reiniciar sistema":":reset","reiniciar":":reset","confirmar":":yes","confirmo":":yes",
    "sim":":yes","nao":":no","cancelar":":no","desistir":":no"
  }));
  const shell=/^(?:help|man|ps|top|history|agent|agentes|ask|urgent|projeto|audit|repair|watch|unwatch|ls|pwd|cd|cat|touch|echo|wc|mkdir|rm|grep|uname|whoami|free|clear|pause|resume|run|step|demo|kill|show|purge|model)(?: |$)/;
  function intent(input,state) {
    const original=ascii(input);
    if (!original) return "";
    let t=original.toLowerCase().replace(/[.?!,]+$/,"").replace(/^(?:mandacarix|mandacaris|mandacari|mandacaru|manda carix)[, ]+/,"")
      .replace(/^por favor[, ]+/,"").replace(/,? por favor$/,"");
    if (aliases.has(t)) return aliases.get(t);
    if (shell.test(original)) return original;
    let m;
    if ((m=t.match(/^(?:monitore|monitorar|acompanhe|acompanhar) (?:o )?projeto(?: (.+))?$/))) {
      const target=m[1]&&m[1]!=="atual"?spokenPath(m[1]):lastProject(state);
      if (!target) throw Error("Informe o nome do projeto.");
      return "watch "+target;
    }
    if ((m=t.match(/^(?:verificar|verifique|auditar|audite|revisar|revise|conferir|confira|corrigir|corrija|reparar|repare|restaurar|restaure) (?:o )?projeto(?: (.+))?$/))) {
      const target=m[1]&&m[1]!=="atual"?spokenPath(m[1]):lastProject(state);
      if (!target) throw Error("Informe o nome do projeto.");
      return (/^(?:corr|repar|restau)/.test(t)?"repair ":"audit ")+target;
    }
    if ((m=t.match(/^(?:calcular|calcule|analisar|analise) (?:a media d[eo] )?(?:o )?arquivo (.+)$/))) return "cat "+spokenPath(m[1])+" | agent dados";
    if ((m=t.match(/^(?:salvar|salve|gravar|grave) (?:o )?(?:ultimo )?resultado (?:em|no) (?:arquivo )?(.+)$/))) {
      const value=state.jobs.filter(j=>j.state==="concluida").at(-1)?.result;
      if (!value || value.length>240 || value.includes(">")) throw Error("Sem resultado curto compatível para salvar.");
      return "echo "+value+" > "+spokenPath(m[1]);
    }
    if ((m=t.match(/^(?:selecionar|escolher|usar) (?:o )?modelo (.+)$/))) return ":model "+spokenNumbers(m[1]);
    if ((m=t.match(/^(?:cancelar|cancele|matar|encerrar|parar|ver|mostrar|ler|detalhar|consultar)(?: (?:a|o))?(?: (?:processo|tarefa|resultado|pid))?(?: numero)? (.+)$/))) {
      const pid=spokenNumbers(m[1]);
      if (/^\d+$/.test(pid)) return (/^(?:ver|mostrar|ler|detalhar|consultar)/.test(t)?"show ":"kill ")+pid;
    }
    if (/^(?:ultimo resultado|ler (?:o )?ultimo resultado|ultima tarefa|ver ultima tarefa)$/.test(t))
      return "show "+(state.jobs.at(-1)?.pid||0);
    if (/^(?:leia|ler|abrir|mostrar) (?:o )?(?:arquivo principal|codigo principal|programa principal)$/.test(t)) {
      const latest=lastProject(state);
      return "cat "+(latest?"/home/dev/"+latest+"/":"")+"main.py";
    }
    if ((m=t.match(/^(?:crie|criar|gere|gerar|inicie|iniciar|monte|montar|faca) (?:um |o )?projeto(?: (?:em )?python)?(?: (?:chamado|com o nome|de nome))? (.+)$/)))
      return "projeto "+spokenPath(m[1]);
    if ((m=t.match(/^(?:crie|criar|faca|fazer) (?:uma |a |um |o )?(pasta|diretorio|arquivo)(?: chamad[oa])? (.+)$/)))
      return (m[1]==="arquivo"?"touch ":"mkdir ")+spokenPath(m[2]);
    if ((m=t.match(/^(?:escreva|escrever|salve|salvar|gravar) (.+?) (?:no|em) (?:um |o )?arquivo (.+)$/)))
      return "echo "+m[1].replace(/>/g," maior que ")+" > "+spokenPath(m[2]);
    if ((m=t.match(/^(?:ler|leia|abrir|abra|mostrar|mostre|ver) (?:o )?arquivo (.+)$/))) return "cat "+spokenPath(m[1]);
    if ((m=t.match(/^(?:apague|remover|remova|excluir|apagar) (?:o )?arquivo (.+)$/))) return "rm "+spokenPath(m[1]);
    if ((m=t.match(/^(?:entre|entrar|ir|va|navegar|abrir|mudar)(?: (?:na|no|para a|para o|para|em))? (?:pasta|diretorio) (.+)$/))) return "cd "+spokenPath(m[1]);
    if ((m=t.match(/^(?:liste|listar|ver|mostrar) (?:os )?(?:arquivos (?:da|de|na) )?(?:pasta|diretorio) (.+)$/))) return "ls "+spokenPath(m[1]);
    if ((m=t.match(/^(?:conte|contar) (?:as )?palavras (?:do|no|de) (?:arquivo )?(.+)$/))) return "wc "+spokenPath(m[1]);
    if ((m=t.match(/^(?:buscar|procure|procurar) (\S+) (?:no|em) (?:arquivo )?(.+)$/))) return "grep "+m[1]+" "+spokenPath(m[2]);
    if ((m=t.match(/^(?:fale com|usar|agente|chamar) (?:o )?(?:agente )?(rede|vendas|financeiro|dados|ia|dev|sistema|revisao|triagem)[,: ]+(.+)$/))) return "agent "+m[1]+" "+(m[1]==="dados"?spokenNumbers(m[2]):m[2]);
    if ((m=t.match(/^(?:pergunte (?:a |ao )?(?:ia|modelo)|consultar modelo|perguntar a ia|assistente)[,: ]+(.+)$/))) return "ask "+m[1];
    if ((m=t.match(/^(?:urgente|prioridade alta)[,: ]+(.+)$/))) return "urgent "+spokenNumbers(m[1]);
    if (/\b(media|soma|somar|numeros|estatisticas|minimo|maximo)\b/.test(t))
      return "agent dados "+spokenNumbers(t).replace(/, /g," ");
    return "agent run "+original;
  }
  function plan(input) {
    const clean=ascii(input);
    if (/^(echo|ask|agent|urgent|reply|fail|escreva|escrever|salve|grave) /i.test(clean)) return [clean];
    const parts=clean.split(/\s*[,;]?\s+(?:e depois|e em seguida|em seguida|depois disso|depois)\s+|;\s*/i).filter(Boolean);
    if (parts.length>6) throw Error("Use até seis etapas por pedido.");
    return parts;
  }
  function confirmation(cmd,state) {
    if (cmd===":reset") return "Reiniciar apaga toda a memória desta sessão.";
    if (cmd==="purge confirm") return "Remover o histórico das tarefas finalizadas?";
    if (cmd.startsWith("kill ")) return "Cancelar a tarefa "+cmd.slice(5)+"?";
    if (cmd.startsWith("rm ")) return "Excluir o arquivo "+cmd.slice(3)+"?";
    if (cmd.startsWith("echo ") && cmd.includes(">")) {
      const p=cmd.slice(cmd.indexOf(">")+1).trim();
      if (state.files.some(f=>f.path===p || f.path===state.cwd+"/"+p) ||
          /(^|\/)\.\.?\/|^~|\/\//.test(p)) return "Substituir o conteúdo de "+p+"?";
    }
    return "";
  }
  // Lossless export of RAMFS in a standard, uncompressed ZIP. No host paths.
  function zip(files) {
    const enc=new TextEncoder(), list=[], toc=[];
    const le=(v,n=2)=>Array.from({length:n},(_,i)=>(v>>>(8*i))&255);
    const d=v=>le(v,4);
    for (const f of files) {
      const path=f.path.replace(/^\//,"");
      if (!path || path.split("/").some(x=>!x||x==="."||x===".."||!/^[\w.-]+$/.test(x))) throw Error("Caminho inválido.");
      const name=enc.encode(path+(f.dir?"/":"")), data=enc.encode(f.text);
      let crc=-1;
      for (const b of data) {
        crc^=b;
        for (let k=0;k<8;k++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      const common=[...le(20),...le(2048),...le(0),...le(0),...le(33),...d(~crc),
        ...d(data.length),...d(data.length),...le(name.length),...le(0)];
      toc.push(...d(0x02014b50),...le(20),...common,...le(0),...le(0),...le(0),
        ...d(f.dir?16:0),...d(list.length),...name);
      list.push(...d(0x04034b50),...common,...name,...data);
    }
    return new Uint8Array([...list,...toc,...d(0x06054b50),...d(0),...le(files.length),
      ...le(files.length),...d(toc.length),...d(list.length),...le(0)]);
  }
  return {Machine,ascii,snapshot,intent,plan,confirmation,zip};
})();
globalThis.MX=MX;
