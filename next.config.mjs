// Set only on Vercel: the Render address. Vercel serves the pages and forwards API and live traffic there.
const backend = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
if (process.env.VERCEL && !/^https:\/\//.test(backend)) {
  throw new Error('Set BACKEND_URL in Vercel to the https:// address of the Render service, then redeploy.');
}

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  devIndicators: false,
  // Keeps Turbopack from picking a parent folder when other lockfiles exist on the machine.
  turbopack: { root: import.meta.dirname },
  ...(backend && {
    env: { DEVICE_SERVER_URL: backend }, // the address shown to gateways
    skipTrailingSlashRedirect: true, // Socket.IO calls /live/ with the slash
    rewrites: async () => [
      { source: '/api/:path*', destination: `${backend}/api/:path*` },
      { source: '/live', destination: `${backend}/live/` },
    ],
  }),
};
