// Instala el paquete real como complemento temporal. No firma ni publica nada.
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { firefox } = require('playwright');
const source = path.resolve(process.argv[2] || '../firefox-package');
const testOCR = process.env.KWSR_SMOKE_OCR === '1';
const html = `<!doctype html><meta charset="utf-8"><style>
#player{width:640px;height:360px;position:relative}video{width:100%;height:100%}
.hive-subtitle-renderer-line{position:absolute;bottom:40px;left:100px;color:white}
</style><div id="player"><video muted autoplay></video><span class="hive-subtitle-renderer-line">Primera frase de prueba.</span></div>
<script>(async()=>{
const results=[];const check=(name,ok)=>{results.push({name,ok});if(!ok)throw Error(name)};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async fn=>{for(let i=0;i<300;i++){if(fn())return;await delay(50)}throw Error('Espera agotada')};
const key=k=>document.dispatchEvent(new KeyboardEvent('keydown',{key:k,altKey:true,shiftKey:true,bubbles:true}));
try{
const v=document.querySelector('video'),c=document.createElement('canvas');c.width=640;c.height=360;
const ctx=c.getContext('2d');setInterval(()=>{ctx.fillStyle='black';ctx.fillRect(0,0,640,360)},100);
v.srcObject=c.captureStream(10);await v.play();await delay(1000);
check('Sin interfaz antes de activar',!document.getElementById('kathware-overlay-root'));
key('k');await wait(()=>document.getElementById('kathware-overlay-root'));
check('Atajo de activación',true);key('o');await delay(100);
check('Panel accesible',document.getElementById('kathware-overlay-panel').style.display!=='none');await delay(1000);document.querySelector('.hive-subtitle-renderer-line').textContent='Primera frase de prueba actualizada.';
await wait(()=>document.getElementById('kwsr-live-region')?.textContent.includes('Primera frase'));
check('Subtítulo DOM en la región de anuncios',true);
v.pause();await delay(100);document.querySelector('span').textContent='Esta frase espera la reproducción.';
await delay(900);check('Pausa detiene lectura',!document.getElementById('kwsr-live-region').textContent.includes('Esta frase'));
await v.play();document.querySelector('.hive-subtitle-renderer-line').textContent='Frase nueva tras reanudar.';await wait(()=>document.getElementById('kwsr-live-region').textContent.includes('Frase nueva'));
check('Reanudar permite leer nuevos subtítulos',true);
if (${testOCR}) {
  document.querySelector('.hive-subtitle-renderer-line').textContent='';
  const graphic=document.createElement('canvas');graphic.width=640;graphic.height=70;
  const paint=graphic.getContext('2d');paint.fillStyle='black';paint.fillRect(0,0,640,70);paint.fillStyle='white';paint.font='bold 34px sans-serif';paint.textAlign='center';paint.fillText('Subtitulo grafico accesible.',320,48);
  const image=document.createElement('img');image.src=graphic.toDataURL();image.alt='';image.style='position:absolute;bottom:30px;left:0;width:640px;height:70px';document.getElementById('player').appendChild(image);
  const source=document.getElementById('kwsr-source');source.value='ocr';source.dispatchEvent(new Event('change',{bubbles:true}));key('o');
  await wait(()=>document.getElementById('kwsr-live-region').textContent.toLowerCase().includes('grafico'));
  check('OCR real de un subtítulo gráfico sobre el video',true);
}
key('k');await delay(100);
check('Desactivar oculta la interfaz',document.getElementById('kathware-overlay-root').style.display==='none');
}catch(e){results.push({name:e.message,ok:false,live:document.getElementById('kwsr-live-region')?.textContent,panel:document.getElementById('kathware-overlay-panel')?.textContent,paused:document.querySelector('video').paused,time:document.querySelector('video').currentTime})}
await fetch('/report',{method:'POST',body:JSON.stringify(results)});
})()</script>`;
let child, timer, logs='';
const server=http.createServer((req,res)=>{
  if(req.url==='/report'){
    let body='';req.on('data',x=>body+=x);req.on('end',()=>{
      res.end('ok');const results=JSON.parse(body);console.log(JSON.stringify({browser:'Firefox',results},null,2));
      finish(results.every(x=>x.ok)?0:1);
    });
  }else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)}
});
function finish(code){clearTimeout(timer);try{process.kill(-child.pid,'SIGTERM')}catch{}server.close();process.exitCode=code;setTimeout(()=>process.exit(code),500).unref()}
server.listen(0,'127.0.0.1',()=>{
  child=spawn('web-ext',['run','--source-dir',source,'--firefox',firefox.executablePath(),'--no-reload','--no-input','--arg=-headless','--pref=media.autoplay.default=0','--start-url','http://127.0.0.1:'+server.address().port],{detached:true,stdio:['ignore','pipe','pipe']});
  for(const stream of [child.stdout,child.stderr])stream.on('data',x=>logs+=x);
  child.on('error',e=>{console.error(e.message);finish(1)});
  timer=setTimeout(()=>{console.error('Firefox smoke timeout',logs);finish(1)},45000);
});
