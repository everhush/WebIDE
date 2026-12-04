import { defineConfig } from '@playwright/test';
const real=process.env.WEBIDE_REAL_RUNTIME==='1';
export default defineConfig({testDir:'tests/e2e',grep:real?/@real/:/@smoke/,timeout:real?720000:30000,workers:1,use:{baseURL:'http://127.0.0.1:3000',browserName:'chromium',trace:'retain-on-failure'},reporter:[['list'],['html',{open:'never'}]],webServer:[{command:'node scripts/serve.mjs dist/demo 3000',url:'http://127.0.0.1:3000',reuseExistingServer:false},...(real?[{command:'node scripts/serve.mjs dist/runtime 3001',url:'http://127.0.0.1:3001',reuseExistingServer:false}]:[])]});
