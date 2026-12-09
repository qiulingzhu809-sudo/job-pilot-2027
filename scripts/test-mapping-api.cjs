const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), ts=require('typescript');
let requestBody, output={mappings:[{fieldId:'f0',sourcePath:'personal.name',reason:'称呼对应姓名'}]};
const moduleObject={exports:{}};
const code=ts.transpileModule(fs.readFileSync('app/api/application-mapping/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(code,{module:moduleObject,exports:moduleObject.exports,URL,AbortSignal,Set,require:name=>name==='cloudflare:workers'?{env:{MAPPING_MODEL_KEY:'test-key',MAPPING_MODEL_URL:'http://localhost/model',MAPPING_MODEL_NAME:'test-model'}}:{NextResponse:{json:(body,options)=>({body,status:options?.status||200})}},fetch:async(url,init)=>{requestBody=JSON.parse(init.body);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(output)}}],usage:{total_tokens:123}})}}});
const POST=moduleObject.exports.POST;
const input={fields:[{id:'f0',label:'称呼',section:'个人信息',type:'text',options:[]}],sources:[{path:'personal.name',label:'姓名',preview:'private-secret-value'}],profile:{private:'never-forward'}};
const req={url:'http://localhost/api/application-mapping',headers:{get:()=>null},text:async()=>JSON.stringify(input)};
(async()=>{
  let response=await POST(req);assert.equal(response.status,200);assert.equal(response.body.usage.total_tokens,123);
  assert.ok(!JSON.stringify(requestBody).includes('private-secret-value'));assert.ok(!JSON.stringify(requestBody).includes('never-forward'));
  output={mappings:[{fieldId:'wrong',sourcePath:'personal.name'}]};response=await POST(req);assert.equal(response.status,422);
  output={mappings:[{fieldId:'f0',sourcePath:'personal.name'},{fieldId:'f0',sourcePath:'personal.name'}]};response=await POST(req);assert.equal(response.status,422);
  console.log('PASS: mocked model response, reference validation, minimal payload excludes personal values, usage reporting');
})().catch(e=>{console.error(e);process.exitCode=1});
