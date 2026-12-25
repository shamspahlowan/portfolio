// Every shape and particle of the 3D, as plain numbers. It takes a moment, so it runs off the main thread (build.worker.ts).
import { buildCampus, dustCampus } from './campus';
import { buildChair, buildMind } from './chair';
import { buildChip } from './chip';
import { buildParticles } from './geometry';
import { buildApp, buildLexis } from './lexis';
import { buildSolid } from './solid';
import { buildDrone, buildSwarm } from './swarm';

export interface Order { count: number; fine: boolean; ink: [number, number][][] }

export function buildAll({ count, fine, ink }: Order) {
  const data = buildParticles(count), campus = buildCampus(), mind = buildMind(data.info);
  return {
    data, mind, campus, grains: { campus: dustCampus(data.info, campus) }, swarm: buildSwarm(data.info, mind.chair), app: buildApp(data.info, ink),
    solid: buildSolid(fine ? 1 : 0.55), chip: buildChip(), chair: buildChair(fine ? 1 : 0.6), lexis: buildLexis(), drone: buildDrone(fine ? 1 : 0.5),
  };
}
export type Built = ReturnType<typeof buildAll>;

export function buildAway(order: Order): Promise<Built> {
  return new Promise<Built>((done, fail) => {
    const worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Built>) => { worker.terminate(); done(e.data); };
    worker.onerror = (e) => { worker.terminate(); fail(e); };
    worker.postMessage(order);
  }).catch(() => buildAll(order)); // no worker here, so do it the slow way
}
