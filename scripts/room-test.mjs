import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {signal} from '../worker/room.ts';
import {Group} from '../public/group.js';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync('drizzle/0000_groups.sql','utf8'));
const db={prepare(query){
 const st=sql.prepare(query);
 return {bind(...args){return {run:()=>({meta:st.run(...args)}),first:()=>st.get(...args),all:()=>({results:st.all(...args)})}}}
},batch:qs=>qs.map(q=>q.run())};
globalThis.fetch=(_,opts)=>signal(new Request("https://localhost/api/room",opts),db);
let opened=0,ready=0,received=[],ended=0;
const create=()=>{
 const g=new Group('vi',{lobby:()=>{},open:()=>opened++,ready:()=>ready++,count:()=>{},leave:()=>ended++,drop:()=>{},chunk:m=>received.push(m),fail:assert.fail});
 g.loop=()=>{};return g
};
const h=create();
await h.begin(null);
assert.match(h.code,/^\d{6}$/);
await assert.rejects(h.api('start'),{status:409});
const gs=Array.from({length:5},create);
await Promise.all(gs.map(g=>g.begin(h.code)));
const all=[h,...gs];
const guest=gs[0];
assert.equal(guest.lang,'vi');
await gs[1].api('language',{lang:'en'});
assert.equal((await h.api('poll',{after:0})).members.length,6);
await assert.rejects(create().begin(h.code),{status:409});
for(const action of ['start','ready','send'])await assert.rejects(guest.api(action),{status:403});
await Promise.all(all.map(g=>g.sync()));
assert.equal(opened,0);assert.equal(ready,0);
await h.api('start');
await assert.rejects(create().begin(h.code),{status:409});
await Promise.all(all.map(g=>g.sync()));
assert.equal(opened,6);assert.equal(ready,0);
await Promise.all(all.map(g=>g.api('ready')));
await Promise.all(all.map(g=>g.sync()));
assert.equal(ready,6);
h.send({type:'chunk',lang:'vi',source:'Chào bạn',target:'Hello'});
await Promise.all([...h.peers.values()].map(p=>p.queue));
await Promise.all(gs.map(g=>g.sync()));
assert.equal(received.length,5);
assert(received.every(m=>m.target==='Hello'));
await gs[4].api('close');
await h.sync();assert.equal(h.peers.size,4);
await h.api('close');await assert.rejects(guest.sync(),{status:404});
assert.equal(sql.prepare('select count(*) as n from attendees').get().n,0);
console.log('6 clients passed: lobby, limit, host authorization, encrypted delivery, departures and closure.');
