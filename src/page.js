/* global __ASSETS_VERSION__ */
// HTML shell. Everything else is static files (served by Cloudflare Pages from /static).
//
// The interface files are addressed as /v/<version>/..., where <version> is a hash of their content
// (set at build time, see vite.config.js). A proxy in front of the app may tell browsers to keep
// script and style files for a long time; with the version in the address a new build is a new
// address, so an ordinary page refresh always gets the current interface.
export const ASSETS_VERSION = typeof __ASSETS_VERSION__ === 'string' ? __ASSETS_VERSION__ : 'dev'

export const PAGE = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Inventario</title>
<link rel="stylesheet" href="/v/${ASSETS_VERSION}/app.css">
</head>
<body>
<div id="app"></div>
<script type="module" src="/v/${ASSETS_VERSION}/app.js"></script>
</body>
</html>`
