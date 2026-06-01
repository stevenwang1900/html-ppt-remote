/**
 * Mac 端远程控制接收器：处理触控指针、点击与语音文字输入。
 */
(function (global) {
  const DEFAULT_API = "http://127.0.0.1:3099";
  const POLL_IDLE_MS = 100;
  const POLL_ACTIVE_MS = 32;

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
      "position:fixed;left:0;top:0;z-index:2147483646;width:18px;height:18px;" +
      "border:2px solid #00d4ff;border-radius:50%;background:rgba(0,212,255,.25);" +
      "pointer-events:none;box-shadow:0 0 12px rgba(0,212,255,.55);will-change:transform;" +
      "display:none;";
    document.body.appendChild(dot);
    return dot;
  }

  function showCursor(x, y) {
    const dot = ensureCursor();
    dot.style.display = "block";
    dot.style.transform = "translate(" + (x - 9) + "px," + (y - 9) + "px)";
    clearTimeout(showCursor._hide);
    showCursor._hide = setTimeout(() => {
      dot.style.display = "none";
    }, 4000);
  }

  function toScreen(normX, normY) {
    return {
      x: Math.max(0, Math.min(window.innerWidth - 1, normX * window.innerWidth)),
      y: Math.max(0, Math.min(window.innerHeight - 1, normY * window.innerHeight)),
    };
  }

  function hitTarget(x, y) {
    const dot = document.getElementById("remote-cursor");
    const prev = dot ? dot.style.display : "";
    if (dot) dot.style.display = "none";
    let el = document.elementFromPoint(x, y);
    if (dot) dot.style.display = prev || "block";
    if (!el) return null;
    return (
      el.closest(
        'button, a, input, textarea, select, label, [onclick], [role="button"], [tabindex]:not([tabindex="-1"])',
      ) || el
    );
  }

  function scrollableAncestor(el) {
    let node = el;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = global.getComputedStyle(node);
      const oy = style.overflowY;
      if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight + 1) return node;
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollByDelta(x, y, deltaY) {
    if (!deltaY) return;
    const target = scrollableAncestor(hitTarget(x, y) || document.elementFromPoint(x, y) || document.body);
    target.scrollTop += deltaY;
  }

  let dragActive = false;
  let dragTarget = null;
  let lastDragScreen = null;

  function fireMouse(el, type, x, y, buttons) {
    const btn = buttons != null ? buttons : type === "mousedown" ? 1 : 0;
    const opts = { bubbles: true, cancelable: true, clientX: x, clientY: y, view: global, buttons: btn };
    if (type === "mousedown" || type === "mouseup") {
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(
          new PointerEvent(type === "mousedown" ? "pointerdown" : "pointerup", {
            ...opts,
            pointerId: 1,
            pointerType: "touch",
          }),
        );
      }
      el.dispatchEvent(new MouseEvent(type, opts));
      return;
    }
    el.dispatchEvent(new MouseEvent(type, opts));
  }

  function simulateClick(normX, normY) {
    const { x, y } = toScreen(normX, normY);
    showCursor(x, y);
    const target = hitTarget(x, y);
    if (!target) return null;

    fireMouse(target, "mousedown", x, y, 1);
    fireMouse(target, "mouseup", x, y, 0);
    fireMouse(target, "click", x, y, 0);

    if (isTextInput(target) && typeof target.focus === "function") target.focus();
    return target;
  }

  function simulateMove(normX, normY) {
    const { x, y } = toScreen(normX, normY);
    showCursor(x, y);
  }

  function simulateDown(normX, normY) {
    const { x, y } = toScreen(normX, normY);
    showCursor(x, y);
    dragTarget = hitTarget(x, y) || document.documentElement;
    dragActive = true;
    lastDragScreen = { x, y };
    fireMouse(dragTarget, "mousedown", x, y, 1);
  }

  function simulateDrag(normX, normY) {
    const { x, y } = toScreen(normX, normY);
    showCursor(x, y);
    if (!dragActive) {
      simulateMove(normX, normY);
      return;
    }
    if (lastDragScreen) scrollByDelta(x, y, lastDragScreen.y - y);
    fireMouse(dragTarget || document.documentElement, "mousemove", x, y, 1);
    lastDragScreen = { x, y };
  }

  function simulateUp(normX, normY) {
    if (!dragActive) return;
    const { x, y } = toScreen(normX, normY);
    showCursor(x, y);
    fireMouse(dragTarget || document.documentElement, "mouseup", x, y, 0);
    dragActive = false;
    dragTarget = null;
    lastDragScreen = null;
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

  function coalesceEvents(events) {
    const out = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === "pointer" && (ev.action === "move" || ev.action === "drag")) {
        const action = ev.action;
        let j = i;
        while (j + 1 < events.length && events[j + 1].type === "pointer" && events[j + 1].action === action) j++;
        out.push(events[j]);
        i = j;
      } else {
        out.push(ev);
      }
    }
    return out;
  }

  function createController(options) {
    const api = options.api || queryApi();
    const enabled = options.enabled !== false && isEnabled();
    let pollTimer = null;
    let pointerActiveUntil = 0;

    function getSyncPayload() {
      const base = typeof options.syncState === "function" ? options.syncState() || {} : {};
      return {
        ...base,
        inputFocused: !!activeTextInput(),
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
        pointerActiveUntil = Date.now() + 800;
        switch (ev.action) {
          case "move": simulateMove(ev.x, ev.y); break;
          case "down": simulateDown(ev.x, ev.y); break;
          case "drag": simulateDrag(ev.x, ev.y); break;
          case "up": simulateUp(ev.x, ev.y); break;
          case "click": simulateClick(ev.x, ev.y); break;
        }
        return;
      }
      if (ev.type === "input") applyText(ev.text || "", ev.mode || "append");
    }

    async function poll() {
      if (!enabled) return;
      try {
        const res = await fetch(api + "/getCmd");
        if (!res.ok) return;
        const data = await res.json();
        const events = coalesceEvents(Array.isArray(data.events) ? data.events : []);
        let hadPointer = false;
        for (const ev of events) {
          if (ev.type === "pointer") hadPointer = true;
          handleEvent(ev);
        }
        if (hadPointer) syncState();
      } catch (_) {
        /* offline */
      }
    }

    function schedulePoll() {
      clearTimeout(pollTimer);
      const delay = Date.now() < pointerActiveUntil ? POLL_ACTIVE_MS : POLL_IDLE_MS;
      pollTimer = setTimeout(async () => {
        await poll();
        schedulePoll();
      }, delay);
    }

    function start() {
      if (!enabled) return null;
      schedulePoll();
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
