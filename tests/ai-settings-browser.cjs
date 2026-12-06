const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launch}=require('./helpers/browser.cjs');
let browser;
before(async()=>{browser=await launch()});after(async()=>{await browser?.close()});
async function fixture(t,file){
  const page=await browser.newPage();t.after(()=>page.close());
  await page.addInitScript(()=>{
    window.testStores={local:{kwsRecognition:{provider:'gemini',model:'Gemini',top:65,bottom:100}},session:{}};
    const area=name=>({get(keys,callback){const data=structuredClone(testStores[name]);if(callback){callback(data);return}return Promise.resolve(data)},
      async set(value){Object.assign(testStores[name],structuredClone(value))},async remove(key){delete testStores[name][key]}});
    Object.defineProperty(window,'chrome',{configurable:true,value:{storage:{local:area('local'),session:area('session')}}});
    window.apiRequests=[];window.apiStatus=200;
    window.fetch=async(url,options={})=>{
      apiRequests.push({url,method:options.method||'GET'});
      return{ok:apiStatus===200,status:apiStatus,json:async()=>apiStatus!==200?
        {error:{status:'INVALID_ARGUMENT',message:'Unsupported parameter in valid-test-key request'}}:
        {models:[{name:'models/gemini-3.5-flash-lite',supportedGenerationMethods:['generateContent']},
          {name:'models/gemini-3.8-flash',supportedGenerationMethods:['generateContent']},
          {name:'models/gemini-3.8-flash-tts',supportedGenerationMethods:['generateContent']}]}};
    };
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);return page;
}
test('extension setup accepts provider and key without a typed model identifier',async t=>{
  const page=await fixture(t,'Extension/recognition/settings.html');
  assert.equal(await page.locator('input#model').count(),0);
  assert.equal(await page.locator('#model').inputValue(),'auto');
  assert.equal(await page.locator('#model').isVisible(),false);
  assert.equal(await page.locator('#manual-region').isVisible(),false);
  await page.fill('#key','valid-test-key');await page.click('#check');
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Conexión comprobada'));
  assert.equal(await page.locator('#model option').count(),3);
  await page.check('#consent');await page.getByRole('button',{name:'Guardar configuración',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Configuración guardada'));
  const saved=await page.evaluate(()=>({model:testStores.local.kwsRecognition.model,region:testStores.local.kwsRecognition.regionMode,key:testStores.session.kwsRecognitionKeys.gemini}));
  assert.deepEqual(saved,{model:'auto',region:'auto',key:'valid-test-key'});
  await page.getByText('Opciones avanzadas de IA',{exact:true}).click();
  await page.selectOption('#model','gemini-3.8-flash');await page.getByRole('button',{name:'Guardar configuración',exact:true}).click();
  await page.waitForFunction(()=>testStores.local.kwsRecognition.model==='gemini-3.8-flash');
  assert.equal(await page.evaluate(()=>testStores.session.kwsRecognitionKeys.gemini),'valid-test-key');
});
test('a 400 shows the rejected request detail without blaming quota or leaking the key',async t=>{
  const page=await fixture(t,'Extension/recognition/settings.html');
  await page.evaluate(()=>{window.apiStatus=400});await page.fill('#key','valid-test-key');await page.click('#check');
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('HTTP 400'));
  const message=await page.locator('#status').textContent();assert.match(message,/parámetros/);assert.match(message,/Unsupported parameter/);assert.ok(!message.includes('valid-test-key'));
});
test('standalone Player uses automatic detection and an advanced model selector',async t=>{
  const page=await fixture(t,'web/kathware-player-local.html');
  await page.selectOption('#kwp-source','ai');
  assert.equal(await page.locator('#kwp-model').inputValue(),'auto');
  assert.equal(await page.locator('#kwp-model').isVisible(),false);
  assert.equal(await page.locator('#kwp-manual-region').isVisible(),false);
  await page.fill('#kwp-key','valid-test-key');await page.click('#kwp-check');
  await page.waitForFunction(()=>document.getElementById('estadoPlayer').textContent.includes('Conexión comprobada'));
  await page.getByText('Opciones avanzadas de IA',{exact:true}).click();await page.selectOption('#kwp-model','gemini-3.8-flash');
  assert.equal(await page.locator('#kwp-key').inputValue(),'valid-test-key');
  await page.getByText('Opciones avanzadas de detección',{exact:true}).click();
  await page.selectOption('#kwp-region','manual');assert.equal(await page.locator('#kwp-manual-region').isVisible(),true);
  await page.selectOption('#kwp-region','auto');assert.equal(await page.locator('#kwp-manual-region').isVisible(),false);
});
