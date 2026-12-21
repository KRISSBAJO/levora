# Levora website

A static landing page with no build step: `index.html`, `styles.css`, `site.js`, and `config.js`.

## Change links and contact details

Edit **`config.js`** only. It holds the download links, the "Early access" badge,
the contact email, the pilot sign-up link, the pricing line and the user-guide link.
A value left as `''` hides whatever depends on it, so the page never shows a dead link.

## Replace the screenshots

Every picture is in `assets/` under a fixed name. To update one, save a new
screenshot (1024×768 is ideal; the phone one is 375×812) with the **same file name**.
The page does not need to change.

| File | Where it appears |
| --- | --- |
| `band-stage.jpg` | Hero: the Live Stage while playing |
| `stage-service.jpg` | "Lead the music" section |
| `groove-library.jpg` | Groove Library section |
| `percussionist.jpg` | The virtual band section |
| `ai-stage.jpg` | AI section |
| `phone-remote.jpg` | Phone remote (portrait) |

## Preview locally

```
node node_modules/vite/bin/vite.js website --port 5175
```

Or open `index.html` directly in a browser.

## Publish

`.github/workflows/website.yml` publishes this folder to GitHub Pages on every push to
`main` that changes `website/`. Turn it on once: repository **Settings → Pages →
Source: GitHub Actions**. To use your own domain, add a `CNAME` file here containing
the domain and point its DNS at GitHub Pages.

## The groove demo

The "Try it here" player in `site.js` synthesizes two short grooves with Web Audio and
schedules them ahead on the audio clock. Panic cuts every voice at once, like the app.
