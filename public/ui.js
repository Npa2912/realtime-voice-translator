const paths={
down:'M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
people:'M14 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4a3.7 3.7 0 0 1 0 7m1 3a5 5 0 0 1 5 5v1',
swap:'M3 7h17l-4-4M21 17H4l4 4',
mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3',
play:'M6 4.5Q6 3 7.5 4L20 11q1.5 1 0 2L7.5 20Q6 21 6 19.5Z',
stop:'M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
vol:'M3 9v6h4l5 4V5L7 9ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
speed:'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6M6.5 11l1 .5M11 6.8l.2 1',
chev:'M6 9l6 6 6-6',cc:'M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM6 11h4m4 0h4m-12 4h2m4 0h6',
copy:'M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm6-4V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2',
trash:'M3 6h18M10 10v7m4-7v7M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M9 6V3h6v3',
shield:'M12 2 3.7 5.7V12q0 6 8.3 10 8.3-4 8.3-10V5.7ZM8 12l3 3 5-6',
x:'M6 6l12 12M18 6 6 18',video:'M4 6h10q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Zm12 4 6-4v12l-6-4Z',
head:'M3 16v-4a9 9 0 0 1 18 0v4M3 13h4v7H5q-2 0-2-2Zm18 0h-4v7h2q2 0 2-2Z',
link:'M10 13a4 4 0 0 0 6 0l4-4a4.2 4.2 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4.2 4.2 0 0 0 6 6l2-2',
};
export const $=id=>document.getElementById(id);
export function icons(root=document){
 root.querySelectorAll('[data-i]').forEach(i=>{i.innerHTML='<svg viewBox="0 0 24 24" fill="'+(['stop','play'].includes(i.dataset.i)?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="'+paths[i.dataset.i]+'"/></svg>'})
}
icons();
const canvas=$('wave'),c=canvas.getContext('2d');
const small=matchMedia('(prefers-reduced-motion: reduce)');
let width,height,g,level=0,goal=0,tick=0,last=0;
export function volume(n){goal=Math.min(n*8,1)}
function resize(){
 const d=Math.min(devicePixelRatio,2);
 width=canvas.clientWidth;height=canvas.clientHeight;
 canvas.width=width*d;canvas.height=height*d;
 c.setTransform(d,0,0,d,0,0);
 g=c.createLinearGradient(0,0,width,0);
 for(const [p,rgb] of [[0,'#7354ff11'],[.15,'#8056ff'],[.33,'#b097ff'],[.5,'#7f8aff'],[.64,'#46c8fa'],[.78,'#77fee1'],[1,'#56e8fd14']])g.addColorStop(p,rgb);
 draw(0);
}
function draw(t){
 if(!width||!height)return;
 const mid=height*.51;
 const pi=Math.PI;
 c.clearRect(0,0,width,height);
 c.fillStyle='#a2adf51f';
 for(let i=0;i<width;i+=13)for(let j=-6;j<=6;j++)c.fillRect(i,mid+j*13,1.1,1.1);
 c.strokeStyle=g;c.globalCompositeOperation='lighter';
 const count=37;
 for(let i=0;i<count;i++){
   const v=i/(count-1);
   c.beginPath();c.lineWidth=(i===0||i===count-1)?1.5:.85;
   c.globalAlpha=i===0||i===count-1?.72:.23+.21*Math.cos(v*2*pi)**2;
   for(let x=0;x<=width;x+=2){
     const p=x/width,z=Math.sin(pi*p);
     const shift=Math.sin(t+p*5)*.17;
     const shape=.8*Math.exp(-((p-.32)**2)/.011)+.66*Math.exp(-((p-.705)**2)/.012)+.16;
     const y=mid+height*(.275+.128*level)*(
       (shape+.05*Math.cos(p*16+t))*Math.sin(p*18.3-1.6+v*3.9+shift+Math.sin(t*.8)*.23)
       +z*.28*Math.sin(13*p-3.4*v+t*.52)+.075*Math.sin(32*p+t+v*2)
       +level*.22*z*Math.cos(p*39-v*3.4+2*t)
     );
     c.lineTo(x,y)
   }
   c.stroke()
 }
 c.globalAlpha=1;c.globalCompositeOperation='source-over';
}
function animate(t){
 if(!small.matches&&!document.hidden&&t-last>(goal>0?53:115)){
   level+=(goal-level)*.45; tick+=Math.min(t-last,125)*.001*(1+1.9*level);last=t;draw(tick)
 }
 requestAnimationFrame(animate)
}
new ResizeObserver(resize).observe(canvas);resize();requestAnimationFrame(animate);
