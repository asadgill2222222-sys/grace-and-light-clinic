import path from 'node:path';
import { readFile, readdir, stat } from 'node:fs/promises';
import { dependency } from './dependencies.mjs';
import { inspectContrast } from './contrast-render.mjs';
const { chromium } = (await dependency('playwright-core')).default;
import { pages, serve, mobile, executablePath, root, siteOrigin, decodeHero } from './server.mjs';

const widths = [360,390,430];
const files = [...pages, '404.html'];
const site = await siteOrigin();
const read = file => readFile(path.join(root, file), 'utf8');
const robots = await read('robots.txt');
const locations = [...(await read('sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
if (!/^User-agent: \*$/m.test(robots) || !/^Allow: \/$/m.test(robots) || /^Disallow:/mi.test(robots) ||
    robots.match(/^Sitemap: (\S+)$/m)?.[1] !== site + '/sitemap.xml' ||
    locations.length !== pages.length || pages.some(file => !locations.includes(site + '/' + (file === 'index.html' ? '' : file)))) {
  throw Error('Sitemap or robots file does not match the site');
}

const descriptions = new Set();
const issues = [];
const excludedTerms = [
  'AED', 'per day', 'daily rate', 'monthly rate', 'same day', 'same-day', '24/7', 'licensed', 'licence',
  'license', 'permit', 'certified', 'accredited', 'guarantee', 'warranty', 'award', 'No. 1', 'best in',
  'leading', 'our work', 'ves' + 'age', 'doctor', 'dr', 'physician', 'surgeon', 'dermatologist', 'nurse',
  'medical', 'medically', 'clinical', 'clinically', 'diagnose', 'diagnosis', 'cure', 'cures', 'heal',
  'heals', 'prescription', 'patient', 'patients', 'injectable', 'injectables', 'botox', 'filler',
  'fillers', 'fda', 'dha', 'permanent', 'permanently', 'painless', 'pain-free', 'results', 'outcome',
  'outcomes', 'guaranteed', 'flawless', 'transform', 'before and after', 'sessions', 'downtime',
  'registered', 'ministry', 'approved'
];
const blocked = new RegExp('\\b(?:' + excludedTerms.map(term => term.replaceAll('.', '\\.').replaceAll(' ', '\\s+')).join('|') + ')\\b', 'iu');
const reviewCount = /\d[\d,.]*\s*\+?\s*(?:Google\s+)?reviews\b|\breviews[\s:()–-]*\d|\b(?:reviewCount|ratingCount)\b/i;
const hours = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b|\b\d{1,2}\s*[ap]\.?m\.?\b|\b(?:opening hours|openingHours(?:Specification)?|open daily|open 24 hours)\b/i;
function scan(file, text) {
  const found = blocked.exec(text) || reviewCount.exec(text) || hours.exec(text) || /\p{Script=Arabic}/u.exec(text);
  if (found) issues.push(file + ' contains restricted text ' + found[0]);
}
const referenced = new Set();
for (const file of [...files, 'site.css', 'site.js']) {
  const source = await read(file);
  for (const [,name] of source.matchAll(/images\/([\w.-]+)/g)) referenced.add(name);
  const html = file.endsWith('.html');
  const clean = html ? source.replace(/\s(?:href|src|srcset|imagesrcset)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,'') : source;
  scan(file, clean);
  if (!html && /4\.9\b|ratingValue|aggregateRating|[★☆]/i.test(clean)) issues.push(file + ' contains a rating');
}
const published = await readdir(path.join(root, 'images'));
if (published.length !== referenced.size || published.some(name => !referenced.has(name))) {
  issues.push('Published image files differ from site references');
}
if ((await stat(path.join(root, 'images/whatsapp-preview.jpg'))).size >= 300000) issues.push('Oversized sharing image');

const {server, origin} = await serve();
let browser;

function inspectLayout() {
  const errors = [];
  const scope = document.querySelector('dialog[open]') || document.body;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth ||
      scope.scrollWidth > scope.clientWidth) errors.push('Horizontal overflow');
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    if (!node.textContent.trim() || node.parentElement.closest('script,style,svg')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (range.getBoundingClientRect().height && node.parentElement.checkVisibility() &&
        parseFloat(getComputedStyle(node.parentElement).fontSize) < 16) {
      errors.push('Small text: ' + node.textContent.trim());
    }
  }
  for (const el of scope.querySelectorAll('a,button,summary,input,select,textarea')) {
    if (!el.checkVisibility({visibilityProperty:true})) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 44 || rect.height < 44) errors.push('Small target: ' + el.outerHTML.slice(0,120));
  }
  const footer = document.querySelector('footer');
  for (const summary of footer.querySelectorAll('summary')) {
    if (summary.getBoundingClientRect().height < 56) errors.push('Small footer summary');
  }
  for (const link of footer.querySelectorAll('a')) {
    if (link.checkVisibility() && (link.scrollWidth>link.offsetWidth+1 || link.getBoundingClientRect().right>innerWidth || link.offsetHeight>55)) errors.push('Wrapped or clipped footer link');
    if (getComputedStyle(link).textDecorationLine.includes('underline')) errors.push('Footer underline at rest');
  }
  if (footer.querySelector('.big').scrollWidth > footer.querySelector('.big').clientWidth + 1) errors.push('Wordmark overflow');
  return errors;
}

// Scan the decoded text as well as the original source, including disclosures and accessible names.
function inspectCopy() {
  const errors = [];
  const body = document.body.cloneNode(true);
  body.querySelectorAll('style,script').forEach(node => node.remove());
  const textOf = el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode.textContent);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const visible = textOf(body);
  const metadata = [document.title, ...[...document.querySelectorAll('meta[content]')].map(el => el.content),
    ...[...document.querySelectorAll('script[type="application/ld+json"]')].map(el => el.textContent)];
  for (const el of document.querySelectorAll('*')) {
    for (const {name, value} of el.attributes) {
      if (/^(?:aria-|alt$|title$|data-(?:wide-)?alt$)/.test(name)) metadata.push(value);
    }
  }
  const text = [visible, ...metadata].join('\n');
  // The last four digits of the landline are part of the phone number.
  const years = visible.replaceAll('04 338 5558', '').match(/\b\d{4}\b/g) || [];
  if (years.some(year => year !== '2016')) errors.push('Unexpected year in page text');
  const name = 'Grace and Light Cosmetic Clinic LLC';
  if (body.querySelector('footer .footbar p')?.textContent !== name) errors.push('Missing legal name');
  if (location.pathname === '/contact.html') {
    if (body.querySelector('.contact h2')?.textContent !== name ||
        body.querySelector('.contact address')?.textContent !== 'Villa #3, Al Wasl Rd, Umm Al Sheif, Dubai') {
      errors.push('Contact name or address changed');
    }
    body.querySelector('.contact h2')?.remove();
  }
  body.querySelector('footer .footbar p')?.remove();
  if (/\bLLC\b/i.test([textOf(body), ...metadata].join(' '))) errors.push('Misplaced legal name');
  const rating = [...body.querySelectorAll('.closing p')].filter(p => p.textContent === '4.9 on Google');
  if (rating.length !== 1 || rating[0].children.length) errors.push('Rating must be plain closing text');
  rating[0]?.remove();
  if (/\b4\.9\b|[★☆]|aggregateRating|ratingValue|\b\d(?:\.\d+)?\s*(?:stars?|out of 5|on Google)\b/i.test(
    [textOf(body), ...metadata].join(' '))) errors.push('Rating outside closing text');
  return {text, errors};
}

async function inspectReferences({servicePage, site, pages}) {
  const errors = [];
  const urls = new Set();
  const missing = location.pathname === '/404.html';
  const canonical = site + (location.pathname === '/index.html' ? '/' : location.pathname);
  const links = document.querySelectorAll('link[rel=canonical]');
  if (links.length !== 1 || links[0]?.getAttribute('href') !== canonical) errors.push('Invalid canonical URL');
  if (missing !== !!document.querySelector('meta[name=robots][content*=noindex]')) errors.push('Invalid indexing directive');
  if (missing && !document.querySelector('.hero a[href="/"]')) errors.push('Missing return link');
  const preview = site + '/images/whatsapp-preview.jpg';
  function meta(key, expected) {
    const attr = key.startsWith('og:') ? 'property' : 'name';
    const tags = document.querySelectorAll('meta[' + attr + '="' + key + '"]');
    const value = tags[0]?.content;
    if (tags.length !== 1 || !value?.trim() || (expected !== undefined && value !== expected)) errors.push('Invalid ' + key);
    return value;
  }
  const description = meta('description');
  meta('theme-color', getComputedStyle(document.documentElement).getPropertyValue('--pearl').trim());
  meta('og:type', 'website');
  meta('og:site_name', 'Grace and Light Cosmetic Clinic');
  meta('og:url', canonical);
  meta('og:image:width', '1200');
  meta('og:image:height', '630');
  meta('og:image:alt');
  meta('twitter:card', 'summary_large_image');
  for (const name of ['og:', 'twitter:']) {
    meta(name + 'title', document.title);
    meta(name + 'description', description);
    meta(name + 'image', preview);
  }
  const tel = 'tel:+97143385558';
  const pin = 'https://www.google.com/maps/search/?api=1&query=Grace%20and%20Light%20Cosmetic%20Clinic%20Al%20Wasl%20Rd%20Umm%20Al%20Sheif%20Dubai';
  const account = 'https://www.instagram.com/graceandlightclinic/';
  const route = location.pathname.slice(1).replace(/\.html$/, '') || 'index';
  const actions = {
    '404':'book a consultation', index:'book a consultation', treatments:'ask about your treatments', 'your-visit':'plan my visit to the villa',
    'visit-guide':'ask about the visit guide', 'style-inspiration':'ask about the villa in Style inspiration',
    about:'learn more about your clinic', faq:'ask a question about booking', contact:'contact the clinic about a visit'
  };
  const request = servicePage ? 'ask about ' + document.querySelector('h1').textContent.trim() : actions[route];
  const message = "Hello Grace and Light Cosmetic Clinic, I'd like to " + request + '.';
  const address = "https://wa.me/971544552535?text=" + encodeURIComponent(message).replaceAll("'",'%27');
  for(const a of document.querySelectorAll('a[href*="wa.me"]')) {
    if(a.href!==address || new URL(a.href).searchParams.get('text')!==message) errors.push('WhatsApp number or message on '+route);
  }
  if(document.querySelector('[lang="ar"],[dir="rtl"]') || /[\u0600-\u06ff]/.test(document.documentElement.outerHTML)) errors.push('Expected English only');
  function checkReference(value, base, isLink = false) {
    let url;
    try {
      url = new URL(value, base);
    } catch {
      errors.push('Invalid URL ' + value);
      return;
    }
    if (url.protocol === 'tel:' && value !== tel) errors.push('Wrong landline');
    if (/wa\.me/i.test(value) && value !== address) errors.push('Wrong WhatsApp link');
    if (/instagram\.com/i.test(value) && value !== account) errors.push('Wrong Instagram profile');
    if (url.origin === site) url = new URL(url.pathname + url.search + url.hash, location.origin);
    if (isLink && url.origin !== location.origin && ![tel,pin,account,address].includes(url.href)) errors.push('Unverified link '+value);
    if (url.origin === location.origin) urls.add(url.href);
    else if (!isLink && !['data:', 'blob:'].includes(url.protocol)) errors.push('Remote asset ' + value);
  }
  for (const el of document.querySelectorAll('[src],[href],[srcset],[imagesrcset],meta[property="og:image"],meta[property="og:url"],meta[name="twitter:image"]')) {
    for (const key of ['src','href','srcset','imagesrcset','content']) {
      const value = el.getAttribute(key);
      if (!value) continue;
      const items = key.endsWith('srcset') ? value.split(',').map(item => item.trim().split(/\s+/)[0]) : [value];
      for (const item of items) {
        if (missing && !/^(?:\/|https?:\/\/|tel:|#)/.test(item)) errors.push('Relative path in 404 ' + item);
        checkReference(item, document.baseURI, el.tagName === 'A');
      }
    }
  }
  const visitedSheets = new Set();
  function inspectSheet(sheet) {
    if (visitedSheets.has(sheet)) return;
    visitedSheets.add(sheet);
    const base = sheet.href || document.baseURI;
    for (const rule of sheet.cssRules) {
      for (const match of rule.cssText.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/gi)) checkReference(match[1], base);
      if (rule.styleSheet) inspectSheet(rule.styleSheet);
    }
  }
  for (const sheet of document.styleSheets) inspectSheet(sheet);
  if (!missing) for(const el of document.querySelectorAll('.hero-copy,.hero-copy *:not(svg,path),header,header a,header button.toggle')){
    const style=getComputedStyle(el);
    if(style.backgroundColor!=='rgba(0, 0, 0, 0)' || style.backgroundImage!=='none' || style.boxShadow!=='none' || style.borderStyle!=='none') errors.push('Box behind '+el.tagName);
  }
  const floating = document.querySelector('a.float[hidden][inert]');
  if (!floating || floating.tagName!=='A' || document.querySelectorAll('.float').length!==1 || floating.getAttribute('href')!==address ||
      floating.getAttribute('aria-label')!=='Chat with Grace and Light Cosmetic Clinic on WhatsApp' ||
      !floating.querySelector('svg path') || floating.querySelector('button') ||
      floating.href !== document.querySelector('.closing .primary')?.href) errors.push('Floating WhatsApp anchor');
  const accounts=[...document.querySelectorAll('a[href*="instagram.com"]')];
  if(accounts.length!==(route==='contact'?3:2) || accounts.some(a=>a.href!==account || a.textContent!=='Instagram' || !a.closest('footer') && !(route==='contact' && a.closest('.contact')))) errors.push('Unexpected Instagram link');
  if(!document.querySelector('.closing .call') || document.querySelector('.closing .call').href!==tel ||
      !document.querySelector('.closing').innerText.includes('Opening times are confirmed on WhatsApp.')) errors.push('Missing booking information');
  if(!document.querySelector('footer .footbar a[href="tel:+97143385558"]') || document.querySelector('form')) errors.push('Footer number or form');
  const preloads = [...document.querySelectorAll('link[rel=preload][as=image]')];
  const sources = [...document.querySelectorAll('.hero source, .hero img')];
  if (preloads.length !== sources.length || preloads.filter(link => matchMedia(link.media || 'all').matches).length !== (missing ? 0 : 1)) {
    errors.push('Incorrect number of hero preloads');
  }
  for (const source of sources) {
    if (!preloads.some(link => link.fetchPriority === 'high' && link.imageSrcset === source.srcset &&
        link.imageSizes === source.sizes && (!source.media || link.media === source.media))) errors.push('Mismatched hero preload');
  }
  const fonts = [...document.querySelectorAll('link[rel=preload][as=font][type="font/woff2"][crossorigin]')];
  if (fonts.length !== 2 || !['body','display'].every(face =>
    fonts.some(link => link.href === location.origin + '/fonts/' + face + '.woff2'))) errors.push('Incorrect font preloads');
  if (document.styleSheets.length !== 1 || !document.querySelector('link[rel=stylesheet][href$="site.css"]') ||
      !document.querySelector('script[defer][src$="site.js"]')) errors.push('Unexpected CSS or script loading');
  if (document.querySelector('.hero :is(button,.primary,a[href^="tel:"],a[href^="https:"])')) errors.push('Unexpected hero action');
  if (document.querySelectorAll('.hero h1').length!==1 || document.querySelectorAll('.hero p').length!==1) errors.push('Hero structure');
  if (!document.querySelector('button.toggle[aria-controls="menu"][aria-expanded="false"][aria-label="Open menu"]') || !document.querySelector('dialog#menu')) errors.push('Menu contract');
  if (route==='your-visit' && document.querySelectorAll('.step').length!==8) errors.push('Booking sequence');
  if (route==='faq' && document.querySelectorAll('main details').length!==9) errors.push('Missing questions');
  const mark = '4.9 on Google';
  if (!document.querySelector('.closing').textContent.includes(mark) ||
      document.body.textContent.split(mark).length!==2 || /\d+\.\d+|[★☆]/.test(document.body.textContent.replace(mark,''))) errors.push('Unexpected rating');
  const primary = document.querySelector('.closing a.primary');
  if(!primary || primary.href!==address || !primary.textContent.includes('WhatsApp')) errors.push('Missing primary chat');
  const mapLinks = [...document.querySelectorAll('.closing a')].filter(link => link.hostname === 'www.google.com');
  if (!primary || !['Open in Google Maps','Read our reviews on Google'].every(label => mapLinks.some(link => link.textContent === label))) errors.push('Missing contact details');

  for(const el of document.querySelectorAll('footer summary')) if(el.getBoundingClientRect().height<44) errors.push('Small footer summary');
  for(const el of document.querySelectorAll('footer a')) if(getComputedStyle(el).textDecorationLine.includes('underline')) errors.push('Footer underline at rest');
  if(!document.querySelector('footer .big[aria-hidden="true"]')) errors.push('Missing decorative wordmark');
  const menuRoutes = [...document.querySelectorAll('#menu nav a')].map(a=>a.pathname);
  const order = pages.map(file => '/' + file);
  if(menuRoutes.join()!==order.join()) errors.push('Menu routes');
  for(const image of document.images){
    const hero=!!image.closest('.hero');
    if(!image.closest('picture') || !image.srcset || !image.sizes || /\bauto\b/.test(image.sizes) || !image.alt || !image.src.endsWith('.webp') ||
       !image.srcset.split(',').every(src => /\.webp\s+\d+w$/.test(src.trim())) ||
       !(+image.getAttribute('width') > 0 && +image.getAttribute('height') > 0)) errors.push('Incomplete image metadata');
    if(hero ? image.loading==='lazy'||image.fetchPriority!=='high' : image.loading!=='lazy'||image.decoding!=='async') errors.push('Image loading');
  }
  for(const el of document.querySelectorAll('.step picture')) {
    const r=el.getBoundingClientRect();
    if(el.closest('.step').querySelector('.caption').getBoundingClientRect().top < r.bottom-1) errors.push('Portrait must precede step copy');
    if(Math.abs(r.width/r.height-.8)>.015) errors.push('Step image aspect ratio');
  }
  if (servicePage) {
    for (const selector of ['.story','.included','.journey','.finishing','.audience','.faq-section','.enquiry','.closing']) {
      if (!document.querySelector(selector)) errors.push('Missing ' + selector);
    }
    if (document.querySelectorAll('.step').length !== 3 || document.querySelectorAll('.faq-section details').length !== 5 || document.querySelectorAll('.included li').length !== 3 || document.querySelectorAll('.reel li').length!==3) errors.push('Incomplete service sections');
    if (![...document.querySelectorAll('h2')].some(h => h.textContent === 'Who it’s for')) errors.push('Missing audience');
    const action = document.querySelector('.enquiry a');
    if (action?.href!==address || !action.textContent.includes('WhatsApp')) errors.push('Service booking action');
  }
  await Promise.all([...urls].map(async href => {
    const url = new URL(href);
    try {
      if (/\.(?:webp|jpg)$/.test(url.pathname)) {
        const image = new Image();
        image.src = href;
        await image.decode();
        if (url.pathname.endsWith('.jpg') && (image.naturalWidth !== 1200 || image.naturalHeight !== 630)) errors.push('Preview size');
        return;
      }
      const response = await fetch(url, {method:url.hash ? 'GET' : 'HEAD'});
      if (!response.ok) {
        errors.push('Missing ' + href);
      } else if (url.hash) {
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (!html.getElementById(decodeURIComponent(url.hash.slice(1)))) errors.push('Missing fragment ' + href);
      }
    } catch (error) {
      errors.push('Cannot check ' + href + ' (' + error.message + ')');
    }
  }));
  return errors;
}

async function inspectDetails(page, report, servicePage) {
  const details = await page.locator('details').all();
  if (servicePage && !details.length) report('Missing service FAQs');
  for (const item of details) {
    const summary = item.locator(':scope > summary');
    const name = await summary.textContent();
    const wasOpen = await item.evaluate(el => el.open);
    await summary.focus();
    await page.keyboard.press('Enter');
    if (await item.evaluate(el => el.open) === wasOpen) report('Enter failed on ' + name);
    await page.keyboard.press('Space');
    if (await item.evaluate(el => el.open) !== wasOpen) report('Space failed on ' + name);
  }
}

try {
  for (const [route,file,code] of [['/', 'index.html', 200], ['/missing/nested/page/', '404.html', 404]]) {
    const response = await fetch(origin + route);
    if (response.status !== code || await response.text() !== await readFile(path.join(root,file), 'utf8')) {
      issues.push('Wrong response for ' + route);
    }
  }
  browser = await chromium.launch({executablePath,args:['--no-sandbox']});
  for (const file of files) {
    const route = '/' + file;
    const servicePage = file.startsWith('treatments/');
    for (const width of widths) {
      const page = await browser.newPage(mobile(width));
      const report = message => issues.push(route + ' ' + width + ': ' + message);
      page.on('pageerror', error => report(error.message));
      page.on('console', msg => { if (msg.type() === 'error') report(msg.text()); });
      page.on('requestfailed', request => report('Failed request ' + request.url() + ' ' + request.failure()?.errorText));
      page.on('response', response => { if (response.status() >= 400) report(response.status() + ' ' + response.url()); });
      page.on('request', request => { if (new URL(request.url()).origin !== origin) report('Remote request ' + request.url()); });
      await page.goto(origin + route);
      await page.evaluate(() => document.fonts.ready);
      (await page.evaluate(inspectLayout)).forEach(report);
      if (file !== '404.html') await page.evaluate(decodeHero);
      (await page.evaluate(inspectReferences, {servicePage, site, pages})).forEach(report);
      const copy = await page.evaluate(inspectCopy);
      scan(route, copy.text);
      copy.errors.forEach(report);
      if (width === widths[0]) {
        const description = await page.locator('meta[name=description]').getAttribute('content');
        if (descriptions.has(description)) report('Duplicate meta description');
        descriptions.add(description);
      }
      (await page.evaluate(inspectContrast)).forEach(report);
      {
        for(const disclosure of await page.locator('details').all()) {
          const original = await disclosure.evaluate(el=>{const open=el.open;el.open=true;return open;});
          (await page.evaluate(inspectLayout)).forEach(report);
          (await page.evaluate(inspectContrast)).forEach(report);
          await disclosure.evaluate((el,open)=>el.open=open, original);
        }
      }
      const floating = page.locator('.float');
      if (await floating.isVisible() || !await floating.evaluate(el => el.inert)) report('Floating link active at the hero');
      if (file==='index.html') {
        await page.locator('.hero a[href="#story"]').click();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        if (!(await floating.isVisible()) || !await page.locator('header.past-hero').count()) report('Story link left hero in view');
      }
      await page.evaluate(() => scrollTo(0, document.querySelector('.hero').offsetHeight - 18));
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      if (await floating.isVisible() || !await floating.evaluate(el => el.inert)) report('Link active before hero fully out');
      await page.evaluate(() => scrollTo(0, document.querySelector('.hero').offsetHeight + 10));
      await floating.waitFor({state:'visible'});
      if (await floating.evaluate(el => el.inert || el.tagName!=='A' || el.offsetWidth < 44 || el.offsetHeight < 44 || !document.querySelector('header.past-hero') || !el.href.startsWith('https://wa.me/971544552535?text=') || el.href!==document.querySelector('.closing .primary').href || el.getBoundingClientRect().bottom>innerHeight-12 || el.getBoundingClientRect().right>innerWidth-12)) report('Invalid floating link or header after hero');
      if (width===390) {
        await page.emulateMedia({reducedMotion:'reduce'});
        if (file==='index.html') {
          for(const item of await page.locator('.preview details').all()) {
            await item.locator('summary').focus();
            if(!await item.evaluate(el=>el.open)) await page.keyboard.press('Enter');
            if(!await item.evaluate(el=>el.open && el.querySelector('a').pathname.startsWith('/treatments/') && el.querySelector('img').checkVisibility() && document.querySelectorAll('.preview details[open]').length===1)) report('Treatment disclosure');
          }
        }
        if (file==='style-inspiration.html') {
          const zoom=page.getByRole('button',{name:'Enlarge image 1'});
          await zoom.click();
          (await page.evaluate(inspectLayout)).forEach(report);
          (await page.evaluate(inspectContrast)).forEach(report);
          await page.keyboard.press('ArrowRight');
          if (await page.locator('#album picture').getAttribute('data-image')!=='detail-2') report('Album arrow');
          await page.getByRole('button',{name:'Previous image'}).click();
          if (await page.locator('#album picture').getAttribute('data-image')!=='detail-1') report('Album button');
          await page.keyboard.press('Escape');
          await page.waitForFunction(()=>document.querySelectorAll('.gallery picture').length===5 && document.activeElement===document.querySelector('.zoom'));
        }
      }
      if (servicePage && width===390) {
        await page.getByRole('button',{name:'Next detail'}).click();
        await page.waitForFunction(()=>document.querySelector('.reel').scrollLeft>100);
        await page.getByRole('button',{name:'Previous detail'}).click();
        await page.waitForFunction(()=>document.querySelector('.reel').scrollLeft<2);
      }
      await page.evaluate(()=>scrollTo(0,0));
      await floating.waitFor({state:'hidden'});
      if (!await floating.evaluate(el=>el.inert)) report('Floating link not inert on return');
      await page.locator('.closing .primary').evaluate(el => el.scrollIntoView({block:'start',behavior:'instant'}));
      await floating.waitFor({state:'visible'});
      await inspectDetails(page, report, servicePage);
      await page.evaluate(()=>scrollTo(0,0));
      await floating.waitFor({state:'hidden'});
      const toggle = page.getByRole('button',{name:'Open menu'});
      await toggle.click();
      if (!await page.getByRole('dialog').isVisible() || await toggle.getAttribute('aria-expanded') !== 'true') report('Menu failed to open');
      (await page.evaluate(inspectLayout)).forEach(report);
      (await page.evaluate(inspectContrast)).forEach(report);
      const menuItems=page.locator('#menu a,#menu button');
      await menuItems.last().focus();
      await page.keyboard.press('Tab');
      if(!await menuItems.first().evaluate(el=>el===document.activeElement)) report('Tab escaped menu');
      await page.keyboard.press('Shift+Tab');
      if(!await menuItems.last().evaluate(el=>el===document.activeElement)) report('Shift+Tab escaped menu');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('dialog[open]') && document.activeElement === document.querySelector('.toggle'));
      await page.close();
    }
    for(const width of [768,1280]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      await page.goto(origin + route);
      await page.evaluate(()=>document.fonts.ready);
      const errors = await page.evaluate(()=>{
        const failures=[];
        if (document.documentElement.scrollWidth>innerWidth) failures.push('Overflow');
        const visible = document.querySelector('footer .columns');
        if (document.querySelector('footer .big').scrollWidth>document.querySelector('footer .big').clientWidth+1) failures.push('Desktop wordmark width');
        if (visible.querySelectorAll(':scope > div').length!==3 || !visible.offsetHeight || document.querySelector('footer .compact').offsetHeight) failures.push('Desktop footer');
        for(const p of visible.querySelectorAll('p')) {
          const style=getComputedStyle(p);
          if(p.innerText!==p.innerText.toUpperCase() || style.letterSpacing!=='normal' || parseFloat(style.fontSize)<16) failures.push('Footer column headings');
        }
        for(const a of visible.querySelectorAll('a')) if(a.offsetHeight<44 || a.offsetWidth<44 || a.getBoundingClientRect().right>innerWidth+1 || getComputedStyle(a).textDecorationLine!=='none' || a.scrollWidth>a.offsetWidth+1) failures.push('Footer links');
        for(const [i,step] of [...document.querySelectorAll('.step')].entries()) {
          const img = step.querySelector('picture').getBoundingClientRect();
          const label = step.querySelector('.caption').getBoundingClientRect();
          if (Math.abs(img.width/img.height-.8)>.015 || (img.left<label.left)!==(i%2===0)) failures.push('Step layout');
        }
        return failures;
      });
      if(width===1280 && file==='index.html') {
        const entries=await page.locator('.preview details').all();
        if(entries.length!==5) errors.push('Home treatment count');
        for(const entry of entries) {
          await entry.locator('summary').focus();
          if (!await entry.evaluate(el=>el.open)) await page.keyboard.press('Enter');
          await entry.locator('a').focus();
          if(!await entry.evaluate(el=>el.open && el.querySelector('a').matches(':focus') && el.querySelector('picture') && el.querySelector('a').pathname.startsWith('/treatments/'))) errors.push('Service selection');
        }
      }
      issues.push(...errors.map(e=>route+' '+width+': '+e));
      await page.close();
    }
    if (servicePage) {
      const page = await browser.newPage({...mobile(390), javaScriptEnabled:false});
      await page.goto(origin + route);
      await inspectDetails(page, message => issues.push(route + ' without JavaScript: ' + message), true);
      await page.close();
    }
    console.log(route, widths.join('/'));
  }
} finally {
  await browser?.close();
  server.close();
}
console.log(issues.length ? issues.join('\n') : 'ALL OK at 360/390/430 on all ' + files.length + ' pages including 404. Checked metadata, copy, contacts, assets, links, contrast, layout, menus and keyboard access.');
process.exitCode = issues.length ? 1 : 0;
