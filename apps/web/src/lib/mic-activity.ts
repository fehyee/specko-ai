type MicActivity = 'idle' | 'recording' | 'transcribing';
type Listener = (state: MicActivity) => void;

let activity: MicActivity = 'idle';
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener(activity);
}

export function setMicActivity(next: MicActivity) {
  if (activity === next) return;
  activity = next;
  emit();
}

export function getMicActivity() {
  return activity;
}

export function subscribeMicActivity(listener: Listener) {
  listeners.add(listener);
  listener(activity);
  return () => {
    listeners.delete(listener);
  };
}

export type { MicActivity };
