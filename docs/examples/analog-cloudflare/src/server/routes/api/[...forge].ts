import { createForgeHandler } from '@forge-cms/runtime/h3';
import { getRuntime, type ServerEnv } from '../../runtime';

// The whole HTTP API — content, auth, users, first-administrator setup — from one route.
export default createForgeHandler<ServerEnv>({
  getRuntime: (env) => getRuntime(env),
  routes: {
    users: true,
    // The installation secret is a Worker binding, read per request.
    bootstrap: { secret: (env) => env.SETUP_TOKEN }
  }
});
