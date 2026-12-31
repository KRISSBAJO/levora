/*
 * Levora website settings. Change these, not the page.
 *
 * Every link and contact detail on the site comes from here. A value left
 * empty ('') hides whatever depends on it, so nothing points nowhere.
 */
window.LEVORA_SITE = {
  /* Where the Download buttons go. The release workflow publishes installers
     to GitHub Releases; /latest always points at the newest one. */
  downloadWindows: 'https://github.com/KRISSBAJO/levora/releases/latest',
  downloadMac: 'https://github.com/KRISSBAJO/levora/releases/latest',
  downloadLinux: 'https://github.com/KRISSBAJO/levora/releases/latest',

  /* On the download buttons. Once the first release is out: 'Download' and ''. */
  downloadLabel: 'Coming soon',
  releaseNote: 'The installers are on the way.',

  /* Shown as "Early access" badges until general release. '' hides them. */
  stage: 'Early access',

  /* Contact for churches. '' hides the email link. Example: 'hello@your-domain' */
  contactEmail: '',

  /* A form or booking page for church pilots. '' falls back to the email, then hides. */
  pilotUrl: '',

  /* The pricing line in the FAQ and the call to action. */
  pricingNote:
    'Pricing will be announced before general release.',

  /* The user guide (generated from the in-app Help). */
  guideUrl: 'https://github.com/KRISSBAJO/levora/blob/main/docs/USER_GUIDE.md'
}
