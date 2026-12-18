'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const rooms = new Map();
const W = 2600, FLOOR = 620, MAX_PLAYERS = 8, ROPE_MAX = 190;
const PLATFORMS = [
  {x:0,y:FLOOR,w:520,h:28}, {x:590,y:FLOOR,w:520,h:28},
  {x:1180,y:FLOOR,w:560,h:28}, {x:1810,y:FLOOR,w:790,h:28},
  {x:330,y:520,w:130,h:20}, {x:780,y:510,w:150,h:20},
  {x:1370,y:510,w:150,h:20}, {x:1980,y:500,w:160,h:20}
];
const SPIKES = [{x:430,y:FLOOR-18,w:48,h:18},{x:970,y:FLOOR-18,w:48,h:18},{x:1550,y:FLOOR-18,w:48,h:18},{x:2160,y:FLOOR-18,w:48,h:18}];
const COLORS = ['#ff8f9c','#68b9ff','#ffc66e','#9b8cff','#70d6ad','#ffad72','#78dce0','#e5a0db'];
function send(ws, data) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); }
function publicPlayers(room) { return [...room.players.values()].map(p => ({id:p.id,name:p.name,color:p.color,x:p.x,y:p.y,vx:p.vx,vy:p.vy,face:p.face,ground:p.ground,anim:p.anim})); }
function broadcast(room, data) { for (const p of room.players.values()) send(p.ws, data); }
function snapshot(room) { broadcast(room, {type:'snapshot',players:publicPlayers(room),started:room.started,won:room.won,serverTime:Date.now()}); }
function resetRoom(room) {
  let i=0; for (const p of room.players.values()) { p.x=90+i*42; p.y=FLOOR-18; p.vx=0;p.vy=0;p.face=1;p.ground=true;p.input={left:false,right:false,jump:false};p.jumpWas=false;p.anim=0;p.finished=false;i++; }
  room.started=true; room.won=false; room.lastWinAt=0;
  broadcast(room,{type:'event',event:'start'}); snapshot(room);
}
function createRoom(code) { return {code,players:new Map(),started:false,won:false,lastTick:Date.now(),lastSnapshot:0}; }
function collideWorld(p, oldX, oldY) {
  const hw=13, hh=18;
  p.x=Math.max(hw,Math.min(W-hw,p.x));
  p.ground=false;
  // Solid thin platforms: resolve vertical landing/underside, then sides.
  for (const q of PLATFORMS) {
    const overlapX=p.x+hw>q.x && p.x-hw<q.x+q.w;
    if (!overlapX) continue;
    const oldBottom=oldY+hh, bottom=p.y+hh, oldTop=oldY-hh, top=p.y-hh;
    if (p.vy>=0 && oldBottom<=q.y+3 && bottom>=q.y) { p.y=q.y-hh;p.vy=0;p.ground=true; }
    else if (p.vy<0 && oldTop>=q.y+q.h-2 && top<=q.y+q.h) { p.y=q.y+q.h+hh;p.vy=0; }
  }
  // Player-to-player body collision, including standing on a teammate.
  const room=p.room;
  for (const other of room.players.values()) {
    if (other===p) continue;
    const ox=13, oy=18;
    const horiz=Math.min(p.x+hw,other.x+ox)-Math.max(p.x-hw,other.x-ox);
    if (horiz<=0) continue;
    const oldBottom=oldY+hh, newBottom=p.y+hh, otherTop=other.y-oy;
    if (p.vy>=0 && oldBottom<=otherTop+3 && newBottom>=otherTop && Math.abs(p.x-other.x)<25) {
      p.y=otherTop-hh;p.vy=0;p.ground=true;
    } else {
      const vertical=Math.min(p.y+hh,other.y+oy)-Math.max(p.y-hh,other.y-oy);
      if (vertical>0 && Math.abs(p.x-other.x)<26) {
        const sign=p.x<other.x?-1:1;
        p.x=other.x+sign*26;
        p.vx*=0.55;
      }
    }
  }
  if (p.y>900) { p.x=Math.max(60,p.x-80);p.y=FLOOR-18;p.vx=0;p.vy=0; }
  for (const s of SPIKES) if (p.x+11>s.x && p.x-11<s.x+s.w && p.y+17>s.y && p.y-17<s.y+s.h) {
    p.x=Math.max(60,p.x-110);p.y=FLOOR-18;p.vx=0;p.vy=0;
  }
}
function tick(room, now) {
  if (!room.started || room.won) return;
  const dt=Math.min(0.033,Math.max(0.008,(now-room.lastTick)/1000)); room.lastTick=now;
  const players=[...room.players.values()];
  for (const p of players) {
    const oldX=p.x, oldY=p.y, input=p.input;
    const dir=(input.right?1:0)-(input.left?1:0);
    const accel=p.ground?1250:900, max=p.ground?330:300;
    p.vx += dir*accel*dt;
    if (!dir) p.vx *= Math.pow(p.ground?0.0008:0.16,dt);
    p.vx=Math.max(-max,Math.min(max,p.vx));
    if (input.jump && !p.jumpWas && p.ground) { p.vy=-800;p.ground=false; }
    p.jumpWas=input.jump;
    p.vy=Math.min(900,p.vy+1350*dt);
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    if (dir) p.face=dir;
    p.anim += Math.abs(p.vx)*dt/35;
    collideWorld(p,oldX,oldY);
  }
  // Elastic maximum-length rope constraints between neighbors; deterministic server-side.
  const ordered=[...players].sort((a,b)=>a.x-b.x);
  for(let pass=0;pass<3;pass++) for(let i=0;i<ordered.length-1;i++) {
    const a=ordered[i],b=ordered[i+1],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d>ROPE_MAX){const excess=(d-ROPE_MAX),nx=dx/d,ny=dy/d;const wa=a.ground?0.38:0.5,wb=b.ground?0.38:0.5,total=wa+wb;
      a.x+=nx*excess*wa/total;b.x-=nx*excess*wb/total;
      a.y+=ny*excess*wa/total;b.y-=ny*excess*wb/total;
      const rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(rel>0){a.vx+=nx*rel*.42*wb/total;b.vx-=nx*rel*.42*wa/total;a.vy+=ny*rel*.42*wb/total;b.vy-=ny*rel*.42*wa/total;}
    }
  }
  for(const p of players) p.x=Math.max(13,Math.min(W-13,p.x));
  const finishX= W-115;
  if(players.length>=2 && players.every(p=>p.x>finishX)) {
    room.won=true;broadcast(room,{type:'event',event:'win'});
  }
}
const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent((req.url||'/').split('?')[0]);}catch{res.writeHead(400);return res.end('Bad request');}
  const file=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const full=path.resolve(ROOT,file);
  if(!full.startsWith(ROOT+path.sep)&&full!==path.join(ROOT,'index.html')){res.writeHead(403);return res.end('Forbidden');}
  fs.readFile(full,(err,data)=>{if(err){res.writeHead(404);return res.end('Not found');}
    const ext=path.extname(full);const type=ext==='.html'?'text/html; charset=utf-8':ext==='.js'?'text/javascript; charset=utf-8':ext==='.css'?'text/css; charset=utf-8':'application/octet-stream';
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(data);
  });
});
const wss=new WebSocket.Server({server});
wss.on('connection',ws=>{
  let room=null,player=null;
  ws.on('message',raw=>{
    let msg;try{msg=JSON.parse(raw);}catch{return;}
    if(msg.type==='join'){
      const code=String(msg.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||Math.random().toString(36).slice(2,7).toUpperCase();
      room=rooms.get(code)||createRoom(code);rooms.set(code,room);
      if(room.players.size>=MAX_PLAYERS){send(ws,{type:'error',message:'房间已满（最多8人）'});room=null;return;}
      const i=room.players.size;player={id:Math.random().toString(36).slice(2,11),name:String(msg.name||'玩家').trim().slice(0,12)||'玩家',color:COLORS[i%COLORS.length],x:90+i*42,y:FLOOR-18,vx:0,vy:0,face:1,ground:true,anim:0,finished:false,input:{left:false,right:false,jump:false},jumpWas:false,ws,room};
      room.players.set(player.id,player);send(ws,{type:'welcome',id:player.id,room:room.code});broadcast(room,{type:'room',players:publicPlayers(room)});snapshot(room);return;
    }
    if(!room||!player)return;
    if(msg.type==='input') player.input={left:!!msg.left,right:!!msg.right,jump:!!msg.jump};
    if(msg.type==='start') resetRoom(room);
    if(msg.type==='ping') send(ws,{type:'pong',t:msg.t});
  });
  ws.on('close',()=>{if(room&&player){room.players.delete(player.id);broadcast(room,{type:'room',players:publicPlayers(room)});if(!room.players.size)rooms.delete(room.code);}});
});
setInterval(()=>{const now=Date.now();for(const room of rooms.values()){tick(room,now);if(now-room.lastSnapshot>=50){snapshot(room);room.lastSnapshot=now;}}},16);
server.listen(PORT,()=>console.log('Mingyun Rope Party 3.1 listening on '+PORT));
