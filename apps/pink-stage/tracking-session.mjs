import { createInputLease } from "./input-lease.mjs";
export function createTrackingSession({ now = Date.now, idleMs = 60000 } = {}) {
  const lease = createInputLease(),
    retired = new Set();
  let owner = null,
    lastSequence = 0,
    touched = 0;
  function normalize(value) {
    const result = value ?? "legacy";
    if (typeof result !== "string" || !/^[A-Za-z0-9:_-]{1,100}$/.test(result))
      throw new Error("Invalid input owner");
    return result;
  }
  function retire(value) {
    if (value === "legacy") return;
    retired.add(value);
    if (retired.size > 512) retired.delete(retired.values().next().value);
  }
  return {
    start(value) {
      const next = normalize(value);
      if (retired.has(next))
        throw new Error("Input session has already stopped");
      if (owner !== null && owner !== next && now() - touched > idleMs) {
        retire(owner);
        lease.clear();
        owner = null;
      }
      lease.claim(next);
      if (owner !== next) {
        lastSequence = 0;
        owner = next;
      }
      touched = now();
    },
    accept(value, sequence) {
      if (owner === null || owner !== normalize(value))
        throw new Error(
          "Tracking session is inactive or belongs to another controller",
        );
      if (!Number.isSafeInteger(sequence) || sequence <= lastSequence)
        throw new Error("Stale or invalid tracking sequence");
      lastSequence = sequence;
      touched = now();
    },
    allows(value) {
      return owner === null || owner === normalize(value);
    },
    stop(value) {
      const next = normalize(value);
      retire(next);
      if (owner !== null && owner !== next) return false;
      owner = null;
      lease.clear();
      lastSequence = 0;
      touched = 0;
      return true;
    },
    get active() {
      return owner !== null;
    },
  };
}
