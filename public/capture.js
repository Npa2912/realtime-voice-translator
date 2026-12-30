class Capture extends AudioWorkletProcessor {
 constructor(){
  super();this.frame=new Float32Array(1280);this.ref=new Float32Array(1280);this.n=0
 }
 process(inputs){
  const samples=inputs[0][0],ref=inputs[1]?.[0];
  if(samples)for(let i=0;i<samples.length;i++){
   this.frame[this.n]=samples[i];this.ref[this.n++]=ref?.[i]||0;
   if(this.n===this.frame.length){
    this.port.postMessage({frame:this.frame,ref:this.ref},[this.frame.buffer,this.ref.buffer]);
    this.frame=new Float32Array(1280);this.ref=new Float32Array(1280);this.n=0
   }
  }
  return true
 }
}
registerProcessor('capture16',Capture);
