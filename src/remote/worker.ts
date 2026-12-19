// Cloudflare Worker entry: `export default { fetch }` over the web-standard handler. Bundled by `npm run build:remote`.
import { createRemoteHandler, type RemoteEnv } from './server.js';

const handle = createRemoteHandler();
export default { fetch: (request: Request, env: RemoteEnv) => handle(request, env) };
