const { chromium, firefox } = require('playwright');
exports.launch = () => process.env.KWSR_TEST_BROWSER === 'firefox'
  ? firefox.launch({ headless: true, firefoxUserPrefs: { 'accessibility.tabfocus': 7 } })
  : chromium.launch({ ...(process.env.KWSR_CHROMIUM_BINARY ? { executablePath: process.env.KWSR_CHROMIUM_BINARY } : {}), headless: true, args: ['--no-sandbox'] });
