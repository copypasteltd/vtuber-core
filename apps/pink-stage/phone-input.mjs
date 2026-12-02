import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createInputLease } from "./input-lease.mjs";
export function phoneFramePending(status, after) {
  return (
    after !== undefined &&
    status.running &&
    status.phase === "receiving" &&
    Number.isFinite(status.age) &&
    status.age >= 0 &&
    status.age < 1500 &&
    status.frames <= after &&
    !status.error
  );
}
export function createPhoneInput(root, { spawnProcess = spawn } = {}) {
  let process = null,
    frame = null,
    at = 0,
    failure = "",
    buffer = Buffer.alloc(0),
    sequence = 0,
    lastRead = 0,
    phase = "stopped",
    warning = "",
    stopping = null;
  const lease = createInputLease();
  function stop(owner, force = true) {
    if (!force && !lease.allows(owner))
      throw new Error("Phone input is in use by another controller");
    lease.clear();
    frame = null;
    at = 0;
    buffer = Buffer.alloc(0);
    if (!process) {
      phase = "stopped";
      return stopping ?? Promise.resolve();
    }
    if (stopping) return stopping;
    const child = process;
    phase = "stopping";
    let resolveStop;
    const completion = new Promise((resolve) => {
      resolveStop = resolve;
    });
    stopping = completion;
    let done = false;
    const forceTimer = setTimeout(() => child.kill(), 4500);
    forceTimer.unref?.();
    const finishStop = () => {
      if (done) return;
      done = true;
      clearTimeout(forceTimer);
      child.removeListener("exit", finishStop);
      child.removeListener("close", finishStop);
      child.removeListener("error", finishStop);
      if (stopping === completion) stopping = null;
      if (process === child) {
        process = null;
        frame = null;
        at = 0;
        buffer = Buffer.alloc(0);
        phase = "stopped";
        lease.clear();
      }
      resolveStop();
    };
    child.once("exit", finishStop);
    child.once("close", finishStop);
    child.once("error", finishStop);
    try {
      child.stdin?.end("q");
    } catch {
      child.kill();
    }
    return completion;
  }
  function start(owner) {
    if (stopping) throw new Error("Phone input is stopping; retry in a moment");
    lease.claim(owner);
    if (process) return;
    failure = "";
    warning = "";
    frame = null;
    buffer = Buffer.alloc(0);
    sequence = 0;
    lastRead = Date.now();
    phase = "opening";
    const python =
      globalThis.process.env.PINK_STAGE_PYTHON ??
      "python";
    const child = spawnProcess(
      python,
      [resolve(root, "phone-window-frames.py"), "--auto-start", "--managed"],
      { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    process = child;
    child.stdin.on("error", () => {});
    child.stdout.on("data", (chunk) => {
      if (process !== child || phase === "stopping") return;
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length > 2 * 1024 * 1024) {
        failure = "Phone buffer limit exceeded";
        void stop();
        return;
      }
      while (buffer.length >= 4) {
        const size = buffer.readUInt32BE(0);
        if (size > 1024 * 1024 || size < 4) {
          failure = "Invalid phone frame";
          void stop();
          return;
        }
        if (buffer.length < 4 + size) break;
        frame = Buffer.from(buffer.subarray(4, 4 + size));
        at = Date.now();
        sequence++;
        phase = "receiving";
        buffer = buffer.subarray(4 + size);
      }
    });
    let errorText = "";
    child.stderr.on("data", (chunk) => {
      if (process !== child) return;
      errorText = (errorText + chunk.toString()).slice(-4096);
      if (errorText.includes("phone-window-error:")) {
        const line = errorText
          .split("phone-window-error:")
          .pop()
          .split(String.fromCharCode(10))[0];
        failure = line.trim().slice(0, 300);
      }
      if (errorText.includes("black-input-restart-software-renderer"))
        warning =
          "Rear preview pixels are black. Restart the preview with software rendering.";
    });
    child.on("error", () => {
      if (process !== child) return;
      failure = "Cannot start phone preview helper";
      if (phase === "stopping") return;
      process = null;
      lease.clear();
      frame = null;
      at = 0;
      phase = "error";
    });
    child.on("exit", () => {
      if (process !== child) return;
      const wasStopping = phase === "stopping";
      process = null;
      lease.clear();
      frame = null;
      at = 0;
      buffer = Buffer.alloc(0);
      phase = wasStopping ? "stopped" : "error";
      if (!wasStopping && !failure) failure = "Phone preview input ended";
    });
  }
  const timer = setInterval(() => {
    if (process && phase !== "stopping" && Date.now() - lastRead > 30000)
      void stop();
  }, 1000);
  timer.unref();
  return {
    start,
    stopOwned: (owner) => stop(owner, false),
    allows: (owner) => lease.allows(owner),
    stop,
    status() {
      return {
        running: Boolean(process),
        phase,
        frames: sequence,
        age: at ? Date.now() - at : null,
        error: failure,
        warning,
      };
    },
    read(afterSequence) {
      lastRead = Date.now();
      return frame &&
        Date.now() - at < 1500 &&
        (afterSequence === undefined || sequence > afterSequence)
        ? frame
        : null;
    },
    close() {
      clearInterval(timer);
      return stop();
    },
  };
}
