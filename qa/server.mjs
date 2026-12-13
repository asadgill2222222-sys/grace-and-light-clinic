import http from 'node:http';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const executablePath = '/usr/bin/google-chrome';
export async function siteOrigin() {
  const home = await readFile(path.join(root, 'index.html'), 'utf8');
  const url = new URL(home.match(/<link rel="canonical" href="([^"]+)"/)?.[1]);
  if (!/^https?:$/.test(url.protocol) || url.href !== url.origin + '/') throw Error('Invalid Home canonical');
  return url.origin;
}
export const pages = [
  'index.html', 'treatments.html', 'treatments/laser-hair-removal.html', 'treatments/facials.html',
  'treatments/skin-rejuvenation.html', 'treatments/pigmentation-care.html', 'treatments/acne-care.html',
  'your-visit.html', 'visit-guide.html', 'style-inspiration.html', 'about.html', 'faq.html', 'contact.html'
];
export const artifactName = route => route.replace(/\.html$/, '').replaceAll('/', '-');
export const mobile = width => ({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
export const reports = path.join(root, 'qa', 'reports');
export async function captureDir(prefix) {
  await mkdir(reports, {recursive:true});
  return mkdtemp(path.join(reports, prefix + '-'));
}

const mime = {
  html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript',
  webp:'image/webp', woff2:'font/woff2', svg:'image/svg+xml', jpg:'image/jpeg',
  txt:'text/plain', xml:'application/xml'
};

export async function serve() {
  const html = (await readdir(root)).filter(name => name.endsWith('.html') && name !== '404.html');
  const treatments = (await readdir(path.join(root,'treatments'))).filter(name => name.endsWith('.html'));
  const actual = [...html, ...treatments.map(name => 'treatments/' + name)];
  if (actual.length !== pages.length || actual.some(file => !pages.includes(file))) {
    throw Error('Update the QA page list to match the site');
  }
  const missing = await readFile(path.join(root, '404.html'));
  const {headers} = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!/^(?:(?:treatments\/)?[\w-]+\.html|site\.(?:css|js)|favicon\.svg|robots\.txt|sitemap\.xml|fonts\/[\w-]+\.woff2|images\/[\w-]+\.(?:webp|jpg))$/.test(file)) {
        throw Error('Outside published site');
      }
      let data = await readFile(path.join(root, file));
      // Exercise the same cache and security rules as the static deployment.
      for (const rule of headers) {
        if (new RegExp('^' + rule.source + '$').test(pathname)) {
          for (const {key, value} of rule.headers) res.setHeader(key, value);
        }
      }
      const type = mime[path.extname(file).slice(1)];
      if (/^(text\/|image\/svg|application\/xml)/.test(type)) {
        res.setHeader('Vary', 'Accept-Encoding');
        if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
          data = gzipSync(data);
          res.setHeader('Content-Encoding', 'gzip');
        }
      }
      res.writeHead(200, {'content-type':type, 'content-length':data.length});
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(404, {'content-type':mime.html, 'content-length':missing.length});
      res.end(req.method === 'HEAD' ? undefined : missing);
    }
  });
  // Bind directly so concurrent runs cannot claim the same port.
  for (let port = 47361; port <= 48999; port++) {
    try {
      server.listen(port, '127.0.0.1');
      await once(server, 'listening');
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || port === 48999) throw error;
    }
  }
  return {server, origin:'http://127.0.0.1:' + server.address().port};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {origin} = await serve();
  console.log(origin);
}

// Evaluated in the browser by the two photo checks.
export async function decodeHero() {
  const hero = document.querySelector('.hero img');
  await Promise.all([document.fonts.ready, hero.decode()]);
  const src = new URL(hero.currentSrc);
  const preload = [...document.querySelectorAll('link[rel=preload][as=image]')]
    .find(link => matchMedia(link.media || 'all').matches);
  const source = [...hero.closest('picture').querySelectorAll('source')].find(s => matchMedia(s.media).matches) || hero;
  if (preload?.imageSrcset !== source.srcset || preload.imageSizes !== source.sizes || preload.fetchPriority !== 'high') {
    throw Error('Hero and preload differ at ' + innerWidth + 'px on ' + location.pathname);
  }
  const candidates = preload.imageSrcset.split(',').map(item => new URL(item.trim().split(/\s+/)[0], document.baseURI).href);
  if (!hero.naturalWidth || !candidates?.includes(src.href) || src.origin !== location.origin ||
      !/^\/images\/[\w-]+\.webp$/.test(src.pathname)) throw Error('Invalid hero image ' + src.href);
}
