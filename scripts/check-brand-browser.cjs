// Public, local-only visual QA. Start web:3418, console:3111 and marketing:4322 first.
const fs=require('fs');
const path=require('path');
const root=path.resolve(__dirname,'..');
const webRequire=require('module').createRequire(root+'/web/package.json');
const {chromium}=webRequire('playwright');
const AxeBuilder=webRequire('@axe-core/playwright').default;
const out=root+'/docs/brand-colour-evidence';
(async()=>{
 const browser=await chromium.launch({headless:true});
 const results=[];
 for (const width of [375,390,430,768,1280]) {
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  await context.addCookies([{name:'oneledger_splash_off',value:'1',domain:'127.0.0.1',path:'/'}]);
  const page=await context.newPage();
  // Never load any authenticated remote data or analytics.
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  for(const [name,url] of [['customer-login','http://127.0.0.1:3418/login'],['console-light','http://127.0.0.1:3111/login'],['console-dark','http://127.0.0.1:3111/login'],['marketing-pricing','http://127.0.0.1:4322/pricing']]){
   await page.emulateMedia({colorScheme:name==='console-dark'?'dark':'light',reducedMotion:'reduce'});
   await page.goto(url,{waitUntil:'networkidle'});
   await page.getByRole('heading').first().waitFor();
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   const axe=await new AxeBuilder({page}).analyze();
   const serious=axe.violations.filter(x=>['serious','critical'].includes(x.impact)).map(x=>({id:x.id,nodes:x.nodes.map(n=>n.target)}));
   results.push({name,width,overflow,serious});
   if([390,1280].includes(width))await page.screenshot({path:`${out}/${name}-${width}-after.png`,fullPage:true});
   if(name==='customer-login'&&[390,1280].includes(width)){
    // Same DOM and approved art, replay only the original colour variables.
    await page.addStyleTag({content:':root{--background:#f6f6f7;--surface:#fff;--border-subtle:#e8e8ea;--border-strong:#d4d4d8;--text-primary:#18181b;--text-secondary:#52525b;--text-muted:#6b6b73;--accent:#33509e;--accent-pressed:#263c76}'});
    await page.screenshot({path:`${out}/${name}-${width}-baseline-replay.png`,fullPage:true});
   }
  }
  await context.close();
 }
 fs.writeFileSync(out+'/browser-results.json',JSON.stringify(results,null,2)+'\n');
 if(results.some(r=>r.overflow||r.serious.length))process.exitCode=1;
 const specimen=await browser.newPage({viewport:{width:1280,height:1100}});
 await specimen.setContent(fs.readFileSync(out+'/palette-comparison.html','utf8'));
 await specimen.screenshot({path:out+'/palette-comparison.png',fullPage:true});
 console.log(JSON.stringify(results));await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1});
