import { defineEventHandler } from 'h3';
import { handleCreate, UPLOAD_PRESETS } from '@forge-cms/runtime';
import { apiContext } from '../../../context';
import { getServerRuntime } from '../../../runtime';

export default defineEventHandler(async (event) => {
  const runtime = await getServerRuntime();
  // ForgeCMS applies no upload limit unless the route names one. The preset bounds the file (10 MiB) and
  // the request, and accepts raster images and PDF whose leading bytes match their declared type.
  // `requireAuth` checks the session before any of the body is read; drop it if a collection of yours
  // accepts anonymous creates.
  return handleCreate(apiContext(event, 'collection'), {
    runtime,
    requireAuth: true,
    allowedRoles: ['admin', 'editor'],
    upload: UPLOAD_PRESETS.conservative
  });
});
