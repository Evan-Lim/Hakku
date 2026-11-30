const fs=require('fs');
const root=process.argv[2], dir=process.argv[3];
const {transform}=require(root+'/node_modules/sucrase');
require.extensions['.css']=()=>{};
for (const ext of ['.jsx','.js']) { const old=require.extensions[ext]; require.extensions[ext]=function(m,f){ if(f.startsWith(dir)){ const c=transform(fs.readFileSync(f,'utf8'),{transforms:['jsx','imports'],production:true}).code; return m._compile(c,f);} return old(m,f);};}
const React=require(require.resolve('react',{paths:[root]}));
const {renderToStaticMarkup}=require(require.resolve('react-dom/server',{paths:[root]}));
const {HakkuLogic}=require(dir+'/hakkuLogic.js'); const {renderHakku}=require(dir+'/HakkuTemplate.jsx');
let errs=[]; console.error=(...a)=>errs.push(a.join(' ').slice(0,200));
const inst=new HakkuLogic({});
inst.setState=function(u){ const nu=typeof u==='function'?u(this.state):u; this.state=Object.assign({},this.state,nu); };
const txt=()=>renderToStaticMarkup(renderHakku(inst.renderVals())).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
const cases=[['worker',{0:0,1:0}],['worker',{0:0,1:1}],['rider',{}],['rider',{0:2,1:0}],['freelancer',{0:0,1:0}],['freelancer',{0:0,1:1}],['sme',{}],['parttime',{}]];
for (const [p,ans] of cases){ inst.state=Object.assign({},inst.state,{persona:p,ans,screen:'result',lang:'en'}); const d=inst.data();
  const t=txt(); const i=t.indexOf(d.resultLabel);
  console.log(`\n== ${p} ${JSON.stringify(ans)} amount=${d.amountText}\n  `+t.slice(i,i+900));
}
// screens x personas x lang render without errors
for (const lang of ['en','ms']) for (const p of ['worker','rider','freelancer','sme','parttime']) for (const sc of ['welcome','dash','who','upload','reading','confirm','q','calc','result','action','report','done','agent']) for (const ans of [{},{0:2,1:1}]) {
  try{ inst.state=Object.assign({},inst.state,{persona:p,ans,screen:sc,lang}); txt(); }catch(e){ console.log('ERR',lang,p,sc,e.message.slice(0,150)); } }
// editable draft + case switch reset
inst.state=Object.assign({},inst.state,{persona:'rider',screen:'action',tone:'friendly',lang:'en',channel:'email',emailTo:'support@grab.com',ans:{}});
let v=inst.renderVals(); v.editDraft({target:{value:'EDITED TEXT'}}); v=inst.renderVals();
console.log('\nedited draft used by gmail link:', v.gmailHref.includes('EDITED'), '| textarea shows edit:', txt().includes('EDITED TEXT'));
inst.go=HakkuLogic.prototype.go.bind(inst); inst.timers=[]; inst.clear=()=>{}; inst.stopVoice=()=>{}; inst.countUp=()=>{};
global.window={scrollTo(){}};
inst.go('upload',{persona:'freelancer'}); v=inst.renderVals();
console.log('after switch to freelancer: emailTo=', JSON.stringify(inst.state.emailTo), 'edited draft gone:', !v.draft.includes('EDITED'), 'ans=',JSON.stringify(inst.state.ans));
console.log('react errors:', errs.length, [...new Set(errs)].slice(0,5));
