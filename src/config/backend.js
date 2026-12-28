const env = import.meta.env || {};

function normalizeApiBase(rawValue) {
  const trimmed = String(rawValue || '').trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : '';
}

function normalizeHubOverride(rawValue) {
  const trimmed = String(rawValue || '').trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : '';
}

const configuredApiBase = normalizeApiBase(env.VITE_API_BASE);
const isProductionBuild = Boolean(env.PROD);

// When the app is built/served locally (VITE_API_BASE points to localhost) but opened via
// a LAN IP or tunnel (e.g. ngrok/cloudflared), route both /api and /hubs through Vite's
// same-origin proxy (works in both `vite dev` and `vite preview`, never affects Vercel/VPS).
const shouldUseLocalProxy = Boolean(configuredApiBase)
  && typeof window !== 'undefined'
  && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname)
  && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configuredApiBase);

export const apiBase = shouldUseLocalProxy ? '/api' : (configuredApiBase || '/api');

export const hasExplicitProductionApiBase = !isProductionBuild || Boolean(configuredApiBase);

function backendOrigin() {
  if (shouldUseLocalProxy) return '';
  if (configuredApiBase) {
    return /^https?:\/\//i.test(configuredApiBase)
      ? configuredApiBase.replace(/\/api\/?$/, '')
      : '';
  }
  return '';
}

if (
  isProductionBuild
  && !configuredApiBase
  && typeof window !== 'undefined'
  && window.location.hostname.endsWith('vercel.app')
) {
  console.warn(
    '[RikiPath] VITE_API_BASE is not configured for this production deployment; API requests will use same-origin /api.'
  );
}

export function hubEndpoint(path) {
  const overrides = {
    '/hubs/mentor-meeting': normalizeHubOverride(env.VITE_HUB_URL || env.VITE_SIGNALR_HUB),
    '/hubs/notification': normalizeHubOverride(env.VITE_NOTIFICATION_HUB),
    '/hubs/handwriting-sync': normalizeHubOverride(env.VITE_HANDWRITING_HUB),
  };
  if (overrides[path] && !(shouldUseLocalProxy && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(overrides[path]))) {
    return overrides[path];
  }
  const origin = backendOrigin();
  return origin ? `${origin}${path}` : path;
}

export const hubUrl = hubEndpoint('/hubs/mentor-meeting');
