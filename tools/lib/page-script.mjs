/**
 * Code run in the GM's page, however long it takes. The connector cuts a command after 10 s whatever `waitMs` asks for
 * (`banc-de-test/ECRIRE-UN-SCENARIO.md`), so the code is started there, and « is it done? » is asked again until it is.
 */
const SLICE = 5000, WAIT = 9000;
let jobs = 0;

/**
 * @param {object} ctx  the scenario's context
 * @param {string} tools  declarations put before each code
 * @param {() => object} common  arguments given to each code
 * @returns {(code: string, extra?: object, timeoutMs?: number) => Promise<*>}  `code`, the body of an async function, must return a value
 */
export function pageScript(ctx, tools, common) {
  return async (code, extra, timeoutMs=60000) => {
    const id = `dasJob${++jobs}`, end = Date.now() + timeoutMs;
    const ask = async (start, args) => {
      const r = await ctx.call("run-script", { waitMs: WAIT, args: { ...args, dasJob: id }, code: `${start}
        const job = globalThis[args.dasJob];
        if ( !job ) return { lost: true };
        for ( const stop = Date.now() + ${SLICE}; !job.done && (Date.now() < stop); ) await new Promise(r => setTimeout(r, 20));
        if ( job.done ) delete globalThis[args.dasJob];
        return { done: job.done, value: job.value, error: job.error };` });
      if ( !r?.result ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    let state = await ask(`${tools}
      const started = globalThis[args.dasJob] = { done: false };
      (async () => { ${code}
      })().then(value => { started.value = value; }, err => { started.error = String(err?.stack ?? err); }).finally(() => { started.done = true; });`, { ...common(), ...extra });
    while ( !state.done && !state.lost && (Date.now() < end) ) state = await ask("", {});
    if ( state.lost ) throw new Error("script: the GM's page was reloaded before it ended");
    if ( !state.done ) throw new Error(`script: not done after ${timeoutMs / 1000} s`);
    if ( state.error ) throw new Error(`script: ${state.error.slice(0, 300)}`);
    if ( state.value === undefined ) throw new Error("script: it returned nothing");
    return state.value;
  };
}
