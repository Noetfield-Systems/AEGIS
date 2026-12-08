import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export function applyMetadata(html,kind){
 const fr=kind==="aegis-fr",mcp=kind==="foundry";
 const host=mcp?"https://mcp.noetfield.com":"https://aegis.noetfield.com";
 const title=mcp?"MCP Foundry — Your API. Everywhere AI Works.":fr?"AEGIS — Assurance des décisions IA":"AEGIS Decision Assurance";
 const desc=mcp?"Build, test, publish and operate MCP servers from your APIs. Connect AI clients to approved tools and track usage. Official MCP Registry-listed.":fr?"Examinez les changements de politique, évaluez les systèmes d’IA touchés et reliez chaque constat technique à une preuve reproductible.":"Assess how policy changes affect AI systems, replay evaluations, and trace technical findings to reproducible evidence with AEGIS Decision Assurance.";
 const img=host+(fr?"/social-preview-fr.png":"/social-preview.png");
 const alt=mcp?"MCP Foundry: Turn APIs into AI capabilities.":fr?"AEGIS : Comprendre. Tracer l’impact.":"AEGIS: See the change. Trace the impact.";
 const site=mcp?"MCP Foundry":"AEGIS Decision Assurance";
 const canon=html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
 if(!canon||!canon.startsWith(host+"/")||!html.includes("</head>"))throw Error("Missing or unexpected canonical: "+canon);
 if(desc.length<100||desc.length>160)throw Error("Description length "+desc.length);
 const meta=(k,v,property=true)=>`<meta ${property?"property":"name"}="${k}" content="${v.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;")}">`;
 const props={"og:type":"website","og:site_name":site,"og:title":title,"og:description":desc,"og:url":canon,"og:image":img,"og:image:secure_url":img,"og:image:type":"image/png","og:image:width":"1200","og:image:height":"630","og:image:alt":alt,"og:locale":mcp?"en_US":fr?"fr_CA":"en_CA"};
 if(!mcp)props["og:locale:alternate"]=fr?"en_CA":"fr_CA";
 const tw={"twitter:card":"summary_large_image","twitter:title":title,"twitter:description":desc,"twitter:image":img,"twitter:image:alt":alt};
 // Date of the verified December 7 public social-preview edition (Pacific time).
 const tags=[meta("author","Noetfield Systems Inc.",false),meta("publisher","Noetfield Systems Inc.",false),meta("publish_date","2026-12-07",false),meta("article:published_time","2026-12-07"),meta("article:publisher","https://noetfield.com/"),meta("description",desc,false),...Object.entries(props).map(([k,v])=>meta(k,v)),...Object.entries(tw).map(([k,v])=>meta(k,v,false))];
 const clean=html.replace(/<meta\b[^>]*(?:name|property)="(?:description|author|publisher|publish_date|article:published_time|article:publisher|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/gi,"");
 return clean.replace("</head>","\n"+tags.join("\n")+"\n</head>");
}
// Apply only metadata to the exact public UI that the publisher has already selected.
export function promoteSocialPreview(assetDir,sourcePublic){
  for(const [name,kind] of [['commercial.html','aegis'],['commercial-fr.html','aegis-fr']]){
    const path=join(assetDir,name), original=readFileSync(path,'utf8');
    const updated=applyMetadata(original,kind);
    if(original.split('</head>')[1]!==updated.split('</head>')[1])throw Error('Public body changed');
    writeFileSync(path,updated);
  }
  for(const name of ['social-preview.png','social-preview-fr.png'])copyFileSync(join(sourcePublic,name),join(assetDir,name));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==4)throw Error('Usage: node social-preview.mjs <assets> <source public>');
  promoteSocialPreview(process.argv[2],process.argv[3]);
}
