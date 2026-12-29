const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PIN=process.env.OWNER_PIN||String(crypto.randomInt(10000000,100000000)),PORT=process.env.PORT||3000;
const DB=path.join(process.env.DATA_DIR||__dirname,'data.json'),PUB=path.join(__dirname,'public');
let list=[];if(fs.existsSync(DB))list=JSON.parse(fs.readFileSync(DB,'utf8'));
const save=()=>{fs.writeFileSync(DB+'.tmp',JSON.stringify(list));fs.renameSync(DB+'.tmp',DB)};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg'};
const send=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
const text=(v,n=200)=>String(v??'').trim().slice(0,n);
const fails={},hits={};
function limited(map,key,max){const now=Date.now();map[key]=(map[key]||[]).filter(t=>now-t<600000);return map[key].length>=max}
function body(req){return new Promise((ok,no)=>{let s='';req.on('data',c=>{s+=c;if(s.length>20000){no(Error('Request too large'));req.destroy()}});req.on('end',()=>{try{ok(JSON.parse(s||'{}')||{})}catch{no(Error('Invalid data'))}})})}
function build(type,b){
  const e={type,customerName:text(b.customerName,60),phone:text(b.phone,20),notes:text(b.notes)};
  if(!e.customerName||e.phone.replace(/\D/g,'').length<10)throw Error('Name and 10-digit mobile number required');
  if(type==='order'){
    if(!Array.isArray(b.items)||!b.items.length||b.items.length>60)throw Error('Cart is empty');
    e.items=b.items.map(i=>({name:text(i&&i.name,60),price:Number(i&&i.price),qty:Number(i&&i.qty)}));
    if(e.items.some(i=>!i.name||!(i.price>0&&i.price<10000)||!(Number.isInteger(i.qty)&&i.qty>0&&i.qty<100)))throw Error('Invalid item');
    e.total=e.items.reduce((s,i)=>s+i.price*i.qty,0);e.address=text(b.address,100);e.paymentMethod=text(b.paymentMethod,30);
  }else{
    for(const k of ['platform','game','date','startTime'])if(!(e[k]=text(b[k],60)))throw Error('Missing '+k);
    e.duration=Number(b.duration);e.players=Number(b.players);
    if(!(e.duration>=1&&e.duration<=5&&e.players>=1&&e.players<=4))throw Error('Invalid duration or players');
    e.total=100*e.duration*e.players; // Rs 100 per player per hour
  }
  return e;
}
// Optional phone alert when the owner app is closed (ntfy app)
function push(e){if(process.env.NTFY_TOPIC&&global.fetch)fetch('https://ntfy.sh/'+process.env.NTFY_TOPIC,{method:'POST',body:(e.type==='order'?'New food order ':'New gaming booking ')+e.id}).catch(()=>{})}
http.createServer(async(req,res)=>{
  try{
    const url=req.url.split('?')[0],ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();
    if(req.method==='POST'&&(url==='/api/orders'||url==='/api/bookings')){
      if(limited(hits,ip,30))return send(res,429,{error:'Too many requests, try later'});
      const type=url==='/api/orders'?'order':'booking',e=build(type,await body(req));
      e.id=(type==='order'?'AH-':'PC-')+crypto.randomBytes(3).toString('hex').toUpperCase();e.created=Date.now();e.status='new';
      list.push(e);save();hits[ip].push(Date.now());push(e);return send(res,201,{id:e.id});
    }
    if(url==='/api/owner'){
      if(limited(fails,ip,10))return send(res,429,{error:'Too many wrong PINs. Wait 10 minutes.'});
      if(req.headers['x-pin']!==PIN){fails[ip].push(Date.now());return send(res,401,{error:'Wrong PIN'})}
      if(req.method==='GET')return send(res,200,list.slice(-200).reverse());
      const b=await body(req),e=list.find(x=>x.id===b.id);
      if(!e||!['accepted','done','rejected'].includes(b.status))return send(res,400,{error:'Invalid update'});
      e.status=b.status;save();return send(res,200,{ok:true});
    }
    const name=url==='/'?'index.html':url==='/owner'?'owner.html':url.slice(1);
    if(req.method!=='GET'||!/^(images\/)?[\w-]+\.(html|js|json|png|jpg)$/.test(name))return send(res,404,{error:'Not found'});
    fs.readFile(path.join(PUB,name),(err,data)=>{if(err)return send(res,404,{error:'Not found'});res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache'});res.end(data)});
  }catch(err){send(res,400,{error:err.message})}
}).listen(PORT,()=>console.log('Website: http://localhost:'+PORT+'\nOwner app: http://localhost:'+PORT+'/owner\n'+(process.env.OWNER_PIN?'PIN: from OWNER_PIN':'Temporary PIN: '+PIN)));
