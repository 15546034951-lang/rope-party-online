'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const MAX_PLAYERS = 8, TICK = 1000 / 60, SNAPSHOT_EVERY = 3;
const MAP = {
  end: 2580, ropeLength: 142,
  platforms: [[0,440,450],[520,440,330],[930,440,330],[1350,440,470],[1880,440,340],[2300,440,520],[350,350,130],[720,345,140],[1110,350,130],[1490,340,120],[1980,350,130],[2390,345,130]],
  spikes: [[370,440,62],[830,440,70],[1240,440,72],[1815,440,65],[2205,440,70]],
  pads: [1460,1600], gateX: 1760, key: {x:1160,y:312}, checkpointX: 980
};
const COLORS = ['#55B9F2','#FF8179','#72D69A','#B79AFF','#FFC76B','#55D6C9','#F28EC5','#A8B8CC'];
const rooms = new Map();
function safeName(v){return String(v||'玩家').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,12)||'玩家';}
function roomCode(v){return String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||crypto.randomBytes(3).toString('hex').toUpperCase();}
function send(ws,obj){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));}
function broadcast(room,obj){const data=JSON.stringify(obj);for(const p of room.players.values())if(p.ws.readyState===WebSocket.OPEN)p.ws.send(data);}
function createRoom(code){return {code,players:new Map(),started:false,won:false,keyTaken:false,gateOpen:false,checkpoint:90,tick:0,lastActivity:Date.now()};}
function spawn(index){return {x:95+index*32,y:410,vx:0,vy:0,face:1,ground:false,dead:false,keys:{left:false,right:false,jump:false},jumpLatch:false,respawn:0,anim:0};}
function publicPlayer(p){return {id:p.id,name:p.name,color:p.color,x:p.x,y:p.y,vx:p.vx,vy:p.vy,face:p.face,ground:p.ground,dead:p.dead,anim:p.anim};}
function roomInfo(room){return {type:'room',room:room.code,started:room.started,players:[...room.players.values()].map(publicPlayer)};}
function resetRoom(room){room.started=true;room.won=false;room.keyTaken=false;room.gateOpen=false;room.checkpoint=90;let i=0;for(const p of room.players.values()){Object.assign(p,spawn(i++));}}
function rectHit(x,y,r,top,px,pw){return x+r>px && x-r<px+pw && y+r>top;}
function collideWorld(p,oldY,room){
  p.ground=false;
  for(const [x,top,w] of MAP.platforms){
    if(p.x+10>x && p.x-10<x+w && oldY+14<=top+3 && p.y+14>=top && p.vy>=0){p.y=top-14;p.vy=0;p.ground=true;}
  }
  // Solid cooperative gate until the key is collected and two distinct players hold both plates.
  if(!room.gateOpen && p.y+14>360 && p.y-14<440 && p.x+10>MAP.gateX && p.x-10<MAP.gateX+24){
    if(p.vx>0)p.x=MAP.gateX-10; else if(p.vx<0)p.x=MAP.gateX+34;
    p.vx=0;
  }
}
function updateRoom(room,dt){
  if(!room.started||room.won||room.players.size===0)return;
  const ps=[...room.players.values()].sort((a,b)=>a.joinOrder-b.joinOrder);
  const step=dt/(1000/60);
  for(const p of ps){
    if(p.respawn>0){p.respawn-=dt;if(p.respawn<=0){const x=room.checkpoint+ps.indexOf(p)*24;Object.assign(p,spawn(ps.indexOf(p)),{x,y:410});}continue;}
    const dir=(p.keys.right?1:0)-(p.keys.left?1:0);
    p.vx += dir*0.62*step;
    p.vx *= Math.pow(dir===0?0.78:0.91,step);
    p.vx=Math.max(-4.4,Math.min(4.4,p.vx));
    if(dir)p.face=dir;
    if(p.keys.jump&&!p.jumpLatch&&p.ground){p.vy=-10.8;p.ground=false;p.jumpLatch=true;}
    if(!p.keys.jump)p.jumpLatch=false;
    const oldY=p.y;
    p.vy=Math.min(13,p.vy+0.48*step);
    p.x=Math.max(12,Math.min(MAP.end+100,p.x+p.vx*step));
    p.y+=p.vy*step;
    collideWorld(p,oldY,room);
    p.anim+=Math.abs(p.vx)*0.12;
    if(p.x>MAP.checkpointX)room.checkpoint=Math.max(room.checkpoint,MAP.checkpointX);
    if(!room.keyTaken && Math.hypot(p.x-MAP.key.x,p.y-MAP.key.y)<34)room.keyTaken=true;
    const spike=MAP.spikes.some(([x,y,w])=>rectHit(p.x,p.y,10,y-16,x,w));
    if(p.y>620||spike){p.dead=true;p.respawn=650;p.vx=0;p.vy=0;}
  }
  // True one-way rope constraints: tension only acts when neighboring players exceed max length.
  for(let iter=0;iter<7;iter++){
    for(let i=0;i<ps.length-1;i++){
      const a=ps[i],b=ps[i+1]; if(a.dead||b.dead)continue;
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||0.001;
      const max=MAP.ropeLength;
      if(d>max){
        const nx=dx/d,ny=dy/d,excess=d-max;
        const correction=excess*0.48;
        a.x+=nx*correction;b.x-=nx*correction;
        a.y+=ny*correction;b.y-=ny*correction;
        const separating=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
        if(separating>0){const impulse=separating*0.52;a.vx+=nx*impulse;b.vx-=nx*impulse;a.vy+=ny*impulse;b.vy-=ny*impulse;}
      }
    }
  }
  // Re-check ground after rope pulls; keep all player bodies inside world bounds.
  for(const p of ps){p.x=Math.max(12,Math.min(MAP.end+100,p.x));if(p.y>620&&p.respawn<=0){p.dead=true;p.respawn=650;}}
  // Two separate players must hold both floor plates; the key must also be collected.
  const holders=MAP.pads.map(x=>ps.find(p=>!p.dead&&Math.abs(p.x-x)<30&&p.ground&&Math.abs(p.y-426)<16));
  room.gateOpen=room.keyTaken&&!!holders[0]&&!!holders[1]&&holders[0].id!==holders[1].id;
  if(ps.length>0&&ps.every(p=>p.x>MAP.end-28&&Math.abs(p.y-426)<40&&!p.dead))room.won=true;
  room.tick++;
}
function snapshot(room){
 const ps=[...room.players.values()].sort((a,b)=>a.joinOrder-b.joinOrder);
 let tension=0;for(let i=0;i<ps.length-1;i++){const d=Math.hypot(ps[i+1].x-ps[i].x,ps[i+1].y-ps[i].y);tension=Math.max(tension,d/MAP.ropeLength);}
 return {type:'snapshot',serverTime:Date.now(),started:room.started,won:room.won,keyTaken:room.keyTaken,gateOpen:room.gateOpen,checkpoint:room.checkpoint,players:ps.map(publicPlayer),tension,progress:Math.round(Math.min(100,ps.reduce((s,p)=>s+p.x,0)/Math.max(1,ps.length)/MAP.end*100))};
}
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent((req.url||'/').split('?')[0]);
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const full=path.resolve(ROOT,relative);
  if(!full.startsWith(ROOT+path.sep)&&full!==path.join(ROOT,'index.html')){res.writeHead(403);return res.end('Forbidden');}
  fs.readFile(full,(err,data)=>{if(err){res.writeHead(404);return res.end('Not found');}
    const ext=path.extname(full);const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
    res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
  });
});
const wss=new WebSocket.Server({server,maxPayload:16*1024,perMessageDeflate:false});
wss.on('connection',ws=>{
  let room=null,player=null;
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw.toString());}catch{return;}
    if(m.type==='join'){
      if(room)return;
      const code=roomCode(m.room);let r=rooms.get(code);if(!r){r=createRoom(code);rooms.set(code,r);}
      if(r.players.size>=MAX_PLAYERS){send(ws,{type:'error',message:'房间已满，每个房间最多 8 位玩家。'});return;}
      const index=r.players.size;player={id:crypto.randomBytes(8).toString('hex'),name:safeName(m.name),color:COLORS[index%COLORS.length],joinOrder:Date.now()+index,...spawn(index),ws};
      room=r;r.players.set(player.id,player);r.lastActivity=Date.now();
      send(ws,{type:'welcome',id:player.id,room:code,maxPlayers:MAX_PLAYERS});broadcast(room,roomInfo(room));send(ws,snapshot(room));return;
    }
    if(!room||!player)return;
    room.lastActivity=Date.now();
    if(m.type==='input'){
      const k=m.keys||{};player.keys={left:!!k.left,right:!!k.right,jump:!!k.jump};
    }else if(m.type==='start'||m.type==='reset'){
      resetRoom(room);broadcast(room,{type:'started',by:player.name});broadcast(room,snapshot(room));
    }else if(m.type==='ping'){send(ws,{type:'pong',clientTime:m.clientTime,serverTime:Date.now()});}
  });
  ws.on('close',()=>{if(room&&player){room.players.delete(player.id);broadcast(room,roomInfo(room));if(!room.players.size)rooms.delete(room.code);}});
  ws.on('error',()=>{});
});
let last=Date.now(),frame=0;
setInterval(()=>{const now=Date.now(),dt=Math.min(50,now-last);last=now;for(const room of rooms.values()){updateRoom(room,dt);if(++frame%SNAPSHOT_EVERY===0)broadcast(room,snapshot(room));}},TICK).unref();
setInterval(()=>{const now=Date.now();for(const [code,r] of rooms)if(!r.players.size&&now-r.lastActivity>10*60*1000)rooms.delete(code);},60*1000).unref();
server.listen(PORT,()=>console.log(`Fate Rope Party 2.0 listening on ${PORT}`));
