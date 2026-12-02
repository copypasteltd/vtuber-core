"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const COMMAND = "pink-desktop:command";
const STATE = "pink-desktop:overlay-state";
const WINDOW_STATE = "pink-desktop:window-state";
const WINDOW_ACTIONS = ["minimize", "toggle-maximize", "close", "get-state"];
const SUBSCRIBE = "pink-desktop:subscribe";
const UNSUBSCRIBE = "pink-desktop:unsubscribe";
const argument = (name) => {
  const prefix = "--" + name + "=";
  const value = process.argv.find((entry) => entry.startsWith(prefix));
  return value ? value.slice(prefix.length) : "";
};
const role = argument("pink-stage-window");
const origin = argument("pink-stage-origin");
const expectedPath = role === "control" ? "/control" : "/stage";
const trustedPage =
  window.top === window &&
  ["control", "overlay"].includes(role) &&
  location.origin === origin &&
  location.pathname === expectedPath;

function cleanState(value) {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.visible !== "boolean" ||
    typeof value.locked !== "boolean" ||
    !value.bounds ||
    !value.shortcuts
  )
    return null;
  const bounds = {};
  for (const key of ["x", "y", "width", "height"]) {
    if (!Number.isSafeInteger(value.bounds[key])) return null;
    bounds[key] = value.bounds[key];
  }
  const shortcuts = {};
  for (const action of ["lock", "show", "quit"]) {
    const shortcut = value.shortcuts[action];
    if (
      !shortcut ||
      typeof shortcut.accelerator !== "string" ||
      typeof shortcut.registered !== "boolean"
    )
      return null;
    shortcuts[action] = {
      accelerator: shortcut.accelerator,
      registered: shortcut.registered,
    };
  }
  return {
    revision:
      Number.isSafeInteger(value.revision) && value.revision >= 0
        ? value.revision
        : 0,
    visible: value.visible,
    locked: value.locked,
    bounds,
    shortcuts,
    avatarZoom:
      typeof value.avatarZoom === "number" && Number.isFinite(value.avatarZoom)
        ? value.avatarZoom
        : 1,
    shortcutFailures: Object.entries(shortcuts)
      .filter(([, shortcut]) => !shortcut.registered)
      .map(([action, shortcut]) => ({
        action,
        accelerator: shortcut.accelerator,
      })),
    platform: typeof value.platform === "string" ? value.platform : "unknown",
  };
}

if (trustedPage && role === "overlay") {
  const listeners = new Set();
  let state = null;
  const apply = () => {
    const root = document.documentElement;
    if (root) {
      root.dataset.pinkDesktopLocked = String(state?.locked ?? true);
      root.dataset.pinkDesktopVisible = String(state?.visible ?? false);
      root.dataset.editable = String(state?.locked === false);
    }
    for (const fn of listeners) {
      try {
        fn(cleanState(state));
      } catch {}
    }
  };
  const update = (_event, value) => {
    const next = cleanState(value);
    if (next && (!state || next.revision >= state.revision)) {
      state = next;
      apply();
    }
  };
  async function invoke(action, payload) {
    try {
      const response = await ipcRenderer.invoke(COMMAND, action, payload);
      if (!response?.ok)
        return {
          ok: false,
          error: response?.error ?? { message: "Desktop editor unavailable" },
        };
      const next = cleanState(response.state);
      if (next && (!state || next.revision >= state.revision)) {
        state = next;
        apply();
      }
      return { ok: true, state: cleanState(state) };
    } catch {
      return { ok: false, error: { message: "Desktop editor unavailable" } };
    }
  }
  ipcRenderer.on(STATE, update);
  contextBridge.exposeInMainWorld(
    "pinkOverlay",
    Object.freeze({
      getState: () => invoke("getOverlayState"),
      lock: () => invoke("lock"),
      beginTransform: (mode, id) => invoke("beginTransform", { mode, id }),
      endTransform: (id) => invoke("endTransform", { id }),
      setZoom: (zoom) => invoke("setAvatarZoom", zoom),
      nudge: (delta) => invoke("nudge", delta),
      showMenu: () => invoke("showMenu"),
      onState: (fn) => {
        if (typeof fn !== "function")
          throw new TypeError("Expected state callback");
        listeners.add(fn);
        if (state)
          queueMicrotask(() => {
            if (listeners.has(fn)) fn(cleanState(state));
          });
        return () => listeners.delete(fn);
      },
    }),
  );
  window.addEventListener(
    "DOMContentLoaded",
    () => {
      apply();
      void invoke("getOverlayState");
    },
    { once: true },
  );
  window.addEventListener(
    "unload",
    () => {
      listeners.clear();
      ipcRenderer.removeListener(STATE, update);
    },
    { once: true },
  );
}

if (trustedPage && role === "control") {
  const windowListeners = new Set();
  let windowState = null;
  let windowRevision = 0;
  const cleanWindowState = (value) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.maximized === "boolean" &&
    typeof value.minimized === "boolean"
      ? { maximized: value.maximized, minimized: value.minimized }
      : null;
  const applyWindowState = () => {
    const root = document.documentElement;
    if (!root) return;
    root.classList?.add("desktop-shell");
    root.dataset.pinkDesktopShell = "true";
    root.dataset.pinkWindowMaximized = String(windowState?.maximized ?? false);
  };
  const deliverWindow = (listener) => {
    try {
      listener(cleanWindowState(windowState));
    } catch {}
  };
  const updateWindow = (_event, value) => {
    const next = cleanWindowState(value);
    if (!next) return;
    windowState = next;
    windowRevision++;
    applyWindowState();
    for (const listener of windowListeners) deliverWindow(listener);
  };
  ipcRenderer.on(WINDOW_STATE, updateWindow);
  async function windowControl(action) {
    if (typeof action !== "string" || !WINDOW_ACTIONS.includes(action))
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Unknown window control action.",
        },
      };
    try {
      const revision = windowRevision;
      const response = await ipcRenderer.invoke(
        COMMAND,
        "windowControl",
        action,
      );
      if (response?.ok === false)
        return {
          ok: false,
          error: {
            code:
              typeof response.error?.code === "string"
                ? response.error.code
                : "DESKTOP_ERROR",
            message:
              typeof response.error?.message === "string"
                ? response.error.message
                : "Window command failed.",
          },
        };
      const next = response?.ok === true && cleanWindowState(response.window);
      if (!next) throw new Error("Invalid window state.");
      if (revision === windowRevision) updateWindow(null, next);
      return { ok: true, window: cleanWindowState(windowState) };
    } catch {
      return {
        ok: false,
        error: {
          code: "IPC_UNAVAILABLE",
          message: "The desktop connection is unavailable.",
        },
      };
    }
  }
  applyWindowState();
  window.addEventListener(
    "DOMContentLoaded",
    () => {
      applyWindowState();
      void windowControl("get-state");
    },
    { once: true },
  );
  const listeners = new Set();
  let lastState = null;
  const copyState = (state) => cleanState(state);
  const deliver = (listener, state) => {
    try {
      listener(copyState(state));
    } catch {
      console.error("[pink-desktop] state listener failed.");
    }
  };
  const update = (_event, value) => {
    const state = cleanState(value);
    if (!state || (lastState && state.revision < lastState.revision)) return;
    lastState = state;
    for (const listener of listeners) deliver(listener, state);
  };
  ipcRenderer.on(STATE, update);

  async function invoke(action, payload) {
    try {
      const response = await ipcRenderer.invoke(COMMAND, action, payload);
      if (!response || typeof response.ok !== "boolean")
        throw new Error("Invalid desktop response.");
      if (!response.ok) {
        return {
          ok: false,
          error: {
            code:
              typeof response.error?.code === "string"
                ? response.error.code
                : "DESKTOP_ERROR",
            message:
              typeof response.error?.message === "string"
                ? response.error.message
                : "Desktop command failed.",
          },
        };
      }
      const state = cleanState(response.state);
      if (!state) throw new Error("Invalid overlay state.");
      if (!lastState || state.revision >= lastState.revision) lastState = state;
      return { ok: true, state: copyState(lastState) };
    } catch {
      return {
        ok: false,
        error: {
          code: "IPC_UNAVAILABLE",
          message: "The desktop connection is unavailable.",
        },
      };
    }
  }

  async function modelInvoke(action, payload) {
    try {
      const result = await ipcRenderer.invoke(COMMAND, action, payload);
      if (!result?.ok)
        return {
          ok: false,
          error: result?.error ?? { message: "角色操作失败" },
        };
      return {
        ok: true,
        canceled: Boolean(result.canceled),
        saved: Boolean(result.saved),
        bytes: Number(result.bytes) || 0,
        ...(result.catalog
          ? {
              catalog: JSON.parse(JSON.stringify(result.catalog)),
              model: JSON.parse(JSON.stringify(result.model ?? null)),
              duplicate: Boolean(result.duplicate),
            }
          : {}),
      };
    } catch {
      return { ok: false, error: { message: "桌面角色操作不可用，请重试" } };
    }
  }

  const api = Object.freeze({
    windowControl,
    onWindowState: (listener) => {
      if (typeof listener !== "function")
        throw new TypeError("onWindowState expects a function.");
      const subscription = (state) => listener(state);
      windowListeners.add(subscription);
      if (windowState)
        queueMicrotask(() => {
          if (windowListeners.has(subscription)) deliverWindow(subscription);
        });
      return () => windowListeners.delete(subscription);
    },
    getOverlayState: () => invoke("getOverlayState"),
    show: () => invoke("show"),
    hide: () => invoke("hide"),
    lock: () => invoke("lock"),
    unlock: () => invoke("unlock"),
    setBounds: (bounds) => invoke("setBounds", bounds),
    applyProfile: (profile) => invoke("applyProfile", profile),
    importModel: () => modelInvoke("importModel"),
    exportModel: (options) => modelInvoke("exportModel", options),
    reset: () => invoke("reset"),
    quit: () => invoke("quit"),
    onOverlayState: (listener) => {
      if (typeof listener !== "function")
        throw new TypeError("onOverlayState expects a function.");
      // One unique wrapper per subscription keeps duplicate callbacks independent.
      const subscription = (state) => listener(state);
      const first = listeners.size === 0;
      listeners.add(subscription);
      if (first) ipcRenderer.send(SUBSCRIBE);
      else if (lastState)
        queueMicrotask(() => {
          if (listeners.has(subscription)) deliver(subscription, lastState);
        });
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        listeners.delete(subscription);
        if (!listeners.size) ipcRenderer.send(UNSUBSCRIBE);
      };
    },
  });
  contextBridge.exposeInMainWorld("pinkDesktop", api);
  window.addEventListener(
    "unload",
    () => {
      listeners.clear();
      windowListeners.clear();
      ipcRenderer.removeListener(WINDOW_STATE, updateWindow);
      ipcRenderer.send(UNSUBSCRIBE);
      ipcRenderer.removeListener(STATE, update);
    },
    { once: true },
  );
}
