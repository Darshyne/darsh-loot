/**
 * One run at a time per scene, shortly after what asks for it: several changes in a row make one run. A change that comes while a run
 * is reading or writing asks for another one after it. Dropped (as it was before lot 5d), a trap switched on at that moment got no relay
 * on its trigger, and never went off on a creature entering.
 * @param {(scene: Scene) => Promise<any>} run  its own errors handled; a second run with nothing new must write nothing
 * @param {number} [delay]                      ms
 * @returns {(scene: Scene) => Promise<void>}   resolves once nothing is left to run
 */
export function perScene(run, delay=50) {
  const running = new Map();
  return scene => {
    const current = running.get(scene.id);
    if ( current ) { current.again = true; return current.done; }
    const state = { again: false, done: null };
    running.set(scene.id, state);
    state.done = (async () => {
      try {
        do {
          await new Promise(resolve => setTimeout(resolve, delay));
          state.again = false;   // what came until now is read by this run
          await run(scene);
        } while ( state.again );
      } finally { running.delete(scene.id); }
    })();
    return state.done;
  };
}
