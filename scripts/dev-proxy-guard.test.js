/*
 * AMRIT – Accessible Medical Records via Integrated Technology
 * Integrated EHR (Electronic Health Records) Solution
 *
 * Copyright (C) "Piramal Swasthya Management and Research Institute"
 *
 * This file is part of AMRIT.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see https://www.gnu.org/licenses/.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { refusalReasons, assertDevProxyAllowed } = require('./dev-proxy-guard');

const SERVE = ['node', 'ng', 'serve', '--proxy-config', 'proxy.conf.js'];
const serve = (...args) => SERVE.concat(args);

const ALLOWED_ARGS = [
  [],
  ['-c', 'development'],
  ['--configuration', 'development'],
  ['--configuration=development'],
  ['-c=development'],
  ['--host', 'localhost'],
  ['--host=127.0.0.1'],
  ['--host', '::1'],
  ['--host', '[::1]'],
  ['--port', '4202'],
];

for (const args of ALLOWED_ARGS) {
  test(`allows ng serve ${args.join(' ') || '(no options)'}`, () => {
    assert.deepEqual(refusalReasons({}, serve(...args)), []);
  });
}

for (const value of ['false', '0', '']) {
  test(`allows CI=${JSON.stringify(value)}`, () => {
    assert.deepEqual(refusalReasons({ CI: value }, serve()), []);
  });
}

const REFUSED_ENV = [
  [{ CI: 'true' }, 'running in CI (CI is set)'],
  [{ CI: '1' }, 'running in CI (CI is set)'],
  [{ JENKINS_URL: 'https://jenkins.example.org/' }, 'running in Jenkins'],
  [{ BUILD_ID: '42', JENKINS_HOME: '/var/jenkins' }, 'running in Jenkins'],
  [{ NODE_ENV: 'production' }, 'NODE_ENV is production'],
];

for (const [env, reason] of REFUSED_ENV) {
  test(`refuses with ${JSON.stringify(env)}`, () => {
    assert.deepEqual(refusalReasons(env, serve()), [reason]);
  });
}

test('BUILD_ID alone (without JENKINS_HOME) is not treated as Jenkins', () => {
  assert.deepEqual(refusalReasons({ BUILD_ID: '42' }, serve()), []);
});

const REFUSED_ARGS = [
  [['-c', 'production'], 'configuration "production" is not development'],
  [['--configuration=ci'], 'configuration "ci" is not development'],
  [['-c=test'], 'configuration "test" is not development'],
  [['--configuration', 'development,production'], 'configuration "production" is not development'],
  [['--host', '0.0.0.0'], 'host "0.0.0.0" is not a loopback address'],
  [['--host=192.168.1.5'], 'host "192.168.1.5" is not a loopback address'],
];

for (const [args, reason] of REFUSED_ARGS) {
  test(`refuses ng serve ${args.join(' ')}`, () => {
    assert.deepEqual(refusalReasons({}, serve(...args)), [reason]);
  });
}

test('an option given last without a value is ignored', () => {
  assert.deepEqual(refusalReasons({}, serve('--host')), []);
});

test('several conditions are all reported in one call', () => {
  const reasons = refusalReasons({ CI: 'true', NODE_ENV: 'production' }, serve('-c', 'production', '--host', '0.0.0.0'));
  assert.equal(reasons.length, 4);
});

test('assertDevProxyAllowed returns undefined when allowed', () => {
  assert.equal(assertDevProxyAllowed({}, serve()), undefined);
});

test('assertDevProxyAllowed throws with every reason and the explanation', () => {
  assert.throws(
    () => assertDevProxyAllowed({ CI: 'true' }, serve('--host', '0.0.0.0')),
    (error) => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.startsWith('[dev-proxy] Refusing to start the development proxy:'));
      assert.ok(error.message.includes('running in CI (CI is set)'));
      assert.ok(error.message.includes('host "0.0.0.0" is not a loopback address'));
      assert.ok(
        error.message.includes(
          "This proxy rewrites Origin and Referer to impersonate the backend's own origin. It is for a developer's local machine only."
        )
      );
      return true;
    }
  );
});

test('assertDevProxyAllowed reads process.env and process.argv by default', (t) => {
  const saved = {};
  for (const name of ['CI', 'JENKINS_URL', 'BUILD_ID', 'JENKINS_HOME', 'NODE_ENV']) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  assert.equal(assertDevProxyAllowed(), undefined);
  process.env.NODE_ENV = 'production';
  assert.throws(() => assertDevProxyAllowed(), /NODE_ENV is production/);
});

const PROXY_CONF = path.join(__dirname, '..', 'proxy.conf.js');
const INSPECT = `
const config = require(${JSON.stringify(PROXY_CONF)});
const entry = config[0];
const headers = {};
entry.onProxyReq({ setHeader: (name, value) => { headers[name] = value; } });
process.stdout.write(JSON.stringify({
  isArray: Array.isArray(config),
  length: config.length,
  context: entry.context,
  hasTarget: typeof entry.target === 'string' && entry.target.length > 0,
  secure: entry.secure,
  changeOrigin: entry.changeOrigin,
  originIsTarget: headers.origin === entry.target,
  refererIsTarget: headers.referer === entry.target + '/',
}));
`;

const runProxyConf = (env) =>
  spawnSync(process.execPath, ['-e', INSPECT], {
    env: Object.assign({ PATH: process.env.PATH }, env),
    encoding: 'utf-8',
  });

test('proxy.conf.js loads unchanged on a developer machine', () => {
  const result = runProxyConf({});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    isArray: true,
    length: 1,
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
    hasTarget: true,
    secure: true,
    changeOrigin: true,
    originIsTarget: true,
    refererIsTarget: true,
  });
});

test('proxy.conf.js refuses to load in CI', () => {
  const result = runProxyConf({ CI: 'true' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /\[dev-proxy\] Refusing to start the development proxy/);
  assert.equal(result.stdout, '');
});
