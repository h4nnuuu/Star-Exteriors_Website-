# STAR EXTERIORS — Star Aluminium Glass Works (`starexteriors.in`)

Production-ready, single-page scrollytelling website for **Star Exteriors (Star Aluminium Glass Works)** in Vijayawada, Andhra Pradesh, India. Built with plain HTML, CSS, and vanilla JavaScript—no framework, bundler, or runtime library dependencies.

---

## 1. File Structure

```text
STAR WEBSITE/
  index.html                  # Semantic single-page markup & JSON-LD LocalBusiness
  styles.css                  # Design tokens, typography, pinned stages, responsive UI
  main.js                     # Scrollytelling canvas engine, LRU cache, accordion, form
  config.js                   # Verified counts, paths, services, callouts, contact config
  favicon.svg                 # Geometric brand icon
  robots.txt                  # Staging Disallow: / (update at approved launch)
  sitemap.xml                 # Canonical sitemap for https://starexteriors.in/
  scripts/
    prepare_frames.py         # Frame joining, boundary dedup, reverse, WebP conversion
  assets/
    manifest.json             # Generated asset inventory (counts, dimensions, sizes)
    frames/
      hero/                   # 548 WebP frames (1600x900, q=78, 69.66 MB)
      hero-mobile/            # 548 WebP frames (960x540, q=72, 25.59 MB)
      glass/                  # 119 WebP frames reversed (1600x900, q=78, 12.87 MB)
      glass-mobile/           # 119 WebP frames reversed (960x540, q=72, 4.85 MB)
      dismantle/              # 179 WebP frames (1600x900, q=78, 11.36 MB)
      dismantle-mobile/       # 179 WebP frames (960x540, q=72, 4.39 MB)
    services/                 # 5 WebP service visuals (1400x788, 113.8–177.4 KB each)
    projects/                 # Empty until owner supplies approved client photos
```

Original source videos (`clip1.mp4`–`clip5.mp4`), extracted frame folders (`clip1frames.zip`–`clip5frames.zip`), and keyframes (`k1.png`–`k4.png`, `g1.png`–`g3.png`, `e1.png`–`e2.png`) are preserved untouched.

---

## 2. Asset Preparation Summary

Run `python scripts/prepare_frames.py` (requires `Pillow`) to regenerate WebP assets and `assets/manifest.json`:

| Sequence | Source | Direction | Frame Count | Desktop (1600×900) | Mobile (960×540) |
| --- | --- | --- | ---: | ---: | ---: |
| Hero | `clip1` + `clip2` + `clip3` | Unfinished → Framing → Sapphire Glazing | 548 | 69.66 MB | 25.59 MB |
| Glass | `clip4` | Reversed (fragments → intact pane) | 119 | 12.87 MB | 4.85 MB |
| Dismantle | `clip5` | Assembled → Exploded | 179 | 11.36 MB | 4.39 MB |

---

## 3. Unconfigured Items Requiring Owner Input

Before production launch on `https://starexteriors.in/`, confirm and populate the following in `config.js`:

1. **Contact Details (`config.js` → `contact`)**:
   - `phone`: Verified workshop phone number (e.g. `"+9198XXXXXXXX"`).
   - `whatsapp`: Verified WhatsApp number with country code (e.g. `"9198XXXXXXXX"`).
   - `email`: Verified business email.
   - `mapUrl`: Verified Google Business Profile / Google Maps link.
   - `enquiryEndpoint`: HTTPS POST endpoint for quotation submissions.
2. **Service Scope (`config.js` → `services`)**:
   - `01 Glass Elevations`, `02 Aluminium Fixed Windows`, and `03 Glass Partitions` are enabled.
   - `04 ACP Cladding` and `05 Glass Doors & Railings` are currently `confirmed: false` (hidden). Set `confirmed: true` if offered.
3. **Actual Project Photographs (`config.js` → `projects` + `assets/projects/`)**:
   - Currently `projects: []`, so Section 6 displays a clearly labelled **Concept Gallery**. Add approved client photos and project entries to switch Section 6 to **Selected Installations** (with optional accessible before/after slider).
4. **SEO Launch Switch**:
   - Remove `<meta name="robots" content="noindex, nofollow">` from `index.html`.
   - Update `robots.txt` from `Disallow: /` to `Allow: /`.
   - Add verified street address and telephone to the `LocalBusiness` JSON-LD block in `index.html`.

---

## 4. Enquiry Form Backend (Optional Google Apps Script)

If using Google Sheets + Apps Script for `contact.enquiryEndpoint`:
- Deploy an Apps Script Web App (`doPost(e)`) restricted to **Execute as: Me**, **Who has access: Anyone**.
- Parse `JSON.parse(e.postData.contents)`, validate required fields (`name`, `phone`, `location`, `service`, `message`), reject requests with non-empty honeypot, and append a row to a private Google Sheet.
- Return `{ "ok": true }` with HTTP 200. Never place API keys or sheet IDs in frontend files.

---

## 5. Local Testing

Serve the root directory over HTTP (do not open `index.html` via `file://` as canvas/fetch paths require HTTP):

```sh
python -m http.server 8080
```

Then open `http://localhost:8080` in a browser.

---

## 6. Static Hosting, HTTPS & GoDaddy DNS (`starexteriors.in`)

Recommended static hosts: **Cloudflare Pages**, **Netlify**, or **Vercel** (all provide automatic HTTPS via Let's Encrypt and edge CDN caching for WebP frame sequences).

1. **Deploy**: Upload or connect the repository (publishing the root directory; no build command required). Ensure `videos/`, `clip*frames.zip/`, `*.png`, and `scripts/` are excluded or `.gitignore`d from public deployment so only `index.html`, `styles.css`, `main.js`, `config.js`, `favicon.svg`, `robots.txt`, `sitemap.xml`, and `assets/` are served.
2. **Custom Domain & GoDaddy DNS**:
   - In your host's dashboard, add `starexteriors.in` and `www.starexteriors.in` and copy the exact `A` / `ALIAS` / `CNAME` records provided by the host.
   - In GoDaddy DNS Management for `starexteriors.in`, update only the `@` (`A`/`ALIAS`) and `www` (`CNAME`) records to the host-provided values. **Do not modify existing `MX`, `SPF`, `DKIM`, or `TXT` email records.**
3. **Post-DNS Verification**:
   - Confirm HTTPS certificate issuance and `http://` → `https://` redirect.
   - Confirm `www.starexteriors.in` → `https://starexteriors.in/` canonical redirect (or vice versa).
   - Test form submission delivery and mobile viewport rendering before announcing launch.
