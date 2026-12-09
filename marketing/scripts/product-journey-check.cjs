const {chromium,webkit,expect}=require('../../web/node_modules/@playwright/test');
const AxeBuilder=require('../../web/node_modules/@axe-core/playwright').default;
const fs=require('fs');
const marketing=process.env.MARKETING_TEST_URL||'http://127.0.0.1:4327';
const accounts=process.env.ACCOUNT_TEST_URL;
const proof=process.env.PROOF_DIR;
(async()=>{const b=await (process.env.BROWSER==='webkit'?webkit:chromium).launch();try{
const c=await b.newContext({reducedMotion:'reduce'}),p=await c.newPage(), errors=[];p.on('pageerror',e=>errors.push(e.message));if(proof)fs.mkdirSync(proof,{recursive:true});
for(const width of [375,768,1280]){await p.setViewportSize({width,height:900});for(const route of ['/product-tour','/compatibility','/download','/pricing','/your-data']){
await p.goto(marketing+route);await expect(p.locator('h1')).toHaveCount(1);if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(route+' overflow '+width);
const a=await new AxeBuilder({page:p}).analyze();const issues=a.violations.filter(v=>['critical','serious'].includes(v.impact));if(issues.length)throw Error(route+': '+issues.map(v=>v.id));
if(route==='/product-tour'){await expect(p.locator('[data-tour-panel]:visible')).toHaveCount(1);await p.locator('[data-tour-next]').click();await expect(p.locator('[data-tour-panel="review"]')).toBeVisible();await p.locator('[data-tour-next]').click();await expect(p.locator('[data-tour-panel="plan"]')).toBeVisible();await expect(p.locator('[data-tour-status]')).toContainText('353,100');await p.locator('[data-tour-step="record"]').focus();await p.keyboard.press('Enter');await expect(p.locator('[data-tour-panel="record"]')).toBeVisible();}
if(proof&&(width===375||width===1280))await p.screenshot({path:`${proof}/${route.slice(1)}-${width}.png`,fullPage:true});
}console.log(width+'px product tour, compatibility, downloads, plans, trust and accessibility passed');}
const nojs=await b.newContext({javaScriptEnabled:false});const np=await nojs.newPage();await np.goto(marketing+'/product-tour');await expect(np.locator('[data-tour-panel]:visible')).toHaveCount(3);await expect(np.locator('.tour-controls')).toBeHidden();await nojs.close();
// Decode generated artwork, rather than checking only that an SVG exists.
await p.goto(marketing+'/download');const data=await p.locator('.download-qr svg').evaluate(async svg=>{const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(new XMLSerializer().serializeToString(svg));await img.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=500;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,500,500);return Array.from(ctx.getImageData(0,0,500,500).data)});const jsqr=require('../../web/node_modules/jsqr');const qr=jsqr(new Uint8ClampedArray(data),500,500);if(qr?.data!=='https://www.oneledger.me/download')throw Error('Wrong QR destination');
if(await p.locator('script[src*="insights"]').count())throw Error('Analytics enabled without release flag');if(errors.length)throw Error(errors.join('\n'));console.log('Keyboard, no-JS fallback, real QR decode, analytics-off and clean browser runtime passed');
await c.close();
// Public account UI: local dummy auth only. Never submit a real registration.
if(accounts){const ac=await b.newContext({reducedMotion:'reduce'}),ap=await ac.newPage();const ae=[];ap.on('pageerror',e=>ae.push(e.message));
for(const width of [375,1280]){await ap.setViewportSize({width,height:900});for(const route of ['/signup','/login','/verify-email','/auth/confirm','/auth/reset-password','/auth/reset-password/confirm']){const r=await ap.goto(accounts+route);if(r.status()!==200)throw Error('account '+route+' '+r.status());await expect(ap.locator('h1')).toHaveCount(1);if(await ap.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('account overflow '+route);const a=await new AxeBuilder({page:ap}).analyze();const issues=a.violations.filter(v=>['critical','serious'].includes(v.impact));if(issues.length)throw Error('account '+route+': '+JSON.stringify(issues.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));if(proof)await ap.screenshot({path:`${proof}/account-${route.replaceAll('/','-')}-${width}.png`,fullPage:true});}console.log(width+'px account sign-in/signup, verification, confirmation and password recovery accessibility passed');}
await ap.goto(accounts+'/signup');await ap.getByLabel('Email',{exact:true}).fill('invalid');await ap.getByRole('button',{name:'Create account',exact:true}).click();await expect(ap.getByLabel('Email',{exact:true})).toBeFocused();if(ae.length)throw Error(ae.join('\n'));console.log('Account validation and clean browser runtime passed');await ac.close();}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
