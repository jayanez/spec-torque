import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareLifecycleRoundTrip } from '../src/node/lifecycle-round-trip.js';

export { makeRoundTrip } from '../src/node/lifecycle-round-trip.js';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareLifecycleRoundTrip(process.argv.slice(2));
}
