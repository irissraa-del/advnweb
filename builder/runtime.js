(() => {
  'use strict';
  const editing = location.pathname.startsWith('/preview/') && window.parent !== window;
  const page = location.pathname.split('/').pop() || 'index.html';
  const main = document.querySelector('main');
  const sections = new Map();
  const sitePages = new Set(['index.html','about.html','services.html','order-now.html','404.html']);
  const kinds = {
    text: { name:'Text section', heading:'Start with an idea', text:'Tell your visitors what makes this work matter.' },
    image: { name:'Image and text', heading:'Show the work', text:'Give the image a little context.' },
    cta: { name:'Call to action', heading:'Make something with ADVN', text:'Tell us what you have in mind.' },
    gallery: { name:'Image gallery', heading:'A closer look', text:'Share the details that bring your work to life.' }
  };
  let selection = null;
  let interact = false;
  let refreshFrame = 0;
  const style = document.createElement('style');
  style.textContent = `
    .advn-builder-block{position:relative;display:grid;gap:clamp(16px,3vw,40px);padding:clamp(52px,9vw,124px) 8%;background:var(--advn-block-bg,transparent);color:var(--advn-block-ink,inherit)}
    .advn-builder-block h2{font-size:clamp(37px,7vw,92px);font-weight:650;line-height:.99;margin:0 0 18px;letter-spacing:-.055em}
    .advn-builder-block p{font-size:clamp(16px,2vw,22px);line-height:1.6;margin:0;max-width:52ch}
    .advn-builder-block--image{grid-template-columns:1fr 1fr;align-items:center}
    .advn-builder-block img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:10px}
    .advn-builder-block .advn-gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:12px}
    .advn-builder-block .advn-cta{display:inline-flex;margin-top:24px;background:var(--gold,#d7326b);color:#10091c;font-weight:700;padding:15px 24px;border-radius:40px}
    .advn-align-center{text-align:center}.advn-builder-block.advn-align-center p{margin-inline:auto}
    .advn-align-left{text-align:left}.advn-align-right{text-align:right}
    [data-advn-section].advn-align-left :is(h1,h2,h3,h4,p){text-align:left}
    [data-advn-section].advn-align-center :is(h1,h2,h3,h4,p){text-align:center}
    [data-advn-section].advn-align-right :is(h1,h2,h3,h4,p){text-align:right}
    [data-advn-section][data-advn-text-color] :is(h1,h2,h3,h4,p){color:var(--advn-block-ink)}
   .advn-builder-block.advn-align-right p{margin-left:auto}
    .advn-section-hidden{display:none!important}
    @media(prefers-reduced-motion:no-preference){
      .hero.flower-scroll[data-advn-scroll-height]:not([data-advn-scroll-height=""]),.social-flight[data-advn-scroll-height]:not([data-advn-scroll-height=""]){height:var(--advn-scroll-height)!important}
    }
    @media(max-width:740px){.advn-builder-block img{max-height:60svh}}
    @media(max-width:620px){.advn-builder-block--image{grid-template-columns:1fr}.advn-builder-block .advn-gallery{gap:6px}}
    ` + (editing ? `
      html.advn-editing{scroll-behavior:auto!important}
      [data-advn-selected]{outline:2px solid #f2679a;outline-offset:-2px}
      [data-advn-field-selected]{outline:2px solid #ffa6c7;outline-offset:3px}
      [data-advn-canvas-ui]{z-index:2147483000}
      .advn-canvas-tools{position:fixed;display:flex;align-items:center;gap:4px;max-width:calc(100vw - 16px);padding:4px;background:#29172f;border:1px solid #b85d81;border-radius:9px;color:#fff5fb;box-shadow:0 7px 22px #0d041a66;font:600 15px/1.2 system-ui,sans-serif}
      .advn-tool-label{display:block;min-width:0;max-width:30vw;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:0 7px;color:#ffd6e7}
      .advn-canvas-tools button{width:auto;min-height:34px;padding:5px 9px;border:0;border-radius:5px;background:#3d2548;color:inherit;font:inherit;white-space:nowrap;cursor:pointer}
      .advn-canvas-tools button:hover,.advn-canvas-tools button:focus-visible{background:#633654}
      .advn-canvas-tools button.advn-add-tool{background:#f2a4c1;color:#2b1430;font-weight:800}
      .advn-canvas-tools button[draggable=true]{font-size:20px;line-height:1;cursor:grab}
      .advn-editor-text{position:fixed;display:block;min-width:120px;border:2px solid #ffa6c7;border-radius:6px;resize:none;overflow:auto;padding:5px;background:#281934;color:#fff4f9;outline:none;scrollbar-width:thin;box-shadow:0 10px 26px #0c031f66;white-space:pre-wrap}
      .advn-drop-guide{position:fixed;height:3px;background:#ff83b2;box-shadow:0 0 0 1px #34162d;pointer-events:none}
      @media(max-width:540px){.advn-tool-label{max-width:23vw}.advn-canvas-tools{font-size:12px}.advn-canvas-tools button{padding-inline:6px;min-height:31px}}
    ` : '');
  document.head.append(style);

  function send(type, data) {
    if (editing) window.parent.postMessage({ type, page, ...data },location.origin);
  }
  function readText(el) {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('svg,[aria-hidden=true]').forEach(node=>node.remove());
    copy.querySelectorAll('br').forEach(node=>node.replaceWith('\n'));
    return copy.textContent.split('\n').map(line=>line.trim().replace(/\s+/g,' ')).join('\n').trim();
  }
  function fieldLabel(el, kind, value) {
    if (kind === 'image') return el.alt || 'Image';
    if (kind === 'video') return el.getAttribute('aria-label') || 'Video';
    return value.split('\n')[0] || (kind === 'link' ? 'Link' : 'Text');
  }
  function collect(el, key) {
    const fields = [];
    const candidates = [...el.querySelectorAll('h1,h2,h3,h4,h5,h6,p,figcaption,legend,a,button,img,video')];
    for (const node of candidates) {
      if (node.closest('[aria-hidden=true]') && !node.matches('img,video')) continue;
      if (node.matches('button') && (node.querySelector('img,video') || !readText(node))) continue;
      const kind = node.matches('img') ? 'image' : node.matches('video') ? 'video' : node.matches('a') ? 'link' : 'text';
      const value = kind === 'image' ? node.getAttribute('src') || ''
        : kind === 'video' ? node.querySelector('source')?.getAttribute('src') || node.getAttribute('src') || ''
        : readText(node);
      if (kind === 'text' && !value) continue;
      const id = kind + '-' + fields.filter(field=>field.kind===kind).length;
      const meta = { id, kind, label:fieldLabel(node,kind,value), value };
      if (kind === 'image') meta.alt = node.getAttribute('alt') || '';
      if (kind === 'video') meta.poster = node.getAttribute('poster') || '';
      if (kind === 'link') meta.href = node.getAttribute('href') || '';
      fields.push({ ...meta, node, originalNodes:[...node.childNodes], applied:undefined });
    }
    return { key, el, fields, root:() => el.parentElement?.classList.contains('pin-spacer') ? el.parentElement : el };
  }
  function nameSection(el, i) {
    const labels = { top:'Hero', social:'Image wall', intro:'Our world', brands:'Brand marquee', services:'Services', work:'Selected work', films:'Screening Room', studio:'Our approach', contact:'Contact', footer:'Footer', header:'Header', 'service-list':'Service cards', markets:'Markets', approach:'Our philosophy', 'who-we-are':'Who we are', 'order-request':'Order request' };
    return labels[el.id] || readText(el.querySelector('h1,h2,h3') || el).split('\n')[0].slice(0,65) || 'Section '+(i+1);
  }
  const originals = [...(main?.querySelectorAll('section') || [])].filter(el=>!el.parentElement.closest('section'));
  const fixedHeader = document.querySelector('header.site-header');
  if (fixedHeader) add(fixedHeader,'header','Header',true);
  const mobileLinks = [...document.querySelectorAll('.mobile-nav > a')].map(node=>({node,href:node.getAttribute('href'),label:node.querySelector('span'),text:node.querySelector('span')?.textContent}));
  for (const [i, el] of originals.entries()) {
    add(el,el.id || el.classList[0]+'-'+i,nameSection(el,i),false);
  }
  const fixedFooter = document.querySelector('footer.site-footer');
  if (fixedFooter) add(fixedFooter,'footer','Footer',true);
  function add(el,key,label,fixed) {
    const section = collect(el,key);
    Object.assign(section,{label,fixed,inline:{
      background:el.style.background, color:el.style.color, padding:el.style.paddingBlock
    }});
    el.dataset.advnSection = key;
    sections.set(key,section);
    return section;
  }
  function newBlock(key, kind) {
    const fields = kinds[kind];
    if (!main || !fields) return;
    const el = document.createElement('section');
    el.id = key;
    el.className = 'advn-builder-block advn-builder-block--'+kind;
    const copy = document.createElement('div');
    const heading = document.createElement('h2');
    heading.textContent = fields.heading;
    const text = document.createElement('p');
    text.textContent = fields.text;
    copy.append(heading,text);
    el.append(copy);
    if (kind === 'cta') {
      const link = document.createElement('a');
      link.className = 'advn-cta';
      link.href = '/index.html#contact';
      link.textContent = 'Start a project';
      copy.append(link);
    }
    const buildImage = (name, alt) => {
      const img = document.createElement('img');
      img.src = '/assets/work/'+name+'.webp';
      img.alt = alt;
      img.loading = 'lazy';
      return img;
    };
    if (kind === 'image') el.append(buildImage('electra-hero','Electra Elixir campaign art'));
    if (kind === 'gallery') {
      const grid = document.createElement('div');
      grid.className = 'advn-gallery';
      grid.append(buildImage('electra-hero','Electra Elixir campaign art'),buildImage('slano-summer','Slatko ili Slano campaign'),buildImage('rolls-truck','King of Rolls brand activation'));
      el.append(grid);
    }
    main.append(el);
    return add(el,key,fields.name,false);
  }

  function safeUrl(value, mediaOnly=false) {
    if (typeof value !== 'string' || !value.trim()) return '';
    const raw = value.trim();
    try {
      const url = new URL(raw,document.baseURI);
      const protocols = mediaOnly ? ['http:','https:'] : ['http:','https:','mailto:','tel:'];
      return protocols.includes(url.protocol) ? raw : '';
    } catch { return ''; }
  }
  function color(v) { return /^#[\da-f]{6}$/i.test(v || '') ? v : ''; }
  function syncSection(section, state = {}) {
    const { el, fields } = section;
    if (editing) el.dataset.advnLabel=typeof state.label==='string' ? state.label : '';
    const root = section.root();
    const hidden = Boolean(state.hidden) && !section.fixed;
    root.classList.toggle('advn-section-hidden',hidden);
    el.style.setProperty('--advn-block-bg',color(state.background));
    el.style.setProperty('--advn-block-ink',color(state.color));
    if (section.bg !== state.background) el.style.background = color(state.background) || section.inline.background;
    if (section.ink !== state.color) el.style.color = color(state.color) || section.inline.color;
    el.toggleAttribute('data-advn-text-color',Boolean(color(state.color)));
    section.bg = state.background;
    section.ink = state.color;
    for (const align of ['left','center','right']) el.classList.toggle('advn-align-'+align,state.align===align);
    const padding = state.spacing === 'compact' ? 'clamp(24px,4vw,54px)' : state.spacing === 'roomy' ? 'clamp(65px,10vw,145px)' : '';
    if (section.pad !== state.spacing) el.style.paddingBlock = padding || section.inline.padding;
    section.pad=state.spacing;
    if (section.key === 'top' || section.key === 'social') {
      const height = Number(state.scrollHeight);
      el.dataset.advnScrollHeight = height >= 125 && height <= 600 ? height : '';
      el.style.setProperty('--advn-scroll-height',el.dataset.advnScrollHeight ? height+'svh' : '');
    }
    for (const field of fields) syncField(field,state.fields?.[field.id]);
    if (section.key === 'header') {
      const desktopLinks = fields.filter(field=>field.kind==='link' && field.node.closest('nav'));
      mobileLinks.forEach((mobile,index)=>{
        const field=desktopLinks[index];
        const change=field && state.fields?.[field.id];
        if (mobile.label) mobile.label.textContent=change?.value ?? mobile.text;
        mobile.node.setAttribute('href',safeUrl(change?.href)||mobile.href);
      });
    }
    return hidden;
  }
  function restoreText(field) {
    if (field.preserved) {
      for (let i=0;i<field.preserved.length;i++) field.preserved[i].node.textContent=field.preserved[i].text;
      field.preserved=undefined;
    } else if (field.applied?.value !== undefined) field.node.replaceChildren(...field.originalNodes);
  }
  function setText(field, value) {
    const node = field.node;
    if (value === field.value || typeof value !== 'string') return;
    if (field.kind === 'link' || node.matches('button,legend')) {
      const w = document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      const kept = [];
      while (w.nextNode()) {
        const text = w.currentNode;
        if (text.textContent.trim().match(/[\p{L}\p{N}]/u) && !text.parentElement.closest('[aria-hidden=true],svg')) kept.push({node:text,text:text.textContent});
      }
      field.preserved=kept;
      if (kept.length) {
        kept[0].node.textContent=value;
        kept.slice(1).forEach(x=>x.node.textContent='');
      }
      return;
    }
    const accent = node.matches('h1,h2,h3') && field.originalNodes.find(child=>child.nodeType===1 &&
      (child.matches('em,i') || child.matches('span:not(.word-mask):not(.read-word)')));
    const lines = value.split('\n');
    const nodes = lines.flatMap((line,index)=>{
      let content = document.createTextNode(line);
      if (accent && index && index === lines.length-1) {
        const wrapper = accent.cloneNode(false);
        wrapper.textContent=line;
        content=wrapper;
      }
      return index ? [document.createElement('br'),content] : [content];
    });
    node.replaceChildren(...nodes);
  }
  function syncField(field, change) {
    if (JSON.stringify(field.applied) === JSON.stringify(change)) return;
    const node = field.node;
    if (field.kind === 'image') {
      node.setAttribute('src',safeUrl(change?.value,true)||field.value);
      if (change?.value && field.originalSrcset===undefined) field.originalSrcset=node.getAttribute('srcset');
      if (change?.value) node.removeAttribute('srcset');
      else if (field.originalSrcset) node.setAttribute('srcset',field.originalSrcset);
      if (change?.alt !== undefined) node.alt = change.alt;
      else if (field.applied?.alt !== undefined) node.alt = field.alt;
    } else if (field.kind === 'video') {
      const source = node.querySelector('source') || node;
      const next = safeUrl(change?.value,true)||field.value;
      if (next && source.getAttribute('src') !== next) {
        source.setAttribute('src',next);
        if (source !== node) {
          const type = next.match(/\.(mp4|webm)(?:[?#]|$)/i)?.[1]?.toLowerCase();
          if (type) source.setAttribute('type','video/'+type);
          else source.removeAttribute('type');
        }
        node.load();
      }
      if (change?.poster !== undefined || field.applied?.poster !== undefined) node.poster=safeUrl(change?.poster,true)||field.poster;
    } else {
      if (field.applied?.value !== change?.value) {
        restoreText(field);
        setText(field,change?.value);
      }
      if (field.kind === 'link' && field.href) node.setAttribute('href',safeUrl(change?.href)||field.href);
    }
    field.applied=change;
  }

  const baseTitle = document.title;
  const description = document.querySelector('meta[name=description]');
  const baseDescription = description?.content || '';
  const metaTags = [...document.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"],meta[property="og:description"],meta[name="twitter:description"]')].map(el=>({el,original:el.content}));
  const theme = document.createElement('style');
  document.head.append(theme);
  let toolbar;
  let inlineEdit;
  let lastOrder = '';
  function apply(draft) {
    const settings = draft?.pages?.[page] || {};
    const custom = settings.blocks || {};
    for (const [key,section] of sections) {
      if (key.startsWith('block-') && !custom[key]) {
        section.el.remove();
        sections.delete(key);
      }
    }
    for (const [key,block] of Object.entries(custom)) if (/^block-[a-z0-9-]+$/.test(key) && !sections.has(key)) newBlock(key,block.kind);
    const available = [...sections.values()].filter(section=>!section.fixed);
    const order = [...new Set([...(Array.isArray(settings.order)?settings.order:[]),...available.map(s=>s.key)])].filter(key=>sections.has(key)&&!sections.get(key).fixed);
    const visible = [];
    for (const section of sections.values()) {
      const state = section.fixed ? draft?.shared?.[section.key] : settings.sections?.[section.key];
      if (!syncSection(section,state) && !section.fixed) visible.push(section.key);
    }
    const orderKey = order.join('/');
    if (main && lastOrder !== orderKey) {
      const current = [...main.children].map(el=>el.dataset.advnSection || el.querySelector(':scope > [data-advn-section]')?.dataset.advnSection).filter(Boolean);
      if (current.join('/') !== orderKey) for (const key of order) main.append(sections.get(key).root());
      lastOrder=orderKey;
    }
    const seo = settings.seo || {};
    document.title=seo.title || baseTitle;
    let tag = description || document.querySelector('meta[data-advn-description]');
    if (!tag && seo.description) {
      tag=document.createElement('meta');
      tag.name='description';
      tag.dataset.advnDescription='';
      document.head.append(tag);
    }
    if (tag) tag.content=seo.description || baseDescription;
    for (const {el,original} of metaTags) el.content=(el.getAttribute('name')||el.getAttribute('property')).endsWith(':title') ? seo.title||original : seo.description||original;
    const accent = color(draft?.theme?.accent);
    const background = color(draft?.theme?.background);
    const foreground = color(draft?.theme?.foreground);
    theme.textContent = (accent ? ':root{--gold:'+accent+';--lime:'+accent+'} .site-header nav .hire,.hero .hero-explore .circle,.brief-builder .brief-submit,.footer-scene{background-color:'+accent+'} .hero.flower-scroll h1>span,.social-copy em{color:'+accent+'}' : '') +
      (background ? 'body,body.brand-subpage,body.order-page{background:'+background+'}' : '') +
      (foreground ? ':root{--white:'+foreground+'} body,body.brand-subpage,body.order-page{color:'+foreground+'}' : '');
    paintSelection();
    cancelAnimationFrame(refreshFrame);
    refreshFrame=requestAnimationFrame(()=>window.ScrollTrigger?.refresh());
    if (editing) send('advn-applied',{order,visible,sections:describe()});
  }
  function describe() {
    return [...sections.values()].map(({key,label,fixed,fields})=>({key,label,fixed,fields:fields.map(({id,kind,label,value,alt,href,poster})=>({id,kind,label,value,alt,href,poster}))}));
  }
  function paintSelection() {
    if (!editing) return;
    document.querySelectorAll('[data-advn-selected],[data-advn-field-selected]').forEach(el=>{
      el.removeAttribute('data-advn-selected');
      el.removeAttribute('data-advn-field-selected');
    });
    if (interact || !selection) {
      if (toolbar) toolbar.hidden=true;
      return;
    }
    const section = sections.get(selection.key);
    section?.el.setAttribute('data-advn-selected','');
    const field=section?.fields.find(field=>field.id===selection.id);
    field?.node.setAttribute('data-advn-field-selected','');
    if (toolbar && section) buildToolbar(section,field);
    placeTools();
  }
  if (!editing) {
    if (window.ADVN_EDITOR_DRAFT) apply(window.ADVN_EDITOR_DRAFT);
    return;
  }
  document.documentElement.classList.add('advn-editing');
  toolbar=document.createElement('div');
  toolbar.className='advn-canvas-tools';
  toolbar.dataset.advnCanvasUi='';
  toolbar.setAttribute('role','group');
  toolbar.setAttribute('aria-label','Selected section tools');
  toolbar.hidden=true;
  document.body.append(toolbar);

  function buildToolbar(section,field) {
    const label=section.el.dataset.advnLabel || section.label;
    const signature=[section.key,label,field?.id].join('/');
    if (toolbar.dataset.current===signature) return;
    toolbar.dataset.current=signature;
    toolbar.replaceChildren();
    const makeButton=(name,action)=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=name;
      if (action) button.addEventListener('click',action);
      toolbar.append(button);
      return button;
    };
    if (!section.fixed) {
      const move=makeButton('⠿',()=>send('advn-canvas-action',{key:section.key,action:'style'}));
      move.draggable=true;
      move.title='Drag to reorder this section';
      move.setAttribute('aria-label','Move section');
      move.addEventListener('dragstart',event=>{
        draggingSection=section.key;
        event.dataTransfer.effectAllowed='move';
        event.dataTransfer.setData('application/x-advn-block',JSON.stringify({key:section.key}));
      });
      move.addEventListener('dragend',()=>{draggingSection=null;clearDrop();});
    }
    const name=document.createElement('span');
    name.className='advn-tool-label';
    name.textContent=label;
    toolbar.append(name);
    const action=(action,id)=>send('advn-canvas-action',{key:section.key,action,id});
    if (field?.kind==='text' && canEditOnCanvas(field)) makeButton('Edit text',()=>openInlineEditor(section,field));
    else if (field && (field.kind==='image'||field.kind==='video')) makeButton('Replace',()=>action('media',field.id));
    else makeButton(field?.kind==='link'?'Edit link':'Content',()=>action('content',field?.id));
    makeButton('Style',()=>action('style'));
    if (main && section.key!=='footer') {
      const add=makeButton('+',()=>action('add'));
      add.className='advn-add-tool';
      add.setAttribute('aria-label','Add a block after '+label);
      add.title='Add a block after '+label;
    }
  }

  function currentBox(section,field) {
    const fieldBox=field?.node.getBoundingClientRect();
    if (fieldBox?.width && fieldBox.height && fieldBox.bottom>100 && fieldBox.top<innerHeight) return fieldBox;
    const sticky=section.el.querySelector(':scope > .hero-pin, :scope > .social-pin');
    return (sticky||section.el).getBoundingClientRect();
  }
  function clamp(value,min,max) { return Math.min(Math.max(value,min),Math.max(min,max)); }
  function placeTools() {
    if (!toolbar) return;
    const section=sections.get(selection?.key);
    const field=section?.fields.find(item=>item.id===selection.id);
    const hidden=interact || !section || inlineEdit || !section.el.getClientRects().length;
    if (hidden) { toolbar.hidden=true; return; }
    const rect=currentBox(section,field);
    toolbar.hidden=rect.bottom<=80 || rect.top>=innerHeight-40;
    if (toolbar.hidden) return;
    const header=document.querySelector('header.site-header')?.getBoundingClientRect();
    const topFloor=section.key==='header'?8:Math.max(8,Math.min(header?.bottom||8,innerHeight/3)+6);
    const desiredTop=section.key==='header'?rect.bottom+8:rect.top-toolbar.offsetHeight-6;
    toolbar.style.top=clamp(desiredTop,topFloor,innerHeight-toolbar.offsetHeight-8)+'px';
    toolbar.style.left=clamp(rect.left+8,8,innerWidth-toolbar.offsetWidth-8)+'px';
  }
  let placementFrame=0;
  function schedulePlacement() {
    if (placementFrame) return;
    placementFrame=requestAnimationFrame(()=>{
      placementFrame=0;
      placeTools();
      placeInlineEditor();
    });
  }
  addEventListener('scroll',schedulePlacement,{passive:true});
  addEventListener('resize',schedulePlacement);

  function canEditOnCanvas(field) { return field.kind==='text' && !field.node.matches('button,legend'); }
  function placeInlineEditor() {
    if (!inlineEdit) return;
    const {field,input}=inlineEdit;
    const rect=field.node.getBoundingClientRect();
    const height=clamp(rect.height+20,58,innerHeight*.57);
    const width=clamp(rect.width+18,165,innerWidth-16);
    input.style.width=width+'px';
    input.style.height=height+'px';
    input.style.left=clamp(rect.left-5,8,innerWidth-width-8)+'px';
    input.style.top=clamp(rect.top-5,8,innerHeight-height-8)+'px';
  }
  function finishInlineEditor(commit) {
    if (!inlineEdit) return;
    const {section,field,input,original}=inlineEdit;
    inlineEdit=undefined;
    const value=input.value;
    input.remove();
    if (commit && value!==original) send('advn-inline-text',{key:section.key,id:field.id,value});
    placeTools();
  }
  function openInlineEditor(section,field) {
    if (!canEditOnCanvas(field)) return;
    finishInlineEditor(true);
    selection={key:section.key,id:field.id};
    const input=document.createElement('textarea');
    const original=field.applied?.value ?? field.value;
    const font=getComputedStyle(field.node);
    input.className='advn-editor-text';
    input.dataset.advnCanvasUi='';
    input.setAttribute('aria-label','Edit '+field.label);
    input.title='Enter to save, Shift+Enter for a new line, Escape to cancel';
    input.value=original;
    input.maxLength=5000;
    Object.assign(input.style,{fontFamily:font.fontFamily,fontWeight:font.fontWeight,fontSize:font.fontSize,lineHeight:font.lineHeight,letterSpacing:font.letterSpacing});
    inlineEdit={section,field,input,original};
    document.body.append(input);
    placeInlineEditor();
    paintSelection();
    input.focus({preventScroll:true});
    input.select();
    input.addEventListener('blur',()=>finishInlineEditor(true));
    input.addEventListener('keydown',event=>{
      if (event.isComposing) return;
      if (event.key==='Escape' || (event.key==='Enter' && !event.shiftKey)) {
        event.preventDefault();
        finishInlineEditor(event.key!=='Escape');
      }
    });
  }
  function canvasTarget(element) {
    const target=element.closest('[data-advn-section],.mobile-nav');
    if (!target) return {};
    const section=sections.get(target.dataset.advnSection||'header');
    const field=section?.fields.find(item=>item.node===element)||section?.fields.find(item=>item.node.contains(element));
    return {section,field};
  }
  addEventListener('message', event=>{
    if (event.origin !== location.origin || event.source !== window.parent) return;
    const message=event.data;
    if (message.type==='advn-apply') apply(message.draft);
    if (message.type==='advn-interact') {
      finishInlineEditor(true);
      interact=Boolean(message.value);
      paintSelection();
    }
    if (message.type==='advn-select') {
      selection=message;
      paintSelection();
      if (message.scroll) {
        const section=sections.get(message.key);
        const element=section?.fields.find(field=>field.id===message.id)?.node || section?.el;
        if (element && element.getClientRects().length) element.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    }
  });
  document.addEventListener('click',event=>{
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[data-advn-canvas-ui]')) return;
    if (interact) {
      const link=event.target.closest('a[href]');
      if (!link) return;
      const raw=link.getAttribute('href');
      const url=new URL(raw,document.baseURI);
      if (raw.startsWith('#') || (url.origin===location.origin && url.pathname==='/'+page && url.hash)) {
        event.preventDefault();
        document.getElementById(url.hash.slice(1))?.scrollIntoView({block:'start'});
        return;
      }
      event.preventDefault();
      const target=url.pathname.split('/').pop() || 'index.html';
      if (url.origin===location.origin && sitePages.has(target)) send('advn-navigate',{target,hash:url.hash});
      else send('advn-notice',{text:'External links open on the exported website.'});
      return;
    }
    const {section,field}=canvasTarget(event.target);
    if (!section && !event.target.closest('a,button,input,select,textarea,label')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (section) send('advn-canvas-select',{key:section.key,id:field?.id});
  },true);
  document.addEventListener('dblclick',event=>{
    if (interact || !(event.target instanceof Element) || event.target.closest('[data-advn-canvas-ui]')) return;
    const {section,field}=canvasTarget(event.target);
    if (!section || !field) return;
    event.preventDefault();
    if (canEditOnCanvas(field)) openInlineEditor(section,field);
    else send('advn-canvas-action',{key:section.key,id:field.id,action:['image','video'].includes(field.kind)?'media':'content'});
  },true);
  document.addEventListener('keydown',event=>{
    if (interact || inlineEdit || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase()!=='z') return;
    event.preventDefault();
    send('advn-history',{redo:event.shiftKey});
  });
  document.addEventListener('submit',event=>{
    event.preventDefault();
    event.stopImmediatePropagation();
    send('advn-notice',{text:'Forms are disabled in the local editor.'});
  },true);
  const dropGuide=document.createElement('div');
  dropGuide.className='advn-drop-guide';
  dropGuide.dataset.advnCanvasUi='';
  dropGuide.hidden=true;
  document.body.append(dropGuide);
  let dropTarget;
  let dropBefore;
  let draggingSection;
  let dragFrame=0;
  function clearDrop() {
    dropTarget=undefined;
    dropGuide.hidden=true;
  }
  function getDrop(event) {
    if (interact || !event.dataTransfer?.types.includes('application/x-advn-block')) return null;
    return event.target instanceof Element ? event.target.closest('[data-advn-section]') : null;
  }
  document.addEventListener('dragover',event=>{
    const target=getDrop(event);
    if (!target) return clearDrop();
    event.preventDefault();
    event.dataTransfer.dropEffect=event.dataTransfer.effectAllowed==='copy'?'copy':'move';
    const margin=Math.min(110,innerHeight*.15);
    const velocity=event.clientY<margin?-16:event.clientY>innerHeight-margin?16:0;
    if (velocity && !dragFrame) dragFrame=requestAnimationFrame(()=>{
      window.scrollBy({top:velocity,behavior:'instant'});
      dragFrame=0;
    });
    if (target.dataset.advnSection===draggingSection) return clearDrop();
    if (dropTarget!==target) clearDrop();
    const rect=target.getBoundingClientRect();
    const top=Math.max(0,rect.top);
    const bottom=Math.min(innerHeight,rect.bottom);
    dropBefore=event.clientY<(top+bottom)/2;
    dropGuide.hidden=false;
    dropGuide.style.left=Math.max(8,rect.left)+'px';
    dropGuide.style.width=Math.min(innerWidth-16,rect.width)+'px';
    dropGuide.style.top=clamp(dropBefore?top:bottom-3,8,innerHeight-8)+'px';
    dropTarget=target;
  });
  document.addEventListener('dragleave',event=>{if(!event.relatedTarget) clearDrop();});
  document.addEventListener('drop',event=>{
    const target=getDrop(event);
    if (!target) return clearDrop();
    event.preventDefault();
    const before=dropBefore;
    clearDrop();
    try {
      const data=JSON.parse(event.dataTransfer.getData('application/x-advn-block'));
      send('advn-drop',{data,key:target.dataset.advnSection,before});
    } catch { /* The drop did not contain an editor block. */ }
  });
  send('advn-ready',{sections:describe(),seo:{title:baseTitle,description:baseDescription}});
})();
