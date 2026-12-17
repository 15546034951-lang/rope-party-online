const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const rooms = new Map();
const server = http.createServer((req,res)=>{
  let pathname = decodeURIComponent((req.url||'/').split('?')[0]);
  let file = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let full = path.join(ROOT,file);
  if (!full.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(full,(err,data)=>{
    if(err){res.writeHead(404);return res.end('Not found');}
    const ext=path.extname(full);
    res.writeHead(200,{'Content-Type':ext==='.html'?'text/html; charset=utf-8':ext==='.js'?'text/javascript':'application/octet-stream','Cache-Control':'no-store'});
    res.end(data);
  });
});
const wss = new WebSocket.Server({server});
function send(ws,obj){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));}
function roomInfo(room){
  return {type:'room',room:room.code,players:[...room.players.values()].map(p=>({id:p.id,name:p.name,color:p.color,x:p.x,y:p.y,face:p.face,ready:p.ready}))};
}
function broadcast(room,obj){for(const p of room.players.values())send(p.ws,obj);}
wss.on('connection',ws=>{
  let current=null, player=null;
  ws.on('message',raw=>{
    let msg; try{msg=JSON.parse(raw)}catch{return;}
    if(msg.type==='join'){
      let code=String(msg.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
      if(!code)code=Math.random().toString(36).slice(2,7).toUpperCase();
      let room=rooms.get(code);
      if(!room){room={code,players:new Map(),created:Date.now()};rooms.set(code,room);}
      if(room.players.size>=12){send(ws,{type:'error',message:'房间已满（最多12人）'});return;}
      const id=Math.random().toString(36).slice(2,10);
      const colors=['#3699ed','#f0645d','#54b879','#b17be7','#e6a642','#35b9b5','#e779ae','#8291a5','#b0a23c','#e28c56','#6b82d8','#5d9a87'];
      player={id,name:String(msg.name||'玩家').slice(0,12),color:colors[room.players.size%colors.length],x:90+room.players.size*35,y:380,vx:0,vy:0,face:1,ready:false,ws};
      current=room;room.players.set(id,player);
      send(ws,{type:'welcome',id,room:code});
      broadcast(room,roomInfo(room));
      return;
    }
    if(!current||!player)return;
    if(msg.type==='state'){
      player.x=Math.max(0,Math.min(5000,Number(msg.x)||0));
      player.y=Math.max(-100,Math.min(1000,Number(msg.y)||0));
      player.face=msg.face===-1?-1:1;
      player.ready=!!msg.ready;
      broadcast(current,{type:'state',id:player.id,x:player.x,y:player.y,face:player.face,ready:player.ready});
    }
    if(msg.type==='event' && ['start','win','reset'].includes(msg.event)){
      broadcast(current,{type:'event',event:msg.event,by:player.name});
    }
  });
  ws.on('close',()=>{
    if(current&&player){current.players.delete(player.id);broadcast(current,roomInfo(current));if(!current.players.size)rooms.delete(current.code);}
  });
});
server.listen(PORT,()=>console.log('Fate Rope Party listening on '+PORT));
