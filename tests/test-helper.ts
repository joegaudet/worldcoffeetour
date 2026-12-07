import '@warp-drive/ember/install';
import Application from 'worldcoffeetour/app';
import config from 'worldcoffeetour/config/environment';
import * as QUnit from 'qunit';
import { setApplication } from '@ember/test-helpers';
import { setup } from 'qunit-dom';
import { install } from '@harnessed-ts/qunit';
import '@harnessed-ts/should/register-scoped';
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit';

export function start() {
  setApplication(
    Application.create({
      ...config.APP,
      rootElement: '#ember-testing',
      autoboot: false,
    }),
  );

  setup(QUnit.assert);
  // Harness `.should` checks count as QUnit assertions.
  install(QUnit);
  setupEmberOnerrorValidation();

  qunitStart();
}
