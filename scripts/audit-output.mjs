import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
const terms=/claude|anthropic|chatgpt|openai|gemini|cursor|hallmark|trendyol|temu|obsidian|vault|REF-0|coding-style/gi;
for (const root of ['src','.vercel/output']) {
  const totals={root,text:0,other:0,nul:0,raw:{},findings:[],bundles:{}};
  for(const file of readdirSync(root,{recursive:true})){
    const path=join(root,file);
    if(!statSync(path).isFile())continue;
    if(!/^\.(?:astro|html?|[mc]?[jt]sx?|css|sql|json|svg|txt|xml|md)$/i.test(extname(file))){totals.other++;continue}
    totals.text++;
    const src=readFileSync(path,'utf8');
    totals.nul+=src.match(/\x00/g)?.length||0;
    if(/(?:AccountShell|avatar-crop).*\.js$/i.test(file))totals.bundles[file]=gzipSync(src).length;
    for(const match of src.matchAll(terms)){
      const key=match[0].toLowerCase();
      totals.raw[key]=(totals.raw[key]||0)+1;
      const context=src.slice(Math.max(0,match.index-15),match.index+20);
      if(key==='cursor' && (/cursor\s*:/i.test(context)||file.includes('node_modules')||/orders-repo|orders_|\.js$|\.mjs$/i.test(file)))continue;
      if(key==='temu' && /(?:execute|generate)Multiple|(?:complete|create)Multipart/i.test(context))continue;
      if(totals.findings.length<30)totals.findings.push({file,key,offset:match.index});
    }
  }
  console.log(JSON.stringify(totals));
  if(totals.nul||totals.findings.length)process.exitCode=1;
}
