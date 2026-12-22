/** Bench only: the browser console of both clients, for the whole run, through the bench's debugging ports: it goes on after a reload. */
export const OURS = ["dnd5e-combat", "darsh-loot"];
/** Core's own notice to the GM that it caught an error: once per page, so it is looked for over the whole run too. */
export const ALARM = /DAS a relevé une erreur|DAS recorded an error/;

/** Core's bug report and the connector listen to the console by wrapping it: they are on every line's way, and wrote none of them. */
const WRAPPERS = /\/modules\/(dnd5e-combat\/scripts\/runtime\/support\/debug\.mjs|foundry-connecteur-claude\/scripts\/test-commands\.js)/;
const callers = (text, stack) => `${text}\n${stack}`.split("\n").filter(l => !WRAPPERS.test(l)).join("\n");

/** Who wrote a console line: named by its text (Foundry's « Detected 1 package », a module's « id | » prefix), else by the first module of its call stack. */
export function sourceOf(text, stack="") {
  if ( /^\s*Foundry VTT \|/i.test(text) ) return "Foundry core";
  const named = text.match(/^\s*(?:%c)?([a-z0-9][\w-]*) \| /i)?.[1] ?? text.match(/\[Detected \d+ packages?: ([\w-]+)/)?.[1];
  if ( named ) return named;
  const all = callers(text, stack), module = all.match(/\/modules\/([^/]+)\//)?.[1];
  if ( module ) return module;
  if ( /\/systems\/dnd5e\//.test(all) ) return "dnd5e";
  return /https?:\/\/[^/]+\/(scripts|client|common)\//.test(all) ? "Foundry core" : "unknown";
}

/** The first place of each module and system the call went through, from the line outwards: the code that asked is often the second one. */
export function throughOf(text, stack="") {
  const places = new Map();
  for ( const [, id, path] of callers(text, stack).matchAll(/\/(?:modules|systems)\/([^/\s]+)\/([^\s)]+)/g) ) if ( !places.has(id) ) places.set(id, `${id}/${path}`);
  return [...places.values()];
}

/** The same line twice, whatever its ids and numbers. */
export const sameLine = text => text.split("\n")[0].replace(/\b[A-Za-z0-9]{16}\b/g, "#").replace(/\d+(\.\d+)?/g, "0").trim();

/** One row per line, client and step. `plain`: also seen on the plain scene, or before it, where no step is played. */
export function report(entries) {
  const quiet = new Set(entries.filter(e => e.quiet).map(e => `${e.who} ${sameLine(e.text)}`)), rows = new Map();
  for ( const entry of entries ) {
    const { who, level, text, step, source } = entry;
    const key = [who, level, step, source, sameLine(text)].join("|"), row = rows.get(key) ?? { who, level, source, step, plain: quiet.has(`${who} ${sameLine(text)}`), times: 0, through: entry.through ?? [], text: text.slice(0, 3000) };
    row.times++; rows.set(key, row);
  }
  return [...rows.values()];
}

/** Listens to both pages. `mark(step)` gives the lines heard since the last mark to that step. */
export async function listen(puppeteer, ports) {
  const entries = [], browsers = [];
  let open = 0;
  for ( const [who, port] of Object.entries(ports) ) {
    const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null });
    browsers.push(browser);
    const page = (await browser.pages()).find(p => /\/game/.test(p.url()));
    if ( !page ) throw new Error(`no Foundry page on the ${who}'s browser`);
    const add = (level, text, stack) => entries.push({ who, level, text, source: sourceOf(text, stack), through: throughOf(text, stack), step: null });
    page.on("pageerror", err => add("error", err?.stack ?? String(err), ""));
    page.on("console", msg => {
      const level = { error: "error", assert: "error", warn: "warning", warning: "warning" }[msg.type()];
      if ( !level ) return;
      const text = msg.args().map(a => { const o = a.remoteObject(); return o.description ?? String(o.value ?? o.type); }).join(" ") || msg.text();
      add(level, /^Failed to load resource/.test(text) ? `${text} ${msg.location()?.url ?? ""}` : text, [msg.location(), ...msg.stackTrace()].map(f => f?.url ? `${f.url}:${(f.lineNumber ?? 0) + 1}` : "").join("\n"));
    });
  }
  return {
    entries,
    mark: (step, quiet=false) => { for ( ; open < entries.length; open++ ) Object.assign(entries[open], { step, quiet }); },
    close: async () => { for ( const b of browsers ) await b.disconnect(); }
  };
}
