import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir:'./tests', timeout:30_000, fullyParallel:true,
  webServer: process.env.PLAYWRIGHT_TARGET ? undefined : {
    command:'npm run preview -- --host 127.0.0.1',url:'http://127.0.0.1:4173',reuseExistingServer:true
  },
  use:{baseURL:process.env.PLAYWRIGHT_TARGET??'http://127.0.0.1:4173',trace:'retain-on-failure'},
  projects:[
    {name:'Chromium',use:{...devices['Desktop Chrome']}},
    {name:'WebKit iPad viewport',use:{...devices['iPad Pro 11']}},
  ],
});
