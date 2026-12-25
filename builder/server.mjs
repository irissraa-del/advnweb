import http from 'node:http';
import { createReadStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const editor = dirname(fileURLToPath(import.meta.url));
const root = dirname(editor);
const site = join(root, 'dist');
const workspace = join(root, '.advn-builder');
const media = join(workspace, 'media');
const draftFile = join(workspace, 'draft.json');
const port = Number(process.env.ADVN_BUILDER_PORT || 4190);
const pages = ['index.html', 'about.html', 'services.html', 'order-now.html', '404.html'];
const mediaTypes = new Set(['.jpg','.jpeg','.png','.webp','.gif','.avif','.mp4','.webm']);
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp',
  '.gif':'image/gif', '.avif':'image/avif', '.svg':'image/svg+xml', '.mp4':'video/mp4',
  '.webm':'video/webm', '.woff2':'font/woff2', '.pdf':'application/pdf'
};
const run = promisify(execFile);
await mkdir(media, { recursive: true });

function reply(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options':'nosniff' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
}
function inside(base, path) {
  const full = resolve(base, '.' + path);
  return full.startsWith(base + sep) ? full : null;
}
async function payload(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      const error = new Error('This file is too large.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readDraft() {
  try { return JSON.parse(await readFile(draftFile, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { version: 1, pages: {}, shared: {}, theme: {} };
  }
}
async function listMedia(dir, prefix = '') {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes:true })) {
    if (entry.name.startsWith('.')) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await listMedia(join(dir,entry.name), path+'/'));
    else if (entry.isFile() && mediaTypes.has(extname(entry.name).toLowerCase())) result.push(path);
  }
  return result;
}
function includeScripts(html, scripts) {
  const tags = scripts.map(src => '<script defer src="' + src + '"></script>').join('\n');
  return html.replace(/<\/body>/i, tags + '\n</body>');
}
function applyMetadata(html, seo) {
  if (!seo) return html;
  const encode = value => value.replace(/[&<>"']/g,char=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
  if (typeof seo.title === 'string' && seo.title.trim()) {
    const title = encode(seo.title.trim());
    html = html.replace(/<title>[^<]*<\/title>/i,()=>'<title>'+title+'</title>');
    html = html.replace(/(<meta (?:property|name)="(?:og|twitter):title" content=")[^"]*/gi,(_,prefix)=>prefix+title);
  }
  if (typeof seo.description === 'string' && seo.description.trim()) {
    const description = encode(seo.description.trim());
    const meta = '<meta name="description" content="'+description+'">';
    const pattern = /<meta name="description" content="[^"]*"\s*\/?\s*>/i;
    html = pattern.test(html) ? html.replace(pattern,()=>meta) : html.replace(/<\/head>/i,()=>meta+'\n</head>');
    html = html.replace(/(<meta (?:property|name)="(?:og|twitter):description" content=")[^"]*/gi,(_,prefix)=>prefix+description);
  }
  return html;
}
async function serveFile(req, res, path, downloadName) {
  if (!path) return reply(res, 404, 'File not found.', 'text/plain');
  let file;
  try { file = await stat(path); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return reply(res, 404, 'File not found.', 'text/plain');
    throw error;
  }
  if (!file.isFile()) return reply(res, 404, 'File not found.', 'text/plain');
  const headers = {
    'Content-Type': types[extname(path).toLowerCase()] || 'application/octet-stream',
    'Content-Length': file.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options':'nosniff'
  };
  if (downloadName) headers['Content-Disposition'] = 'attachment; filename="' + downloadName + '"';
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (range && file.size) {
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : file.size - 1, file.size - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range':'bytes */'+file.size });
      return res.end();
    }
    Object.assign(headers, { 'Accept-Ranges':'bytes', 'Content-Range':'bytes '+start+'-'+end+'/'+file.size, 'Content-Length':end-start+1 });
    res.writeHead(206, headers);
    if (req.method === 'HEAD') return res.end();
    return createReadStream(path, { start, end }).pipe(res);
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(path).pipe(res);
}

async function exportSite(req, res) {
  const temp = await mkdtemp(join(tmpdir(), 'advn-export-'));
  const copy = join(temp, 'site');
  const archive = join(temp, 'advn-website.zip');
  try {
    await mkdir(copy);
    await cp(site, join(copy, 'dist'), { recursive:true, filter:path=>basename(path)!=='.DS_Store' });
    await cp(join(root,'api'), join(copy,'api'), { recursive:true });
    await cp(join(root,'vercel.json'), join(copy,'vercel.json'));
    await cp(media, join(copy,'dist','assets','builder'), { recursive:true });
    const draft = await readDraft();
    const data = JSON.stringify(draft).replaceAll('<','\\u003c');
    await writeFile(join(copy,'dist','advn-edits.js'), 'window.ADVN_EDITOR_DRAFT = '+data+';\n');
    await cp(join(editor,'runtime.js'), join(copy,'dist','advn-layout.js'));
    for (const page of pages) {
      const path = join(copy,'dist',page);
      const html = applyMetadata(await readFile(path,'utf8'),draft.pages[page]?.seo);
      await writeFile(path, includeScripts(html, ['/advn-edits.js','/advn-layout.js']));
    }
    await run('zip',['-q','-r',archive,'dist','api','vercel.json'],{cwd:copy});
    const clean = () => void rm(temp,{recursive:true,force:true});
    res.once('close',clean);
    await serveFile(req,res,archive,'advn-website.zip');
  } catch (error) {
    await rm(temp,{recursive:true,force:true});
    throw error;
  }
}

const server = http.createServer(async (req,res) => {
  const hosts = ['127.0.0.1:'+port, 'localhost:'+port];
  if (!hosts.includes(req.headers.host)) return reply(res,403,{error:'Use the localhost address for this editor.'});
  const local = 'http://' + req.headers.host;
  try {
    const url = new URL(req.url,local);
    const path = decodeURIComponent(url.pathname);
    const method = req.method;
    if (!['GET','HEAD'].includes(method)) {
      if (req.headers.origin !== local) return reply(res,403,{error:'This action must come from the local editor.'});
      if (path === '/editor/draft' && method === 'PUT') {
        const draft = JSON.parse((await payload(req,2*1024*1024)).toString());
        if (draft?.version !== 1 || !draft.pages || !draft.shared || !draft.theme) return reply(res,400,{error:'Invalid draft file.'});
        const pending = join(workspace,randomUUID()+'.json');
        await writeFile(pending,JSON.stringify(draft,null,2)+'\n');
        await rename(pending,draftFile);
        return reply(res,200,{ok:true});
      }
      if (path === '/editor/upload' && method === 'POST') {
        const label = basename(url.searchParams.get('name')||'');
        const extension = extname(label).toLowerCase();
        if (!mediaTypes.has(extension)) return reply(res,400,{error:'Choose a JPG, PNG, WebP, AVIF, GIF, MP4, or WebM file.'});
        const content = await payload(req,40*1024*1024);
        if (!content.length) return reply(res,400,{error:'This file is empty.'});
        const name = (basename(label,extname(label)).toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,65)||'upload')+'-'+randomUUID().slice(0,8)+extension;
        await writeFile(join(media,name),content,{flag:'wx'});
        return reply(res,201,{path:'/assets/builder/'+name});
      }
      if (path === '/editor/export' && method === 'POST') return await exportSite(req,res);
      return reply(res,405,{error:'This local preview does not submit forms.'});
    }
    if (path === '/editor/draft') return reply(res,200,await readDraft());
    if (path === '/editor/media') {
      const files = await listMedia(join(site,'assets'));
      const uploads = await listMedia(media);
      return reply(res,200,{files:[...uploads.map(file=>'/assets/builder/'+file),...files.map(file=>'/assets/'+file)]});
    }
    if (path === '/' || path === '/editor/') return await serveFile(req,res,join(editor,'index.html'));
    if (['/editor/app.js','/editor/editor.css','/editor/runtime.js'].includes(path)) return await serveFile(req,res,join(editor,basename(path)));
    if (path.startsWith('/assets/builder/')) return await serveFile(req,res,inside(media,path.slice('/assets/builder'.length)));
    const page = path.startsWith('/preview/') ? path.slice('/preview/'.length) : '';
    if (pages.includes(page)) {
      const html = await readFile(join(site,page),'utf8');
      const withBase = html.replace(/<head>/i,'<head><base href="/">');
      return reply(res,200,includeScripts(withBase,['/editor/runtime.js']),'text/html; charset=utf-8');
    }
    return await serveFile(req,res,inside(site,path));
  } catch (error) {
    const status = error.status || (error instanceof SyntaxError || error instanceof URIError ? 400 : 500);
    if (status === 500) console.error(error.message);
    if (!res.headersSent) reply(res,status,{error:status === 500 ? 'The local editor could not finish that action.' : error.message});
    else res.end();
  }
});
server.on('error',error=>{
  console.error(error.code === 'EADDRINUSE'
    ? 'Port '+port+' is in use. Open http://localhost:'+port+'/ if the builder is already running.'
    : 'Could not start the local editor: '+error.message);
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>console.log('ADVN Builder: http://localhost:'+port+'/'));
