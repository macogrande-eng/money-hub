# Money Hub

A static web app. This repo is public and holds code only: no data, tokens or keys.
Data is read from the private `life-hub-data` repo with a token kept on each device.
It reads Life Hub's files and writes only `data/money-hub.json`.

Bump the cache name in `sw.js` when app files change.

Bills are added, changed and removed through Life Hub's own `worker.js` (same site), so both apps follow the same rules.
