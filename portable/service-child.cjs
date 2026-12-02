"use strict";
// This is the server process, not an extra launcher. Electron supplies its Node runtime.
// IPC disconnect also fires when the Electron parent crashes or is forcibly terminated.
const { pathToFileURL } = require('node:url');
const path = require('node:path');
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  process.emit('SIGTERM');
  setTimeout(() => process.exit(0), 3000).unref();
}
process.once('disconnect', shutdown);
process.on('message', message => { if (message?.type === 'vtuber-core:shutdown') shutdown(); });
import(pathToFileURL(path.resolve(__dirname, '../apps/pink-stage/server.mjs')).href)
  .catch(() => process.exit(1));
