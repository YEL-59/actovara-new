/** Stands in for ../seed in live builds, so no demo records are shipped. See next.config.mjs. */
import type * as Demo from '../seed';

export const MOCK_DB_VERSION: number = 0;
export const DEMO_SHARE_TOKENS: typeof Demo.DEMO_SHARE_TOKENS = {};
export const DEMO_SHARE_PASSWORD = '';
export const DEMO_ACTION_LINK_TOKEN = '';

export const buildSeed: typeof Demo.buildSeed = () => {
  throw new Error('Demo data is not part of this build.');
};
