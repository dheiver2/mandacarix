/*
 * Minimal i386 interpreter for the Mandacarix image only.
 * BIOS contract: the El Torito loading area is already at 0x7c00.
 * No access to host RAM, disk, networking, eval or dynamic code generation.
 * Unknown instructions stop the guest. This is not a general PC emulator.
 */
"use strict";
class MX86 {
  constructor(image) {
    this.r = new Int32Array(8);
    this.ram = new Uint8Array(1024 * 1024);
    this.mem = new DataView(this.ram.buffer);
    this.ip = 0x7c00;
    this.ram.set(image, this.ip);
    this.mode32 = false;
    this.cr0 = 0x10;
    this.count = 0;
    this.uart = 0;
    this.z = this.s = this.c = this.o = 0;
    this.keycodes = [];
  }
  static bundled() {
    return new MX86(Uint8Array.from(atob(globalThis.MX_BOOT), c => c.charCodeAt(0)));
  }
  read(p, w) {
    if (p < 0) {
      const i = ~p;
      if (w === 1 && i >= 4) return (this.r[i-4] >>> 8) & 255;
      return w === 1 ? this.r[i] & 255 : w === 2 ? this.r[i] & 65535 : this.r[i] >>> 0;
    }
    return w === 1 ? this.mem.getUint8(p) : w === 2 ?
      this.mem.getUint16(p,true) : this.mem.getUint32(p,true);
  }
  write(p, w, v) {
    if (p < 0) {
      const i = ~p;
      if (w === 1 && i >= 4) this.r[i-4] = (this.r[i-4] & ~65280) | ((v & 255) << 8);
      else if (w === 1) this.r[i] = (this.r[i] & ~255) | (v & 255);
      else if (w === 2) this.r[i] = (this.r[i] & ~65535) | (v & 65535);
      else this.r[i] = v;
    } else if (w === 1) this.mem.setUint8(p,v);
    else if (w === 2) this.mem.setUint16(p,v,true);
    else this.mem.setUint32(p,v,true);
  }
  fetch(w=1) {
    const p=this.ip;
    this.ip += w;
    return this.read(p,w);
  }
  signed(n,w) { return w === 1 ? n << 24 >> 24 : w === 2 ? n << 16 >> 16 : n|0; }
  displacement(w) { return this.signed(this.fetch(w),w); }
  // Negative references are registers, nonnegative references are RAM.
  modrm() {
    const b=this.fetch(), m=b>>6, base=b&7;
    this.reg=(b>>3)&7;
    if (m===3) return ~base;
    if (!this.mode32) {
      if (m===0 && base===6) return this.fetch(2);
      throw Error("Endereçamento real desconhecido");
    }
    let a=0, rb=base;
    if (base===4) {
      const sib=this.fetch(), index=(sib>>3)&7;
      rb=sib&7;
      if (index!==4) a=this.r[index] << (sib>>6);
    }
    a += m===0 && rb===5 ? this.fetch(4) : this.r[rb];
    if (m===1) a+=this.displacement(1);
    if (m===2) a+=this.displacement(4);
    return a>>>0;
  }
  push(v) { this.r[4]-=4; this.write(this.r[4]>>>0,4,v); }
  pop() { const v=this.read(this.r[4]>>>0,4); this.r[4]+=4; return v; }
  alu(op,a,b,w) {
    const max=w===1?255:w===2?65535:4294967295, sign=1<<(w*8-1);
    a=(a&max)>>>0; b=(b&max)>>>0;
    let v;
    if (op===0 || op===2) {
      v=a+b+(op===2 ? +this.c : 0);
      this.c=v>max; this.o=!!(~(a^b)&(a^v)&sign);
    } else if (op===5 || op===7 || op===3) {
      v=a-b-(op===3 ? +this.c : 0);
      this.c=v<0; this.o=!!((a^b)&(a^v)&sign);
    } else {
      v=op===1?a|b:op===4?a&b:a^b;
      this.c=this.o=false;
    }
    v=(v&max)>>>0;
    this.z=v===0; this.s=!!(v&sign);
    return v;
  }
  condition(cc) {
    const f=cc>>1;
    const v=f===0?this.o:f===1?this.c:f===2?this.z:f===3?this.c||this.z:
      f===4?this.s:f===6?this.s!==this.o:f===7?this.z||this.s!==this.o:undefined;
    if (v===undefined) throw Error("Paridade não implementada");
    return !!v !== !!(cc&1);
  }
  portIn(p) {
    if (p===0x3fd) return 0x60 | +(this.pos<this.input.length);
    if (p===0x3f8) return this.input.charCodeAt(this.pos++);
    if (p===0x64) return +(this.keycodes.length>0);
    if (p===0x60) return this.keycodes.shift() || 0;
    return 0;
  }
  portOut(p,v) {
    if (p===0x3fb) this.uart=v;
    if (p===0x3f8 && !(this.uart&128)) this.output+=String.fromCharCode(v);
  }
  run(input="", budget=15000000) {
    this.input=input; this.pos=0; this.output="";
    for (let i=0;i<budget;i++) {
      this.count++;
      if (!this.step()) return this.output.replace(/\r/g,"");
    }
    throw Error("Limite de instruções por operação atingido");
  }
  step() {
    const r=this.r, start=this.ip;
    let w=this.mode32?4:2, b=this.fetch(), rep=false;
    while (b===0x66 || b===0xf3) {
      if (b===0x66) w=6-w; else rep=true;
      b=this.fetch();
    }
    let p,q,v,a,k,op;
    if (b<0x40 && (b&7)<=5) {
      op=b>>3;
      if (!(b&1)) w=1;
      if (b&4) { p=~0; v=this.fetch(w); }
      else {
        p=this.modrm(); q=~this.reg;
        if (b&2) { const t=p; p=q; q=t; }
        v=this.read(q,w);
      }
      v=this.alu(op,this.read(p,w),v,w);
      if (op!==7) this.write(p,w,v);
    } else if (b>=0x40 && b<=0x4f) {
      const old=this.c;
      p=~(b&7); this.write(p,w,this.alu((b&8)?5:0,this.read(p,w),1,w));
      this.c=old;
    } else if (b>=0x50 && b<0x58) this.push(r[b&7]);
    else if (b>=0x58 && b<0x60) r[b&7]=this.pop();
    else if (b>=0x70 && b<0x80) { v=this.displacement(1); if (this.condition(b&15)) this.ip+=v; }
    else if (b>=0xb0 && b<0xc0) {
      if (b<0xb8) w=1;
      this.write(~(b&7),w,this.fetch(w));
    } else switch (b) {
      case 0xfa: case 0xfc: break;
      case 0xcd:
        if (this.fetch()!==0x10 || (r[0]&65535)!==3) throw Error("Serviço BIOS ausente");
        break;
      case 0xea:
        v=this.fetch(w);
        if (this.fetch(2)!==8 || !(this.cr0&1) || this.read(this.gdt+13,1)!==0x9a)
          throw Error("GDT inválida");
        this.mode32=true; this.ip=v; break;
      case 0x8e: this.modrm(); break;
      case 0x68: this.push(this.fetch(w)); break;
      case 0x6a: this.push(this.displacement(1)); break;
      case 0x69: case 0x6b:
        p=this.modrm(); r[this.reg]=Math.imul(this.read(p,w),this.displacement(b===0x6b?1:w)); break;
      case 0x80: case 0x81: case 0x83:
        if (b===0x80) w=1;
        p=this.modrm(); op=this.reg;
        v=b===0x83?this.displacement(1):this.fetch(w);
        v=this.alu(op,this.read(p,w),v,w);
        if (op!==7) this.write(p,w,v);
        break;
      case 0x84: case 0x85:
        if (b===0x84) w=1;
        p=this.modrm(); this.alu(4,this.read(p,w),this.read(~this.reg,w),w); break;
      case 0x88: case 0x89: case 0x8a: case 0x8b:
        if (!(b&1)) w=1;
        p=this.modrm(); q=~this.reg;
        if (b&2) this.write(q,w,this.read(p,w));
        else this.write(p,w,this.read(q,w));
        break;
      case 0x8d: p=this.modrm(); r[this.reg]=p; break;
      case 0x90: if (rep && this.pos>=this.input.length && !this.keycodes.length) return false; break;
      case 0x99: r[2]=r[0]>>31; break;
      case 0xa0: case 0xa1: case 0xa2: case 0xa3:
        if (!(b&1)) w=1;
        p=this.fetch(4);
        if (b&2) this.write(p,w,this.read(~0,w));
        else this.write(~0,w,this.read(p,w));
        break;
      case 0xa8: case 0xa9:
        if (!(b&1)) w=1;
        this.alu(4,this.read(~0,w),this.fetch(w),w); break;
      case 0xa4: case 0xa5: case 0xaa: case 0xab:
        if (!(b&1)) w=1;
        k=rep?r[1]>>>0:1;
        if (k>this.ram.length) throw Error("REP inválido");
        while (k--) {
          if (b<0xaa) { v=this.read(r[6]>>>0,w); r[6]+=w; }
          else v=r[0];
          this.write(r[7]>>>0,w,v); r[7]+=w;
        }
        if (rep) r[1]=0; break;
      case 0xc1: case 0xd1: case 0xd3:
        p=this.modrm(); a=this.read(p,w); op=this.reg;
        k=b===0xd1?1:(b===0xd3?r[1]:this.fetch())&31;
        if (!k) break;
        if (![4,5,7].includes(op)) throw Error("Shift inválido");
        v=op===4?a<<k:op===7?a>>k:a>>>k;
        this.alu(4,v,v,w); this.c=!!(a&(1<<(op===4?32-k:k-1)));
        this.write(p,w,v); break;
      case 0xc3: this.ip=this.pop(); break;
      case 0xc6: case 0xc7:
        if (b===0xc6) w=1;
        p=this.modrm(); this.write(p,w,this.fetch(w)); break;
      case 0xc9: r[4]=r[5]; r[5]=this.pop(); break;
      case 0xe4: case 0xec:
        this.write(~0,1,this.portIn(b===0xe4?this.fetch():r[2]&65535)); break;
      case 0xe6: case 0xee:
        this.portOut(b===0xe6?this.fetch():r[2]&65535,r[0]&255); break;
      case 0xe8: case 0xe9: case 0xeb:
        v=this.displacement(b===0xeb?1:w);
        if (b===0xe8) this.push(this.ip);
        this.ip+=v; break;
      case 0xf6: case 0xf7:
        if (b===0xf6) w=1;
        p=this.modrm(); v=this.read(p,w);
        if (this.reg===0) this.alu(4,v,this.fetch(w),w);
        else if (this.reg===2) this.write(p,w,~v);
        else if (this.reg===3) this.write(p,w,this.alu(5,0,v,w));
        else if (this.reg===6 || this.reg===7) {
          const signed=this.reg===7;
          const n=(signed?r[2]:r[2]>>>0)*4294967296+(r[0]>>>0);
          if (signed) v|=0;
          if (!v || !Number.isSafeInteger(n)) throw Error("Divisão inválida");
          r[0]=Math.trunc(n/v); r[2]=n%v;
        } else throw Error("Operação F7 ausente");
        break;
      case 0xfe: case 0xff: {
        if (b===0xfe) w=1;
        p=this.modrm(); op=this.reg; v=this.read(p,w);
        if (op===6) this.push(v);
        else if (op===2 || op===4) { if (op===2) this.push(this.ip); this.ip=v; }
        else if (op<=1) {
          const carry=this.c;
          this.write(p,w,this.alu(op?5:0,v,1,w)); this.c=carry;
        } else throw Error("Operação FF ausente");
        break;
      }
      case 0x0f:
        b=this.fetch();
        if (b===1) { p=this.modrm(); this.gdt=this.read(p+2,4); }
        else if (b===0x20 || b===0x22) {
          if (this.fetch()!==0xc0) throw Error("Registrador de controle inválido");
          if (b===0x20) r[0]=this.cr0; else this.cr0=r[0];
        } else if (b>=0x80 && b<0x90) {
          v=this.displacement(w); if (this.condition(b&15)) this.ip+=v;
        } else if (b>=0x90 && b<0xa0) {
          p=this.modrm(); this.write(p,1,+this.condition(b&15));
        } else if (b===0xa3) {
          p=this.modrm(); this.c=!!(this.read(p,w)&(1<<(r[this.reg]&31)));
        } else if (b===0xaf) {
          p=this.modrm(); r[this.reg]=Math.imul(r[this.reg],this.read(p,w));
        } else if ([0xbe,0xbf,0xb6,0xb7].includes(b)) {
          p=this.modrm(); k=(b&1)?2:1; v=this.read(p,k);
          this.write(~this.reg,w,(b&8)?this.signed(v,k):v);
        } else throw Error("Instrução 0F "+b.toString(16)+" em "+start.toString(16));
        break;
      default: throw Error("Instrução "+b.toString(16)+" em "+start.toString(16));
    }
    return true;
  }
}
globalThis.MX86 = MX86;
