// Serialized into the extension's isolated world. Keep helpers inside this function.
export async function runForm(profile,options,schema){
  const engineBuild='deli-core-20261209c';
  if(options.mode==='version')return {engineBuild};
  const initialUrl=location.href;
  // Isolated-world memory is scoped to this extension and this document. A reload
  // intentionally loses ownership rather than guessing which existing values are ours.
  const owned=globalThis.__jobPilotOwnedFieldsV1 instanceof WeakMap?globalThis.__jobPilotOwnedFieldsV1:new WeakMap();
  globalThis.__jobPilotOwnedFieldsV1=owned;
  const report=[];const plans=[];const assigned=new Set();const touched=new Set();
  const norm=s=>String(s||'').replace(/[＊*：:]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const visible=el=>!!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&el.getAttribute('aria-hidden')!=='true';
  const sensitive=/验证码|密码|证件|身份证|护照|紧急联系|详细地址|同意|授权|password|verification code/i;
  const selector='input,textarea,select,[role="combobox"],[role="radiogroup"]';
  const fields=Array.from(document.querySelectorAll(selector)).filter(el=>visible(el)&&!['hidden','submit','button','file','checkbox'].includes(el.type)&&!el.closest('[data-job-pilot-overlay]')).filter(el=>!el.parentElement?.closest('[role="combobox"],[role="radiogroup"]'));
  if(fields.length>300)return {url:initialUrl,title:document.title,blocked:'可见字段超过 300 个，请先切换到具体申请表或展开单个经历区块。',fields:[]};
  const label=el=>{
    const own=el.getAttribute('aria-label');if(own)return own.trim();
    const ids=(el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(id=>el.getRootNode().getElementById?.(id)?.textContent||'').join(' ').trim();if(ids)return ids;
    // Moka's wrapping LABEL contains the selected value, not the field title.
    const moka=el.closest('[class^="apply-field-"]');
    const mokaTitle=moka?.querySelector('[class^="title-"]');
    if(mokaTitle)return mokaTitle.textContent.trim();
    const labels=Array.from(el.labels||[]).map(l=>{const copy=l.cloneNode(true);copy.querySelectorAll(selector+',button').forEach(c=>c.remove());return copy.textContent.trim();}).filter(Boolean);if(labels.length)return labels.join(' ');
    const box=el.closest('[class^="apply-field-"],.atsx-form-item,.ant-form-item,.el-form-item,.form-item,.form-group');
    const title=box?.querySelector('[class^="title-"],.atsx-form-item-label,.ant-form-item-label,.el-form-item__label,[class^="form-item__text"],label');
    return (title?.textContent||el.getAttribute('placeholder')||'').trim();
  };
  const value=el=>{
    if(el.getAttribute('role')==='radiogroup'){const current=el.querySelector('[role="radio"][aria-checked="true"],input[type="radio"]:checked');return current?(current.getAttribute('aria-label')||current.closest('label')?.textContent||current.value||current.textContent).trim():'';}
    if(el.tagName==='SELECT')return el.selectedOptions[0]?.textContent?.trim()||'';
    const root=el.closest('.ant-select,.el-select,[class*="sd-Select"]');
    const selected=root?.querySelector('.ant-select-selection-item,.el-select__selected-item,[class*="sd-Input-display-value"]');
    if(selected)return selected.textContent.trim();
    return (el.getAttribute('aria-valuetext')||('value'in el?el.value:el.textContent)||'').trim();
  };
  const empty=el=>{const v=value(el);if(el.tagName==='SELECT')return !el.value||['请选择','选择','Please select','--请选择--'].includes(v);return !v||['请选择','Please select'].includes(v);};
  const add=(path,name,status,reason,el)=>{report.push({path,label:String(name).slice(0,150),status,reason});if(el)assigned.add(el);};
  if(!/^https?:$/.test(location.protocol))return {url:initialUrl,title:document.title,blocked:'请打开招聘网站的申请表。',fields:[]};
  if(/job-radar|秋招雷达/i.test(document.title)&&document.getElementById('profile'))return {url:initialUrl,title:document.title,blocked:'当前是雷达资料库，请先打开招聘申请表。',fields:[]};
  const login=fields.some(el=>el.type==='password')||(/(?:\/|#)login(?:[/?#]|$)/i.test(location.href));
  if(login)return {url:initialUrl,title:document.title,blocked:'当前是登录或密码页面，请先完成登录并进入申请表。',fields:[]};
  const sections=[];
  for(const root of document.querySelectorAll('section,fieldset,[role="region"],[class^="apply-block-"],.createFormSection,.form_part_container')){
    if(!visible(root))continue;
    const heading=root.querySelector('legend,h2,h3,[class^="blockTitle-"],.createFormSection-title,[class^="dl_menutit"]');
    const headingCopy=heading?.cloneNode(true);
    headingCopy?.querySelectorAll('button,[role="button"]').forEach(n=>n.remove());
    const title=norm(headingCopy?.textContent);
    for(const [kind,rule] of Object.entries(schema.recordGroups))if(rule.titles.some(t=>norm(t)===title))sections.push({root,kind,rule});
  }
  const roots=sections.filter(s=>!sections.some(other=>other!==s&&s.kind===other.kind&&s.root.contains(other.root)));
  const match=(scope,aliases)=>fields.filter(el=>scope.contains(el)&&!sensitive.test(label(el))&&aliases.some(a=>norm(a)===norm(label(el))));
  // Adding rows changes DOM identity. Re-discover the whole form once afterwards.
  // Restrict automatic row creation to the observed Moka block/title structure.
  if(options.mode==='fill'&&!options.expandedRecords){
    let added=0;
    const blockSubmit=event=>{event.preventDefault();event.stopImmediatePropagation();};
    document.addEventListener('submit',blockSubmit,true);
    try{
      for(const section of roots){
        const {root,kind,rule}=section;
        const needed=profile[kind]?.length||0;
        if(needed<2||needed>30||roots.filter(s=>s.kind===kind).length!==1||!root.matches('[class^="apply-block-"]'))continue;
        const title=root.querySelector('[class^="blockTitle-"]');
        const buttons=Array.from(title?.querySelectorAll('button')||[]).filter(b=>visible(b)&&!b.disabled&&b.type==='button'&&norm(b.textContent).replace(/[^\u4e00-\u9fff]/g,'')==='添加');
        if(buttons.length!==1)continue;
        const slots=()=>Array.from(root.querySelectorAll('[class^="apply-fields"]')).filter(slot=>visible(slot)&&Array.from(slot.querySelectorAll(selector)).filter(el=>visible(el)&&rule.fields[rule.identity].some(a=>norm(a)===norm(label(el)))).length===1);
        if(!slots().length)continue;
        for(let attempt=0;attempt<needed;attempt++){
          const before=slots().length;if(before>=needed||location.href!==initialUrl||!root.isConnected)break;
          buttons[0].click();const end=Date.now()+1200;
          while(slots().length===before&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,60));
          if(slots().length!==before+1)break;
          added++;
        }
      }
    }finally{document.removeEventListener('submit',blockSubmit,true);}
    if(added){const result=await runForm(profile,{...options,expandedRecords:true},schema);return {...result,addedRecordSlots:added};}
  }
  function splitDate(scope,path,name,source,excluded){
    const key=path.split('.').at(-1);
    const titles={graduationDate:['毕业时间','就读时间'],enrollmentDate:['就读时间'],startDate:['起止时间'],endDate:['起止时间'],date:['获奖时间']};
    if(!titles[key])return false;
    const boxes=Array.from(scope.querySelectorAll('[class^="apply-field-"]')).filter(b=>visible(b)&&(!excluded||!roots.some(s=>s.root.contains(b)))&&titles[key].includes(norm(b.querySelector('[class^="title-"]')?.textContent)));
    if(boxes.length!==1)return false;
    const parts=fields.filter(el=>boxes[0].contains(el)&&['年','月'].includes(el.getAttribute('placeholder')));
    const range=parts.length===4;
    if(!(parts.length===2||range)||parts.some((el,i)=>el.getAttribute('placeholder')!==(i%2?'月':'年')))return false;
    const offset=range&&['graduationDate','endDate'].includes(key)?2:0;
    const pair=parts.slice(offset,offset+2);
    if(!source){for(const el of pair)assigned.add(el);add(path,name,'source_missing','资料库中未提供');return true;}
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(source)){for(const el of pair)assigned.add(el);add(path,name,'invalid_source','年月需要 YYYY-MM 格式，不补造日期');return true;}
    const [year,month]=source.split('-');
    pair.forEach((el,i)=>{if(!assigned.has(el)){assigned.add(el);plans.push({el,path:path+(i?'.month':'.year'),label:name+(i?' · 月':' · 年'),source:i?String(Number(month)):year});}});
    return true;
  }
  function plan(scope,path,name,aliases,source,excluded=false){
    if(splitDate(scope,path,name,source,excluded))return;
    let found=match(scope,aliases).filter(el=>!excluded||!roots.some(s=>s.root.contains(el)));
    if(path==='contact.phone'&&found.length>1){
      const number=found.filter(el=>el.closest('[class^="number-"]')&&el.closest('[class^="apply-field-"]'));
      const code=found.filter(el=>el.closest('[class^="code-"]'));
      if(number.length===1&&code.length===found.length-1)found=number;
    }
    if(found.length!==1){if(source)add(path,name,found.length?'ambiguous':'not_found',found.length?'多个字段名称相同，未写入':'当前页未找到唯一字段');return;}
    const el=found[0];if(assigned.has(el))return;assigned.add(el);touched.add(path);
    if(!source){add(path,name,'source_missing',owned.has(el)&&!empty(el)?'新资料未提供此项，保留页面旧值；如需清空请人工确认':'资料库中未提供',el);return;}
    plans.push({el,path,label:name,source:String(source)});
  }
  for(const [path,name,aliases] of schema.scalarFields){const [section,key]=path.split('.');if(section==='education'&&roots.some(s=>s.kind==='educations')&&!match(document.documentElement,aliases).some(el=>!roots.some(s=>s.root.contains(el))))continue;plan(document.documentElement,path,name,aliases,profile[section]?.[key],true);}
  for(const [kind,rule] of Object.entries(schema.recordGroups)){
    const rows=profile[kind]||[];if(!rows.length)continue;
    const candidates=roots.filter(s=>s.kind===kind);
    if(!candidates.length){add(kind,rule.titles[0],'section_absent',`当前页未发现此经历栏目，资料中 ${rows.length} 段未写入；如栏目折叠请展开后重新识别`);continue;}
    if(candidates.length!==1){for(const [index,row] of rows.entries())for(const [key,v] of Object.entries(row))if(v)add(`${kind}.${index}.${key}`,`${rule.titles[0]} ${index+1} · ${rule.fields[key]?.[0]||key}`,'ambiguous','未找到唯一经历区块');continue;}
    const root=candidates[0].root;
    let slots=Array.from(root.querySelectorAll('[data-record],fieldset,[class^="apply-fields"],.resumeEditForm-item,[role="group"]')).filter(visible).filter(slot=>match(slot,rule.fields[rule.identity]).length===1);
    slots=slots.filter(slot=>!slots.some(other=>other!==slot&&slot.contains(other)));
    if(!slots.length&&match(root,rule.fields[rule.identity]).length===1)slots.push(root);
    const bindings=new Map();const used=new Set();const blanks=[];
    for(const slot of slots){
      const identity=match(slot,rule.fields[rule.identity]);if(identity.length!==1)continue;
      const existing=value(identity[0]);
      if(!existing){
        if(fields.filter(el=>slot.contains(el)).every(empty)){blanks.push(slot);continue;}
        // A failed school search can leave a qualification/major already filled.
        // Resume only when every available identifying hint agrees with one row.
        const hints=['educationLevel','major','role'].filter(key=>rule.fields[key]).map(key=>({key,els:match(slot,rule.fields[key])})).filter(h=>h.els.length===1&&!empty(h.els[0]));
        const choices=hints.length?rows.map((row,index)=>({row,index})).filter(x=>hints.every(h=>x.row[h.key]===value(h.els[0]))):[];
        if(choices.length===1&&!used.has(choices[0].index)){bindings.set(choices[0].index,slot);used.add(choices[0].index);}
        continue;
      }
      let choices=rows.map((row,index)=>({row,index})).filter(x=>x.row[rule.identity]===existing);
      for(const key of ['educationLevel','major','role','startDate','enrollmentDate'])if(choices.length>1&&rule.fields[key]){const hint=match(slot,rule.fields[key]);if(hint.length===1&&value(hint[0]))choices=choices.filter(x=>x.row[key]===value(hint[0]));}
      if(choices.length===1&&!used.has(choices[0].index)){bindings.set(choices[0].index,slot);used.add(choices[0].index);}
    }
    for(let i=0;i<rows.length;i++)if(!used.has(i)&&blanks.length){bindings.set(i,blanks.shift());used.add(i);}
    for(const [index,row] of rows.entries()){
      if(!bindings.has(index)){
        const noSpace=slots.length>0&&bindings.size===slots.length;
        add(`${kind}.${index}`,`${rule.titles[0]} ${index+1}`,noSpace?'missing_slot':'ambiguous',noSpace?`网站现有 ${slots.length} 条、资料有 ${rows.length} 段，请在此栏目点击“添加”后重新识别`:'已有条目内容无法与资料安全对应，请核对学校、公司或奖项名称；未改写现有内容');
        continue;
      }
      for(const [key,aliases] of Object.entries(rule.fields)){
      const path=`${kind}.${index}.${key}`;const name=`${rule.titles[0]} ${index+1} · ${aliases[0]}`;
      plan(bindings.get(index),path,name,aliases,row[key]);
      }
    }
  }
  const extra=fields.filter(el=>!assigned.has(el)&&!['radio','password'].includes(el.type)).slice(0,300);
  for(const [index,el] of extra.entries()){
    const name=label(el);const required=el.required||el.getAttribute('aria-required')==='true';
    add('',name||`未标注${required?'必填':''}字段 ${index+1}`,sensitive.test(name)?'manual':'unmapped',sensitive.test(name)?'需要你亲自填写或确认':name?'尚未建立确定对应关系':'缺少字段标签，需要人工确认，未自动填写',el);
  }
  let overlay;
  let blockedSubmits=0;
  const preventSubmit=event=>{blockedSubmits++;event.preventDefault();event.stopImmediatePropagation();};
  const guardedClick=el=>{
    if((el.tagName==='BUTTON'&&el.type==='submit')||(el.tagName==='INPUT'&&['submit','image'].includes(el.type)))throw Error('submit-control');
    // Sugar Design selects school suggestions on mouse-down. HTMLElement.click
    // alone never delivers that event, even when the correct option was found.
    if(el.closest('[class*="sd-Dropdown-container-"],[class*="sd-Select-menu-"],[class*="sd-Menu-container-"]')){
      if(typeof PointerEvent==='function')el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'mouse',button:0,buttons:1}));
      el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0,buttons:1}));
      if(!el.isConnected)return;
      if(typeof PointerEvent==='function')el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'mouse',button:0}));
      el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}));
    }
    if(el.isConnected)el.click();
  };
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const setNative=(el,text)=>{const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;if(!setter)throw Error('没有原生值写入接口');setter.call(el,text);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
  if(options.mode==='fill')document.addEventListener('submit',preventSubmit,true);
  try{
    for(const p of plans){
      const {el,path,source}=p;const name=p.label;
      if(location.href!==initialUrl){add(path,name,'stale','页面已经跳转，已停止');continue;}
      if(!el.isConnected||!visible(el)){add(path,name,'unsupported','字段已消失或不可见');continue;}
      if(value(el)===source||(el.tagName==='SELECT'&&el.value===source)){add(path,name,'same','已有内容相同');continue;}
      if(el.disabled){add(path,name,'unsupported','字段不可编辑，当前值与资料不一致');continue;}
      const previous=owned.get(el);
      const sameBinding=previous?.url===initialUrl&&previous.path===path&&previous.label===norm(label(el));
      const canUpdate=sameBinding&&previous.value===value(el);
      if(sameBinding&&previous.value!==value(el)){add(path,name,options.mode==='check'?'mismatch':'preserved','此字段已被手动修改或网站联动改变，保留当前内容');continue;}
      if(!empty(el)&&!canUpdate){add(path,name,options.mode==='check'?'mismatch':'preserved','网站已有内容与资料库不同，未修改，请自行核对');continue;}
      if(options.mode!=='fill'){add(path,name,canUpdate?'update_ready':'ready',canUpdate?'可更新本插件上次填入且尚未修改的旧值':'可以填写，尚未写入');continue;}
      if(!overlay){overlay=document.createElement('div');overlay.dataset.jobPilotOverlay='1';Object.assign(overlay.style,{position:'fixed',right:'20px',bottom:'20px',zIndex:'2147483647',background:'#172033',color:'white',padding:'12px 18px',borderRadius:'12px',font:'14px sans-serif',pointerEvents:'none'});document.documentElement.append(overlay);}
      overlay.textContent='job-radar正在填写：'+name;
      try{
        if(el.readOnly&&el.getAttribute('role')!=='combobox'&&!el.closest('.ant-select,.el-select,[class*="sd-Select"]')){add(path,name,'unsupported','只读控件需要适配');continue;}
        if(el.tagName==='SELECT'){
          const choices=Array.from(el.options).filter(o=>!o.disabled&&(o.textContent.trim()===source||o.value===source));
          if(choices.length!==1){add(path,name,'option_missing','没有唯一精确选项，不猜测');continue;}setNative(el,choices[0].value);
        }else if(el.getAttribute('role')==='radiogroup'){
          const radios=Array.from(el.querySelectorAll('[role="radio"],input[type="radio"]')).filter(r=>norm(r.getAttribute('aria-label')||r.closest('label')?.textContent||r.textContent)===norm(source));
          if(radios.length!==1){add(path,name,'option_missing','没有唯一单选项');continue;}guardedClick(radios[0]);
        }else if(el.getAttribute('role')==='combobox'||el.closest('.ant-select,.el-select,[class*="sd-Select"]')){
          const initialQuery='value' in el?el.value:'';
          const controlled=(el.getAttribute('aria-controls')||el.getAttribute('aria-owns')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)).filter(Boolean);
          const local=el.closest('[class*="sd-Dropdown-container-"]');
          const scopes=controlled.length?controlled:local?[local]:[document];
          const choicesNow=()=>{
            const items=scopes.flatMap(scope=>Array.from(scope.querySelectorAll('[role="option"],.ant-select-item-option,.el-select-dropdown__item,[class*="sd-Menu-content-item"]'))).filter(o=>visible(o)&&o.getAttribute('aria-disabled')!=='true'&&!o.closest('[aria-disabled="true"]')&&norm(o.textContent)===norm(source));
            return [...new Set(items.map(o=>o.closest('[class*="sd-Select-common-item-"]')||o.closest('[class*="sd-Menu-container-"]')||o))];
          };
          guardedClick(el);await wait(100);
          let choices=choicesNow();
          if(!choices.length&&el.tagName==='INPUT'&&!el.readOnly){el.focus();setNative(el,source);}
          const deadline=Date.now()+2200;
          while(choices.length!==1&&Date.now()<deadline){await wait(80);choices=choicesNow();}
          if(choices.length!==1){if(el.tagName==='INPUT'&&!el.readOnly)setNative(el,initialQuery);el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));add(path,name,'option_missing','等待搜索结果后仍无唯一精确候选，保留原搜索内容');continue;}
          guardedClick(choices[0]);
          const selectedValue=()=>el.closest('.ant-select,.el-select,[class*="sd-Select"]')?.querySelector('.ant-select-selection-item,.el-select__selected-item,[class*="sd-Input-display-value"]')?.textContent||el.getAttribute('aria-valuetext');
          const selectedDeadline=Date.now()+1200;
          while(norm(selectedValue())!==norm(source)&&Date.now()<selectedDeadline)await wait(60);
          if(norm(selectedValue())!==norm(source)){add(path,name,'unverified','候选已点击，但无法验证已选值；搜索文字不算成功');continue;}
        }else if(['INPUT','TEXTAREA'].includes(el.tagName)&&!['radio','password','file','checkbox','hidden'].includes(el.type)){
          if(el.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(source)){add(path,name,'invalid_source','日期缺少明确年月日，不补造日期');continue;}
          if(el.type==='month'&&!/^\d{4}-\d{2}$/.test(source)){add(path,name,'invalid_source','需要明确年月');continue;}
          el.focus();setNative(el,source);el.blur();
        }else{add(path,name,'unsupported','此控件尚不支持');continue;}
        await wait(80);
        if(!el.isConnected){add(path,name,'unverified','网站重新渲染了控件，请重新检查');continue;}
        if(value(el)!==source&&!(el.tagName==='SELECT'&&el.value===source)){add(path,name,'mismatch','填写后回读不一致');continue;}
        if(el.getAttribute('aria-invalid')==='true'||(el.validity&&!el.validity.valid)){add(path,name,'validation_error','网站或浏览器提示格式无效');continue;}
        add(path,name,canUpdate?'updated':'filled',canUpdate?'已更新本插件填入的旧值，并回读一致':'填写并回读一致');
      }catch(error){add(path,name,error.message==='submit-control'?'manual':'failed',error.message==='submit-control'?'此控件可能触发表单提交，已跳过，请人工处理':'控件操作失败，请检查当前字段');}
    }
  }finally{overlay?.remove();if(options.mode==='fill')document.removeEventListener('submit',preventSubmit,true);}
  if(blockedSubmits)add('','表单提交保护','manual',`填写期间已拦截 ${blockedSubmits} 次表单提交事件，请人工检查页面`);
  // Dependent fields can reset earlier values; verify the whole completed plan once more.
  for(const p of plans){const item=report.find(r=>r.path===p.path);if(!item||!['filled','updated','same'].includes(item.status))continue;
    if(!p.el.isConnected){item.status='unverified';item.reason='表单重新渲染，请重新检查当前控件';}
    else if(value(p.el)!==p.source&&!(p.el.tagName==='SELECT'&&p.el.value===p.source)){item.status='mismatch';item.reason='其他字段变化后，本字段回读与资料不一致';}
    else if(p.el.getAttribute('aria-invalid')==='true'||(p.el.validity&&!p.el.validity.valid)){item.status='validation_error';item.reason='网站或浏览器提示格式无效';}
    if(['filled','updated'].includes(item.status))owned.set(p.el,{url:initialUrl,path:p.path,label:norm(label(p.el)),value:value(p.el)});
    else if(item.status==='same'){const previous=owned.get(p.el);if(previous?.url===initialUrl&&previous.value===value(p.el))owned.set(p.el,{...previous,path:p.path,label:norm(label(p.el))});}
  }
  return {engineBuild,url:initialUrl,title:document.title,fields:report,mode:options.mode,blockedSubmits,at:new Date().toISOString(),frames:document.querySelectorAll('iframe').length};
}
