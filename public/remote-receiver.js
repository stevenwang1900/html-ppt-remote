/**
 * Mac 端远程控制接收器：处理触控指针、点击与语音文字输入。
 * landing.html / demo SPA 均可引入。
 */
(function (global) {
  const DEFAULT_API = "http://127.0.0.1:3099";

  function queryApi() {
    const q = new URLSearchParams(location.search);
    return q.get("remote") || DEFAULT_API;
  }

  function isEnabled() {
    return !new URLSearchParams(location.search).has("no-remote");
  }

  function setNativeValue(el, value) {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function isTextInput(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) {
      const t = (el.type || "text").toLowerCase();
      return !["button", "submit", "reset", "checkbox", "radio", "file", "hidden", "range", "color"].includes(t);
    }
    return el.isContentEditable;
  }

  function activeTextInput() {
    const el = document.activeElement;
    return isTextInput(el) ? el : null;
  }

  function ensureCursor() {
    let dot = document.getElementById("remote-cursor");
    if (dot) return dot;
    dot = document.createElement("div");
    dot.id = "remote-cursor";
    dot.setAttribute("aria-hidden", "true");
    dot.style.cssText =
      "position:fixed;z-index:2147483646;width:18px;height:18px;margin:-9px 0 0 -9px;" +
      "border:2px solid #00d4ff;border-radius:50%;background:rgba(0,212,255,.25);" +
      "pointer-events:none;box-shadow:0 0 12px rgba(0,212,255,.55);transition:transform .05s;" +
      "display:none;";
    document.body.appendChild(dot);
    return dot;
  }

  function showCursor(x, y) {
    const dot = ensureCursor();
    dot.style.display = "block";
    dot.style.left = x + "px";
    dot.style.top = y + "px";
    clearTimeout(showCursor._hide);
    showCursor._hide = setTimeout(() => {
      dot.style.display = "none";
    }, 2500);
  }

  function pointerAt(normX, normY) {
    const x = Math.max(0, Math.min(window.innerWidth - 1, normX * window.innerWidth));
    const y = Math.max(0, Math.min(window.innerHeight - 1, normY * window.innerHeight));
    return { x, y, el: document.elementFromPoint(x, y) };
  }

  function dispatchPointer(el, type, x, y) {
    const opts = {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      view: global,
    };
    if (type.startsWith("pointer")) {
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(new PointerEvent(type, { ...opts, pointerId: 1, pointerType: "touch" }));
      }
      el.dispatchEvent(new MouseEvent("mouse" + type.slice(7), opts));
      return;
    }
    if (type.startsWith("mouse")) {
      el.dispatchEvent(new MouseEvent(type, opts));
    }
  }

  function simulateClick(normX, normY) {
    const { x, y, el } = pointerAt(normX, normY);
    if (!el) return null;
    showCursor(x, y);
    dispatchPointer(el, "pointerdown", x, y);
    dispatchPointer(el, "mousedown", x, y);
    dispatchPointer(el, "pointerup", x, y);
    dispatchPointer(el, "mouseup", x, y);
    dispatchPointer(el, "click", x, y);
    if (typeof el.focus === "function" && isTextInput(el)) el.focus();
    return el;
  }

  function simulateMove(normX, normY) {
    const { x, y, el } = pointerAt(normX, normY);
    showCursor(x, y);
    if (el) dispatchPointer(el, "mousemove", x, y);
    document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y }));
  }

  function applyText(text, mode) {
    const el = activeTextInput();
    if (!el || !text) return false;
    if (el.isContentEditable) {
      document.execCommand("insertText", false, text);
      return true;
    }
    const cur = el.value || "";
    if (mode === "replace") setNativeValue(el, text);
    else setNativeValue(el, cur + text);
    return true;
  }

  function createController(options) {
    const api = options.api || queryApi();
    const enabled = options.enabled !== false && isEnabled();
    let lastInputFocused = false;

    function getSyncPayload() {
      const base = typeof options.syncState === "function" ? options.syncState() || {} : {};
      const focused = !!activeTextInput();
      lastInputFocused = focused;
      return {
        ...base,
        inputFocused: focused,
        viewport: { w: window.innerWidth, h: window.innerHeight },
      };
    }

    function syncState() {
      if (!enabled) return;
      fetch(api + "/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(getSyncPayload()),
      }).catch(() => {});
    }

    function handleEvent(ev) {
      if (!ev || !ev.type) return;
      if (ev.type === "page") {
        if (typeof options.onPage === "function") options.onPage(ev.key);
        return;
      }
      if (ev.type === "pointer") {
        if (ev.action === "move") simulateMove(ev.x, ev.y);
        else if (ev.action === "click") simulateClick(ev.x, ev.y);
        syncState();
        return;
      }
      if (ev.type === "input") {
        applyText(ev.text || "", ev.mode || "append");
        syncState();
      }
    }

    async function poll() {
      if (!enabled) return;
      try {
        const res = await fetch(api + "/getCmd");
        if (!res.ok) return;
        const data = await res.json();
        const events = Array.isArray(data.events) ? data.events : [];
        for (const ev of events) handleEvent(ev);
      } catch (_) {
        /* offline */
      }
    }

    function start() {
      if (!enabled) return null;
      setInterval(poll, 120);
      setInterval(syncState, 400);
      document.addEventListener("focusin", syncState, true);
      document.addEventListener("focusout", () => setTimeout(syncState, 0), true);
      syncState();
      poll();
      return { syncState, poll };
    }

    return { api, enabled, start, syncState, handleEvent };
  }

  global.RemoteControl = { create: createController, isEnabled, queryApi };
})(window);
