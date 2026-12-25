// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach } from 'vitest';

/**
 * Like `beforeAll`, but as part of the first test that runs. Mutation testing cannot tell which tests
 * depend on code that ran before all of them, so it repeats the whole suite for every change to it.
 */
export function onceBeforeTests(prepare: () => void | Promise<void>): void {
  let ready = false;
  beforeEach(async () => {
    if (ready) return;
    ready = true;
    await prepare();
  });
}
