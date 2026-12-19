"use strict";
// Half-duplex: stop capture before speaking. No recording leaves the page
// in Whisper mode except to this page's own loopback server.
function pcmWave(samples,rate) {
  const size=Math.min(480000,Math.floor(samples.length*16000/rate));
  const buf=new ArrayBuffer(44+size*2), view=new DataView(buf);
  const tag=(p,s)=>[...s].forEach((c,i)=>view.setUint8(p+i,c.charCodeAt(0)));
  const u32=(p,n)=>view.setUint32(p,n,true), u16=(p,n)=>view.setUint16(p,n,true);
  tag(0,"RIFF"); u32(4,36+size*2); tag(8,"WAVE"); tag(12,"fmt "); u32(16,16);
  u16(20,1); u16(22,1); u32(24,16000); u32(28,32000); u16(32,2); u16(34,16);
  tag(36,"data"); u32(40,size*2);
  for (let i=0;i<size;i++) {
    const start=Math.floor(i*rate/16000), end=Math.floor((i+1)*rate/16000);
    let s=0;
    for (let j=start;j<end;j++) s+=samples[j];
    const x=Math.max(-1,Math.min(1,s/Math.max(1,end-start)));
    view.setInt16(44+2*i,Math.round(x<0?x*32768:x*32767),true);
  }
  return buf;
}

class Voice {
  constructor({status,receive,post,preview}) {
    Object.assign(this,{status,receive,post,preview});
    this.active=false;
    this.read=true;
    this.seq=0;
    this.busy=false;
    this.engine="browser";
    this.last="";
    this.gaps=0;
    this.synth=globalThis.speechSynthesis;
    this.synth?.getVoices();
  }
  endCapture() {
    this.seq++;
    clearTimeout(this.wait);
    if (this.rec) {
      this.rec.onresult=this.rec.onend=this.rec.onerror=null;
      try { this.rec.abort(); } catch {}
      this.rec=null;
    }
    if (this.node) { this.node.onaudioprocess=null; this.node.disconnect(); this.node=null; }
    this.stream?.getTracks().forEach(t=>t.stop());
    this.stream=null;
    this.ctx?.close().catch(()=>{});
    this.ctx=null;
  }
  stop(message="Microfone desligado") {
    this.active=false; this.busy=false; this.pendingSpeech=[];
    this.endCapture();
    this.synth?.cancel();
    this.preview(""); this.status("off",message);
  }
  start(engine) {
    this.stop();
    this.active=true; this.gaps=0; this.engine=engine;
    this.listen();
  }
  resume(delay=380) {
    if (!this.active) return;
    clearTimeout(this.wait);
    this.busy=false;
    if (this.pendingSpeech?.length && this.read) {
      const next=this.pendingSpeech.shift();
      this.wait=setTimeout(()=>this.speak(next),180);
      return;
    }
    this.status("hold","Retomando escuta");
    this.wait=setTimeout(()=>this.listen(),delay);
  }
  async accept(text,seq) {
    if (!this.active || seq!==this.seq || this.busy) return;
    this.busy=true;
    this.endCapture();
    const cur=this.seq;
    this.preview("");
    if (!text.trim()) return this.resume();
    this.gaps=0;
    this.status("hold","Processando pedido");
    try {
      const reply=await this.receive(text);
      if (!this.active || cur!==this.seq) return;
      this.speak(reply);
    } catch (e) { if (cur===this.seq) this.stop(e.message); }
  }
  announce(text) {
    if (!this.active || !this.read) return;
    if (this.busy) this.pendingSpeech.push(text);
    else this.speak(text);
  }
  speak(text) {
    if (!this.active) return;
    this.endCapture();
    const seq=this.seq;
    this.busy=true;
    if (!text || !this.read) return this.resume();
    this.last=text;
    if (!this.synth || !globalThis.SpeechSynthesisUtterance) {
      this.preview("Síntese de voz indisponível. Leia o terminal.");
      return this.resume(1200);
    }
    const choices=this.synth.getVoices().filter(v=>v.localService && /^pt[-_]/i.test(v.lang));
    const voice=choices.find(v=>/pt[-_]br/i.test(v.lang))||choices[0];
    if (!voice) {
      this.preview("Instale uma voz local em português para ouvir as respostas.");
      return this.resume(1000);
    }
    const parts=text.replace(/\s+/g," ").match(/.{1,150}(?:\s|$)|.{1,150}/g)||[];
    this.status("speaking","Lendo resposta");
    const next=()=>{
      if (seq!==this.seq || !this.active) return;
      if (!parts.length) return this.resume(450);
      const u=new SpeechSynthesisUtterance(parts.shift());
      u.voice=voice; u.lang=voice.lang; u.rate=1.06;
      u.onend=next;
      u.onerror=()=>{ if (seq===this.seq) { this.preview("A leitura falhou. Verifique a voz do sistema."); this.resume(); } };
      this.synth.speak(u);
    };
    this.synth.cancel(); next();
  }
  async listen() {
    if (!this.active || this.busy) return;
    this.endCapture();
    const seq=this.seq;
    this.status("hold","Preparando microfone");
    try {
      if (this.engine==="whisper") return await this.local(seq);
      const SR=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;
      if (!SR) throw Error("Reconhecimento ausente. Use um navegador compatível ou Whisper local.");
      const rec=this.rec=new SR();
      rec.lang="pt-BR"; rec.continuous=false; rec.interimResults=true; rec.maxAlternatives=1;
      if (this.engine==="device") {
        if (!("processLocally" in rec)) throw Error("O navegador não oferece fala local. Selecione outro motor.");
        rec.processLocally=true;
      }
      rec.onstart=()=>{ if (this.seq===seq) this.status("listening","Ouvindo em português"); };
      rec.onresult=e=>{
        if (this.seq!==seq) return;
        let final="",temp="";
        for (let i=0;i<e.results.length;i++) {
          if (e.results[i].isFinal) final+=e.results[i][0].transcript+" ";
          else temp+=e.results[i][0].transcript;
        }
        this.preview(temp);
        if (final.trim()) this.accept(final.trim(),seq);
      };
      rec.onerror=e=>{
        if (seq!==this.seq || e.error==="no-speech") return;
        const msg={"not-allowed":"Autorize o microfone nas permissões do navegador.",
          "service-not-allowed":"Serviço de fala bloqueado. Tente o modo local.",
          "audio-capture":"Nenhum microfone disponível.",
          "network":"Fala do navegador indisponível. Tente o Whisper local.",
          "language-not-supported":"Português local indisponível neste navegador."};
        this.stop(msg[e.error]||"Reconhecimento interrompido. Ative novamente.");
      };
      rec.onend=()=>{
        if (!this.active || this.seq!==seq || this.busy) return;
        if (++this.gaps>=12) this.stop("Escuta pausada por inatividade");
        else this.resume(320);
      };
      rec.start();
    } catch(e) { if (seq===this.seq) this.stop(e.message); }
  }
  async local(seq) {
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !Audio) throw Error("Microfone indisponível. Inicie o servidor local.");
    const ctx=this.ctx=new Audio();
    await ctx.resume();
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
    if (this.seq!==seq) { stream.getTracks().forEach(t=>t.stop()); return; }
    this.stream=stream;
    const mic=ctx.createMediaStreamSource(stream);
    const processor=this.node=ctx.createScriptProcessor(4096,1,1);
    const chunks=[]; let voiced=0,quiet=0,total=0,idle=0;
    this.status("listening","Ouvindo com Whisper");
    processor.onaudioprocess=async e=>{
      if (seq!==this.seq) return;
      const a=e.inputBuffer.getChannelData(0);
      const rms=Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length), secs=a.length/ctx.sampleRate;
      chunks.push(a.slice());
      if (rms>0.016) { voiced+=secs; quiet=0; } else quiet+=secs;
      if (!voiced) {
        if (chunks.length>4) chunks.shift();
        if ((idle+=secs)>90) this.stop("Escuta pausada por inatividade");
        return;
      }
      total+=secs;
      if (total<27 && quiet<0.95) return;
      if (voiced<0.15) { voiced=quiet=total=0; chunks.length=0; return; }
      this.endCapture();
      const cur=this.seq;
      this.status("hold","Transcrevendo no computador");
      const audio=new Float32Array(chunks.reduce((s,x)=>s+x.length,0));
      let offset=0;
      for (const chunk of chunks) { audio.set(chunk,offset); offset+=chunk.length; }
      try {
        const answer=await this.post("speech",pcmWave(audio,ctx.sampleRate));
        await this.accept(answer.text,cur);
      } catch(e) { if (cur===this.seq) this.stop(e.message); }
    };
    mic.connect(processor); processor.connect(ctx.destination);
  }
}
globalThis.Voice=Voice;
globalThis.pcmWave=pcmWave;
