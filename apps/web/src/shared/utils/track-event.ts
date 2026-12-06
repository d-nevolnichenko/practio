export enum AnalyticsEvent {
  Login = 'login',
  LoginFailed = 'login-failed',
  Logout = 'logout',
  SessionExpired = 'session-expired',
}

interface UmamiTracker {
  track: (name: string, data?: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

// The Umami script may be missing: an ad blocker, dev mode, or a failed
// load. Analytics must never break the app, so a missing tracker is a no-op.
export function trackEvent(
  name: AnalyticsEvent,
  data?: Record<string, string | number>,
) {
  const tracker = window.umami;
  if (!tracker) return;

  tracker.track(name, data);
}
