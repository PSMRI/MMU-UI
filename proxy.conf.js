// DEVELOPMENT ONLY - never run this on a shared, deployed or network-reachable server.
//
// Routes /<service>-api calls from the local UI (ng serve --proxy-config proxy.conf.js)
// to the DEV backend. It rewrites the Origin and Referer headers to the backend's own
// host so the backend treats each request as same-origin; that bypasses the backend's
// origin (CORS/Referer) checks, which is only acceptable on a developer's own machine.
// scripts/dev-proxy-guard.js enforces this: the proxy refuses to load in CI/Jenkins,
// with NODE_ENV=production, with a non-development --configuration, or with a
// non-loopback --host.
require('./scripts/dev-proxy-guard').assertDevProxyAllowed();

const TARGET = 'https://amritwprdev.piramalswasthya.org';

const onProxyReq = (proxyReq) => {
  proxyReq.setHeader('origin', TARGET);
  proxyReq.setHeader('referer', TARGET + '/');
};

module.exports = [
  {
    context: [
      '/common-api',
      '/mmu-api',
      '/admin-api',
      '/tm-api',
      '/scheduler-api',
      '/fhir-api',
      '/identity-api',
      '/aam-inventory',
    ],
    target: TARGET,
    secure: true,
    changeOrigin: true,
    onProxyReq,
  },
];
