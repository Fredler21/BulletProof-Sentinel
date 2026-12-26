/**
 * Puppeteer is a dev dependency for the screenshot sweep (npm run shoot).
 * Vercel builds never run it, so they skip the Chromium download; local
 * installs keep it. CI sets PUPPETEER_SKIP_DOWNLOAD itself.
 */
module.exports = {
  skipDownload: Boolean(process.env.VERCEL),
};
