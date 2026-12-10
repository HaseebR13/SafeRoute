// Exercise the website with independent browser sessions. The runner supplies an isolated API.
const { chromium } = require(process.env.SAFEROUTE_PLAYWRIGHT || 'playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const url = process.env.SAFEROUTE_TEST_URL,
  password = process.env.SAFEROUTE_TEST_PASSWORD;
(async () => {
  const browser = await chromium.connectOverCDP(process.env.SAFEROUTE_CDP);
  const errors = [];
  async function open(name, width = 1360) {
    const context = await browser.newContext({ viewport: { width, height: 880 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url);
    await page.getByLabel('Username', { exact: true }).fill(name);
    await page.getByPlaceholder('Enter your password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    return page;
  }
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  async function screen(page, name) {
    if (await button(page, 'Open navigation').isVisible()) await button(page, 'Open navigation').click();
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  }
  try {
    const p = await open('admin');
    await p.getByRole('heading', { name: 'Dispatch overview' }).waitFor();
    if (process.env.SAFEROUTE_AREA === 'liberty') {
      await p.getByText('Liberty Market · © OpenStreetMap contributors').waitFor();
      await button(p, 'New incident').click();
      await p.getByRole('dialog').getByRole('button', { name: 'Register incident' }).click();
      await button(p, 'Find recommendation').click();
      await p.getByText(/Fleet coverage if AMB-/).waitFor();
      await screen(p, 'Analytics');
      await button(p, 'Run comparison').click();
      await p.getByText('Fastest with coverage', { exact: true }).waitFor();
      await p.getByText('Fastest with coverage · call details').click();
      assert.equal(await p.locator('details[open] tbody tr').count(), 10);
      assert.deepEqual(errors, []);
      console.log('PASS: Liberty street map, incident coverage and ten-call replay in Chromium');
      return;
    }
    if (process.env.SAFEROUTE_SCREENSHOT_DIR)
      await p.screenshot({ path: process.env.SAFEROUTE_SCREENSHOT_DIR + '/overview.png' });
    await p.evaluate(() => document.fonts.ready);
    assert(await p.evaluate(() => [...document.fonts].some((f) => f.family === 'Inter' && f.status === 'loaded')), 'bundled Inter loaded');
    assert(await p.getByRole('navigation').locator('svg[data-slot="icon"]').count() > 0, 'Heroicons render in navigation');
    await button(p, 'Zoom in').click();
    await button(p, 'Fit network').click();
    await button(p, 'New incident').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Register incident' }).click();
    await p.getByRole('heading', { name: /SR-0001/ }).waitFor();
    await button(p, 'Find recommendation').click();
    await button(p, 'Confirm dispatch').click();
    await p.getByText('Awaiting', { exact: true }).waitFor();
    const h = await open('west', 390);
    await h.getByLabel('Free beds, excluding reservations').fill('-1');
    await button(h, 'Save capacity').click();
    await h.getByText('Enter a whole number from 0 to 1000.').waitFor();
    await button(h, 'Accept arrival').click();
    await h.getByText('Accepted', { exact: true }).waitFor();
    assert(
      await h.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'hospital layout fits mobile viewport',
    );
    const d = await open('driver', 390);
    await button(d, 'Acknowledge and depart').click();
    await button(d, 'Arrive at scene').click();
    await button(d, 'Start transport').click();
    await button(d, 'Arrive at hospital').click();
    assert(
      await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'driver layout fits mobile viewport',
    );
    await p.bringToFront();
    await button(p, 'Close incident').click();
    await p.getByText('Closed', { exact: true }).waitFor();
    console.log('PASS: independent dispatcher, hospital and driver browser sessions complete a handoff');
    await screen(p, 'Administration');
    await button(p, 'Add account').click();
    const dlg = p.getByRole('dialog');
    const accountPosts = [];
    const watchAccount = (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/admin/users')) accountPosts.push(r.url()); };
    p.on('request', watchAccount);
    await dlg.getByLabel('Username').fill('x');
    await dlg.getByRole('button', { name: 'Save account' }).click();
    await dlg.getByText(/Use 3–40 letters/).waitFor();
    assert.equal(accountPosts.length, 0, 'invalid account stays on the client');
    await dlg.locator('input[name=username]').fill('newdriver');
    await dlg.locator('input[name=password]').fill(password);
    await dlg.getByRole('combobox', { name: 'Role', exact: true }).selectOption('Driver');
    await dlg.getByRole('combobox', { name: 'Assigned ambulance' }).selectOption('AMB-03');
    await dlg.getByRole('button', { name: 'Save account' }).click();
    await p.getByText('newdriver', { exact: true }).waitFor();
    assert.equal(accountPosts.length, 1);
    p.off('request', watchAccount);
    await button(p, 'Network settings').click();
    await p.getByRole('combobox', { name: 'Model', exact: true }).selectOption('static');
    const savedModel = p.waitForResponse((r) => r.url().endsWith('/api/admin/model') && r.status() === 200);
    await button(p, 'Apply model').click();
    assert.equal((await (await savedModel).json()).model, 'static');
    await screen(p, 'Analytics');
    await p.getByLabel('First half-hour sample').fill('50');
    await button(p, 'Calculate average').click();
    await p.getByText('The last sample must follow or equal the first.').waitFor();
    await p.getByLabel('First half-hour sample').fill('0');
    await button(p, 'Calculate average').click();
    await p.getByText(/48 observations/).waitFor();
    await button(p, 'Run benchmark').click();
    await p.getByRole('cell', { name: 'Dijkstra', exact: true }).waitFor();
    await screen(p, 'Assistant');
    await button(p, 'Draft road collision at Liberty Market severity 4').click();
    await button(p, 'Cancel proposal').click();
    await p.getByText('Proposal cancelled', { exact: true }).waitFor();
    await screen(p, 'Overview');
    await screen(p, 'Assistant');
    await p.getByText('Proposal cancelled', { exact: true }).waitFor();
    assert.equal(await button(p, 'Confirm proposal').count(), 0);
    const message = p.getByRole('textbox', { name: 'Message' });
    await message.fill('Draft road collision at Liberty Market severity 2 or 4');
    await button(p, 'Send').click();
    await p.getByText('Please reply with one severity from 1 to 5.').waitFor();
    await message.fill('4');
    await button(p, 'Send').click();
    await button(p, 'Confirm proposal').click();
    await p.getByText('SR-0002 is Registered.').waitFor();
    await p.getByText('Proposal confirmed', { exact: true }).waitFor();
    assert.equal(await button(p, 'Cancel proposal').count(), 0);
    console.log('PASS: browser administration, analytics, chat clarification and proposal decisions');
    await p.route('**/api/chat', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Assistant unavailable' }) }),
    );
    await message.fill('Show queue');
    await button(p, 'Send').click();
    await button(p, 'Open incident form').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Register incident' }).click();
    await p.getByRole('heading', { name: /SR-0003/ }).waitFor();
    await p.unroute('**/api/chat');
    console.log('PASS: manual registration remains usable during an assistant outage');
    await p.setViewportSize({ width: 390, height: 844 });
    await screen(p, 'Overview');
    await p.getByRole('heading', { name: 'Dispatch overview' }).waitFor();
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overview fits mobile viewport',
    );
    if (process.env.SAFEROUTE_SCREENSHOT_DIR)
      await p.screenshot({ path: process.env.SAFEROUTE_SCREENSHOT_DIR + '/mobile.png' });
    console.log('PASS: mobile navigation and layout');
    assert.deepEqual(errors, []);
    console.log('PASS: no uncaught browser errors');
  } finally {
    if (process.env.SAFEROUTE_CLOSE_TEST_BROWSER === '1' && browser.isConnected()) {
      const session = await browser.newBrowserCDPSession();
      await session.send('Browser.close');
    }
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
