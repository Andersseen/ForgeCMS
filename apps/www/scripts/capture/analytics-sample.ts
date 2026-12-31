/** Made-up numbers for the picture of the Analytics page; the site labels the picture as sample data. */
export const analyticsSample = {
  configured: true,
  range: '7d',
  totals: { pageviews: 1284, previousPageviews: 1090, changePct: 17.8 },
  timeline: [148, 171, 162, 205, 226, 188, 184].map((pageviews, day) => ({
    bucket: `2026-12-${String(14 + day)}`,
    pageviews
  })),
  topPages: [
    { path: '/', pageviews: 512 },
    { path: '/services', pageviews: 338 },
    { path: '/booking', pageviews: 196 },
    { path: '/journal', pageviews: 131 }
  ],
  referrers: [
    { host: 'google.com', pageviews: 402 },
    { host: 'instagram.com', pageviews: 178 },
    { host: 'bing.com', pageviews: 41 }
  ],
  countries: [
    { country: 'ES', pageviews: 903 },
    { country: 'PT', pageviews: 214 },
    { country: 'FR', pageviews: 97 }
  ]
} as const;
