import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { pages, reports, serve, mobile, executablePath, artifactName, decodeHero } from './server.mjs';

const routes = process.argv.slice(2);
const targets = routes.length ? routes : pages;
if (targets.some(route => !pages.includes(route))) throw Error('Unknown screenshot route');
const out = path.join(reports, 'shots');
await mkdir(out, {recursive:true});
const {server, origin} = await serve();
let browser;
try {
  browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  for (const file of targets) {
    const page = await browser.newPage({...mobile(390), reducedMotion:'reduce'});
    await page.goto(origin + '/' + file);
    await page.evaluate(decodeHero);
    await page.evaluate(async () => {
      scrollTo(0,0);
      // Settle every image before capturing, including the Home disclosures.
      // Only the screenshot context loads them eagerly.
      for (const image of document.images) image.loading = 'eager';
      await Promise.all([...document.images].map(image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (scrollY || innerWidth !== 390 || innerHeight !== 844) throw Error('Incorrect mobile viewport');
    });
    const name = artifactName(file) + '-390-fold.png';
    await page.screenshot({path:path.join(out, name), scale:'css', animations:'disabled'});
    console.log(name);
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
