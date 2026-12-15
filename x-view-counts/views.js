(() => {
  "use strict";

  const mark = "data-x-timeline-views";
  const indicatorSelector = `[${mark}]`;
  const postIdPattern = /^\d{1,20}$/;
  const postPathPattern = /^\/(?:[a-z0-9_]+\/status|i\/(?:web\/)?status)\/(\d{1,20})(?=\/|$)/i;
  const xHost = /^(?:www\.)?(?:x|twitter)\.com$/i;
  const apiHost = /^api\.(?:x|twitter)\.com$/i;
  const viewsById = new Map();
  const cacheLimit = 5000;
  const replySelector = '[data-testid="reply"], button[aria-label="Reply" i], button[aria-label$=". Reply" i], button[aria-label$="。回复"], button[aria-label$="。回覆"]';
  const repostSelector = '[data-testid="retweet"], [data-testid="unretweet"], button[aria-label="Repost" i], button[aria-label$=". Repost" i], button[aria-label$=". Reposted" i], button[aria-label$="。转帖"], button[aria-label$="。轉發"], button[aria-label$="。轉貼"]';
  const likeSelector = '[data-testid="like"], [data-testid="unlike"], button[aria-label="Like" i], button[aria-label$=". Like" i], button[aria-label$=". Liked" i], button[aria-label$="。点赞"], button[aria-label$="。喜歡"]';
  const engagementSelector = `${replySelector}, .x-engagement-button`;
  const quoteSelector = '[data-testid="quoteTweet"], [data-testid="quotedTweet"], [data-slot="embedded-tweet-frame"]';
  const trailingAction = [
    '[data-testid="grokAction"]', '[data-testid="grokButton"]',
    '[aria-label="Grok actions" i]', '[aria-label="Explain this post" i]', 'button[aria-label^="Grok" i]',
    '[data-testid="bookmark"]', '[data-testid="removeBookmark"]', '[data-testid="share"]',
    'button[aria-label="Bookmark" i]', 'button[aria-label="Share" i]',
    'button[aria-label="书签"]', 'button[aria-label="分享"]'
  ].join(", ");
  const nativeAnalytics = [
    '[data-testid="viewCount"]', 'button[aria-label$="View post analytics" i]',
    'button[aria-label*="查看帖子分析"]', 'button[aria-label*="查看貼文分析"]',
    'button[aria-label*="檢視貼文分析"]'
  ].join(", ");

  function viewCount(value) {
    if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) {
      return undefined;
    }
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
  }

  function readPost(node) {
    const id = node?.rest_id ?? node?.id_str ?? node?.legacy?.id_str;
    if (typeof id !== "string" || !postIdPattern.test(id)) return null;
    const count = viewCount(node.views?.count ?? node.ext_views?.count ?? node.legacy?.ext_views?.count);
    return { id, count };
  }

  function collectCounts(payload, fillGaps = false) {
    if (!payload || typeof payload !== "object") return;
    const pending = [payload];
    const visited = new WeakSet();
    let changed = false;
    while (pending.length) {
      const node = pending.pop();
      if (visited.has(node)) continue;
      visited.add(node);
      const post = readPost(node);
      if (post?.count !== undefined && (!fillGaps || !viewsById.has(post.id))) {
        changed ||= viewsById.get(post.id) !== post.count;
        viewsById.delete(post.id);
        viewsById.set(post.id, post.count);
        if (viewsById.size > cacheLimit) viewsById.delete(viewsById.keys().next().value);
      }
      for (const child of Object.values(node)) {
        if (child && typeof child === "object") pending.push(child);
      }
    }
    if (changed) scheduleRender();
  }

  function isXApi(value) {
    try {
      const url = new URL(value, location.href);
      return url.protocol === "https:" && (apiHost.test(url.hostname) ||
        (xHost.test(url.hostname) && /^\/(?:i\/api|api\/graphql|graphql)\//.test(url.pathname)));
    } catch {
      return false;
    }
  }

  // Observe responses the page already asked for. The original response remains available to X.
  window.fetch = new Proxy(window.fetch, {
    apply(fetch, receiver, args) {
      const request = Reflect.apply(fetch, receiver, args);
      const input = args[0];
      if (isXApi(input instanceof Request ? input.url : input)) {
        request.then((response) => {
          if (!response.ok || !isXApi(response.url) ||
              !/json/i.test(response.headers.get("content-type") || "")) return;
          return response.clone().json().then((payload) => collectCounts(payload));
        }).catch(() => {});
      }
      return request;
    }
  });

  const observedRequests = new WeakSet();
  XMLHttpRequest.prototype.open = new Proxy(XMLHttpRequest.prototype.open, {
    apply(open, xhr, args) {
      const result = Reflect.apply(open, xhr, args);
      if (isXApi(args[1]) && !observedRequests.has(xhr)) {
        observedRequests.add(xhr);
        xhr.addEventListener("load", () => {
          if (!isXApi(xhr.responseURL) || xhr.status < 200 || xhr.status >= 300) return;
          try {
            if (xhr.responseType === "json") collectCounts(xhr.response);
            if (xhr.responseType === "" || xhr.responseType === "text") {
              collectCounts(JSON.parse(xhr.responseText));
            }
          } catch {
            // The site may also use these endpoints for responses without JSON.
          }
        });
      }
      return result;
    }
  });

  function isOwnElement(candidate, article) {
    return candidate.closest("article") === article && !candidate.closest(quoteSelector);
  }

  function postIdFromHref(href) {
    if (!href) return undefined;
    try {
      const url = new URL(href, location.href);
      if (xHost.test(url.hostname)) return postIdFromPath(url.pathname);
    } catch {
      // A partially rendered card can have an incomplete permalink.
    }
    return undefined;
  }

  function postIdFromPath(path) {
    return path.match(postPathPattern)?.[1];
  }

  function permalinkId(article) {
    const frame = article.closest('[role="article"][data-href]');
    const frameId = postIdFromHref(frame?.getAttribute("data-href"));
    if (frameId) return frameId;
    const times = article.querySelectorAll("a[href] time");
    for (const time of times) {
      if (!isOwnElement(time, article)) continue;
      const id = postIdFromHref(time.closest("a[href]").getAttribute("href"));
      if (id) return id;
    }
    const nameLinks = article.querySelectorAll('[data-testid="User-Name"] a[href*="/status/"]');
    for (const link of nameLinks) {
      if (!isOwnElement(link, article)) continue;
      const id = postIdFromHref(link.getAttribute("href"));
      if (id) return id;
    }
    return undefined;
  }

  function fromReact(article) {
    const fiberKey = Object.keys(article).find((key) => key.startsWith("__reactFiber$"));
    let fiber = article[fiberKey];
    for (let depth = 0; fiber && depth < 60; depth++, fiber = fiber.return) {
      const tweet = fiber.memoizedProps?.tweet;
      if (!tweet) continue;
      const original = tweet.retweeted_status ?? tweet.retweeted_status_result?.result;
      const post = readPost(original) ?? readPost(tweet);
      if (post) return post;
    }
    return null;
  }

  function hasNativeViews(bar, id) {
    if (bar.querySelector(nativeAnalytics)) return true;
    return Array.from(bar.querySelectorAll('a[href*="/analytics"]'))
      .some((link) => postIdFromHref(link.getAttribute("href")) === id);
  }

  function toolbarCount(bar) {
    const label = bar.getAttribute("aria-label") ?? "";
    const match = label.match(/(?:^|[,，、]\s*)(\d[\d,\u00a0\u202f]*)\s*(?:views\b|次浏览|次瀏覽|次观看|次觀看)/i);
    return match ? viewCount(match[1].replace(/[^\d]/g, "")) : undefined;
  }

  function readStreamScript(script) {
    if (script.nodeName !== "SCRIPT" || script.hasAttribute("src")) return;
    const source = script.textContent;
    if (!source.includes('$R["tsr"]') || !source.includes("views")) return;
    // X's server-rendered page ships Relay results as JSON strings inside its data stream.
    for (const match of source.matchAll(/\bvalue:\s*("(?:\\.|[^"\\])*")/g)) {
      try {
        collectCounts(JSON.parse(JSON.parse(match[1])), true);
      } catch {
        // Other stream entries can carry plain text.
      }
    }
  }

  function makeIndicator() {
    const indicator = document.createElement("span");
    indicator.setAttribute("role", "img");
    const icon = document.createElement("span");
    icon.className = "x-timeline-views-icon";
    icon.setAttribute("aria-hidden", "true");
    for (let column = 0; column < 4; column++) icon.append(document.createElement("i"));
    const number = document.createElement("span");
    number.className = "x-timeline-views-number";
    indicator.append(icon, number);
    return indicator;
  }

  function updateIndicator(indicator, id, count, formats) {
    const label = formats.chinese ? `${formats.full.format(count)} 次浏览` : `${formats.full.format(count)} views`;
    indicator.setAttribute(mark, id);
    indicator.dataset.xTimelineCount = String(count);
    indicator.title = label;
    indicator.setAttribute("aria-label", label);
    indicator.lastElementChild.textContent = formats.compact.format(count);
  }

  function inSlot(slot, selector) {
    return slot?.matches(selector) ? slot : slot?.querySelector(selector);
  }

  function placeIndicator(bar, indicator) {
    const slots = Array.from(bar.children).filter((slot) => slot !== indicator);
    const reply = inSlot(slots[0], replySelector);
    const repost = inSlot(slots[1], repostSelector);
    const like = inSlot(slots[2], likeSelector);
    const hasFullToolbar = Boolean(reply && repost && like && slots[3]);
    const trailing = hasFullToolbar ? slots[3] : slots.find((slot) => inSlot(slot, trailingAction));
    indicator.toggleAttribute("data-x-timeline-layout", hasFullToolbar);
    if (indicator.parentElement !== bar || indicator.nextElementSibling !== (trailing ?? null)) {
      bar.insertBefore(indicator, trailing ?? null);
    }

    // Use an inactive native action as the color reference, including X's custom themes.
    const reference = [reply, repost, like].find((button) => button &&
      !button.matches(':hover, :focus-visible, [aria-pressed="true"], [data-testid="unlike"], [data-testid="unretweet"]'))
      ?? bar.querySelector(engagementSelector);
    if (!reference || reference.matches(":hover, :focus-visible")) return;
    const icon = reference.querySelector("svg") ?? reference;
    const color = getComputedStyle(icon).color;
    if (indicator.style.getPropertyValue("--x-timeline-views-color") !== color) {
      indicator.style.setProperty("--x-timeline-views-color", color);
    }
  }

  let formats;
  function render() {
    const locale = document.documentElement.lang || navigator.language;
    if (formats?.locale !== locale) {
      let supported = "en";
      try {
        supported = Intl.getCanonicalLocales(locale.replaceAll("_", "-"))[0] || supported;
      } catch {
        // Some pages set a nonstandard language tag.
      }
      formats = {
        locale,
        chinese: /^zh(?:-|$)/i.test(supported),
        full: new Intl.NumberFormat(supported),
        compact: new Intl.NumberFormat(supported, { notation: "compact", maximumFractionDigits: 1 })
      };
    }
    const detailPost = postIdFromPath(location.pathname);

    for (const article of document.querySelectorAll("article")) {
      const action = Array.from(article.querySelectorAll(engagementSelector))
        .find((candidate) => isOwnElement(candidate, article) && candidate.closest('[role="group"]'));
      const bar = action?.closest('[role="group"]');
      let indicator = Array.from(article.querySelectorAll(indicatorSelector))
        .find((candidate) => isOwnElement(candidate, article));
      if (!bar) {
        indicator?.remove();
        continue;
      }

      const linkId = permalinkId(article);
      const react = !linkId || !viewsById.has(linkId) ? fromReact(article) : null;
      const id = linkId ?? react?.id;
      if (!id || id === detailPost || hasNativeViews(bar, id)) {
        indicator?.remove();
        continue;
      }
      if (indicator?.getAttribute(mark) !== id) {
        indicator?.remove();
        indicator = null;
      }
      const count = viewsById.get(id) ?? toolbarCount(bar) ?? (react?.id === id ? react.count : undefined);
      if (count === undefined) continue;

      indicator ??= makeIndicator();
      if (indicator.dataset.xTimelineCount !== String(count) || indicator.dataset.xTimelineLocale !== locale) {
        updateIndicator(indicator, id, count, formats);
        indicator.dataset.xTimelineLocale = locale;
      }
      placeIndicator(bar, indicator);
    }
  }

  let scheduled = false;
  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (document.readyState !== "loading") render();
    }, 60);
  }

  function readStartupData() {
    const themeChanges = new MutationObserver(scheduleRender);
    const themeAttributes = { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-color-mode"] };
    themeChanges.observe(document.documentElement, themeAttributes);
    if (document.body) themeChanges.observe(document.body, themeAttributes);
    collectCounts(window.__INITIAL_DATA__, true);
    collectCounts(window.__INITIAL_STATE__, true);
    scheduleRender();
  }

  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") continue;
      readStreamScript(mutation.target);
      for (const node of mutation.addedNodes) readStreamScript(node);
    }
    scheduleRender();
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-label", "data-href", "data-testid", "href", "lang"]
  });
  document.addEventListener("transitionend", (event) => {
    if (event.propertyName === "color" && event.target instanceof Element &&
        event.target.matches(engagementSelector)) scheduleRender();
  });
  window.addEventListener("popstate", scheduleRender);
  window.addEventListener("load", scheduleRender, { once: true });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", scheduleRender);
  document.addEventListener("DOMContentLoaded", readStartupData, { once: true });
  scheduleRender();
})();
