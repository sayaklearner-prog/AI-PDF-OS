type PendoTrackProperties = Record<string, unknown>;

interface PendoAgent {
  track: (eventName: string, properties?: PendoTrackProperties) => void;
}

declare global {
  interface Window {
    pendo?: PendoAgent;
  }
}

/**
 * Sends a Pendo track event when the Pendo agent is loaded in the browser.
 * Does nothing during server rendering or when the agent isn't available.
 */
export function trackPendoEvent(eventName: string, properties: PendoTrackProperties = {}): void {
  if (typeof window === 'undefined' || typeof window.pendo?.track !== 'function') return;
  window.pendo.track(eventName, properties);
}
