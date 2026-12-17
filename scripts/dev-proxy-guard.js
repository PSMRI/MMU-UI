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

// Guard for proxy.conf.js: the development proxy may only run for a local,
// development-configuration `ng serve` bound to a loopback address.

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]'];

const EXPLANATION =
  "This proxy rewrites Origin and Referer to impersonate the backend's own origin. " +
  "It is for a developer's local machine only.";

// Values of an option given as `--name value` or `--name=value` (and `-x value` / `-x=value`
// when the option has a short alias).
function optionValues(argv, longName, shortName) {
  const values = [];
  const flags = shortName ? [`--${longName}`, `-${shortName}`] : [`--${longName}`];
  argv.forEach((arg, index) => {
    for (const flag of flags) {
      if (arg === flag && index + 1 < argv.length) {
        values.push(argv[index + 1]);
      } else if (arg.startsWith(`${flag}=`)) {
        values.push(arg.slice(flag.length + 1));
      }
    }
  });
  return values;
}

function isSet(value) {
  return value !== undefined && value !== '' && value !== 'false' && value !== '0';
}

function refusalReasons(env, argv) {
  const reasons = [];
  if (isSet(env.CI)) {
    reasons.push('running in CI (CI is set)');
  }
  if (env.JENKINS_URL || (env.BUILD_ID && env.JENKINS_HOME)) {
    reasons.push('running in Jenkins');
  }
  if (env.NODE_ENV === 'production') {
    reasons.push('NODE_ENV is production');
  }
  for (const value of optionValues(argv, 'configuration', 'c')) {
    for (const name of value.split(',').map((part) => part.trim())) {
      if (name !== 'development') {
        reasons.push(`configuration "${name}" is not development`);
      }
    }
  }
  for (const host of optionValues(argv, 'host')) {
    if (!LOOPBACK_HOSTS.includes(host)) {
      reasons.push(`host "${host}" is not a loopback address`);
    }
  }
  return reasons;
}

function assertDevProxyAllowed(env = process.env, argv = process.argv) {
  const reasons = refusalReasons(env, argv);
  if (reasons.length > 0) {
    throw new Error(
      `[dev-proxy] Refusing to start the development proxy: ${reasons.join('; ')}. ${EXPLANATION}`
    );
  }
}

module.exports = { refusalReasons, assertDevProxyAllowed };
