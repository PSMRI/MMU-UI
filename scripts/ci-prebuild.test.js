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

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { ALLOWED_VARS, buildContext, validate, main } = require('./ci-prebuild');

const DUMMY_KEY = 'a'.repeat(64);
const EMPTY_KEY_MESSAGE = 'SESSION_STORAGE_ENC_KEY is empty - aborting build';

function validEnv(overrides = {}) {
  return Object.assign(
    {
      COMMON_API_BASE: 'https://example.org/common-api/',
      COMMON_API_OPEN_SYNC: 'https://example.org/common-api/',
      IDENTITY_API_BASE: 'https://example.org/identity-api/',
      INVENTORY_UI: 'https://example.org/inventory/',
      TM_API_BASE: 'https://example.org/tm-api/',
      MMU_API_BASE: 'https://example.org/mmu-api/',
      MMU_UI_BASE: 'https://example.org/mmu/',
      SCHEDULER_API_BASE: 'https://example.org/scheduler-api/',
      SCHEDULER_UI_BASE: 'https://example.org/scheduler/',
      ADMIN_API_BASE: 'https://example.org/admin-api/',
      SERVER_IP: '',
      SWYMED_IP: '10.0.0.1',
      IOT_API_BASE: 'http://127.0.0.1:8085/ezdx-hub-connect-srv',
      SESSION_STORAGE_ENC_KEY: DUMMY_KEY,
      FHIR_API_BASE: 'https://example.org/fhir-api/',
      SITE_KEY: 'dummy-site-key',
      CAPTCHA_CHALLENGE_URL: 'https://challenges.example.org/api.js',
      ENABLE_CAPTCHA: 'true',
      SITE_ID: '3',
      TRACKER_URL: 'https://analytics.example.org/',
      TRACKING_PLATFORM: 'ci',
      TRACKING_ENABLED: 'true',
      CONSENT_ENABLED: 'false',
      CONSENT_API_BASE: '',
    },
    overrides
  );
}

const errorsFor = (overrides) => validate(buildContext(validEnv(overrides)));

test('buildContext copies only allowlisted variables', () => {
  const ctx = buildContext(validEnv({ EVIL: 'x', PATH: '/usr/bin' }));
  assert.equal(ctx.EVIL, undefined);
  assert.equal(ctx.PATH, undefined);
  assert.equal(ctx.MMU_API_BASE, 'https://example.org/mmu-api/');
  assert.deepEqual(Object.keys(ctx).sort(), Object.keys(ALLOWED_VARS).sort());
});

test('buildContext falls back to defaults for missing variables', () => {
  const ctx = buildContext({});
  assert.equal(ctx.ENABLE_CAPTCHA, false);
  assert.equal(ctx.SITE_ID, '3');
  assert.equal(ctx.TRACKING_PLATFORM, 'ci');
  assert.equal(ctx.TRACKING_ENABLED, 'true');
  assert.equal(ctx.CONSENT_ENABLED, 'false');
  assert.equal(ctx.SESSION_STORAGE_ENC_KEY, '');
});

test('the default values themselves pass validation apart from the key', () => {
  assert.deepEqual(validate(buildContext({})), [EMPTY_KEY_MESSAGE]);
});

test('validate returns no errors for a valid environment', () => {
  assert.deepEqual(errorsFor({}), []);
});

test('validate accepts http URLs (offline/laptop deployments)', () => {
  assert.deepEqual(errorsFor({ MMU_API_BASE: 'http://192.168.1.10/mmu-api/' }), []);
});

test('validate accepts boolean values given as booleans', () => {
  const ctx = buildContext(validEnv());
  ctx.ENABLE_CAPTCHA = false;
  ctx.TRACKING_ENABLED = true;
  assert.deepEqual(validate(ctx), []);
});

for (const key of ['', '   ']) {
  test(`validate rejects session storage key ${JSON.stringify(key)}`, () => {
    assert.deepEqual(errorsFor({ SESSION_STORAGE_ENC_KEY: key }), [EMPTY_KEY_MESSAGE]);
  });
}

test('validate rejects a session storage key missing from the environment', () => {
  const env = validEnv();
  delete env.SESSION_STORAGE_ENC_KEY;
  assert.deepEqual(validate(buildContext(env)), [EMPTY_KEY_MESSAGE]);
});

for (const name of [
  'COMMON_API_BASE',
  'INVENTORY_UI',
  'TRACKER_URL',
  'CAPTCHA_CHALLENGE_URL',
  'COMMON_API_OPEN_SYNC',
  'CONSENT_API_BASE',
]) {
  for (const bad of ['not a url', 'ftp://example.org/', 'javascript://x']) {
    test(`validate rejects ${name}=${JSON.stringify(bad)}`, () => {
      assert.deepEqual(errorsFor({ [name]: bad }), [`${name}: not a valid http(s) URL`]);
    });
  }
}

test('validate allows empty optional URLs', () => {
  assert.deepEqual(errorsFor({ CONSENT_API_BASE: '', IOT_API_BASE: '' }), []);
});

for (const good of ['10.0.0.1', 'swymed.example.org', 'host.example.org:8443', 'https://sync.example.org/']) {
  test(`validate accepts *_IP value ${JSON.stringify(good)}`, () => {
    assert.deepEqual(errorsFor({ SERVER_IP: good, SWYMED_IP: good }), []);
  });
}

for (const bad of ['bad host!', '@@', 'ftp://example.org/']) {
  test(`validate rejects *_IP value ${JSON.stringify(bad)}`, () => {
    assert.deepEqual(errorsFor({ SWYMED_IP: bad }), [
      'SWYMED_IP: not a valid host name, IP address or URL',
    ]);
  });
}

for (const name of ['ENABLE_CAPTCHA', 'CONSENT_ENABLED', 'TRACKING_ENABLED']) {
  for (const bad of ['yes', '1', '1;alert(1)']) {
    test(`validate rejects ${name}=${JSON.stringify(bad)}`, () => {
      assert.deepEqual(errorsFor({ [name]: bad }), [`${name}: must be true or false`]);
    });
  }
}

for (const bad of ['3a', '-1', '3.5', ' 3']) {
  test(`validate rejects SITE_ID=${JSON.stringify(bad)}`, () => {
    assert.deepEqual(errorsFor({ SITE_ID: bad }), ['SITE_ID: must be a number']);
  });
}

test('validate accepts TRACKING_PLATFORM tokens', () => {
  assert.deepEqual(errorsFor({ TRACKING_PLATFORM: 'matomo_prod-1' }), []);
});

for (const bad of ['a b', 'a;b', 'a.b']) {
  test(`validate rejects TRACKING_PLATFORM=${JSON.stringify(bad)}`, () => {
    assert.deepEqual(errorsFor({ TRACKING_PLATFORM: bad }), [
      'TRACKING_PLATFORM: must contain only letters, digits, - or _',
    ]);
  });
}

for (const bad of ["a'b", 'a"b', 'a`b', 'a<b', 'a>b', 'a\nb', 'a\rb', 'a\\b']) {
  test(`validate rejects illegal character in ${JSON.stringify(bad)}`, () => {
    assert.deepEqual(errorsFor({ SITE_KEY: bad }), ['SITE_KEY: contains an illegal character']);
  });
}

test('validate reports an illegal character instead of a format error', () => {
  assert.deepEqual(errorsFor({ COMMON_API_BASE: "https://x.org/'" }), [
    'COMMON_API_BASE: contains an illegal character',
  ]);
});

test('validate collects every error and never echoes values', () => {
  const errors = errorsFor({
    SESSION_STORAGE_ENC_KEY: '',
    TM_API_BASE: 'not-a-url-SECRET123',
    ENABLE_CAPTCHA: 'maybe',
    SITE_ID: 'x99',
  });
  assert.equal(errors.length, 4);
  for (const message of errors) {
    assert.ok(!message.includes('SECRET123'));
    assert.ok(!message.includes('maybe'));
    assert.ok(!message.includes('x99'));
  }
});

test('main writes environment.ci.ts with only allowlisted values when valid', (t) => {
  const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-prebuild-'));
  t.after(() => fs.rmSync(outputDirectory, { recursive: true, force: true }));

  const exitCode = main(validEnv({ EVIL: 'INJECTED_MARKER' }), outputDirectory);

  assert.equal(exitCode, 0);
  const output = fs.readFileSync(path.join(outputDirectory, 'environment.ci.ts'), 'utf-8');
  assert.ok(output.includes("const MMU_API =  'https://example.org/mmu-api/';"));
  assert.ok(output.includes(`const sessionStorageEncKey = '${DUMMY_KEY}';`));
  assert.ok(output.includes('const enableCaptcha = true;'));
  assert.ok(!output.includes('INJECTED_MARKER'));
});

test('main returns 1, reports errors and writes nothing when invalid', (t) => {
  const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-prebuild-'));
  t.after(() => fs.rmSync(outputDirectory, { recursive: true, force: true }));
  const messages = [];
  t.mock.method(process.stderr, 'write', (message) => messages.push(message));

  const exitCode = main(validEnv({ SESSION_STORAGE_ENC_KEY: '' }), outputDirectory);

  assert.equal(exitCode, 1);
  assert.deepEqual(messages, [`[ci-prebuild] ${EMPTY_KEY_MESSAGE}\n`]);
  assert.equal(fs.existsSync(path.join(outputDirectory, 'environment.ci.ts')), false);
});

test('running the script directly exits 1 without writing when the key is empty', () => {
  const generatedFile = path.join(__dirname, '../src/environments/environment.ci.ts');
  const before = fs.existsSync(generatedFile) ? fs.readFileSync(generatedFile, 'utf-8') : null;

  const result = spawnSync(process.execPath, [path.join(__dirname, 'ci-prebuild.js')], {
    env: { PATH: process.env.PATH, SESSION_STORAGE_ENC_KEY: '' },
    encoding: 'utf-8',
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[ci-prebuild\] SESSION_STORAGE_ENC_KEY is empty - aborting build/);
  const after = fs.existsSync(generatedFile) ? fs.readFileSync(generatedFile, 'utf-8') : null;
  assert.equal(after, before);
});
