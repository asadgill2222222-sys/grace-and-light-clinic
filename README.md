# Grace and Light Cosmetic Clinic

Grace and Light Cosmetic Clinic is an independent clinic in a single villa on Al Wasl Road, Umm Al Sheif, Dubai. Visitors can explore five treatments, prepare for a visit and ask the clinic about a consultation on WhatsApp.

## Pages

| Page | File |
| --- | --- |
| Home | [index.html](index.html) |
| Treatments | [treatments.html](treatments.html) |
| Laser hair removal | [treatments/laser-hair-removal.html](treatments/laser-hair-removal.html) |
| Facials | [treatments/facials.html](treatments/facials.html) |
| Skin rejuvenation | [treatments/skin-rejuvenation.html](treatments/skin-rejuvenation.html) |
| Pigmentation care | [treatments/pigmentation-care.html](treatments/pigmentation-care.html) |
| Acne care | [treatments/acne-care.html](treatments/acne-care.html) |
| Your visit | [your-visit.html](your-visit.html) |
| Visit guide | [visit-guide.html](visit-guide.html) |
| Style inspiration | [style-inspiration.html](style-inspiration.html) |
| About | [about.html](about.html) |
| FAQ & booking | [faq.html](faq.html) |
| Contact | [contact.html](contact.html) |

## Before sharing

- **The owner has not yet confirmed the WhatsApp number, +971 54 455 2535.** It is absent from Google Maps. Confirm the number with the owner before sharing the site. On a phone, check that each WhatsApp link opens the right chat with the intended message.
- Check that Call reaches the clinic landline on **04 338 5558**. Confirm Villa #3 on Al Wasl Road, the [Maps search](https://www.google.com/maps/search/?api=1&query=Grace%20and%20Light%20Cosmetic%20Clinic%20Al%20Wasl%20Rd%20Umm%20Al%20Sheif%20Dubai) and the [Instagram profile](https://www.instagram.com/graceandlightclinic/) with the owner.
- Ask the owner to review the treatment descriptions, illustrative photographs, founding year and closing rating. The clinic confirms opening times directly on WhatsApp.
- Check the [sharing preview](images/whatsapp-preview.jpg) in a message draft and repeat the mobile audit after deployment.

## Deploy on Vercel

Import the GitHub repository with its root as the project directory. Select **Other** for the framework, leave the install and build commands empty and use `.` for the output directory. [vercel.json](vercel.json) sets the static hosting options, security headers and caching rules. [.vercelignore](.vercelignore) excludes documentation, scripts, QA files and local reports.

The configured origin is `https://grace-and-light-clinic.vercel.app`. Home uses `/` and the other pages keep their `.html` paths. The [404 page](404.html) uses root-relative paths for its assets and navigation so it also works on nested URLs. It has a `noindex` directive and is excluded from [sitemap.xml](sitemap.xml).

### Change the site origin

Run the following command in the repository root with the new HTTP or HTTPS origin. Omit credentials, paths, queries and fragments.

```sh
node scripts/set-site-url.mjs https://example.com
```

The script reads the current origin from the canonical link in [index.html](index.html). It updates the root pages, all five pages under `treatments/`, the 404, [robots.txt](robots.txt), the sitemap and this README. Running it again with the same origin leaves the files untouched. Redeploy to publish the change.

## Mobile loading

- Each page preloads its matching WebP hero at high priority. Home switches to the wide photograph at 768 pixels.
- All photographs have alt text, dimensions and explicit responsive sizes. Below the hero, images load lazily and decode asynchronously.
- [site.css](site.css) contains the palette, type scale and layout. Both local WOFF2 fonts preload and use `font-display: swap`. [site.js](site.js) runs after the browser parses the HTML.
- HTML, CSS and JavaScript revalidate on each visit. Images, fonts and the favicon are cached for a year. Give replacements new filenames and update their references together.

## Local verification

Run the commands below from the repository root. Use Node.js, Chrome, Hallmark and Python 3 with Pillow and NumPy. The local `qa/node_modules` symlink supplies the browser and audit packages. In a fresh clone, link an existing installation or run `npm install --prefix qa --no-save --package-lock=false playwright-core puppeteer-core lighthouse chrome-launcher`. Check the Chrome executable in [qa/server.mjs](qa/server.mjs).

```sh
node qa/sloplint.mjs
node qa/check.mjs
node qa/hero-contrast.mjs
node qa/hero-brightness.mjs
python3 qa/contrast.py
node qa/shots.mjs
node qa/lh.mjs
```

The browser checks start and stop their own local servers. They test all 13 pages and the 404 at 360, 390 and 430 pixels, including the menu, contact links, image files, metadata, keyboard access and copy. The photo checks sample seven widths from 360 to 1920 pixels. The 390 × 844 screenshots go to `qa/reports/shots/`.

Lighthouse runs one mobile page at a time. Find the scores in `lighthouse-summary.md`, individual summaries in `lighthouse/` and detailed reports under `qa/reports/`. After deployment, run `node qa/lh.mjs --live` to audit the configured origin. This writes the live scores separately under `lighthouse/live/`.
