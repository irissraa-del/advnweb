const $ = selector => document.querySelector(selector);
const frame = $('#preview');
const dialog = $('#dialog');
const mainCanvas = $('#canvas');
const pages = { 'index.html':'Home', 'about.html':'About', 'services.html':'Services', 'order-now.html':'Order now', '404.html':'404' };
const blocks = [
  ['text','Text section',3], ['image','Image and text',2],
  ['gallery','Image gallery',3], ['cta','Call to action',2]
];
const typeLabel = { text:'Text', link:'Link', image:'Image', video:'Video' };
const cleanDraft = () => ({version:1,pages:{},shared:{},theme:{}});
let draft = cleanDraft();
let page = 'index.html';
let sections = [];
let order = [];
let seo = {};
let selected = null;
let fieldId = null;
let left = 'sections';
let insertion = null;
let inspectorTab = 'content';
let mode = 'section';
let loading = true;
let interacting = false;
let drag = null;
let hashOnLoad = '';
let saveTimer;
let saves = Promise.resolve();
let pendingEdit = null;
let toastTimer;
let mediaCache;
const back = [];
const next = [];
const maxUndo = 60;

function element(tag, attrs = {}, content = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2),value);
    else node.setAttribute(key,value);
  }
  node.append(...(Array.isArray(content)?content:[content]));
  return node;
}
const button = (text, attrs={}) => element('button',{type:'button',...attrs},text);
function toast(message) {
  const box=$('#toast');
  box.textContent=message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>box.classList.remove('show'),3000);
}
function status(text, state) {
  const label=$('#save-state');
  label.textContent=text;
  label.dataset.state=state || '';
}
async function request(url, options) {
  const response=await fetch(url,options);
  if (!response.ok) {
    const body=await response.json().catch(()=>null);
    throw new Error(body?.error || 'The local editor could not finish that action.');
  }
  return response;
}
function pageState(create=false) {
  return create ? draft.pages[page] ||= {} : draft.pages[page] || {};
}
function sectionState(key, create=false) {
  if (key==='header' || key==='footer') return create ? draft.shared[key] ||= {} : draft.shared[key] || {};
  const state=pageState(create);
  return create ? (state.sections ||= {})[key] ||= {} : state.sections?.[key] || {};
}
function send(type, data={}) {
  frame.contentWindow?.postMessage({type,...data},location.origin);
}
function apply() { if (!loading) send('advn-apply',{draft}); }
function queueSave() {
  status('Saving draft…');
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>void saveDraft(),350);
}
function saveDraft() {
  clearTimeout(saveTimer);
  const body=JSON.stringify(draft);
  saves=saves.catch(()=>{}).then(async()=>{
    await request('/editor/draft',{method:'PUT',headers:{'Content-Type':'application/json'},body});
    if (body===JSON.stringify(draft)) status('Saved locally');
  }).catch(error=>{
    status('Draft wasn’t saved','error');
    toast(error.message);
    throw error;
  });
  saves.catch(()=>{});
  return saves;
}
function updateUndo() {
  $('#undo').disabled=!back.length;
  $('#redo').disabled=!next.length;
}
function remember(snapshot) {
  back.push(snapshot);
  if (back.length>maxUndo) back.shift();
  next.length=0;
  updateUndo();
}
function change(action, {group, redraw=false} = {}) {
  const before=JSON.stringify(draft);
  action();
  if (before===JSON.stringify(draft)) return;
  if (!group || pendingEdit!==group) remember(before);
  pendingEdit=group||null;
  if (redraw) {
    renderLeft();
    renderInspector();
  }
  apply();
  queueSave();
}
function travel(from,to) {
  if (!from.length) return;
  pendingEdit=null;
  to.push(JSON.stringify(draft));
  draft=JSON.parse(from.pop());
  updateUndo();
  if (selected?.startsWith('block-') && !pageState().blocks?.[selected]) {
    selected=null;
    fieldId=null;
  }
  renderLeft();
  renderInspector();
  apply();
  queueSave();
}
function setInspector(open) {
  const shell=$('.shell');
  shell.toggleAttribute('data-inspector',open);
  $('#settings').setAttribute('aria-expanded',String(open));
  if (open && matchMedia('(max-width: 740px)').matches) setDrawer('');
}
function setDrawer(name, target=null) {
  left=name;
  insertion=target;
  $('.shell').dataset.drawer=name;
  if (name && matchMedia('(max-width: 740px)').matches) setInspector(false);
  renderLeft();
}
function openPage(target, hash='') {
  if (!pages[target]) return;
  if (target==='404.html' && !$('#page-select').querySelector('[value="404.html"]')) $('#page-select').append(element('option',{value:target},'404'));
  page=target;
  sections=[];
  order=[];
  selected=null;
  fieldId=null;
  mode='section';
  insertion=null;
  seo={};
  loading=true;
  hashOnLoad=hash;
  $('#page-select').value=page;
  $('#page-name').textContent=pages[page];
  $('#canvas-loading').hidden=false;
  renderLeft();
  renderInspector();
  frame.src='/preview/'+page;
}
function setSelection(key,id=null,{scroll=true,showInspector=false,tab='content'}={}) {
  if (!sections.some(section=>section.key===key)) return;
  selected=key;
  fieldId=id || null;
  mode='section';
  inspectorTab=tab;
  renderLeft();
  renderInspector();
  send('advn-select',{key,id,scroll});
  if (showInspector) setInspector(true);
}
function sectionOrder() {
  const custom=pageState().blocks || {};
  const fixedKeys=new Set(sections.filter(s=>s.fixed).map(s=>s.key));
  return [...new Set([...(pageState().order || order),...order,...Object.keys(custom)])]
    .filter(key=>!fixedKeys.has(key) && (!key.startsWith('block-') || custom[key]));
}
function dragObject(event) {
  if (drag) return drag;
  try { return JSON.parse(event.dataTransfer.getData('application/x-advn-block')); } catch { return null; }
}
function startDrag(event,value) {
  drag=value;
  event.dataTransfer.effectAllowed=value.kind ? 'copy' : 'move';
  event.dataTransfer.setData('application/x-advn-block',JSON.stringify(value));
}
function clearDrop() {
  document.querySelectorAll('.drop-before,.drop-after').forEach(node=>node.classList.remove('drop-before','drop-after'));
}
function renderLeft() {
  const list=$('#left-content');
  document.querySelectorAll('[data-left]').forEach(tab=>tab.setAttribute('aria-expanded',String(tab.dataset.left===left)));
  $('#drawer-heading').textContent=left==='blocks'?'Add to page':'Layers';
  if (!left) return;
  if (left==='blocks') {
    const section=sections.find(item=>item.key===insertion);
    list.replaceChildren(element('p',{class:'help'},section?'Add a block after '+(sectionState(section.key).label||section.label)+'.':'Drag a block onto the page or click to insert it.'));
    for (const [kind,name,shapes] of blocks) list.append(button([element('span',{class:'block-icon '+kind,'aria-hidden':'true'},Array.from({length:shapes},()=>element('i'))),element('span',{class:'block-title'},name)],{
      class:'block-card',draggable:'true',disabled:loading?'':undefined,
      ondragstart:event=>startDrag(event,{kind}),
      ondragend:()=>{drag=null;clearDrop();},
      onclick:()=>addBlock(kind,insertion||selected,false)
    }));
    return;
  }
  list.replaceChildren();
  const ol=element('ol',{class:'section-list'});
  const byKey=new Map(sections.map(section=>[section.key,section]));
  const keys=['header',...sectionOrder(),'footer'];
  for (const key of keys) {
    const meta=byKey.get(key);
    if (!meta) continue;
    const state=sectionState(key);
    const name=state.label || meta.label;
    const row=element('li',{class:'section-row'+(key===selected?' active':'')+(meta.fixed?' fixed':'')+(state.hidden?' is-hidden':''),'data-key':key});
    row.append(element('span',{class:'grip','aria-hidden':'true'},meta.fixed?'·':'⠿'),button(name,{
      class:'section-name',title:name,'aria-pressed':String(key===selected),
      onclick:()=>{
        setSelection(key);
        if (matchMedia('(max-width: 740px)').matches) setDrawer('');
      }
    }));
    if (meta.fixed) row.append(element('span',{class:'section-tag',title:'Shared across pages'},'Shared'));
    if (!meta.fixed) {
      row.draggable=true;
      row.addEventListener('dragstart',e=>startDrag(e,{key}));
      row.addEventListener('dragend',()=>{drag=null;clearDrop();});
    }
    row.addEventListener('dragover',event=>{
      if (!event.dataTransfer.types.includes('application/x-advn-block') || drag?.key===key) return;
      event.preventDefault();
      event.dataTransfer.dropEffect=drag?.kind || event.dataTransfer.effectAllowed==='copy' ? 'copy' : 'move';
      const rect=row.getBoundingClientRect();
      clearDrop();
      row.classList.add(event.clientY<rect.top+rect.height/2?'drop-before':'drop-after');
    });
    row.addEventListener('dragleave',event=>{if (!row.contains(event.relatedTarget)) row.classList.remove('drop-before','drop-after');});
    row.addEventListener('drop',event=>{
      event.preventDefault();
      const data=dragObject(event);
      const rect=row.getBoundingClientRect();
      performDrop(data,key,event.clientY<rect.top+rect.height/2);
    });
    ol.append(row);
  }
  list.append(ol);
  list.append(button('+ Add section',{class:'add-section',disabled:loading?'':undefined,onclick:()=>setDrawer('blocks',selected)}));
}
function insertKey(keys,key,target,before) {
  const rest=keys.filter(item=>item!==key);
  if (target==='header') rest.unshift(key);
  else {
    const index=rest.indexOf(target);
    rest.splice(index<0?rest.length:index+(before?0:1),0,key);
  }
  return rest;
}
let selectAfterApply = null;
function addBlock(kind,target,before) {
  if (loading || !blocks.some(item=>item[0]===kind)) return;
  if (page==='404.html') return toast('This page uses a fixed layout.');
  const keys=sectionOrder();
  const key='block-'+crypto.randomUUID().slice(0,8);
  selectAfterApply=key;
  setDrawer(matchMedia('(max-width: 740px)').matches?'':'sections');
  change(()=>{
    const state=pageState(true);
    (state.blocks ||= {})[key]={kind};
    state.order=insertKey(keys,key,target,before);
  },{redraw:true});
}
function performDrop(data,target,before) {
  drag=null;
  clearDrop();
  if (!data) return;
  if (data.kind) addBlock(data.kind,target,before);
  else if (data.key!==target && sectionOrder().includes(data.key)) {
    change(()=>{pageState(true).order=insertKey(sectionOrder(),data.key,target,before);},{redraw:true});
    setSelection(data.key,null);
  }
}
function moveSection(key,direction) {
  const keys=sectionOrder();
  const index=keys.indexOf(key);
  const swap=index+direction;
  if (index<0 || swap<0 || swap>=keys.length) return;
  [keys[index],keys[swap]]=[keys[swap],keys[index]];
  change(()=>{pageState(true).order=keys;},{redraw:true});
  send('advn-select',{key,id:fieldId,scroll:true});
}
function labelControl(label,control) { return element('label',{class:'editor-field'},[element('span',{},label),control]); }
function textControl(label,value,onInput,options={}) {
  const attrs = { maxlength:options.max || 5000,type:options.type||'text', placeholder:options.placeholder,oninput:event=>onInput(event.currentTarget.value,event.currentTarget),onblur:()=>{pendingEdit=null;} };
  const node=options.rows?element('textarea',{...attrs,rows:options.rows}):element('input',attrs);
  node.value=value || '';
  return labelControl(label,node);
}
function selectControl(label,value,options,onChange) {
  const select=element('select',{onchange:e=>onChange(e.currentTarget.value)},options.map(([key,name])=>element('option',{value:key},name)));
  select.value=value || '';
  return labelControl(label,select);
}
function colorControl(label,value,base,onChange) {
  const picker=element('input',{type:'color','aria-label':label,value:value || base,oninput:e=>onChange(e.currentTarget.value,e.currentTarget),onblur:()=>{pendingEdit=null;}});
  const reset=button('Use site default',{class:'plain',onclick:()=>{onChange('',null);renderInspector();}});
  return element('div',{class:'editor-field'},[element('span',{},label),element('div',{class:'button-row'},[picker,reset])]);
}
function renderInspector() {
  const panel=$('#inspector');
  if (mode==='theme') return renderTheme(panel);
  if (mode==='seo') return renderSEO(panel);
  const section=sections.find(item=>item.key===selected);
  if (!section) {
    panel.replaceChildren(element('p',{class:'right-empty'},loading?'Opening page…':'Select a section or click the preview to start editing.'));
    return;
  }
  const state=sectionState(section.key);
  const heading=element('h1',{class:'inspector-heading'},state.label || section.label);
  const meta=element('div',{class:'inspector-meta'},section.fixed?'Shared across pages':state.hidden?'Hidden on website':pages[page]);
  const tabs=element('div',{class:'inspector-tabs'},['content','style'].map(tab=>button(tab==='content'?'Content':'Style',{
    class:'tab-button','aria-pressed':String(inspectorTab===tab),onclick:()=>{inspectorTab=tab;renderInspector();}
  })));
  panel.replaceChildren(heading,meta,tabs);
  if (inspectorTab==='style') return renderSectionStyle(panel,section,state);
  const active=section.fields.find(field=>field.id===fieldId);
  if (active) {
    panel.append(button('All content',{class:'plain',onclick:()=>{fieldId=null;renderInspector();send('advn-select',{key:selected});}}));
    renderField(panel,section,active);
  } else {
    if (!section.fields.length) panel.append(element('p',{class:'help'},'This section has no editable content fields.'));
    const list=element('div',{class:'field-list'});
    section.fields.forEach(field=>{
      const value=state.fields?.[field.id]?.value;
      const label=(field.kind==='text'||field.kind==='link') && value!==undefined ? value : field.label;
      list.append(button([element('span',{class:'field-type'},typeLabel[field.kind]),element('span',{class:'field-name'},label || typeLabel[field.kind])],{
        class:'field-row',title:label,onclick:()=>{fieldId=field.id;renderInspector();send('advn-select',{key:selected,id:fieldId,scroll:true});}
      }));
    });
    panel.append(list);
  }
}
function setField(key,id,prop,value,group) {
  change(()=>{
    const state=sectionState(key,true);
    ((state.fields ||= {})[id] ||= {})[prop]=value;
  },{group});
}
function renderField(panel,section,field) {
  const key=section.key;
  const modified=sectionState(key).fields?.[field.id] || {};
  const value=modified.value ?? field.value;
  const media=field.kind==='image'||field.kind==='video';
  const write=(property,newValue,control)=>setField(key,field.id,property,newValue,control);
  if (media) {
    if (field.kind==='image' && value) {
      const img=element('img',{src:resolveImage(value),alt:'Selected image',class:'field-preview'});
      panel.append(img);
    }
    panel.append(button('Choose media',{class:'secondary',onclick:()=>void mediaDialog(field.kind,url=>{
      write('value',url);
      renderInspector();
    })}));
    panel.append(element('div',{class:'field-divider'}));
  }
  panel.append(textControl(media?'Media URL':field.kind==='link'?'Label':'Text',value,(v,c)=>write('value',v,c),media?{max:1000}:{rows:field.kind==='link'?2:4}));
  if (field.kind==='link') panel.append(textControl('Destination',modified.href ?? field.href,(v,c)=>write('href',v,c),{max:1000}));
  if (field.kind==='image') panel.append(textControl('Alt text',modified.alt ?? field.alt,(v,c)=>write('alt',v,c),{max:300}));
  if (field.kind==='video') {
    panel.append(textControl('Poster image URL',modified.poster ?? field.poster,(v,c)=>write('poster',v,c),{max:1000}));
    panel.append(button('Choose poster',{class:'secondary',onclick:()=>void mediaDialog('image',url=>{write('poster',url);renderInspector();})}));
  }
  panel.append(button('Reset field',{class:'plain',onclick:()=>{
    change(()=>{const edits=sectionState(key).fields;if(edits) delete edits[field.id];});
    renderInspector();
  }}));
}
function renderSectionStyle(panel,section,state) {
  const put=(name,value,group)=>change(()=>{sectionState(section.key,true)[name]=value;},{group});
  panel.append(
    textControl('Section name',state.label || section.label,(v,c)=>{put('label',v,c);renderLeft();},{max:80}),
    colorControl('Background',state.background,'#10091c',(v,c)=>put('background',v,c)),
    colorControl('Text color',state.color,'#fcf4f9',(v,c)=>put('color',v,c)),
    selectControl('Text alignment',state.align,[['','Original'],['left','Left'],['center','Center'],['right','Right']],v=>put('align',v)),
    selectControl('Vertical spacing',state.spacing,[['','Original'],['compact','Compact'],['roomy','Roomy']],v=>put('spacing',v))
  );
  if (section.key==='top' || section.key==='social') panel.append(selectControl('Scroll length',state.scrollHeight,[
    ['','Original'],['150','1½ screens'],['200','2 screens'],['300','3 screens']
  ],v=>put('scrollHeight',v)));
  if (section.fixed) return;
  const keys=sectionOrder();
  const idx=keys.indexOf(section.key);
  panel.append(element('div',{class:'field-divider'}),element('div',{class:'button-row'},[
    button('Move up',{class:'secondary',disabled:idx<=0?'':undefined,onclick:()=>moveSection(section.key,-1)}),
    button('Move down',{class:'secondary',disabled:idx>=keys.length-1?'':undefined,onclick:()=>moveSection(section.key,1)}),
    button(state.hidden?'Show section':'Hide section',{class:'secondary',onclick:()=>{
      change(()=>{sectionState(section.key,true).hidden=!state.hidden;},{redraw:true});
      if (state.hidden) send('advn-select',{key:section.key,scroll:true});
    }})
  ]));
  if (section.key.startsWith('block-')) panel.append(button('Remove block',{class:'plain danger',onclick:()=>{
    selected=null;
    fieldId=null;
    change(()=>{
      const current=pageState(true);
      delete current.blocks[section.key];
      delete current.sections?.[section.key];
      current.order=sectionOrder().filter(key=>key!==section.key);
    },{redraw:true});
  }}));
}
function goBack() { mode='section';renderInspector(); }
function renderTheme(panel) {
  const put=(name,value,group)=>change(()=>{draft.theme[name]=value;},{group});
  panel.replaceChildren(element('h1',{class:'inspector-heading'},'Site styles'),element('p',{class:'help'},'Shared colors for every page.'),button('Back to section',{class:'plain',onclick:goBack}),
    colorControl('Brand accent',draft.theme.accent,'#d7326b',(v,c)=>put('accent',v,c)),
    colorControl('Page background',draft.theme.background,'#10091c',(v,c)=>put('background',v,c)),
    colorControl('Base text color',draft.theme.foreground,'#fcf4f9',(v,c)=>put('foreground',v,c))
  );
}
function renderSEO(panel) {
  const settings=pageState().seo || {};
  const put=(name,value,group)=>change(()=>{(pageState(true).seo ||= {})[name]=value;},{group});
  panel.replaceChildren(element('h1',{class:'inspector-heading'},'Page SEO'),element('p',{class:'help'},pages[page]),button('Back to section',{class:'plain',onclick:goBack}),
    textControl('Page title',settings.title ?? seo.title,(v,c)=>put('title',v,c),{max:160}),
    textControl('Search description',settings.description ?? seo.description,(v,c)=>put('description',v,c),{rows:4,max:400})
  );
}
function resolveImage(path) {
  try {
    const url=new URL(path,location.origin);
    return ['http:','https:'].includes(url.protocol)?url.href:'';
  } catch { return ''; }
}
function showDialog(title, children) {
  if (dialog.open) dialog.close();
  dialog.replaceChildren(element('div',{class:'dialog-head'},[element('h2',{},title),button('×',{class:'icon-button dialog-close','aria-label':'Close dialog',onclick:()=>dialog.close()})]),...children);
  dialog.showModal();
}
async function mediaDialog(kind,choose) {
  const grid=element('div',{class:'media-grid'});
  const field=element('input',{type:'search',class:'dialog-search',placeholder:'Search the media library','aria-label':'Search media'});
  const upload=element('input',{type:'file',accept:kind==='video'?'.mp4,.webm':'.jpg,.jpeg,.png,.webp,.avif,.gif',hidden:''});
  const tools=element('div',{class:'button-row'},button('Upload file',{class:'secondary',onclick:()=>upload.click()}));
  const progress=element('p',{class:'help'},'Loading media…');
  showDialog(kind==='video'?'Choose a video':'Choose an image',[field,tools,upload,progress,grid]);
  const finish=url=>{dialog.close();choose(url);};
  let limit=36;
  const render=()=>{
    const needle=field.value.trim().toLowerCase();
    const matching=(mediaCache || []).filter(path=>path.toLowerCase().includes(needle) && /\.(mp4|webm)$/i.test(path)===(kind==='video'));
    progress.textContent=matching.length ? matching.length+' files' : 'No matching files.';
    grid.replaceChildren(...matching.slice(0,limit).map(path=>{
      const filename=path.split('/').pop();
      const visual=kind==='video'?element('span',{class:'video-placeholder'},'VIDEO'):element('img',{src:resolveImage(path),alt:'',loading:'lazy'});
      return button([visual,element('span',{},filename)],{class:'media-tile',title:filename,onclick:()=>finish(path)});
    }));
    if (matching.length>limit) grid.append(button('Show more',{class:'secondary',onclick:()=>{limit+=36;render();}}));
  };
  field.addEventListener('input',()=>{limit=36;render();});
  upload.addEventListener('change',async()=>{
    const file=upload.files[0];
    if (!file) return;
    progress.textContent='Uploading '+file.name+'…';
    try {
      const response=await request('/editor/upload?name='+encodeURIComponent(file.name),{method:'POST',body:file});
      const result=await response.json();
      mediaCache=null;
      finish(result.path);
      toast('File added to your media library.');
    } catch (error) { progress.textContent=error.message; }
  });
  try {
    mediaCache ||= (await (await request('/editor/media')).json()).files;
    render();
  } catch (error) { progress.textContent=error.message; }
}
function download(blob,name) {
  const url=URL.createObjectURL(blob);
  const link=element('a',{href:url,download:name});
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function manage() {
  const importInput=element('input',{type:'file',accept:'.json,application/json',hidden:''});
  importInput.addEventListener('change',async()=>{
    const file=importInput.files[0];
    if (!file) return;
    let received;
    try {
      if (file.size>2*1024*1024) throw new Error();
      received=JSON.parse(await file.text());
      if (received?.version!==1 || !received.pages || !received.shared || !received.theme || Array.isArray(received.pages)) throw new Error();
    } catch { return toast('Choose a valid ADVN draft JSON file.'); }
    showDialog('Replace the current draft?',[
      element('p',{},'You can undo this change from the toolbar. Draft files refer to media in this workspace.'),
      element('div',{class:'button-row'},[
        button('Cancel',{class:'secondary',onclick:()=>dialog.close()}),
        button('Import draft',{class:'primary',onclick:()=>{
          change(()=>{draft=received;},{redraw:true});
          dialog.close();toast('Draft imported.');
        }})
      ])
    ]);
  });
  showDialog('Manage draft',[
    element('p',{class:'help'},'Download a copy of your edits or restore a draft in this workspace. Use Export website to include media and the website files.'),
    element('div',{class:'button-row'},[
      button('Download draft',{class:'secondary',onclick:()=>download(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}),'advn-draft.json')}),
      button('Import draft',{class:'secondary',onclick:()=>importInput.click()})
    ]),
    importInput
  ]);
}
$('#export').addEventListener('click',async()=>{
  const control=$('#export');
  control.disabled=true;
  control.textContent='Exporting…';
  try {
    await saveDraft();
    const response=await request('/editor/export',{method:'POST'});
    download(await response.blob(),'advn-website.zip');
    toast('Website ZIP downloaded.');
  } catch (error) { toast(error.message); }
  finally { control.disabled=false;control.textContent='Export website'; }
});

addEventListener('message',event=>{
  if (event.origin!==location.origin || event.source!==frame.contentWindow) return;
  const message=event.data;
  if (message?.page!==page) return;
  if (message.type==='advn-ready') {
    loading=false;
    sections=message.sections;
    seo=message.seo;
    order=sections.filter(s=>!s.fixed).map(s=>s.key);
    $('#canvas-loading').hidden=true;
    send('advn-interact',{value:interacting});
    apply();
  } else if (message.type==='advn-applied') {
    const previous=sections.map(x=>x.key).join('/');
    sections=message.sections;
    order=message.order;
    if (selectAfterApply) {
      const key=selectAfterApply;
      selectAfterApply=null;
      setSelection(key);
    } else if (!selected || !sections.some(section=>section.key===selected)) {
      const key=hashOnLoad.slice(1);
      setSelection(sections.some(s=>s.key===key)?key:message.visible[0]||'header',null,{scroll:Boolean(hashOnLoad)});
      hashOnLoad='';
    } else if (previous!==sections.map(x=>x.key).join('/')) {
      renderLeft();
      renderInspector();
    }
  } else if (message.type==='advn-canvas-select') setSelection(message.key,message.id,{scroll:false});
  else if (message.type==='advn-inline-text') {
    const field=sections.find(section=>section.key===message.key)?.fields.find(item=>item.id===message.id);
    if (field?.kind!=='text' || typeof message.value!=='string') return;
    const value=message.value.slice(0,5000);
    if (value!==(sectionState(message.key).fields?.[field.id]?.value??field.value)) {
      setField(message.key,field.id,'value',value);
      if (selected===message.key) renderInspector();
    }
  } else if (message.type==='advn-canvas-action') {
    if (message.action==='add') setDrawer('blocks',message.key);
    else if (message.action==='style') setSelection(message.key,null,{scroll:false,showInspector:true,tab:'style'});
    else if (message.action==='content') setSelection(message.key,message.id,{scroll:false,showInspector:true});
    else if (message.action==='media') {
      const field=sections.find(section=>section.key===message.key)?.fields.find(item=>item.id===message.id);
      if (field && ['image','video'].includes(field.kind)) void mediaDialog(field.kind,url=>{
        setField(message.key,field.id,'value',url);
        renderInspector();
      });
    }
  } else if (message.type==='advn-history') {
    if (message.redo) travel(next,back);
    else travel(back,next);
  }
  else if (message.type==='advn-notice') toast(message.text);
  else if (message.type==='advn-drop') performDrop(message.data,message.key,message.before);
  else if (message.type==='advn-navigate') openPage(message.target,message.hash);
});
$('#page-select').addEventListener('change',event=>openPage(event.target.value));
document.querySelectorAll('[data-left]').forEach(tab=>tab.addEventListener('click',()=>setDrawer(left===tab.dataset.left?'':tab.dataset.left)));
$('#close-drawer').addEventListener('click',()=>setDrawer(''));
$('#close-inspector').addEventListener('click',()=>setInspector(false));
$('#settings').addEventListener('click',()=>setInspector(!$('.shell').hasAttribute('data-inspector')));
$('#theme-open').addEventListener('click',()=>{mode='theme';renderInspector();setInspector(true);});
$('#seo-open').addEventListener('click',()=>{mode='seo';renderInspector();setInspector(true);});
$('#manage').addEventListener('click',manage);
$('#undo').addEventListener('click',()=>travel(back,next));
$('#redo').addEventListener('click',()=>travel(next,back));
$('#interact').addEventListener('click',()=>{
  interacting=!interacting;
  $('#interact').textContent=interacting?'Back to editor':'Preview';
  $('#interact').setAttribute('aria-pressed',String(interacting));
  $('#canvas-mode').textContent=interacting?'Previewing':'Editing';
  $('.shell').toggleAttribute('data-preview-mode',interacting);
  if (interacting) setInspector(false);
  $('#canvas-note').textContent=interacting?'Try the site’s navigation, animations and project viewers.':'Double-click text to edit. Use the page toolbar to move or add sections.';
  send('advn-interact',{value:interacting});
});
const frameWrap=$('.frame-wrap');
function fitFrame() {
  const [width,maxHeight]={desktop:[1280,960],tablet:[768,1024],mobile:[390,844]}[mainCanvas.dataset.device];
  const scale=Math.min(1,frameWrap.clientWidth/width);
  if (!scale) return;
  const canvasStyle=getComputedStyle(mainCanvas);
  const canvasHeight=mainCanvas.clientHeight-parseFloat(canvasStyle.paddingTop)-parseFloat(canvasStyle.paddingBottom)-2;
  const height=Math.max(240,Math.min(maxHeight,canvasHeight/scale));
  frameWrap.style.height=(height*scale+frameWrap.offsetHeight-frameWrap.clientHeight)+'px';
  frame.style.width=(scale<1?width:frameWrap.clientWidth)+'px';
  frame.style.height=height+'px';
  frame.style.transform='scale('+scale+')';
}
new ResizeObserver(fitFrame).observe(mainCanvas);
const narrowEditor=matchMedia('(max-width: 740px)');
if (narrowEditor.matches) setDrawer('');
narrowEditor.addEventListener('change',event=>{if(event.matches){setInspector(false);setDrawer('');}});
document.querySelectorAll('.devices button').forEach(control=>control.addEventListener('click',()=>{
  mainCanvas.dataset.device=control.dataset.device;
  $('#device-label').textContent=control.title;
  document.querySelectorAll('.devices button').forEach(item=>item.setAttribute('aria-pressed',String(item===control)));
  fitFrame();
}));
addEventListener('keydown',event=>{
  if ((!event.metaKey&&!event.ctrlKey) || event.key.toLowerCase()!=='z' || event.target.matches?.('input,textarea,[contenteditable]')) return;
  event.preventDefault();
  if (event.shiftKey) travel(next,back);
  else travel(back,next);
});
try {
  draft=await (await request('/editor/draft')).json();
  status('Saved locally');
} catch (error) {
  status('Couldn’t open draft','error');
  toast(error.message);
}
updateUndo();
openPage(page);
