class Capture extends AudioWorkletProcessor {
  constructor(){ super();this.frame=new Float32Array(1280);this.n=0 }
  process(inputs){
    const samples=inputs[0][0];
    if(samples) for(const s of samples) {
      this.frame[this.n++]=s;
      if(this.n===this.frame.length){
        this.port.postMessage(this.frame,[this.frame.buffer]);
        this.frame=new Float32Array(1280);this.n=0;
      }
    }
    return true;
  }
}
registerProcessor('capture16',Capture);
