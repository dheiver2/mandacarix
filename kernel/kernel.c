/* Mandacarix. Cooperative agents, RAM filesystem and a serial control plane.
 * Single address space. No agent may execute host code or write host files. */
#include "console.h"
#include "model.h"

#define COUNT(a) ((int)(sizeof(a) / sizeof(*(a))))
#define JOBS 24
#define INPUT 240
#define OUTPUT 1100
#define LINE 1180
#define FILES 24
#define WIDTH 64
#define NATIVE "Mandacarix 0.1.0 i386"
#define HOME "/home/dev"

static int len(const char *s) { int n=0; while (*s++) ++n; return n; }
static int same(const char *a, const char *b) {
    while (*a && *a == *b) { ++a; ++b; }
    return *a == *b;
}
static int begins(const char *s, const char *prefix) {
    while (*prefix) if (*s++ != *prefix++) return 0;
    return 1;
}
static void copy(char *to, const char *from, int cap) {
    while (--cap > 0 && *from) *to++ = *from++;
    *to = 0;
}
static void append(char *to, const char *more, int cap) {
    int n=len(to);
    if (n < cap) copy(to+n,more,cap-n);
}
static char *skip(char *s) { while (*s == ' ') s++; return s; }
static char *split(char *s) {
    while (*s && *s != ' ') ++s;
    if (*s) *s++=0;
    return skip(s);
}
static int digit(char c) { return c >= '0' && c <= '9'; }
static int number(const char *s) {
    unsigned n=0;
    if (!*s) return -1;
    while (*s) {
        if (!digit(*s) || n>99999999) return -1;
        n = n*10 + *s++ - '0';
    }
    return (int)n;
}
static char *decimal(unsigned n) {
    static char digits[12];
    char *p=digits+11;
    do { *--p = '0' + n%10; n/=10; } while (n);
    return p;
}
static void print(const char *s) { while (*s) put(*s++); }
static void line(const char *s) { print(s); put('\n'); }
static void num(unsigned x) { print(decimal(x)); }
static void field(const char *s) { put('\t'); print(s); }
static void integer(unsigned x) { put('\t'); num(x); }
static char lower(char c) { return c>='A' && c<='Z' ? c+32 : c; }

enum State { READY, PLANNED, CHECK, WAIT, DONE, STOP, ERROR };
enum Agent { ROUTER, NETWORK, SALES, BILLING, DATA, REVIEW, LLM, DEV, SYSTEM };
static const char *const states[]={"fila","planejada","validando","aguardando","concluida","cancelada","falhou"};
static const char *const names[]={"triagem","rede","vendas","financeiro","dados","revisao","ia","dev","sistema"};
typedef struct {
    int id, state, priority, agent, margin, hits, force, attempts;
    char text[INPUT+1], result[OUTPUT+1];
} Job;
static Job jobs[JOBS];
static int next_id=1, steps, cursor, paused, use_llm;
static char cwd[WIDTH]=HOME, watched[33];
static int changed;
static const char help[] =
    "agent run <objetivo> | agent <nome> <texto> | ask <texto> | urgent <texto>\n"
    "agent ls | ps | top | kill PID | show PID | pause | resume | step | run | demo\n"
    "ls [dir] | pwd | cd [dir] | cat arq | touch arq | mkdir dir | echo texto > arq\n"
    "wc arq | grep termo arq | rm arq | uname -a | whoami | free | history | clear\n"
    "projeto nome | audit nome | repair nome | watch nome | unwatch\n"
    "cat arq | agent dados   /   model on/off   /   help   /   purge confirm";
static const char *const dirs[]={"/","/home",HOME,"/proc","/etc","/agents","/tmp"};
typedef struct { char path[WIDTH], data[INPUT+1]; int dir; } File;
static File files[FILES];

static int index_of(const char *path) {
    for (int i=0;i<FILES;i++) if (files[i].path[0] && same(path,files[i].path)) return i;
    return -1;
}
static int is_dir(const char *path) {
    for (int i=0;i<COUNT(dirs);i++) if (same(path,dirs[i])) return 1;
    int f=index_of(path);
    return f>=0 && files[f].dir;
}
static int free_files(void) {
    int n=0;
    for (int i=0;i<FILES;i++) n+=!files[i].path[0];
    return n;
}
static void parent(char *p) {
    int n=len(p);
    while (n>1 && p[n-1]!='/') n--;
    p[n>1?n-1:1]=0;
}
static int valid(char c) {
    c=lower(c);
    return (c>='a' && c<='z') || digit(c) || c=='-' || c=='_' || c=='.';
}
/* All paths are guest paths. Only /home/dev and /tmp accept new objects. */
static int resolve(char *to,const char *p) {
    copy(to,*p=='/'?"/":cwd,WIDTH);
    if (*p=='~' && (!p[1] || p[1]=='/')) { copy(to,HOME,WIDTH); p++; }
    while (*p) {
        while (*p=='/') ++p;
        if (!*p) break;
        char part[WIDTH]; int n=0;
        while (*p && *p!='/') {
            if (!valid(*p) || n>=WIDTH-1) return 0;
            part[n++]=*p++;
        }
        part[n]=0;
        if (same(part,"..")) { parent(to); continue; }
        if (same(part,".")) continue;
        if (len(to)+n+1>=WIDTH) return 0;
        if (to[1]) append(to,"/",WIDTH);
        append(to,part,WIDTH);
    }
    return 1;
}
static int create(const char *path,const char *content,int dir,int replace) {
    if (!begins(path,HOME "/") && !begins(path,"/tmp/")) return 0;
    char base[WIDTH]; copy(base,path,WIDTH); parent(base);
    if (!is_dir(base) || is_dir(path)) return 0;
    int i=index_of(path);
    if (i>=0 && !replace) return 0;
    if (i<0) {
        for (i=0;i<FILES && files[i].path[0];i++) {}
        if (i==FILES) return 0;
    }
    if (len(content)>INPUT) return 0;
    copy(files[i].path,path,WIDTH);
    copy(files[i].data,content,INPUT+1);
    files[i].dir=dir;
    return 1;
}
static void child(const char *base,const char *p) {
    int n=len(base);
    if (!begins(p,base)) return;
    if (n>1 && p[n++]!='/') return;
    if (!p[n]) return;
    for (int i=n;p[i];i++) if (p[i]=='/') return;
    print(p+n); if (is_dir(p)) put('/'); print("  ");
}
static void list(const char *path) {
    if (!is_dir(path)) { line("ls: diretorio inexistente"); return; }
    for (int i=0;i<COUNT(dirs);i++) child(path,dirs[i]);
    for (int i=0;i<FILES;i++) if (files[i].path[0]) child(path,files[i].path);
    if (same(path,"/proc")) print("version  meminfo  jobs");
    if (same(path,"/etc")) print("os-release");
    if (same(path,"/agents")) for (int i=0;i<COUNT(names);i++) { print(names[i]); print("  "); }
    put('\n');
}
static void mem(void) {
    print("RAMFS: "); num(free_files()); print("/24 vagas livres. Tabela de tarefas: ");
    num(sizeof(jobs)); line(" bytes reservados.");
}
static Job *lookup(int id) {
    if (id>0) for (int i=0;i<JOBS;i++) if (jobs[i].id==id) return jobs+i;
    return 0;
}
static void show(Job *j,int verbose) {
    num(j->id); print(j->priority?" ! ":"   "); print(states[j->state]); put(' ');
    print(names[j->agent]); print("  "); line(j->text);
    if (verbose && j->result[0]) line(j->result);
}
static void ps(int verbose) {
    line("PID P ESTADO AGENTE  OBJETIVO");
    for (int i=0;i<JOBS;i++) if (jobs[i].id) show(jobs+i,verbose);
}
static void agents(void) {
    line("triagem  modelo de texto e plano     dados       estatistica inteira");
    line("rede     diagnostico orientado       vendas      qualificacao");
    line("dev      projeto Python em RAM       financeiro  conferencia");
    line("ia       modelo local via ponte      revisao     abstencao");
    line("sistema  estado do nucleo");
}
static void cat(const char *path) {
    int f=index_of(path);
    if (f>=0 && !files[f].dir) line(files[f].data);
    else if (same(path,"/proc/version")) line(NATIVE);
    else if (same(path,"/proc/jobs")) ps(0);
    else if (same(path,"/proc/meminfo")) mem();
    else if (same(path,"/etc/os-release")) line("NAME=Mandacarix\nVERSION_ID=0.1.0\nID=mandacarix");
    else if (begins(path,"/agents/")) {
        for (int i=0;i<COUNT(names);i++) if (same(path+8,names[i])) {
            print("agente: "); line(names[i]); print("tarefa: agent "); print(names[i]); line(" <texto>"); return;
        }
        line("cat: agente desconhecido");
    } else line("cat: arquivo nao encontrado");
}
static void filesystem(char *cmd,char *args) {
    char path[WIDTH], *data=0;
    if (same(cmd,"echo")) {
        char *p=args; while (*p && *p!='>') p++;
        if (!*p) { line(args); return; }
        *p=0; data=args; args=skip(p+1);
        while (p>data && p[-1]==' ') *--p=0;
    }
    if (same(cmd,"grep")) { data=args; args=split(args); }
    if (same(cmd,"ls") && (same(args,"-l") || same(args,"-a") || same(args,"-la") || same(args,"-al"))) args="";
    if (same(cmd,"cd") && !*args) args=HOME;
    if (!resolve(path,args)) { line("erro: caminho invalido"); return; }
    int i=index_of(path);
    if (same(cmd,"ls")) { list(path); return; }
    if (same(cmd,"cat")) { cat(path); return; }
    if (same(cmd,"cd")) {
        if (is_dir(path)) { copy(cwd,path,WIDTH); line(cwd); }
        else line("cd: diretorio inexistente");
        return;
    }
    if (!*args) { line("erro: informe o caminho"); return; }
    if (same(cmd,"rm")) {
        if (i<0 || files[i].dir) { line("rm: informe um arquivo gravavel"); return; }
        files[i].path[0]=0; files[i].data[0]=0;
    } else if (same(cmd,"grep") || same(cmd,"wc")) {
        if (i<0 || files[i].dir) { line("erro: arquivo inexistente"); return; }
        char *p=files[i].data;
        if (same(cmd,"grep")) {
            while (*p && !begins(p,data)) p++;
            if (*p) line(files[i].data); else line("nenhuma ocorrencia");
        } else {
            int n=0,space=1;
            for (; *p; p++) { if (space && *p>' ') n++; space=(*p<=' '); }
            num(n); print(n==1?" palavra, ":" palavras, "); num(len(files[i].data)); line(" bytes");
        }
        return;
    } else if (same(cmd,"touch") && i>=0 && !files[i].dir) {
        line(path); return;
    } else if (!create(path,data?data:"",same(cmd,"mkdir"),same(cmd,"echo"))) {
        line("erro: verifique caminho, permissao, tamanho ou espaco"); return;
    }
    print("ok "); line(path);
    if (*watched) {
        char folder[WIDTH]=HOME "/";
        append(folder,watched,WIDTH);
        if (begins(path,folder) && path[len(folder)]=='/') changed=1;
    }
}

/* Agent scheduler. Each dispatch performs one bounded transition. */
static int classify(Job *j) {
    int score[4]={0,0,0,0};
    const char *s=j->text;
    while (*s) {
        char word[20]; int n=0;
        while (*s && (lower(*s)<'a' || lower(*s)>'z')) ++s;
        while (lower(*s)>='a' && lower(*s)<='z') {
            if (n<19) word[n++]=lower(*s);
            ++s;
        }
        if (n<3) continue;
        word[n]=0;
        for (int i=0;i<COUNT(model);i++) if (same(model[i].word,word)) {
            for (int k=0;k<4;k++) score[k]+=model[i].w[k];
            j->hits++; break;
        }
    }
    int best=0,second=-100000;
    for (int i=1;i<4;i++) if (score[i]>score[best]) best=i;
    for (int i=0;i<4;i++) if (i!=best && score[i]>second) second=score[i];
    j->margin=score[best]-second;
    if (j->hits==0 || j->margin<16) return REVIEW;
    return best+1;
}
static void result(Job *j,const char *message) { copy(j->result,message,OUTPUT+1); }
static void add(Job *j,const char *s) { append(j->result,s,OUTPUT+1); }
static void fail(Job *j,const char *s) { result(j,s); j->state=ERROR; }
static void stats(Job *j) {
    int total=0, count=0, lo=1000000, hi=0;
    const char *p=j->text;
    while (*p) {
        if ((*p=='-' || *p=='+' || *p=='.') && digit(p[1])) {
            fail(j,"Use inteiros sem sinal, separados por espaco."); return;
        }
        if (!digit(*p)) { ++p; continue; }
        unsigned n=0;
        while (digit(*p)) {
            n=n*10 + *p++ - '0';
            if (n>999999) { fail(j,"Valor acima de 999999."); return; }
        }
        if ((*p==',' || *p=='.' || *p=='/' || *p==':') && digit(p[1])) {
            fail(j,"Separe inteiros por espaco, sem decimais ou datas."); return;
        }
        int x=(int)n;
        if (x<lo) lo=x;
        if (x>hi) hi=x;
        total+=x; ++count;
    }
    if (!count) { fail(j,"Informe numeros. Exemplo: media de 10 20 30"); return; }
    int fraction=((total%count)*100 + count/2)/count;
    result(j,"Amostras: "); add(j,decimal(count)); add(j," | Soma: "); add(j,decimal(total));
    add(j," | Media: "); add(j,decimal(total/count+fraction/100)); add(j,",");
    if (fraction%100<10) add(j,"0");
    add(j,decimal(fraction%100)); add(j," | Min: "); add(j,decimal(lo)); add(j," | Max: "); add(j,decimal(hi));
}
/* Reconcile the expected project tree against the RAM volume. Never replace an existing file. */
static void project(Job *j) {
    const char *p=j->text;
    int audit=begins(p,"audit "), repair=begins(p,"repair ");
    if (audit) p+=6;
    else if (repair) p+=7;
    else if (begins(p,"projeto ")) p+=8;
    if (!*p || len(p)>32 || *p=='.') { fail(j,"Use projeto nome com ate 32 caracteres."); return; }
    for (int i=0;p[i];i++) if (!valid(p[i])) { fail(j,"Nome deve usar letras, numeros, ponto, hifen ou sublinhado."); return; }
    char dir[WIDTH]=HOME "/", main[WIDTH], readme[WIDTH];
    append(dir,p,WIDTH); copy(main,dir,WIDTH); copy(readme,dir,WIDTH);
    append(main,"/main.py",WIDTH); append(readme,"/README.md",WIDTH);
    int folder=index_of(dir), code=index_of(main), doc=index_of(readme);
    if ((folder>=0 && !files[folder].dir) || is_dir(main) || is_dir(readme)) {
        fail(j,"Conflito de nomes. Nenhum arquivo foi alterado."); return;
    }
    int missing=(folder<0)+(code<0)+(doc<0);
    if (audit) {
        result(j,"Auditoria de "); add(j,dir);
        if (!missing) add(j,": main.py e README.md presentes.");
        else {
            add(j,": ausente");
            if (folder<0) add(j," diretorio");
            if (code<0) add(j," main.py");
            if (doc<0) add(j," README.md");
            add(j,". Use repair "); add(j,p);
        }
        return;
    }
    if (!repair && folder>=0) { fail(j,"Projeto existente. Use audit ou repair para preservar o conteudo."); return; }
    if (free_files()<missing) { fail(j,"RAMFS sem espaco. Nenhum arquivo foi alterado."); return; }
    if (folder<0 && !create(dir,"",1,0)) { fail(j,"Falha ao criar a pasta."); return; }
    if (code<0) create(main,"def main(): print('Ola, Mandacarix!')\n\nif __name__ == '__main__': main()\n",0,0);
    if (doc<0) create(readme,"# Projeto Python\n\nExecute com Python 3 usando python3 main.py.\n",0,0);
    if (index_of(main)<0 || index_of(readme)<0) { fail(j,"Falha ao validar os arquivos."); return; }
    result(j,"Projeto em "); add(j,dir); add(j," com main.py e README.md. Arquivos verificados em RAM.");
    if (repair) { add(j," Itens criados: "); add(j,decimal(missing)); add(j,". Conteudo existente preservado."); }
}
static void execute(Job *j) {
    j->attempts++;
    j->state=CHECK;
    switch (j->agent) {
        case NETWORK:
            result(j,"Rede | Confirme o alcance da falha e o horario. Compare o alarme LOS da ONT com os alarmes da OLT. Se houver varias quedas na mesma area, priorize o enlace comum. Sem acesso aos equipamentos.");
            break;
        case SALES:
            result(j,"Vendas | Qual e a cidade, o bairro e o uso principal da conexao? Confira cobertura, preco, instalacao e fidelidade antes da proposta.");
            break;
        case BILLING:
            result(j,"Financeiro | Confira a competencia, o vencimento e os pagamentos no canal oficial. Se houver duplicidade, solicite revisao antes de pagar novamente. Nenhuma cobranca foi alterada.");
            break;
        case DATA: stats(j); break;
        case DEV: project(j); break;
        case SYSTEM:
            result(j,NATIVE " | RAMFS: "); add(j,decimal(free_files())); add(j," vagas. Ciclos: "); add(j,decimal(steps)); break;
        case LLM:
            if (!use_llm) { fail(j,"Modelo desligado. Conecte o Ollama pela interface local."); break; }
            j->state=WAIT; break;
        default:
            result(j,"Preciso de contexto. Diga o objetivo de rede, vendas, financeiro, dados ou projeto. Para tarefas gerais, conecte um modelo local.");
    }
}
static void tick(void) {
    Job *j=0; int chosen=0;
    for (int k=0;k<JOBS;k++) {
        int i=(cursor+k)%JOBS; Job *q=&jobs[i];
        if (!q->id || q->state>CHECK) continue;
        if (!j || q->priority>j->priority) { j=q; chosen=i; }
    }
    if (!j) return;
    cursor=(chosen+1)%JOBS; steps++;
    if (j->state==READY) {
        int inferred=classify(j);
        j->agent=j->force ? j->force : inferred;
        if (!j->force && inferred==REVIEW && use_llm) j->agent=LLM;
        j->state=PLANNED;
    } else if (j->state==PLANNED) execute(j);
    else {
        if (!j->result[0]) fail(j,"Sem resultado valido.");
        else j->state=DONE;
    }
    if (j->state>=WAIT) show(j,1);
}
static void run(void) {
    for (int i=0;i<JOBS*3;i++) {
        int prev=steps; tick();
        if (prev==steps) break;
    }
}
static void submit(char *text,int priority,int force) {
    if (!*text || len(text)>INPUT) { line("erro: objetivo de 1 a 240 caracteres"); return; }
    int slot=-1;
    for (int i=0;i<JOBS;i++) if (!jobs[i].id) { slot=i; break; }
    if (slot<0) { line("erro: tabela cheia. Use purge confirm para remover finalizadas."); return; }
    if (next_id>99999999) { line("erro: limite de PIDs"); return; }
    Job *j=&jobs[slot];
    j->id=next_id++; j->agent=ROUTER; j->priority=priority; j->state=READY;
    j->force=force; j->hits=j->margin=j->attempts=0; j->result[0]=0;
    copy(j->text,text,INPUT+1);
    if (!paused) run(); else show(j,0);
}
static void monitor(const char *name) {
    if (*name) {
        char dir[WIDTH]=HOME "/";
        if (len(name)>32 || *name=='.') { line("erro: nome de projeto invalido"); return; }
        for (int i=0;name[i];i++) if (!valid(name[i])) { line("erro: nome de projeto invalido"); return; }
        append(dir,name,WIDTH);
        if (!is_dir(dir)) { line("erro: crie o projeto antes de monitorar"); return; }
        copy(watched,name,33);
    }
    if (!*watched) line("Monitor desligado.");
    else { print("Monitor ativo em " HOME "/"); line(watched); }
}
static void reply(char *args,int error) {
    char *text=split(args);
    Job *j=lookup(number(args));
    if (!j || j->state!=WAIT || !*text || len(text)>OUTPUT) {
        line("erro: resposta invalida ou PID nao esta aguardando"); return;
    }
    if (error) { fail(j,text); show(j,1); }
    else { result(j,text); j->state=CHECK; if (!paused) run(); }
}
/* ASCII 30 asks for a typed, serial-only snapshot. Printable input cannot
 * inject control fields. File contents escape LF and the escape character. */
static void snapshot(void) {
    wire=1;
    print("@S"); integer(steps); integer(paused); integer(use_llm); integer(COUNT(model)); field(cwd); field(watched); put('\n');
    for (int i=0;i<JOBS;i++) if (jobs[i].id) {
        Job *j=jobs+i;
        print("@J"); integer(j->id); field(states[j->state]); integer(j->priority); field(names[j->agent]);
        integer(j->hits); integer(j->margin); field(j->text); field(j->result); put('\n');
    }
    for (int i=0;i<FILES;i++) if (files[i].path[0]) {
        File *f=files+i;
        print("@F"); integer(f->dir); field(f->path); put('\t');
        for (char *s=f->data; *s; s++) {
            if (*s=='\n') print("\\n");
            else if (*s=='\\') print("\\\\");
            else put(*s);
        }
        put('\n');
    }
    line("@E");
    wire=0;
}
static void command(char *s) {
    s=skip(s);
    if (!*s) return;
    char raw[INPUT+1]; copy(raw,s,INPUT+1);
    int too_long=len(s)>INPUT;
    char *arg=split(s);
    if (same(s,"reply") || same(s,"fail")) { reply(arg,same(s,"fail")); return; }
    if (len(arg)>INPUT+32) { line("erro: comando muito longo"); return; }
    if (same(s,"cat")) {
        char *p=arg;
        while (*p && *p!='|') p++;
        if (*p) {
            char *next=skip(p+1);
            while (p>arg && p[-1]==' ') --p;
            *p=0;
            char path[WIDTH];
            int idx=resolve(path,arg)?index_of(path):-1;
            if (idx<0 || files[idx].dir) { line("erro: arquivo de entrada inexistente"); return; }
            int agent=same(next,"agent dados")?DATA:same(next,"agent run")?ROUTER:-1;
            if (agent<0) { line("erro: use cat arquivo | agent dados ou agent run"); return; }
            char text[INPUT+1]; copy(text,files[idx].data,INPUT+1);
            for (int i=0;text[i];i++) if (text[i]<' ') text[i]=' ';
            submit(text,0,agent); return;
        }
    }
    if (same(s,"help") || same(s,"man")) line(help);
    else if (same(s,"uname")) line(NATIVE);
    else if (same(s,"whoami")) line("dev");
    else if (same(s,"pwd")) line(cwd);
    else if (same(s,"free")) mem();
    else if (same(s,"clear")) clear();
    else if (same(s,"ps") || same(s,"top") || same(s,"history")) ps(same(s,"history"));
    else if (same(s,"agentes") || (same(s,"agent") && same(arg,"ls"))) agents();
    else if (same(s,"show") || same(s,"kill")) {
        Job *j=lookup(number(arg));
        if (!j) { line("erro: PID nao encontrado"); return; }
        if (same(s,"kill")) {
            if (j->state==CHECK) { line("erro: resultado em validacao. Use step."); return; }
            if (j->state>=DONE) { line("erro: tarefa ja finalizada"); return; }
            j->state=STOP; result(j,"Cancelada pelo operador.");
        }
        show(j,1);
    } else if (same(s,"purge")) {
        if (!same(arg,"confirm")) { line("erro: confirme com purge confirm"); return; }
        for (int i=0;i<JOBS;i++) if (jobs[i].state>=DONE) jobs[i].id=0;
        line("Historico finalizado removido.");
    } else if (same(s,"pause")) { paused=1; line("Fila pausada."); }
    else if (same(s,"resume")) { paused=0; run(); line("Fila automatica."); }
    else if (same(s,"step")) { tick(); line("Ciclo solicitado."); }
    else if (same(s,"run")) run();
    else if (same(s,"model")) {
        if (same(arg,"on")) use_llm=1;
        if (same(arg,"off")) use_llm=0;
        line(use_llm?"Ponte de IA habilitada.":"Modelo local desligado.");
    } else if (same(s,"demo")) {
        submit("media de 18 24 30",0,0); submit("alarme los e perda de sinal",1,0);
    } else if (same(s,"projeto")) submit(arg,0,DEV);
    else if (same(s,"audit") || same(s,"repair")) {
        if (too_long || !*arg) line("erro: informe o nome do projeto");
        else submit(raw,0,DEV);
    }
    else if (same(s,"watch")) monitor(arg);
    else if (same(s,"unwatch")) { *watched=0; monitor(""); }
    else if (same(s,"ask")) submit(arg,0,LLM);
    else if (same(s,"urgent")) submit(arg,1,0);
    else if (same(s,"agent")) {
        char *text=split(arg);
        if (same(arg,"run")) submit(text,0,0);
        else {
            for (int i=0;i<COUNT(names);i++) if (same(arg,names[i])) { submit(text,0,i); return; }
            line("erro: use agent ls ou agent run <objetivo>");
        }
    } else if (same(s,"ls") || same(s,"cd") || same(s,"cat") || same(s,"mkdir") ||
               same(s,"touch") || same(s,"echo") || same(s,"wc") || same(s,"grep") || same(s,"rm"))
        filesystem(s,arg);
    else if (too_long) line("erro: objetivo muito longo");
    else submit(raw,0,0);
}
static void prompt(void) {
    color(10); print("dev@mandacarix"); color(7); put(':'); color(11);
    print(same(cwd,HOME)?"~":cwd); color(15); print("$ "); color(7);
}
void kmain(void) {
    static char buf[LINE+1];
    int pos=0,overflow=0,last_cr=0;
    console_init();
    create(HOME "/boas-vindas.txt","Diga um objetivo, use agent ls ou digite help. Arquivos ficam na RAM.",0,0);
    color(10); line("Mandacarix 0.1.0  /  i386  /  agentes cooperativos");
    color(7); line("CPU local   |   help   |   demo   |   projeto exemplo   |   agent ls");
    prompt();
    for (;;) {
        int c=get();
        if (c<0) return;
        if (c==30 && !pos) { snapshot(); continue; }
        if (c=='\n' && last_cr) { last_cr=0; continue; }
        last_cr=c=='\r';
        if (c=='\r' || c=='\n') {
            put('\n'); buf[pos]=0;
            if (overflow) line("erro: linha longa demais");
            else command(buf);
            if (changed) {
                char audit[WIDTH]="audit ";
                changed=0;
                append(audit,watched,WIDTH);
                print("[monitor] "); line(audit);
                submit(audit,0,DEV);
            }
            pos=overflow=0; prompt();
        } else if (c==127 || c==8) {
            if (pos>0) { --pos; print("\b \b"); }
        } else if (c>=32 && c<=126) {
            if (pos<LINE) { buf[pos++]=(char)c; put((char)c); } else overflow=1;
        }
    }
}
#ifdef HOST
int main(void) { kmain(); return 0; }
#endif
