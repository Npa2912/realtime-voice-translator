// The second input is the local player, never another microphone.
// Estimate a delayed copy in the mic signal. Subtract only the correlated
// component so another person can speak while the translation is playing.
export class MicFilter {
 constructor(){
  this.history=new Float32Array(6400);
  this.floor=0;this.gain=1;this.frames=0;
 }
 process(x,ref){
  const h=this.history,n=x.length,end=h.length-n;
  h.copyWithin(0,n);h.set(ref,end);
  let power=0,peak=0;
  for(let i=0;i<n;i++){power+=x[i]*x[i];peak=Math.max(peak,Math.abs(ref[i]))}
  this.active=peak>.0001?5:Math.max(0,(this.active||0)-1);
  if(this.active&&power>1e-12){
   let best=0,index=-1,scale=0;
   const score=(j,stride)=>{
    let dot=0,r=0,m=0;
    for(let i=0;i<n;i+=stride){
     const a=x[i],b=h[j+i];dot+=a*b;r+=b*b;m+=a*a
    }
    if(r<1e-9||m<1e-12)return;
    const c=dot*dot/(r*m);
    if(c>best){best=c;index=j;scale=dot/r}
   };
   for(let j=0;j<=end;j+=2)score(j,8);
   const rough=index;
   if(best>.075&&rough>=0){
    best=0;
    for(let j=Math.max(0,rough-3);j<=Math.min(end,rough+3);j++)score(j,1);
    if(best>.13&&Math.abs(scale)<4){
     power=0;
     for(let i=0;i<n;i++){x[i]-=scale*h[index+i];power+=x[i]*x[i]}
    }
   }
  }
  // Never gate quiet voices. Limit steady background attenuation to ~3 dB.
  const rms=Math.sqrt(power/n);
  if(!this.frames++)this.floor=Math.min(.003,rms);
  this.floor+=(rms-this.floor)*(rms<this.floor?.28:.012);
  const next=this.frames<5?1:.71+.29*Math.min(1,Math.max(0,(rms/(this.floor+1e-9)-1.05)/.55));
  for(let i=0;i<n;i++){
   this.gain+=(next-this.gain)*(next>this.gain?.048:.003);
   x[i]*=this.gain
  }
  return x
 }
}
export function meaningful(text){
 const parts=text.normalize('NFC').trim().split(/\s+/).filter(w=>!/^\[(?:noise|unk|silence|music)\]$|^<(?:unk|noise|sil)>$/iu.test(w));
 if(!parts.some(w=>/[\p{L}\p{N}]/u.test(w)&&! /^(?:à+|ờ+|ờm+|ừm+|ưm+|uh+|um+|h+m+|mm+|erm+)[.,?!…]*$/iu.test(w)))return '';
 return parts.join(' ')
}
