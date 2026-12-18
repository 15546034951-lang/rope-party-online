const http=require('http'),fs=require('fs'),path=require('path'),WebSocket=require('ws');
const PORT=process.env.PORT||3000,ROOT=path.join(__dirname,'public'),rooms=new Map();
const LEVELS=[
 {name:'软糖起步',width:1500,spawn:[90,0],exit:[1370,420],plats:[[0,460,420,40],[500,460,330,40],[910,460,590,40],[260,365,130,18],[620,350,140,18],[1030,360,140,18]],hazards:[[420,460,80,20],[830,460,80,20]],plate:[690,332,70,18],gate:[1160,340,24,120]},
 {name:'搭档高台',width:1660,spawn:[80,0],exit:[1530,400],plats:[[0,460,330,40],[410,460,280,40],[770,460,280,40],[1160,460,500,40],[250,360,130,18],[520,330,130,18],[880,350,130,18],[1260,330,120,18]],hazards:[[330,460,80,20],[690,460,80,20],[1050,460,110,20]],plate:[900,332,65,18],gate:[1390,330,24,130]},
 {name:'绳索协奏',width:1800,spawn:[80,0],exit:[1670,420],plats:[[0,460,300,40],[380,460,250,40],[710,460,260,40],[1060,460,250,40],[1400,460,400,40],[210,360,110,18],[480,340,120,18],[800,350,120,18],[1150,340,120,18],[1450,350,100,18]],hazards:[[300,460,80,20],[630,460,80,20],[970,460,90,20],[1310,460,90,20]],plate:[1190,322,70,18],gate:[1550,330,24,130]},
 {name:'移动默契',width:1900,spawn:[80,0],exit:[1770,410],plats:[[0,460,360,40],[450,460,270,40],[810,460,270,40],[1170,460,260,40],[1520,460,380,40],[280,350,120,18],[580,330,120,18],[930,340,120,18],[1280,330,120,18],[1600,340,100,18]],hazards:[[360,460,90,20],[720,460,90,20],[1080,460,90,20],[1430,460,90,20]],plate:[1320,312,70,18],gate:[1690,320,24,140]},
 {name:'最后的同心协力',width:2100,spawn:[70,0],exit:[1970,410],plats:[[0,460,300,40],[390,460,240,40],[720,460,260,40],[1080,460,240,40],[1420,460,250,40],[1760,460,340,40],[210,350,110,18],[500,330,110,18],[820,330,110,18],[1180,320,110,18],[1500,330,110,18],[1810,330,100,18]],hazards:[[300,460,90,20],[630,460,90,20],[980,460,100,20],[1320,460,100,20],[1670,460,90,20]],plate:[1530,312,70,18],gate:[1900,320,24,140]}
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function send(ws,o){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(o));}
function publicRoom(r){return {type:'room',room:r.code,players:[...r.players.values()].map(p=>({id:p.id,name:p.name,color:p.color})),level:r.level,started:r.started};}
function broadcast(r,o){for(const p of r.players.values())send(p.ws,o);}
function freshPlayer(id,name,color,index){return {id,name,color,x:90+index*24,y:0,vx:0,vy:0,face:1,onGround:false,input:{left:false,right:false,jump:false},jumpLock:false,respawn:0,checkpoint:0};}
function resetPlayers(r){let L=LEVELS[r.level];let i=0;for(const p of r.players.values()){p.x=L.spawn[0]+i*27;p.y=L.spawn[1];p.vx=p.vy=0;p.respawn=0;i++;}}
function rectHit(x,y,w,h,r){return x<r[0]+r[2]&&x+w>r[0]&&y<r[1]+r[3]&&y+h>r[1];}
function updateRoom(r){if(!r.started||r.transition>0){if(r.transition>0){r.transition--;if(!r.transition){if(r.level<LEVELS.length-1){r.level++;resetPlayers(r);broadcast(r,{type:'level',level:r.level,name:LEVELS[r.level].name});}else{r.started=false;r.complete=true;broadcast(r,{type:'complete'});}}}return;}
 const L=LEVELS[r.level],ps=[...r.players.values()];if(!ps.length)return;
 const plate=L.plate,gate=L.gate;let onPlate=ps.filter(p=>!p.respawn&&rectHit(p.x,p.y+30,24,6,plate)).length;const gateOpen=onPlate>=2;
 for(const p of ps){if(p.respawn>0){p.respawn--;if(!p.respawn){p.x=L.spawn[0];p.y=L.spawn[1];p.vx=p.vy=0;}continue;}
  const dir=(p.input.right?1:0)-(p.input.left?1:0);p.vx=clamp((p.vx+dir*.62)*.84,-4.7,4.7);if(dir)p.face=dir;
  if(p.input.jump&&!p.jumpLock&&p.onGround){p.vy=-11.6;p.onGround=false;p.jumpLock=true;}if(!p.input.jump)p.jumpLock=false;
  p.vy=Math.min(13,p.vy+.52);let oldX=p.x,oldY=p.y;p.x=clamp(p.x+p.vx,8,L.width-28);p.y+=p.vy;p.onGround=false;
  // Solid platform collision from top, underside and sides.
  for(const q of L.plats){const hit=rectHit(p.x+5,p.y,18,34,q);if(!hit)continue;
   if(oldY+34<=q[1]+4&&p.vy>=0){p.y=q[1]-34;p.vy=0;p.onGround=true;}
   else if(oldY>=q[1]+q[3]-4&&p.vy<0){p.y=q[1]+q[3];p.vy=0;}
   else if(oldX+23<=q[0]&&p.vx>0){p.x=q[0]-23;p.vx=0;}else if(oldX+5>=q[0]+q[2]&&p.vx<0){p.x=q[0]+q[2]-5;p.vx=0;}
  }
  // Closed co-op gate is a solid wall.
  if(!gateOpen&&rectHit(p.x+5,p.y,18,34,gate)){if(oldX+23<=gate[0])p.x=gate[0]-23;else if(oldX+5>=gate[0]+gate[2])p.x=gate[0]+gate[2]-5;p.vx=0;}
  // hazard reset
  if(L.hazards.some(h=>rectHit(p.x+5,p.y+5,18,28,h))||p.y>570){p.respawn=30;p.vx=p.vy=0;}
 }
 // Player body collision; standing on a teammate is supported.
 for(let i=0;i<ps.length;i++)for(let j=i+1;j<ps.length;j++){let a=ps[i],b=ps[j];if(a.respawn||b.respawn)continue;let ax=a.x+5, bx=b.x+5, overlap=23-Math.abs(ax-bx);if(overlap<=0)continue;
  let aBottom=a.y+34,bBottom=b.y+34;
  if(aBottom<=b.y+9&&aBottom>=b.y-5&&a.vy>=0&&Math.abs(ax-bx)<21){a.y=b.y-34;a.vy=0;a.onGround=true;}
  else if(bBottom<=a.y+9&&bBottom>=a.y-5&&b.vy>=0&&Math.abs(ax-bx)<21){b.y=a.y-34;b.vy=0;b.onGround=true;}
  else if(Math.abs(a.y-b.y)<27){let push=overlap/2;a.x-=Math.sign(ax-bx||1)*push;b.x+=Math.sign(ax-bx||1)*push;a.vx*=.72;b.vx*=.72;}
 }
 // Server-authoritative elastic rope between neighbors in join order.
 for(let i=0;i<ps.length-1;i++){let a=ps[i],b=ps[i+1];if(a.respawn||b.respawn)continue;let dx=(b.x+16)-(a.x+16),dy=(b.y+17)-(a.y+17),d=Math.hypot(dx,dy),max=142;if(d>max){let excess=d-max,nx=dx/d,ny=dy/d,correction=(d-max)*.48;a.x+=nx*correction;a.y+=ny*correction;b.x-=nx*correction;b.y-=ny*correction;let rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(rel>0){a.vx+=nx*rel*.38;a.vy+=ny*rel*.38;b.vx-=nx*rel*.38;b.vy-=ny*rel*.38;}}}
 const everyoneOut=ps.length>=2&&ps.every(p=>!p.respawn&&p.x+24>L.exit[0]-20&&p.x<L.exit[0]+55&&p.y+34>L.exit[1]-90);
 if(everyoneOut)r.transition=90;
 r.snapshotTick=(r.snapshotTick||0)+1;if(r.snapshotTick%1===0){broadcast(r,{type:'snapshot',level:r.level,players:ps.map(p=>({id:p.id,x:+p.x.toFixed(2),y:+p.y.toFixed(2),vx:+p.vx.toFixed(2),vy:+p.vy.toFixed(2),face:p.face,onGround:p.onGround,respawn:p.respawn})),gateOpen,onPlate,rope:ps.slice(0,-1).reduce((m,p,i)=>Math.max(m,Math.hypot(ps[i+1].x-p.x,ps[i+1].y-p.y)),0)});}
}
const server=http.createServer((req,res)=>{let pathname=decodeURIComponent((req.url||'/').split('?')[0]);let file=pathname==='/'?'index.html':pathname.replace(/^\/+/,''),full=path.join(ROOT,file);if(!full.startsWith(ROOT)){res.writeHead(403);return res.end('Forbidden');}fs.readFile(full,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':path.extname(full)==='.html'?'text/html; charset=utf-8':'application/octet-stream','Cache-Control':'no-store'});res.end(d);});});
const wss=new WebSocket.Server({server});wss.on('connection',ws=>{let room=null,player=null;ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return;}
 if(m.type==='join'){let code=String(m.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||Math.random().toString(36).slice(2,7).toUpperCase();let r=rooms.get(code);if(!r){r={code,players:new Map(),level:0,started:false,complete:false,transition:0};rooms.set(code,r);}if(r.players.size>=8){send(ws,{type:'error',message:'房间已满（最多8人）'});return;}const colors=['#ff8295','#65b8ff','#ffc85e','#a78bfa','#66d6b2','#ff9f6e','#8bc7ff','#f28fc7'];player=freshPlayer(Math.random().toString(36).slice(2,10),String(m.name||'玩家').slice(0,12),colors[r.players.size%8],r.players.size);player.ws=ws;room=r;r.players.set(player.id,player);send(ws,{type:'welcome',id:player.id,room:code});broadcast(r,publicRoom(r));if(r.started)send(ws,{type:'level',level:r.level,name:LEVELS[r.level].name});return;}
 if(!room||!player)return;
 if(m.type==='input'){player.input={left:!!m.left,right:!!m.right,jump:!!m.jump};}
 if(m.type==='start'){if(room.players.size>=2){room.level=clamp(Number(m.level)||0,0,4);room.started=true;room.complete=false;room.transition=0;resetPlayers(room);broadcast(room,{type:'start',level:room.level,name:LEVELS[room.level].name});}}
 if(m.type==='selectLevel'){if(!room.started&&room.players.size>=2){room.level=clamp(Number(m.level)||0,0,4);broadcast(room,{type:'levelSelected',level:room.level,name:LEVELS[room.level].name});}}
 if(m.type==='leave'){ws.close();}
 });ws.on('close',()=>{if(room&&player){room.players.delete(player.id);broadcast(room,publicRoom(room));if(!room.players.size)rooms.delete(room.code);}});
});setInterval(()=>{for(const r of rooms.values())updateRoom(r);},1000/30);server.listen(PORT,()=>console.log('Party 3.0 listening on '+PORT));
