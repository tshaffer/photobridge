// Runs ExtendScript in Photoshop through osascript, as the prototype does.
// Every script here opens its own documents and closes only those, by ID.
import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export const APP = "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app";
export const ROOT = join(homedir(), "PhotoBridgeTrials", "stage-c");
export const LOG = join(ROOT, "log");
mkdirSync(LOG, { recursive: true });

export function log(test: string, entry: Record<string, unknown>) {
  appendFileSync(join(LOG, `${test}.jsonl`), JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}

// Minimal JSON for ExtendScript, which has none.
const PRELUDE = `
function J(v){ if(v===null||v===undefined) return 'null'; var t=typeof v;
 if(t==='number'||t==='boolean') return String(v); if(t==='string') return '"'+v.replace(/\\\\/g,'\\\\\\\\').replace(/"/g,'\\\\"').replace(/\\n/g,'\\\\n').replace(/\\r/g,'')+'"';
 if(v instanceof Array){ var a=[]; for(var i=0;i<v.length;i++) a.push(J(v[i])); return '['+a.join(',')+']'; }
 var o=[]; for(var k in v) if(v.hasOwnProperty(k)) o.push(J(k)+':'+J(v[k])); return '{'+o.join(',')+'}'; }
function docById(id){ for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===id) return app.documents[i]; return null; }
function closeId(id){ var d=docById(id); if(d) d.close(SaveOptions.DONOTSAVECHANGES); }
function docInfo(d){ var p=null; try{ p=d.colorProfileName; }catch(e){}
 return {id:d.id,name:d.name,width:d.width.as('px'),height:d.height.as('px'),bits:String(d.bitsPerChannel),mode:String(d.mode),profile:p,layers:d.layers.length}; }
function main(){ %BODY% }
var __r; try { __r = main(); } catch(e) { __r = J({error: String(e), line: e.line}); } __r;
`;

export function runJsx(body: string, timeoutSec = 300): Promise<string> {
  const js = PRELUDE.replace("%BODY%", body);
  const script = `on run argv
  with timeout of ${timeoutSec} seconds
    tell application "${APP}" to do javascript (item 1 of argv)
  end timeout
end run`;
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/osascript", ["-e", script, js], { timeout: (timeoutSec + 30) * 1000, maxBuffer: 64 << 20 },
      (err, stdout, stderr) => (err ? reject(new Error(`${err.message} ${stderr}`)) : resolve(stdout.trim())));
  });
}

export async function jsx<T = any>(body: string, timeoutSec = 300): Promise<T> {
  const out = await runJsx(body, timeoutSec);
  const v = JSON.parse(out);
  if (v && typeof v === "object" && "error" in v) throw new Error(`JSX: ${v.error} (line ${v.line})`);
  return v as T;
}

export const q = (s: string) => JSON.stringify(s);

/** Names and IDs of all open documents, for the "Ted's documents untouched" check. */
export async function openDocs(): Promise<{ id: number; name: string; saved: boolean }[]> {
  return jsx(`var a=[]; for(var i=0;i<app.documents.length;i++){ var d=app.documents[i]; var s=null; try{s=d.saved;}catch(e){} a.push({id:d.id,name:d.name,saved:s}); } return J(a);`);
}
