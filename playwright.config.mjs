import {defineConfig} from '@playwright/test';

export default defineConfig({
 testDir:'./tests/browser',
 testMatch:'academic-release-gate.spec.mjs',
 reporter:[['list'],['html',{open:'never'}]],
 timeout:240000,
 workers:1
});
