// Records the demo scenes with Playwright video, reusing the signed-in Chrome profile.
// Each scene runs in its own page so each gets its own .webm file in video/raw/.
import { chromium } from 'playwright';
import { renameSync, mkdirSync } from 'node:fs';

const SITE = 'https://one-atlas-prvq.atlassian.net';
const APP = '857e9b62-d0ca-4b29-b7f3-a8857d9376d3';
const ENV = process.env.ENV_ID; // production environment id
const DIR = new URL('./raw/', import.meta.url).pathname;
mkdirSync(DIR, { recursive: true });

const ctx = await chromium.launchPersistentContext(process.env.PROFILE, {
  channel: 'chrome', headless: false, viewport: { width: 1440, height: 900 },
  recordVideo: { dir: DIR, size: { width: 1440, height: 900 } },
});
for (const p of ctx.pages()) await p.close();

async function scene(name, fn) {
  const page = await ctx.newPage();
  try { await fn(page); } catch (e) { console.log(name, 'ERROR', e.message.slice(0, 200)); }
  const v = page.video();
  await page.close();
  renameSync(await v.path(), `${DIR}${name}.webm`);
  console.log('recorded', name);
}

const appFrame = (page) => page.frames().find((f) => f.url().includes('cdn.prod.atlassian-dev.net')) ?? page.mainFrame();
const dismissCookies = async (page) => page.getByRole('button', { name: 'Only necessary' }).click({ timeout: 3000 }).catch(() => {});
const smoothScroll = async (target, px, steps = 20) => {
  for (let i = 0; i < steps; i++) { await target.mouse.wheel(0, px / steps); await target.waitForTimeout(60); }
};

await scene('title', async (page) => {
  await page.goto(new URL('./slide.html#title', import.meta.url).href);
  await page.waitForTimeout(23000);
});

await scene('project', async (page) => {
  await page.goto(`${SITE}/jira/core/projects/QAD/apps/${APP}/${ENV}`, { waitUntil: 'domcontentloaded' });
  await dismissCookies(page);
  await page.waitForTimeout(9000);
  await appFrame(page).getByRole('button', { name: 'Load sample deviations' }).click();
  await page.waitForTimeout(40000);
  await page.mouse.move(900, 600);
  await smoothScroll(page, 900);
  await page.waitForTimeout(4000);
});

await scene('panel', async (page) => {
  await page.goto(`${SITE}/browse/QAD-3`, { waitUntil: 'domcontentloaded' });
  await dismissCookies(page);
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: 'View app actions' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('menuitem', { name: 'GxP investigation check' }).click();
  await page.waitForTimeout(14000);
  const panel = page.getByText('GxP investigation check', { exact: false }).locator('visible=true').last();
  await panel.scrollIntoViewIfNeeded().catch(() => {});
  await page.mouse.move(700, 600);
  await page.waitForTimeout(5000);
  await smoothScroll(page, 700, 30);
  await page.waitForTimeout(6000);
  await smoothScroll(page, 700, 30);
  await page.waitForTimeout(6000);
});

await scene('rovo', async (page) => {
  await page.goto(`${SITE}/browse/QAD-3`, { waitUntil: 'domcontentloaded' });
  await dismissCookies(page);
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: 'Ask Rovo' }).click();
  await page.waitForTimeout(5000);
  const sw = page.locator('button, [role=button]').filter({ hasText: /^\s*Rovo\s*$/ }).locator('visible=true');
  if (await sw.count()) await sw.last().click(); else await page.mouse.click(1240, 97);
  await page.waitForTimeout(2500);
  await page.getByPlaceholder('Search agents').fill('GxP');
  await page.waitForTimeout(3000);
  await page.getByText('GxP Deviation Investigator').locator('visible=true').first().click();
  await page.waitForTimeout(4000);
  await page.getByText('Is this deviation investigation ready', { exact: false }).locator('visible=true').first().click();
  await page.waitForTimeout(85000);
});

await scene('close', async (page) => {
  await page.goto(new URL('./slide.html#close', import.meta.url).href);
  await page.waitForTimeout(21000);
});

await ctx.close();
