import { UPLOAD_PRESETS } from '@forge-cms/runtime';
import { createForgeHandler } from '@forge-cms/runtime/h3';
import { getRuntime, type ServerEnv } from '../../runtime';

// The whole HTTP API — content, auth, users, first-administrator setup — from one route.
export default createForgeHandler<ServerEnv>({
  getRuntime: (env) => getRuntime(env),
  // Without this an upload has no size or type limit.
  upload: UPLOAD_PRESETS.conservative,
  routes: {
    users: true,
    // The installation secret is a Worker binding, read per request.
    bootstrap: { secret: (env) => env.SETUP_TOKEN }
  }
});
