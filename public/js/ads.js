// Google H5 Games Ads (Ad Placement API), TV and player phones, never the host phone. One full-screen ad break
// while the board is being written. Off until CLIENT is filled in (steps in SETUP.md).
import { bandFor } from './tuning.js';

const CLIENT = 'ca-pub-1697390635240028'; // your AdSense publisher ID, e.g. 'ca-pub-0000000000000000'

// ?adtest=1 shows Google's mock ads and sends no real ad requests (it also works with CLIENT empty).
// On localhost ads are off without it, so a mock ad never covers the board in development or tests.
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const TEST = new URLSearchParams(location.search).has('adtest');
const client = TEST ? CLIENT || 'ca-pub-123456789' : LOCAL ? '' : CLIENT;
const UNDER_13 = ['little', 'kids', 'tweens'];

let playing = false;
export const adPlaying = () => playing;

export function initAds(muted) {
  if (!client) return;
  window.adsbygoogle = window.adsbygoogle || [];
  window.adBreak = window.adConfig = (o) => window.adsbygoogle.push(o);
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  s.dataset.adFrequencyHint = '30s';
  if (TEST) s.dataset.adbreakTest = 'on';
  document.head.appendChild(s);
  window.adConfig({ preloadAdBreaks: 'on', sound: muted ? 'off' : 'on' });
}

// Call once as the board starts being written. Google decides whether there is an ad to show; if there is
// none (or an ad blocker ate the script) nothing happens. Boards for under 13s never ask for one.
export function boardAdBreak(age, muted) {
  if (!client || !window.adBreak || UNDER_13.includes(bandFor(age || ''))) return;
  window.adConfig({ sound: muted ? 'off' : 'on' });
  window.adBreak({
    type: 'start',
    name: 'make-board',
    beforeAd: () => { playing = true; },
    afterAd: () => { playing = false; },
  });
}
