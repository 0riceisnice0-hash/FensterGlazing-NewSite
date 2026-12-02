import { initHomeA } from './home-a.js';
import { openQuote, initQuoteOverlay } from './quote-overlay.js';
import Lenis from 'lenis';

document.documentElement.classList.add('js');

const legendAssistant = document.querySelector('[data-legend-assistant]');

if (legendAssistant) {
  const panel = legendAssistant.querySelector('[data-legend-panel]');
  const launcherWrap = legendAssistant.querySelector('[data-legend-launcher-wrap]');
  const launcher = legendAssistant.querySelector('[data-legend-launcher]');
  const prompt = legendAssistant.querySelector('[data-legend-prompt]');
  const closeButton = legendAssistant.querySelector('[data-legend-close]');
  const input = legendAssistant.querySelector('[data-legend-input]');
  const sendButton = legendAssistant.querySelector('[data-legend-send]');
  const messages = legendAssistant.querySelector('[data-legend-messages]');
  const composer = legendAssistant.querySelector('[data-legend-composer]');
  const consent = legendAssistant.querySelector('[data-legend-consent]');
  const notice = legendAssistant.querySelector('[data-legend-notice]');
  const clearChatButton = legendAssistant.querySelector('[data-legend-clear]');
  const endpoint = legendAssistant.dataset.legendEndpoint || '';
  const nonce = legendAssistant.dataset.legendNonce || '';
  const sprites = Array.from(legendAssistant.querySelectorAll('[data-legend-sprite]'));
  const sleepSprites = Array.from(legendAssistant.querySelectorAll('[data-legend-sleep-sprite]'));
  const launcherCharacter = legendAssistant.querySelector('[data-legend-character]');
  const roamer = legendAssistant.querySelector('[data-legend-roamer]');
  const roamerSprite = legendAssistant.querySelector('[data-legend-roamer-sprite]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const quoteFrameWraps = Array.from(document.querySelectorAll('[data-quote-frame-wrap]'));
  let replyTimer = 0;
  let spriteTimer = 0;
  let roamerSpriteTimer = 0;
  let roamerMotionTimer = 0;
  let sleepSpriteTimer = 0;
  let sleepAnimationVersion = 0;
  let inactivityTimer = 0;
  let roamerIsRight = false;
  let isOpen = false;
  let isTransitioning = false;
  let isSleeping = false;
  let wakePromise = null;
  let promptRevealed = false;
  let chatAcknowledged = true;
  let hasSentMessage = false;
  let restoreOpenState = false;
  let chatConversationId = '';
  const conversation = [];
  const welcomeMessage = messages.firstElementChild?.cloneNode(true);
  const chatStorageKey = 'fenster_legend_chat_v1';
  const promptDismissedStorageKey = 'fenster_legend_prompt_dismissed_v1';
  const chatStorageLifetime = 24 * 60 * 60 * 1000;
  const legendInactivityDelay = 20 * 1000;
  const legendCloseSleepDelay = 10 * 1000;
  const promptRevealThreshold = 240;

  const newLegendConversationId = () => `CHT-${(window.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').toUpperCase()}`.slice(0, 84);
  const newLegendMessageId = () => `LCM-${(window.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').toUpperCase()}`.slice(0, 84);

  const setLegendPromptDismissed = (dismissed) => {
    legendAssistant.classList.toggle('is-prompt-dismissed', dismissed);
    try {
      if (dismissed) window.sessionStorage.setItem(promptDismissedStorageKey, '1');
      else window.sessionStorage.removeItem(promptDismissedStorageKey);
    } catch (error) {
      // The visual dismissal still works when browser storage is unavailable.
    }
  };

  const recordLegendTranscript = (role, body) => {
    if (!websiteTracking.chatEndpoint || !chatConversationId || !body) return;
    const hasTrackingConsent = trackingConsentAccepted();
    const journeyId = hasTrackingConsent ? trackWebsiteEvent(role === 'user' ? 'chat_message_sent' : 'chat_reply_received', { cta: 'Legend AI assistant' }) : '';
    const payload = {
      conversation_id: chatConversationId,
      message_id: newLegendMessageId(),
      journey_id: journeyId,
      visitor_id: hasTrackingConsent ? visitorReference() : '',
      page_path: trackedPagePath(),
      role,
      body: String(body).slice(0, 900),
    };
    window.fetch(websiteTracking.chatEndpoint, {
      method: 'POST', mode: 'cors', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }).catch(() => {});
  };

  const spriteSequences = {
    idle: { row: 0, frames: [0, 1, 2, 3, 4, 5], timings: [900, 180, 180, 260, 260, 1400], loop: true },
    runningRight: { row: 1, frames: [0, 1, 2, 3, 4, 5, 6, 7], timings: [120, 120, 120, 120, 120, 120, 120, 220], loop: true },
    runningLeft: { row: 2, frames: [0, 1, 2, 3, 4, 5, 6, 7], timings: [120, 120, 120, 120, 120, 120, 120, 220], loop: true },
    jumping: { row: 4, frames: [0, 1, 2, 3, 4], timings: [240, 260, 300, 300, 340], loop: false },
  };

  const showSpriteFrame = (row, column) => {
    sprites.forEach((sprite) => {
      sprite.style.setProperty('--legend-row', row);
      sprite.style.setProperty('--legend-column', column);
    });
  };

  const playSprite = (name = 'idle') => {
    window.clearTimeout(spriteTimer);
    const sequence = spriteSequences[name] || spriteSequences.idle;
    let index = 0;

    if (reduceMotion.matches) {
      showSpriteFrame(sequence.row, sequence.frames[0]);
      return;
    }

    const advance = () => {
      showSpriteFrame(sequence.row, sequence.frames[index]);
      const delay = sequence.timings[index] || 160;
      index += 1;

      if (index >= sequence.frames.length) {
        if (!sequence.loop) {
          spriteTimer = window.setTimeout(() => playSprite('idle'), delay);
          return;
        }
        index = 0;
      }

      spriteTimer = window.setTimeout(advance, delay);
    };

    advance();
  };

  const sleepSequence = {
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    timings: [360, 320, 320, 340, 380, 420, 760, 900],
  };

  const showSleepFrame = (column) => {
    sleepSprites.forEach((sprite) => sprite.style.setProperty('--legend-sleep-column', column));
  };

  const runSleepFrames = (frames, timings, onComplete) => {
    window.clearTimeout(sleepSpriteTimer);
    const version = ++sleepAnimationVersion;
    let index = 0;

    const advance = () => {
      if (version !== sleepAnimationVersion) return;
      showSleepFrame(frames[index]);
      const delay = timings[index] || 220;
      index += 1;
      if (index >= frames.length) {
        sleepSpriteTimer = window.setTimeout(() => {
          if (version === sleepAnimationVersion) onComplete?.();
        }, delay);
        return;
      }
      sleepSpriteTimer = window.setTimeout(advance, delay);
    };

    advance();
  };

  const startSleepBreathing = () => {
    legendAssistant.classList.add('is-asleep');
    let breathingFrame = 6;
    const breathe = () => {
      if (!isSleeping) return;
      showSleepFrame(breathingFrame);
      breathingFrame = breathingFrame === 6 ? 7 : 6;
      sleepSpriteTimer = window.setTimeout(breathe, 1200);
    };
    breathe();
  };

  const sleepLegend = () => {
    if (isSleeping || isTransitioning || replyTimer) return;
    isSleeping = true;
    stopRoaming();
    window.clearTimeout(spriteTimer);
    legendAssistant.classList.add('is-sleeping');
    legendAssistant.classList.remove('is-asleep');

    if (reduceMotion.matches) {
      showSleepFrame(7);
      legendAssistant.classList.add('is-asleep');
      return;
    }

    runSleepFrames(sleepSequence.frames, sleepSequence.timings, startSleepBreathing);
  };

  const wakeLegend = () => {
    if (wakePromise) return wakePromise;
    if (!isSleeping) return Promise.resolve();

    wakePromise = new Promise((resolve) => {

      window.clearTimeout(sleepSpriteTimer);
      legendAssistant.classList.remove('is-asleep');
      if (reduceMotion.matches) {
        isSleeping = false;
        legendAssistant.classList.remove('is-sleeping');
        playSprite('idle');
        if (isOpen) startRoaming();
        wakePromise = null;
        resolve();
        return;
      }

      const reverseFrames = [...sleepSequence.frames].reverse();
      runSleepFrames(reverseFrames, reverseFrames.map(() => 120), () => {
        isSleeping = false;
        legendAssistant.classList.remove('is-sleeping');
        playSprite('idle');
        if (isOpen) startRoaming();
        wakePromise = null;
        resolve();
      });
    });
    return wakePromise;
  };

  const scheduleLegendSleep = (delay = legendInactivityDelay) => {
    window.clearTimeout(inactivityTimer);
    inactivityTimer = window.setTimeout(() => {
      if (replyTimer || isTransitioning) {
        scheduleLegendSleep();
        return;
      }
      sleepLegend();
    }, delay);
  };

  const registerLegendActivity = () => {
    scheduleLegendSleep();
    if (isSleeping) void wakeLegend();
  };

  const currentLegendScroll = () => Math.max(
    window.scrollY || 0,
    window.pageYOffset || 0,
    document.scrollingElement?.scrollTop || 0,
    document.documentElement.scrollTop || 0,
    document.body.scrollTop || 0,
  );

  const revealPromptAfterScroll = () => {
    if (promptRevealed || currentLegendScroll() < promptRevealThreshold) return;
    promptRevealed = true;
    legendAssistant.classList.add('is-prompt-visible');
  };

  const showRoamerFrame = (row, column) => {
    roamerSprite?.style.setProperty('--legend-row', row);
    roamerSprite?.style.setProperty('--legend-column', column);
  };

  const playRoamerSprite = (name = 'idle') => {
    window.clearTimeout(roamerSpriteTimer);
    const sequence = spriteSequences[name] || spriteSequences.idle;
    let index = 0;

    if (reduceMotion.matches) {
      showRoamerFrame(sequence.row, sequence.frames[0]);
      return;
    }

    const advance = () => {
      showRoamerFrame(sequence.row, sequence.frames[index]);
      const delay = sequence.timings[index] || 160;
      index = (index + 1) % sequence.frames.length;
      roamerSpriteTimer = window.setTimeout(advance, delay);
    };

    advance();
  };

  const stopRoaming = () => {
    window.clearTimeout(roamerMotionTimer);
    window.clearTimeout(roamerSpriteTimer);
  };

  const travelLegend = async (source, target, direction = 'up') => {
    if (!source || !target || reduceMotion.matches) return;

    const sourceRect = source.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (!sourceRect.width || !targetRect.width) return;

    let targetLeft = targetRect.left;
    let targetTop = targetRect.top;

    // The drawer is still translating in when the jump begins. Measure Legend's
    // destination against the drawer's settled right-edge position so he does
    // not chase the temporary off-screen transform and teleport back afterwards.
    if (panel.contains(target)) {
      const panelRect = panel.getBoundingClientRect();
      const settledPanelLeft = document.documentElement.clientWidth - panelRect.width;
      targetLeft -= panelRect.left - settledPanelLeft;
    }

    const traveller = document.createElement('span');
    const sourceSprite = source.querySelector('.legend-sprite');
    const travellerSprite = sourceSprite?.cloneNode(true);
    if (!travellerSprite) return;

    traveller.className = 'legend-assistant__traveller';
    traveller.setAttribute('aria-hidden', 'true');
    traveller.style.left = `${sourceRect.left}px`;
    traveller.style.top = `${sourceRect.top}px`;
    traveller.style.width = `${sourceRect.width}px`;
    traveller.style.height = `${sourceRect.height}px`;
    traveller.append(travellerSprite);
    document.body.append(traveller);

    const sequence = spriteSequences.jumping;
    let frameIndex = 0;
    let frameTimer = 0;
    const advanceFrame = () => {
      travellerSprite.style.setProperty('--legend-row', sequence.row);
      travellerSprite.style.setProperty('--legend-column', sequence.frames[frameIndex]);
      const delay = sequence.timings[frameIndex] || 280;
      if (frameIndex < sequence.frames.length - 1) {
        frameIndex += 1;
        frameTimer = window.setTimeout(advanceFrame, delay);
      }
    };
    advanceFrame();

    if (typeof traveller.animate !== 'function') {
      window.clearTimeout(frameTimer);
      traveller.remove();
      return;
    }

    const distanceX = targetLeft - sourceRect.left;
    const distanceY = targetTop - sourceRect.top;
    const targetScale = targetRect.width / sourceRect.width;
    const lift = direction === 'up' ? 84 : 58;
    const duration = 1440;
    const motion = traveller.animate([
      { transform: 'translate3d(0, 0, 0) scale(1)', offset: 0 },
      {
        transform: `translate3d(${distanceX * 0.14}px, ${(distanceY * 0.12) - (lift * 0.55)}px, 0) scale(${1 + ((targetScale - 1) * 0.14)})`,
        offset: 0.18,
      },
      {
        transform: `translate3d(${distanceX * 0.56}px, ${(distanceY * 0.5) - lift}px, 0) scale(${1 + ((targetScale - 1) * 0.56)})`,
        offset: 0.56,
      },
      {
        transform: `translate3d(${distanceX * 0.86}px, ${(distanceY * 0.84) - (lift * 0.36)}px, 0) scale(${1 + ((targetScale - 1) * 0.86)})`,
        offset: 0.84,
      },
      {
        transform: `translate3d(${distanceX}px, ${distanceY}px, 0) scale(${targetScale})`,
        offset: 1,
      },
    ], {
      duration,
      easing: 'cubic-bezier(0.34, 0.72, 0.32, 1)',
      fill: 'forwards',
    });

    try {
      await motion.finished;
    } catch (error) {
      // A resize or navigation can cancel the visual handoff safely.
    }

    window.clearTimeout(frameTimer);
    traveller.remove();
  };

  const startRoaming = () => {
    stopRoaming();

    if (isSleeping) return;

    if (!roamer || !roamerSprite || reduceMotion.matches) {
      showRoamerFrame(spriteSequences.idle.row, spriteSequences.idle.frames[0]);
      return;
    }

    const scheduleNextRun = () => {
      const pause = roamerIsRight ? 2800 : 3400;
      playRoamerSprite('idle');
      roamerMotionTimer = window.setTimeout(() => {
        const movingRight = !roamerIsRight;
        playRoamerSprite(movingRight ? 'runningRight' : 'runningLeft');
        roamer.classList.toggle('is-at-right', movingRight);
        roamerMotionTimer = window.setTimeout(() => {
          roamerIsRight = movingRight;
          scheduleNextRun();
        }, 2200);
      }, pause);
    };

    scheduleNextRun();
  };

  const syncCookieOffset = () => {
    const banner = document.querySelector('[data-fg-cookie-consent]');
    let offset = 0;
    const isDialog = Boolean(banner && banner.matches('dialog'));
    const dialogIsOpen = Boolean(isDialog && banner.hasAttribute('open'));
    const bannerIsVisible = Boolean(banner && (isDialog ? dialogIsOpen : !banner.hidden));

    // A native modal belongs to the browser's top layer, so Legend should
    // leave the stage entirely while the visitor makes the required choice.
    // The legacy bottom banner still needs its measured vertical offset.
    legendAssistant.classList.toggle('is-cookie-modal-open', dialogIsOpen);

    if (bannerIsVisible && !isDialog) {
      offset = Math.ceil(banner.getBoundingClientRect().height + 16);
    }

    legendAssistant.style.setProperty('--legend-cookie-offset', `${offset}px`);
  };

  const observeCookieControls = () => {
    const controls = document.querySelectorAll('[data-fg-cookie-consent]');
    const observer = new MutationObserver(syncCookieOffset);
    controls.forEach((control) => observer.observe(control, { attributes: true, attributeFilter: ['hidden', 'open'] }));
    syncCookieOffset();
  };

  const syncQuoteFrameVisibility = () => {
    const quoteFrameLoaded = quoteFrameWraps.some((frameWrap) => (
      frameWrap.classList.contains('is-loaded') || Boolean(frameWrap.querySelector('iframe[src]'))
    ));

    legendAssistant.classList.toggle('is-quote-frame-loaded', quoteFrameLoaded);
  };

  const observeQuoteFrames = () => {
    if (!quoteFrameWraps.length) return;

    const observer = new MutationObserver(syncQuoteFrameVisibility);
    quoteFrameWraps.forEach((frameWrap) => {
      observer.observe(frameWrap, { attributes: true, attributeFilter: ['class'] });
      frameWrap.querySelectorAll('iframe').forEach((iframe) => {
        observer.observe(iframe, { attributes: true, attributeFilter: ['src'] });
      });
    });
    syncQuoteFrameVisibility();
  };

  const resizeInput = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
  };

  const scrollToLatestMessage = () => {
    messages.scrollTop = messages.scrollHeight;
  };

  const scrollToLatestMessageAfterLayout = () => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(scrollToLatestMessage);
    });
  };

  const syncConsentVisibility = () => {
    if (consent) consent.hidden = hasSentMessage;
  };

  const appendLegendFormatting = (element, text) => {
    const parts = text.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]{1,80}\]\(\/[a-zA-Z0-9_\-/.?=&%#]+\))/g);

    parts.forEach((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        element.append(strong);
        return;
      }

      const link = part.match(/^\[([^\]\n]{1,80})\]\((\/[a-zA-Z0-9_\-/.?=&%#]+)\)$/);
      if (link) {
        const url = new URL(link[2], window.location.origin);
        if (url.origin === window.location.origin && url.pathname.startsWith('/')) {
          const anchor = document.createElement('a');
          anchor.href = `${url.pathname}${url.search}${url.hash}`;
          anchor.textContent = link[1];
          element.append(anchor);
          return;
        }
      }

      element.append(document.createTextNode(part));
    });
  };

  const addMessage = (text, role) => {
    const message = document.createElement('div');
    const author = document.createElement('span');
    const copy = document.createElement('p');
    message.className = `legend-message legend-message--${role}`;
    author.className = 'legend-message__author';
    author.textContent = role === 'assistant' ? 'Legend' : 'You';
    if (role === 'assistant') {
      appendLegendFormatting(copy, text);
    } else {
      copy.textContent = text;
    }
    message.append(author, copy);
    messages.append(message);
    scrollToLatestMessage();
  };

  const storedConversation = (value) => {
    if (!Array.isArray(value)) return [];

    return value
      .filter((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string')
      .slice(-16)
      .map((item) => ({
        role: item.role,
        content: item.content.trim().slice(0, 900),
      }))
      .filter((item) => item.content);
  };

  const readLegendState = () => {
    try {
      const state = JSON.parse(window.localStorage.getItem(chatStorageKey) || 'null');
      const updatedAt = Number(state?.updatedAt || 0);

      if (!state || state.version !== 1 || !state.acknowledged || Date.now() - updatedAt > chatStorageLifetime) {
        if (state) window.localStorage.removeItem(chatStorageKey);
        return null;
      }

      return {
        acknowledged: true,
        hasSentMessage: Boolean(state.hasSentMessage || state.conversation?.some?.((item) => item?.role === 'user')),
        open: Boolean(state.open),
        conversationId: typeof state.conversationId === 'string' ? state.conversationId : '',
        conversation: storedConversation(state.conversation),
      };
    } catch (error) {
      return null;
    }
  };

  const persistLegendState = () => {
    if (!chatAcknowledged) return;

    try {
      window.localStorage.setItem(chatStorageKey, JSON.stringify({
        version: 1,
        acknowledged: true,
        hasSentMessage,
        open: isOpen,
        conversationId: chatConversationId,
        updatedAt: Date.now(),
        conversation: storedConversation(conversation),
      }));
    } catch (error) {
      // The chat still works for this page when browser storage is unavailable.
    }
  };

  const renderConversation = () => {
    if (welcomeMessage) {
      messages.replaceChildren(welcomeMessage.cloneNode(true));
    } else {
      messages.replaceChildren();
    }

    conversation.forEach((item) => addMessage(item.content, item.role));
  };

  const restoreLegendState = () => {
    const state = readLegendState();
    if (!state) return;

    conversation.splice(0, conversation.length, ...state.conversation);
    chatConversationId = state.conversationId || newLegendConversationId();
    hasSentMessage = state.hasSentMessage;
    restoreOpenState = state.open;
    syncConsentVisibility();
    renderConversation();
  };

  const clearLegendChat = () => {
    if (replyTimer) return;
    conversation.splice(0, conversation.length);
    renderConversation();
    persistLegendState();
    input.value = '';
    resizeInput();
    sendButton.disabled = true;
    input.focus();
  };

  const addTypingIndicator = () => {
    const indicator = document.createElement('div');
    indicator.className = 'legend-message legend-message--assistant legend-message--typing';
    indicator.dataset.legendTyping = '';
    indicator.innerHTML = '<span class="screen-reader-text">Legend is typing</span><i></i><i></i><i></i>';
    messages.append(indicator);
    scrollToLatestMessage();
  };

  const normalisePageText = (value) => value
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const collectHighPriorityFacts = () => {
    const facts = [];
    const seen = new Set();
    const candidates = document.querySelectorAll([
      'main .fg-product-pulse--usps',
      'main [aria-label*="specification" i]',
      'main [aria-label*="technical" i]',
      'main .fg-product-intel__summary',
      'main .fg-sash-stage__facts',
      'main .fg-team-person',
    ].join(','));

    candidates.forEach((element) => {
      const label = element.getAttribute('aria-label') || '';
      const copy = normalisePageText(`${label}\n${element.textContent || ''}`).slice(0, 1600);
      const key = copy.toLowerCase();
      if (!copy || seen.has(key)) return;
      seen.add(key);
      facts.push(copy);
    });

    return facts.slice(0, 24).join('\n\n').slice(0, 12000);
  };

  const collectPageContext = () => {
    const description = document.querySelector('meta[name="description"]')?.content || '';
    const headerText = document.querySelector('.site-header')?.textContent || '';
    const mainText = document.querySelector('main')?.textContent || '';
    const footerText = document.querySelector('.site-footer')?.textContent || '';
    const pageUrl = new URL(window.location.href);
    pageUrl.username = '';
    pageUrl.password = '';
    pageUrl.search = '';
    pageUrl.hash = '';

    return {
      page_title: document.title.slice(0, 180),
      page_url: pageUrl.href.slice(0, 1000),
      page_description: description.slice(0, 320),
      page_facts: collectHighPriorityFacts(),
      page_text: normalisePageText(`${headerText}\n\n${mainText}\n\n${footerText}`).slice(0, 60000),
    };
  };

  const requestLegendReply = async (message) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Fenster-Legend-Nonce': nonce,
        },
        body: JSON.stringify({
          message,
          conversation: conversation.slice(-8),
          ...collectPageContext(),
        }),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok || typeof payload.reply !== 'string' || !payload.reply.trim()) {
        const error = new Error(payload.message || 'Legend could not answer just now.');
        error.code = payload.code || 'request_failed';
        throw error;
      }

      return payload.reply.trim();
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const openChat = async () => {
    if (isTransitioning || isOpen) return;

    window.clearTimeout(inactivityTimer);
    await wakeLegend();

    isOpen = true;
    persistLegendState();
    if (trackingConsentAccepted()) trackWebsiteEvent('chat_opened', { cta: 'Legend AI assistant' });
    isTransitioning = true;
    document.documentElement.classList.add('legend-chat-open');
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    stopRoaming();
    roamer?.classList.remove('is-at-right');
    roamerIsRight = false;
    showRoamerFrame(spriteSequences.jumping.row, spriteSequences.jumping.frames[0]);

    const travel = travelLegend(launcherCharacter, roamer, 'up');
    legendAssistant.classList.add('is-transitioning');
    await travel;

    legendAssistant.classList.add('is-open', 'has-arrived');
    legendAssistant.classList.remove('is-transitioning');
    isTransitioning = false;
    startRoaming();
    scheduleLegendSleep();
    scrollToLatestMessageAfterLayout();
    input.focus();
  };

  const restoreOpenChat = () => {
    if (!restoreOpenState || isOpen) return;

    isOpen = true;
    document.documentElement.classList.add('legend-chat-open');
    panel.hidden = false;
    panel.classList.add('is-restored');
    launcher.setAttribute('aria-expanded', 'true');
    legendAssistant.classList.add('is-open', 'has-arrived');
    roamer?.classList.remove('is-at-right');
    roamerIsRight = false;
    showRoamerFrame(spriteSequences.idle.row, spriteSequences.idle.frames[0]);
    startRoaming();
    scheduleLegendSleep();
    scrollToLatestMessageAfterLayout();
  };

  const closeChat = async ({ sleepAfterClose = false } = {}) => {
    if (isTransitioning || !isOpen) return;

    isTransitioning = true;
    isOpen = false;
    persistLegendState();
    launcher.setAttribute('aria-expanded', 'false');
    stopRoaming();

    const travel = travelLegend(roamer, launcherCharacter, 'down');
    panel.classList.remove('is-restored');
    panel.classList.add('is-closing');
    legendAssistant.classList.add('is-transitioning');
    legendAssistant.classList.remove('is-open', 'has-arrived');
    await travel;
    panel.hidden = true;
    panel.classList.remove('is-closing');
    document.documentElement.classList.remove('legend-chat-open');

    roamer?.classList.remove('is-at-right');
    roamerIsRight = false;
    showRoamerFrame(spriteSequences.idle.row, spriteSequences.idle.frames[0]);
    legendAssistant.classList.remove('is-transitioning');
    isTransitioning = false;
    playSprite('idle');
    scheduleLegendSleep(sleepAfterClose ? legendCloseSleepDelay : legendInactivityDelay);
    launcher.focus();
  };

  const sendMessage = async () => {
    const text = input.value.trim();
    if (!chatAcknowledged || !text || replyTimer) return;

    registerLegendActivity();

    chatConversationId = chatConversationId || newLegendConversationId();
    hasSentMessage = true;
    syncConsentVisibility();
    addMessage(text, 'user');
    conversation.push({ role: 'user', content: text });
    recordLegendTranscript('user', text);
    persistLegendState();
    input.value = '';
    resizeInput();
    sendButton.disabled = true;
    input.disabled = true;
    addTypingIndicator();
    replyTimer = 1;
    try {
      const reply = await requestLegendReply(text);
      messages.querySelector('[data-legend-typing]')?.remove();
      addMessage(reply, 'assistant');
      conversation.push({ role: 'assistant', content: reply });
      recordLegendTranscript('assistant', reply);
      persistLegendState();
    } catch (error) {
      messages.querySelector('[data-legend-typing]')?.remove();
      let fallback = 'I’m having trouble connecting just now. Please try again shortly, or contact the Fenster team if you need help now.';
      if (error?.code === 'not_configured') {
        fallback = 'My AI connection hasn’t been switched on yet. Once the server key is added, I’ll be able to answer using this page.';
      } else if (error?.code === 'rate_limited') {
        fallback = 'I’ve received a lot of messages in a short time. Please wait a moment and try again. My AI connection is still online.';
      }
      addMessage(fallback, 'assistant');
    } finally {
      input.disabled = false;
      replyTimer = 0;
      playSprite('idle');
      scheduleLegendSleep();
      input.focus();
    }
  };

  const openLegendFromTrigger = async () => {
    scheduleLegendSleep();
    await wakeLegend();
    await openChat();
  };

  launcher.addEventListener('click', () => {
    void openLegendFromTrigger();
  });
  prompt?.addEventListener('click', (event) => {
    event.stopPropagation();
    setLegendPromptDismissed(true);
  });
  closeButton.addEventListener('click', () => closeChat({ sleepAfterClose: true }));
  clearChatButton?.addEventListener('click', clearLegendChat);
  sendButton.addEventListener('click', sendMessage);
  input.addEventListener('input', () => {
    registerLegendActivity();
    sendButton.disabled = !input.value.trim() || Boolean(replyTimer);
    resizeInput();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) closeChat();
  });
  legendAssistant.addEventListener('pointerdown', (event) => {
    if (event.target.closest('[data-legend-close], [data-legend-launcher], [data-legend-prompt-action], [data-legend-prompt-close]')) return;
    registerLegendActivity();
  });
  legendAssistant.addEventListener('focusin', (event) => {
    if (event.target.closest('[data-legend-close]')) return;
    registerLegendActivity();
  });
  launcherWrap?.addEventListener('pointerenter', registerLegendActivity);
  messages.addEventListener('wheel', registerLegendActivity, { passive: true });
  messages.addEventListener('touchmove', registerLegendActivity, { passive: true });
  let promptScrollFrame = 0;
  const watchLegendScroll = () => {
    if (promptScrollFrame || promptRevealed) return;
    promptScrollFrame = window.requestAnimationFrame(() => {
      promptScrollFrame = 0;
      revealPromptAfterScroll();
    });
  };
  window.addEventListener('scroll', watchLegendScroll, { passive: true });
  document.addEventListener('scroll', watchLegendScroll, { passive: true, capture: true });
  window.addEventListener('touchmove', watchLegendScroll, { passive: true });
  window.addEventListener('touchend', watchLegendScroll, { passive: true });
  window.visualViewport?.addEventListener('scroll', watchLegendScroll, { passive: true });
  window.addEventListener('resize', syncCookieOffset);
  window.addEventListener('load', syncCookieOffset, { once: true });
  window.addEventListener('storage', (event) => {
    if (event.key !== chatStorageKey || replyTimer) return;
    const state = readLegendState();
    if (!state) return;
    conversation.splice(0, conversation.length, ...state.conversation);
    hasSentMessage = state.hasSentMessage;
    syncConsentVisibility();
    renderConversation();
  });

  legendAssistant.classList.add('is-chat-acknowledged');
  try {
    setLegendPromptDismissed(window.sessionStorage.getItem(promptDismissedStorageKey) === '1');
  } catch (error) {
    setLegendPromptDismissed(false);
  }
  restoreLegendState();
  syncConsentVisibility();
  playSprite('idle');
  showRoamerFrame(spriteSequences.idle.row, spriteSequences.idle.frames[0]);
  revealPromptAfterScroll();
  restoreOpenChat();
  if (!isOpen) scheduleLegendSleep();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observeCookieControls, { once: true });
    document.addEventListener('DOMContentLoaded', observeQuoteFrames, { once: true });
  } else {
    observeCookieControls();
    observeQuoteFrames();
  }
}

document.querySelectorAll('[data-fg-composite-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('[data-fg-composite-track]');
  const slides = [...carousel.querySelectorAll('[data-fg-composite-slide]')];
  const panels = [...carousel.querySelectorAll('[data-fg-composite-spec-panel]')];
  const dots = [...carousel.querySelectorAll('[data-fg-composite-dot]')];
  const previous = carousel.querySelector('[data-fg-composite-prev]');
  const next = carousel.querySelector('[data-fg-composite-next]');
  const name = carousel.querySelector('[data-fg-composite-name]');
  const count = carousel.querySelector('[data-fg-composite-count]');

  if (!track || slides.length < 2) return;

  let activeIndex = 0;
  let pointerStart = null;
  let dragDistance = 0;

  const showSlide = (requestedIndex) => {
    activeIndex = (requestedIndex + slides.length) % slides.length;
    track.style.setProperty('--fg-composite-index', String(activeIndex));
    track.style.setProperty('--fg-composite-drag', '0');
    track.classList.remove('is-dragging');
    dragDistance = 0;

    slides.forEach((slide, index) => {
      slide.setAttribute('aria-hidden', index === activeIndex ? 'false' : 'true');
    });
    panels.forEach((panel, index) => {
      panel.hidden = index !== activeIndex;
    });
    dots.forEach((dot, index) => {
      dot.setAttribute('aria-pressed', index === activeIndex ? 'true' : 'false');
    });

    const activeName = slides[activeIndex].querySelector('h3')?.textContent?.trim() || '';
    if (name) name.textContent = activeName;
    if (count) count.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
  };

  previous?.addEventListener('click', () => showSlide(activeIndex - 1));
  next?.addEventListener('click', () => showSlide(activeIndex + 1));
  dots.forEach((dot, index) => dot.addEventListener('click', () => showSlide(index)));

  track.addEventListener('pointerdown', (event) => {
    if (window.matchMedia('(min-width: 861px)').matches) return;
    pointerStart = { id: event.pointerId, x: event.clientX };
    dragDistance = 0;
    track.setPointerCapture(event.pointerId);
    track.classList.add('is-dragging');
  });

  track.addEventListener('pointermove', (event) => {
    if (!pointerStart || event.pointerId !== pointerStart.id) return;
    dragDistance = event.clientX - pointerStart.x;
    track.style.setProperty('--fg-composite-drag', String(dragDistance));
  });

  const finishDrag = (event) => {
    if (!pointerStart || event.pointerId !== pointerStart.id) return;
    const threshold = Math.min(70, track.clientWidth * 0.16);
    const direction = dragDistance < -threshold ? 1 : (dragDistance > threshold ? -1 : 0);
    pointerStart = null;
    showSlide(activeIndex + direction);
  };

  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);
  showSlide(0);
});

document.querySelectorAll('[data-fg-cd-range]').forEach((range) => {
  const tabs = [...range.querySelectorAll('[data-fg-cd-range-tab]')];
  const images = [...range.querySelectorAll('[data-fg-cd-range-image]')];
  const panels = [...range.querySelectorAll('[data-fg-cd-range-panel]')];
  const name = range.querySelector('[data-fg-cd-range-name]');

  const activate = (target) => {
    tabs.forEach((tab) => tab.setAttribute('aria-selected', tab.dataset.fgCdRangeTab === target ? 'true' : 'false'));
    images.forEach((image) => { image.hidden = image.dataset.fgCdRangeImage !== target; });
    panels.forEach((panel) => { panel.hidden = panel.dataset.fgCdRangePanel !== target; });
    const activeTab = tabs.find((tab) => tab.dataset.fgCdRangeTab === target);
    if (name && activeTab) name.textContent = activeTab.querySelector('strong')?.textContent || '';
  };

  tabs.forEach((tab) => tab.addEventListener('click', () => activate(tab.dataset.fgCdRangeTab || '0')));
  if (tabs.length) activate('0');
});

document.querySelectorAll('[data-fg-cd-config]').forEach((config) => {
  const tabs = [...config.querySelectorAll('[data-fg-cd-config-tab]')];
  const panels = [...config.querySelectorAll('[data-fg-cd-config-panel]')];

  const activate = (target) => {
    tabs.forEach((tab) => tab.setAttribute('aria-selected', tab.dataset.fgCdConfigTab === target ? 'true' : 'false'));
    panels.forEach((panel) => { panel.hidden = panel.dataset.fgCdConfigPanel !== target; });
  };

  tabs.forEach((tab) => tab.addEventListener('click', () => activate(tab.dataset.fgCdConfigTab || 'colour')));
  if (tabs.length) activate('colour');
});

/*
 * Composite door wall: a soft continuous drift you can also grab and explore.
 *
 * The track is rendered twice, so scrolling past the halfway point can be
 * rewound by exactly half the scroll width and the loop never shows a seam.
 * Drift is driven by scrollLeft rather than a CSS animation so a drag and the
 * automatic movement act on the same property and cannot fight each other.
 * It pauses on hover, while dragging, and for a moment after a drag, then
 * eases back to drifting once the pointer has left.
 */
document.querySelectorAll('[data-fg-door-wall]').forEach((viewport) => {
  const track = viewport.querySelector('.fg-cd3-wall__track');
  if (!track) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canDrift = window.matchMedia('(min-width: 861px)');
  // Pixels per frame, so roughly SPEED x 60 per second. Tune here.
  const SPEED = 0.9;
  const RESUME_DELAY = 1400;

  let frame = null;
  let hovering = false;
  let dragging = false;
  let resumeTimer = null;
  let visible = true;
  // The drift is sub-pixel per frame, and reading scrollLeft back rounds that
  // away, so the position is tracked here and written to the element.
  let offset = viewport.scrollLeft;

  const halfway = () => track.scrollWidth / 2;

  // Keep the scroll position inside the first copy of the list.
  const rewind = () => {
    const half = halfway();
    if (half <= 0) return;
    if (offset >= half) offset -= half;
    else if (offset < 0) offset += half;
  };

  const shouldDrift = () =>
    visible && !hovering && !dragging && canDrift.matches && !reduceMotion.matches;

  const stop = () => {
    if (frame === null) return;
    cancelAnimationFrame(frame);
    frame = null;
  };

  const tick = () => {
    if (!shouldDrift()) {
      frame = null;
      return;
    }
    offset += SPEED;
    rewind();
    viewport.scrollLeft = offset;
    frame = requestAnimationFrame(tick);
  };

  const start = () => {
    if (frame !== null || !shouldDrift()) return;
    offset = viewport.scrollLeft;
    frame = requestAnimationFrame(tick);
  };

  const resumeSoon = () => {
    window.clearTimeout(resumeTimer);
    resumeTimer = window.setTimeout(start, RESUME_DELAY);
  };

  viewport.addEventListener('pointerenter', () => {
    hovering = true;
    stop();
  });

  viewport.addEventListener('pointerleave', () => {
    hovering = false;
    if (!dragging) resumeSoon();
  });

  let startX = 0;
  let startScroll = 0;

  viewport.addEventListener('pointerdown', (event) => {
    // Touch keeps native momentum scrolling; only pointer dragging is handled.
    if (event.pointerType === 'touch') return;
    dragging = true;
    startX = event.clientX;
    startScroll = viewport.scrollLeft;
    stop();
    viewport.classList.add('is-dragging');
    viewport.setPointerCapture(event.pointerId);
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    event.preventDefault();
    offset = startScroll - (event.clientX - startX);
    rewind();
    viewport.scrollLeft = offset;
  });

  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture?.(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
    resumeSoon();
  };

  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);

  // Wheel, trackpad and keyboard scrolling move it too; keep our offset in step
  // so the drift picks up from wherever the visitor left it.
  viewport.addEventListener('scroll', () => {
    if (dragging || frame !== null) return;
    offset = viewport.scrollLeft;
  }, { passive: true });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      });
    }, { threshold: 0 }).observe(viewport);
  }

  reduceMotion.addEventListener?.('change', () => (shouldDrift() ? start() : stop()));
  canDrift.addEventListener?.('change', () => (shouldDrift() ? start() : stop()));

  start();
});

/*
 * Composite collections: dots for the mobile swipe carousel. The track is a
 * plain scroll-snap rail, so the dots only have to report which card is
 * nearest the start edge.
 */
document.querySelectorAll('[data-fg-collection-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('.fg-cd3-collections__grid');
  const dots = [...carousel.querySelectorAll('[data-fg-collection-dot]')];
  const cards = track ? [...track.children] : [];
  if (!track || !dots.length || !cards.length) return;

  let ticking = false;
  const sync = () => {
    ticking = false;
    let nearest = 0;
    let best = Infinity;
    cards.forEach((card, index) => {
      const distance = Math.abs(card.offsetLeft - track.scrollLeft - track.clientLeft);
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    });
    dots.forEach((dot, index) => dot.classList.toggle('is-active', index === nearest));
  };

  track.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(sync);
  }, { passive: true });

  sync();
});

// The slab layers open one at a time. Only one can be open, so the block never
// grows back into the wall of text it replaced, and the panel keeps a steady
// height instead of shunting the stats down the page as you read.  The first
// layer is open in the markup, so this works as a plain list with JS off.
/*
 * Slab layer explorer.
 *
 * EXACTLY ONE ROW IS OPEN AT ALL TIMES, including on load, and that is a
 * requirement rather than a preference: since 2026-08-27 the drawing beside the
 * list highlights whichever layer is open, so collapsing to nothing would leave
 * a cutaway pointing at a component nobody selected. Clicking the open row is
 * therefore a no-op rather than a close.
 *
 * `data-fg-anatomy-collapsible` OPTS AN INSTANCE OUT OF THAT, and it exists
 * because the casement chapter reuses this controller for a plain list with no
 * drawing beside it. There, nothing depends on something being open, and the
 * owner asked for it to start closed and take a click. It is opt-in rather than
 * the new default precisely so the slab explorer keeps the behaviour it needs:
 * this controller has two callers and only one of them has a cutaway.
 *
 * The only other thing this does is write the open index to the root as
 * `data-active-layer`. Everything visual hangs off that one attribute in the
 * stylesheet, including the leader dot's position, so there are no geometry
 * numbers in here to drift out of step with the ones in the SCSS.
 */
document.querySelectorAll('[data-fg-anatomy]').forEach((explorer) => {
  const toggles = [...explorer.querySelectorAll('[data-fg-anatomy-toggle]')];
  if (!toggles.length) return;

  const collapsible = explorer.hasAttribute('data-fg-anatomy-collapsible');

  const closeAll = () => {
    toggles.forEach((other) => {
      const body = document.getElementById(other.getAttribute('aria-controls'));
      other.setAttribute('aria-expanded', 'false');
      if (body) body.hidden = true;
    });
  };

  const open = (toggle) => {
    toggles.forEach((other) => {
      const body = document.getElementById(other.getAttribute('aria-controls'));
      const on = other === toggle;
      other.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (body) body.hidden = !on;
    });
    const index = toggle.dataset.fgAnatomyLayer;
    if (index != null) explorer.dataset.activeLayer = index;
  };

  toggles.forEach((toggle) => {
    toggle.addEventListener('click', () => {
      if (toggle.getAttribute('aria-expanded') === 'true') {
        // A no-op where a drawing depends on something being open; a close
        // where the list stands on its own.
        if (collapsible) closeAll();
        return;
      }
      open(toggle);
    });
  });

  // Re-assert from the markup so the attribute and the accordion cannot start
  // out of step if the open row is ever changed in PHP. A collapsible instance
  // with nothing marked open in the markup stays shut: falling back to the
  // first row is what was forcing the casement list open despite every toggle
  // being written as aria-expanded="false".
  const marked = toggles.find((t) => t.getAttribute('aria-expanded') === 'true');
  const initial = marked || (collapsible ? null : toggles[0]);
  if (initial) open(initial);
});

/*
 * Care guide selector.
 *
 * Every panel is in the markup, so with JavaScript off the page is one long
 * readable document rather than an empty shell. This only narrows it to the
 * chosen product. The URL hash is kept in step so a guide can be linked to
 * directly, which matters when we send somebody a link to the bifold steps.
 */
document.querySelectorAll('[data-fg-care-guides]').forEach((widget) => {
  const tabs = [...widget.querySelectorAll('[data-fg-care-tab]')];
  const panels = [...widget.querySelectorAll('[data-fg-care-panel]')];
  if (!tabs.length || !panels.length) return;

  const activate = (target, { focus = false, setHash = false } = {}) => {
    const known = panels.some((panel) => panel.dataset.fgCarePanel === target);
    if (!known) return;

    tabs.forEach((tab) => {
      const selected = tab.dataset.fgCareTab === target;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });

    panels.forEach((panel) => { panel.hidden = panel.dataset.fgCarePanel !== target; });

    if (setHash && window.history.replaceState) {
      window.history.replaceState(null, '', `#guide-${target}`);
    }
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => activate(tab.dataset.fgCareTab, { setHash: true }));

    // Roving focus, so the picker behaves like a tablist rather than a wall of
    // buttons a keyboard user has to walk through one at a time.
    tab.addEventListener('keydown', (event) => {
      const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      const step = keys[event.key];
      if (!step) return;
      event.preventDefault();
      const index = tabs.indexOf(tab);
      const next = tabs[(index + step + tabs.length) % tabs.length];
      if (next) activate(next.dataset.fgCareTab, { focus: true, setHash: true });
    });
  });

  const fromHash = (window.location.hash || '').replace(/^#guide-/, '');
  activate(fromHash || tabs[0].dataset.fgCareTab);
});

/**
 * Secondary glazing: the five styles and their sections.
 *
 * A tablist over the five opening styles, each panel carrying the
 * manufacturer's jamb section for both fixing methods.
 *
 * Progressive enhancement in the honest direction, the same bargain the bifold
 * rail makes: all five panels and all nine drawings ship in the markup and the
 * picker ships `hidden`. With no JavaScript the visitor gets the whole set
 * stacked, which is complete rather than broken. If anything here throws, the
 * picker simply stays hidden and nothing is lost.
 *
 * `is-enhanced` on the section is the only thing the stylesheet reads from this
 * controller, and it does one job: drop the rules that separate the stacked
 * panels, which would otherwise put a rule above whichever panel is showing.
 *
 * Roving tabindex, because five buttons all in the tab order is five stops for
 * one control. Arrows move, Home and End jump.
 */
document.querySelectorAll('[data-fg-sg-styles]').forEach((section) => {
  const picker = section.querySelector('[role="tablist"]');
  const tabs = [...section.querySelectorAll('[data-fg-sg-tab]')];
  const panels = [...section.querySelectorAll('[data-fg-sg-panel]')];
  if (!picker || tabs.length < 2 || !panels.length) return;

  const select = (slug, moveFocus) => {
    tabs.forEach((tab) => {
      const on = tab.dataset.fgSgTab === slug;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on && moveFocus) {
        tab.focus();
        /* The picker is a swipe rail under 860px, so a keyboard move can land on
           a tab that is off screen. `nearest` on both axes keeps the page still
           and only scrolls the rail. No smooth behaviour: it applies to user
           scrolling too in Chrome, which is what made the bifold rail feel laggy. */
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    panels.forEach((panel) => {
      if (panel.dataset.fgSgPanel === slug) panel.removeAttribute('hidden');
      else panel.setAttribute('hidden', '');
    });
  };

  picker.hidden = false;
  section.classList.add('is-enhanced');
  select(tabs[0].dataset.fgSgTab, false);

  picker.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-fg-sg-tab]');
    if (tab) select(tab.dataset.fgSgTab, false);
  });

  picker.addEventListener('keydown', (event) => {
    const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    if (current < 0) return;

    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next === null) return;

    event.preventDefault();
    select(tabs[next].dataset.fgSgTab, true);
  });
});

/*
 * Bi-fold configurations: one swipe rail, with pane-count buttons that jump
 * into it.
 *
 * The rail is the interaction and the buttons are a shortcut into it, so there
 * is one piece of state (where the rail is scrolled to) rather than two that
 * can disagree. Scrolling updates the buttons; pressing a button scrolls the
 * rail. Same model as the colour hub rail the owner approved: native scroll on
 * touch and trackpad, click-drag added for a mouse, and a position counter
 * because a rail with no affordance does not say how much more there is.
 *
 * Progressive enhancement in the honest direction: the rail is a native
 * horizontal scroller with every layout in it before any of this runs, and the
 * controls ship hidden. If anything here throws, the visitor still has all
 * seventeen layouts and can still scroll them.
 */
document.querySelectorAll('[data-fg-bifold-rail]').forEach((rail) => {
  const section = rail.closest('.fg-bfc');
  if (!section) return;

  const controls = section.querySelector('[data-fg-bifold-controls]');
  const jumps = [...section.querySelectorAll('[data-fg-bifold-jump]')];
  const slides = [...rail.querySelectorAll('[data-fg-bifold-slide]')];
  const position = section.querySelector('[data-fg-bifold-position]');
  if (!slides.length) return;

  const pad = () => parseFloat(getComputedStyle(rail).paddingLeft) || 0;

  // Which slide is nearest the rail's left edge, allowing for the track inset.
  const currentIndex = () => {
    const x = rail.scrollLeft + pad();
    let best = 0;
    let bestGap = Infinity;
    slides.forEach((slide, i) => {
      const gap = Math.abs(slide.offsetLeft - x);
      if (gap < bestGap) { bestGap = gap; best = i; }
    });
    return best;
  };

  const sync = () => {
    const index = currentIndex();
    if (position) position.textContent = String(index + 1).padStart(2, '0');
    const panes = slides[index].dataset.panes;
    jumps.forEach((jump) => {
      jump.setAttribute('aria-pressed', jump.dataset.fgBifoldJump === panes ? 'true' : 'false');
    });
  };

  let frame = 0;
  rail.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; sync(); });
  }, { passive: true });

  jumps.forEach((jump) => {
    jump.addEventListener('click', () => {
      const target = rail.querySelector(`[data-first-of-count="${jump.dataset.fgBifoldJump}"]`);
      if (!target) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      stopGlide();
      rail.scrollTo({ left: target.offsetLeft - pad(), behavior: reduced ? 'auto' : 'smooth' });
    });
  });

  // Click-drag for a mouse, with a flick that carries. Touch and trackpad
  // already scroll natively and are deliberately not bound: binding pointer
  // events wholesale would fight the browser's own touch scrolling.
  //
  // The momentum matters. A drag that stops dead the instant the button comes
  // up is what "not smooth" feels like on a mouse, because every other rail
  // the visitor has ever used coasts. Velocity is sampled over the last two
  // moves rather than the whole drag, so a slow reposition ending in a flick
  // still flicks, and a fast drag ending in a stop still stops.
  let dragging = false;
  let startX = 0;
  let startScroll = 0;
  let moved = 0;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;
  let glide = 0;

  const stopGlide = () => { if (glide) { cancelAnimationFrame(glide); glide = 0; } };

  rail.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    stopGlide();
    dragging = true;
    moved = 0;
    velocity = 0;
    startX = lastX = event.clientX;
    lastT = event.timeStamp;
    startScroll = rail.scrollLeft;
    rail.classList.add('is-dragging');
  });

  rail.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const delta = event.clientX - startX;
    moved = Math.max(moved, Math.abs(delta));
    rail.scrollLeft = startScroll - delta;

    const dt = event.timeStamp - lastT;
    if (dt > 0) velocity = (event.clientX - lastX) / dt;
    lastX = event.clientX;
    lastT = event.timeStamp;
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    rail.classList.remove('is-dragging');

    // Below this the visitor was positioning, not flicking, and coasting would
    // feel like the rail slipping out from under them.
    if (Math.abs(velocity) < 0.12) return;

    let v = velocity * 16;
    const step = () => {
      v *= 0.94;
      rail.scrollLeft -= v;
      glide = Math.abs(v) > 0.4 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  };

  rail.addEventListener('pointerup', endDrag);
  rail.addEventListener('pointercancel', endDrag);
  rail.addEventListener('pointerleave', endDrag);
  // A new scroll from any other source should win over a dying glide.
  rail.addEventListener('wheel', stopGlide, { passive: true });
  rail.addEventListener('touchstart', stopGlide, { passive: true });

  // A drag that crossed a card would otherwise fire the click on whatever it
  // finished over.
  rail.addEventListener('click', (event) => {
    if (moved > 6) { event.preventDefault(); event.stopPropagation(); }
  }, true);

  if (controls) controls.hidden = false;
  sync();
});

/**
 * The case study install story rail.
 *
 * One step is one photograph the customer took and one line they wrote under
 * it. The rail is a native horizontal scroller first: the controls ship hidden
 * in the markup and are revealed here, so with no JavaScript every step is
 * still present, scrollable and indexable.
 *
 * The two rules this shares with the bi-fold rail are enforced in main.scss,
 * not here: no scroll snap and no `scroll-behavior: smooth` on the rail. The
 * prev/next buttons pass `behavior: 'smooth'` to `scrollTo` themselves, which
 * is the only place that animation belongs.
 *
 * The drag handling is deliberately the same shape as the bi-fold rail's,
 * including the flick that carries, because that is the version the owner
 * signed off as tracking properly. Touch and trackpad already scroll natively
 * and are not bound.
 */
document.querySelectorAll('[data-fg-story-rail]').forEach((rail) => {
  const section = rail.closest('.fg-cs-story');
  if (!section) return;

  const controls = section.querySelector('[data-fg-story-controls]');
  const prevButton = section.querySelector('[data-fg-story-prev]');
  const nextButton = section.querySelector('[data-fg-story-next]');
  const position = section.querySelector('[data-fg-story-position]');
  const steps = [...rail.querySelectorAll('[data-fg-story-step]')];
  if (!steps.length) return;

  const pad = () => parseFloat(getComputedStyle(rail).paddingLeft) || 0;
  // A rail scrolled to its end rarely lands on a whole pixel, so the end test
  // needs slack or the next button never disables on the last step.
  const maxScroll = () => rail.scrollWidth - rail.clientWidth;

  const currentIndex = () => {
    const x = rail.scrollLeft + pad();
    let best = 0;
    let bestGap = Infinity;
    steps.forEach((step, i) => {
      const gap = Math.abs(step.offsetLeft - x);
      if (gap < bestGap) { bestGap = gap; best = i; }
    });
    return best;
  };

  const sync = () => {
    const index = currentIndex();
    if (position) position.textContent = String(index + 1).padStart(2, '0');
    if (prevButton) prevButton.disabled = rail.scrollLeft <= 1;
    if (nextButton) nextButton.disabled = rail.scrollLeft >= maxScroll() - 1;
  };

  let frame = 0;
  rail.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; sync(); });
  }, { passive: true });

  let glide = 0;
  const stopGlide = () => { if (glide) { cancelAnimationFrame(glide); glide = 0; } };

  const goTo = (index) => {
    const target = steps[Math.max(0, Math.min(steps.length - 1, index))];
    if (!target) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stopGlide();
    rail.scrollTo({ left: target.offsetLeft - pad(), behavior: reduced ? 'auto' : 'smooth' });
  };

  prevButton?.addEventListener('click', () => goTo(currentIndex() - 1));
  nextButton?.addEventListener('click', () => goTo(currentIndex() + 1));

  // Arrow keys once the rail itself has focus. It is `tabindex="0"` in the
  // markup because a scrollable region needs to be reachable without a mouse.
  rail.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    goTo(currentIndex() + (event.key === 'ArrowRight' ? 1 : -1));
  });

  let dragging = false;
  let startX = 0;
  let startScroll = 0;
  let moved = 0;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;

  rail.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    stopGlide();
    dragging = true;
    moved = 0;
    velocity = 0;
    startX = lastX = event.clientX;
    lastT = event.timeStamp;
    startScroll = rail.scrollLeft;
    rail.classList.add('is-dragging');
  });

  rail.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const delta = event.clientX - startX;
    moved = Math.max(moved, Math.abs(delta));
    rail.scrollLeft = startScroll - delta;

    const dt = event.timeStamp - lastT;
    if (dt > 0) velocity = (event.clientX - lastX) / dt;
    lastX = event.clientX;
    lastT = event.timeStamp;
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    rail.classList.remove('is-dragging');

    // Below this the visitor was positioning, not flicking.
    if (Math.abs(velocity) < 0.12) return;

    let v = velocity * 16;
    const step = () => {
      v *= 0.94;
      rail.scrollLeft -= v;
      glide = Math.abs(v) > 0.4 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  };

  rail.addEventListener('pointerup', endDrag);
  rail.addEventListener('pointercancel', endDrag);
  rail.addEventListener('pointerleave', endDrag);
  rail.addEventListener('wheel', stopGlide, { passive: true });
  rail.addEventListener('touchstart', stopGlide, { passive: true });

  // A drag that crossed a photograph would otherwise open the lightbox on
  // whatever it finished over.
  rail.addEventListener('click', (event) => {
    if (moved > 6) { event.preventDefault(); event.stopPropagation(); }
  }, true);

  if (controls) controls.hidden = false;
  sync();
  // The rail's scrollWidth is only right once the step images have laid out,
  // and they are lazy, so the end test above can start life wrong.
  window.addEventListener('load', sync);
});

document.querySelectorAll('[data-fg-door-selector]').forEach((selector) => {
  const preview = selector.querySelector('[data-fg-choice-image]');
  const name = selector.querySelector('[data-fg-choice-name]');
  const copy = selector.querySelector('[data-fg-choice-copy]');
  const options = [...selector.querySelectorAll('[data-fg-choice-option]')];
  const modeButtons = [...selector.querySelectorAll('[data-fg-choice-mode]')];

  if (!preview || !options.length) return;

  let selectedOption = options.find((option) => option.getAttribute('aria-pressed') === 'true') || options[0];
  let selectedMode = modeButtons.find((button) => button.getAttribute('aria-pressed') === 'true')?.dataset.fgChoiceMode || 'door';

  const updatePreview = () => {
    const isGlassSelector = selector.hasAttribute('data-fg-glass-selector');
    const prefix = isGlassSelector ? selectedMode : 'preview';
    const source = selectedOption.dataset[`${prefix}Src`];
    const sourceSet = selectedOption.dataset[`${prefix}Srcset`];
    const alt = selectedOption.dataset[`${prefix}Alt`];

    if (source) preview.src = source;
    if (sourceSet) preview.srcset = sourceSet;
    if (alt) preview.alt = alt;
    if (name) name.textContent = selectedOption.dataset.previewName || '';
    if (copy) copy.textContent = selectedOption.dataset.previewCopy || '';

    options.forEach((option) => {
      option.setAttribute('aria-pressed', option === selectedOption ? 'true' : 'false');
    });
    modeButtons.forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.fgChoiceMode === selectedMode ? 'true' : 'false');
    });
  };

  options.forEach((option) => {
    option.addEventListener('click', () => {
      selectedOption = option;
      updatePreview();
    });
  });

  // The colour wall also previews on hover and on keyboard focus. Click still
  // works, so a touch device is never left without a way to change the preview.
  if (selector.hasAttribute('data-fg-colour-wall')) {
    options.forEach((option) => {
      const show = () => {
        if (option === selectedOption) return;
        selectedOption = option;
        updatePreview();
      };
      option.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'touch') return;
        show();
      });
      option.addEventListener('focus', show);
    });
  }

  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      selectedMode = button.dataset.fgChoiceMode || 'door';
      updatePreview();
    });
  });

  updatePreview();
});

/* THE SASH LOCK SELECTOR on /sliding-sash-windows/. Two style tiles, a row of
   finish chips per style, thirteen photographs sharing one stage. Picking a
   style shows that style's finishes and its first finish; picking a finish
   cross-fades the stage to that photograph and updates the caption. */
document.querySelectorAll('[data-fg-sash-furniture]').forEach((selector) => {
  const styleButtons = [...selector.querySelectorAll('[data-fg-furniture-style]')];
  const panels = [...selector.querySelectorAll('[data-fg-furniture-panel]')];
  const images = [...selector.querySelectorAll('[data-fg-furniture-image]')];
  const finishButtons = [...selector.querySelectorAll('[data-fg-furniture-finish]')];
  const captionStyle = selector.querySelector('[data-fg-kit-caption-style]');
  const captionFinish = selector.querySelector('[data-fg-kit-caption-finish]');

  const showFinish = (assetKey) => {
    images.forEach((image) => {
      const active = image.dataset.fgFurnitureImage === assetKey;
      image.classList.toggle('is-active', active);
      if (active) {
        image.removeAttribute('aria-hidden');
      } else {
        image.setAttribute('aria-hidden', 'true');
      }
    });
    finishButtons.forEach((button) => {
      const active = button.dataset.fgFurnitureFinish === assetKey;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active && captionFinish) {
        captionFinish.textContent = button.dataset.fgFinishName || '';
      }
    });
  };

  styleButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const style = button.dataset.fgFurnitureStyle;
      styleButtons.forEach((item) => item.setAttribute('aria-pressed', item === button ? 'true' : 'false'));
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.fgFurniturePanel !== style;
      });
      if (captionStyle) captionStyle.textContent = button.dataset.fgStyleName || '';
      const firstFinish = selector.querySelector(`[data-fg-furniture-panel="${style}"] [data-fg-furniture-finish]`);
      if (firstFinish) showFinish(firstFinish.dataset.fgFurnitureFinish);
    });
  });

  finishButtons.forEach((button) => {
    button.addEventListener('click', () => showFinish(button.dataset.fgFurnitureFinish));
  });
});

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

const integralBlindsReveal = document.querySelector('[data-fg-integral-blinds-reveal]');

if (
  integralBlindsReveal
  && window.matchMedia('(min-width: 861px)').matches
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
) {
  const canvas = integralBlindsReveal.querySelector('[data-fg-integral-blinds-canvas]');
  const video = integralBlindsReveal.querySelector('[data-fg-integral-blinds-video]');
  const outputContext = canvas?.getContext('2d', { alpha: true });
  const keyCanvas = document.createElement('canvas');
  const keyContext = keyCanvas.getContext('2d', { alpha: true, willReadFrequently: true });
  let targetTime = 0;
  let seeking = false;
  let ready = false;
  let revealTarget = window.scrollY > 2 ? 1 : 0;
  let revealProgress = revealTarget;
  let revealComplete = revealTarget >= 1;
  let touchY = null;
  let revealAnimationFrame = 0;

  if (!revealComplete) {
    document.documentElement.classList.add('fg-blinds-reveal-locked');
    window.scrollTo(0, 0);
  }

  const smoothstep = (start, end, value) => {
    const amount = clamp((value - start) / Math.max(0.001, end - start));
    return amount * amount * (3 - 2 * amount);
  };

  const keyFrame = () => {
    if (!video || !canvas || !outputContext || !keyContext || video.readyState < 2) return;

    const sourceWidth = video.videoWidth || 960;
    const sourceHeight = video.videoHeight || 540;
    const width = Math.min(720, sourceWidth);
    const height = Math.round(width * (sourceHeight / sourceWidth));

    if (keyCanvas.width !== width || keyCanvas.height !== height) {
      keyCanvas.width = width;
      keyCanvas.height = height;
      canvas.width = width;
      canvas.height = height;
    }

    keyContext.clearRect(0, 0, width, height);
    keyContext.drawImage(video, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);

    const frame = keyContext.getImageData(0, 0, width, height);
    const pixels = frame.data;

    for (let index = 0; index < pixels.length; index += 4) {
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      const colourDistance = Math.hypot(red - 117, green - 249, blue - 77);
      const greenLead = green - Math.max(red, blue);
      const colourMatch = 1 - smoothstep(42, 142, colourDistance);
      const greenMatch = smoothstep(34, 104, greenLead);
      const keyStrength = Math.max(colourMatch, greenMatch * smoothstep(105, 205, green));

      if (keyStrength > 0) {
        pixels[index + 3] = Math.round(255 * (1 - keyStrength));
        pixels[index + 1] = Math.round(green * (1 - keyStrength * 0.75));
      }
    }

    outputContext.clearRect(0, 0, width, height);
    outputContext.putImageData(frame, 0, 0);

    if (!ready) {
      ready = true;
      integralBlindsReveal.classList.add('is-ready');
    }
  };

  const requestFrame = () => {
    if (!video || seeking || video.readyState < 1) return;
    const difference = Math.abs(video.currentTime - targetTime);

    if (difference < 0.025) {
      keyFrame();
      return;
    }

    seeking = true;
    video.currentTime = targetTime;
  };

  const updateReveal = () => {
    if (!video || !Number.isFinite(video.duration)) return;

    const progress = revealProgress;
    const fade = 1 - smoothstep(0.91, 1, progress);
    const hasFinished = progress >= 0.998 && revealTarget >= 1;
    targetTime = Math.max(0.03, video.duration * (1 - progress));

    integralBlindsReveal.style.setProperty('--fg-blinds-progress', progress.toFixed(4));
    integralBlindsReveal.style.setProperty('--fg-blinds-opacity', fade.toFixed(4));
    integralBlindsReveal.style.setProperty('--fg-blinds-cue-opacity', (1 - smoothstep(0.04, 0.28, progress)).toFixed(4));
    integralBlindsReveal.classList.toggle('is-complete', hasFinished);

    if (hasFinished && !revealComplete) {
      revealComplete = true;
      document.documentElement.classList.remove('fg-blinds-reveal-locked');
      window.scrollTo(0, 0);
      window.fensterLenis?.start?.();
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('fg:blinds-reveal-complete'));
      }, 0);
    }

    requestFrame();
  };

  const animateReveal = () => {
    const difference = revealTarget - revealProgress;

    if (Math.abs(difference) > 0.0005) {
      revealProgress += difference * 0.105;
    } else {
      revealProgress = revealTarget;
    }

    updateReveal();

    if (Math.abs(revealTarget - revealProgress) > 0.0005) {
      revealAnimationFrame = window.requestAnimationFrame(animateReveal);
    } else {
      revealAnimationFrame = 0;
    }
  };

  const startRevealAnimation = () => {
    if (!revealAnimationFrame) {
      revealAnimationFrame = window.requestAnimationFrame(animateReveal);
    }
  };

  const consumeRevealScroll = (delta) => {
    if (revealComplete || delta === 0) return false;

    const scrollDistance = Math.max(900, window.innerHeight * 1.55);
    revealTarget = clamp(revealTarget + delta / scrollDistance);
    startRevealAnimation();
    return true;
  };

  const onWheel = (event) => {
    const multiplier = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? window.innerHeight : 1;
    const delta = event.deltaY * multiplier;

    if (consumeRevealScroll(delta)) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event) => {
    if (revealComplete) return;

    const keyDeltas = {
      ArrowDown: 72,
      ArrowUp: -72,
      PageDown: window.innerHeight * 0.72,
      PageUp: window.innerHeight * -0.72,
      ' ': event.shiftKey ? window.innerHeight * -0.72 : window.innerHeight * 0.72,
      End: window.innerHeight,
    };

    if (Object.prototype.hasOwnProperty.call(keyDeltas, event.key)) {
      event.preventDefault();
      consumeRevealScroll(keyDeltas[event.key]);
    }
  };

  const onTouchStart = (event) => {
    touchY = event.touches[0]?.clientY ?? null;
  };

  const onTouchMove = (event) => {
    const nextY = event.touches[0]?.clientY;
    if (touchY === null || typeof nextY !== 'number') return;

    const delta = touchY - nextY;
    touchY = nextY;

    if (consumeRevealScroll(delta * 1.35)) {
      event.preventDefault();
    }
  };

  const holdPageAtTop = () => {
    if (!revealComplete && window.scrollY !== 0) {
      window.scrollTo(0, 0);
    }
  };

  video.addEventListener('loadedmetadata', () => {
    targetTime = Math.max(0.03, video.duration - 0.03);
    requestFrame();
    updateReveal();
    startRevealAnimation();
  }, { once: true });

  video.addEventListener('seeked', () => {
    seeking = false;
    keyFrame();

    if (Math.abs(video.currentTime - targetTime) >= 0.025) {
      requestFrame();
    }
  });

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('scroll', holdPageAtTop, { passive: true });
  window.addEventListener('resize', () => {
    updateReveal();
  });

  if (video?.dataset.src) {
    video.src = video.dataset.src;
    video.preload = 'auto';
  }

  if (video.readyState >= 1) {
    targetTime = Math.max(0.03, video.duration - 0.03);
    requestFrame();
    updateReveal();
  } else {
    video.load();
  }
}

const preventHyphenatedWordSplits = () => {
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);
  const walker = document.createTreeWalker(document.body, 4, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || skipTags.has(parent.tagName) || parent.closest('[contenteditable="true"]')) {
        return 2;
      }

      return /[A-Za-z]-[A-Za-z]/.test(node.nodeValue || '') ? 1 : 2;
    },
  });

  const nodes = [];
  let node = walker.nextNode();
  while (node) {
    nodes.push(node);
    node = walker.nextNode();
  }

  nodes.forEach((textNode) => {
    textNode.nodeValue = (textNode.nodeValue || '').replace(/([A-Za-z])-([A-Za-z])/g, '$1\u2011$2');
  });
};

if (document.body) {
  preventHyphenatedWordSplits();
} else {
  window.addEventListener('DOMContentLoaded', preventHyphenatedWordSplits, { once: true });
}

// WindowCAD is on another domain, so it cannot read our cookies.  Instead, an
// opaque reference is carried through WindowCAD's separate Tracking field and
// joined to non-PII website events in the Marketing Dashboard when the quote returns.
const websiteTracking = window.fensterWebsiteTracking || {};
const aggregateStatEvents = new Set([
  'page_view',
  'page_engaged',
  'quote_opened',
  'quote_iframe_loaded',
  'form_started',
  'form_submitted',
  'phone_click',
  'email_click',
  /* Reported from inside the WindowCAD iframe by its own Analytics JavaScript
     and relayed by the bridge below. Counted in the aggregate too, or the only
     view of what happens inside the tool would be consenter-only -- the exact
     half-truth the 2026-08-12 rebuild was for. */
  'quote_tool_engaged',
  'quote_step',
  'quote_tool_left',
]);
const journeyStorageKey = 'fenster_quote_journey_ref';
const visitorStorageKey = 'fenster_website_visitor_id';
const marketingAttributionStorageKey = 'fenster_marketing_attribution_ref';
const firstTouchStorageKey = 'fenster_website_first_touch';
const trackingStorageLifetime = 90 * 24 * 60 * 60 * 1000;
const journeySessionTimeout = Math.max(5, Number(websiteTracking.sessionTimeoutMinutes) || 30) * 60 * 1000;

/* `chosen` is RECORDED but deliberately NOT REQUIRED here, matching
   `validPreferences()` in `inc/consent.php`. Optional cookies are granted by
   default, so requiring it would invalidate every existing record and re-prompt
   the whole audience for no gain — they are being tracked either way. Written
   only by the banner's own save path, so a record carrying it is one the visitor
   actually chose, which is the only way to tell a real answer from an assumed
   one. If the default is ever flipped back to off, add `record.chosen === true`
   here and in `inc/consent.php` together.

   Corrected 2026-08-26. This comment claimed the opposite for fourteen days,
   left behind by the consent-first flip of 2026-08-11 that the owner reverted on
   the 12th. The code below was never wrong; the comment describing it was, on
   the one function pair `AI.md` says must be kept in step by hand. */
const validCookieConsentRecord = (record) => Boolean(
  record
  && record.version === 2
  && typeof record.analytics === 'boolean'
  && typeof record.marketing === 'boolean'
  && Number(record.expires_at) > Date.now(),
);

// The banner publishes the live choice on `window` as well as writing it to
// local storage, and this reads the published copy when storage gives nothing
// back. Storage is not always writable — a browser set to block all site data
// throws on setItem — and the write is swallowed, so without this fallback a
// visitor who pressed "Accept all" still read as having made no choice: no
// journey id and every WindowCAD link left stamped as a refusal. It cannot
// outlive the page, which is the honest limit of a browser that refuses to
// remember.
const storedCookieConsent = () => {
  try {
    const raw = window.localStorage.getItem('fenster_cookie_consent');
    const stored = raw ? JSON.parse(raw) : null;
    if (validCookieConsentRecord(stored)) return stored;
  } catch (_error) {}
  return validCookieConsentRecord(window.fensterCookieConsent) ? window.fensterCookieConsent : null;
};

/* Optional cookies are GRANTED by default and stay on until refused.
   This file runs before `inc/consent.php`'s inline script, so it cannot wait to
   be told the default — it has to carry the same one, and the two must not be
   allowed to drift. Change one and change the other.

   Identifiers are therefore issued before the banner is answered, which is why
   a refusal has to erase as well as stop. See `withdrawTrackedData`. */
const defaultCookieConsent = () => ({
  version: 2,
  analytics: true,
  marketing: true,
  chosen: false,
  expires_at: Date.now() + (180 * 24 * 60 * 60 * 1000),
});

const cookieConsentPreferences = () => storedCookieConsent() || defaultCookieConsent();

const trackingConsentAccepted = () => {
  const preferences = cookieConsentPreferences();
  return Boolean(preferences && preferences.analytics);
};

const marketingConsentAccepted = () => {
  const preferences = cookieConsentPreferences();
  return Boolean(preferences && preferences.marketing);
};

/* Whether a real choice is stored. Under granted-by-default the first branch of
   the WindowCAD value answers for everyone who has not refused, so this decides
   between `rejected-cookies` for somebody who said no and
   `cookie-consent-not-accepted`, which is effectively unreachable while the
   default is on and survives so flipping the default back restores it. */
const cookieConsentChoiceMade = () => Boolean(storedCookieConsent());

const createJourneyReference = () => {
  const random = window.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 18)
    || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `FG2-${random.toUpperCase()}`;
};

const createVisitorReference = () => {
  const random = window.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 18)
    || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `FGV-${random.toUpperCase()}`;
};

const createMarketingAttributionReference = () => {
  const random = window.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 18)
    || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `FGA-${random.toUpperCase()}`;
};

const validTrackingReference = (value, prefix) => new RegExp(`^${prefix}-[A-Z0-9-]{8,80}$`, 'i').test(value || '');

/* Every write below is mirrored here, and every read falls back to it. When
   storage is unwritable the mirror is the only thing holding a journey together:
   without it `journeyReference()` fails to persist, finds nothing on the next
   call and mints another id, so a single page view would report itself as half a
   dozen one-event journeys and the id stamped into WindowCAD would match none of
   them. Page-scoped by nature, which is as far as a browser that will not store
   anything can be carried. */
const trackingMemoryStore = new Map();

const liveTrackingRecord = (record, validator) => Boolean(
  record && validator(record.value) && Number(record.expires_at) > Date.now(),
);

const readStoredTrackingValue = (key, validator) => {
  try {
    const raw = window.localStorage.getItem(key);
    const record = raw ? JSON.parse(raw) : null;
    if (liveTrackingRecord(record, validator)) return record.value;
    window.localStorage.removeItem(key);
  } catch (_error) {}

  const remembered = trackingMemoryStore.get(key);
  return liveTrackingRecord(remembered, validator) ? remembered.value : '';
};

const storeTrackingValue = (key, value) => {
  if (!trackingConsentAccepted()) return;
  const record = { value, expires_at: Date.now() + trackingStorageLifetime };
  trackingMemoryStore.set(key, record);
  try {
    window.localStorage.setItem(key, JSON.stringify(record));
  } catch (_error) {}
};

const liveJourneyRecord = (record) => {
  const now = Date.now();
  return Boolean(
    record
    && validTrackingReference(record.value, 'FG2')
    && Number(record.expires_at) > now
    && now - Number(record.last_seen_at || 0) <= journeySessionTimeout,
  );
};

const readJourneyReference = () => {
  let record = null;

  try {
    const raw = window.localStorage.getItem(journeyStorageKey);
    const stored = raw ? JSON.parse(raw) : null;
    if (liveJourneyRecord(stored)) {
      record = stored;
    } else {
      window.localStorage.removeItem(journeyStorageKey);
    }
  } catch (_error) {}

  if (!record) {
    const remembered = trackingMemoryStore.get(journeyStorageKey);
    if (liveJourneyRecord(remembered)) record = remembered;
  }
  if (!record) return '';

  // Touching the session keeps the 30 minute window open. The original expiry
  // stays put, so this rolls the session on without extending the 90 day life.
  record.last_seen_at = Date.now();
  trackingMemoryStore.set(journeyStorageKey, record);
  try {
    window.localStorage.setItem(journeyStorageKey, JSON.stringify(record));
  } catch (_error) {}

  return record.value;
};

const storeJourneyReference = (value) => {
  if (!trackingConsentAccepted()) return;
  const now = Date.now();
  const record = {
    value,
    last_seen_at: now,
    expires_at: now + trackingStorageLifetime,
  };
  trackingMemoryStore.set(journeyStorageKey, record);
  try {
    window.localStorage.setItem(journeyStorageKey, JSON.stringify(record));
  } catch (_error) {}
};

const storeMarketingValue = (key, value) => {
  if (!marketingConsentAccepted()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ value, expires_at: Date.now() + trackingStorageLifetime }));
  } catch (_error) {}
};

const journeyReference = () => {
  if (!trackingConsentAccepted()) return '';
  const existing = readJourneyReference();
  if (existing) return existing;
  const created = createJourneyReference();
  storeJourneyReference(created);
  return created;
};

const visitorReference = () => {
  if (!trackingConsentAccepted()) return '';
  const existing = readStoredTrackingValue(visitorStorageKey, (value) => validTrackingReference(value, 'FGV'));
  if (existing) return existing;
  const created = createVisitorReference();
  storeTrackingValue(visitorStorageKey, created);
  return created;
};

/* The ad reference is consent-free, and that is the whole reason paid search
   stays measurable whatever the visitor chooses.

   It is derived SERVER-SIDE from the click id in the landing URL and handed
   back by `/wp-json/fenster/v1/ad-click`. Reading the address of a page
   somebody just requested stores nothing on their device, so it needs no
   permission — unlike everything below it, which persists and therefore does.

   It is fetched rather than rendered into the page because the landing page is
   proxy-cached by path: a reference printed into the HTML would be served to
   every later visitor of that page, and would never reach the visitor it
   belonged to. See the note on the REST route.

   Prefer it, so a visitor who refuses cookies or never answers the banner still
   has their click joined to the quote or form they go on to send. The stored
   branch underneath is kept for consenting visitors, where it survives
   navigation that the URL-derived value cannot. */
let serverAdReference = '';

const marketingAttributionReference = () => {
  const supplied = serverAdReference.trim();
  if (validTrackingReference(supplied, 'FGA')) return supplied;

  if (!marketingConsentAccepted()) return '';
  const existing = readStoredTrackingValue(
    marketingAttributionStorageKey,
    (value) => validTrackingReference(value, 'FGA'),
  );
  if (existing) return existing;
  const created = createMarketingAttributionReference();
  storeMarketingValue(marketingAttributionStorageKey, created);
  return created;
};

// WindowCAD's `ads` URL field is its own source tracker, separate from the
// consented FG2 journey carried in `tracking`. Google Ads supplies the real
// ad-group ID through its {adgroupid} ValueTrack parameter. Preserve a legacy
// text label too so the existing Meta/Google quote links continue to work.
const adTrackerStorageKey = 'fenster_ads_tracker';
const validAdTrackerValue = (value) => /^[A-Za-z0-9 _.-]{1,80}$/.test(value || '');
const adTrackerReference = () => {
  /* Read from the URL without consent, for the same reason as the reference
     above: this value is in the address bar, not in storage. `storeMarketingValue`
     keeps its own consent guard, so nothing is persisted without permission —
     only the reading of what the visitor's own request already contained is
     freed. Without this the office loses the ad-group tracker on every
     WindowCAD quote from a visitor who has not answered the banner, which is
     most of them. */
  const current = (new URLSearchParams(window.location.search).get('ads') || '').trim();
  if (validAdTrackerValue(current)) {
    storeMarketingValue(adTrackerStorageKey, current);
    return current;
  }

  // The stored fallback survives navigation, and storage needs consent.
  if (!marketingConsentAccepted()) return '';
  return readStoredTrackingValue(adTrackerStorageKey, validAdTrackerValue);
};

// A Google Ads click carries a click identifier. It only carries utm_source and
// utm_medium if the account's Final URL suffix is set, and a campaign missing
// that suffix fails silently: the journey lands with an empty source and a
// google.com referrer, which is indistinguishable from organic. On 2026-08-05
// only 15 of roughly 183 Google journeys read as cpc for exactly that reason.
// Derive the channel from the presence of the identifier so paid can never be
// filed as organic. The identifier itself is not read, stored or sent here;
// only the channel labels below travel to the dashboard, which keeps the
// tracker's rule that ad click ids never reach it. Real UTM values still win,
// so the Final URL suffix remains the source of campaign and keyword detail.
const paidClickChannel = (parameters) => {
  const present = ['gclid', 'gbraid', 'wbraid']
    .some((key) => (parameters.get(key) || '').trim() !== '');
  return present ? { source: 'google', medium: 'cpc' } : null;
};

/* Homepage A/B test (test site, 10/11/2026): /?home=a is "Open House" and
   /?home=b "The Showroom" (/?home=next is the old name for b). To the browser
   both are "/", so the variant is written into the tracked path: that is the
   only way the dashboard's events and journeys can tell the two apart. Only
   these known values are ever kept, never a free-form query. */
const homeVariant = (() => {
  if (window.location.pathname !== '/') return '';
  const requested = new URLSearchParams(window.location.search).get('home');
  if (requested === 'a') return 'a';
  return requested === 'b' || requested === 'next' ? 'b' : '';
})();
const trackedPagePath = () => (homeVariant ? `/?home=${homeVariant}` : window.location.pathname);
if (homeVariant) {
  try { window.localStorage.setItem('fenster_home_variant', homeVariant); } catch (_error) {}
}

const currentCampaignContext = () => {
  const parameters = new URLSearchParams(window.location.search);
  const paidClick = paidClickChannel(parameters);
  return {
    landing_path: trackedPagePath(),
    source: parameters.get('utm_source') || (paidClick ? paidClick.source : ''),
    medium: parameters.get('utm_medium') || (paidClick ? paidClick.medium : ''),
    campaign: parameters.get('utm_campaign') || '',
    content: parameters.get('utm_content') || '',
    term: parameters.get('utm_term') || '',
    referrer_host: (() => {
      try { return document.referrer ? new URL(document.referrer).hostname : ''; } catch (_error) { return ''; }
    })(),
  };
};

const campaignContext = () => {
  const current = currentCampaignContext();
  if (!trackingConsentAccepted()) return { page_path: trackedPagePath(), ...current };

  try {
    const journeyId = journeyReference();
    const raw = window.localStorage.getItem(firstTouchStorageKey);
    const stored = raw ? JSON.parse(raw) : null;
    if (stored && stored.journey_id === journeyId && Number(stored.expires_at) > Date.now() && stored.context) {
      return { page_path: trackedPagePath(), ...stored.context };
    }
    const context = { ...current };
    window.localStorage.setItem(firstTouchStorageKey, JSON.stringify({
      journey_id: journeyId,
      context,
      expires_at: Date.now() + trackingStorageLifetime,
    }));
    return { page_path: trackedPagePath(), ...context };
  } catch (_error) {
    return { page_path: trackedPagePath(), ...current };
  }
};

const aggregateStatDevice = () => {
  if (window.matchMedia?.('(max-width: 600px)').matches) return 'mobile';
  if (window.matchMedia?.('(max-width: 1024px)').matches) return 'tablet';
  return 'desktop';
};

const trackAggregateStat = (event, detail = {}) => {
  if (!websiteTracking.statEndpoint || !aggregateStatEvents.has(event)) return;
  try {
    if (window.localStorage.getItem('fenster_statistical_optout') === '1') return;
  } catch (_error) {}
  const body = JSON.stringify({
    event,
    page_path: window.location.pathname,
    referrer_host: (() => {
      try { return document.referrer ? new URL(document.referrer).hostname : ''; } catch (_error) { return ''; }
    })(),
    device_type: aggregateStatDevice(),
    origin: window.location.origin,
    environment: websiteTracking.environment || '',
    ...detail,
  });
  if (navigator.sendBeacon) {
    navigator.sendBeacon(websiteTracking.statEndpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
  } else {
    window.fetch(websiteTracking.statEndpoint, {
      method: 'POST',
      mode: 'cors',
      keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    }).catch(() => {});
  }
};

document.querySelectorAll('[data-fg-statistics-optout]').forEach((button) => {
  try {
    if (window.localStorage.getItem('fenster_statistical_optout') === '1') button.textContent = 'Anonymous statistics excluded';
  } catch (_error) {}
  button.addEventListener('click', () => {
    try { window.localStorage.setItem('fenster_statistical_optout', '1'); } catch (_error) {}
    button.textContent = 'Anonymous statistics excluded';
  });
});

const websiteEventQueueKey = 'fenster_website_event_queue';
const createWebsiteEventId = () => window.crypto?.randomUUID?.()
  || `FGE-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const queueWebsiteEvent = (payload) => {
  if (!trackingConsentAccepted()) return;
  try {
    const queued = JSON.parse(window.localStorage.getItem(websiteEventQueueKey) || '[]');
    const events = Array.isArray(queued) ? queued : [];
    if (!events.some((item) => item?.event_id === payload.event_id)) events.push(payload);
    window.localStorage.setItem(websiteEventQueueKey, JSON.stringify(events.slice(-50)));
  } catch (_error) {}
};

const sendWebsiteEvent = (payload) => {
  if (!websiteTracking.endpoint) return;
  const body = JSON.stringify(payload);

  if (window.fetch) {
    window.fetch(websiteTracking.endpoint, {
      method: 'POST',
      mode: 'cors',
      keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    }).then((response) => {
      if (!response.ok) throw new Error(`Tracking endpoint returned ${response.status}`);
    }).catch(() => queueWebsiteEvent(payload));
    return;
  }

  if (!navigator.sendBeacon?.(websiteTracking.endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) {
    queueWebsiteEvent(payload);
  }
};

const flushWebsiteEventQueue = () => {
  if (!trackingConsentAccepted() || !websiteTracking.endpoint || !window.fetch) return;
  let queued = [];
  try {
    queued = JSON.parse(window.localStorage.getItem(websiteEventQueueKey) || '[]');
    window.localStorage.removeItem(websiteEventQueueKey);
  } catch (_error) {}
  if (Array.isArray(queued)) queued.slice(-50).forEach(sendWebsiteEvent);
};

const sendGoogleAdsConversion = (type, eventId = createWebsiteEventId()) => {
  if (!marketingConsentAccepted() || typeof window.gtag !== 'function') return;
  const ads = websiteTracking.googleAds || {};
  const label = {
    enquiry: ads.enquiryLabel,
    consultation: ads.consultationLabel,
    phone: ads.phoneLabel,
    quote: ads.quoteLabel,
  }[type];
  if (!ads.conversionId || !label) return;
  window.gtag('event', 'conversion', {
    send_to: `${ads.conversionId}/${label}`,
    event_id: eventId,
  });
};

const trackWebsiteEvent = (event, detail = {}) => {
  const analyticsAccepted = trackingConsentAccepted();
  const marketingAccepted = marketingConsentAccepted();
  if (!analyticsAccepted) trackAggregateStat(event, detail);
  const payload = {
    event_id: createWebsiteEventId(),
    event,
    journey_id: journeyReference(),
    visitor_id: visitorReference(),
    environment: websiteTracking.environment || '',
    ...campaignContext(),
    ...detail,
  };

  if (marketingAccepted) {
    if (event === 'phone_click') sendGoogleAdsConversion('phone', payload.event_id);
    if (event === 'quote_opened') sendGoogleAdsConversion('quote', payload.event_id);
    if (typeof window.fbq === 'function') {
      const metaEvent = {
        phone_click: 'Contact',
        email_click: 'Contact',
        quote_opened: 'InitiateCheckout',
      }[event];
      if (metaEvent) {
        window.fbq('track', metaEvent, {
          content_name: detail.cta || event,
          content_category: 'Fenster website',
        }, { eventID: payload.event_id });
      }
    }
  }

  if (!analyticsAccepted) {
    if (marketingAccepted) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: `fenster_${event}`,
        event_id: payload.event_id,
        page_path: payload.page_path,
        cta: detail.cta || '',
      });
    }
    return payload.journey_id;
  }

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ ...payload, event: `fenster_${event}` });
  if (typeof window.gtag === 'function') {
    window.gtag('event', `fenster_${event}`, {
      page_path: payload.page_path,
      cta: detail.cta || '',
      product_collection: detail.product_collection || '',
      value: Number(detail.price_amount || 0),
      currency: detail.price_currency || 'GBP',
      event_id: payload.event_id,
    });
  }
  if (typeof window.clarity !== 'function') {
    window.clarity = function (...args) {
      (window.clarity.q = window.clarity.q || []).push(args);
    };
  }
  window.clarity?.('event', `fenster_${event}`);

  sendWebsiteEvent(payload);

  return payload.journey_id;
};

flushWebsiteEventQueue();

const windowCadUrlWithReference = (value) => {
  if (!value || !/windowsoftware\.co\.uk\/windowcad7/i.test(value)) return value;

  try {
    const url = new URL(value, window.location.href);
    /* Four outcomes, in order of
       preference: a consented journey; failing that the URL-derived ad
       reference, which needs no consent and is what keeps a paid lead
       attributable; then `rejected-cookies` for somebody who was asked and said
       no; then `cookie-consent-not-accepted` for somebody who has not answered
       yet. The last two are different facts and the office should be able to
       tell them apart. */
    const trackingValue = journeyReference()
      || marketingAttributionReference()
      || (cookieConsentChoiceMade() ? 'rejected-cookies' : 'cookie-consent-not-accepted');
    url.searchParams.set(websiteTracking.referenceParameter || 'reference', trackingValue);
    const adsTracker = adTrackerReference();
    if (adsTracker) url.searchParams.set('ads', adsTracker);
    return url.toString();
  } catch (_error) {
    return value;
  }
};

const windowCadLinks = [...document.querySelectorAll('a[href*="windowsoftware.co.uk/windowcad7/"]')];
const refreshWindowCadLinks = () => {
  windowCadLinks.forEach((link) => {
    if (!link.dataset.fgQuoteBaseUrl) link.dataset.fgQuoteBaseUrl = link.href;
    link.href = windowCadUrlWithReference(link.dataset.fgQuoteBaseUrl);
  });
};

/* Stamped as it is clicked, whatever the link is pointing at by then: the
   homepage A/B variants point their price buttons at a WindowCAD collection
   only once a product is picked, after the page has loaded, and a link added
   or changed that late was going out without its reference. The stamp sets
   the reference afresh, so stamping a stamped link changes nothing. Capture
   phase, so a handler that reads `href` to navigate later reads it stamped. */
document.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a[href*="windowsoftware.co.uk/windowcad7/"]') : null;
  if (!link) return;
  link.href = windowCadUrlWithReference(link.href);
  trackWebsiteEvent('quote_opened', {
    cta: (link.textContent || 'WindowCAD link').trim().slice(0, 120),
    product_collection: new URL(link.href).searchParams.get('productCollection') || '',
  });
}, true);

refreshWindowCadLinks();

const populateTrackingFields = (scope = document) => {
  scope.querySelectorAll('[data-fg-journey-ref]').forEach((field) => {
    field.value = journeyReference();
  });
  scope.querySelectorAll('[data-fg-visitor-id]').forEach((field) => {
    field.value = visitorReference();
  });
  scope.querySelectorAll('[data-fg-analytics-consent]').forEach((field) => {
    field.value = trackingConsentAccepted() ? '1' : '0';
  });
  scope.querySelectorAll('[data-fg-marketing-consent]').forEach((field) => {
    field.value = marketingConsentAccepted() ? '1' : '0';
  });
  /* Deliberately outside the consent flags above. This reference is derived
     from the visitor's own landing URL and stored on nothing, so withholding it
     would lose the campaign behind a lead without protecting anybody. */
  scope.querySelectorAll('[data-fg-marketing-ref]').forEach((field) => {
    field.value = marketingAttributionReference();
  });
};

populateTrackingFields();

// Google Ads click ids identify the ad click behind a lead, so a job we win can
// be reported back to Google as an offline conversion and bidding can learn what
// actually sells. The value travels with the enquiry to WordPress only: it is
// never added to a dashboard payload, per the tracker's privacy boundary.
const adClickStorageKey = 'fenster_ad_click_id';
const validAdClickValue = (value) => /^(gclid|gbraid|wbraid):[A-Za-z0-9_\-.]{10,200}$/.test(value || '');

const adClickReference = () => {
  if (!marketingConsentAccepted()) return '';
  const parameters = new URLSearchParams(window.location.search);
  for (const key of ['gclid', 'gbraid', 'wbraid']) {
    const captured = `${key}:${(parameters.get(key) || '').trim()}`;
    if (validAdClickValue(captured)) {
      storeMarketingValue(adClickStorageKey, captured);
      return captured;
    }
  }
  return readStoredTrackingValue(adClickStorageKey, validAdClickValue);
};

const populateAdClickFields = (scope = document) => {
  const captured = adClickReference();
  scope.querySelectorAll('[data-fg-ad-click-id]').forEach((field) => {
    field.value = captured;
  });
  const adsTracker = adTrackerReference();
  scope.querySelectorAll('[data-fg-ad-tracker]').forEach((field) => {
    field.value = adsTracker;
  });
};

populateAdClickFields();

let lastAdAttributionSync = '';
const syncAdAttribution = () => {
  if (!marketingConsentAccepted() || !websiteTracking.adAttributionEndpoint) return;
  const journeyId = journeyReference() || marketingAttributionReference();
  const clickId = adClickReference();
  const adsTracker = adTrackerReference();
  if (!validTrackingReference(journeyId, 'FG2') && !validTrackingReference(journeyId, 'FGA')) return;

  const syncKey = `${journeyId}:${clickId}:${adsTracker}`;
  if (syncKey === lastAdAttributionSync) return;
  lastAdAttributionSync = syncKey;

  window.fetch(websiteTracking.adAttributionEndpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journey_id: journeyId,
      ad_click_id: clickId,
      ads_tracker: adsTracker,
      marketing_consent: true,
    }),
  }).catch(() => {
    lastAdAttributionSync = '';
  });
};

syncAdAttribution();

/* SEO plan 10/11/2026, 0.3: the lead carries where the visitor came from.

   A WindowCAD quote reaches the server from WindowCAD, not from this page, with
   nothing but the journey reference, so every quote lead was filed against
   /online-quote/ and "how did you hear about us" was left to be typed by hand.
   This sends the first-touch context the tracker already keeps (landing page,
   source, medium, campaign, referring site) to the server against the journey,
   plus the page the quote tool is on. The enquiry is stamped from it when the
   lead lands. Analytics consent only, the same rule as the journey itself, and
   once per journey and page per browser session. */
const syncLeadSource = () => {
  if (!trackingConsentAccepted() || !websiteTracking.leadSourceEndpoint || !window.fetch) return;
  const journeyId = journeyReference();
  if (!validTrackingReference(journeyId, 'FG2')) return;
  const quotePage = document.querySelector('[data-quote-frame-wrap]') ? window.location.pathname : '';
  const sentKey = `${journeyId}:${quotePage}`;
  try {
    if (window.sessionStorage.getItem('fenster_lead_source_sent') === sentKey) return;
  } catch (_error) {}

  const context = campaignContext();
  window.fetch(websiteTracking.leadSourceEndpoint, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journey_id: journeyId,
      landing_path: context.landing_path || '',
      source: context.source || '',
      medium: context.medium || '',
      campaign: context.campaign || '',
      referrer_host: context.referrer_host || '',
      quote_page: quotePage,
    }),
  })
    .then((response) => {
      if (!response.ok) return;
      try { window.sessionStorage.setItem('fenster_lead_source_sent', sentKey); } catch (_error) {}
    })
    .catch(() => {});
};

syncLeadSource();

/* Report the ad click from the browser, because the landing page is cached.

   SiteGround's proxy serves these pages by path and ignores the query string,
   so a paid arrival never reaches PHP and the server cannot see its own gclid.
   The browser can: it is running on the cached page with the real URL in the
   address bar. It forwards the query string to a REST route, which is not
   cached, and gets back the one-way reference.

   Everything sensitive stays on the server — the hashing, the salt, the stored
   context and the dashboard relay. This sends only the query string the visitor
   was already given, and stores nothing on their device, so it stays outside
   consent for the same reason the rest of layer 1 does.

   The re-stamp afterwards matters: forms and the WindowCAD URL were already
   populated with whatever was available at load, and the reference arrives a
   moment later. Without it the very lead this exists to attribute goes out
   unstamped. */
const reportAdClick = () => {
  const endpoint = websiteTracking.adClickEndpoint;
  const search = window.location.search;
  if (!endpoint || !window.fetch) return;
  if (!/[?&](gclid|gbraid|wbraid)=[^&]/.test(search)) return;

  window.fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ search, path: window.location.pathname }),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      const reference = (data && data.reference) || '';
      if (!validTrackingReference(reference, 'FGA')) return;
      serverAdReference = reference;
      populateTrackingFields();
      populateAdClickFields();
      refreshWindowCadLinks();
      syncAdAttribution();
      // Only re-points an untouched frame; a part-built quote is left alone.
      document.querySelectorAll('[data-quote-frame-wrap]').forEach(restampQuoteFrame);
    })
    .catch(() => {});
};

reportAdClick();

// A visitor arriving from an ad meets the cookie banner before they reach a
// form, and accepting is what allows the id to be stored at all. Without this
// second pass the click id is captured into the field but never persisted, so
// it is lost the moment they open a second page. The banner dispatches on
// window, not document.
window.addEventListener('fenster:tracking-consent-accepted', () => {
  populateTrackingFields();
  populateAdClickFields();
  refreshWindowCadLinks();
  flushWebsiteEventQueue();
  syncAdAttribution();
  syncLeadSource();
});
window.addEventListener('fenster:cookie-preferences-updated', () => {
  populateTrackingFields();
  populateAdClickFields();
  refreshWindowCadLinks();
  syncAdAttribution();
  syncLeadSource();
});

let consentedPageRecorded = false;
if (trackingConsentAccepted()) {
  consentedPageRecorded = true;
  trackWebsiteEvent('visitor_seen');
  trackWebsiteEvent('page_view');
} else {
  trackAggregateStat('page_view');
}

window.addEventListener('fenster:tracking-consent-accepted', () => {
  if (consentedPageRecorded || !trackingConsentAccepted()) return;
  consentedPageRecorded = true;
  trackWebsiteEvent('visitor_seen');
  trackWebsiteEvent('page_view');
});

const pageTrackingStartedAt = Date.now();
let pageEngagementRecorded = false;
const recordPageEngagement = () => {
  if (pageEngagementRecorded) return;
  pageEngagementRecorded = true;
  trackWebsiteEvent('page_engaged', {
    page_duration_seconds: Math.min(1800, Math.max(1, Math.round((Date.now() - pageTrackingStartedAt) / 1000))),
  });
};

window.addEventListener('pagehide', recordPageEngagement, { once: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') recordPageEngagement();
});

document.addEventListener('click', (event) => {
  const phoneLink = event.target.closest('a[href^="tel:"]');
  if (phoneLink) {
    trackWebsiteEvent('phone_click', { cta: (phoneLink.textContent || 'Phone').trim().slice(0, 120) });
  }

  const emailLink = event.target.closest('a[href^="mailto:"]');
  if (emailLink) {
    trackWebsiteEvent('email_click', { cta: (emailLink.textContent || 'Email').trim().slice(0, 120) });
  }

  const pageLink = event.target.closest('a[href]');
  if (!pageLink || phoneLink || emailLink || /windowsoftware\.co\.uk\/windowcad7/i.test(pageLink.href) || pageLink.getAttribute('href')?.startsWith('#')) return;

  try {
    const destination = new URL(pageLink.href, window.location.href);
    trackWebsiteEvent('link_click', {
      cta: (pageLink.textContent || pageLink.getAttribute('aria-label') || 'Link').trim().slice(0, 120),
      link_target: destination.origin === window.location.origin ? destination.pathname : destination.origin,
    });
  } catch (_error) {}
});

/* Commercial CTA interactions are distinct from ordinary navigation. Labels
   and destinations only: never form values or other customer-entered data.

   THIS SELECTOR IS A LIST OF EVERY CTA CLASS THE SITE ACTUALLY USES, AND
   KEEPING IT COMPLETE IS THE WHOLE JOB. It read `a.button, button.button` only
   until 2026-09-09, and Homepage 3.0 shipped its buttons as `.fg-h30-btn` --
   so from the day the new homepage went live, `cta_click` on `/` was EXACTLY
   ZERO. Not low: zero. When the homepage's lead volume was investigated, "are
   people clicking the CTAs" could not be answered at all, and the nav's
   `.site-nav__mega-cta` had never been counted anywhere either.

   A CTA class that is not in here is a button nobody can prove is working.
   Add to this list in the same commit that adds a new button style. */
document.addEventListener('click', (event) => {
  const action = event.target.closest(
    'a.button, button.button, .fg-h30-btn, .site-nav__mega-cta, [data-fg-audience-choice], [data-fg-cta]'
  );
  if (!action || action.closest('[data-fg-cookie-consent]') || action.matches('[type="submit"]')) return;
  const label = (action.textContent || action.getAttribute('aria-label') || 'Website action').trim().replace(/\s+/g, ' ').slice(0, 120);
  let target = '';
  if (action instanceof HTMLAnchorElement && action.href) {
    try {
      const url = new URL(action.href, window.location.href);
      target = url.origin === window.location.origin ? url.pathname : url.origin;
      /* The quote deep link is one path with a product on it, and which
         product was picked is the whole point of the price-first homepage.
         Only this one known parameter is kept: never a free-form query. */
      const product = url.origin === window.location.origin ? url.searchParams.get('product') : null;
      if (product && /^[a-z0-9-]{1,60}$/.test(product)) target += `?product=${product}`;
    } catch (_error) {}
  }
  trackWebsiteEvent('cta_click', { cta: label, link_target: target });
});

const trackedScrollMilestones = new Set();
const recordScrollMilestones = () => {
  if (!trackingConsentAccepted()) return;
  const documentHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const visibleBottom = window.scrollY + window.innerHeight;
  const percent = documentHeight > 0 ? Math.min(100, Math.round((visibleBottom / documentHeight) * 100)) : 0;
  [25, 50, 75, 90].forEach((milestone) => {
    if (percent < milestone || trackedScrollMilestones.has(milestone)) return;
    trackedScrollMilestones.add(milestone);
    trackWebsiteEvent('scroll_depth', { cta: `${milestone}% page depth`, event_value: milestone });
  });
};
window.addEventListener('scroll', recordScrollMilestones, { passive: true });
window.addEventListener('load', recordScrollMilestones, { once: true });

const enquiryForms = [...document.querySelectorAll('[data-fg-enquiry-form]')];
const ukPostcodePattern = /^(GIR\s?0AA|[A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2})$/i;

const isValidUkPhone = (value) => {
  const phone = value.trim();
  if (!/^[0-9+().\s-]{10,24}$/.test(phone)) return false;
  if ((phone.match(/\+/g) || []).length > 1 || (phone.includes('+') && !phone.startsWith('+'))) return false;

  const digits = phone.replace(/\D+/g, '');
  const national = digits.startsWith('0044')
    ? `0${digits.slice(4)}`
    : digits.startsWith('44')
      ? `0${digits.slice(2)}`
      : digits;

  return /^0[1-9][0-9]{8,9}$/.test(national);
};

enquiryForms.forEach((form) => {
  const feedback = form.querySelector('[data-fg-enquiry-feedback]');
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton?.querySelector('span');
  const originalLabel = submitLabel?.textContent || 'Send enquiry';
  const audienceGate = form.querySelector('[data-fg-audience-gate]');
  const audienceBody = form.querySelector('[data-fg-audience-body]');
  const audienceChoices = [...form.querySelectorAll('[data-fg-audience-choice]')];
  const projectTypeField = form.querySelector('[data-fg-project-type]');
  const steps = [...form.querySelectorAll('[data-fg-enquiry-step]')];
  const progress = form.querySelector('[data-fg-enquiry-progress]');
  const progressBar = progress?.querySelector('span');
  const progressText = progress?.querySelector('small');
  const stepControls = form.querySelector('[data-fg-enquiry-step-controls]');
  const previousStepButton = form.querySelector('[data-fg-enquiry-prev]');
  const nextStepButton = form.querySelector('[data-fg-enquiry-next]');
  let activeStep = 0;
  let formStartRecorded = false;
  let formErrorRecorded = false;

  const formContext = () => form.dataset.source || form.getAttribute('aria-label') || 'Website enquiry form';
  const recordFormStart = () => {
    if (formStartRecorded) return;
    formStartRecorded = true;
    trackWebsiteEvent('form_started', { cta: formContext() });
  };

  form.addEventListener('focusin', (event) => {
    if (event.target.matches('input, select, textarea')) recordFormStart();
  });
  form.addEventListener('invalid', (event) => {
    if (formErrorRecorded || !event.target.name) return;
    formErrorRecorded = true;
    trackWebsiteEvent('form_validation_error', { cta: `${formContext()}: ${event.target.name}` });
  }, true);

  const isSteppedForm = () => steps.length > 1;
  const validationFields = [
    ...form.querySelectorAll('input[name="email"], input[name="phone"], input[name="location"]'),
  ];

  if (audienceGate && audienceBody && audienceChoices.length && projectTypeField) {
    form.classList.add('fg-enquiry-form--audience-gated');

    const chooseAudience = (choice, moveFocus = true) => {
      audienceChoices.forEach((button) => {
        const active = button === choice;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      const projectType = choice.dataset.projectType || choice.textContent?.trim() || projectTypeField.value;
      projectTypeField.value = projectType;
      form.classList.add('is-audience-selected');
      audienceBody.removeAttribute('hidden');
      if (moveFocus) audienceBody.querySelector('input, select, textarea')?.focus?.({ preventScroll: true });
    };

    audienceChoices.forEach((choice) => {
      choice.addEventListener('click', () => chooseAudience(choice));
    });

    // The template pre-selects the audience the page is already speaking to, so
    // open straight onto the form rather than making everyone answer it first.
    const preselected = audienceChoices.find((choice) => choice.getAttribute('aria-pressed') === 'true');
    if (preselected) chooseAudience(preselected, false);
  }

  const validateContactField = (field) => {
    field.setCustomValidity('');
    const value = field.value.trim();

    if (!value) return;

    if (field.name === 'email' && field.validity.typeMismatch) {
      field.setCustomValidity('Enter a valid email address.');
    }

    if (field.name === 'phone' && !isValidUkPhone(value)) {
      field.setCustomValidity('Enter a valid UK phone number.');
    }

    if (field.name === 'location' && !ukPostcodePattern.test(value)) {
      field.setCustomValidity('Enter a valid UK postcode.');
    }
  };

  const validateContactFields = () => {
    validationFields.forEach(validateContactField);
  };

  validationFields.forEach((field) => {
    field.addEventListener('input', () => validateContactField(field));
    field.addEventListener('blur', () => validateContactField(field));
  });

  const updateSteps = (nextStep = activeStep) => {
    activeStep = clamp(nextStep, 0, Math.max(0, steps.length - 1));
    const stepped = isSteppedForm();

    form.classList.toggle('is-stepped', stepped);
    steps.forEach((step, index) => {
      step.toggleAttribute('hidden', stepped && index !== activeStep);
      step.classList.toggle('is-active', !stepped || index === activeStep);
    });

    if (progressBar) {
      progressBar.style.transform = `scaleX(${steps.length ? (activeStep + 1) / steps.length : 1})`;
    }

    if (progressText) {
      const label = steps[activeStep]?.dataset.stepLabel || '';
      progressText.textContent = `Step ${activeStep + 1} of ${steps.length}${label ? ` - ${label}` : ''}`;
    }

    if (stepControls) {
      stepControls.hidden = !stepped || activeStep === steps.length - 1;
    }

    if (previousStepButton) {
      previousStepButton.hidden = activeStep === 0;
    }
  };

  const getInvalidStepIndex = (step) => {
    const fields = [...step.querySelectorAll('input, select, textarea')].filter((field) => (
      !field.disabled
      && field.type !== 'hidden'
      && field.type !== 'submit'
      && field.type !== 'button'
    ));

    return fields.findIndex((field) => !field.checkValidity());
  };

  const validateActiveStep = () => {
    const step = steps[activeStep];
    if (!step) return true;

    const invalidIndex = getInvalidStepIndex(step);
    if (invalidIndex === -1) return true;

    const invalidField = [...step.querySelectorAll('input, select, textarea')].filter((field) => (
      !field.disabled
      && field.type !== 'hidden'
      && field.type !== 'submit'
      && field.type !== 'button'
    ))[invalidIndex];
    invalidField?.reportValidity?.();
    invalidField?.focus?.({ preventScroll: true });
    return false;
  };

  const showStepForInvalidField = () => {
    if (!isSteppedForm()) return false;

    const invalidField = [...form.querySelectorAll('input, select, textarea')].find((field) => (
      !field.disabled
      && field.type !== 'hidden'
      && field.type !== 'submit'
      && field.type !== 'button'
      && !field.checkValidity()
    ));

    if (!invalidField) return false;

    const invalidStep = steps.findIndex((step) => step.contains(invalidField));
    if (invalidStep !== -1 && invalidStep !== activeStep) {
      updateSteps(invalidStep);
      window.requestAnimationFrame(() => invalidField.reportValidity?.());
      return true;
    }

    return false;
  };

  nextStepButton?.addEventListener('click', () => {
    if (!isSteppedForm() || !validateActiveStep()) return;
    updateSteps(activeStep + 1);
    steps[activeStep]?.querySelector('input, select, textarea')?.focus?.({ preventScroll: true });
  });

  previousStepButton?.addEventListener('click', () => {
    if (!isSteppedForm()) return;
    updateSteps(activeStep - 1);
    steps[activeStep]?.querySelector('input, select, textarea')?.focus?.({ preventScroll: true });
  });

  updateSteps(0);

  const showFeedback = (type, title, copy) => {
    if (!feedback) return;

    feedback.replaceChildren();
    const icon = document.createElement('span');
    const content = document.createElement('div');
    const heading = document.createElement('strong');
    const message = document.createElement('p');

    icon.className = 'fg-enquiry-form__feedback-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'success' ? '✓' : '!';
    heading.textContent = title;
    message.textContent = copy;
    content.append(heading, message);
    feedback.append(icon, content);
    feedback.hidden = false;
    feedback.className = `fg-enquiry-form__feedback fg-enquiry-form__feedback--${type}`;
    feedback.setAttribute('role', type === 'success' ? 'status' : 'alert');
    feedback.setAttribute('aria-live', type === 'success' ? 'polite' : 'assertive');
  };

  form.addEventListener('submit', async (event) => {
    recordFormStart();
    populateTrackingFields(form);
    populateAdClickFields(form);
    syncAdAttribution();
    validateContactFields();

    if (showStepForInvalidField()) {
      event.preventDefault();
      return;
    }

    if (!form.reportValidity()) return;

    const ajaxUrl = form.dataset.ajaxUrl;
    if (!ajaxUrl || !window.fetch || !window.FormData) return;

    event.preventDefault();

    if (form.classList.contains('is-submitting') || form.classList.contains('is-submitted')) {
      return;
    }

    form.classList.add('is-submitting');
    form.setAttribute('aria-busy', 'true');
    const submittedScrollY = window.scrollY;
    if (submitButton) submitButton.disabled = true;
    if (submitLabel) submitLabel.textContent = 'Sending securely…';
    if (feedback) feedback.hidden = true;

    try {
      const response = await fetch(ajaxUrl, {
        method: 'POST',
        body: new FormData(form),
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        throw new Error(payload?.data?.message || 'We could not send your enquiry. Please try again.');
      }

      const result = payload.data || {};
      const submittedHeight = Math.ceil(form.getBoundingClientRect().height);
      const smoothScroll = window.fensterLenis;
      submitButton?.blur();
      smoothScroll?.stop?.();
      form.style.minHeight = `${submittedHeight}px`;
      form.reset();
      form.classList.add('is-submitted');
      showFeedback(
        'success',
        result.message || 'Thanks — your enquiry has been received.',
        result.copy || 'Your project details are safely with the Fenster team.',
      );
      const consultationBooking = Boolean(form.querySelector('[data-fg-consultation-booking]'));
      if (marketingConsentAccepted()) {
        // Google Tag Manager can only fire an Ads conversion from something it
        // sees in the browser. The dashboard already receives form_submitted
        // server-side from inc/enquiries.php, so this is a dataLayer push only:
        // routing it through trackWebsiteEvent would double count the lead.
        const conversionEventId = Number(result.enquiry_id || 0) > 0
          ? `wp-form-${Number(result.enquiry_id)}`
          : createWebsiteEventId();
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({
          event: consultationBooking ? 'fenster_consultation_booked' : 'fenster_form_submitted',
          event_id: conversionEventId,
          form_context: formContext(),
          page_path: window.location.pathname,
        });
        sendGoogleAdsConversion(consultationBooking ? 'consultation' : 'enquiry', conversionEventId);
        if (typeof window.fbq === 'function') {
          window.fbq('track', consultationBooking ? 'Schedule' : 'Lead', {
            content_name: formContext(),
            content_category: consultationBooking ? 'Consultation' : 'Website enquiry',
          }, { eventID: conversionEventId });
        }
      }
      const restoreSubmissionPosition = () => {
        smoothScroll?.scrollTo?.(submittedScrollY, { immediate: true, force: true });
        window.scrollTo({ top: submittedScrollY, left: window.scrollX, behavior: 'auto' });
      };
      restoreSubmissionPosition();
      window.requestAnimationFrame(() => {
        restoreSubmissionPosition();
        window.setTimeout(() => {
          restoreSubmissionPosition();
          smoothScroll?.start?.();
        }, 80);
      });
    } catch (error) {
      showFeedback(
        'error',
        'Your enquiry has not been sent yet.',
        error instanceof Error ? error.message : 'Please try again or contact the Fenster team directly.',
      );
    } finally {
      form.classList.remove('is-submitting');
      form.removeAttribute('aria-busy');
      if (submitButton) submitButton.disabled = false;
      if (submitLabel) submitLabel.textContent = originalLabel;
    }
  });
});

document.querySelectorAll('[data-fg-consultation-booking]').forEach((booking) => {
  const form = booking.closest('[data-fg-enquiry-form]');
  const calendar = booking.querySelector('[data-fg-consultation-calendar]');
  const head = booking.querySelector('[data-fg-consultation-head]');
  const headText = booking.querySelector('[data-fg-consultation-head-text]');
  const stepLabel = booking.querySelector('[data-fg-consultation-step]');
  const title = booking.querySelector('[data-fg-consultation-title]');
  const subtitle = booking.querySelector('[data-fg-consultation-subtitle]');
  const panel = booking.querySelector('[data-fg-consultation-panel]');
  const backButtons = booking.querySelectorAll('[data-fg-consultation-back]');
  const dateField = form?.querySelector('[data-fg-consultation-date]');
  const timeField = form?.querySelector('[data-fg-consultation-time]');
  const stages = [...booking.querySelectorAll('[data-fg-consultation-stage]')];
  if (!form || !calendar || !head || !headText || !stepLabel || !title || !subtitle || !panel || !dateField || !timeField || !stages.length) return;

  let bankHolidays = [];
  try {
    bankHolidays = JSON.parse(booking.dataset.fgConsultationBankHolidays || '[]');
  } catch (error) {
    bankHolidays = [];
  }
  const bankHolidayDates = new Set(Array.isArray(bankHolidays) ? bankHolidays : []);

  // Availability runs on the UK clock, whatever the visitor's own timezone, and
  // is read again at each step because the page may be cached or left open.
  const londonNow = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((part) => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  };
  const timeOptions = [...booking.querySelectorAll('[data-fg-consultation-time-option]')];
  const isTimeAvailable = (date, time, now = londonNow()) => date > now.date || (date === now.date && time > now.time);
  let today;
  let lastBookableDate;
  const refreshDates = () => {
    today = new Date(`${londonNow().date}T00:00:00`);
    lastBookableDate = new Date(today);
    lastBookableDate.setDate(lastBookableDate.getDate() + 30);
  };
  refreshDates();
  let visibleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let selectedDate = null;
  let selectedTime = '';
  const introCopy = subtitle.textContent;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stageMotion = [];
  let choiceLockedUntil = 0;
  const readableSelection = () => `Preferred consultation: ${readableDate(selectedDate)} at ${new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: true }).format(new Date(`2000-01-01T${selectedTime}:00`)).toLowerCase()}`;
  // One header and one panel: the steps swap inside them. The old step is hidden
  // at once, so two can never show together; only the new one and the height move.
  const showStage = (stageName, focusSelector = '') => {
    const previousIndex = stages.findIndex((stage) => !stage.hidden);
    const nextIndex = stages.findIndex((stage) => stage.dataset.fgConsultationStage === stageName);
    if (nextIndex === -1) return;
    const changed = Boolean(booking.dataset.fgConsultationActiveStage) && nextIndex !== previousIndex;
    const boxes = [head, panel];
    const heightsBefore = boxes.map((box) => box.offsetHeight);
    stageMotion.splice(0).forEach((motion) => motion.cancel());

    stages.forEach((stage, index) => { stage.hidden = index !== nextIndex; });
    booking.dataset.fgConsultationActiveStage = stageName;
    const stage = stages[nextIndex];
    stepLabel.textContent = stage.dataset.step || '';
    title.textContent = stage.dataset.title || '';
    subtitle.textContent = stageName === 'date' ? introCopy : stageName === 'time' ? readableDate(selectedDate) : readableSelection();
    const previousStage = stages[nextIndex - 1]?.dataset.fgConsultationStage;
    backButtons.forEach((button) => { button.hidden = button.dataset.fgConsultationBack !== previousStage; });

    if (!changed) return;
    choiceLockedUntil = performance.now() + 250;
    if (!reduceMotion.matches && panel.animate) {
      const easing = 'ease-in-out';
      const pace = nextIndex > previousIndex ? 1 : 0.8;
      const offset = nextIndex > previousIndex ? 14 : -14;
      boxes.forEach((box, index) => {
        const heightAfter = box.offsetHeight;
        if (Math.abs(heightAfter - heightsBefore[index]) < 1) return;
        stageMotion.push(box.animate([
          { height: `${heightsBefore[index]}px`, overflow: 'hidden' },
          { height: `${heightAfter}px`, overflow: 'hidden' },
        ], { duration: 260 * pace, easing }));
      });
      [headText, stage].forEach((element) => stageMotion.push(element.animate([
        { opacity: 0, transform: `translateX(${offset}px)` },
        { opacity: 1, transform: 'none' },
      ], { duration: 220 * pace, easing })));
    }
    if (focusSelector) {
      window.requestAnimationFrame(() => {
        const target = booking.querySelector(focusSelector);
        target?.focus({ preventScroll: true });
        // Moves the page only when the new step's first control is off screen.
        target?.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      });
    }
  };
  const isoDate = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  const isBookable = (date) => date >= today && date <= lastBookableDate && date.getDay() !== 0 && date.getDay() !== 6 && !bankHolidayDates.has(isoDate(date)) && timeOptions.some((option) => isTimeAvailable(isoDate(date), option.dataset.time || ''));
  const readableDate = (date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  const refreshTimes = () => {
    timeOptions.forEach((option) => { option.disabled = !isTimeAvailable(dateField.value, option.dataset.time || ''); });
  };
  const renderCalendar = () => {
    refreshDates();
    const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const monthEnd = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0);
    const canGoBack = visibleMonth.getFullYear() > today.getFullYear() || visibleMonth.getMonth() > today.getMonth();
    const canGoForward = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1) <= lastBookableDate;
    const heading = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(monthStart);
    const firstOffset = (monthStart.getDay() + 6) % 7;
    let days = '<div class="fg-consultation-booking__weekdays" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="fg-consultation-booking__days">';
    days += '<span></span>'.repeat(firstOffset);
    for (let day = 1; day <= monthEnd.getDate(); day += 1) {
      const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
      const bookable = isBookable(date);
      const selected = selectedDate && isoDate(date) === isoDate(selectedDate);
      days += `<button type="button" data-fg-consultation-day="${isoDate(date)}" ${bookable ? '' : 'disabled'} aria-pressed="${selected ? 'true' : 'false'}" aria-label="${readableDate(date)}">${day}</button>`;
    }
    days += '<span></span>'.repeat(42 - firstOffset - monthEnd.getDate());
    days += '</div>';
    calendar.innerHTML = `<div class="fg-consultation-booking__calendar-head"><button type="button" data-fg-consultation-previous ${canGoBack ? '' : 'disabled'} aria-label="Previous month">←</button><strong>${heading}</strong><button type="button" data-fg-consultation-next ${canGoForward ? '' : 'disabled'} aria-label="Next month">→</button></div>${days}`;
    calendar.querySelector('[data-fg-consultation-previous]')?.addEventListener('click', () => { visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1); renderCalendar(); });
    calendar.querySelector('[data-fg-consultation-next]')?.addEventListener('click', () => { visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1); renderCalendar(); });
    calendar.querySelectorAll('[data-fg-consultation-day]').forEach((button) => button.addEventListener('click', () => {
      if (performance.now() < choiceLockedUntil) return;
      selectedDate = new Date(`${button.dataset.fgConsultationDay}T00:00:00`);
      dateField.value = button.dataset.fgConsultationDay || '';
      selectedTime = '';
      timeField.value = '';
      booking.querySelectorAll('[data-fg-consultation-time-option]').forEach((option) => option.setAttribute('aria-pressed', 'false'));
      renderCalendar();
      refreshTimes();
      showStage('time', '[data-fg-consultation-time-option]:not(:disabled)');
    }));
  };
  booking.querySelectorAll('[data-fg-consultation-time-option]').forEach((button) => button.addEventListener('click', () => {
    refreshTimes();
    // The lock stops a double click on a date from landing on a time.
    if (button.disabled || performance.now() < choiceLockedUntil) return;
    selectedTime = button.dataset.time || '';
    timeField.value = selectedTime;
    booking.querySelectorAll('[data-fg-consultation-time-option]').forEach((option) => option.setAttribute('aria-pressed', option === button ? 'true' : 'false'));
    showStage('details', 'input[name="name"]');
  }));
  booking.querySelectorAll('[data-fg-consultation-back]').forEach((button) => button.addEventListener('click', () => {
    refreshTimes();
    renderCalendar();
    const target = button.dataset.fgConsultationBack || 'date';
    const options = target === 'date' ? '[data-fg-consultation-day]' : '[data-fg-consultation-time-option]';
    const chosen = `${options}[aria-pressed="true"]:not(:disabled)`;
    showStage(target, booking.querySelector(chosen) ? chosen : `${options}:not(:disabled)`);
  }));
  showStage('date');
  renderCalendar();
});

if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const lenis = new Lenis({
    anchors: {
      offset: -88,
    },
    autoRaf: true,
    lerp: 0.075,
    smoothWheel: true,
    syncTouch: false,
    wheelMultiplier: 0.95,
    prevent: (node) => node.closest?.('iframe, [data-no-smooth-scroll], [data-lenis-prevent]'),
  });

  window.fensterLenis = lenis;
  globalThis.fensterLenis = lenis;
  document.documentElement.setAttribute('data-lenis-ready', 'true');

  if (document.documentElement.classList.contains('fg-blinds-reveal-locked')) {
    lenis.stop();
    window.addEventListener('fg:blinds-reveal-complete', () => lenis.start(), { once: true });
  }
}

const navToggle = document.querySelector('.site-nav-toggle');
const siteHeader = document.querySelector('.site-header');

if (navToggle && siteHeader) {
  const mobileAccordionItems = [...siteHeader.querySelectorAll('[data-mobile-accordion-item]')];
  const mobileNav = siteHeader.querySelector('[data-mobile-accordion-nav]');
  const desktopNavItems = [...siteHeader.querySelectorAll('.site-nav__item.has-children')];
  const getDirectDesktopPanel = (item) => [...(item?.children || [])].find((child) => (
    child.classList?.contains('site-nav__mega') || child.classList?.contains('site-nav__sublist')
  ));

  desktopNavItems.forEach((item) => {
    const panel = getDirectDesktopPanel(item);
    if (!panel) return;

    let closeTimer = 0;
    const openPanel = () => {
      window.clearTimeout(closeTimer);
      panel.hidden = false;
    };
    const closePanel = () => {
      window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(() => {
        if (!item.matches(':hover') && !item.contains(document.activeElement)) {
          panel.hidden = true;
        }
      }, 80);
    };

    item.addEventListener('pointerenter', openPanel);
    item.addEventListener('pointerleave', closePanel);
    item.addEventListener('focusin', openPanel);
    item.addEventListener('focusout', closePanel);
  });

  const findDesktopNavItem = (target) => target.closest?.('.site-nav__item.has-children');
  const setDesktopPanelHidden = (item, isHidden) => {
    const panel = getDirectDesktopPanel(item);
    if (panel) {
      panel.hidden = isHidden;
    }
  };

  siteHeader.addEventListener('pointerover', (event) => {
    const item = findDesktopNavItem(event.target);
    if (item && siteHeader.contains(item)) {
      setDesktopPanelHidden(item, false);
    }
  });

  siteHeader.addEventListener('mouseover', (event) => {
    const item = findDesktopNavItem(event.target);
    if (item && siteHeader.contains(item)) {
      setDesktopPanelHidden(item, false);
    }
  });

  siteHeader.addEventListener('focusin', (event) => {
    const item = findDesktopNavItem(event.target);
    if (item && siteHeader.contains(item)) {
      setDesktopPanelHidden(item, false);
    }
  });

  siteHeader.addEventListener('pointerout', (event) => {
    const item = findDesktopNavItem(event.target);
    if (!item || item.contains(event.relatedTarget)) return;
    window.setTimeout(() => {
      if (!item.matches(':hover') && !item.contains(document.activeElement)) {
        setDesktopPanelHidden(item, true);
      }
    }, 80);
  });

  siteHeader.addEventListener('mouseout', (event) => {
    const item = findDesktopNavItem(event.target);
    if (!item || item.contains(event.relatedTarget)) return;
    window.setTimeout(() => {
      if (!item.matches(':hover') && !item.contains(document.activeElement)) {
        setDesktopPanelHidden(item, true);
      }
    }, 80);
  });

  siteHeader.addEventListener('focusout', (event) => {
    const item = findDesktopNavItem(event.target);
    if (!item || item.contains(event.relatedTarget)) return;
    window.setTimeout(() => {
      if (!item.matches(':hover') && !item.contains(document.activeElement)) {
        setDesktopPanelHidden(item, true);
      }
    }, 80);
  });

  const setMobileItemOpen = (item, isOpen) => {
    item.classList.toggle('is-open', isOpen);
    item.querySelector(':scope > [data-mobile-accordion-toggle]')?.setAttribute('aria-expanded', String(isOpen));
    const panel = item.querySelector(':scope > .site-mobile-nav__panel');
    if (panel) {
      panel.hidden = !isOpen;
    }
  };

  const closeMobileAccordion = () => {
    mobileAccordionItems.forEach((item) => {
      setMobileItemOpen(item, false);
    });
  };

  /* The open drawer is an opaque full-screen overlay, so the page behind it has to
     leave the tab order too. `inert` is the cheapest way to do that in current
     browsers. We record the exact nodes we marked, and clear that same list on
     close, so a node that was already inert for another reason is left alone and
     nothing can be stranded inert if the DOM changes between open and close.
     Every close path below calls clearNavInert(): the toggle, a link click inside
     the drawer, Escape (which routes through the toggle) and the resize handler. */
  const navInertSelectors = ['#main-content', '.site-footer', '[data-legend-assistant]'];
  let navInertNodes = [];

  const clearNavInert = () => {
    navInertNodes.forEach((node) => {
      node.removeAttribute('inert');
    });
    navInertNodes = [];
  };

  const applyNavInert = () => {
    clearNavInert();
    navInertNodes = navInertSelectors
      .map((selector) => document.querySelector(selector))
      .filter((node) => (
        node
        && !node.hasAttribute('inert')
        && !node.contains(siteHeader)
        && !siteHeader.contains(node)
      ));
    navInertNodes.forEach((node) => {
      node.setAttribute('inert', '');
    });
  };

  const focusFirstInMobileNav = () => {
    if (!mobileNav) return;
    const focusable = [...mobileNav.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].find((node) => node.getClientRects().length > 0);
    focusable?.focus();
  };

  const restoreNavToggleFocus = () => {
    /* Only pull focus back if it is still inside the header, so closing the drawer
       never yanks focus away from wherever the user has since put it. */
    const active = document.activeElement;
    if (!active || !siteHeader.contains(active)) return;
    navToggle.focus();
  };

  navToggle.addEventListener('click', () => {
    const isOpen = siteHeader.classList.toggle('is-nav-open');
    document.documentElement.classList.toggle('is-mobile-nav-open', isOpen);
    navToggle.setAttribute('aria-expanded', String(isOpen));
    if (mobileNav) {
      mobileNav.hidden = !isOpen;
    }
    const toggleText = navToggle.querySelector('span');
    if (toggleText) {
      toggleText.textContent = isOpen ? 'Close' : 'Menu';
    }

    if (isOpen) {
      applyNavInert();
      focusFirstInMobileNav();
    } else {
      closeMobileAccordion();
      clearNavInert();
      restoreNavToggleFocus();
    }
  });

  mobileNav?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      siteHeader.classList.remove('is-nav-open');
      document.documentElement.classList.remove('is-mobile-nav-open');
      navToggle.setAttribute('aria-expanded', 'false');
      if (mobileNav) mobileNav.hidden = true;
      const toggleText = navToggle.querySelector('span');
      if (toggleText) toggleText.textContent = 'Menu';
      closeMobileAccordion();
      /* Focus is deliberately left on the link the user just activated rather than
         sent back to the toggle: these include same-page anchors, and pulling focus
         to the header would scroll them straight back off their target. */
      clearNavInert();
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !siteHeader.classList.contains('is-nav-open')) return;
    navToggle.click();
    navToggle.focus();
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth <= 860 || !siteHeader.classList.contains('is-nav-open')) return;
    siteHeader.classList.remove('is-nav-open');
    document.documentElement.classList.remove('is-mobile-nav-open');
    navToggle.setAttribute('aria-expanded', 'false');
    if (mobileNav) mobileNav.hidden = true;
    const toggleText = navToggle.querySelector('span');
    if (toggleText) toggleText.textContent = 'Menu';
    closeMobileAccordion();
    clearNavInert();
    restoreNavToggleFocus();
  });

  mobileAccordionItems.forEach((item) => {
    const toggle = item.querySelector(':scope > [data-mobile-accordion-toggle]');
    toggle?.addEventListener('click', () => {
      const parentPanel = item.parentElement?.closest('[data-mobile-accordion-item]');
      const siblingItems = parentPanel
        ? [...parentPanel.querySelectorAll(':scope > .site-mobile-nav__panel > [data-mobile-accordion-item]')]
        : [...siteHeader.querySelectorAll('.site-mobile-nav > [data-mobile-accordion-item]')];
      const shouldOpen = !item.classList.contains('is-open');

      siblingItems.forEach((sibling) => {
        if (sibling === item) return;
        setMobileItemOpen(sibling, false);
        sibling.querySelectorAll('[data-mobile-accordion-item]').forEach((nestedItem) => {
          setMobileItemOpen(nestedItem, false);
        });
      });

      setMobileItemOpen(item, shouldOpen);
    });
  });
}

document.querySelectorAll('.fg-product-why__accordion, .fg-product-faq__items').forEach((accordion) => {
  const items = [...accordion.querySelectorAll('details')];
  const panels = [...accordion.querySelectorAll('.fg-product-why__answer, .fg-product-faq__answer')];

  const syncPanelHeight = () => {
    if (!panels.length) return;

    accordion.style.removeProperty('--fg-accordion-panel-height');
    const tallest = panels.reduce((height, panel) => {
      panel.style.height = 'auto';
      const panelHeight = panel.scrollHeight;
      panel.style.removeProperty('height');

      return Math.max(height, panelHeight);
    }, 0);

    accordion.style.setProperty('--fg-accordion-panel-height', `${Math.ceil(tallest + 10)}px`);
  };

  syncPanelHeight();
  window.addEventListener('resize', syncPanelHeight);
  window.addEventListener('load', syncPanelHeight);

  items.forEach((item) => {
    const summary = item.querySelector('summary');
    if (!summary) return;

    summary.addEventListener('click', (event) => {
      event.preventDefault();
      const shouldOpen = !item.open;
      items.forEach((otherItem) => {
        otherItem.open = false;
      });

      item.open = shouldOpen;
      syncPanelHeight();
    });
  });

  if ('ResizeObserver' in window) {
    const resizeObserver = new ResizeObserver(syncPanelHeight);
    panels.forEach((panel) => resizeObserver.observe(panel));
  }
});

document.querySelectorAll('[data-fg-window-handles]').forEach((handleBlock) => {
  const buttons = [...handleBlock.querySelectorAll('[data-fg-handle-finish]')];
  const images = [...handleBlock.querySelectorAll('[data-fg-handle-image]')];
  const panels = [...handleBlock.querySelectorAll('[data-fg-handle-panel]')];

  if (!buttons.length || !images.length || !panels.length) return;

  const activateFinish = (targetIndex) => {
    buttons.forEach((button) => {
      const isActive = button.getAttribute('data-fg-handle-finish') === targetIndex;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    images.forEach((image) => {
      image.classList.toggle('is-active', image.getAttribute('data-fg-handle-image') === targetIndex);
    });

    panels.forEach((panel) => {
      panel.hidden = panel.getAttribute('data-fg-handle-panel') !== targetIndex;
    });
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      activateFinish(button.getAttribute('data-fg-handle-finish') || '0');
    });
  });
});

document.querySelectorAll('[data-fg-obscure-glass]').forEach((visualiser) => {
  const stage = visualiser.querySelector('.fg-obscure-stage');
  const viewport = visualiser.querySelector('[data-fg-obscure-tilt]');
  const buttons = [...visualiser.querySelectorAll('[data-fg-obscure-option]')];
  const nameTarget = visualiser.querySelector('[data-fg-obscure-active-name]');
  const copyTarget = visualiser.querySelector('[data-fg-obscure-active-copy]');
  const privacyTarget = visualiser.querySelector('[data-fg-obscure-active-privacy]');
  const backgroundOptions = [...visualiser.querySelectorAll('[data-fg-obscure-background]')];
  const privacyOptions = [...visualiser.querySelectorAll('[data-fg-obscure-privacy]')];
  const filterCount = visualiser.querySelector('[data-fg-obscure-filter-count]');
  const splitControl = visualiser.querySelector('[data-fg-obscure-split]');
  /* House first, Legend second. Owner, 2026-08-06: the house is the real-world
     view somebody came to judge glass against, and Legend is the close-up you
     click through to — it was the other way round. The toggle label already names
     the scene you are switching TO, so it reads correctly from either start. */
  const backgroundNames = ['house', 'cat'];

  if (!stage || !viewport || !buttons.length) return;

  /* PARALLAX, for the sense of looking THROUGH something. The view behind a
     window is further away than the glass in front of it, so moving your head
     shifts it. The stage had `--mx`/`--my` wired through a set of transforms
     already but nothing ever set them, and those rules sat on the CSS-fallback
     layers which the canvas render hides -- so they were dead twice over.
     Driven here instead, on the two layers that are actually visible.

     WHAT THIS IS NOT: the pattern is baked into the canvas together with the
     scene it refracts, so moving the canvas moves both. Physically the scene
     should shift and the pattern should stay put, which needs the render to
     re-sample -- and a full render is a 220-250ms task, nowhere near
     interactive. The canvas therefore moves LESS than the clear half, which
     reads as the glass sitting nearer than the view; the residual error is the
     pattern drifting a few pixels, which at this amplitude is not visible.
     The clip that makes the divider lives on the canvas's PARENT, so moving
     the canvas does not drag the divider with it. */
  /* Matches the clear half's translate in main.scss, so the view behind moves
     by the same amount on both sides of the divider. */
  const PARALLAX_SCENE_X = 13;
  const PARALLAX_SCENE_Y = 9;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let parallaxFrame = 0;
  let parallaxTarget = null;
  let parallaxLast = 99;

  const applyParallax = () => {
    parallaxFrame = 0;
    if (!parallaxTarget) return;
    const { x, y } = parallaxTarget;
    viewport.style.setProperty('--mx', x.toFixed(3));
    viewport.style.setProperty('--my', y.toFixed(3));
    /* THE GLASS STAYS PUT AND THE SCENE MOVES. The canvas is not translated:
       it RE-SAMPLES the scene at an offset, so every term describing the sheet
       -- relief, lens shape, rib bearing, wash -- lands on exactly the pixel it
       did before, and only the view behind it shifts. Sampling further right
       shows scene from further right, which reads as the view sliding left,
       hence the negative sign to match the clear half's translate. The offset
       is in canvas pixels and the canvas is smaller than its displayed size, so
       the screen amplitude is scaled by that ratio. */
    if (!glassRepaint || !glassOut || !glassCanvas) return;
    /* A repaint is ~33ms, so it is not run for movement too small to see. */
    if (Math.abs(y - parallaxLast) < 0.012) return;
    parallaxLast = y;
    const shown = glassCanvas.getBoundingClientRect().width || glassCanvas.width;
    const k = glassCanvas.width / Math.max(shown, 1);
    const split = Number.parseFloat(getComputedStyle(viewport).getPropertyValue('--split')) || 54;
    glassRepaint(
      -x * PARALLAX_SCENE_X * k,
      -y * PARALLAX_SCENE_Y * k,
      Math.ceil((split / 100) * glassCanvas.width) + 2
    );
    glassCanvas.getContext('2d').putImageData(glassOut, 0, 0);
  };

  const queueParallax = (x, y) => {
    parallaxTarget = { x, y };
    if (parallaxFrame) return;
    parallaxFrame = requestAnimationFrame(applyParallax);
  };

  const clearParallax = () => {
    parallaxTarget = { x: 0, y: 0 };
    if (parallaxFrame) return;
    parallaxFrame = requestAnimationFrame(applyParallax);
  };

  /* DRIVEN BY SCROLL, NOT THE POINTER. Scroll is a slow continuous signal that
     everyone produces just by reading the page, where a pointer only moves if
     somebody happens to hover the pane -- and on the way past it fought the
     divider drag. It also gives the effect a direction that matches the motion
     the eye is already tracking. Vertical only, which is the axis scroll has. */
  const onScroll = () => {
    const box = viewport.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    if (box.bottom < 0 || box.top > vh) return;
    /* -1 when the pane sits at the bottom of the window, +1 at the top. */
    const centre = box.top + box.height / 2;
    queueParallax(0, clamp(((vh / 2 - centre) / (vh / 2 + box.height / 2)), -1, 1));
  };

  if (!reduceMotion.matches) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
    reduceMotion.addEventListener('change', (event) => {
      if (event.matches) clearParallax();
    });
  }

  const setSplit = (value) => {
    const split = clamp(Number.parseFloat(value), 0, 100);
    viewport.style.setProperty('--split', `${split.toFixed(1)}%`);
  };

  /* ------------------------------------------------------------------ *
   *  OBSCURED GLASS OPTICS
   *
   *  Reference: the red-clock series at pallotglass.com, one photograph
   *  per pattern of the SAME clock through each glass. Read those before
   *  changing anything here; five earlier rebuilds failed by working from
   *  the brochure's product shots alone.
   *
   *  WHAT THOSE PHOTOGRAPHS ACTUALLY SHOW, and it is the opposite of the
   *  obvious guess: NOTHING IS BLURRED. Through Reeded the clock numerals
   *  stay razor sharp -- and repeat, because each rib is a cylindrical
   *  lens sampling a wide overlapping slice. Through Digital the face
   *  breaks into hard rectangles, each sharp. Through Cassini each petal
   *  is a crisp-edged lens holding a smooth tonal gradient. Obscuration
   *  comes from DISPLACEMENT AND FRAGMENTATION, not from diffusion, and
   *  the pattern's own relief sits over it bright and high-contrast.
   *
   *  So this samples the scene SHARPLY at remapped coordinates and then
   *  embosses the texture's own structure on top. An earlier version
   *  derived soft physics and discarded the texture's structure; every
   *  glass came out a milky wash and the owner was right that the plain
   *  CSS multiply beat it. Blur belongs only to `frost`, the one family
   *  that genuinely diffuses.
   * ------------------------------------------------------------------ */
  const glassLayer = stage.querySelector('[data-fg-obscure-glass-layer]');

  /* Per glass, from its own red-clock photograph. `kind` is the optics,
     not a strength band -- a rib cannot be expressed as a strong dapple. */
  const GLASS_MATERIALS = {
    /* ---- rib: periodic cylindrical lenses -------------------------------
       `spread` > 1 makes each rib image a swath wider than itself, so
       neighbours overlap and detail repeats.

       `flip` RUNS THAT SWATH BACKWARDS, AND THE REFERENCE SAYS NOT TO.
       This comment used to claim the flip "is what makes the reference read
       12 | 21 | 2". It was measured on 2026-08-30 and it is wrong: the
       reference reads 12 | 12 | 2, the glyphs are not mirrored, and the
       within-flute traverse runs the SAME way as the feature it is imaging.
       Method, on `Textured-Reeded_2.jpg`, so it can be re-run: take the top
       edge of the red rim, split it at the flute boundaries, fit each segment,
       and compare the sign of the segment slope against the arc's own trend.
       On the left shoulder (arc rising) and the right shoulder (arc falling)
       -- two regions whose true slopes have OPPOSITE signs, which is what
       makes the test worth anything -- 15 of 16 segments lean WITH the arc,
       at roughly 3-4x its gradient. Upright and amplified, not reversed.
       `flip` is kept as a key because Charcoal Sticks may yet want it; no
       glass sets it today. */

    /* Reeded: machined flutes, ~10mm, dead regular, dead vertical. Sharpest
       glass in the range -- the clock numerals survive intact inside a flute
       and are destroyed by being cut and compressed, NOT by being reversed.
       Privacy 2 comes entirely from that shredding, so the veil is near zero. */
    /* A MIRROR INSIDE EVERY FLUTE IS WHAT THE OWNER SAW AS "it inverts
       everything too much", 2026-08-30, and the artefact it makes is specific
       enough to recognise again: reflecting about each flute centre turns one
       diagonal into a row of BUTTERFLY CHEVRONS, symmetric V and X shapes
       straddling every seam. Legend's polo shirt carried a chevron the width
       of the pane. The reference has none -- its clock hands break into a
       SAWTOOTH whose teeth all lean the same way, because an upright traverse
       plus a hard seam gives repetition without reflection. If chevrons or a
       herringbone ever come back on a rib glass, the flip is back on. */
    /* `spread` COMPRESSES, AND COMPRESSION STRAIGHTENS. Owner, 2026-08-29:
       "theres obvious white angled lines that look too computerised and not
       natural." They are not an overlay and not a texture -- they are the
       scene. A soft diagonal in the sky, squeezed 4.2x horizontally inside each
       flute, comes out as a hard straight streak, and the flutes then repeat it
       on an exact pitch so the eye reads a drawn line. Isolating it: the flat
       sky band still showed them, the CSS shine/scan/glass layers made no
       difference when hidden, and they weakened as `spread` came down.
       At 3.0 the cloud edges stay soft. `wander` and `jitter` go up with it so
       the flutes are not on an exact multiple -- drawn glass is regular, not
       machined -- and `emboss` comes down because the rib crown was what made
       the streaks read white rather than merely light. */
    reeded: {
      texSize: 'cover', kind: 'rib', period: 30, spread: 3.0,
      wander: 4.5, jitter: 10, emboss: 0.24, veil: 0.02,
      /* Half the spread and a third of the jitter for the near scene. A flute
         gathers less of a close subject than of a distant one, so it repeats it
         less: at 3.0 Legend's eyes appeared in three flutes at once and he read
         as texture rather than as a cat. THE SIGN DOES NOT CHANGE WITH
         DISTANCE, only this magnitude does -- the clock is the near case and it
         is upright, so the near scene cannot be the one that inverts. */
      close: { spread: 2.5, jitter: 3 },
    },

    /* Charcoal Sticks: drawn vertical sticks of UNEVEN width, not flutes. Its
       reference shreds horizontal edges into vertical runs, so the per-stick
       vertical carry is the mechanism and the horizontal lensing is secondary. */
    'charcoal-sticks': { kind: 'rib', period: 17, spread: 2.0, wander: 3.5, jitter: 26, emboss: 0.55, veil: 0.05 },

    /* Cotswold WAS here, on `rib`, and is now in the frost family below, on
       the owner's instruction of 2026-08-29. Left as a signpost because this
       is where the two other vertical glasses live and where it would be
       looked for. `rib` is now Reeded and Charcoal Sticks only, and both of
       those genuinely are regular machined structures. */

    /* ---- cell: rigid rectangles, sharp inside, displaced as blocks ------ */
    /* Digital: the reference staircases the clock rim outward, so displacement
       must be of order a whole tile, and every tile is bevelled. */
    /* ---- OWNER-REVERTED, 2026-08-27. Digital, Chantilly, Oak and Sycamore
       were refined on an audit's advice -- relief cut, motif shrunk, scatter
       added -- and the owner judged all four WORSE and reverted them to these
       values. The audit's reasoning was that the pattern was being printed
       rather than refracted; on these four it was wrong, and the eye beat the
       measurement. Do not re-apply that change here without asking. ---- */
    digital: { kind: 'cell', cell: 13, jitter: 16, emboss: 0.5, veil: 0.05 },

    /* ---- hatchlens: two textures at two scales -------------------------- */
    /* Cassini: fine directional hatch, angle varying patch to patch, with
       smooth petal lenses over it. Faces average what they magnify to nearly
       one tone; the hatched ground stays sharp and is combed. */
    /* Cassini, built against the owner's high-resolution clock photograph over
       several rounds. The corrections that mattered, and why, because three of
       them reversed an earlier decision made here:

       IT WAS OBSCURING BY BLURRING. The reference obscures with dense CRISP
       texture and stays sharp everywhere; a smear at pebble scale is what reads
       as blur. A lens does not blur what it shows, it INTEGRATES it, so each
       pebble is flood-filled over the petal mask and given the mean of what is
       behind it rather than a fixed-radius blur.

       BUT A PEBBLE IS NOT OPAQUE. Averaged all the way to a flat wash they
       became flat discs; in the photograph the red behind clearly tints them
       and each carries a soft gradient. `washMix` holds them between the two --
       enough gradient to read as glass, not enough detail to read as a picture.

       AND A PEBBLE IS A DOME. Every one is dark along one edge and bright along
       the other, which is most of what makes them read as glass rather than as
       cut-outs. The plate photograph already carries that shading, so `dome`
       transfers it directly instead of modelling it. Flattening to a wash had
       thrown it away.

       THE STIPPLE IS THE TWO HATCH FAMILIES CROSSING, and this reversed a
       decision made here. Both families were once suppressed to nearly binary
       on the reading that the fine chequer they made was an artefact. It is
       not: an FFT of the reference's fine band returns BOTH at comparable power
       in every patch sampled -- 1.00 and 0.93, 1.00 and 0.80, 1.00 and 0.98 --
       and the dot mesh where they cross IS the light, almost see-through
       stipple the sheet is covered in. What was wrong with the chequered build
       was that it was far too DARK, not that both families were present.

       THE GROUND AND THE FACES WERE THE WRONG WAY ROUND. Measured, the hatched
       ground varies at broad scale by an rms of 6.7-12.9 and the faces by 18.6;
       ours had 19.3 on both. A dense screen scatters over a wide angle, so it
       transmits near-uniform light and reads MILKY almost regardless of what is
       behind it, while a pebble passes its own wash through -- hence
       `groundBlur`, `groundFlat` and `groundVeil` all stronger than their face
       counterparts.

       GEOMETRY, MEASURED: eighteen patches at 30-50deg and eighteen at
       130-150deg, every one at a 2.6px pitch. A fixed cross of two families,
       not a field that turns with the pattern. The FFT reports the wave NORMAL,
       90deg off the line angle, hence 52 and not 39. Which family leads is read
       off the plate but BLURRED to a pebble's width first: per pixel it flips
       on noise and draws hard triangular wedges, a herringbone across the sheet.

       Supersampling is deliberately narrow, about a seventh of a pixel.
       Widening it to a proper box across the pixel dropped the fine-band rms
       from 30 to 5 -- correct antialiasing destroys a 1px feature at a 2.6px
       pitch, and the reference keeps its contrast for the same reason a camera
       does.

       Do NOT tune the fine-band rms to the reference's 33.6: that figure
       includes the photograph's JPEG noise and grain. Nor the pane-wide tonal
       spread, reference 37 against our 16 -- that is the red clock against our
       garden, the SCENE and not the glass.

       `hatchPitch` gates this whole model. Florielle shares this `kind`,
       declares no pitch, and renders exactly as before; verified by pixel diff
       every round. The harness is nondeterministic by up to 6/255 -- the same
       build renders the same glass twice with that much difference -- so
       re-render before believing a small diff, and suspect the baseline
       capture first: three times it was the baseline that was bad.

       THE PATTERN MUST NOT OVERWHELM THE SCENE EITHER, and one pass here went
       badly wrong on that. Told it looked like a "computerised blur", the
       response was to raise `dome` to 1.6 and `emboss` to 0.5, which turned the
       pebbles into near-black-and-white discs and buried the garden completely.
       The owner's verdict: "looks too processed, doesn't show the scene enough
       behind it", and they were right.

       RENDERING THE LIVE VERSION SIDE BY SIDE IS WHAT SETTLED IT. `b2420743`
       uses plain CSS multiply, and it shows the scene far more clearly than any
       of this did -- soft, but the tree, the house and the water are all plainly
       there, and so is the clock in the reference. The pebbles in the reference
       are mostly PALE with subtle shading; only a few are dark. Measured, the
       surviving scene structure had matched all along -- edge p90 6.3-8.1
       against 6.0-7.1, mid-scale rms 10.2-13.3 against 10.4-13.5 -- so the
       quantity was never the problem, and adding contrast on top of it was
       solving the wrong thing.

       SO OBSCURE BY SCRAMBLING, NOT BY BLURRING OR BY PAINTING OVER. `strength`
       and `pebbleShift` are high, so each pebble shows a sharp piece of the
       scene from somewhere it did not come from; the flattening is low
       (`groundFlat` 0.45, `faceFlat` 0.40) and the pattern contrast is gentle
       (`dome` 0.6, `emboss` 0.28). What survives is fragments of real detail in
       the wrong places rather than a smooth wash -- which is what the sheet
       actually does, and it is the only version of this that both shows the
       garden and does not look computed.

       Reducing the blur RADIUS instead was tried and is worse: it makes the
       photograph recognisable while still obviously blurred.

       MEASURED OFF THE OWNER'S OWN SAMPLE PHOTOGRAPHS, which are a better
       reference than the Pallot shot and should be preferred: hatch pitch
       ~24px against a pebble period of ~400px, so the true ratio is about
       17:1, not the 41:1 the Pallot image implied -- that reading was picking
       up a finer sub-texture rather than the hatch lines. The two families sit
       at the same angles, but in MOST patches one runs almost purely (0.05
       relative power against 1.00) and only some cross (0.82). The patches are
       large and the hatch is BOLD -- lines you can count.

       `scale` 1.6 follows from that ratio: at plain `cover` the pebbles came
       out around 50px, which forces the hatch to ~3px, and at 3px it cannot
       draw as bold lines without turning into a chequer. Scaling the pattern
       up lets the hatch sit at 5px where it reads as line work.

       THE HATCH IS FLUTING, NOT LINE WORK, and that is the largest single
       correction in this whole sequence. At native pixels on the owner's own
       sample photographs the ribs are bold and ROUNDED, and they visibly SMEAR
       the scene into streaks across their width -- they are cylindrical
       lenses, the same optics `rib` uses for Reeded, laid at each patch's own
       angle. Drawing dark lines and nudging the sample a fraction of a pixel,
       which is what this did for several rounds, produces a pattern ON the
       scene; fluting produces a pattern MADE OF the scene, and that is the
       difference between a texture overlay and glass. `fluteShade` carries a
       specular CROWN rather than a symmetric sine, because the asymmetry --
       narrow highlight, broad valley -- is what makes a rib read as round.

       The combination the owner kept asking about is therefore: fluted ribs in
       angled patches, the pebble lenses, and the stipple. Three mechanisms, not
       one texture with its strength varied.

       THE PATCHES CAME RIGHT AT `wa`/`wb`, exactly where the selector dump
       said they would. The old weights carried a floor of `1 - bias * 0.85` on
       BOTH families, so at the strongest setting the losing family still held
       about 14% -- and these are DARKENING lines, not a blend of tones, so 14%
       of a dark line is a perfectly visible dark line. Both families drew
       everywhere and the sheet came out as an even allover mesh however
       decisive the selector was. The weights now sum to one, so where the
       selector commits one family is drawn and the other is GONE, and
       crossings survive only in the transition bands between patches -- which
       is where the sample has them. */
    /* THE ZEBRA WAS `fluteShade`, AND IT WAS FOUND BY KNOCKOUT RATHER THAN BY
       READING THE CODE, 2026-08-30. Owner: "currently its opacity is ok but the
       pattern is completely wrong." What the page was actually drawing was
       broad black-and-white diagonal BARS in amorphous patches, nothing like
       the fine ruled hatch the sheet carries. Setting `hatch: 0` changed almost
       nothing; setting `fluteShade: 0` removed the bars completely, which named
       the term in two renders. It was at 1.30. This file already records that
       `fluteShade` went 1.90 -> 0.70 in one round and back up in another, so it
       has been overshooting for a while -- which is the accumulation trap
       `PROGRESS.md` warns about, arriving on the one glass with the worst
       record for it.

       0.25 is where the hatch reads as the reference's fine sectored texture
       rather than as bars. THE BARS WERE ALSO DOING A LARGE SHARE OF THE
       OBSCURING, so `groundFlat`/`faceFlat`/`washMix` come up to put the
       privacy back. That is the honest mechanism and this file already argues
       for it: a lens does not blur what it magnifies, it INTEGRATES it. Do not
       restore privacy by drawing bolder pattern.

       A metric was tried for this and thrown away, which is worth recording:
       mid-scale RMS over the glass half reported the ZEBRA build as carrying
       the most structure, because it cannot tell scene detail from pattern
       drawn on top of it. Same family as the fine-band contrast trap below.
       Judged against Pallot's own Cassini by eye instead.

       THE PLATE UNDERNEATH ALL OF THIS HAS CHANGED TWICE. It was a photograph
       of a sample, then WindowCAD's render, and it is now the CLOCK photograph
       -- see `inc/site-data.php` and `scripts/build-cassini-clock.py`. The oval
       thresholds are PERCENTILES of the plate (`psO[len * ovalSeedLevel]`), so
       they carry across a plate with different statistics without retuning;
       checked rather than assumed each time.

       `faceFlat` AND `groundFlat` MUST NOT BE EQUAL, and for two plates they
       effectively were -- 0.55/0.58, then 0.80/0.84. A lens is only visible
       because its face is flatter than the ground around it, so setting the two
       within a few percent of each other flattens everything equally and the
       shapes stop reading AT ALL. That is most of why this glass has looked
       like amorphous blobs through several rebuilds. 0.96 against 0.62 now.

       WHAT STILL DOES NOT WORK, so the next person does not spend the day I
       spent finding out: the reference's lenses have HARD OUTLINES and this
       model cannot draw one. It expresses a lens only as a difference in how
       the scene is displaced and flattened, never as a boundary. Everything
       available was tried -- `heightBlur` and `ovalEdgeSoft` down, `washMix`
       up to 0.95 (almost no effect at all), the face/ground split above, and
       `rim2`/`rimDark` up, which draws a literal dark line round every region
       and is exactly the topographic-map failure recorded further down this
       file. **The outline needs a new mechanism, not a parameter.** */
    cassini: {
      /* LAID AT COVER, ONCE, NOT TILED. The explicit oval layout below is in
         the flat plate's own coordinates, and a pinned tiled texture has no
         single mapping from canvas to plate to place it through. Cover also
         ends the repeat this file has carried as an accepted cost since the
         clock plate shipped: the tile held about 5.9 x 4.8 lenses and the pane
         holds more than that. `texSize` is stated rather than omitted because
         `button.dataset.size` would otherwise supply the pinned size from
         `inc/site-data.php` and quietly tile it again. */
      kind: 'hatchlens', texSize: 'cover',
      heightBlur: 4, strength: 52, emboss: 0.12,
      hatch: 1.6, hatchPitch: 5.0, hatchAngle: 52,
      hatchEmboss: 0.0, shade: 0.55, faceClear: 0.25,
      stipple: 0.01, stippleFace: 0.3, dome: 0.15,
      hatchPatch: 18, hatchBias: 1.0,
      perPetal: true, petalBands: 4,
      flutePeriod: 4.0, fluteSpread: 2.8, fluteShade: 0.25,
      ribFamA: 145, ribFamB: 35, ribJitter: 12, ribTail: 0.12, ribCurve: 10, ribVary: 0.6, ribWander: 0.15,
      petalLift: 0.55, petalPale: 0.06, petalSharp: 0.18,
      pebbleWash: true, washMix: 0.22, pebbleShift: 24,
      faceBlur: 8, groundBlur: 12, groundFlat: 0.62, faceFlat: 0.96,
      veil: 0.045, groundVeil: 0.12,
      knee: 190, kneeCeil: 251,
      dimple: 0.06,
      lobe: 6, lobeFace: 0.85,
      /* `ovalsFromPlate` is OFF: the layout is given explicitly below rather
         than segmented back out of the plate. The seed and edge levels are
         inert while it is off and are left at their original values so the
         other `hatchlens` glasses are unaffected. */
      ovals: true, ovalsFromPlate: false, ovalSeedLevel: 0.74, ovalEdgeLevel: 0.34,
      /* A HARD LENS EDGE. `petal` interpolates the flattening between ground
         and face, so its shoulder width IS the softness of the rim; the placed
         fallback's 0.22 is most of why these read as blobs rather than lenses. */
      ovalRim: 0.05,
      /* The owner's own 82 ovals, traced and corrected by hand over the clock
         photograph, in that plate's pixel coordinates: [cx, cy, a, b, theta,
         domeAngle]. Source of record is `scripts/cassini-oval-layout.json`,
         built from his markup at `scripts/reference-cassini-owner-ovals.png`.
         Do not hand-edit this array -- regenerate it from the JSON. */
      ovalPlateW: 630, ovalPlateH: 533,
      ovalList: [[574.6,134.5,51.4,39.3,0.3619,-0.4559],[230.9,378.3,39.6,28.0,1.174,2.1087],[433.9,87.2,68.3,39.0,1.0877,-1.4009],[287.6,162.9,74.7,37.0,1.4204,1.4643],[470.6,269.2,61.6,34.8,1.0984,2.1247],[348.6,105.8,37.5,28.5,2.2623,-2.5745],[76.1,439.0,27.6,12.8,1.6578,1.2283],[108.1,374.4,52.7,35.6,0.7941,-0.0954],[16.2,445.7,74.6,25.8,1.2479,2.9839],[106.3,512.3,51.4,23.3,1.4606,-0.9177],[167.5,436.8,57.8,27.6,1.867,2.812],[157.1,130.6,51.9,36.0,2.2128,-2.3503],[251.7,492.8,66.9,57.9,2.5444,-2.5429],[343.0,264.0,54.0,32.4,1.8263,1.3847],[244.3,33.0,64.5,43.2,2.2408,2.2192],[210.1,206.6,57.2,30.0,1.5814,2.1006],[184.0,316.5,36.4,24.9,2.1083,3.0369],[111.7,267.9,59.8,36.5,1.2182,0.4474],[526.5,445.0,59.9,28.9,1.8254,2.1026],[47.9,222.9,30.5,13.7,1.6234,0.7746],[541.8,322.1,36.9,22.7,2.0062,-0.696],[393.2,298.6,22.1,15.8,3.0898,-0.8266],[602.7,393.4,55.1,26.3,0.9487,-3.0916],[84.5,127.5,36.0,22.9,1.3293,-2.5135],[111.8,51.3,42.0,23.1,1.5168,0.7373],[9.6,144.7,52.0,34.9,0.6782,1.8605],[404.8,225.0,29.6,13.8,1.5249,-1.7463],[534.8,41.0,61.8,41.3,2.6323,1.5914],[461.3,376.5,46.4,34.6,1.0644,0.1103],[174.4,-21.2,61.2,29.6,1.7894,0.848],[436.8,442.7,28.1,13.3,1.7093,-2.4073],[269.9,306.6,54.8,25.5,1.4729,-1.2995],[337.4,394.5,37.5,21.9,2.9743,-1.2042],[466.2,511.2,45.3,24.2,1.4277,0.7245],[4.0,2.7,88.4,44.7,1.2411,0.4179],[618.4,260.4,55.0,36.3,2.328,-2.1514],[588.9,485.2,59.3,27.0,2.1971,0.2425],[630.8,64.3,33.6,17.8,1.8397,-2.7284],[287.5,59.8,46.0,34.8,2.9091,-1.9753],[66.4,71.9,88.9,38.2,1.1444,0.4606],[522.5,384.1,53.1,27.8,1.8451,1.3077],[529.2,493.1,63.3,43.2,2.8063,-2.1991],[214.3,131.5,47.3,39.3,3.1153,-1.2871],[582.1,342.4,25.3,18.2,0.1122,-1.3263],[174.0,32.4,59.6,45.5,2.7216,0.9113],[149.6,197.8,53.1,33.0,1.1522,1.7222],[448.3,258.1,36.3,28.1,2.5763,1.1551],[297.7,165.6,36.5,23.5,0.9839,2.1892],[34.1,182.1,46.6,32.5,0.5004,-1.8863],[172.2,486.9,62.2,48.3,2.8568,-1.523],[83.4,261.9,30.7,24.2,2.9472,3.043],[59.4,514.3,41.5,37.2,0.976,0.3363],[509.3,203.0,54.3,35.7,1.1961,1.8229],[163.2,373.4,52.7,26.6,1.793,1.1494],[406.7,400.3,78.8,55.4,2.2978,0.5122],[45.4,395.1,75.7,53.1,2.2891,-2.0924],[147.7,293.7,34.3,25.1,2.2643,1.1714],[472.8,58.6,43.4,23.8,1.4417,-0.7091],[35.2,293.1,22.2,15.8,0.1942,-1.5532],[397.2,187.6,44.5,30.0,0.7306,-0.334],[281.0,514.8,42.6,36.4,2.8652,-2.7979],[375.9,308.7,44.9,35.4,2.3608,0.6176],[610.5,35.8,69.3,45.7,2.3126,2.3865],[533.5,15.8,29.5,21.3,2.1887,3.0293],[407.6,508.7,33.0,25.8,2.1053,-2.6973],[623.3,309.1,53.1,20.7,1.4615,1.1396],[244.8,257.5,54.4,29.1,1.9179,1.3365],[217.8,334.6,25.4,18.9,3.0938,-0.5635],[285.4,245.9,40.7,17.7,1.6771,3.0591],[518.3,135.0,51.0,35.6,2.2105,-1.9334],[570.1,215.5,60.3,32.2,1.6321,0.5141],[376.4,150.1,46.5,30.6,0.7997,0.584],[442.5,2.8,17.2,11.1,1.7777,-2.2595],[80.8,4.3,12.9,11.5,0.5236,1.6396],[621.7,515.2,28.6,14.3,2.0106,1.3915],[382.0,0.6,42.2,15.0,0.162,2.1234],[437.6,127.8,37.9,23.9,1.1694,1.9676],[18.1,301.6,44.9,34.9,2.3588,3.0205],[508.5,298.5,34.5,28.1,2.4585,-2.4032],[287.5,371.8,51.8,34.2,1.2151,-2.7511],[631.5,364.6,34.9,15.9,1.4262,2.5991],[356.4,461.9,94.8,46.1,1.2219,2.0203]],
      ovalFitBlur: 4, ovalFitDensity: 30000, ovalEdgeSoft: 2, ovalFitMin: 8,
      ovalCover: 0.28, ovalMajor: 0.122, ovalAspect: 2.16,
      overlapBand: 2, bandKind: true, overlapAmt: 0.15, overlapTurn: 55,
      sectors: 12, glint: 0.12, glintLen: 2.5, rim2: 7, rimDark: 0.30,
    },
    /* Florielle: same construction, finer hatch, and the dimples displace
       harder so window frames dissolve rather than being outlined. */
    florielle: {
      kind: 'hatchlens', heightBlur: 6, strength: 20, emboss: 0.38,
      hatch: 2.2, hatchEmboss: 0.5, petalLift: 0.5, faceBlur: 7, veil: 0.07,
    },

    /* ---- emboss: the motif is the subject, scene legible between --------
       Every one of these had its relief cut and its refraction raised: the
       audit's repeated finding was that the pattern was being PRINTED over a
       sharp photograph instead of bending it. */

    /* Mayflower: ~40 hairline radial ridges per flower, not a dozen fat lobes.
       `scale` shrinks the motif so the flower count matches the reference. */
    /* `scale` is a fraction of the PLATE's width, so it had to be recomputed
       when the plate was re-cut to remove its mirrored tail on 2026-08-29:
       0.42 x 587/900 = 0.274 holds the motif at exactly the size it rendered
       before. Change this whenever that plate's width changes. */
    mayflower: { kind: 'emboss', heightBlur: 3, strength: 26, emboss: 0.5, scale: 0.274, veil: 0.12 },
    chantilly: { kind: 'emboss', heightBlur: 4, strength: 7, emboss: 0.72, veil: 0.03 },
    /* Oak: felt in the shredding, not seen as outlines -- fine anisotropic
       streak, relief contrast cut hard. */
    oak: { kind: 'emboss', heightBlur: 6, strength: 8, emboss: 0.62, veil: 0.03 },
    /* Autumn is Oak's family, not Minster's -- owner, and the source bears it
       out: its fine-detail to broad-relief ratio is 2.05 against Oak's 2.94,
       where Minster sits at 0.84. It is a DRAWN plate. Bold embossed leaves
       with fine radial striations inside each one, so the relief leads and the
       scene behind stays largely where it is. It had been given Minster's
       wobble-led settings -- strength 22 against a relief of 0.4 -- which is
       exactly the effect the owner recognised. Now inverted to match Oak:
       relief up, displacement right down. Bolder than Oak because the plate
       is bolder, and no `scale`, because its motifs really are the larger. */
    autumn: { kind: 'emboss', heightBlur: 5, strength: 9, emboss: 0.68, veil: 0.04 },
    /* Sycamore: the fine engraved fan. Half Autumn's scale, gentler carry. */
    sycamore: { kind: 'emboss', heightBlur: 4, strength: 8, emboss: 0.6, veil: 0.03 },
    /* Tribal: the lattice is the only sharp thing; everything behind it is
       scattered to colour blobs. */
    tribal: { kind: 'emboss', heightBlur: 5, strength: 20, emboss: 0.55, softBlur: 5, veil: 0.16 },

    /* ---- dapple: irregular rolled relief, sharp but wandering ----------- */
    /* Minster and Arctic collided badly, so they are separated at the
       mechanism: Minster is a broad soft cathedral roll with low relief;
       Arctic is small hammered facets with hard bright rims.

       RETUNED 2026-08-29 against a photograph of the real sheet supplied by
       the owner: "minster is too clean. irl it has a bit of a texture similar
       to arctic", then "the 'blobs' are a bit more defined irl".

       `heightBlur: 13` WAS THE FAULT. The plate carries a fine granular etch
       under its broad rolls, and a blur of 13 destroyed all of it BEFORE the
       relief was derived, leaving a smooth oil-slick with no surface at all.
       Measured as fine-scale energy against the clear half of the same pane,
       the old build scored 0.63x -- BELOW one, meaning it was smoothing the
       scene rather than adding any texture to it. Arctic scores 0.90x.

       DO NOT DEFINE THE BLOBS WITH `emboss`. That was tried at 1.0 and 1.2 and
       the owner rejected it: "youve made it too defined and added too much
       white... where it's actually over an object, it doesnt show as white as
       yours." The reason is structural rather than a matter of degree. The
       emboss term is ASYMMETRIC -- `v += eV > 0 ? (255 - v) * eV : v * eV *
       shadeAmp` -- so its positive lobe adds a fraction of the REMAINING
       HEADROOM TO WHITE and therefore drives toward 255 regardless of what is
       behind the glass. At emboss 1.2 the pane lifted +25.9 mean against the
       clear half and clipped 1.92% of pixels to pure white. `knee` stops the
       clipping but not the whitening.

       THE CREASES IN THE REFERENCE ARE THE SHADOW SIDE, so they come from
       `shade`, which defaults to 0.35 because a symmetric emboss once printed
       black strokes over foliage. Raising it to 0.75 and LOWERING emboss to
       0.44 gives more blob definition than any of the bright-side attempts
       (14.60 blob-band against the old 13.48) while lifting the pane only
       +4.8, which is LESS than the old build's +7.4. Checked on the foliage
       specifically: no decal, the darkening follows the blob shapes.

       IT KEEPS `texSize: 'cover'` AND THE 450px DATA PIN MUST NOT BE RESTORED.
       That was proposed on the strength of the Stippolyte fix and it is wrong
       here: with the pin, the non-periodic tiler leaves a hard seam, column
       step spiking to 3.76-4.40x the mean at x=318 against a 324px tile width.
       Stippolyte measures 1.28x with its pin, which is why that one was safe.
       Minster's plate seams and Stippolyte's does not. */
    minster: { texSize: 'cover', kind: 'dapple', heightBlur: 8, strength: 26, emboss: 0.44, shade: 0.75, veil: 0.04 },
    arctic: { kind: 'dapple', heightBlur: 2, strength: 16, emboss: 0.6, veil: 0.1 },
    /* Contora WAS here and is now in the frost family below, on the owner's
       instruction of 2026-08-29. Left as a signpost because the dapple block
       is where anyone would look for it. */
    /* Everglade: deep 70s swirl, the largest drag in the dapple family. */
    everglade: { kind: 'dapple', heightBlur: 8, strength: 34, emboss: 0.45, veil: 0.14 },
    /* Taffeta: broad silk folds, glossy, gentle. */
    taffeta: { kind: 'dapple', heightBlur: 12, strength: 24, emboss: 0.34, veil: 0.06 },
    /* Warwick: privacy 1. The teapot stays fully legible through the real
       thing; only faint blown streaks disturb it. */
    warwick: { kind: 'dapple', heightBlur: 14, strength: 6, emboss: 0.14, veil: 0.01 },

    /* ---- frost: the only family that genuinely diffuses ----------------- */
    /* Stippolyte: dense fine stipple. Granular, not smooth -- the grain is
       what separates it from Satin.

       IT KEEPS THE DATA'S 380px PIN AND MUST NOT BE MOVED TO `cover`. The
       blanket move of the four pinned textures to `cover` (see the `texSize`
       comment in `renderGlass`) rested on "a material's scale now comes from
       its own geometry (`period`, `cell`, `scale`)". That is true of Reeded,
       which has `period`. It is FALSE here: `frost` has no geometry term at
       all -- `blur` and `grain` are both in output pixels -- so this pattern's
       only scale is the size its plate is laid at. The plate was 900px wide;
       the pin lays it at 380 (0.42x) and `cover` on the stage lays it at
       about 1.14x, so `cover` rendered the stipple roughly 2.7x too coarse.
       THE PIN IS NOW 271, NOT 380, and the two are the same rendered scale:
       the plate was re-cut to 643px on 2026-08-29 to remove a mirrored tail
       baked into the photograph, and 380 x 643/900 = 271. The pin is in image
       pixels, so it must be rescaled with the plate or this fix silently
       reverts.
       Owner, 2026-08-29: "stippolyte is finer irl. the scale of the live one
       is correct, but the texture of the test is good." The page's own copy
       says "without a large pattern" and the CSS layer underneath was already
       pinned at 380, so the canvas was the only thing disagreeing.

       Tiling is safe here. The pin was removed to kill tile seams, but that
       measurement found Cassini at a 52.9 row-step against 6-8 for every other
       glass -- Stippolyte among them. The non-seamless path is the
       non-periodic tiler, whose crop fraction cancels (tw/srcW = pin/naturalW),
       so it reproduces the CSS pin's scale exactly while varying content per
       tile. Do not add `seamless: true`: there is no purpose-built tile asset
       for this plate, only Cassini and Reeded have one. */
    stippolyte: { kind: 'frost', blur: 8, grain: 26, emboss: 0.42, veil: 0.14 },
    /* Pelerine: feather filaments over a diffusing ground; ridges resample
       far enough to take colour from elsewhere. */
    pelerine: { kind: 'frost', blur: 5, grain: 12, strength: 14, heightBlur: 4, emboss: 0.4, veil: 0.1 },
    /* Contora: a tight vertical worm field. MOVED HERE FROM `dapple` on the
       owner's instruction, 2026-08-29: "contora needs work now. it's similar
       to stippolyte irl. its currently showing a bit of a mister effect but
       almost there."

       THE FAMILY WAS THE FAULT, NOT THE NUMBERS. `frost` is the only kind
       that samples a pre-blurred copy of the scene -- `src = mat.kind ===
       'frost' ? soft : scene` in the sampling loop. Every other kind displaces
       the SHARP scene, so the pattern MOVES detail without ever destroying it.
       Measured on the stage against the clear half of the same pane, the old
       dapple build passed 58.9% of scene detail while Stippolyte passed 34.4%
       -- and both are sold as privacy 4. That is the "printed over a sharp
       photograph rather than bending it" fault this file records for the
       emboss/dapple families, and it is structural.

       BLUR IS NOT THE FIX AND MAKES THE REPORTED FAULT WORSE. Frost variants
       at blur 4/5/7 with the old numbers reached only 56.6/53.4/45.3% and read
       mistier, because blur greys the scene without giving the pattern
       anything to do. What obscures is `grain` -- random per-pixel scatter,
       which destroys detail rather than moving it -- plus enough `emboss` that
       the texture carries the pane instead of floating over it, with `veil`
       taken DOWN to 0.04 so nothing is whitened for free. That lands at 37.7%
       detail through against Stippolyte's 34.4%, and LESS milky than either
       the old build or Stippolyte.

       Milkiness is not the fault; milkiness WITHOUT structure is. Stippolyte
       measures the milkiest thing on the stage (+20.6 against this one's
       +11.0) and reads as glass, because its texture is strong enough to
       carry it. Do not chase the veil number on its own.

       No `texSize` and no data pin: this plate has none, so it lays at cover,
       which puts its worms at about native size and matches the reference. */
    contora: { kind: 'frost', blur: 5, heightBlur: 2, strength: 24, emboss: 0.60, grain: 28, veil: 0.04 },
    /* Cotswold: fine IRREGULAR bark striation, vertically biased but broken
       and wandering. MOVED HERE FROM `rib` on the owner's instruction,
       2026-08-29: "irl its a bit irregular (live 'pattern' is correct), on
       test it shows a bit like reeded."

       `rib` IMPOSES A REGULAR LATTICE AND THIS PLATE IS NOT REGULAR. The old
       entry ran `period: 8`, so a machined comb was synthesised over an
       irregular photograph and the pane came out sliced into full-height
       strips -- Reeded's signature, which is the family Cotswold was sharing.
       Measured on the plates, Cotswold's horizontal/vertical anisotropy is
       2.74 against Reeded's 4.71: vertically biased, but nothing like a comb.
       The owner's note that the LIVE pattern is correct is the tell -- live
       multiplies the plate and therefore keeps the irregularity the renderer
       was overwriting.

       Measured as spectral peakiness across a row (a machined comb spikes into
       one frequency, irregular striation spreads), the old build scored 4.1
       and this one scores 2.1, level with Contora.

       `emboss` and `dapple` were both tried and both fail: they remove the
       comb but leave the scene MORE legible, 71.8% of detail through, because
       neither samples a diffused scene. Only `frost` does. Same structural
       finding as Contora.

       IT IS A PRIVACY 5 AND IT WAS THE MOST TRANSPARENT GLASS OF THE THREE
       WORKED ON THIS DAY -- 61.7% of scene detail through, against 34.4% for
       Stippolyte and 37.7% for Contora, both privacy 4. It should obscure more
       than they do, not 27 points less. This lands at 37.8%. A heavier variant
       at 34.7% was rendered and the owner chose this one. */
    cotswold: { kind: 'frost', blur: 8, heightBlur: 2, strength: 26, emboss: 0.55, grain: 32, veil: 0.05 },

    satin: { kind: 'css' },
  };;

  let renderToken = 0;
  let glassCanvas = null;
  /* Handles for the parallax repaint: the sampling pass and the buffer it
     writes into, kept from the last full render. */
  let glassRepaint = null;
  let glassOut = null;

  const glassImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

  const drawCover = (ctx, img, w, h, mode) => {
    if (mode === 'contain') {
      ctx.fillStyle = '#cddadb';
      ctx.fillRect(0, 0, w, h);
      const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2,
        img.naturalWidth * s, img.naturalHeight * s);
      return;
    }
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2,
      img.naturalWidth * s, img.naturalHeight * s);
  };

  const layTexture = (ctx, img, w, h, size, scale, seamless) => {
    const pin = /^([0-9.]+)px/.exec(size || '');
    if (!pin) {
      if (scale && scale !== 1) {
        /* Motif scale, per glass. Mayflower's flower had to shrink to about a
           third before its count matched the reference; a cover-laid texture
           has no other way to change its motif size. Tiled through the same
           non-periodic path so shrinking cannot introduce a visible repeat. */
        layTexture(ctx, img, w, h, `${Math.round(w * scale)}px auto`, 1, seamless);
        return;
      }
      drawCover(ctx, img, w, h, 'cover');
      return;
    }
    if (seamless) {
      /* A GENUINELY SEAMLESS SOURCE GETS AN HONEST REPEAT. The roaming and
         mirroring below exist to HIDE a repeat in a source that does not tile;
         run against a tile that does, they defeat the point twice over --
         roaming draws a different sub-region per tile, so the edges no longer
         match, and mirroring an organic pattern goes kaleidoscopic, which is
         the trap `build-reeded-texture.py` warns about in terms. So this path
         simply lays the tile edge to edge and the pattern continues across the
         pane exactly as the real sheet does. */
      const tw2 = Math.max(1, Math.round(parseFloat(pin[1])));
      const th2 = /100%$/.test(size)
        ? h
        : Math.max(1, Math.round(img.naturalHeight * tw2 / img.naturalWidth));
      for (let cx = 0; cx < w + tw2; cx += tw2) {
        for (let cy = 0; cy < h + th2; cy += th2) {
          ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, cx, cy, tw2, th2);
        }
      }
      return;
    }

    /* NON-PERIODIC TILING. Mirror-bricking kept the sheet seamless but every
       tile still carried IDENTICAL content, so the eye finds the repeat -- the
       giveaway that this is a small texture copied across a window rather than
       one continuous sheet. Each tile now draws a DIFFERENT sub-region of the
       source photograph at the SAME scale: the crop window is a fixed fraction
       of the source, so only its offset varies. Pattern character and period
       survive; no two tiles are the same. Mirroring stays on alternate columns
       and rows so the joins do not step. */
    const frac = 0.72;
    const srcW = img.naturalWidth * frac;
    const srcH = img.naturalHeight * frac;
    const tw = Math.max(1, Math.round(parseFloat(pin[1]) * frac));
    const th = /100%$/.test(size) ? h : Math.max(1, Math.round(srcH * tw / srcW));
    const roam = (n) => {
      const v = Math.sin(n * 91.7) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let cx = 0, rx = 0; cx < w + tw; cx += tw, rx += 1) {
      const drop = ((rx % 3) - 1) * (th / 3);
      for (let cy = -th + drop, ry = 0; cy < h + th; cy += th, ry += 1) {
        const sx0 = roam(rx * 7.3 + ry * 3.1) * (img.naturalWidth - srcW);
        const sy0 = roam(rx * 2.9 + ry * 11.7 + 5) * (img.naturalHeight - srcH);
        ctx.save();
        ctx.translate(rx % 2 ? cx + tw : cx, ry % 2 ? cy + th : cy);
        ctx.scale(rx % 2 ? -1 : 1, ry % 2 ? -1 : 1);
        ctx.drawImage(img, sx0, sy0, srcW, srcH, 0, 0, tw, th);
        ctx.restore();
      }
    }
  };

  const lumaOf = (ctx, w, h) => {
    const src = ctx.getImageData(0, 0, w, h).data;
    const out = new Float32Array(w * h);
    for (let i = 0, j = 0; i < out.length; i += 1, j += 4) {
      out[i] = src[j] * 0.299 + src[j + 1] * 0.587 + src[j + 2] * 0.114;
    }
    return out;
  };

  const boxBlurField = (field, w, h, r) => {
    const tmp = new Float32Array(field.length);
    const span = r * 2 + 1;
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      let acc = 0;
      for (let k = -r; k <= r; k += 1) acc += field[row + Math.min(w - 1, Math.max(0, k))];
      for (let x = 0; x < w; x += 1) {
        tmp[row + x] = acc / span;
        acc += field[row + Math.min(w - 1, x + r + 1)] - field[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x += 1) {
      let acc = 0;
      for (let k = -r; k <= r; k += 1) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
      for (let y = 0; y < h; y += 1) {
        field[y * w + x] = acc / span;
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  };

  const renderGlass = async () => {
    if (!glassLayer) return;
    const button = buttons.find((o) => o.classList.contains('is-active')) || buttons[0];
    const key = button?.dataset.key || '';
    const baseMat = GLASS_MATERIALS[key];
    const textureUrl = /url\("?([^")]+)"?\)/.exec(button?.dataset.texture || '');

    if (!baseMat || baseMat.kind === 'css' || !textureUrl) {
      stage.dataset.glassRender = 'css';
      return;
    }

    const token = renderToken += 1;
    const background = stage.dataset.activeBackground === 'cat' ? 'cat' : 'house';

    /* A `close` block on a material overrides it for the near scene, and that is
       physics rather than a preference: a flute is a cylindrical lens, so how
       much of the scene it gathers and repeats depends on how far away the scene
       is. The far view gets the full shredding; something at the glass is imaged
       with less magnification and stays more legible. Satin does the same thing
       through CSS because it never reaches this renderer. Owner, 2026-08-29:
       "the physics for the reeded on house is good but as legend is closer its
       too diffuse. irl you'd see him a bit clearer, ie not as broken up." */
    const mat = background === 'cat' && baseMat.close
      ? { ...baseMat, ...baseMat.close }
      : baseMat;
    const sceneUrl = background === 'cat' ? stage.dataset.catImage : stage.dataset.houseImage;
    if (!sceneUrl) {
      stage.dataset.glassRender = 'css';
      return;
    }

    try {
      const rect = stage.querySelector('.fg-obscure-stage__viewport')?.getBoundingClientRect();
      const w = Math.max(320, Math.min(900, Math.round(rect?.width || 900)));
      const h = Math.max(240, Math.min(675, Math.round(rect?.height || 675)));
      const [sceneImg, texImg] = await Promise.all([glassImage(sceneUrl), glassImage(textureUrl[1])]);
      if (token !== renderToken) return;

      const make = () => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c.getContext('2d', { willReadFrequently: true });
      };

      const sceneCtx = make();
      /* COVER, NOT CONTAIN, FOR BOTH SCENES. `contain` was letterboxing the
         Legend photograph: it is 1400x1050, the pane is 4:3, and the two agree
         only to within rounding, so whichever way the last pixel fell left a
         flat bar down one edge -- measured 4px on the right. The photograph
         does not need extending and nothing is lost by filling, because at a
         matching ratio `cover` crops those same few pixels instead of leaving
         a gap. */
      drawCover(sceneCtx, sceneImg, w, h, 'cover');
      const scene = sceneCtx.getImageData(0, 0, w, h).data;

      /* Only frost gets a diffused copy. Everything else samples sharp. */
      /* A locally averaged copy. A lens face averages what it magnifies down
         to nearly one tone -- in the clock photograph each Cassini petal is a
         flat wash, not a legible little picture -- and that averaging is what
         actually obscures. The hatched GROUND between the petals stays sharp
         and is combed instead. Getting these the wrong way round is what left
         the scene readable through a privacy 5 glass. */
      let flat = null;
      if (mat.kind === 'hatchlens') {
        const flatCtx = make();
        flatCtx.filter = `blur(${mat.faceBlur || 9}px)`;
        flatCtx.drawImage(sceneCtx.canvas, 0, 0);
        flat = flatCtx.getImageData(0, 0, w, h).data;
      }

      /* A SECOND, MUCH COARSER WASH, FOR THE GROUND -- and the fact that the
         ground needs the coarser one is the correction. Measured on the clock
         photograph, the hatched ground varies at broad scale by an rms of only
         6.7-12.9 while the pebble faces vary by 18.6; ours had 19.3 on both.
         A dense screen scatters over a wide angle, so it transmits nearly
         uniform light and the scene barely survives it; a pebble is a lens and
         carries a wash of what is actually behind it. This renderer had that
         the wrong way round -- faces flattened hardest and the ground carried
         the scene -- which is what read as an overall blur with soft blobs in
         it rather than as glass. */
      let flatGround = null;
      if (mat.groundBlur) {
        const gCtx = make();
        gCtx.filter = `blur(${mat.groundBlur}px)`;
        gCtx.drawImage(sceneCtx.canvas, 0, 0);
        flatGround = gCtx.getImageData(0, 0, w, h).data;
      }

      let scatter = null;
      if (mat.softBlur) {
        const scCtx = make();
        scCtx.filter = `blur(${mat.softBlur}px)`;
        scCtx.drawImage(sceneCtx.canvas, 0, 0);
        scatter = scCtx.getImageData(0, 0, w, h).data;
      }

      let soft = null;
      if (mat.kind === 'frost') {
        const softCtx = make();
        softCtx.filter = `blur(${mat.blur}px)`;
        softCtx.drawImage(sceneCtx.canvas, 0, 0);
        soft = softCtx.getImageData(0, 0, w, h).data;
      }

      const texCtx = make();
      texCtx.fillStyle = '#808080';
      texCtx.fillRect(0, 0, w, h);
      /* `texSize` lets a material override the data's CSS pin. Four textures
         carry a pin for the CSS stage -- and a pin means tiling, which means
         tile edges. Measured over a flat field, Cassini's tile boundary showed
         as a 52.9 row-step against 6-8 for every other glass: a visible seam
         across the sheet. None of the four needs the pin here, because a
         material's scale now comes from its own geometry (`period`, `cell`,
         `scale`) rather than from the texture's CSS size, so they lay at
         `cover` and tile exactly once. No tiling, no seam, nothing to hide. */
      layTexture(texCtx, texImg, w, h, mat.texSize || button.dataset.size || 'cover',
        mat.scale, mat.seamless);
      /* HOISTED TO THE TOP OF THE FUNCTION AND IT STAYS THERE. This is the
         FOURTH declaration in `renderGlass` to be left below the code that
         uses it, and each one costs a full parameter sweep to notice, because
         the resulting exception falls back to the CSS layer in silence and
         every screenshot comes back identical. Anything used by more than one
         stage belongs up here, before any of them. */
      const hash = (a, b) => {
        const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
        return n - Math.floor(n);
      };

      const T = lumaOf(texCtx, w, h);

      /* Flat-field: several sources are lit from one side, and any
         threshold or gradient on the raw photograph inherits that as a
         phantom tilt across the pane. */
      const broad = Float32Array.from(T);
      boxBlurField(broad, w, h, 26);
      /* Kept BEFORE the high-pass, because the petal mask needs it. This pass
         subtracts a 26px-radius blur, and Cassini's pebbles run to about
         100px, so the blur partly tracks the pebbles themselves and takes
         their brightness out along with the lighting. Thresholding the
         high-passed field therefore selected the residual left at the
         BOUNDARIES -- a connected network of ribbons -- rather than the
         pebbles, which is what put a lattice on the pane instead of stones.
         Dumping the mask out of the renderer was the only way to see it: on
         the plate, and in a standalone reimplementation of the same maths,
         it came out as clean discrete ovals every time. */
      const baseLuma = Float32Array.from(T);
      for (let i = 0; i < T.length; i += 1) T[i] = T[i] - broad[i] + 128;

      /* The relief that steers refraction, smoothed in float so 8-bit
         steps cannot draw contour rings. */
      const H = Float32Array.from(T);
      const hb = Math.max(1, Math.round(mat.heightBlur || 4));
      boxBlurField(H, w, h, hb);
      boxBlurField(H, w, h, hb);

      let gNorm = 1;
      if (mat.strength) {
        const mags = [];
        for (let k = 0; k < 4096; k += 1) {
          const px = (997 * k) % (w * h);
          const x = px % w;
          const y = (px - x) / w;
          if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
          mags.push(Math.hypot(H[px + 2] - H[px - 2], H[px + 2 * w] - H[px - 2 * w]));
        }
        mags.sort((a, b) => a - b);
        gNorm = Math.max(mags[Math.floor(mags.length * 0.99)] || 1, 1e-3);
      }

      /* The emboss layer: the texture's own high-frequency structure, the
         thing the CSS multiply got right and the soft renderer lost. */
      const detail = new Float32Array(T.length);
      for (let i = 0; i < T.length; i += 1) detail[i] = T[i] - H[i];
      const dSample = [];
      for (let k = 0; k < 4096; k += 1) dSample.push(Math.abs(detail[(1499 * k) % detail.length]));
      dSample.sort((a, b) => a - b);
      const dNorm = Math.max(dSample[Math.floor(dSample.length * 0.92)] || 1, 1e-3);

      /* Local line orientation of the fine texture, via a structure tensor.
         Cassini's hatch runs at a different angle in every patch, and the
         source photograph already carries that -- so the angle is measured
         from the texture rather than invented, and the patchwork comes out
         for free. Blurred tensor components, so the angle varies slowly
         across a patch instead of flickering per pixel. */
      let hatchPX = null;
      let hatchPY = null;
      let hatchSel = null;
      let dome = null;
      let petal = null;
      let petalGX = null;
      let ovalDepth = null;
      let ovalDome = null;
      let petalGY = null;
      /* Hoisted: the per-petal segmentation further down needs these, and they
         were block-scoped to the branch that fills them. Third time a
         declaration in this function has been left below or inside the scope
         of its use -- and because a render exception falls back to CSS in
         silence, that costs a whole sweep to notice. */
      let jxx = null;
      let jyy = null;
      let jxy = null;
      if (mat.kind === 'hatchlens') {
        jxx = new Float32Array(T.length);
        jyy = new Float32Array(T.length);
        jxy = new Float32Array(T.length);
        for (let y = 1; y < h - 1; y += 1) {
          for (let x = 1; x < w - 1; x += 1) {
            const i = y * w + x;
            const dx = detail[i + 1] - detail[i - 1];
            const dy = detail[i + w] - detail[i - w];
            jxx[i] = dx * dx;
            jyy[i] = dy * dy;
            jxy[i] = dx * dy;
          }
        }
        boxBlurField(jxx, w, h, 7);
        boxBlurField(jyy, w, h, 7);
        boxBlurField(jxy, w, h, 7);
        hatchPX = new Float32Array(T.length);
        hatchPY = new Float32Array(T.length);
        hatchSel = new Float32Array(T.length);
        for (let i = 0; i < T.length; i += 1) {
          const x = i % w;
          const y = (i / w) | 0;
          /* Dominant gradient direction; the LINES run perpendicular to it,
             and light combs perpendicular to the lines -- i.e. back along
             the gradient. */
          const theta = 0.5 * Math.atan2(2 * jxy[i], jxx[i] - jyy[i] + 1e-6);
          hatchPX[i] = Math.cos(theta);
          hatchPY[i] = Math.sin(theta);
          /* FROM THE BROAD RELIEF, NOT THE FINE DETAIL. Which hatch family a
             patch runs was taken from the orientation of the plate's fine
             texture, which has no large-scale structure at all -- blur it to a
             patch's width and it collapses to a constant, both families weigh
             the same everywhere, and the sheet renders as one uniform diamond
             mesh. Re-normalising that only amplified noise. On the real sheet
             the direction follows the FACET layout, and that lives in the broad
             relief, which varies exactly at the scale wanted. */
          const bx = H[i + (x < w - 2 ? 2 : 0)] - H[i - (x > 1 ? 2 : 0)];
          const by = H[i + (y < h - 2 ? 2 * w : 0)] - H[i - (y > 1 ? 2 * w : 0)];
          const bl = Math.hypot(bx, by) + 1e-6;
          hatchSel[i] = 0.5 - (bx / bl) * (by / bl);
        }
        /* WHICH FAMILY WINS HAS TO VARY SLOWLY. Taken per pixel the selection
           flips on small-scale noise in the orientation field, and with a
           steep pick that draws hard triangular wedges -- the sheet came out
           as a geometric herringbone. In the reference the direction holds
           over a whole patch and changes at the pebbles, so the field is
           blurred to roughly a pebble's width before it is used. */
        /* THE PATCHES ARE LARGE AND DECISIVE ON THE REAL SHEET. Measured on
           the owner's own sample photographs, most patches run ONE way almost
           purely -- the second family sits at 0.05 relative power against the
           first's 1.00 -- and only some cross (0.82). They are also big: a
           hatch pitch of ~24px against a pebble period of ~400px, so a patch
           holds many lines. A small blur radius here made the patches mushy
           and roughly a pebble across, which is why the sheet read as an even
           mesh rather than as the diamond lattice the sample shows. */
        boxBlurField(hatchSel, w, h, mat.hatchPatch || 22);
        /* RE-NORMALISED, because blurring a 0..1 field collapses it towards
           its mean: at the large radius the sample's patch size calls for, the
           selector came out flat at ~0.5, both families weighed equally, and
           the whole sheet rendered as one uniform diamond mesh instead of
           patches of parallel lines. Stretching it back across its own
           percentiles restores the swing without restoring the small-scale
           noise the blur removed. */
        {
          const ss = [];
          for (let k = 0; k < 4096; k += 1) ss.push(hatchSel[(2003 * k) % hatchSel.length]);
          ss.sort((a, b) => a - b);
          const sLo = ss[Math.floor(ss.length * 0.12)];
          const sHi = ss[Math.floor(ss.length * 0.88)];
          const sSpan = Math.max(sHi - sLo, 1e-4);
          for (let i = 0; i < hatchSel.length; i += 1) {
            const v = (hatchSel[i] - sLo) / sSpan;
            hatchSel[i] = v < 0 ? 0 : v > 1 ? 1 : v;
          }
        }

        /* THE PEBBLES ARE DOMES, AND THE PLATE ALREADY KNOWS IT. Every pebble
           in the reference is dark along one edge and bright along the other,
           because it is a lens with a curved face -- that shading is most of
           what makes them read as glass rather than as flat cut-outs. The
           source photograph carries it, so it is transferred directly rather
           than modelled: the plate's own luma with the lighting taken out.
           Averaging the pebble to a flat wash, which is what fixed the
           blurriness, had thrown exactly this away. */
        dome = Float32Array.from(baseLuma);
        const domeLo = Float32Array.from(baseLuma);
        boxBlurField(domeLo, w, h, 26);
        const dSamp = [];
        for (let k = 0; k < 4096; k += 1) {
          const j = (2003 * k) % dome.length;
          dSamp.push(Math.abs(dome[j] - domeLo[j]));
        }
        dSamp.sort((a, b) => a - b);
        const dScale = Math.max(dSamp[Math.floor(dSamp.length * 0.9)] || 1, 1e-3);
        for (let i = 0; i < dome.length; i += 1) {
          const v = (dome[i] - domeLo[i]) / dScale;
          dome[i] = v < -1 ? -1 : v > 1 ? 1 : v;
        }
        /* The petal mask: smooth bright regions are the lens faces, and
           they carry no hatch. Percentile bounds so exposure cannot move
           the split. */
        const sm = Float32Array.from(mat.hatchPitch ? baseLuma : T);
        boxBlurField(sm, w, h, 4);
        const ps = [];
        for (let k = 0; k < 4096; k += 1) ps.push(sm[(2003 * k) % sm.length]);
        ps.sort((a, b) => a - b);
        /* A WIDE band here makes the mask a gradient, and a gradient used as
           a paleness mask airbrushes: the petals came out as fog blobs rather
           than as pebbles with an edge. The reference pebbles are tight-edged
           with flat interiors, so the band is narrow and then smoothstepped --
           soft enough not to alias, hard enough to read as a shape. */
        const band = mat.petalSharp || 0.28;
        const mid = mat.petalSharp ? 0.5 + band * 0.5 : 0.64;
        const lo = ps[Math.floor(ps.length * (mid - band * 0.5))];
        const hi = ps[Math.floor(ps.length * Math.min(0.995, mid + band * 0.5))];
        petal = new Float32Array(T.length);
        for (let i = 0; i < T.length; i += 1) {
          let v = (sm[i] - lo) / Math.max(hi - lo, 1e-3);
          v = v < 0 ? 0 : v > 1 ? 1 : v;
          petal[i] = mat.hatchPitch ? v * v * (3 - 2 * v) : v;
        }

        /* THE LENSES ARE INDIVIDUAL OVALS PLACED ON THE PATTERN, not regions
           carved out of a height field. Banding the plate's relief gives
           amorphous blobs that merge into one another; the real sheet carries
           DISCRETE ovals, similar in shape, varying in size and bearing, lying
           over the fluted ground and over each other.

           Measured off the owner's sample: major axis 12.2% of the pane width,
           aspect 2.16:1, covering 28% of the sheet, orientations well spread.
           Placed on a jittered grid so the spacing is even without being
           regular, and the depth count -- how many ovals cover a pixel -- is
           what distinguishes ground from lens from overlap. */
        if (mat.ovals) {
          /* THE OVALS ARE FITTED TO THE PLATE, WHICH IS THE REAL PATTERN.
             Scattering them on a jittered grid gave the right STATISTICS --
             size, aspect and coverage all measured off the owner's sample --
             but not Cassini's actual arrangement, and the arrangement is the
             thing being sold. The source photograph already carries the true
             layout, so each of its lens blobs is segmented and an ellipse
             fitted to it: centroid, second moments, and from those the two
             axes and the bearing. The pattern is then the real one, at the
             real spacing, with the real spread of sizes -- which no random
             placement reproduces.

             The grid remains as the fallback for a plate that segments into
             too few blobs to be believable. */
          /* THE LENSES ARE THE PLATE'S OWN SHAPES, TRACED, NOT ELLIPSES
             FITTED TO THEM. An ellipse fit reproduces each lens's position,
             size and bearing but not its outline, so the sheet was an
             interpretation of Cassini rather than Cassini. The plate
             photograph is the real glass, so its regions are used directly.

             Touching lenses have to be separated or a plain threshold merges
             them into one blob -- which is what banding this field did
             originally. So: take the bright CORES as seeds, label them, then
             grow every label outward at the same rate by multi-source
             breadth-first search, constrained to the lens mask. Where two
             fronts meet they stop, which is the watershed line between two
             lenses, and every label keeps the real outline of its own lens. */
          let fitN = 0;
          let labels = null;
          let labAx = null;
          let labAy = null;
          /* AN EXPLICIT OVAL LAYOUT, WHICH IS THE ONLY THING THAT ACTUALLY
             HELD THE SHAPES. Added 2026-08-30 after the owner's verdict on the
             traced plate: "that's still amorphous blobs".

             He was right, and the reason is structural rather than a setting.
             Encoding the layout as BRIGHTNESS in the plate and letting
             `ovalsFromPlate` segment it back out cannot preserve it: the
             watershed partitions space, so it merges every overlapping pair
             (65 of 82 survived), and then the optics smooth what is left. The
             layout never reached the render at all. Four detectors had already
             failed to find these lenses in the photograph for the same reason
             a plate cannot carry them -- a Cassini lens is a tonal form, not a
             hard edge.

             So the geometry is passed in directly. `mat.ovalList` is the 82
             ovals the owner traced by hand, in the flat plate's own pixel
             coordinates, each as [cx, cy, a, b, theta, domeAngle]; the dome
             angle is fitted from the photograph's real pixels inside that oval,
             so which edge of a lens is bright agrees with the sheet. The plate
             still supplies the hatch and the grain. It no longer supplies the
             arrangement.

             THIS REQUIRES THE PLATE TO LAY AT `cover`, ONCE. A pinned, tiled
             texture has no single mapping from canvas to plate, and folding the
             ovals into a 530x433 tile double-counts every one in the seam band
             -- measured, that took coverage from 82% to 89% and the overlap
             depth from 3 to 8. Laid at cover the mapping is one scale and one
             offset, and Cassini stops repeating, which this file has carried as
             an accepted cost since the clock plate shipped. */
          if (mat.ovalList && mat.ovalList.length) {
            const list = mat.ovalList;
            const pw2 = mat.ovalPlateW || w;
            const ph2 = mat.ovalPlateH || h;
            /* the same transform drawCover uses, so the ovals land exactly
               where the plate's own lenses are drawn */
            const cs = Math.max(w / pw2, h / ph2);
            const cox = (w - pw2 * cs) / 2;
            const coy = (h - ph2 * cs) / 2;
            const N = list.length;
            const ox2 = new Float32Array(N); const oy2 = new Float32Array(N);
            const oa2 = new Float32Array(N); const ob2 = new Float32Array(N);
            const oc2 = new Float32Array(N); const os2 = new Float32Array(N);
            const odc2 = new Float32Array(N); const ods2 = new Float32Array(N);
            let maxR = 1;
            for (let k = 0; k < N; k += 1) {
              const o = list[k];
              ox2[k] = o[0] * cs + cox; oy2[k] = o[1] * cs + coy;
              oa2[k] = Math.max(1, o[2] * cs); ob2[k] = Math.max(1, o[3] * cs);
              oc2[k] = Math.cos(o[4]); os2[k] = Math.sin(o[4]);
              odc2[k] = Math.cos(o[5] || 0); ods2[k] = Math.sin(o[5] || 0);
              if (oa2[k] > maxR) maxR = oa2[k];
            }
            /* A bin grid, or this is 82 ovals against every pixel. */
            const bs = Math.max(8, Math.ceil(maxR));
            const bc = Math.ceil(w / bs) + 1; const br = Math.ceil(h / bs) + 1;
            const bins = new Array(bc * br);
            for (let k = 0; k < N; k += 1) {
              const x0 = Math.max(0, Math.floor((ox2[k] - oa2[k]) / bs));
              const x1 = Math.min(bc - 1, Math.floor((ox2[k] + oa2[k]) / bs));
              const y0 = Math.max(0, Math.floor((oy2[k] - oa2[k]) / bs));
              const y1 = Math.min(br - 1, Math.floor((oy2[k] + oa2[k]) / bs));
              for (let by = y0; by <= y1; by += 1) {
                for (let bx = x0; bx <= x1; bx += 1) {
                  const bi = by * bc + bx;
                  if (!bins[bi]) bins[bi] = [];
                  bins[bi].push(k);
                }
              }
            }
            ovalDepth = new Uint8Array(T.length);
            ovalDome = new Float32Array(T.length);
            /* A NARROW SHOULDER, NOT THE WIDE ONE THE PLACED-OVAL FALLBACK
               USES. `petal` is what interpolates the flattening between ground
               and face, so its width IS the softness of the lens edge, and the
               0.22 the fallback carries is most of why these read as blobs. */
            const rim = mat.ovalRim === undefined ? 0.22 : mat.ovalRim;
            for (let y = 0; y < h; y += 1) {
              const by = Math.min(br - 1, Math.max(0, Math.floor(y / bs)));
              for (let x = 0; x < w; x += 1) {
                const bx = Math.min(bc - 1, Math.max(0, Math.floor(x / bs)));
                const cand = bins[by * bc + bx];
                const i2 = y * w + x;
                let rmin = 1e9; let depth = 0; let bu = 0;
                if (cand) {
                  for (let ci = 0; ci < cand.length; ci += 1) {
                    const k = cand[ci];
                    const px = x - ox2[k]; const py = y - oy2[k];
                    const u = (px * oc2[k] + py * os2[k]) / oa2[k];
                    const v2 = (-px * os2[k] + py * oc2[k]) / ob2[k];
                    const r = u * u + v2 * v2;
                    if (r < rmin) { rmin = r; bu = u * odc2[k] + v2 * ods2[k]; }
                    if (r <= 1) depth += 1;
                  }
                }
                ovalDepth[i2] = depth > 255 ? 255 : depth;
                const rr = Math.sqrt(rmin);
                const t2 = (1 + rim * 0.27 - rr) / (rim < 0.001 ? 0.001 : rim);
                const cl = t2 < 0 ? 0 : t2 > 1 ? 1 : t2;
                petal[i2] = cl * cl * (3 - 2 * cl);
                ovalDome[i2] = bu < -1 ? -1 : bu > 1 ? 1 : bu;
              }
            }
            fitN = N;          /* stops the jittered-grid fallback running */
          } else if (mat.ovalsFromPlate && baseLuma) {
            const smO = Float32Array.from(baseLuma);
            boxBlurField(smO, w, h, Math.max(2, Math.round(mat.ovalFitBlur || 4)));
            const psO = [];
            for (let k = 0; k < 4096; k += 1) psO.push(smO[(2003 * k) % smO.length]);
            psO.sort((a2, b2) => a2 - b2);
            const hiThr = psO[Math.floor(psO.length * (mat.ovalSeedLevel || 0.74))];
            const loThr = psO[Math.floor(psO.length * (mat.ovalEdgeLevel || 0.34))];
            labels = new Int32Array(T.length).fill(-1);
            const stackO = new Int32Array(T.length);
            const minPx = Math.max(6, (w * h) / (mat.ovalFitDensity || 30000));
            const members = new Int32Array(T.length);
            for (let st = 0; st < T.length; st += 1) {
              if (labels[st] !== -1 || smO[st] <= hiThr) continue;
              let sp = 0;
              let mc = 0;
              stackO[sp] = st; sp += 1; labels[st] = -2;
              while (sp > 0) {
                sp -= 1;
                const j = stackO[sp];
                members[mc] = j; mc += 1;
                const jx = j % w;
                if (jx > 0 && labels[j - 1] === -1 && smO[j - 1] > hiThr) { labels[j - 1] = -2; stackO[sp] = j - 1; sp += 1; }
                if (jx < w - 1 && labels[j + 1] === -1 && smO[j + 1] > hiThr) { labels[j + 1] = -2; stackO[sp] = j + 1; sp += 1; }
                if (j >= w && labels[j - w] === -1 && smO[j - w] > hiThr) { labels[j - w] = -2; stackO[sp] = j - w; sp += 1; }
                if (j < T.length - w && labels[j + w] === -1 && smO[j + w] > hiThr) { labels[j + w] = -2; stackO[sp] = j + w; sp += 1; }
              }
              const id = mc >= minPx ? fitN : -1;
              for (let k = 0; k < mc; k += 1) labels[members[k]] = id;
              if (id >= 0) fitN += 1;
            }
            /* Grow the seeds at equal rate; the meeting fronts are the joins. */
            let head = 0;
            let tail = 0;
            const queue = new Int32Array(T.length);
            for (let i2 = 0; i2 < T.length; i2 += 1) if (labels[i2] >= 0) { queue[tail] = i2; tail += 1; }
            while (head < tail) {
              const j = queue[head]; head += 1;
              const lb = labels[j];
              const jx = j % w;
              if (jx > 0 && labels[j - 1] === -1 && smO[j - 1] > loThr) { labels[j - 1] = lb; queue[tail] = j - 1; tail += 1; }
              if (jx < w - 1 && labels[j + 1] === -1 && smO[j + 1] > loThr) { labels[j + 1] = lb; queue[tail] = j + 1; tail += 1; }
              if (j >= w && labels[j - w] === -1 && smO[j - w] > loThr) { labels[j - w] = lb; queue[tail] = j - w; tail += 1; }
              if (j < T.length - w && labels[j + w] === -1 && smO[j + w] > loThr) { labels[j + w] = lb; queue[tail] = j + w; tail += 1; }
            }
            /* Each lens is lit across its own principal axis, taken from the
               real pixels of that lens rather than from an idealised shape. */
            if (fitN > 0) {
              const cn = new Float32Array(fitN);
              const cX = new Float32Array(fitN); const cY = new Float32Array(fitN);
              const cXX = new Float32Array(fitN); const cYY = new Float32Array(fitN);
              const cXY = new Float32Array(fitN);
              for (let y = 0; y < h; y += 1) {
                for (let x = 0; x < w; x += 1) {
                  const j = y * w + x;
                  const lb = labels[j];
                  if (lb < 0) continue;
                  cn[lb] += 1; cX[lb] += x; cY[lb] += y;
                  cXX[lb] += x * x; cYY[lb] += y * y; cXY[lb] += x * y;
                }
              }
              labAx = new Float32Array(fitN); labAy = new Float32Array(fitN);
              const labMX = new Float32Array(fitN); const labMY = new Float32Array(fitN);
              const labLen = new Float32Array(fitN);
              for (let k = 0; k < fitN; k += 1) {
                const n2 = Math.max(cn[k], 1);
                const mx = cX[k] / n2; const my = cY[k] / n2;
                const xx = cXX[k] / n2 - mx * mx;
                const yy = cYY[k] / n2 - my * my;
                const xy = cXY[k] / n2 - mx * my;
                const th2 = 0.5 * Math.atan2(2 * xy, xx - yy);
                const dth = th2 + hash(k * 3.3, k * 7.1) * Math.PI;
                labAx[k] = Math.cos(dth); labAy[k] = Math.sin(dth);
                labMX[k] = mx; labMY[k] = my;
                labLen[k] = Math.max(4, Math.sqrt(Math.max(xx, yy)) * 2);
              }
              ovalDepth = new Uint8Array(T.length);
              ovalDome = new Float32Array(T.length);
              for (let j = 0; j < T.length; j += 1) {
                const lb = labels[j];
                if (lb < 0) { petal[j] = 0; ovalDepth[j] = 0; ovalDome[j] = 0; continue; }
                petal[j] = 1;
                ovalDepth[j] = 1;
                const x = j % w; const y = (j / w) | 0;
                const d = ((x - labMX[lb]) * labAx[lb] + (y - labMY[lb]) * labAy[lb]) / labLen[lb];
                ovalDome[j] = d < -1 ? -1 : d > 1 ? 1 : d;
              }
              /* A short blur softens the join to a shoulder rather than a
                 stair, without moving where the join is. */
              boxBlurField(petal, w, h, Math.max(1, Math.round(mat.ovalEdgeSoft || 2)));
            }
          }

          /* The jittered grid is only the FALLBACK now, for a plate whose
             segmentation yields too few lenses to be believable. */
          if (fitN < (mat.ovalFitMin || 8)) {
          const cover = mat.ovalCover || 0.28;
          const maj = Math.max(6, (mat.ovalMajor || 0.122) * w);
          const min0 = maj / Math.max(1.05, mat.ovalAspect || 2.16);
          const areaEach = Math.PI * maj * min0 * 0.25;
          const want = Math.max(4, Math.round((cover * w * h) / areaEach));
          const cellO = Math.sqrt((w * h) / want);
          const ocols = Math.ceil(w / cellO) + 2;
          const orows = Math.ceil(h / cellO) + 2;
          const oN = ocols * orows;
          const oxs = new Float32Array(oN);
          const oys = new Float32Array(oN);
          const oa = new Float32Array(oN);
          const ob = new Float32Array(oN);
          const oc = new Float32Array(oN);
          const os = new Float32Array(oN);
          const odc = new Float32Array(oN);
          const ods = new Float32Array(oN);
          for (let cy = 0; cy < orows; cy += 1) {
            for (let cx = 0; cx < ocols; cx += 1) {
              const k = cy * ocols + cx;
              oxs[k] = (cx - 0.5 + hash(cx * 2.7, cy * 6.1) * 1.0) * cellO;
              oys[k] = (cy - 0.5 + hash(cx * 5.3 + 9, cy * 3.7 + 2) * 1.0) * cellO;
              /* Size varies widely on the sample -- aspect ran 1.18 to 5.59 --
                 so a single nominal oval would read as a stamp repeated. */
              const sv = 0.6 + hash(cx * 1.3 + 21, cy * 8.9 + 5) * 0.9;
              const av = 0.62 + hash(cx * 4.7 + 13, cy * 1.1 + 27) * 1.1;
              oa[k] = maj * 0.5 * sv;
              ob[k] = min0 * 0.5 * sv / av * 1.6;
              const th = hash(cx * 9.1 + 3, cy * 2.3 + 19) * Math.PI;
              oc[k] = Math.cos(th);
              os[k] = Math.sin(th);
              /* Each lens is lit from its own side. Running every dome the
                 same way along the major axis made the sheet read as a tray of
                 identical shiny pebbles rather than as glass. */
              const dth = hash(cx * 6.7 + 41, cy * 5.9 + 13) * Math.PI * 2;
              odc[k] = Math.cos(dth);
              ods[k] = Math.sin(dth);
            }
          }
          ovalDepth = new Uint8Array(T.length);
          ovalDome = new Float32Array(T.length);
          ovalDepth = new Uint8Array(T.length);
          ovalDome = new Float32Array(T.length);
          {

          for (let y = 0; y < h; y += 1) {
            const gy = Math.min(orows - 1, Math.max(0, Math.floor(y / cellO) + 1));
            for (let x = 0; x < w; x += 1) {
              const gx = Math.min(ocols - 1, Math.max(0, Math.floor(x / cellO) + 1));
              let rmin = 1e9;
              let depth = 0;
              let bu = 0;
              for (let dy = -2; dy <= 1; dy += 1) {
                const cy2 = gy + dy;
                if (cy2 < 0 || cy2 >= orows) continue;
                for (let dx = -2; dx <= 1; dx += 1) {
                  const cx2 = gx + dx;
                  if (cx2 < 0 || cx2 >= ocols) continue;
                  const k = cy2 * ocols + cx2;
                  const px = x - oxs[k];
                  const py = y - oys[k];
                  const u = (px * oc[k] + py * os[k]) / oa[k];
                  const v2 = (-px * os[k] + py * oc[k]) / ob[k];
                  const r = u * u + v2 * v2;
                  if (r < rmin) { rmin = r; bu = u * odc[k] + v2 * ods[k]; }
                  if (r < 1) depth += 1;
                }
              }
              const i2 = y * w + x;
              ovalDepth[i2] = depth > 255 ? 255 : depth;
              /* A soft shoulder at the rim, not a hard cut: the mask feeds the
                 lens wash, the dome and the rim displacement. */
              const rr = Math.sqrt(rmin);
              const t2 = (1.06 - rr) / 0.22;
              const cl = t2 < 0 ? 0 : t2 > 1 ? 1 : t2;
              petal[i2] = cl * cl * (3 - 2 * cl);
              /* EACH OVAL GETS ITS OWN DOME, ACROSS ITS OWN AXIS. `dome` was
                 taking its light and shade from the PLATE's relief, which no
                 longer corresponds to anything once the lenses are placed
                 explicitly -- plate-shaped shading inside oval-shaped masks
                 painted incoherent dark blotches that survived turning the
                 overlap and dimple textures completely off. A lens is bright
                 along one edge and dark along the other, so it is a gradient
                 along the oval's major axis. */
              ovalDome[i2] = bu < -1 ? -1 : bu > 1 ? 1 : bu;
            }
          }
          }
          }
        }

        /* A RIM THAT IS A LENS, NOT A DRAWN OUTLINE. Traced across a petal
           boundary our profile is a plain monotone ramp; the references carry
           a local extremum there in every scene -- a dip then a bump, or a
           bright maximum between two plateaus. But the POLARITY is not fixed:
           the same blob in the sample reads dark-then-bright entering from
           above, bright leaving to the right, and shows no extremum at all on
           a third traverse. That is a slope refracting whatever happens to lie
           behind it, so a fixed bright/dark pair would print a cartoon outline
           on every petal -- which is exactly the topographic-map failure an
           earlier attempt here produced by subtracting on this same gradient.

           So it is stored as a DISPLACEMENT along the mask normal, scaled by
           the mask's slope. It peaks in the 2-3px transition band and is zero
           across the flat interior and the flat ground, and the ramp width is
           left variable because a boundary crossed obliquely genuinely is
           wider. */
        petalGX = new Float32Array(T.length);
        petalGY = new Float32Array(T.length);
        let gMax = 1e-4;
        for (let y = 1; y < h - 1; y += 1) {
          for (let x = 1; x < w - 1; x += 1) {
            const i = y * w + x;
            const gx = (petal[i + 1] - petal[i - 1]) * 0.5;
            const gy = (petal[i + w] - petal[i - w]) * 0.5;
            petalGX[i] = gx;
            petalGY[i] = gy;
            const m = Math.abs(gx) + Math.abs(gy);
            if (m > gMax) gMax = m;
          }
        }
        for (let i = 0; i < petalGX.length; i += 1) {
          petalGX[i] /= gMax;
          petalGY[i] /= gMax;
        }
      }

      /* EACH PEBBLE AVERAGES WHAT IS BEHIND IT INTO ONE FLAT WASH, and this
         is the piece that was missing. A lens does not blur what it shows, it
         integrates it: in the clock photograph every Cassini pebble is a single
         tone with a hard edge to the next, which is why the sheet obscures
         completely and still looks crisp. Blurring instead -- what this did
         before -- obscures by smearing, and a smear at pebble scale is exactly
         what reads as "blurry" rather than as glass.

         Flood-filled over the petal mask, so the average is taken over the
         REAL extent of each pebble rather than over a fixed radius. The ground
         keeps the wide wash from `groundBlur`, because a dense screen scatters
         over a wide angle rather than integrating over a shape. */
      /* EVERY PEBBLE GETS ITS OWN REFRACTION OFFSET, and this is what stops
         the pane reading as a computerised blur. Averaging and blurring both
         destroy high frequencies, so whatever survives is a smooth gradient --
         and a smooth gradient is exactly what a Gaussian looks like, however
         well the statistics are tuned. Measured, our surviving edge strength
         already matched the reference (p90 6.3-8.1 against 6.0-7.1, mid-scale
         rms 10.2-13.3 against 10.4-13.5); the QUANTITY was right and the KIND
         was wrong.

         Real glass obscures by moving light, not by smearing it: each pebble is
         a lens with its own tilt, so it shows a sharp piece of the scene from
         somewhere it did not come from. The picture stays legible in fragments
         -- which is what the owner sees through the real sheet -- while being
         impossible to read as a whole. */
      /* Hoisted above the flood fill, which needs both. They used to be
         declared below it, so the fill hit them in the temporal dead zone and
         threw -- and because a failed canvas render silently falls back to the
         CSS layer, every screenshot came back IDENTICAL whatever the material
         said. Four parameter sweeps were read off that fallback before the
         duplicate image hashes gave it away. */
      const shiftAmt = mat.pebbleShift || 0;
      const hatchBias = mat.hatchBias || 0;
      const hatchCross = mat.hatchCross || 0;
      const fluteSpread = mat.fluteSpread || 0;
      const flutePeriod = Math.max(3, mat.flutePeriod || 12);
      const fluteShade = mat.fluteShade || 0;
      const ribBearings = mat.ribBearings || 0;
      /* Bearings are stored as the wave NORMAL, which is 90deg off the line
         direction the photographs were measured in. */
      const ribFamA = mat.ribFamA == null ? 0 : (mat.ribFamA * Math.PI) / 180;
      const ribFamB = mat.ribFamB == null ? 0 : (mat.ribFamB * Math.PI) / 180;
      const ribJitter = ((mat.ribJitter || 8) * Math.PI) / 180;
      const ribTail = mat.ribTail == null ? 0.3 : mat.ribTail;
      const ribCurve = ((mat.ribCurve || 0) * Math.PI) / 180;
      const lobeAmt = mat.lobe || 0;
      const lobeFace = mat.lobeFace == null ? 0.85 : mat.lobeFace;
      const ribVary = mat.ribVary || 0;
      const fluteWander = mat.ribWander || 0;
      const knee = mat.knee || 0;
      const kCeil = mat.kneeCeil || 251;
      const dimpleAmt = mat.dimple == null ? 1 : mat.dimple;
      const glintAmt = mat.glint || 0;
      const glintLen = Math.max(1.2, mat.glintLen || 2.5);
      const rimAmt = mat.rim2 || 0;
      const rimDark = mat.rimDark || 0;
      const overlapBand = mat.overlapBand || 0;
      const bandKind = !!mat.bandKind;
      const overlapAmt = mat.overlapAmt == null ? 1 : mat.overlapAmt;
      const overlapTurn = ((mat.overlapTurn || 55) * Math.PI) / 180;

      let pebbleWash = null;
      let pebbleShiftX = null;
      let pebbleShiftY = null;
      if (mat.pebbleWash && petal) {
        pebbleWash = new Float32Array(T.length * 3);
        pebbleShiftX = new Float32Array(T.length);
        pebbleShiftY = new Float32Array(T.length);
        const seen = new Uint8Array(T.length);
        const stack = new Int32Array(T.length);
        const members = new Int32Array(T.length);
        for (let start = 0; start < T.length; start += 1) {
          if (seen[start] || petal[start] <= 0.5) continue;
          let sp = 0;
          let mc = 0;
          stack[sp] = start; sp += 1; seen[start] = 1;
          let sr = 0; let sg = 0; let sb = 0;
          while (sp > 0) {
            sp -= 1;
            const j = stack[sp];
            members[mc] = j; mc += 1;
            const o = j * 4;
            sr += scene[o]; sg += scene[o + 1]; sb += scene[o + 2];
            const jx = j % w;
            if (jx > 0 && !seen[j - 1] && petal[j - 1] > 0.5) { seen[j - 1] = 1; stack[sp] = j - 1; sp += 1; }
            if (jx < w - 1 && !seen[j + 1] && petal[j + 1] > 0.5) { seen[j + 1] = 1; stack[sp] = j + 1; sp += 1; }
            if (j >= w && !seen[j - w] && petal[j - w] > 0.5) { seen[j - w] = 1; stack[sp] = j - w; sp += 1; }
            if (j < T.length - w && !seen[j + w] && petal[j + w] > 0.5) { seen[j + w] = 1; stack[sp] = j + w; sp += 1; }
          }
          const ir = sr / mc; const ig = sg / mc; const ib = sb / mc;
          /* Seeded from the pebble's own first pixel, so the tilt is stable
             across redraws and differs from its neighbours'. */
          const ang = hash(start % w, (start / w) | 0) * Math.PI * 2;
          const rad = (0.35 + hash((start % w) + 41, ((start / w) | 0) + 17) * 0.65) * shiftAmt;
          const ox = Math.cos(ang) * rad;
          const oy = Math.sin(ang) * rad;
          for (let k = 0; k < mc; k += 1) {
            const j = members[k];
            const j3 = j * 3;
            pebbleWash[j3] = ir; pebbleWash[j3 + 1] = ig; pebbleWash[j3 + 2] = ib;
            pebbleShiftX[j] = ox; pebbleShiftY[j] = oy;
          }
        }
      }

      /* EVERY PETAL IS ITS OWN REGION WITH ITS OWN TEXTURE, and they overlap.
         The owner's point, and the thing this renderer had structurally wrong:
         it laid ONE geometric field across the whole sheet -- two fixed line
         families, patch-selected -- where the real glass is a mat of
         overlapping petals, each carrying its own fluting at its own angle,
         and some smooth or dimpled instead. A global field can only ever be a
         general pattern; the sheet is more complex than that because the
         complexity is PER PETAL.

         So the pane is segmented, and each region then gets:
           - its own rib angle, MEASURED from the plate's own fine texture
             inside that region rather than invented, so the angles are the
             real ones and vary the way the real sheet's do;
           - its own texture kind, since not every petal is fluted -- some are
             smooth lenses and some are dimpled, which is what the sample
             shows and what "a combo of textures" meant.

         Regions come from banding the petal field and flood-filling each band,
         which follows the petals' own boundaries. */
      let regNX = null;
      let regNY = null;
      let regKind = null;
      let regPeriod = null;
      if (mat.perPetal && petal && hatchPX) {
        regNX = new Float32Array(T.length);
        regNY = new Float32Array(T.length);
        regKind = new Uint8Array(T.length);
        regPeriod = new Float32Array(T.length);
        const bands = Math.max(2, mat.petalBands || 4);
        const lvl = new Uint8Array(T.length);
        for (let i = 0; i < T.length; i += 1) {
          const b = Math.floor(petal[i] * bands);
          lvl[i] = b >= bands ? bands - 1 : b;
        }
        const seen = new Uint8Array(T.length);
        const stack = new Int32Array(T.length);
        const members = new Int32Array(T.length);
        for (let start = 0; start < T.length; start += 1) {
          if (seen[start]) continue;
          const band = lvl[start];
          let sp = 0;
          let mc = 0;
          stack[sp] = start; sp += 1; seen[start] = 1;
          let sxx = 0; let syy = 0; let sxy = 0;
          while (sp > 0) {
            sp -= 1;
            const j = stack[sp];
            members[mc] = j; mc += 1;
            sxx += jxx[j]; syy += jyy[j]; sxy += jxy[j];
            const jx = j % w;
            if (jx > 0 && !seen[j - 1] && lvl[j - 1] === band) { seen[j - 1] = 1; stack[sp] = j - 1; sp += 1; }
            if (jx < w - 1 && !seen[j + 1] && lvl[j + 1] === band) { seen[j + 1] = 1; stack[sp] = j + 1; sp += 1; }
            if (j >= w && !seen[j - w] && lvl[j - w] === band) { seen[j - w] = 1; stack[sp] = j - w; sp += 1; }
            if (j < T.length - w && !seen[j + w] && lvl[j + w] === band) { seen[j + w] = 1; stack[sp] = j + w; sp += 1; }
          }
          /* The region's own dominant orientation, from the plate. */
          let th = 0.5 * Math.atan2(2 * sxy, sxx - syy + 1e-6);
          if (ribFamA || ribFamB) {
            /* THE MEASURED DISTRIBUTION, NOT A SNAP TO N VALUES. Six hundred
               directional patches across the owner's two sample photographs
               put 32% of rib bearings at 40-50deg and 36% at 140-150deg -- two
               tight families -- but the remaining 30% are spread right across
               every other direction. Snapping every region to one of four
               exact bearings reproduced the families and threw the tail away,
               and the render measured a direction entropy of 0.821 against
               0.89-0.94 for the three references: visibly more regimented than
               the real glass.

               So most regions take a family with a jitter matching the width
               of the measured peak, and a genuine minority keep whatever
               bearing the plate itself gave them. */
            const pick2 = hash(start * 1.9 + 5, 13.7);
            if (pick2 >= ribTail) {
              const fam = pick2 < ribTail + (1 - ribTail) * 0.5 ? ribFamA : ribFamB;
              th = fam + (hash(start * 4.3 + 17, 29.1) - 0.5) * 2 * ribJitter;
            }
          } else if (ribBearings) {
            /* QUANTISED TO A FEW FAMILIES. Measured against the real sample,
               that sheet resolves to essentially two rib bearings meeting
               along straight seams and mirroring into herringbone Vs. Giving
               every region a free, independently measured angle produced eight
               or more unrelated bearings with seams that curve and reverse,
               which reads as a Voronoi field rather than as rolled glass --
               the loudest remaining tell. Snapping to a small set keeps the
               angles the plate's own while making neighbours agree. */
            const step = Math.PI / ribBearings;
            th = Math.round(th / step) * step;
          }
          const nx = Math.cos(th);
          const ny = Math.sin(th);
          const r = hash(start % w, (start / w) | 0);
          /* Enough petals stay smooth or dimpled to break the geometry up;
             the proportions are eyeballed off the sample, where most petals
             are fluted but a clear minority are glassy or granular. */
          /* WHERE TWO PETALS OVERLAP THE SURFACE CARRIES BOTH IMPRESSIONS, so
             the overlap is a THIRD texture -- not petal A's, not petal B's,
             but the two crossed. That is what the owner means by the overlaps
             making a different texture, and this renderer had no
             representation of it at all: every region got one texture and
             overlaps were just another region.

             The band level is the stacking height, so the upper bands ARE the
             overlaps. They flute along their own bearing and along a second,
             which is what superimposed relief does. */
          /* With explicit ovals the depth count decides: bare ground is
             fluted, one oval is a smooth lens, two or more is the crossed
             overlap. That is the owner's description exactly, and it needs no
             height banding at all. */
          const depth = ovalDepth ? ovalDepth[start] : 0;
          const overlap = ovalDepth ? depth >= 2 : (overlapBand && band >= overlapBand);
          /* KIND FOLLOWS STACKING HEIGHT, not a random draw. The band level is
             how high the impression sits, and on the sample the prominent
             glossy ovals are the TOPMOST faces while the fluting lies on what
             is under and between them. Drawing the kind from a hash scattered
             smooth petals through the stack at random, which is part of why
             the shapes failed to read as one lying over another. */
          const kind = overlap
            ? 3
            : (ovalDepth
              ? (depth === 1 ? (r < 0.22 ? 2 : 0) : 1)
              : (bandKind && band === bands - 2
                ? 0
                : (r < 0.45 ? 1 : (r < 0.75 ? 0 : 2))));
          const per = 1 + (hash((start % w) + 7, ((start / w) | 0) + 23) - 0.5) * 0.5;
          for (let k = 0; k < mc; k += 1) {
            const j = members[k];
            regNX[j] = nx; regNY[j] = ny; regKind[j] = kind; regPeriod[j] = per;
          }
        }
      }

      /* A SECOND, COARSER TIER THAT CARRIES THE RIB BEARING. The real sheet
         is TWO populations at two sizes: a lattice of large sectors with
         dead-straight seams, each carrying thirty or forty ribs, and the
         smooth ovoid lenses sitting OVER that lattice as a separate, smaller
         population. This renderer had one population doing both jobs -- the
         sectors and the petals were the same objects at the same size -- which
         is why no scale could fix it: enlarging the sectors enlarged the
         petals with them.

         The lattice is a Voronoi of jittered-grid seeds, because Voronoi cell
         boundaries are straight and meet at clean vertices, which is exactly
         what the seams do. Bearings come from the same quantised set, so
         neighbouring sectors either agree or meet at a herringbone. The petal
         regions keep their own job: lens wash, texture kind, dome. */
      let secNX = null;
      let secNY = null;
      if (mat.sectors && hatchPX) {
        secNX = new Float32Array(T.length);
        secNY = new Float32Array(T.length);
        const cell = Math.max(24, Math.sqrt((w * h) / Math.max(2, mat.sectors)));
        const cols = Math.ceil(w / cell) + 1;
        const rows = Math.ceil(h / cell) + 1;
        const sxs = new Float32Array(cols * rows);
        const sys = new Float32Array(cols * rows);
        const sbx = new Float32Array(cols * rows);
        const sby = new Float32Array(cols * rows);
        const nb = Math.max(2, ribBearings || 2);
        for (let cy = 0; cy < rows; cy += 1) {
          for (let cx = 0; cx < cols; cx += 1) {
            const k = cy * cols + cx;
            sxs[k] = (cx + 0.15 + hash(cx * 3.1, cy * 5.7) * 0.7) * cell;
            sys[k] = (cy + 0.15 + hash(cx * 7.3 + 11, cy * 2.9 + 4) * 0.7) * cell;
            /* The sector lattice draws from the same measured distribution,
               so the coarse tier and the lens tier agree about which way this
               glass runs. */
            const pk = hash(cx * 1.9 + 31, cy * 4.1 + 17);
            let th;
            if (ribFamA || ribFamB) {
              if (pk < ribTail) {
                th = hash(cx * 5.1 + 7, cy * 8.3 + 11) * Math.PI;
              } else {
                const fam = pk < ribTail + (1 - ribTail) * 0.5 ? ribFamA : ribFamB;
                th = fam + (hash(cx * 2.7 + 3, cy * 6.9 + 23) - 0.5) * 2 * ribJitter;
              }
            } else {
              th = ((Math.floor(pk * nb) % nb) / nb) * Math.PI + (mat.sectorTilt || 0);
            }
            sbx[k] = Math.cos(th);
            sby[k] = Math.sin(th);
          }
        }
        for (let y = 0; y < h; y += 1) {
          const gy = Math.min(rows - 1, Math.floor(y / cell));
          for (let x = 0; x < w; x += 1) {
            const gx = Math.min(cols - 1, Math.floor(x / cell));
            let best = 1e20;
            let bk = gy * cols + gx;
            for (let oy = -1; oy <= 1; oy += 1) {
              const ny2 = gy + oy;
              if (ny2 < 0 || ny2 >= rows) continue;
              for (let ox = -1; ox <= 1; ox += 1) {
                const nx2 = gx + ox;
                if (nx2 < 0 || nx2 >= cols) continue;
                const k = ny2 * cols + nx2;
                const dx = x - sxs[k];
                const dy = y - sys[k];
                const dd = dx * dx + dy * dy;
                if (dd < best) { best = dd; bk = k; }
              }
            }
            const i2 = y * w + x;
            secNX[i2] = sbx[bk];
            secNY[i2] = sby[bk];
          }
        }
      }

      const out = sceneCtx.createImageData(w, h);
      const dst = out.data;

      /* SPLIT SO THE SCENE CAN MOVE WITHOUT THE GLASS MOVING WITH IT.
         Everything expensive here -- the blurs, the flood fills, the
         watershed, the sector lattice -- describes the SHEET and does not
         depend on what is behind it. Only the final sampling touches the
         scene. So the pass below stops at the point of sampling and records,
         per pixel, where to sample and what to do with the result; `paint`
         then does the sampling. Shifting the scene is a call to `paint` with
         an offset: the sample coordinates move, every term describing the
         glass does not, and the pattern stays exactly where it is.

         There is only ONE copy of the shading, and the first render goes
         through it too -- `paint(0, 0)`. If it were duplicated the two would
         drift apart the first time either was edited. */
      /* Float64 for the sample coordinates specifically. At Float32 the
         coordinates quantise at about 2e-5, which shifts the bilinear weights
         just enough to flip the odd pixel by one -- two rows out of 280 came
         back different when the split was first verified against the render it
         replaced. The rest of the cache stays Float32; only these feed an
         interpolation. */
      const pxSX = new Float64Array(w * h);
      const pxSY = new Float64Array(w * h);
      const pxE = new Float32Array(w * h);
      const pxRim = new Float32Array(w * h);
      const pxStip = new Float32Array(w * h);
      const pxFace = new Float32Array(w * h);
      const pxLobeR = new Float32Array(w * h);
      const pxLobeX = new Float32Array(w * h);
      const pxLobeY = new Float32Array(w * h);
      const period = Math.max(4, mat.period || 20);
      const spread = mat.spread || 1;
      const cell = Math.max(4, mat.cell || 12);
      const jitter = mat.jitter || 0;
      const embossAmp = mat.emboss || 0;
      const veil = mat.veil || 0;
      /* Rolled relief scatters light and so may never print darker than the
         scene behind it -- 0.35. A cut hatch is line work and does. */
      const shadeAmp = mat.shade == null ? 0.35 : mat.shade;
      const petalPale = mat.petalPale || 0;
      const groundVeil = mat.groundVeil || 0;
      const washMix = mat.washMix == null ? 1 : mat.washMix;
      const domeAmt = mat.dome || 0;
      const stippleAmt = mat.stipple || 0;
      const stippleFace = mat.stippleFace == null ? 0.4 : mat.stippleFace;
      const groundFlatAmt = mat.groundFlat || 0;
      const faceFlatAmt = mat.faceFlat == null ? groundFlatAmt : mat.faceFlat;
      const faceClear = mat.faceClear == null ? 0.45 : mat.faceClear;
      const groundAmp = mat.ground || 0;
      const grainAmp = mat.grain || 0;
      const hatchK = (Math.PI * 2) / (mat.hatchPitch || 2.6);
      const hatchRad = ((mat.hatchAngle || 39) * Math.PI) / 180;
      const hnAx = -Math.sin(hatchRad);
      const hnAy = Math.cos(hatchRad);
      const hnBx = -Math.sin(-hatchRad);
      const hnBy = Math.cos(-hatchRad);

      const ribWander = mat.wander || 0;
      const ribDrift = (x) => (ribWander
        ? Math.sin(x * 0.0037) * ribWander + Math.sin(x * 0.011 + 1.7) * ribWander * 0.5
        : 0);


      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const i = y * w + x;
          let sx = x;
          let sy = y;
          let hatchTone = 0;
          /* Declared HERE, with the others, because the branch below assigns
             it. Put next to `stip` further down it sat in the temporal dead
             zone, the render threw, and every screenshot came back identical
             off the silent CSS fallback -- the second time that exact mistake
             has been made in this function. */
          let fluteTone = 0;
          let rimShade = 0;
          let lobeX = 1;
          let lobeY = 0;

          if (mat.kind === 'rib') {
            /* Cylindrical lens. Each rib compresses a slice `spread` times its
               own width, so neighbours overlap and detail repeats -- the clock
               numerals appearing three times across three ribs.

               AND IT DOES NOT INVERT, WHICH IS NOT THE OBVIOUS ANSWER. A
               convex cylinder past its focus does flip what it images, so this
               ran with `flip` on for weeks. Reeded glass is a shallow flute in
               a thin sheet seen from far outside it, which is the weak-prism
               case, not the imaging case: the deviation displaces and
               compresses the scene without turning it over. Measured off
               `Textured-Reeded_2.jpg` -- 15 of 16 flute segments carry the
               clock rim's slope with the SAME sign as the rim itself and about
               3-4x its gradient. `flip` stays available and stays off.

               `wander` drifts the rib phase slowly across the pane: drawn glass
               is regular but not machined, and without it every flute lands on
               an exact multiple and reads as a generated grating. */
            const xd = x + ribDrift(x);
            const idx = Math.floor(xd / period);
            const u = xd / period - idx;
            const centre = (idx + 0.5) * period;
            const t = mat.flip ? (0.5 - u) : (u - 0.5);
            sx = centre + t * period * spread;
            if (jitter) {
              /* A drawn stick is not a machined flute: each carries the scene
                 down its own length by a different amount, which is what
                 shreds horizontal edges into vertical runs. */
              sy = y + (hash(idx, 0) - 0.5) * jitter;
              sx += (hash(idx, 7) - 0.5) * period * 0.5;
            }
          } else if (mat.kind === 'cell') {
            const cxi = Math.floor(x / cell);
            const cyi = Math.floor(y / cell);
            sx = x + (hash(cxi, cyi) - 0.5) * jitter;
            sy = y + (hash(cxi + 31, cyi + 17) - 0.5) * jitter;
          } else if (mat.kind === 'hatchlens') {
            const xm = x > 1 ? i - 2 : i;
            const xp = x < w - 2 ? i + 2 : i;
            const ym = y > 1 ? i - 2 * w : i;
            const yp = y < h - 2 ? i + 2 * w : i;
            let gx = (H[xp] - H[xm]) / gNorm;
            let gy = (H[yp] - H[ym]) / gNorm;
            gx /= 1 + Math.abs(gx) * 0.4;
            gy /= 1 + Math.abs(gy) * 0.4;
            /* A petal is a smooth lens: it bends more and combs not at all.
               The ground is hatched: it barely bends but combs hard, at the
               hatch's own frequency and along its own local angle. */
            const f = petal[i];
            const lens = mat.strength * (0.45 + f * mat.petalLift);
            sx = x + gx * lens;
            sy = y + gy * lens;
            /* THE HATCH IS SYNTHESISED, NOT READ OFF THE PLATE, and that is
               the fix. Cassini's screen is a manufactured weave at a fixed
               ~2.6px pitch -- fine, even, and INDEPENDENT of how big the
               petals are. Taking it from the source photograph's own fine
               detail tied the two together, so scaling the plate up to reach
               the reference's petal size coarsened the hatch along with it and
               the comb came out as chunky blobs instead of line work.

               Generated at its true pitch instead, but steered by the
               orientation MEASURED from the plate, so the patchwork of angles
               is still Cassini's own and not an invented regular grid. It runs
               across the whole sheet, petal faces included, because in the
               reference it plainly does. */
            let comb;
            if (mat.hatchPitch) {
              /* MEASURED, NOT GUESSED. Eighteen patches across the reference
                 photograph came back at 30-50deg and eighteen at 130-150deg,
                 every one of them at a 2.6px pitch. Cassini's hatch is not a
                 field that rotates with the pattern -- it is a fixed cross of
                 two line families at +/-52deg, and the patchwork look comes
                 from which of the two dominates locally, not from the angle
                 wandering. Steering one hatch by the plate's orientation, as
                 this did before, produced a continuously turning moire that
                 measured 5-15px against the reference's flat 2.6. */
              const phA = (x * hnAx + y * hnAy) * hatchK;
              const phB = (x * hnBx + y * hnBy) * hatchK;
              /* Which family wins here is still read off the plate, so the
                 patches fall where the real glass puts them. */
              /* BOTH FAMILIES RUN EVERYWHERE, AND THEIR CROSSING IS THE
                 STIPPLE. This was nearly binary for one build, on the reading
                 that the chequer it produced was an artefact. It is not: an
                 FFT of the reference's fine band returns BOTH families at
                 comparable power in every patch sampled -- 1.00 and 0.93,
                 1.00 and 0.80, 1.00 and 0.98 -- and the fine dot mesh they
                 make where they cross is exactly the light, almost
                 see-through stipple the sheet is covered in. Suppressing one
                 family removed it. What was actually wrong with the chequered
                 build was that it was far too DARK, not that both were there.
                 The plate still tilts the balance, so some patches read as
                 diagonal streaks and others as mesh, as the reference does. */
              /* THE MINORITY FAMILY MUST BE ABLE TO REACH ZERO, and the
                 previous form could not. It carried a floor of
                 `1 - hatchBias * 0.85` on BOTH families, so at the strongest
                 setting the losing family still held about 14% -- and because
                 these are DARKENING lines rather than a blend of tones, 14% of
                 a dark line is a perfectly visible dark line. Both families
                 therefore drew everywhere and the sheet came out as an even
                 allover mesh, however decisive the selector was. Dumping
                 `hatchSel` proved the patches were there all along; the fault
                 was here.

                 Now the two weights simply sum to one, so where the selector
                 commits, one family is drawn and the other is GONE. Crossings
                 survive only in the transition bands where the selector passes
                 through the middle -- which is where the sample has them,
                 between patches rather than across the whole sheet.

                 `hatchCross` lifts a deliberate floor back in for a material
                 that genuinely wants a woven mesh; Cassini leaves it at 0. */
              const m = hatchSel[i];
              const steep = 2 + hatchBias * 16;
              let pick = 1 / (1 + Math.exp(-(m - 0.5) * steep));
              if (hatchCross) pick = 0.5 + (pick - 0.5) * (1 - hatchCross);
              const wa = pick;
              const wb = 1 - pick;

              if (fluteSpread) {
                /* THE HATCH IS NOT LINE WORK, IT IS FLUTING, and at native
                   pixels on the owner's sample that is unmistakable: bold
                   rounded ribs that SMEAR the scene into streaks across their
                   width, with a bright crown and a dark valley. They are
                   cylindrical lenses, the same optics `rib` uses for Reeded,
                   laid at the local patch angle instead of vertically.

                   Drawing dark lines and nudging the sample a fraction of a
                   pixel, which is what this did, produces a pattern ON the
                   scene. Fluting produces a pattern MADE OF the scene, and
                   that is the difference between a texture overlay and glass. */
                /* Per-petal angle where segmentation is on, otherwise the
                   old global pair. Kind 0 leaves the petal smooth, kind 2
                   dimples it instead of fluting it. */
                /* PER PIXEL, from how many ovals cover it. Taken per REGION
                   this was wrong: overlapping ovals flood-fill into a single
                   connected region, so one kind was being applied across a
                   whole cluster and the overlaps vanished again. The depth
                   count is inherently per-pixel, so it is read here. */
                const kind = ovalDepth
                  ? (ovalDepth[i] === 0 ? 1 : (ovalDepth[i] === 1 ? 0 : 3))
                  : (regKind ? regKind[i] : 1);
                if (kind === 0) {
                  /* smooth petal: no surface structure of its own */
                } else {
                const nx = secNX ? secNX[i] : (regNX ? regNX[i] : (pick > 0.5 ? hnAx : hnBx));
                const ny = secNX ? secNY[i] : (regNX ? regNY[i] : (pick > 0.5 ? hnAy : hnBy));
                /* Hoisted above every use. Declaring it lower down put the
                   rib-curvature code in its temporal dead zone -- the FIFTH
                   time in this function -- and the render fell back to CSS in
                   silence, which then measured as near-perfect direction
                   entropy because a blur has no orientation at all. */
                const seed = regPeriod ? regPeriod[i] * 97 : 0;
                const fp = flutePeriod * (regPeriod ? regPeriod[i] : 1);
                let nx2 = nx;
                let ny2 = ny;
                if (ribCurve) {
                  /* RIBS CURVE; THEY DO NOT RULE. Every rib in a region ran
                     exactly parallel to every other, and that is most of what
                     was left of the alignment: matching the measured spread of
                     bearings BETWEEN regions took the direction entropy from
                     0.821 to 0.844, still short of the references' 0.89-0.94,
                     because the deficit is inside each region rather than
                     across them. A slow bend across the sheet, at a much
                     longer wavelength than the rib pitch so it reads as gentle
                     curvature and not as waviness. */
                  const cw = Math.sin(x * 0.0091 + y * 0.0063 + seed)
                    * 0.55 + Math.sin(x * 0.0037 - y * 0.0052 + seed * 1.7) * 0.45;
                  const ca2 = cw * ribCurve;
                  const cc = Math.cos(ca2);
                  const ss = Math.sin(ca2);
                  nx2 = nx * cc - ny * ss;
                  ny2 = nx * ss + ny * cc;
                }
                /* PER-RIB VARIATION. Measured on the sample, neighbouring rib
                   crests vary in amplitude by up to 5.8x (CV 0.47) and their
                   spacing wanders; ours were uniform to within 5% (CV 0.02),
                   and that regularity is what made the fluted bands read as
                   machined corduroy. The crest position drifts SLOWLY along
                   the band rather than jumping per rib -- an independent phase
                   per rib fractures the lens and seams worse than regularity. */

                const along = x * -ny2 + y * nx2;
                const q = x * nx2 + y * ny2
                  + (fluteWander ? Math.sin(along * 0.017 + seed) * fp * fluteWander : 0);
                const fi = Math.floor(q / fp);
                const u = q / fp - fi;
                const centre = (fi + 0.5) * fp;
                let ribAmp = ribVary
                  ? 1 + (hash(fi * 1.7 + seed, 11.3) - 0.5) * 2 * ribVary
                  : 1;
                if (glintAmt) {
                  /* ALONG-RIB SCATTER. On the sample, a crest crossing a flat
                     featureless patch of backdrop is STILL broken into dashes
                     and glints along its length, and the character does not
                     change with what is behind it -- so it is a property of
                     the surface, not of the refracted content. Our crests ran
                     as constant-amplitude extrusions wherever the backdrop was
                     smooth.

                     Sampled in the rib's own frame and stretched along it, at
                     a wavelength of a few rib pitches. NOT a sinusoid near the
                     rib pitch: that cross-hatches against the rib grid into a
                     woven moire, and at this pitch would sit on the pixel
                     grid. Interpolated rather than blocky, and phase-offset
                     per rib so neighbouring crests break independently. */
                  const ga = along / (fp * glintLen);
                  const g0 = Math.floor(ga);
                  const gf = ga - g0;
                  const gs = gf * gf * (3 - 2 * gf);
                  const h1 = hash(g0 + seed, fi * 3.7 + 2.1);
                  const h2 = hash(g0 + 1 + seed, fi * 3.7 + 2.1);
                  const glint = (h1 + (h2 - h1) * gs) - 0.5;
                  ribAmp *= 1 + glint * 2 * glintAmt;
                }
                /* Across the rib the scene is compressed towards the crown and
                   inverted, exactly as a half-cylinder does. */
                const disp = (centre + (u - 0.5) * fp * fluteSpread) - q;
                const damp = 1 - f * faceClear;
                sx += nx2 * disp * damp;
                sy += ny2 * disp * damp;
                /* Crown catches the light, valley shades: a signed profile
                   across each rib, which is what makes them read as round. */
                /* A SPECULAR CROWN, not a symmetric sine. On the sample each
                   rib carries a narrow bright highlight where its curve faces
                   the light and a broader shade in the valley beside it -- the
                   asymmetry is what makes them read as rounded glass rather
                   than as corrugation. */
                const cr = Math.cos((u - 0.5) * Math.PI);
                fluteTone = (cr * cr * cr * 1.35 - 0.45) * damp * ribAmp;
                lobeX = nx2; lobeY = ny2;

                if (kind === 3) {
                  /* The second impression, at a neighbouring bearing rather
                     than the perpendicular -- a perpendicular pair is the
                     dimple waffle, whereas two overlapping petals meet at
                     whatever angle they happen to lie at. */
                  const ca = Math.cos(overlapTurn);
                  const sa = Math.sin(overlapTurn);
                  const ox2 = nx2 * ca - ny2 * sa;
                  const oy2 = nx2 * sa + ny2 * ca;
                  const q3 = x * ox2 + y * oy2;
                  const fk = Math.floor(q3 / fp);
                  const u3 = q3 / fp - fk;
                  const c3 = (fk + 0.5) * fp;
                  const d3 = (c3 + (u3 - 0.5) * fp * fluteSpread) - q3;
                  sx += ox2 * d3 * damp * overlapAmt;
                  sy += oy2 * d3 * damp * overlapAmt;
                  const cr3 = Math.cos((u3 - 0.5) * Math.PI);
                  fluteTone = (fluteTone + (cr3 * cr3 * cr3 * 1.35 - 0.45) * damp * ribAmp)
                    * 0.55;
                  lobeX = nx2; lobeY = ny2;
                }
                if (kind === 2) {
                  /* DIMPLED IS A WAFFLE, NOT NOISE. This was per-pixel white
                     noise, which is why raising the rib definition turned the
                     dimpled regions into salt-and-pepper: noise scales with
                     amplitude where structure does not. Measured on the
                     sample, the dimple pitch equals the local flute pitch --
                     13.0px against 13.2px -- so a dimpled petal is simply the
                     SAME fluting run in both directions at the same spacing,
                     crossing into a lattice of lenslets. It therefore
                     refracts, with a crown and a rim, instead of speckling. */
                  const q2 = x * -ny2 + y * nx2;
                  const fj = Math.floor(q2 / fp);
                  const u2 = q2 / fp - fj;
                  const centre2 = (fj + 0.5) * fp;
                  const disp2 = (centre2 + (u2 - 0.5) * fp * fluteSpread) - q2;
                  sx += -ny2 * disp2 * damp * dimpleAmt;
                  sy += nx2 * disp2 * damp * dimpleAmt;
                  const cr2 = Math.cos((u2 - 0.5) * Math.PI);
                  /* Damped hard. At full strength two crossed rib sets read as
                     a regular waffle, which is no more photographic than the
                     white noise it replaced -- the sample's dimpling is much
                     subtler than its fluting. */
                  fluteTone = (fluteTone + (cr2 * cr2 * cr2 * 1.35 - 0.45) * damp * ribAmp)
                    * 0.5 * dimpleAmt;
                }
                }
              }
              /* THIN DARK LINES ON A PALE GROUND, not a sine. At native
                 pixels the reference runs about 1px of dark line then 1.5px of
                 pale -- an asymmetric duty cycle. A symmetric sine at a 2.6px
                 pitch samples to alternating dark and light pixels, so it
                 rendered as a CHEQUERBOARD rather than as line work, and no
                 amount of amplitude could fix that because the shape was
                 wrong. Three-tap supersampled along the normal, because a 1px
                 feature at a 2.6px pitch aliases badly on a single sample. */
              let lineTone = 0;
              for (let t = -1; t <= 1; t += 1) {
                /* A NARROW span, about a seventh of a pixel, and that is
                   deliberate. Widening it to a proper third-of-a-pixel box
                   across the pixel dropped the fine-band rms from 30 to 5 --
                   correct antialiasing destroys a 1px line at a 2.6px pitch,
                   because there is barely more than one sample per line. The
                   reference photograph keeps its contrast for the same reason
                   a camera does: its sampling is sharper than a box filter.
                   So this only takes the edge off the aliasing rather than
                   band-limiting, and the near-binary family selection above is
                   what actually stops the crossings chequering. */
                const o = t * 0.34;
                const la = Math.max(0, -Math.sin(phA + o) - 0.2);
                const lb = Math.max(0, -Math.sin(phB + o) - 0.2);
                lineTone -= (la * wa + lb * wb) / (wa + wb);
              }
              lineTone = lineTone / 3;
              /* The screen is rolled into the ground between the pebbles, not
                 across them, so the faces carry far less of it -- that
                 contrast is what makes the pebbles read as shapes. They are
                 not polished, though: they keep their own stipple. */
              const weave = (Math.sin(phA) * wa + Math.sin(phB) * wb) / (wa + wb);
              comb = weave * mat.hatch * (1 - f * faceClear);
              hatchTone = lineTone * (1 - f * faceClear);
            } else {
              /* Florielle stays on exactly the plate-derived comb it was
                 approved with. `hatchPitch` is the switch for the whole new
                 model -- synthesised weave, luma-based petal mask, faceClear
                 -- and only Cassini declares it. */
              comb = (detail[i] / dNorm) * mat.hatch * (1 - f * 0.85);
            }
            sx += hatchPX[i] * comb;
            sy += hatchPY[i] * comb;
          } else if (mat.strength) {
            const xm = x > 1 ? i - 2 : i;
            const xp = x < w - 2 ? i + 2 : i;
            const ym = y > 1 ? i - 2 * w : i;
            const yp = y < h - 2 ? i + 2 * w : i;
            let gx = (H[xp] - H[xm]) / gNorm;
            let gy = (H[yp] - H[ym]) / gNorm;
            gx /= 1 + Math.abs(gx) * 0.4;
            gy /= 1 + Math.abs(gy) * 0.4;
            sx = x + gx * mat.strength;
            sy = y + gy * mat.strength;
          }

          if (rimAmt && petalGX) {
            const rgx = petalGX[i];
            const rgy = petalGY[i];
            sx += rgx * rimAmt;
            sy += rgy * rimAmt;
            /* Light spread by that slope arrives thinner: a small compression
               shade, not a drawn line. */
            rimShade = -(Math.abs(rgx) + Math.abs(rgy));
          }

          if (pebbleShiftX) {
            sx += pebbleShiftX[i] * petal[i];
            sy += pebbleShiftY[i] * petal[i];
          }

          if (grainAmp) {
            sx += (hash(x, y) - 0.5) * grainAmp;
            sy += (hash(x + 9, y + 3) - 0.5) * grainAmp;
          }

          sx = Math.min(w - 1.001, Math.max(0, sx));
          sy = Math.min(h - 1.001, Math.max(0, sy));

          /* AN OUTPUT PIXEL IS AN INTEGRAL, NOT A SAMPLE. Real obscured glass
             gathers light over a cone whose width and SHAPE vary point to
             point: a rolled rib scatters widely ACROSS its length and hardly at
             all along it, while a polished lens face barely scatters at all.
             Taking one sample and then averaging the result with a round blur
             gives the wrong kind of softness -- isotropic where the sheet is
             strongly directional -- and it is why this looked either too sharp
             or too smeared but never like glass.

             So the samples are spread along the rib NORMAL, the direction the
             rib actually scatters in, and the spread collapses on the lens
             faces where the surface is smooth. */
          let lobeR = 0;
          if (lobeAmt) {
            lobeR = lobeAmt * (1 - petal[i] * lobeFace);
          }

          /* Signed emboss: ridges catch light, grooves shade. Clamped, so
             the pattern is bold without ever going to paint. */
          const stip = stippleAmt ? hash(x * 1.7 + 11, y * 2.3 + 7) - 0.5 : 0;
          let e = detail[i] / dNorm;
          if (e > 1) e = 1; else if (e < -1) e = -1;
          if (mat.kind === 'hatchlens') {
            if (mat.hatchPitch) {
              /* The weave draws itself as line work over everything; the
                 plate's own relief keeps drawing the pebble rims underneath. */
              e = e * embossAmp + hatchTone * mat.hatchEmboss + fluteTone * fluteShade
                + rimShade * rimDark;
              if (e > 1) e = 1; else if (e < -1) e = -1;
            } else {
              /* The hatch draws itself on the ground and fades on the petal
                 faces, which is exactly how the two read in the photograph. */
              e *= embossAmp + (mat.hatchEmboss - embossAmp) * (1 - petal[i]);
            }
          } else {
            e *= embossAmp;
          }

          /* Digital's tiles are bevelled: a bright specular edge on two sides,
             a shadow on the others. Without it the mosaic reads as a change of
             infill rather than as relief cut into the glass. */
          let rim = 0;
          if (mat.kind === 'cell' && mat.rim) {
            const ux = x - Math.floor(x / cell) * cell;
            const uy = y - Math.floor(y / cell) * cell;
            if (ux < 1 || uy < 1) rim = mat.rim;
            else if (ux > cell - 2 || uy > cell - 2) rim = -mat.rim * 0.7;
          }

          const o = i * 4;
          /* `groundFlat` is a floor under the averaging that applies across the
             WHOLE pane, not just the petal faces. In the reference photograph
             no scene detail survives anywhere -- the clock is broad red, white
             and grey masses and nothing finer -- whereas ours was leaving
             brickwork, window frames and a legible blue sign readable between
             the petals. The lens faces still flatten hardest. */
          const faceMix = mat.kind === 'hatchlens'
            ? (flatGround
              ? groundFlatAmt + (faceFlatAmt - groundFlatAmt) * petal[i]
              : Math.max(mat.groundFlat || 0, petal[i]))
            : 0;
          pxSX[i] = sx;
          pxSY[i] = sy;
          pxE[i] = e;
          pxRim[i] = rim;
          pxStip[i] = stip;
          pxFace[i] = faceMix;
          pxLobeR[i] = lobeR;
          pxLobeX[i] = lobeX;
          pxLobeY[i] = lobeY;
        }
      }


      /* The only place the scene is read. `dx`/`dy` shift what is sampled
         without touching anything that describes the glass. */
      const paint = (dx, dy, maxX) => {
        /* Only the columns left of the divider are ever seen -- the clip on the
           canvas's parent throws the rest away -- so a parallax repaint stops
           there. At the default split that is a little over half the work, and
           it is free. A full render still paints everything, because the
           divider moves. */
        const lim = maxX == null ? w : Math.min(w, Math.max(1, maxX));
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < lim; x += 1) {
            const i = y * w + x;
            let sx = pxSX[i] + dx;
            let sy = pxSY[i] + dy;
            sx = sx < 0 ? 0 : sx > w - 1.001 ? w - 1.001 : sx;
            sy = sy < 0 ? 0 : sy > h - 1.001 ? h - 1.001 : sy;
            const eV = pxE[i];
            const rimV = pxRim[i];
            const stipV = pxStip[i];
            const faceMix = pxFace[i];
            const lobeR = pxLobeR[i];
            const lobeX = pxLobeX[i];
            const lobeY = pxLobeY[i];
            const o = i * 4;
            const x0 = sx | 0;
            const y0 = sy | 0;
            const fx = sx - x0;
            const fy = sy - y0;
            const p00 = (y0 * w + x0) * 4;
            const p10 = p00 + 4;
            const p01 = p00 + w * 4;
            const p11 = p01 + 4;
            const w00 = (1 - fx) * (1 - fy);
            const w10 = fx * (1 - fy);
            const w01 = (1 - fx) * fy;
            const w11 = fx * fy;
            for (let ch = 0; ch < 3; ch += 1) {
              const src = mat.kind === 'frost' ? soft : scene;
              let v = src[p00 + ch] * w00 + src[p10 + ch] * w10 + src[p01 + ch] * w01 + src[p11 + ch] * w11;
              if (lobeR > 0.15) {
                /* Four extra taps along the scattering axis, weighted so the
                   centre still dominates: enough to turn a point sample into a
                   short directional integral without four times the cost. */
                let acc = v * 2;
                let wsum = 2;
                for (let t = -2; t <= 2; t += 1) {
                  if (t === 0) continue;
                  const o = t * lobeR * 0.5;
                  let ax = sx + lobeX * o;
                  let ay = sy + lobeY * o;
                  ax = ax < 0 ? 0 : ax > w - 1.001 ? w - 1.001 : ax;
                  ay = ay < 0 ? 0 : ay > h - 1.001 ? h - 1.001 : ay;
                  const bx = ax | 0;
                  const by = ay | 0;
                  const q00 = (by * w + bx) * 4 + ch;
                  const gx2 = ax - bx;
                  const gy2 = ay - by;
                  acc += src[q00] * (1 - gx2) * (1 - gy2) + src[q00 + 4] * gx2 * (1 - gy2)
                    + src[q00 + w * 4] * (1 - gx2) * gy2 + src[q00 + w * 4 + 4] * gx2 * gy2;
                  wsum += 1;
                }
                v = acc / wsum;
              }
              if (scatter) {
                const sc = scatter[p00 + ch] * w00 + scatter[p10 + ch] * w10
                  + scatter[p01 + ch] * w01 + scatter[p11 + ch] * w11;
                v += (sc - v) * 0.75;
              }
              if (faceMix) {
                const f = flat[p00 + ch] * w00 + flat[p10 + ch] * w10 + flat[p01 + ch] * w01 + flat[p11 + ch] * w11;
                if (flatGround) {
                  const g = flatGround[p00 + ch] * w00 + flatGround[p10 + ch] * w10
                    + flatGround[p01 + ch] * w01 + flatGround[p11 + ch] * w11;
                  /* ALMOST SEE-THROUGH. A flat wash alone made the pebbles
                     opaque discs; in the reference the red behind clearly tints
                     them and each carries its own soft gradient. `washMix` is
                     how much of the pebble is its own flat average and how much
                     is the softened scene -- enough gradient to read as glass,
                     not enough detail to read as a picture. */
                  const pw = pebbleWash && pebbleWash[i * 3 + ch] > 0
                    ? pebbleWash[i * 3 + ch] * washMix + f * (1 - washMix)
                    : f;
                  v += (g + (pw - g) * petal[i] - v) * faceMix;
                } else {
                  v += (f - v) * faceMix;
                }
              }
              if (groundAmp) {
                /* The fine screened ground between lens elements: colour
                   passes, detail does not. */
                const g = (1 - Math.min(1, Math.abs(detail[i]) / dNorm)) * groundAmp;
                v += (240 - v) * g * 0.35;
              }
              /* Moulded relief SCATTERS ambient light, so it always reads
                 lighter than what is behind it -- bright motifs even over a dark
                 object. A symmetric signed emboss printed black strokes over
                 foliage and read as a decal; the negative lobe is therefore
                 heavily damped rather than mirrored. */
              v += eV > 0 ? (255 - v) * eV : v * eV * shadeAmp;
              if (stippleAmt) {
                /* Cassini's faces are not polished. At native pixels the
                   reference's pebbles carry a fine granular etch, and on the
                   ground that grain is the STRONGEST texture present -- finest
                   band rms 32-34 there against 22 on a face. Rendering the
                   faces smooth and leaning on blur to obscure is what made this
                   look soft; the real sheet obscures with texture and stays
                   crisp everywhere. */
                const st = stipV * stippleAmt * (1 - petal[i] * stippleFace);
                v += st > 0 ? (255 - v) * st : v * st;
              }
              if (domeAmt && (ovalDome || dome)) {
                /* Only on the faces: the ground is a screen, not a lens. */
                const dv = (ovalDome ? ovalDome[i] : dome[i]) * domeAmt * petal[i];
                v += dv > 0 ? (255 - v) * dv : v * dv;
              }
              if (petalPale) {
                /* A frosted pebble scatters light forward, so it sits PALER
                   than the hatched ground around it. That difference, not an
                   outline, is what makes the petals read at a glance.

                   NO RIM DARKENING HERE, and that is deliberate. Subtracting on
                   the slope of the petal field drew a dark ring round every pale
                   blob, and a pale blob inside a dark ring is a contour: the
                   pane came out looking like a topographic map. Isolating the
                   terms one at a time showed the rings were entirely this and
                   not the lens displacement or the flattening -- with the lift
                   switched off they vanished, with the lens cut to a quarter
                   they did not. The reference has no such ring; its pebbles just
                   sit paler, with the edge left to the lens. */
                v += (255 - v) * petal[i] * petalPale;
              }
              if (rimV) v += rimV > 0 ? (255 - v) * rimV : v * rimV;
              if (veil) {
                /* A dense screen scatters over a wide angle, so the ground
                   transmits diffuse light and reads MILKY -- pale almost
                   regardless of what is behind it -- while a pebble is a lens
                   and passes its wash through. `groundVeil` is that difference.
                   Without it the ground took its tone straight from the scene
                   and went dark green over foliage, where the reference's stays
                   pale. */
                const vl = groundVeil
                  ? veil + (groundVeil - veil) * (1 - petal[i])
                  : veil;
                v += (250 - v) * vl;
              }
              if (knee) {
                /* SOFT HIGHLIGHT ROLLOFF. Measured against all three references:
                   they clip pure white on 0.01-0.03% of pixels, ours on 1.7%.
                   Real glass has no mechanism that returns more light than fell
                   on it, but this renderer stacks several positive terms --
                   relief, dome, petal paleness, the rib crown, the veil -- each
                   of which adds a fraction of the REMAINING headroom, so bright
                   areas pile up on 255 and every highlight added after that is
                   invisible. Rolling the top off asymptotically keeps the
                   crowns separable, and it is a prerequisite for giving the ribs
                   any more specular definition. */
                if (v > knee) v = knee + (kCeil - knee) * (1 - Math.exp((knee - v) / (kCeil - knee)));
              }
              dst[o + ch] = v;
            }
            dst[o + 3] = 255;

          }
        }
      };

      paint(0, 0);
      glassRepaint = paint;
      glassOut = out;

      if (token !== renderToken) return;
      if (!glassCanvas) {
        glassCanvas = document.createElement('canvas');
        glassCanvas.className = 'fg-obscure-stage__optics';
        glassCanvas.setAttribute('aria-hidden', 'true');
        glassLayer.appendChild(glassCanvas);
      }
      glassCanvas.width = w;
      glassCanvas.height = h;
      glassCanvas.getContext('2d').putImageData(out, 0, 0);
      stage.dataset.glassRender = 'canvas';
    } catch (error) {
      stage.dataset.glassRender = 'css';
    }
  };

  const activateBackground = (name) => {
    const image = name === 'house' ? stage.dataset.houseImage : stage.dataset.catImage;
    if (image) {
      stage.style.setProperty('--scene-image', `url("${image}")`);
    }

    stage.dataset.activeBackground = name;
    /* The pressed state IS the label here -- the buttons are icon-only and
       carry their own screen-reader text, so nothing needs rewriting, only
       marking. */
    backgroundOptions.forEach((option) => {
      option.setAttribute('aria-pressed', option.dataset.fgObscureBackground === name ? 'true' : 'false');
    });
    renderGlass();
  };

  const activate = (button) => {
    const texture = button.dataset.texture || '';
    const name = button.dataset.name || 'Obscured glass';
    const key = button.dataset.key || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const privacy = button.dataset.privacy || '0';
    const copy = button.dataset.copy || '';

    buttons.forEach((option) => {
      const active = option === button;
      option.classList.toggle('is-active', active);
      option.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (texture) {
      stage.style.setProperty('--active-texture', texture);
      /* Photographed patterns carry their own scale; a gradient does not need one.
         Without this the stage kept whichever size the previous pattern set, so
         switching from Reeded to anything else left the new texture pinned at
         Reeded's 274px. */
      stage.style.setProperty('--active-texture-size', button.dataset.size || 'cover');
    }

    stage.style.setProperty('--privacy', privacy);
    stage.dataset.activeGlass = key;
    renderGlass();
    if (nameTarget) nameTarget.textContent = name;
    if (privacyTarget) privacyTarget.textContent = privacy === '0' ? 'Decorative texture' : `Privacy ${privacy}`;
    if (copyTarget) copyTarget.textContent = copy;
  };

  /* FILTER BY PRIVACY LEVEL. `buttons` holds BOTH lists -- the desktop rail and
     the mobile picker render the same textures -- so the count has to be of
     distinct patterns, not of buttons, or it reads double.

     Hidden with a class rather than the `hidden` property: these buttons are
     given a `display` by the stylesheet, and an author `display` beats the UA
     sheet's `[hidden]` rule, so `el.hidden = true` would leave them on screen.
     That trap has already cost this codebase the case-study archives, the
     repairs drawings and the bi-fold rail controls. */
  /* SAY THE LEVEL ONCE. Owner, 2026-08-30: "it also repeats 'privacy' too
     much". Filtered to 2, the rail read: "Narrow the list by privacy level",
     a pressed `2` chip, then `Privacy 2` on all four cards, then `PRIVACY 2`
     in the readout — six statements of one fact, four of which cannot be
     anything else because the filter is what put those cards on screen.

     The per-card line is dropped whenever a level is pressed and comes back
     when the filter is cleared, where it is the only thing distinguishing a
     privacy 5 from a privacy 1 in a list of twenty-one. Hidden in CSS off this
     class rather than by emptying the element, so the text stays in the
     accessibility tree for anyone not looking at the chip. */
  const applyPrivacyFilter = (level) => {
    /* On the ROOT, not on `.fg-obscure-options`. Below 861px the visible list is
       `.fg-obscure-mobile-picker`, a different element that carries its own copy
       of all twenty-one patterns, so a class on the options block hid nothing on
       a phone — which is where the repetition is worst, the cards sitting
       directly under the chip row. */
    visualiser.classList.toggle('is-level-filtered', level !== 'all');
    const shown = new Set();
    let firstVisible = null;
    buttons.forEach((option) => {
      const match = level === 'all' || (option.dataset.privacy || '0') === level;
      option.classList.toggle('is-filtered-out', !match);
      if (match) {
        shown.add(option.dataset.key || option.dataset.name || '');
        if (!firstVisible) firstVisible = option;
      }
    });

    privacyOptions.forEach((option) => {
      option.setAttribute('aria-pressed', option.dataset.fgObscurePrivacy === level ? 'true' : 'false');
    });

    if (filterCount) {
      filterCount.textContent = shown.size === 1 ? '1 pattern' : `${shown.size} patterns`;
    }

    /* If the filter hides whatever the stage is showing, move the stage rather
       than leaving the pane on a pattern the list no longer offers. */
    const activeKey = stage.dataset.activeGlass || '';
    const activeStillListed = buttons.some((option) => (
      (option.dataset.key || '') === activeKey && !option.classList.contains('is-filtered-out')
    ));
    if (!activeStillListed && firstVisible) activate(firstVisible);
  };

  /* THE LEVELS TOGGLE, because there is no longer an `All` segment to go back
     to. Owner instruction, 2026-08-30. Pressing the level that is already
     pressed clears the filter; without that the list could be narrowed and
     never widened again, which is the failure this change would otherwise
     have shipped. `applyPrivacyFilter('all')` then matches no button, so all
     five come up unpressed, which is the correct reading of "not filtered". */
  privacyOptions.forEach((option) => {
    option.addEventListener('click', () => {
      const level = option.dataset.fgObscurePrivacy || 'all';
      const already = option.getAttribute('aria-pressed') === 'true';
      applyPrivacyFilter(already ? 'all' : level);
    });
  });

  buttons.forEach((button) => {
    button.addEventListener('click', () => activate(button));
    button.addEventListener('keydown', (event) => {
      if (!['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      activate(button);
    });
  });

  /* OPENS ON PRIVACY 5, owner instruction 2026-08-30. It used to open with no
     level pressed and all twenty-one patterns listed, which is the `all` state
     the `All` button was removed for -- the segment was gone but the state it
     selected was still what you landed on.

     5 is the right default rather than an arbitrary one: it is what someone
     searching privacy glass is after, and it is the level of `cotswold`, which
     the markup already sets as `data-active-glass`. So the pane keeps the glass
     it renders on load and the list simply narrows around it -- no first-paint
     swap, and `applyPrivacyFilter`'s own "activate the first visible" fallback
     never fires here. Change one of those two and check the other. */
  applyPrivacyFilter('5');

  renderGlass();

  splitControl?.addEventListener('input', () => {
    setSplit(splitControl.value);
  });

  /* Dragging, rather than tapping a position.
     The divider is an `<input type="range">` stretched invisibly across the whole
     stage. On iOS that only drags when the touch starts on the thumb; a touch
     anywhere else jumps the value once and then does nothing, which is exactly
     the "you have to click the position" the owner reported.

     So the gesture is handled here, and the input keeps its value in sync for
     keyboard and assistive tech. The stage keeps `touch-action: pan-y`, so a
     vertical drag still scrolls the page: only horizontal movement is claimed,
     and only once it clearly beats the vertical, so a scroll that happens to
     start on the visualiser is not stolen from the reader. */
  const splitFromEvent = (event) => {
    const rect = viewport.getBoundingClientRect();
    if (!rect.width) return null;
    return clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
  };

  const applySplit = (value) => {
    setSplit(value);
    if (splitControl) splitControl.value = String(Math.round(value));
  };

  let dragId = null;
  let dragStart = null;
  let dragLocked = false;

  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragId = event.pointerId;
    dragStart = { x: event.clientX, y: event.clientY };
    // A mouse press is unambiguous and grabs at once. A touch has to prove it is
    // horizontal first, or vertical scrolling breaks.
    dragLocked = event.pointerType === 'mouse';
    if (dragLocked) {
      const value = splitFromEvent(event);
      if (value !== null) applySplit(value);
    }
  });

  viewport.addEventListener('pointermove', (event) => {
    if (dragId !== event.pointerId || !dragStart) return;

    if (!dragLocked) {
      const dx = Math.abs(event.clientX - dragStart.x);
      const dy = Math.abs(event.clientY - dragStart.y);
      if (dx < 6 || dx <= dy) return;
      dragLocked = true;
      if (viewport.setPointerCapture) viewport.setPointerCapture(event.pointerId);
    }

    const value = splitFromEvent(event);
    if (value === null) return;
    if (event.cancelable) event.preventDefault();
    applySplit(value);
  });

  const endDrag = (event) => {
    if (dragId !== event.pointerId) return;
    // A tap that never became a drag still positions the divider, which is what
    // the page already did and is worth keeping.
    if (!dragLocked && dragStart) {
      const value = splitFromEvent(event);
      if (value !== null) applySplit(value);
    }
    dragId = null;
    dragStart = null;
    dragLocked = false;
  };

  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);

  backgroundOptions.forEach((option) => {
    option.addEventListener('click', () => {
      activateBackground(option.dataset.fgObscureBackground);
    });
  });

  activateBackground(backgroundNames[0]);
  setSplit(splitControl?.value || 54);
});

/* Notan magnetic integral blind visualiser.
 *
 * Draws one glazed unit face on and fully straight, with the blind rendered
 * from its geometry rather than from photography. Face on is what makes a 2D
 * canvas sufficient: with no perspective a slat projects to a plain rectangle
 * of height `slat * |sin phi| + thickness * |cos phi|`, which is exact. Nine
 * colours against a continuous tilt and a continuous lift is also far past
 * what a sprite sheet can hold, so it has to be drawn.
 *
 * Two caches carry the cost. The garden behind the glass is rendered small,
 * blown back up to soften it, and kept until the box resizes. The blind is one
 * tile, being a slat and the gap under it, rebuilt only when the tilt, the
 * colour or the size actually change and then stamped once per slat. A frame
 * that only moves the lift therefore reuses the tile it already had.
 */
document.querySelectorAll('[data-fg-blind-visualiser]').forEach((root) => {
  const canvas = root.querySelector('[data-fg-blind-canvas]');
  const stage = root.querySelector('.fg-blind-visualiser__stage');
  const tiltInput = root.querySelector('[data-fg-blind-tilt]');
  const liftInput = root.querySelector('[data-fg-blind-lift]');
  const readout = root.querySelector('[data-fg-blind-readout]');
  const colourButtons = [...root.querySelectorAll('[data-fg-blind-colour]')];

  if (!canvas || !stage || !tiltInput || !liftInput || !colourButtons.length) return;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  /* Millimetres. A window sash rather than a door leaf, because at door
     height the slats fall below two pixels each and the tilt stops reading. */
  const GLASS_W = 520;
  const GLASS_H = 700;
  const SLAT = 12.5;
  const SLAT_T = 0.18;
  const PITCH = 11.9;
  /* HOW TIGHTLY THE SLATS NEST WHEN THE BLIND IS RAISED. Owner, 2026-08-30:
     "when they bunch up, they end about half as small irl."

     2.15 stacked the 52 slats into 112mm, nearly a fifth of the 626mm drop and
     TWELVE times the 0.18mm thickness of a slat -- far more air than a bunched
     venetian actually holds. 1.08 puts the stack at 56mm, which is six times
     the slat thickness: enough for the crown of a curved slat and the ladder
     tape between them, and inside the 45-60mm stack manufacturers quote for a
     12.5mm slat over this sort of drop.

     This is the pitch of the BUNCH, not of the hanging blind -- PITCH above is
     the spacing while the blind is down and is unaffected. */
  const STACK_PITCH = 1.08;
  const RAIL = 15;
  /* The Notan profile: the colour matched frame sealed inside the glass that
     the blind hangs in and that the two magnets run on. Notan describe it as a
     slim 30mm fully symmetrical profile, so it borders the glass on all four
     sides rather than only capping the head. */
  /* uPVC section, from the owner's photograph of the showroom unit: an outer
     frame face, a shadow groove, the sash face, a second groove, then the
     glazing bead. Anthracite, because that is the unit the reference shows and
     because the hardware inside the glass is matched to the frame rather than
     to the slats. */
  /* Slimmer than the showroom sample it was drawn from, deliberately. The
     blind's own cassette is fifty millimetres a side, and at the sample's full
     section the two borders together swallowed the glass. The window is the
     surround here; the blind unit is the subject. */
  const OUTER = 14;
  const GROOVE = 2;
  const SASH = 11;
  const BEAD = 6;
  const FRAME = OUTER + GROOVE + SASH + GROOVE + BEAD;
  const UPVC = { r: 56, g: 62, b: 66 };
  /* The warm edge spacer round the sealed unit, the blind's own head, and the
     rail the two magnets run on. The rail is slim and sits near the right of
     the glass; there is no wide colour matched border, which an earlier pass
     had wrongly drawn all the way round. */
  /* The blind's own framework inside the sealed unit. It is a U: two side
     members and a head, and nothing along the bottom, where the blind's bottom
     rail simply comes to rest on the edge of the glass. The magnets run on the
     right hand member and overhang it, which is what the reference photograph
     shows. Anthracite, matched to the window frame. */
  const CASSETTE = 50;
  const SPACER = 9;
  /* The cassette head is the head, so there is no separate rail band under it.
     Both are the slat colour now, and drawing two made one flat slab. */
  const HEADRAIL = 0;
  /* The slim rail at the inner edge of the frame, at the boundary with the
     clear, that the two magnets slot onto. */
  const RAIL_W = 11;
  /* The two are not the same size. On the real unit the lift magnet is
     noticeably longer than the tilt one, about half as long again, and both
     are wider than the earlier photographs suggested: those were shot at a
     steep angle, which foreshortens the width and not the length. */
  const MAGNET_W = 28;
  const MAGNET_H_TILT = 58;
  const MAGNET_H_LIFT = 95;
  const UNIT_W = GLASS_W + FRAME * 2;
  const UNIT_H = GLASS_H + FRAME * 2;
  const BLIND_W = GLASS_W - CASSETTE * 2;
  const BLIND_H = GLASS_H - CASSETTE - SPACER;
  const DROP = BLIND_H - HEADRAIL - RAIL;
  const SLAT_COUNT = Math.floor(DROP / PITCH);
  /* Real tilt mechanisms stop short of ninety degrees. Stopping at seventy
     eight also trims most of the dead zone at each end of the slider, where
     the slats have already overlapped and further rotation changes nothing. */
  const MAX_TILT = (78 * Math.PI) / 180;

  const smooth = (start, end, value) => {
    const amount = clamp((value - start) / (end - start || 0.0001));
    return amount * amount * (3 - 2 * amount);
  };
  const toRgb = (hex) => {
    const raw = String(hex || '').replace('#', '');
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    const n = Number.parseInt(full, 16);
    return Number.isFinite(n) ? { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 } : { r: 255, g: 255, b: 255 };
  };
  const mixRgb = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
  const paint = (c, k, add = 0, alpha = 1) => `rgba(${clamp(Math.round(c.r * k + add), 0, 255)},${clamp(Math.round(c.g * k + add), 0, 255)},${clamp(Math.round(c.b * k + add), 0, 255)},${alpha})`;

  const swatches = colourButtons.map((button) => ({
    face: toRgb(button.dataset.hex),
    back: toRgb(button.dataset.reverse || button.dataset.hex),
    metallic: button.dataset.metallic === '1',
    glitter: button.dataset.glitter === '1',
    name: button.dataset.name || 'Slat colour',
    code: button.dataset.code || '',
  }));

  let activeIndex = Math.max(0, colourButtons.findIndex((button) => button.classList.contains('is-active')));
  let shownFace = { ...swatches[activeIndex].face };
  let shownBack = { ...swatches[activeIndex].back };
  let shownMetallic = swatches[activeIndex].metallic ? 1 : 0;
  let shownGlitter = swatches[activeIndex].glitter ? 1 : 0;

  let tiltTarget = Number.parseFloat(tiltInput.value);
  let liftTarget = Number.parseFloat(liftInput.value);
  let tilt = tiltTarget;
  let lift = liftTarget;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let scene = null;
  let sceneKey = '';
  let tile = null;
  let tileKey = '';
  let unitChrome = null;
  let chromeKey = '';
  let grain = null;
  let frame = 0;
  let visible = true;
  let dragging = null;
  let focused = null;
  const grabs = new Map();
  root.querySelectorAll('[data-fg-blind-grab]').forEach((grab) => {
    grabs.set(grab.dataset.fgBlindGrab, grab);
  });

  /* The first-use coach: one label per magnet, pinned to it by `placeGrabs` and
     taken away the moment either magnet is worked. */
  const coach = root.querySelector('[data-fg-blind-coach]');
  const coachParts = new Map([['tilt', {}], ['lift', {}]]);
  [['fgBlindCoachFor', 'tip'], ['fgBlindCoachMark', 'mark'],
    ['fgBlindCoachGhost', 'ghost'], ['fgBlindCoachHand', 'hand']].forEach(([key, part]) => {
    root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`).forEach((el) => {
      const which = el.dataset[key];
      if (coachParts.has(which)) coachParts.get(which)[part] = el;
    });
  });
  let coached = false;
  const dismissCoach = () => {
    if (coached) return;
    coached = true;
    root.classList.add('is-coached');
  };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* A hanging blind is not a grating. Real slats sit a fraction off pitch and
     catch fractionally different amounts of light, and without that the render
     reads as a printed pattern no matter how good the shading is. Computed
     once from the index rather than from Math.random, so a slat keeps the same
     character between frames instead of shimmering.

     The amounts applied at the draw site are deliberately small. The first
     pass was four times stronger and read as damage rather than as hang. It
     is a fine line: none at all is a printed rule, too much is a bent blind. */
  const wobble = Array.from({ length: SLAT_COUNT }, (unused, i) => {
    const n = Math.sin(i * 12.9898) * 43758.5453;
    const m = Math.sin(i * 78.233 + 1.7) * 12345.6789;
    const r = Math.sin(i * 39.4271 + 4.1) * 24634.6345;
    return {
      offset: (n - Math.floor(n)) - 0.5,
      gain: (m - Math.floor(m)) - 0.5,
      lean: (r - Math.floor(r)) - 0.5,
    };
  });

  /* The garden is drawn at an eighth of the size and scaled back up. That is the
     blur: it costs one upscale instead of a filter pass, it is supported
     everywhere, and the softness it produces is the depth of field a real
     camera focused on the blind would give the garden behind it anyway. */
  const buildScene = (w, h) => {
    const sw = Math.max(28, Math.round(w / 8));
    const sh = Math.max(28, Math.round(h / 8));
    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const g = small.getContext('2d');
    if (!g) return null;

    const sky = g.createLinearGradient(0, 0, 0, sh * 0.7);
    sky.addColorStop(0, '#bcdcf0');
    sky.addColorStop(0.5, '#e4f0f7');
    sky.addColorStop(1, '#f4f7ea');
    g.fillStyle = sky;
    g.fillRect(0, 0, sw, sh);

    const sun = g.createRadialGradient(sw * 0.74, sh * 0.08, 0, sw * 0.74, sh * 0.08, sw * 1.1);
    sun.addColorStop(0, 'rgba(255,254,246,1)');
    sun.addColorStop(0.4, 'rgba(255,252,238,0.5)');
    sun.addColorStop(1, 'rgba(255,252,238,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, sw, sh);

    const horizon = sh * 0.66;
    /* Three summed sines give a canopy that reads as trees without any of
       them being recognisable, which is the point once it is this soft. */
    g.beginPath();
    g.moveTo(0, sh);
    g.lineTo(0, horizon);
    for (let x = 0; x <= sw; x += 1) {
      const t = x / sw;
      const canopy = Math.sin(t * 8.3) * 0.5 + Math.sin(t * 19.7 + 1.3) * 0.3 + Math.sin(t * 37.1 + 2.6) * 0.17;
      g.lineTo(x, horizon - sh * 0.16 * (0.5 + canopy * 0.5));
    }
    g.lineTo(sw, sh);
    g.closePath();
    const trees = g.createLinearGradient(0, horizon - sh * 0.24, 0, horizon + sh * 0.02);
    trees.addColorStop(0, '#b6c99b');
    trees.addColorStop(0.55, '#96b177');
    trees.addColorStop(1, '#7b9761');
    g.fillStyle = trees;
    g.fill();

    const lawn = g.createLinearGradient(0, horizon, 0, sh);
    lawn.addColorStop(0, '#adc484');
    lawn.addColorStop(0.5, '#9cb673');
    lawn.addColorStop(1, '#87a25f');
    g.fillStyle = lawn;
    g.fillRect(0, horizon, sw, sh - horizon);

    const paving = g.createLinearGradient(0, sh * 0.88, 0, sh);
    paving.addColorStop(0, 'rgba(214,204,186,0)');
    paving.addColorStop(1, 'rgba(220,211,193,0.92)');
    g.fillStyle = paving;
    g.fillRect(0, sh * 0.88, sw, sh * 0.12);

    /* Dapple. At this blur nothing in a real garden survives as shape, but the
       uneven pools of light and shade do, and a smooth gradient without them
       is the tell that the view was generated rather than photographed. */
    const dapple = [
      [0.18, 0.78, 0.3, 'rgba(255,252,232,0.5)'], [0.62, 0.86, 0.34, 'rgba(72,92,54,0.34)'],
      [0.86, 0.72, 0.26, 'rgba(255,250,226,0.42)'], [0.34, 0.94, 0.24, 'rgba(84,104,62,0.3)'],
      [0.08, 0.62, 0.22, 'rgba(96,116,74,0.32)'], [0.5, 0.7, 0.2, 'rgba(255,253,238,0.34)'],
    ];
    dapple.forEach(([x, y, r, colour]) => {
      const pool = g.createRadialGradient(sw * x, sh * y, 0, sw * x, sh * y, sw * r);
      pool.addColorStop(0, colour);
      pool.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = pool;
      g.fillRect(0, 0, sw, sh);
    });

    const render = (target, veil) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w));
      c.height = Math.max(1, Math.round(h));
      const f = c.getContext('2d');
      if (!f) return null;
      f.imageSmoothingEnabled = true;
      f.imageSmoothingQuality = 'high';
      f.drawImage(target, 0, 0, c.width, c.height);
      /* A camera exposed for the room blows the garden out. Without this veil
         the slats read as darker than the view rather than silhouetted by it. */
      f.fillStyle = `rgba(255,255,255,${veil})`;
      f.fillRect(0, 0, c.width, c.height);
      return c;
    };

    /* A second, far coarser copy of the same garden. Added back over the
       finished blind with `lighter`, it is the veiling glare a bright exterior
       throws across dark slats: light spilling out of the gaps and washing the
       aluminium next to them. It is the difference between a diagram of a
       blind and a photograph of one, and because it is the scene rather than a
       readback of the canvas it costs one cached drawImage rather than a
       getImageData every frame. */
    const hazeW = Math.max(8, Math.round(sw / 3));
    const hazeH = Math.max(8, Math.round(sh / 3));
    const haze = document.createElement('canvas');
    haze.width = hazeW;
    haze.height = hazeH;
    const hz = haze.getContext('2d');
    if (hz) {
      hz.imageSmoothingEnabled = true;
      hz.drawImage(small, 0, 0, hazeW, hazeH);
    }

    return { view: render(small, 0.14), haze: render(haze, 0.26) };
  };

  const buildGrain = () => {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) return null;
    const data = g.createImageData(size, size);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = 118 + Math.random() * 24;
      data.data[i] = v;
      data.data[i + 1] = v;
      data.data[i + 2] = v;
      data.data[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    return c;
  };

  /* One tile: the slat, then the gap beneath it, at three times the height so
     the fractional pitch lands with clean antialiasing when it is stamped. */
  const buildTile = (face, back, metallic, glitter, phi, pitchPx, slatPx) => {
    const ss = 3;
    /* A glitter finish needs a wide tile. The tile is stretched to the width of
       the blind, so on the usual 96 a one pixel fleck comes out as a four pixel
       horizontal smear, which reads as a scratch rather than a flake. */
    const W = glitter ? 480 : 96;
    const H = Math.max(3, Math.round(pitchPx * ss));
    const bandH = clamp(slatPx * ss, 0.5, H);
    const gapH = H - bandH;
    const openness = clamp((pitchPx - slatPx) / pitchPx, 0, 1);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    if (!g) return null;

    if (gapH > 0.5) {
      /* The gap is not empty: the slat above shades the top of it and the
         slat below catches light at the bottom of it. Kept light on purpose.
         An earlier pass used nearly half black here and it read as a painted
         stripe, because in life the gap is the brightest thing on the window
         and the slat is what is dark. */
      const shadow = g.createLinearGradient(0, bandH, 0, H);
      shadow.addColorStop(0, 'rgba(24,26,22,0.24)');
      shadow.addColorStop(0.45, 'rgba(24,26,22,0.03)');
      shadow.addColorStop(1, 'rgba(24,26,22,0.14)');
      g.fillStyle = shadow;
      g.fillRect(0, bandH, W, gapH);

      /* On a two sided slat the outward face shows as a sliver through the
         gap, on whichever side the tilt turns it towards. Absent a reverse
         colour this paints the same colour it already is and disappears. */
      const reveal = clamp(Math.abs(Math.sin(phi)) * 0.85, 0, 1) * openness;
      const sliver = gapH * reveal * 0.5;
      if (sliver > 0.4) {
        const top = phi < 0;
        const y = top ? bandH : H - sliver;
        const edge = g.createLinearGradient(0, y, 0, y + sliver);
        edge.addColorStop(top ? 0 : 1, paint(back, 0.5, 0, 0.92));
        edge.addColorStop(top ? 1 : 0, paint(back, 0.72, 0, 0));
        g.fillStyle = edge;
        g.fillRect(0, y, W, sliver);
      }
    }

    /* The room side of a slat is always turned away from an exterior sun, so
       there is no direct term at all. What lights it is room ambient, which
       tracks how square the slat is to the room, plus light coming through the
       gap and bouncing off the slat below onto its lower edge. */
    const crown = 0.2;
    const lean = Math.sign(phi) || 1;
    const specPos = 0.5 - 0.42 * Math.sin(phi);
    const specStrength = metallic ? 0.5 : 0.16;
    const facing = Math.abs(Math.sin(phi));
    /* The gap sits below the slat, so the edge turned towards it is the lower
       one, and that is the edge the sky wraps around. Leaning the other way
       moves the bright edge to the top. Splitting it this way is what stops
       every slat reading as a symmetrical painted bar. */
    const bright = lean > 0 ? 1 : 0;

    const luminanceAt = (v) => {
      const u = (v - 0.5) * 2;
      const local = Math.abs(Math.sin(phi + crown * u * lean));
      /* Room ambient. The exterior sun is behind the blind and never reaches
         the room face directly, so this is the whole of the base term. */
      let k = 0.4 + 0.42 * local;
      /* Sky through the gap, bouncing off the slat below onto this one. */
      k += 0.4 * openness * smooth(0.34, 1, bright ? v : 1 - v);
      /* The crown is convex to the room, so its middle turns furthest towards
         the light in the room and reads a touch brighter than either edge. */
      k += 0.1 * Math.cos((v - 0.5) * Math.PI);
      k -= 0.1 * smooth(0.55, 0, bright ? v : 1 - v) * (1 - openness * 0.5);
      return k;
    };
    /* The edge is two tenths of a millimetre thick and sits against a blown
       out sky, so it scatters a fringe. It is the single detail that stops the
       blind reading as flat bands of colour.
       It has to fall away as the slat gets lighter. The fringe is the contrast
       between the scatter and the body of the slat, and a white slat is
       already as bright as the sky behind it, so there is nothing to see. Left
       flat, it blew White, Cream and Metallic Silver out until all three read
       as the same pale wash and the blind looked see through when its slats
       were seventy per cent overlapped. */
    const faceLum = (0.2126 * face.r + 0.7152 * face.g + 0.0722 * face.b) / 255;
    const contrast = 1 - faceLum * 0.82;
    const fringeAt = (v) => {
      const lit = bright ? smooth(0.7, 1, v) : smooth(0.3, 0, v);
      return lit * (0.16 + 0.52 * openness) * (0.3 + 0.7 * facing) * contrast;
    };
    const highlightAt = (v) => {
      const spec = Math.exp(-((v - specPos) ** 2) / 0.02) * specStrength * contrast;
      return (spec + fringeAt(v) * 0.5) * 205;
    };

    const grad = g.createLinearGradient(0, 0, 0, bandH);
    const steps = 13;
    for (let i = 0; i < steps; i += 1) {
      const v = i / (steps - 1);
      /* The fringe thins the slat rather than painting over it. Scattering
         round an edge that thin is partial occlusion, so letting the scene
         through is both what happens and what makes it look photographed: the
         highlight comes out sky coloured at the head of the pane and green
         down where the lawn is, instead of the same white rule fifty times. */
      grad.addColorStop(v, paint(face, luminanceAt(v), highlightAt(v), 1 - fringeAt(v) * 0.62));
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, W, bandH);

    /* Metallic Silver and Rose Gold are flake finishes: the real slats sparkle
       plainly in the owner's photograph of the sample card, and painted flat
       they read as plastic. Deterministic from the index rather than
       `Math.random`, or the flecks would jump on every rebuild and the blind
       would crawl while a slider moved. */
    if (glitter && bandH > 1.5) {
      const flecks = Math.round(W * bandH * 0.05);
      for (let i = 0; i < flecks; i += 1) {
        const nx = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
        const ny = Math.sin(i * 78.233 + 2.7) * 12345.6789;
        const nb = Math.sin(i * 39.4271 + 5.3) * 24634.6345;
        const x = (nx - Math.floor(nx)) * W;
        const y = (ny - Math.floor(ny)) * bandH;
        const bright = nb - Math.floor(nb);
        g.fillStyle = bright > 0.34
          ? `rgba(255,255,255,${(0.18 + bright * 0.5).toFixed(3)})`
          : `rgba(24,20,14,${(0.1 + bright * 0.4).toFixed(3)})`;
        g.fillRect(x, y, 1, Math.max(0.7, ss * 0.34));
      }
    }

    return { canvas: c, ss };
  };

  /* Everything that is not the blind. `glass` is the tint, the sheen and the
     vignette at glass size; `frame` is the aluminium, its mitres and the
     rebate shadow it throws, at canvas size and transparent everywhere else.
     An aluminium frame needs three bands rather than one flat fill, because
     what identifies a real one at a glance is the step down from the outer
     face to the glazing bead and the shadow that step drops onto the glass.
     Mitres go in at forty five degrees for the same reason: butt joints read
     as a box drawn round a picture. */
  const buildChrome = (L) => {
    const glass = document.createElement('canvas');
    glass.width = Math.max(1, Math.round(L.glassW));
    glass.height = Math.max(1, Math.round(L.glassH));
    const gg = glass.getContext('2d');
    if (gg) {
      const w = glass.width;
      const h = glass.height;
      gg.fillStyle = 'rgba(196,212,222,0.07)';
      gg.fillRect(0, 0, w, h);
      const sheen = gg.createLinearGradient(0, 0, w * 1.15, h * 0.8);
      sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
      sheen.addColorStop(0.34, 'rgba(255,255,255,0.05)');
      sheen.addColorStop(0.52, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
      gg.fillStyle = sheen;
      gg.fillRect(0, 0, w, h);
      const vignette = gg.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(8,11,14,0.13)');
      gg.fillStyle = vignette;
      gg.fillRect(0, 0, w, h);
    }

    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = Math.max(1, Math.round(width));
    frameCanvas.height = Math.max(1, Math.round(height));
    const f = frameCanvas.getContext('2d');
    if (!f) return { glass, frame: null };

    /* Anthracite uPVC, built from the owner's photograph of the showroom unit
       rather than as a bezel. What identifies it is the stepped section: an
       outer frame face, a shadow groove, the sash face, a second groove, then a
       bead curving down to the glass, with every band mitred at forty five
       degrees through the corners and carrying a soft highlight along its top
       edge. A flat rectangle in the same colour reads as a picture frame. */
    const bands = [
      { depth: OUTER, top: 0.78, face: 1.24, bottom: 0.92, dome: true },
      { depth: GROOVE, top: 0.24, face: 0.3, bottom: 0.4 },
      { depth: SASH, top: 0.86, face: 1.1, bottom: 0.78, dome: true },
      { depth: GROOVE, top: 0.22, face: 0.28, bottom: 0.38 },
      { depth: BEAD, top: 1.04, face: 0.82, bottom: 0.46, dome: true },
    ];

    const tone = (k) => paint(UPVC, k);
    let inset = 0;

    bands.forEach((band) => {
      const d = band.depth * L.scale;
      const x0 = L.x + inset;
      const y0 = L.y + inset;
      const w0 = L.unitW - inset * 2;
      const h0 = L.unitH - inset * 2;

      /* Each band is a ring. Painting it as four trapezia mitred at the
         corners is what puts the diagonal joint lines in, which is the single
         clearest sign that this is an extruded frame and not a border. */
      const ring = (side) => {
        f.beginPath();
        if (side === 'top') {
          f.moveTo(x0, y0); f.lineTo(x0 + w0, y0); f.lineTo(x0 + w0 - d, y0 + d); f.lineTo(x0 + d, y0 + d);
        } else if (side === 'bottom') {
          f.moveTo(x0, y0 + h0); f.lineTo(x0 + w0, y0 + h0); f.lineTo(x0 + w0 - d, y0 + h0 - d); f.lineTo(x0 + d, y0 + h0 - d);
        } else if (side === 'left') {
          f.moveTo(x0, y0); f.lineTo(x0, y0 + h0); f.lineTo(x0 + d, y0 + h0 - d); f.lineTo(x0 + d, y0 + d);
        } else {
          f.moveTo(x0 + w0, y0); f.lineTo(x0 + w0, y0 + h0); f.lineTo(x0 + w0 - d, y0 + h0 - d); f.lineTo(x0 + w0 - d, y0 + d);
        }
        f.closePath();
      };

      const shade = (side, from, to, vertical) => {
        const grad = vertical
          ? f.createLinearGradient(0, side === 'bottom' ? y0 + h0 : y0, 0, side === 'bottom' ? y0 + h0 - d : y0 + d)
          : f.createLinearGradient(side === 'right' ? x0 + w0 : x0, 0, side === 'right' ? x0 + w0 - d : x0 + d, 0);
        grad.addColorStop(0, tone(from));
        if (band.dome) grad.addColorStop(0.42, tone((from + to) / 2 + 0.12));
        grad.addColorStop(1, tone(to));
        f.fillStyle = grad;
        ring(side);
        f.fill();
      };

      shade('top', band.top, band.face, true);
      shade('bottom', band.bottom, band.face, true);
      shade('left', band.top * 0.94, band.face, false);
      shade('right', band.bottom * 0.94, band.face, false);
      inset += d;
    });

    /* The mitre joints themselves, and a hairline where the bead meets the
       glass so the sealed unit reads as sitting in a rebate. */
    f.strokeStyle = 'rgba(12,15,18,0.42)';
    f.lineWidth = Math.max(0.6, L.scale * 0.6);
    f.beginPath();
    [[L.x, L.y, L.glassX, L.glassY], [L.x + L.unitW, L.y, L.glassX + L.glassW, L.glassY],
      [L.x, L.y + L.unitH, L.glassX, L.glassY + L.glassH], [L.x + L.unitW, L.y + L.unitH, L.glassX + L.glassW, L.glassY + L.glassH]]
      .forEach(([ax, ay, bx, by]) => { f.moveTo(ax, ay); f.lineTo(bx, by); });
    f.stroke();

    /* Woodgrain foil. It runs along the length of each profile, so the head
       and cill are grained horizontally and the two jambs vertically. Running
       both ways over the whole frame produced a crosshatch that read as woven
       fabric rather than as uPVC. */
    const framePx = FRAME * L.scale;
    const grainPass = (clipX, clipY, clipW, clipH, vertical, count) => {
      f.save();
      f.beginPath();
      f.rect(clipX, clipY, clipW, clipH);
      f.clip();
      f.globalAlpha = 0.055;
      f.strokeStyle = '#ffffff';
      f.lineWidth = Math.max(0.4, L.scale * 0.35);
      f.beginPath();
      for (let i = 0; i < count; i += 1) {
        const n = Math.sin(i * 37.31 + (vertical ? 2.3 : 0)) * 8172.19;
        const t = n - Math.floor(n);
        if (vertical) {
          const x = L.x + t * L.unitW;
          f.moveTo(x, clipY);
          f.lineTo(x, clipY + clipH);
        } else {
          const y = L.y + t * L.unitH;
          f.moveTo(clipX, y);
          f.lineTo(clipX + clipW, y);
        }
      }
      f.stroke();
      f.restore();
    };
    grainPass(L.x, L.y, L.unitW, framePx, false, 150);
    grainPass(L.x, L.y + L.unitH - framePx, L.unitW, framePx, false, 150);
    grainPass(L.x, L.y, framePx, L.unitH, true, 120);
    grainPass(L.x + L.unitW - framePx, L.y, framePx, L.unitH, true, 120);

    f.strokeStyle = 'rgba(6,9,12,0.62)';
    f.lineWidth = Math.max(1, L.scale * 1.1);
    f.strokeRect(L.glassX, L.glassY, L.glassW, L.glassH);
    f.strokeStyle = 'rgba(255,255,255,0.24)';
    f.lineWidth = 1;
    f.strokeRect(L.x + 0.5, L.y + 0.5, L.unitW - 1, L.unitH - 1);

    return { glass, frame: frameCanvas };
  };

  /* Where the two magnets sit and how far each one travels. Both run on one
     slim vertical rail near the right of the glass, the upper one tilting and
     the lower one lifting, which is how the unit is actually operated. Kept as
     one function so the renderer and the pointer handling cannot drift apart:
     a magnet drawn somewhere it cannot be grabbed is the obvious way for this
     to break. */
  const magnetTracks = (L) => {
    const cassettePx = CASSETTE * L.scale;
    const spacerPx = SPACER * L.scale;
    const top = L.glassY + cassettePx;
    const bottom = L.glassY + L.glassH - spacerPx;
    const span = bottom - top;
    /* On the rail at the inner edge of the right hand member, where the frame
       meets the clear. The magnets slot onto that rail; they do not sit in the
       middle of the frame, which is where an earlier pass put them. */
    const railX = L.glassX + L.glassW - cassettePx;
    const railW = RAIL_W * L.scale;
    /* The rail is a guide, not a seat. The magnet sits alongside it with its
       near edge against the rail's far edge, on the frame side, which is what
       both reference photographs show and how it is described. Centring it on
       the rail put it half over the clear. */
    const x = railX + railW / 2 + (MAGNET_W * L.scale) / 2;
    const w = MAGNET_W * L.scale;
    const hTilt = MAGNET_H_TILT * L.scale;
    const hLift = MAGNET_H_LIFT * L.scale;
    return {
      x,
      w,
      memberW: cassettePx,
      railX,
      railW,
      railTop: L.glassY,
      railBottom: bottom,
      hTilt,
      hLift,
      tilt: { top: top + hTilt * 0.6, bottom: top + span * 0.2 },
      /* Inverted on the owner's instruction, and it is how the geared magnet
         actually runs: the magnet at the top of its travel is the blind down
         and closed, and pulling it down is what raises the blind open. */
      lift: { top: top + span * 0.36, bottom: bottom - hLift * 0.6 },
    };
  };

  const magnetCentre = (L, which) => {
    const t = magnetTracks(L);
    const track = t[which];
    const amount = which === 'tilt' ? tilt / 100 : lift / 100;
    return {
      x: t.x,
      y: track.top + (track.bottom - track.top) * clamp(amount, 0, 1),
      w: t.w,
      h: which === 'tilt' ? t.hTilt : t.hLift,
    };
  };

  const roundedRect = (c, x, y, w, h, r) => {
    const radius = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.arcTo(x + w, y, x + w, y + h, radius);
    c.arcTo(x + w, y + h, x, y + h, radius);
    c.arcTo(x, y + h, x, y, radius);
    c.arcTo(x, y, x + w, y, radius);
    c.closePath();
  };

  /* Everything sealed inside the glass in front of the blind: the spacer round
     the edge of the unit, the blind's head, the rail and the two magnets. All
     of it is matched to the window frame rather than to the slats, which is
     what the owner's unit shows: anthracite hardware against silver slats. */
  const drawInternals = (L, blindX, blindY, blindW, blindH) => {
    const cassettePx = CASSETTE * L.scale;
    const spacerPx = SPACER * L.scale;
    const t = magnetTracks(L);

    /* The cassette is colour matched to the slats, on the owner's instruction
       of 2026-08-04. It is satin rather than the same value: an extrusion next
       to a rolled slat in the same colour still reads as a different material,
       and without the shift the frame and a closed blind merge into one slab. */
    const shell = mixRgb(shownFace, { r: 108, g: 112, b: 114 }, 0.16);
    /* How far shading is allowed to travel from the base colour. On a dark
       frame a groove has to go a long way down to read at all; on a white one
       the same ratio turns it grey, which is what made the rail and the
       magnets look dirty on the white finishes. Light colours therefore get a
       shallower floor and dark colours a deeper one. */
    const shellLum = (0.2126 * shell.r + 0.7152 * shell.g + 0.0722 * shell.b) / 255;
    const floor = (k) => k + (1 - k) * shellLum * 0.82;

    /* Warm edge spacer, visible only along the foot. Everywhere else the
       cassette stands in front of it. */
    const foot = ctx.createLinearGradient(0, L.glassY + L.glassH - spacerPx, 0, L.glassY + L.glassH);
    foot.addColorStop(0, 'rgba(14,17,20,0.98)');
    foot.addColorStop(0.55, 'rgba(24,28,32,0.96)');
    foot.addColorStop(1, 'rgba(10,13,16,0.99)');
    ctx.fillStyle = foot;
    ctx.fillRect(L.glassX, L.glassY + L.glassH - spacerPx, L.glassW, spacerPx);

    /* Two side members and a head, about fifty millimetres each, and nothing
       across the bottom: the bottom rail comes to rest on the edge of the
       glass. Flat faced with the light along one edge; a bright band down the
       middle makes each member read as a tube. */
    const member = (x, y, w, h, vertical, flip) => {
      const grad = vertical
        ? ctx.createLinearGradient(x, y, x + w, y)
        : ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, paint(shell, flip ? floor(0.6) : 1.04, flip ? 0 : 14));
      grad.addColorStop(0.18, paint(shell, flip ? floor(0.68) : 0.94, flip ? 0 : 6));
      grad.addColorStop(0.82, paint(shell, flip ? 0.94 : floor(0.68), flip ? 6 : 0));
      grad.addColorStop(1, paint(shell, flip ? 1.04 : floor(0.58), flip ? 14 : 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    };
    member(L.glassX, L.glassY, cassettePx, L.glassH - spacerPx, true, false);
    member(L.glassX + L.glassW - cassettePx, L.glassY, cassettePx, L.glassH - spacerPx, true, true);
    member(L.glassX, L.glassY, L.glassW, cassettePx, false, false);

    /* Shadow off the inner edge of each member onto the blind behind it. */
    const line = Math.max(0.7, L.scale * 0.7);
    ctx.fillStyle = 'rgba(8,11,14,0.38)';
    ctx.fillRect(blindX, blindY, blindW, line);
    ctx.fillRect(blindX, blindY, line, blindH);
    ctx.fillRect(blindX + blindW - line, blindY, line, blindH);

    /* The rail, at the inner edge of the right hand member where the frame
       meets the clear. This is what the magnets slot onto. */
    const rail = ctx.createLinearGradient(t.railX - t.railW / 2, 0, t.railX + t.railW / 2, 0);
    /* A groove, read by the highlight along its clear-side edge rather than by
       its own tone: it is the same colour as the member it is cut into. */
    rail.addColorStop(0, paint(shell, 1.12, 22));
    rail.addColorStop(0.16, paint(shell, floor(0.44)));
    rail.addColorStop(0.55, paint(shell, floor(0.34)));
    rail.addColorStop(0.86, paint(shell, floor(0.52)));
    rail.addColorStop(1, paint(shell, 0.94, 12));
    ctx.fillStyle = rail;
    ctx.fillRect(t.railX - t.railW / 2, L.glassY + cassettePx * 0.72, t.railW, L.glassH - spacerPx - cassettePx * 0.72);

    /* The magnet caps are the cassette colour taken a shade deeper and read
       glossy against it, so they stand out on a white blind as clearly as on a
       black one. */
    const cap = mixRgb(shell, { r: 26, g: 29, b: 32 }, 0.16);

    ['tilt', 'lift'].forEach((which) => {
      const m = magnetCentre(L, which);
      const x = m.x - m.w / 2;
      const y = m.y - m.h / 2;
      /* Generously rounded, glossy, and about one to two point two. The
         owner's photograph is the reference: an earlier pass had them as slim
         capsules at one to three and a half, which read as pins. */
      const radius = m.w * 0.17;

      ctx.save();
      ctx.shadowColor = 'rgba(6,9,12,0.62)';
      ctx.shadowBlur = Math.max(2.5, m.w * 0.42);
      ctx.shadowOffsetX = Math.max(1, m.w * 0.1);
      ctx.shadowOffsetY = Math.max(1.5, m.w * 0.16);
      roundedRect(ctx, x, y, m.w, m.h, radius);
      /* A flat faced block, not a tube. Reading dark, light, dark straight
         across the width made it look cylindrical; the real one is a broad
         even face with one crisp turned edge near the right and thin dark
         returns at both sides. */
      /* Matte, not glossy. An earlier pass gave it a hard specular sheet,
         which is a plastic look the real moulding does not have: the
         references show a soft, almost even face with the light falling away
         gently to a darker edge on each side. */
      const body = ctx.createLinearGradient(x, y, x + m.w, y);
      body.addColorStop(0, paint(cap, floor(0.42)));
      body.addColorStop(0.12, paint(cap, floor(0.78), 4));
      body.addColorStop(0.34, paint(cap, floor(0.98), 12));
      body.addColorStop(0.58, paint(cap, floor(0.92), 8));
      body.addColorStop(0.84, paint(cap, floor(0.7), 2));
      body.addColorStop(1, paint(cap, floor(0.4)));
      ctx.fillStyle = body;
      ctx.fill();
      ctx.restore();

      /* The top face catches a hard glint and the bottom rolls into shadow,
         which is what makes it read as moulded and proud of the glass. */
      /* Just enough to round the ends. A hard glint across the top read as
         polished; the moulding is satin. */
      const roll = ctx.createLinearGradient(0, y, 0, y + m.h);
      roll.addColorStop(0, 'rgba(255,255,255,0.2)');
      roll.addColorStop(0.045, 'rgba(255,255,255,0.06)');
      roll.addColorStop(0.12, 'rgba(0,0,0,0.05)');
      roll.addColorStop(0.5, 'rgba(0,0,0,0)');
      roll.addColorStop(0.9, 'rgba(0,0,0,0.12)');
      roll.addColorStop(1, 'rgba(0,0,0,0.34)');
      roundedRect(ctx, x, y, m.w, m.h, radius);
      ctx.fillStyle = roll;
      ctx.fill();

      ctx.strokeStyle = 'rgba(4,6,8,0.72)';
      ctx.lineWidth = Math.max(0.7, L.scale * 0.6);
      roundedRect(ctx, x, y, m.w, m.h, radius);
      ctx.stroke();

      if (focused === which) {
        ctx.strokeStyle = '#2eac66';
        ctx.lineWidth = Math.max(1.8, m.w * 0.14);
        roundedRect(ctx, x - m.w * 0.3, y - m.w * 0.3, m.w * 1.6, m.h + m.w * 0.6, radius * 1.6);
        ctx.stroke();
      }
    });
  };

  const layout = () => {
    const box = stage.getBoundingClientRect();
    const w = Math.max(160, Math.round(box.width));
    const h = Math.max(160, Math.round(box.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = w;
    height = h;

    const scale = Math.min(w / UNIT_W, h / UNIT_H);
    const unitW = UNIT_W * scale;
    const unitH = UNIT_H * scale;
    return {
      scale,
      x: (w - unitW) / 2,
      y: (h - unitH) / 2,
      unitW,
      unitH,
      glassX: (w - unitW) / 2 + FRAME * scale,
      glassY: (h - unitH) / 2 + FRAME * scale,
      glassW: GLASS_W * scale,
      glassH: GLASS_H * scale,
    };
  };

  const draw = (settled = true) => {
    const L = layout();

    /* Resize only when the backing store is genuinely a different size. The
       assignment is what clears the canvas, so doing it unconditionally throws
       away a frame's work every time. */
    const storeW = Math.round(width * dpr);
    const storeH = Math.round(height * dpr);
    if (canvas.width !== storeW || canvas.height !== storeH) {
      canvas.width = storeW;
      canvas.height = storeH;
      sceneKey = '';
      tileKey = '';
      chromeKey = '';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const phi = ((tilt / 100) - 0.5) * 2 * MAX_TILT;
    const pitchPx = PITCH * L.scale;
    const slatPx = (SLAT * Math.abs(Math.sin(phi)) + SLAT_T * Math.abs(Math.cos(phi))) * L.scale;

    ctx.fillStyle = '#151719';
    ctx.fillRect(0, 0, width, height);

    const key = `${Math.round(L.glassW)}x${Math.round(L.glassH)}`;
    if (sceneKey !== key) {
      scene = buildScene(L.glassW, L.glassH);
      sceneKey = key;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(L.glassX, L.glassY, L.glassW, L.glassH);
    ctx.clip();

    if (scene && scene.view) ctx.drawImage(scene.view, L.glassX, L.glassY, L.glassW, L.glassH);

    const cassettePx = CASSETTE * L.scale;
    const spacerPx = SPACER * L.scale;
    const blindX = L.glassX + cassettePx;
    const blindY = L.glassY + cassettePx;
    const blindW = L.glassW - cassettePx * 2;
    const blindH = L.glassH - cassettePx - spacerPx;
    const headPx = HEADRAIL * L.scale;
    const railPx = RAIL * L.scale;
    const raised = clamp(lift / 100, 0, 1);
    const stacked = Math.round(SLAT_COUNT * raised);
    const deployed = SLAT_COUNT - stacked;
    const stackPx = stacked * STACK_PITCH * L.scale;
    /* The blind hangs from the head and gathers onto its own bottom rail as it
       rises, so the stack sits at the foot of the drop with the hanging slats
       above it, and the whole group travels up together. It was drawn at the
       head with the hanging slats below, which is the wrong way round and is
       not how the owner's blinds behave. */
    const topPx = blindY + headPx;
    const stackTop = topPx + deployed * pitchPx;

    const tKey = `${shownFace.r | 0},${shownFace.g | 0},${shownFace.b | 0},${shownBack.r | 0},${shownBack.g | 0},${shownBack.b | 0},${shownMetallic.toFixed(2)},${shownGlitter.toFixed(2)},${phi.toFixed(4)},${pitchPx.toFixed(2)},${slatPx.toFixed(2)}`;
    if (tileKey !== tKey) {
      /* Which side of the slat the room is looking at. A venetian presents
         opposite faces in its two closed positions, so on a two sided slat
         tilting one way shows white and the other shows anthracite. The swap
         happens at edge on, where the slat is invisible, so it is never seen
         to happen. On the seven single sided colours `back` is `face` and this
         does nothing. The cassette, the head, the bottom rail and the stack all
         stay on `shownFace`: they do not rotate, so the room always sees the
         room side of them, which is why the frame on White/Anthracite stays
         white however the slats are turned. */
      const roomSide = phi >= 0 ? shownFace : shownBack;
      const outSide = phi >= 0 ? shownBack : shownFace;
      tile = buildTile(roomSide, outSide, shownMetallic > 0.5, shownGlitter > 0.5, phi, pitchPx, slatPx);
      tileKey = tKey;
    }

    if (tile && deployed > 0) {
      /* The wobble index is the slat, not the row, and the slats still hanging
         are the top ones: slat 0 is under the head and stays there until the
         rising stack reaches it. Indexing from `SLAT_COUNT - deployed` instead
         shifted every slat's offset, gain and lean along by one each time one
         was taken up, so the whole blind appeared to creep and roll as it was
         raised when each slat should sit dead still until it is bunched. That
         offset was correct only while the stack was drawn under the head, and
         was left behind when the stack moved to the foot. */
      const midX = blindX + blindW / 2;
      for (let i = 0; i < deployed; i += 1) {
        const w = wobble[i] || { offset: 0, gain: 0, lean: 0 };
        const y = topPx + i * pitchPx + w.offset * pitchPx * 0.04;
        ctx.globalAlpha = 1 + w.gain * 0.04;
        /* About a twentieth of a degree of lean per slat, a quarter of what
           it was. Perfectly level slats still read as a printed rule, so some
           variation has to stay, but at the old strength the blind looked
           damaged rather than hung: the owner asked for roughly seventy five
           per cent more consistency and this is that. Position and brightness
           came down by the same quarter, together, or reducing one alone just
           shifts which cue reads as the defect. */
        ctx.save();
        ctx.translate(midX, y + pitchPx / 2);
        ctx.rotate(w.lean * 0.00105);
        ctx.drawImage(tile.canvas, -blindW / 2 - 2, -pitchPx / 2, blindW + 4, pitchPx);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    /* The stack, gathered on top of the bottom rail. Slats are conserved, so
       raising the blind moves them out of the drop and into this band rather
       than shrinking the drop and losing them. */
    if (stacked > 0) {
      const y = stackTop;
      ctx.fillStyle = paint(shownFace, 0.52);
      ctx.fillRect(blindX, y, blindW, stackPx);
      const linePx = STACK_PITCH * L.scale;
      if (linePx >= 1.4) {
        ctx.fillStyle = paint(shownFace, 0.92, 18, 0.55);
        for (let i = 0; i < stacked; i += 1) {
          ctx.fillRect(blindX, y + i * linePx, blindW, Math.max(0.6, linePx * 0.34));
        }
      } else {
        const texture = ctx.createLinearGradient(0, y, 0, y + stackPx);
        texture.addColorStop(0, paint(shownFace, 1.05, 20, 0.4));
        texture.addColorStop(1, paint(shownFace, 0.62, 0, 0.4));
        ctx.fillStyle = texture;
        ctx.fillRect(blindX, y, blindW, stackPx);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(blindX, y, blindW, Math.max(0.7, L.scale * 1.2));
      const drop = ctx.createLinearGradient(0, y + stackPx, 0, y + stackPx + railPx * 1.8);
      drop.addColorStop(0, 'rgba(10,13,16,0.45)');
      drop.addColorStop(1, 'rgba(10,13,16,0)');
      ctx.fillStyle = drop;
      ctx.fillRect(blindX, y + stackPx, blindW, railPx * 1.8);
    }

    /* The bottom rail, under whatever has gathered on it. Outside the slat
       branch on purpose: it is still there when the blind is fully raised and
       every slat is in the stack. */
    const railY = stackTop + stackPx;
    const rail = ctx.createLinearGradient(0, railY, 0, railY + railPx);
    rail.addColorStop(0, paint(shownFace, 0.86, 26));
    rail.addColorStop(0.45, paint(shownFace, 0.6));
    rail.addColorStop(1, paint(shownFace, 0.4));
    ctx.fillStyle = rail;
    ctx.fillRect(blindX, railY, blindW, railPx);
    const under = ctx.createLinearGradient(0, railY + railPx, 0, railY + railPx * 2.4);
    under.addColorStop(0, 'rgba(10,13,16,0.4)');
    under.addColorStop(1, 'rgba(10,13,16,0)');
    ctx.fillStyle = under;
    ctx.fillRect(blindX, railY + railPx, blindW, railPx * 1.4);

    /* Veiling glare. The blurred garden added back over the finished blind, so
       the light coming through the gaps spills onto the slats beside them. */
    if (scene && scene.haze) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      /* Glare scales against the slat, not the window. Adding the same wash to
         a white blind as to a black one turned White, Cream and Metallic
         Silver green, because the garden was being added to a surface that had
         no headroom left to take it. */
      const faceLum = (0.2126 * shownFace.r + 0.7152 * shownFace.g + 0.0722 * shownFace.b) / 255;
      ctx.globalAlpha = 0.11 * (0.34 + 0.66 * (1 - faceLum * 0.86));
      ctx.drawImage(scene.haze, L.glassX, L.glassY, L.glassW, L.glassH);
      ctx.restore();
    }

    /* Ladder cords. Fine, taut and only really visible where they cross a dark
       slat, which is why they go on with `lighter` rather than as flat paint:
       against the gaps they all but disappear, exactly as in the photography.
       They belong to the blind, so they run only from the foot of the stack to
       the bottom rail and come up with it. Drawn full height they stayed behind
       as a pair of wires hanging over clear glass once the blind was raised. */
    const cordTop = topPx;
    const cordBottom = stackTop + stackPx + railPx;
    if (cordBottom - cordTop > 1) {
      const cordW = Math.max(0.6, L.scale * 0.9);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(126,132,128,0.34)';
      [0.24, 0.76].forEach((at) => {
        ctx.fillRect(blindX + blindW * at, cordTop, cordW, cordBottom - cordTop);
      });
      ctx.restore();
    }

    /* The Notan profile, colour matched to the slats, and the two magnets that
       run on it. This is the product: the controls are on the frame sealed
       inside the glass, not beside the picture of it. */
    drawInternals(L, blindX, blindY, blindW, blindH);
    placeGrabs(L);

    ctx.restore();

    /* Glass and frame are both cached: neither depends on tilt, lift or
       colour, so recomputing a dozen gradients for them on every frame of a
       slider drag was the largest single cost in the loop and bought nothing.
       They rebuild only when the box resizes. */
    if (chromeKey !== key) {
      unitChrome = buildChrome(L);
      chromeKey = key;
    }
    if (unitChrome) {
      if (unitChrome.glass) ctx.drawImage(unitChrome.glass, L.glassX, L.glassY, L.glassW, L.glassH);
      if (unitChrome.frame) ctx.drawImage(unitChrome.frame, 0, 0, width, height);
    }

    /* Grain is a static texture over a still image, so it can wait for the
       last frame of a movement. Skipping it while the sliders are moving takes
       a full canvas `overlay` composite out of the animating path, which is
       what keeps a mid-range phone smooth during a drag. */
    if (settled) {
      if (!grain) grain = buildGrain();
      const pattern = grain ? ctx.createPattern(grain, 'repeat') : null;
      if (pattern) {
        ctx.save();
        ctx.globalAlpha = 0.05;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  };

  /* Names the colour and nothing else. It used to narrate the tilt and lift
     positions as well, which the owner did not want: the magnets show where
     they are, and the two range inputs announce their own values to a screen
     reader, so the commentary was duplicating both. */
  const describe = () => {
    if (!readout) return;
    const swatch = swatches[activeIndex];
    readout.textContent = `${swatch.name}${swatch.code ? ` ${swatch.code}` : ''}`;
  };

  const step = () => {
    frame = 0;
    const ease = still ? 1 : 0.19;
    const target = swatches[activeIndex];
    const dt = tiltTarget - tilt;
    const dl = liftTarget - lift;
    const df = target.metallic ? 1 : 0;
    const dg = target.glitter ? 1 : 0;

    tilt += dt * ease;
    lift += dl * ease;
    shownFace = mixRgb(shownFace, target.face, ease);
    shownBack = mixRgb(shownBack, target.back, ease);
    shownMetallic += (df - shownMetallic) * ease;
    shownGlitter += (dg - shownGlitter) * ease;

    let settled = Math.abs(dt) < 0.02 && Math.abs(dl) < 0.02;
    settled = settled && Math.abs(shownFace.r - target.face.r) < 0.4 && Math.abs(shownFace.g - target.face.g) < 0.4 && Math.abs(shownFace.b - target.face.b) < 0.4;
    settled = settled && Math.abs(shownBack.r - target.back.r) < 0.4 && Math.abs(shownMetallic - df) < 0.01 && Math.abs(shownGlitter - dg) < 0.01;

    if (settled) {
      tilt = tiltTarget;
      lift = liftTarget;
      shownFace = { ...target.face };
      shownBack = { ...target.back };
      shownMetallic = df;
      shownGlitter = dg;
    }

    draw(settled);

    if (!settled && visible) frame = window.requestAnimationFrame(step);
  };

  const nudge = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(step);
  };

  tiltInput.addEventListener('input', () => {
    tiltTarget = clamp(Number.parseFloat(tiltInput.value) || 0, 0, 100);
    dismissCoach();
    describe();
    nudge();
  });
  liftInput.addEventListener('input', () => {
    liftTarget = clamp(Number.parseFloat(liftInput.value) || 0, 0, 100);
    dismissCoach();
    describe();
    nudge();
  });

  [['tilt', tiltInput], ['lift', liftInput]].forEach(([which, input]) => {
    input.addEventListener('focus', () => { focused = which; nudge(); });
    input.addEventListener('blur', () => { focused = focused === which ? null : focused; nudge(); });
  });

  /* Dragging the magnets. The two grab elements are positioned over the drawn
     magnets and are the only things on the stage with `touch-action: none`, so
     a drag that starts on a magnet is a drag and a drag anywhere else on the
     glass still scrolls the page. Hit testing the canvas instead could not do
     that: by the time a pointerdown handler runs, a touch has already been
     committed to a scroll. */
  const applyDrag = (which, clientY) => {
    const L = layout();
    const track = magnetTracks(L)[which];
    const box = canvas.getBoundingClientRect();
    const y = clientY - box.top;
    const along = clamp((y - track.top) / Math.max(1, track.bottom - track.top));
    const value = Math.round(along * 200) / 2;

    if (which === 'tilt') {
      tiltTarget = value;
      tiltInput.value = String(value);
    } else {
      liftTarget = value;
      liftInput.value = String(value);
    }

    describe();
    nudge();
  };

  const placeGrabs = (L) => {
    grabs.forEach((grab, which) => {
      const m = magnetCentre(L, which);
      /* Padded out to a real touch target. The magnet itself is about sixteen
         pixels across at the size this renders. */
      const w = Math.max(46, m.w + 26);
      const h = Math.max(48, m.h + 16);
      grab.style.left = `${(m.x - w / 2).toFixed(1)}px`;
      grab.style.top = `${(m.y - h / 2).toFixed(1)}px`;
      grab.style.width = `${w.toFixed(1)}px`;
      grab.style.height = `${h.toFixed(1)}px`;
    });

    /* The coach rides the same centres, so it follows the magnets through a
       resize and sits where the magnet actually is rather than where it was at
       the size the page first laid out.

       The label is anchored on `right` rather than `left`, because these are
       absolutely positioned and therefore shrink to fit: with `left` set, the
       available width is what lies to its RIGHT, which beside a magnet on the
       right hand rail is a sliver, and the label wraps to a quarter of its
       width. See the note on `.fg-blind-visualiser__coach-tip`. `width` is the
       stage box in CSS pixels, set by `layout()` on the call above this one. */
    if (coached) return;
    const tracks = magnetTracks(L);
    coachParts.forEach((part, which) => {
      const m = magnetCentre(L, which);
      const track = tracks[which];
      /* Pull towards whichever end of this magnet's own travel is further off,
         so the gesture shows real range rather than a token wiggle. The tilt
         magnet opens near the bottom of its short track and the lift magnet at
         the top of its long one, so the two hands pull opposite ways, which is
         true of the product and not a stylistic choice. */
      const far = Math.abs(track.top - m.y) > Math.abs(track.bottom - m.y) ? track.top : track.bottom;
      const travel = `${(far - m.y).toFixed(1)}px`;

      if (part.tip) {
        part.tip.style.right = `${(width - (m.x - m.w / 2 - 11)).toFixed(1)}px`;
        part.tip.style.top = `${m.y.toFixed(1)}px`;
      }

      [part.mark, part.ghost, part.hand].forEach((el) => {
        if (!el) return;
        el.style.setProperty('--mx', `${m.x.toFixed(1)}px`);
        el.style.setProperty('--mw', `${m.w.toFixed(1)}px`);
        el.style.setProperty('--mh', `${m.h.toFixed(1)}px`);
        el.style.setProperty('--from', `${m.y.toFixed(1)}px`);
        el.style.setProperty('--travel', travel);
        /* The fingertip lands on the magnet's left half, not its centre. */
        el.style.setProperty('--hx', `${(m.x - m.w * 0.28).toFixed(1)}px`);
      });
    });
  };

  grabs.forEach((grab, which) => {
    grab.addEventListener('pointerdown', (event) => {
      dragging = which;
      focused = which;
      dismissCoach();
      grab.setPointerCapture?.(event.pointerId);
      grab.classList.add('is-held');
      event.preventDefault();
      applyDrag(which, event.clientY);
    });

    grab.addEventListener('pointermove', (event) => {
      if (dragging !== which) return;
      event.preventDefault();
      applyDrag(which, event.clientY);
    });

    const release = (event) => {
      if (dragging !== which) return;
      dragging = null;
      grab.classList.remove('is-held');
      grab.releasePointerCapture?.(event.pointerId);
    };

    grab.addEventListener('pointerup', release);
    grab.addEventListener('pointercancel', release);
  });


  colourButtons.forEach((button, index) => {
    button.addEventListener('click', () => {
      activeIndex = index;
      colourButtons.forEach((other, i) => {
        other.classList.toggle('is-active', i === index);
        other.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
      describe();
      nudge();
    });
  });

  if ('ResizeObserver' in window) {
    let last = '';
    const observer = new ResizeObserver(() => {
      const box = stage.getBoundingClientRect();
      const key = `${Math.round(box.width)}x${Math.round(box.height)}`;
      if (key === last) return;
      last = key;
      sceneKey = '';
      tileKey = '';
      chromeKey = '';
      nudge();
    });
    observer.observe(stage);
  } else {
    window.addEventListener('resize', () => {
      sceneKey = '';
      tileKey = '';
      chromeKey = '';
      nudge();
    });
  }

  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        visible = entry.isIntersecting;
        if (visible) nudge();
      });
    }, { rootMargin: '160px' });
    seen.observe(stage);
  }

  root.classList.add('is-live');
  describe();
  draw();
});

document.querySelectorAll('[data-fg-colour-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('[data-fg-colour-carousel-track]');
  const slides = [...carousel.querySelectorAll('[data-fg-colour-slide]')];
  const prev = carousel.querySelector('[data-fg-colour-prev]');
  const next = carousel.querySelector('[data-fg-colour-next]');
  const count = carousel.querySelector('[data-fg-colour-count]');
  let activeIndex = 0;
  let pointerStartX = null;
  let pointerId = null;
  let dragProgress = 0;
  let suppressSlideClick = false;

  if (!track || !slides.length) return;

  carousel.setAttribute('tabindex', '0');
  carousel.querySelectorAll('img').forEach((img) => {
    img.draggable = false;
  });

  const getWrappedOffset = (index) => {
    let offset = index - activeIndex;
    const half = slides.length / 2;

    if (offset > half) offset -= slides.length;
    if (offset < -half) offset += slides.length;

    return offset;
  };

  const getScale = (absOffset) => {
    if (absOffset < 0.05) return 1;
    if (absOffset < 1) return 1 - (absOffset * 0.18);
    return Math.max(0.68, 0.82 - ((absOffset - 1) * 0.14));
  };

  const render = (progress = 0) => {
    slides.forEach((slide, index) => {
      const offset = getWrappedOffset(index) + progress;
      const visibleOffset = Math.max(-2, Math.min(2, offset));
      const absOffset = Math.abs(offset);

      slide.style.setProperty('--offset', visibleOffset);
      slide.style.setProperty('--abs-offset', Math.min(2, absOffset));
      slide.style.setProperty('--scale', String(getScale(absOffset)));
      slide.style.setProperty('--z', String(Math.round(100 - (absOffset * 10))));
      slide.classList.toggle('is-active', absOffset < 0.5);
      slide.classList.toggle('is-near', absOffset >= 0.5 && absOffset < 1.5);
      slide.classList.toggle('is-hidden', absOffset > 2);
      slide.setAttribute('aria-hidden', absOffset < 0.5 ? 'false' : 'true');
    });
  };

  const update = () => {
    dragProgress = 0;
    render();

    if (count) {
      count.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    }
  };

  const goToPrevious = () => {
    activeIndex = (activeIndex - 1 + slides.length) % slides.length;
    update();
  };

  const goToNext = () => {
    activeIndex = (activeIndex + 1) % slides.length;
    update();
  };

  const goBy = (steps) => {
    activeIndex = (activeIndex - steps + slides.length * 100) % slides.length;
    update();
  };

  const setDragProgress = (dragDistance) => {
    const step = Math.min(150, Math.max(96, carousel.clientWidth * 0.16));
    dragProgress = dragDistance / step;
    render(dragProgress);
  };

  const stopDragging = () => {
    pointerStartX = null;
    pointerId = null;
    dragProgress = 0;
    carousel.classList.remove('is-dragging');
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
  };

  const handlePointerMove = (event) => {
    if (pointerStartX === null || event.pointerId !== pointerId) return;
    const diff = event.clientX - pointerStartX;
    setDragProgress(diff);
  };

  const handlePointerUp = (event) => {
    if (pointerStartX === null || event.pointerId !== pointerId) return;
    const diff = event.clientX - pointerStartX;
    suppressSlideClick = Math.abs(diff) > 10;
    const releaseProgress = dragProgress;
    const snapSteps = Math.round(releaseProgress);

    stopDragging();
    if (snapSteps !== 0) {
      goBy(snapSteps);
    } else {
      update();
    }

    window.setTimeout(() => {
      suppressSlideClick = false;
    }, 160);
  };

  const handlePointerCancel = () => {
    stopDragging();
    update();
  };

  prev?.addEventListener('click', () => {
    goToPrevious();
  });

  next?.addEventListener('click', () => {
    goToNext();
  });

  slides.forEach((slide, index) => {
    slide.addEventListener('click', () => {
      if (suppressSlideClick) return;
      if (index === activeIndex) return;
      activeIndex = index;
      update();
    });
  });

  carousel.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') {
      goToPrevious();
    } else {
      goToNext();
    }
  });

  carousel.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.fg-colour-carousel__controls')) return;
    pointerStartX = event.clientX;
    pointerId = event.pointerId;
    dragProgress = 0;
    suppressSlideClick = false;
    carousel.classList.add('is-dragging');
    carousel.setPointerCapture?.(event.pointerId);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  });

  // Deep link: /colour-options/?material=upvc&colour=basalt-grey pre-selects
  // the matching swatch and scrolls to its material section.
  try {
    const params = new URLSearchParams(window.location.search);
    const wantColour = params.get('colour');
    if (wantColour) {
      const material = carousel.closest('[data-fg-colour-material]');
      const materialKey = material?.getAttribute('data-fg-colour-material') || '';
      const wantMaterial = params.get('material');
      if (!wantMaterial || wantMaterial === materialKey) {
        const idx = slides.findIndex((slide) => slide.getAttribute('data-colour-slug') === wantColour);
        if (idx >= 0) {
          activeIndex = idx;
          const target = material || carousel;
          const lenis = window.fensterLenis;
          let cancelled = false;
          const release = () => {
            cancelled = true;
            lenis?.start?.();
          };
          ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((eventName) => {
            window.addEventListener(eventName, release, { once: true, passive: true });
          });
          const settle = () => {
            if (cancelled) return;
            const y = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 96);
            if (lenis?.scrollTo) {
              lenis.scrollTo(y, { immediate: true, force: true });
            } else {
              window.scrollTo(0, y);
            }
          };
          // Wait for load so the colour hero images have sized the page, then
          // pause Lenis, jump to the swatch, re-assert briefly and hand smooth
          // scrolling back. Running before load leaves the jump pinned at top.
          const run = () => {
            if (cancelled) return;
            lenis?.stop?.();
            settle();
            [120, 350, 700].forEach((delay) => window.setTimeout(() => {
              if (!cancelled) settle();
            }, delay));
            window.setTimeout(() => {
              if (!cancelled) {
                settle();
                lenis?.start?.();
              }
            }, 950);
          };
          if (document.readyState === 'complete') {
            window.setTimeout(run, 60);
          } else {
            window.addEventListener('load', () => window.setTimeout(run, 60), { once: true });
          }
        }
      }
    }
  } catch (error) {
    /* deep link is best-effort */
  }

  update();
});

/* THE ROSEVIEW SASH STAGE on /sliding-sash-windows/. Owner instruction,
   2026-09-02: one model big in the middle, the other two off to the side until
   clicked, with an animation; and after review, no flash when the model
   changes. There is ONE piece of state, the model in the middle. The geometry
   is all in the stylesheet: this writes `data-pos` on each slide, `hidden` on
   each facts panel, `data-fg-active` on the section (the glow takes its tint
   from it) and the marker's position on the rail scale, and the CSS
   transitions do the moving. Four ways in — the side windows, the arrows, the
   ticks on the rail scale and a swipe — all land in goTo().

   THE FACTS PANEL CROSS-FADES, IT DOES NOT RE-ANIMATE. The first build
   replayed an entrance animation on the whole panel, tiles staggering in, on
   every change, and the owner called it flashy. Now the panels wrapper fades
   out over 150ms, the hidden flags swap, and it fades back in; nothing moves.

   THE WINDOWS RISE INTO PLACE ONCE, when the stage first enters the viewport,
   through `is-revealed`. There is a 2.5s fallback so nothing can stay hidden
   if the observer never fires, which it does not in a hidden browser pane.

   NO POINTER CAPTURE, ON PURPOSE. Capturing the pointer on the scene retargets
   pointerup to the scene, and a click is dispatched to the nearest common
   ancestor of the down and up targets, so a plain tap on a side window would
   stop being a click on that window. The drag listens on the window instead,
   and a real drag swallows the click that follows it. A vertical drag is left
   to the page: `touch-action: pan-y` on the scene hands it to the browser,
   which then fires pointercancel, and the move handler ignores anything that
   is more down than across. */
document.querySelectorAll('[data-fg-sash-stage]').forEach((stage) => {
  const scene = stage.querySelector('[data-fg-stage-scene]');
  const slides = [...stage.querySelectorAll('[data-fg-stage-slide]')];
  /* Two containers since 2026-09-03: the story on the left of the windows and
     the facts on the right. Every panel carries its model's index, so a model
     is shown by matching that, not by position in the list. */
  const panelsWraps = [...stage.querySelectorAll('[data-fg-stage-panels]')];
  const panels = [...stage.querySelectorAll('[data-fg-stage-panel]')];
  const panelIndex = (panel) => Number(panel.dataset.fgStagePanel);
  const selectors = [...stage.querySelectorAll('[data-fg-stage-select]')];
  const marker = stage.querySelector('[data-fg-dial-marker]');
  const controls = stage.querySelector('[data-fg-stage-controls]');
  const live = stage.querySelector('[data-fg-stage-live]');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const count = slides.length;

  if (!scene || count < 2) return;

  let active = Math.max(0, slides.findIndex((slide) => slide.dataset.pos === 'centre'));
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let drag = 0;
  let dragging = false;
  let switchTimer = 0;

  const modelName = (index) => panels.find((panel) => panelIndex(panel) === index && panel.querySelector('h3'))?.querySelector('h3')?.textContent?.trim() || '';

  const positionFor = (index) => {
    const offset = (index - active + count) % count;
    if (offset === 0) return 'centre';
    return offset === 1 ? 'right' : 'left';
  };

  const applyPanels = () => {
    panels.forEach((panel) => {
      panel.hidden = panelIndex(panel) !== active;
    });
  };

  const render = (announce) => {
    stage.dataset.fgActive = String(active);

    slides.forEach((slide, index) => {
      slide.dataset.pos = positionFor(index);
      slide.setAttribute('aria-pressed', index === active ? 'true' : 'false');
      slide.tabIndex = index === active ? -1 : 0;
    });

    selectors.forEach((control) => {
      const selected = Number(control.dataset.fgStageSelect) === active;
      control.setAttribute('aria-pressed', selected ? 'true' : 'false');
      if (selected && marker && control.dataset.fgTickLeft) {
        marker.style.left = `${control.dataset.fgTickLeft}%`;
      }
    });

    if (!announce || reduced.matches || !panelsWraps.length) {
      applyPanels();
    } else {
      panelsWraps.forEach((wrap) => wrap.classList.add('is-switching'));
      clearTimeout(switchTimer);
      switchTimer = setTimeout(() => {
        applyPanels();
        panelsWraps.forEach((wrap) => wrap.classList.remove('is-switching'));
      }, 150);
    }

    if (announce && live) {
      live.textContent = `Showing ${modelName(active)}`;
    }
  };

  const goTo = (index) => {
    const next = ((index % count) + count) % count;
    if (next === active) return;
    active = next;
    render(true);
  };

  selectors.forEach((control) => {
    control.addEventListener('click', () => goTo(Number(control.dataset.fgStageSelect)));
  });
  stage.querySelector('[data-fg-stage-prev]')?.addEventListener('click', () => goTo(active - 1));
  stage.querySelector('[data-fg-stage-next]')?.addEventListener('click', () => goTo(active + 1));

  const swallowClick = (event) => {
    event.stopPropagation();
    event.preventDefault();
  };

  const moveDrag = (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    if (!dragging) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      dragging = true;
      stage.classList.add('is-dragging');
    }

    drag = dx;
    scene.style.setProperty('--fg-stage-drag', `${Math.max(-120, Math.min(120, dx * 0.35))}px`);
  };

  const endDrag = (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', moveDrag);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);

    const threshold = Math.min(70, scene.clientWidth * 0.14);
    stage.classList.remove('is-dragging');
    scene.style.setProperty('--fg-stage-drag', '0px');

    if (dragging) {
      scene.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => scene.removeEventListener('click', swallowClick, { capture: true }), 0);
      if (drag <= -threshold) goTo(active + 1);
      else if (drag >= threshold) goTo(active - 1);
    }

    pointerId = null;
    drag = 0;
    dragging = false;
  };

  scene.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    drag = 0;
    dragging = false;
    window.addEventListener('pointermove', moveDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  });

  stage.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.target.closest('input, textarea, select')) return;
    event.preventDefault();
    goTo(active + (event.key === 'ArrowRight' ? 1 : -1));
  });

  const reveal = () => stage.classList.add('is-revealed');
  if ('IntersectionObserver' in window && !reduced.matches) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        reveal();
        observer.disconnect();
      }
    }, { threshold: 0.2 });
    observer.observe(scene);
    setTimeout(reveal, 2500);
  } else {
    reveal();
  }

  if (controls) controls.hidden = false;
  stage.classList.add('is-enhanced');
  render(false);
});

document.querySelectorAll('[data-fg-case-steps]').forEach((stepper) => {
  const buttons = [...stepper.querySelectorAll('[data-case-step]')];
  const panels = [...stepper.querySelectorAll('[data-case-panel]')];

  if (!buttons.length || !panels.length) return;

  const activate = (target) => {
    buttons.forEach((button) => {
      const isActive = button.dataset.caseStep === target;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-selected', String(isActive));
    });

    panels.forEach((panel) => {
      panel.classList.toggle('is-active', panel.dataset.casePanel === target);
    });
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => activate(button.dataset.caseStep || '0'));
  });
});

const scrollVideoBlocks = [...document.querySelectorAll('[data-scroll-video]')];

const runWhenIdle = (callback, timeout = 1200) => {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(callback, { timeout });
    return;
  }

  window.setTimeout(callback, Math.min(timeout, 900));
};

document.querySelectorAll('video[data-fg-lazy-video]').forEach((video) => {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smallViewport = window.matchMedia('(max-width: 860px)').matches;
  const constrainedConnection = Boolean(
    connection?.saveData ||
    ['slow-2g', '2g', '3g'].includes(connection?.effectiveType || '')
  );
  const interactionOnly = video.dataset.fgVideoSlowMode === 'interaction' &&
    (smallViewport || constrainedConnection || prefersReducedMotion);

  const loadVideo = () => {
    if (video.dataset.loaded === 'true') return;

    video.querySelectorAll('source[data-src]').forEach((source) => {
      source.src = source.dataset.src;
      source.removeAttribute('data-src');
    });
    video.dataset.loaded = 'true';
    video.load();
    video.play?.().catch(() => {});
  };

  /* An optional play/pause button for this video, addressed by id.
     A looping hero film needs a pause control or it is audit finding [150], and
     the native `controls` bar is the wrong answer on a hero: it paints a black
     chrome strip over the poster from the moment the page loads, which is what
     the owner reported on 2026-08-18. This gives the same capability in the
     site's own language.

     It lives inside this loop deliberately, so it can reach `loadVideo` and
     start a film whose source has not been attached yet. A visitor on reduced
     motion or a metered connection gets the poster and this button, which is
     exactly the behaviour that finding asks for. */
  const toggle = video.id ? document.querySelector(`[data-fg-video-toggle="${video.id}"]`) : null;

  if (toggle) {
    const syncToggle = () => {
      const playing = !video.paused && !video.ended;
      toggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
      toggle.setAttribute('aria-label', playing
        ? toggle.dataset.labelPause || 'Pause the film'
        : toggle.dataset.labelPlay || 'Play the film');
      toggle.classList.toggle('is-playing', playing);
    };

    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      if (video.dataset.loaded !== 'true') {
        loadVideo();
        return;
      }
      if (video.paused) {
        video.play?.().catch(() => {});
      } else {
        video.pause();
      }
    });
    ['play', 'pause', 'ended', 'loadeddata'].forEach((e) => video.addEventListener(e, syncToggle));
    syncToggle();
  }

  if (interactionOnly) {
    const loadOnInteraction = () => loadVideo();
    ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
      window.addEventListener(eventName, loadOnInteraction, { once: true, passive: true });
    });
    return;
  }

  window.addEventListener('load', () => runWhenIdle(loadVideo, 1800), { once: true });
});

document.querySelectorAll('[data-fg-aw-story]').forEach((story) => {
  const canvas = story.querySelector('[data-fg-aw-story-canvas]');
  const panels = [...story.querySelectorAll('[data-fg-aw-story-panel]')];
  const progressBar = story.querySelector('[data-fg-aw-story-progress]');

  if (!canvas || !panels.length) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const context = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const frameCount = Number.parseInt(canvas.dataset.frameCount || '241', 10);
  const useMobileFrames = window.matchMedia('(max-width: 700px)').matches;
  const firstFrameUrl = useMobileFrames ? canvas.dataset.mobileFrame : canvas.dataset.desktopFrame;
  const frames = new Array(frameCount);
  let desiredFrame = 0;
  let renderedFrame = -1;
  let drawQueued = false;
  let activePanel = 0;

  if (!context || !firstFrameUrl) return;

  const frameUrl = (index) => firstFrameUrl.replace(
    /frame-001\.webp(?:\?.*)?$/,
    `frame-${String(index + 1).padStart(3, '0')}.webp${firstFrameUrl.includes('?') ? `?${firstFrameUrl.split('?')[1]}` : ''}`,
  );

  const activatePanel = (nextPanel) => {
    if (nextPanel === activePanel) return;

    activePanel = nextPanel;
    panels.forEach((panel, index) => {
      const isActive = index === activePanel;
      panel.classList.toggle('is-active', isActive);
      panel.setAttribute('aria-hidden', String(!isActive));
    });
  };

  const sizeCanvas = (image) => {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const coverScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * coverScale;
    const drawHeight = image.naturalHeight * coverScale;
    const mobileHorizontalOffset = window.matchMedia('(max-width: 860px)').matches ? width * -0.05 : 0;
    context.drawImage(image, ((width - drawWidth) / 2) + mobileHorizontalOffset, (height - drawHeight) / 2, drawWidth, drawHeight);
  };

  const draw = () => {
    drawQueued = false;
    let frameToDraw = desiredFrame;
    let image = frames[frameToDraw];

    if (!image?.complete || !image.naturalWidth) {
      for (let distance = 1; distance <= 12; distance += 1) {
        const lowerFrame = Math.max(0, desiredFrame - distance);
        const upperFrame = Math.min(frameCount - 1, desiredFrame + distance);
        const lowerImage = frames[lowerFrame];
        const upperImage = frames[upperFrame];

        if (lowerImage?.complete && lowerImage.naturalWidth) {
          frameToDraw = lowerFrame;
          image = lowerImage;
          break;
        }

        if (upperImage?.complete && upperImage.naturalWidth) {
          frameToDraw = upperFrame;
          image = upperImage;
          break;
        }
      }
    }

    if (!image?.complete || !image.naturalWidth || renderedFrame === frameToDraw) return;

    sizeCanvas(image);
    renderedFrame = frameToDraw;
  };

  const queueDraw = () => {
    if (!drawQueued) {
      drawQueued = true;
      requestAnimationFrame(draw);
    }
  };

  const loadFrame = (index, priority = false) => {
    if (frames[index]) return;

    const image = new Image();
    image.decoding = 'async';
    image.src = frameUrl(index);
    if (priority) image.fetchPriority = 'high';
    image.onload = () => {
      if (index === desiredFrame || renderedFrame < 0) queueDraw();
    };
    frames[index] = image;
  };

  const preloadFrames = () => {
    loadFrame(0, true);

    // Load an evenly-spaced skeleton first so rapid scrolling always has a nearby frame.
    if (story.getBoundingClientRect().top < window.innerHeight * 1.2) {
      for (let index = 24; index < frameCount; index += 24) loadFrame(index);
    }
  };

  const handleScroll = () => {
    const rect = story.getBoundingClientRect();
    const scrollable = Math.max(1, rect.height - window.innerHeight);
    const progress = reduceMotion ? 0 : clamp(-rect.top / scrollable);

    desiredFrame = Math.min(frameCount - 1, Math.round(progress * (frameCount - 1)));
    activatePanel(Math.min(panels.length - 1, Math.floor(progress * panels.length)));
    if (progressBar) progressBar.style.transform = `scaleX(${progress})`;

    for (let distance = 0; distance <= 14; distance += 1) {
      loadFrame(Math.min(frameCount - 1, desiredFrame + distance), distance < 3);
      if (distance > 0) loadFrame(Math.max(0, desiredFrame - distance), distance < 3);
    }
    queueDraw();
  };

  preloadFrames();
  window.addEventListener('scroll', handleScroll, { passive: true });
  window.addEventListener('resize', () => {
    renderedFrame = -1;
    handleScroll();
  });
  handleScroll();
});

scrollVideoBlocks.forEach((block) => {
  const video = block.querySelector('video');
  if (!video) return;

  let duration = 0;
  let targetTime = 0;
  let currentTime = 0;
  let ticking = false;

  const calculate = () => {
    if (!duration) return;

    const rect = block.getBoundingClientRect();
    const scrollable = Math.max(1, rect.height - window.innerHeight);
    const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
    targetTime = progress >= 0.995 ? duration : progress * duration;

    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };

  const update = () => {
    const edgeFrame = targetTime === 0 || targetTime === duration;
    currentTime += (targetTime - currentTime) * (edgeFrame ? 0.45 : 0.22);
    if (edgeFrame || Math.abs(targetTime - currentTime) < 0.015) {
      currentTime = targetTime;
      ticking = false;
    } else {
      requestAnimationFrame(update);
    }

    try {
      video.currentTime = Math.min(duration, Math.max(0, currentTime));
    } catch (_error) {
      ticking = false;
    }
  };

  const init = () => {
    duration = video.duration || 0;
    video.pause();
    calculate();
  };

  if (video.readyState >= 1) {
    init();
  } else {
    video.addEventListener('loadedmetadata', init, { once: true });
  }

  window.addEventListener('scroll', calculate, { passive: true });
  window.addEventListener('resize', calculate);
});

/* Scrub a video from its own position in the viewport. Deliberately not the
   [data-fg-product-video-final] traveller above: that one lifts the video out
   of the flow and flies it across the page from a slot beside the hero, which
   is the bifold treatment. This one never moves. It sits where it is rendered
   and only maps scroll progress onto currentTime.

   Verification note: this cannot be checked by watching it. Headless runs about
   one rAF per render and a hidden tab throttles them to nothing, so a real
   scroll reads as "did not move" in both. Assert on the seek instead, the way
   the colour rail release was proved. */
document.querySelectorAll('[data-fg-scrub-video]').forEach((video) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  video.muted = true;
  video.playsInline = true;

  let duration = 0;
  let ticking = false;
  let primed = false;

  /* iOS Safari will not paint a frame from a currentTime seek on a video that
     has never played. The decoder is not primed, and preload="auto" is treated
     as metadata-only there, so the element sits on its first frame while every
     seek is accepted and quietly ignored. That is why this worked everywhere
     except iOS.

     Muted inline playback is allowed without a user gesture, so starting it
     once and immediately pausing primes the decoder and starts the buffering
     that seeking needs. Harmless on desktop, which is why it is not behind a
     UA check: a muted play/pause nobody sees beats sniffing for Safari.

     play() can still be rejected (low power mode, for one), so a rejection
     re-arms the flag and a one-shot touchstart tries again on the first real
     interaction. */
  const primeDecoder = () => {
    if (primed) return;
    primed = true;

    const started = video.play();
    if (started && typeof started.then === 'function') {
      started.then(() => {
        video.pause();
        updateScrub();
      }).catch(() => {
        primed = false;
      });
      return;
    }

    try {
      video.pause();
    } catch (_error) {
      primed = false;
    }
  };

  const seekVideo = (time) => {
    if (!duration || Number.isNaN(time)) return;
    const nextTime = clamp(time, 0, Math.max(0, duration - 0.035));
    if (Math.abs(video.currentTime - nextTime) < 0.025) return;
    try {
      video.currentTime = nextTime;
    } catch (_error) {
      // Seeks can be rejected before enough metadata has arrived.
    }
  };

  const updateScrub = () => {
    ticking = false;

    const rect = video.getBoundingClientRect();
    const viewport = window.innerHeight || 0;
    if (!rect.height || !viewport) return;

    /* Prime as it approaches rather than on load, so a page carrying several of
       these does not start every decoder at once on a phone. One viewport of
       margin is enough to be ready before the rotation is asked for. */
    if (!primed && rect.top < viewport * 2 && rect.bottom > -viewport) {
      primeDecoder();
    }

    if (!duration) return;

    /* Runs from the element being half on screen to it being centred, which
       works out at exactly half a viewport of scroll whatever the element's
       height.

       Both ends of this have been wrong once. Across a full pass, the last
       frames only arrived after the element had left the top of the viewport,
       so the end of the rotation was never seen. Starting from the top edge
       entering the viewport instead spent the opening frames below the fold
       and lost the beginning. Half-visible to centred keeps both: the rotation
       starts as the product appears and finishes with it settled and fully in
       view, then holds the last frame. */
    const start = viewport - (rect.height / 2);
    const travel = viewport / 2;
    const progress = clamp((start - rect.top) / Math.max(1, travel));
    seekVideo(progress >= 0.995 ? Math.max(0, duration - 0.035) : progress * duration);
  };

  const requestScrubUpdate = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateScrub);
  };

  const initScrub = () => {
    duration = video.duration || 0;
    if (!duration) return;
    video.pause();
    updateScrub();
  };

  if (video.readyState >= 1) {
    initScrub();
  } else {
    video.addEventListener('loadedmetadata', initScrub, { once: true });
  }

  /* loadedmetadata can fire on iOS with no decoded frame yet, so re-run once a
     frame actually exists. Without this the first seek lands before there is
     anything to paint and the rotation appears to start late. */
  video.addEventListener('loadeddata', () => {
    if (!duration) initScrub();
    updateScrub();
  }, { once: true });

  // Last resort if autoplay-to-prime was refused: the first touch is a gesture.
  document.addEventListener('touchstart', () => {
    if (!primed) primeDecoder();
  }, { once: true, passive: true });

  window.addEventListener('scroll', requestScrubUpdate, { passive: true });
  window.addEventListener('resize', requestScrubUpdate);
  window.addEventListener('load', requestScrubUpdate);
});

document.querySelectorAll('[data-fg-product-video-final]').forEach((finalVideo) => {
  const startSlot = document.querySelector('[data-fg-product-video-start]');
  const targetSlot = finalVideo.closest('.fg-product-why__media');
  const source = finalVideo.currentSrc || finalVideo.querySelector('source')?.src || finalVideo.getAttribute('src');

  if (
    !startSlot ||
    !targetSlot ||
    !source ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  finalVideo.muted = true;
  finalVideo.playsInline = true;
  finalVideo.preload = 'metadata';

  try {
    finalVideo.load();
  } catch (_error) {
    // Metadata loading is best-effort; the loadedmetadata handlers below retry setup.
  }

  let duration = 0;
  let scrollStart = 0;
  let scrollEnd = 1;
  let mobileScrollStart = 0;
  let mobileScrollEnd = 1;
  let ticking = false;

  const dockVideo = () => {
    if (finalVideo.parentElement !== targetSlot) {
      targetSlot.prepend(finalVideo);
    }

    finalVideo.classList.remove('fg-product-traveller-float', 'is-active');
    targetSlot.classList.add('is-product-video-docked');
    finalVideo.style.removeProperty('width');
    finalVideo.style.removeProperty('height');
    finalVideo.style.removeProperty('transform');
  };

  const floatVideo = () => {
    if (finalVideo.parentElement !== document.body) {
      document.body.appendChild(finalVideo);
    }

    targetSlot.classList.remove('is-product-video-docked');
    finalVideo.classList.add('fg-product-traveller-float', 'is-active');
  };

  const seekVideo = (time) => {
    if (!duration || Number.isNaN(time)) return;

    const nextTime = clamp(time, 0, Math.max(0, duration - 0.035));
    if (Math.abs(finalVideo.currentTime - nextTime) < 0.025) return;

    try {
      finalVideo.currentTime = nextTime;
    } catch (_error) {
      // Browsers can reject seeks before enough metadata is available.
    }
  };

  const measureTravel = () => {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const startRect = startSlot.getBoundingClientRect();
    const targetRect = targetSlot.getBoundingClientRect();
    const startDocTop = startRect.top + scrollY;
    const targetDocTop = targetRect.top + scrollY;

    scrollStart = Math.max(0, startDocTop - window.innerHeight * 0.18);
    scrollEnd = Math.max(scrollStart + 1, targetDocTop - Math.max(96, window.innerHeight * 0.16));
    mobileScrollStart = Math.max(0, targetDocTop - window.innerHeight * 0.82);
    mobileScrollEnd = mobileScrollStart + Math.max(1, window.innerHeight * 0.7);
  };

  const updateTravel = () => {
    ticking = false;

    if (!duration) return;

    const scrollY = window.scrollY || window.pageYOffset || 0;

    if (window.innerWidth <= 860) {
      dockVideo();
      const mobileProgress = clamp(
        (scrollY - mobileScrollStart) / Math.max(1, mobileScrollEnd - mobileScrollStart)
      );
      seekVideo(mobileProgress >= 0.995 ? duration : mobileProgress * duration);
      return;
    }

    const progress = clamp((scrollY - scrollStart) / Math.max(1, scrollEnd - scrollStart));
    const startRect = startSlot.getBoundingClientRect();
    const targetRect = targetSlot.getBoundingClientRect();
    const travelTime = progress * duration;

    seekVideo(progress >= 0.995 ? duration : travelTime);

    if (progress >= 0.995) {
      dockVideo();
      return;
    }

    floatVideo();

    const arc = Math.sin(progress * Math.PI) * -72;
    const x = startRect.left + (targetRect.left - startRect.left) * progress;
    const y = startRect.top + (targetRect.top - startRect.top) * progress + arc;
    const width = startRect.width + (targetRect.width - startRect.width) * progress;
    const height = startRect.height + (targetRect.height - startRect.height) * progress;

    finalVideo.style.width = `${Math.max(1, width)}px`;
    finalVideo.style.height = `${Math.max(1, height)}px`;
    finalVideo.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  const requestTravelUpdate = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateTravel);
  };

  const initTravel = () => {
    duration = finalVideo.duration || 0;
    if (!duration) return;

    finalVideo.pause();
    seekVideo(0.001);
    measureTravel();
    window.setTimeout(() => {
      seekVideo(0);
      updateTravel();
    }, 80);
  };

  if (finalVideo.readyState >= 1) {
    initTravel();
  } else {
    finalVideo.addEventListener('loadedmetadata', initTravel, { once: true });
  }

  window.addEventListener('scroll', requestTravelUpdate, { passive: true });
  window.addEventListener('resize', () => {
    measureTravel();
    requestTravelUpdate();
  });
  window.addEventListener('load', () => {
    measureTravel();
    requestTravelUpdate();
  });
});

/* WindowCAD reads its `tracking` parameter once, when the embed session starts,
   and never looks at the URL again. So the stamp the frame was loaded with is
   the stamp the finished quote arrives with, and it has to keep matching what
   the visitor actually chose.

   Until 2026-08-09 it did not. `loadQuoteFrame` wrote the stamped URL back over
   `data-quote-iframe-src` and `data-quote-url`, destroying the pristine address,
   and the consent listener below skipped any frame that already had a `src`. A
   visitor who chose "necessary only", got a frame stamped `rejected-cookies` and
   then changed their mind in the footer kept that stamp for the rest of the
   session: their journey id, their links and their consent record all updated
   around a frame that was still telling the office they had refused. Every quote
   completed that way was filed against a choice they had already reversed.

   The two source attributes are now left alone, exactly as `refreshWindowCadLinks`
   leaves `dataset.fgQuoteBaseUrl` alone, so the stamp can always be re-derived
   from the address the page was served with. */
const engagedQuoteFrames = new WeakSet();

const quoteFrameTrackedUrl = (frameWrap) => windowCadUrlWithReference(
  frameWrap?.querySelector('iframe[data-quote-iframe-src]')?.getAttribute('data-quote-iframe-src')
    || frameWrap?.getAttribute('data-quote-url')
    || '',
);

/* THE QUOTE EMBED IS NOT GATED ON CONSENT, and that is a deliberate exception
   to the consent model rather than an oversight.

   Three reasons, and the third is the one that decides it. The tool is the
   service the page exists to provide, so loading it is what the visitor came
   for. Its URL carries no identifier without consent — `windowCadUrlWithReference`
   stamps `cookie-consent-not-accepted` or the URL-derived ad reference, neither
   of which is stored on the device. And there is no placeholder UI for a waiting
   state: gating it would leave an unexplained empty panel on every product page,
   while building a load button back would breach the standing rule in `AI.md`
   against exactly that.

   What IS gated is the measurement. `trackWebsiteEvent` below still records
   nothing until consent, so an ungated embed produces an aggregate total and no
   journey. If the owner later wants the frame held back until a choice, the gate
   goes here and it needs a designed placeholder first. */
const loadQuoteFrame = (frameWrap) => {
  const quoteIframe = frameWrap?.querySelector('iframe[data-quote-iframe-src]');
  const quoteSrc = quoteIframe?.getAttribute('data-quote-iframe-src');

  if (!quoteIframe || !quoteSrc || quoteIframe.getAttribute('src')) {
    return;
  }

  delete frameWrap.dataset.quoteWaitingForConsent;
  const trackedQuoteSrc = windowCadUrlWithReference(quoteSrc);
  quoteIframe.setAttribute('src', trackedQuoteSrc);
  trackWebsiteEvent('quote_iframe_loaded', {
    cta: 'Embedded instant quote',
    product_collection: new URL(trackedQuoteSrc).searchParams.get('productCollection') || '',
  });
  frameWrap.classList.add('is-loaded');
};

/* Re-stamp a frame that is already loaded, because the visitor has just changed
   what we are allowed to know about them.

   Reloading the embed throws away whatever has been configured in it, so it only
   happens while the tool is untouched. Once somebody is part way through a job,
   the half-built quote is worth more than the attribution row and the frame is
   left where it is; the links and the expand/new-tab URL around it still get
   corrected. Same order of priorities as the non-blocking Meta relay: losing an
   attribution row costs a row, losing the lead costs the job. */
const restampQuoteFrame = (frameWrap) => {
  const quoteIframe = frameWrap?.querySelector('iframe[data-quote-iframe-src]');
  const loadedSrc = quoteIframe?.getAttribute('src');
  if (!loadedSrc || engagedQuoteFrames.has(frameWrap)) return;

  const trackedQuoteSrc = quoteFrameTrackedUrl(frameWrap);
  if (!trackedQuoteSrc || trackedQuoteSrc === loadedSrc) return;

  quoteIframe.setAttribute('src', trackedQuoteSrc);
  /* The first load happened without consent, so it was only ever counted as an
     aggregate total. Record the open against the journey the visitor now has,
     or the funnel loses the step entirely for everyone who accepts late. */
  trackWebsiteEvent('quote_iframe_loaded', {
    cta: 'Embedded instant quote',
    product_collection: new URL(trackedQuoteSrc).searchParams.get('productCollection') || '',
  });
};

const scheduleQuoteFrameLoad = (frameWrap, delay = 0) => {
  if (!frameWrap || frameWrap.dataset.quoteLoadScheduled === 'true') return;
  // Ungated for the reasons on `loadQuoteFrame` above.
  frameWrap.dataset.quoteLoadScheduled = 'true';
  const load = () => loadQuoteFrame(frameWrap);

  if (delay > 0) {
    window.setTimeout(() => runWhenIdle(load, 1600), delay);
    return;
  }

  runWhenIdle(load, 1400);
};

const quoteAutoloadFrames = [...document.querySelectorAll('[data-quote-frame-wrap][data-quote-autoload]')];

if ('IntersectionObserver' in window) {
  const quoteFrameObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;

      scheduleQuoteFrameLoad(entry.target);
      quoteFrameObserver.unobserve(entry.target);
    });
  }, {
    rootMargin: '280px 0px',
    threshold: 0.01,
  });

  quoteAutoloadFrames.forEach((frameWrap) => {
    if (frameWrap.dataset.quoteAutoload === 'idle') {
      scheduleQuoteFrameLoad(frameWrap, 900);
      return;
    }

    quoteFrameObserver.observe(frameWrap);
  });
} else {
  quoteAutoloadFrames.forEach((frameWrap) => {
    scheduleQuoteFrameLoad(frameWrap, frameWrap.dataset.quoteAutoload === 'idle' ? 900 : 0);
  });
}

/* A click that lands inside a cross-origin iframe is invisible to us, except
   that the window loses focus while the iframe becomes the active element. That
   is the same tell the tool cue uses further down to stop the ghost hand, and it
   is what keeps `restampQuoteFrame` from reloading a quote somebody is building.
   The pointer press is the cheaper half of the pair; the placeholder's own
   buttons are excluded, since pressing "Load quote tool" is not touching it. */
const quoteFrames = [...document.querySelectorAll('[data-quote-frame-wrap]')];

quoteFrames.forEach((frameWrap) => {
  frameWrap.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button, a')) return;
    if (!frameWrap.querySelector('iframe[src]')) return;
    engagedQuoteFrames.add(frameWrap);
  });
});

window.addEventListener('blur', () => {
  const active = document.activeElement;
  if (active?.tagName !== 'IFRAME') return;
  const frameWrap = active.closest('[data-quote-frame-wrap]');
  if (frameWrap) engagedQuoteFrames.add(frameWrap);
});

window.addEventListener('fenster:cookie-preferences-updated', () => {
  quoteFrames.forEach((frameWrap) => {
    if (frameWrap.querySelector('iframe[src]')) {
      restampQuoteFrame(frameWrap);
      return;
    }
    if (!frameWrap.hasAttribute('data-quote-autoload')) return;
    delete frameWrap.dataset.quoteLoadScheduled;
    scheduleQuoteFrameLoad(frameWrap, frameWrap.dataset.quoteAutoload === 'idle' ? 150 : 0);
  });
});

const quoteTouchQuery = window.matchMedia('(max-width: 860px)');
let quoteTouchLockTimer = 0;
let quoteTouchScrollY = 0;

const unlockQuotePageScroll = () => {
  if (!document.documentElement.classList.contains('fg-quote-touch-lock')) return;

  document.documentElement.classList.remove('fg-quote-touch-lock');
  document.body.style.removeProperty('position');
  document.body.style.removeProperty('top');
  document.body.style.removeProperty('left');
  document.body.style.removeProperty('right');
  document.body.style.removeProperty('width');
  window.scrollTo(0, quoteTouchScrollY);
  window.fensterLenis?.start?.();
};

const lockQuotePageScroll = () => {
  if (!quoteTouchQuery.matches) return;

  window.clearTimeout(quoteTouchLockTimer);
  quoteTouchScrollY = window.scrollY || window.pageYOffset || 0;

  if (!document.documentElement.classList.contains('fg-quote-touch-lock')) {
    window.fensterLenis?.stop?.();
    document.documentElement.classList.add('fg-quote-touch-lock');
    document.body.style.position = 'fixed';
    document.body.style.top = `-${quoteTouchScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
  }

  quoteTouchLockTimer = window.setTimeout(unlockQuotePageScroll, 2400);
};

document.querySelectorAll('[data-quote-frame-wrap]').forEach((frameWrap) => {
  frameWrap.addEventListener('touchstart', lockQuotePageScroll, { passive: true });
  frameWrap.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      lockQuotePageScroll();
    }
  });
});

['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach((eventName) => {
  window.addEventListener(eventName, () => {
    window.clearTimeout(quoteTouchLockTimer);
    quoteTouchLockTimer = window.setTimeout(unlockQuotePageScroll, 180);
  }, { passive: true });
});

quoteTouchQuery.addEventListener?.('change', () => {
  if (!quoteTouchQuery.matches) {
    unlockQuotePageScroll();
  }
});

document.querySelectorAll('[data-load-quote]').forEach((quoteLoadButton) => {
  quoteLoadButton.addEventListener('click', () => {
    const quoteCard = quoteLoadButton.closest('[data-quote-card]') || quoteLoadButton.closest('section') || document;
    const frameWrap = quoteCard.matches?.('[data-quote-frame-wrap]')
      ? quoteCard
      : quoteCard.querySelector('[data-quote-frame-wrap]');

    trackWebsiteEvent('quote_opened', { cta: (quoteLoadButton.textContent || 'Load quote tool').trim().slice(0, 120) });
    loadQuoteFrame(frameWrap);
  });
});

document.querySelectorAll('[data-fullscreen-quote]').forEach((quoteFullscreenButton) => {
  quoteFullscreenButton.addEventListener('click', async () => {
    const quoteCard = quoteFullscreenButton.closest('[data-quote-card]') || quoteFullscreenButton.closest('section') || document;
    const frameWrap = quoteCard.querySelector('[data-quote-frame-wrap]');
    /* Derived here rather than read off the wrapper. The attribute holds the
       address the page was served with, so the new-tab fallback used to open an
       unstamped WindowCAD session and lose the journey altogether. */
    const quoteUrl = quoteFrameTrackedUrl(frameWrap);

    trackWebsiteEvent('quote_opened', { cta: (quoteFullscreenButton.textContent || 'Expand quote tool').trim().slice(0, 120) });
    loadQuoteFrame(frameWrap);

    try {
      if (frameWrap?.requestFullscreen) {
        await frameWrap.requestFullscreen();
        return;
      }
    } catch (_error) {
      // Fall through to opening the designer in a new tab.
    }

    if (quoteUrl) {
      window.open(quoteUrl, '_blank', 'noopener');
    }
  });
});

/* WindowCAD step bridge.

   The quote tool is a third-party iframe on another origin, so nothing that
   happens inside it is visible from this page. WindowCAD's own "Analytics
   JavaScript" field runs a small script that postMessages screen changes out;
   this is the only thing that listens to it.

   WHY IT EXISTS: between `quote_iframe_loaded` and `quote_completed` there was
   nothing at all, so a funnel that loses people INSIDE the tool looked exactly
   like one nobody opened. On 2026-09-05 that gap was the difference between
   "the homepage embed is broken" and "the homepage embed is ignored", and it
   could not be settled from any data we held.

   EVERYTHING HERE TREATS THE MESSAGE AS UNTRUSTED INPUT FROM ANOTHER ORIGIN.
   The origin is compared exactly, the event name is checked against a fixed
   set, the label is truncated, and no numeric value from inside the tool is
   ever forwarded as a price. A step label is a screen name, not an answer a
   customer gave. */
const WINDOWCAD_BRIDGE_ORIGIN = 'https://www.windowsoftware.co.uk';
const windowCadBridgeEvents = new Set([
  'quote_tool_engaged',
  'quote_step',
  'quote_tool_left',
]);
const windowCadBridgeSeen = new Set();

window.addEventListener('message', (messageEvent) => {
  /* An exact origin match, not `endsWith` — `notwindowsoftware.co.uk` would
     pass a suffix test and this listener writes into the lead funnel. */
  if (messageEvent.origin !== WINDOWCAD_BRIDGE_ORIGIN) return;

  const message = messageEvent.data;
  if (!message || typeof message !== 'object') return;
  if (message.source !== 'fenster-windowcad') return;
  if (!windowCadBridgeEvents.has(message.event)) return;

  const label = typeof message.label === 'string'
    ? message.label.replace(/\s+/g, ' ').trim().slice(0, 80)
    : '';

  /* One row per step per page view. The designer re-renders constantly and the
     bridge is debounced but not deduplicated across a session; a repeated step
     is noise, and noise in this table is what makes a funnel unreadable. */
  const seenKey = `${message.event}|${label}`;
  if (windowCadBridgeSeen.has(seenKey)) return;
  windowCadBridgeSeen.add(seenKey);

  /* Somebody is now part way through a quote, so protect the half-built job.
     `restampQuoteFrame` reloads a frame when consent changes, which throws away
     whatever has been configured in it. `engagedQuoteFrames` is what holds it
     back, and until now it was only set by our own load and expand buttons —
     an autoloaded frame someone started using was never marked at all.

     Matched on `contentWindow`, so only the frame that actually sent the
     message is marked. Same priority as everywhere else in this file: losing an
     attribution row costs a row, losing the lead costs the job. */
  if (message.event === 'quote_tool_engaged' || message.event === 'quote_step') {
    document.querySelectorAll('[data-quote-frame-wrap]').forEach((frameWrap) => {
      const frame = frameWrap.querySelector('iframe');
      if (frame && frame.contentWindow === messageEvent.source) {
        engagedQuoteFrames.add(frameWrap);
      }
    });
  }

  /* Consent, bot filtering, the aggregate fallback and the FG2 journey
     reference are all `trackWebsiteEvent`'s job already, so the bridge does not
     repeat any of it.

     `message.tracking` is DELIBERATELY IGNORED. The frame echoes back the
     reference we stamped on it, which is useful when reading a session by hand,
     but taking it as identity here would let anything that can post a message
     write a step into a journey of its own choosing. The journey always comes
     from this page's own storage. */
  trackWebsiteEvent(message.event, { cta: label });
});

const pageGradientMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ? null
  : {
      frame: 0,
    };

if (pageGradientMotion) {
  const rootStyle = document.documentElement.style;
  const mobileGradientQuery = window.matchMedia('(max-width: 860px)');
  const hasHomeGradient = Boolean(document.querySelector('.generated-page--home-lab'));

  const updatePageGradient = () => {
    pageGradientMotion.frame = 0;
    const scrollRange = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = clamp((window.scrollY || 0) / scrollRange);
    const waveA = Math.sin(progress * Math.PI * 2.4);
    const waveB = Math.cos(progress * Math.PI * 1.8);
    const waveC = Math.sin((progress * Math.PI * 2) + 1.4);
    const useMobileHomeGradient = hasHomeGradient && mobileGradientQuery.matches;
    const greenX = useMobileHomeGradient ? 8 + waveA * 2 + progress * 8 : 6 + waveA * 10 + progress * 34;
    const greenY = useMobileHomeGradient ? 8 + waveB * 3 + progress * 14 : 8 + waveB * 18 + progress * 58;
    const blueX = useMobileHomeGradient ? 98 + waveC * 2 - progress * 8 : 92 + waveC * 12 - progress * 42;
    const blueY = useMobileHomeGradient ? 46 + waveA * 3 + progress * 12 : 10 + waveA * 16 + progress * 52;
    const washX = useMobileHomeGradient ? 50 + waveB * 4 - progress * 3 : 50 + waveB * 14 - progress * 8;
    const washY = useMobileHomeGradient ? 52 + waveC * 4 + progress * 8 : 44 + waveC * 16 + progress * 34;
    const greenAlpha = useMobileHomeGradient ? 0.01 + ((waveC + 1) / 2) * 0.008 : 0.15 + ((waveC + 1) / 2) * 0.18 + progress * 0.08;
    const blueAlpha = useMobileHomeGradient ? 0.008 + ((waveB + 1) / 2) * 0.006 : 0.13 + ((waveB + 1) / 2) * 0.14 + (1 - progress) * 0.05;
    const washAlpha = useMobileHomeGradient ? 0.9 + ((waveA + 1) / 2) * 0.06 : 0.36 + ((waveA + 1) / 2) * 0.28;
    const greenSize = useMobileHomeGradient ? '8%' : '30%';
    const blueSize = useMobileHomeGradient ? '9%' : '34%';
    const washSize = useMobileHomeGradient ? '20%' : '42%';

    rootStyle.setProperty('--fg-gradient-green-x', `${greenX.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-green-y', `${greenY.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-blue-x', `${blueX.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-blue-y', `${blueY.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-wash-x', `${washX.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-wash-y', `${washY.toFixed(2)}%`);
    rootStyle.setProperty('--fg-gradient-green-alpha', greenAlpha.toFixed(3));
    rootStyle.setProperty('--fg-gradient-blue-alpha', blueAlpha.toFixed(3));
    rootStyle.setProperty('--fg-gradient-wash-alpha', washAlpha.toFixed(3));
    rootStyle.setProperty('--fg-gradient-green-size', greenSize);
    rootStyle.setProperty('--fg-gradient-blue-size', blueSize);
    rootStyle.setProperty('--fg-gradient-wash-size', washSize);
  };

  const requestPageGradientUpdate = () => {
    if (!pageGradientMotion.frame) {
      pageGradientMotion.frame = requestAnimationFrame(updatePageGradient);
    }
  };

  window.addEventListener('scroll', requestPageGradientUpdate, { passive: true });
  window.addEventListener('resize', requestPageGradientUpdate);
  requestPageGradientUpdate();
}

const depthItems = [...document.querySelectorAll('[data-fg-depth]')];

const updateDepthItems = () => {
  depthItems.forEach((item) => {
    const rect = item.getBoundingClientRect();
    const strength = Number(item.getAttribute('data-fg-depth') || 0.08);
    const centerDistance = (rect.top + rect.height / 2) - window.innerHeight / 2;
    const offset = clamp(-centerDistance / Math.max(1, window.innerHeight), -1, 1) * strength * 180;
    item.style.setProperty('--fg-parallax-y', `${offset.toFixed(2)}px`);
  });
};

if (depthItems.length) {
  window.addEventListener('scroll', updateDepthItems, { passive: true });
  window.addEventListener('resize', updateDepthItems);
  updateDepthItems();
}

/* ---- Settling the "this is live" cue on /online-quote/ ---------------------
   The embed reads as a screenshot until it is touched, so the frame carries a
   ring and a line telling the visitor to go straight in. Both stop the moment
   they do, because a cue that keeps insisting after it has been taken is noise.

   **A click inside a cross-origin iframe cannot be observed.** The window
   losing focus while that iframe is the active element is the standard proxy
   for it and is what this listens for, alongside a pointerdown anywhere on the
   tool for the case where someone grabs the scrollbar or a control first.

   Deliberately does NOT fire `quote_opened`. That metric is the before-and-after
   for this exact change (21 deliberate opens against 182 exposures in the 24
   days to 5 August 2026), and widening what counts as an open at the same time
   as trying to move it would make the comparison meaningless. */
const toolCue = document.querySelector('[data-fg-tool-cue]');

if (toolCue) {
  const settleToolCue = () => toolCue.classList.add('is-engaged');

  window.addEventListener('blur', () => {
    const active = document.activeElement;
    if (active && active.tagName === 'IFRAME' && toolCue.contains(active)) {
      settleToolCue();
    }
  });

  toolCue.addEventListener('pointerdown', settleToolCue);
}

/* ---- The mechanism is drawn in by the scroll on /casement-windows/ ----------
   The lock photograph comes in from the left as the security chapter rises
   through the viewport. Owner instruction, 2026-08-05: the first version fired
   once on a threshold and read like a slide transition, so the scroll is the
   timeline now. The part is wherever the scroll has put it, it reverses when you
   scroll back, and there is nothing to trigger or to miss.

   Written as a custom property on a wrapper, with the drift staying on the image
   inside it, so the two never share a transform. There is no CSS transition on
   the wrapper on purpose: the position is recomputed each scroll event, and a
   transition on top would lag behind the cursor.

   Eased out rather than linear, so it decelerates onto its mark instead of
   tracking the scrollbar one to one, which is the difference between a part
   settling and a layer sliding.

   Reduced motion is never attached, so the part simply sits where it belongs. */
const lockArrive = document.querySelector('[data-fg-lock-arrive]');

if (lockArrive && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const LOCK_TRAVEL = 26;   // per cent of its own width

  const updateLockArrive = () => {
    const rect = lockArrive.getBoundingClientRect();
    const viewport = Math.max(1, window.innerHeight);
    /* Nought while the part is still below the fold, one by the time it has
       risen to a little above the middle, so it is settled before it is the
       thing you are looking at rather than still moving under the eye. */
    const from = viewport;
    const to = viewport * 0.42;
    const progress = clamp((from - rect.top) / Math.max(1, from - to), 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    lockArrive.style.setProperty('--fg-lock-x', `${((eased - 1) * LOCK_TRAVEL).toFixed(2)}%`);
  };

  window.addEventListener('scroll', updateLockArrive, { passive: true });
  window.addEventListener('resize', updateLockArrive);
  updateLockArrive();
}

/* ---------- The three figures, one at a time, on the scroll ----------------
   Owner, 2026-09-06: "the 3x spec figures feel bunched up now, can they hold
   one position and cycle through?", and then "the spec points dont change with
   the scroll."

   They were bunched because they moved into the left hand column when the
   profile took a column of its own, which halved the room three of them had to
   share. Holding one position fixes that properly rather than shaving type: a
   single figure gets the whole column and can be set large.

   THE FIRST VERSION USED A TIMER, AND THAT WAS THE WRONG INSTRUMENT. Everything
   else on this page is scrubbed from the scroll, so a figure changing on its own
   clock reads as a different component that happens to be sitting here. It also
   meant the change could happen while you were reading, or not happen at all
   while you were. Now it advances with the wheel like everything else, and as a
   consequence it needs no pause control: nothing moves unless the reader moves
   it, so WCAG 2.2.2 does not apply and the indicators can go back to being
   indicators.

   THE BAND IS DERIVED, NOT GUESSED. The chapter is pinned for `reveal + hold`;
   the reveal is spent uncovering it and is no use here, because the figures are
   still behind the plate. So the cycle runs across the HOLD alone, and where the
   hold begins is read from the same two numbers the CSS uses: the negative
   margin is the reveal, and the panel's height less its sticky child is the
   whole range.

   Off the pinned path (a phone, reduced motion, a viewport too short to pin)
   there is no range to read, so it falls back to the block's own travel through
   the viewport. */
/* How far the lifting plate travels PAST the header before the line has
   finished typing, and how much further the stacked-layout heat sweep gets
   after that. Both are plate travel, which is 1:1 with scroll while the chapter
   is held, so they are also scroll distances.

   DECLARED HERE, ABOVE THE FIGURES, BECAUSE THE FIGURES HAVE TO QUEUE BEHIND
   BOTH OF THEM. Change one of these and the figures move with it, which is the
   point: on a phone all three play inside the same hold and the owner's
   standing note is that each finishes before the next starts. */
const CAS_TYPE_TRAVEL = 190;
const CAS_SWEEP_TRAVEL = 300;

const statCycles = [...document.querySelectorAll('[data-fg-cas-cycle]')];

statCycles.forEach((cycle) => {
  const items = [...cycle.querySelectorAll('[data-fg-cas-cycle-item]')];

  if (items.length < 2) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  cycle.classList.add('is-cycling');

  const panel = cycle.closest('.fg-cas-stack__panel');
  const sticky = panel && panel.querySelector('.fg-cas-under');

  let index = -1;
  let queued = false;

  const dots = document.createElement('div');
  dots.className = 'fg-cas-stats__dots';
  dots.setAttribute('aria-hidden', 'true');

  const marks = items.map(() => {
    const mark = document.createElement('span');
    mark.className = 'fg-cas-stats__dot';
    dots.appendChild(mark);
    return mark;
  });

  cycle.appendChild(dots);

  const show = (next) => {
    if (next === index) return;
    index = next;
    items.forEach((item, i) => item.classList.toggle('is-current', i === next));
    marks.forEach((mark, i) => mark.classList.toggle('is-current', i === next));
  };

  const progress = () => {
    if (panel && sticky) {
      const panelRect = panel.getBoundingClientRect();
      const range = panelRect.height - sticky.getBoundingClientRect().height;

      if (range > 1) {
        const offset = parseFloat(getComputedStyle(document.documentElement)
          .getPropertyValue('--site-header-main-height')) || 0;
        const raw = clamp((offset - panelRect.top) / range, 0, 1);
        /* Where the uncovering ends and the hold begins. */
        const reveal = Math.max(0, -parseFloat(getComputedStyle(panel).marginTop) || 0);

        /* AND THEN THEY QUEUE. Owner: "We're still missing the swipe through
           0.95/a+/six section on mobile."

           They were not missing and they were not cut off -- measured at
           390x844 the block is 100% visible for the whole pin. They were
           UNREADABLE because they ran across the entire hold while the line was
           typing and the cutaway was sweeping: the first figure held for 1,000px
           and the other two went by in about 350px at the end, underneath two
           other animations.

           Two columns can afford that, because there the sweep does not run
           until the chapter releases, so the figures have the hold to
           themselves. Stacked, everything happens inside the hold, so the
           figures wait for the other two to finish. Detected off the media box
           rather than a breakpoint: it is only sticky in the two-column
           layout. */
        /* STACKED, THE FIGURES ARE NOT ON THE PINNED SCREEN AT ALL, so hanging
           them off the hold was always going to fail. Owner, three times, last
           as "That spec section ani is still completely lost on mobile".

           Measured at 390x750, which is a phone with Safari's bars showing:
           the cutaway occupies 99..342, the chapter head 412..647, and the
           figures 647..788 -- they START at the fold and run 38px past it. The
           site's chat assistant is `position: fixed` at 634..750 with
           `z-index: 1100`, so it covers what little would have shown. During
           the whole pin they are simply not on screen, which is why every
           adjustment to their timing changed nothing: the timing was never the
           problem, the composition was.

           Shrinking the cutaway to claw back 168px was the other option and the
           owner offered it, but it is fragile -- it has to hold at every phone
           height and still clear a fixed overlay this page does not own. The
           figures instead cycle on their OWN travel through the viewport, the
           fallback below, so they animate exactly when they can be seen. That
           is the owner's other suggestion, trigger them later, made precise.

           Two columns keep the hold-based version: there the figures sit beside
           the cutaway, well inside the screen, and the sweep does not start
           until the chapter releases, so they have the hold to themselves. */
        const media = panel.querySelector('.fg-cas-energy__media');
        const stacked = !media || getComputedStyle(media).position !== 'sticky';

        if (!stacked) {
          const start = clamp(reveal / range, 0, 0.95);
          return clamp((raw - start) / Math.max(0.01, 1 - start), 0, 1);
        }
      }
    }

    const rect = cycle.getBoundingClientRect();
    const viewport = Math.max(1, window.innerHeight);
    return clamp((viewport * 0.85 - rect.top) / (viewport * 0.6), 0, 1);
  };

  const update = () => {
    queued = false;
    show(Math.min(items.length - 1, Math.floor(progress() * items.length)));
  };

  const queue = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };

  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  update();
});

/* ---------- The casement opening sentence, scrolled -----------------------
   Owner, 2026-09-05: "it needs some work on the title animation. it moves too
   quick, look at it from a human perspective, it should link to the scroll."

   It was a timed transition off `.is-visible`: the same 1.2 seconds whatever
   the reader did, which is why it felt fast. It is now scrubbed by scroll, so
   the reader sets the pace and can stop halfway and read the half-turned
   sentence. That is what the reference site does, and it is the only version
   where the words move because YOU moved.

   READS LAYOUT, NOT `window.scrollY`, for the same reason the lock arrival
   above does: this site runs Lenis smooth scrolling, so the painted position
   and the scroll position are not the same number, and anything derived from
   `scrollY` drifts away from what is on screen. `getBoundingClientRect()` is
   whatever is actually painted.

   TWO EVENTS, NOT ONE. The first scrubbed version scrubbed on the APPROACH:
   the turn ran while the section rose up the screen and was finished by the
   time it settled, so the reader never watched it happen. The owner again:
   "needs to be 2 events. scroll, then the words animate, because otherwise its
   over by the tiem you get there."

   So the section pins. Event one is arriving: the statement rises, settles
   below the header and stops, reading "It's not just a uPVC window." Event two
   is the turn, scrubbed while it sits still in front of you, and only then
   does the section release and the page carry on.

   The measure is the TRACK, not the section: once pinned the section stops
   moving and can say nothing about how far through we are, while the track
   keeps travelling. The pin lasts the track's height less the section's, and
   `SETTLE_IN` / `SETTLE_OUT` hold the two ends still so the statement arrives
   before it moves and rests finished before it goes.

   `measureFit` is the safety rail, and it is not decoration: a section pinned
   in less room than it needs can never show its own foot, which is exactly the
   bug taken off this page earlier today. It withholds the pin instead, and the
   approach band survives below as the fallback. */
const casTurn = document.querySelector('.fg-cas-overture--onimage .fg-cas-turn--overture');
const casTurnSection = casTurn && casTurn.closest('.fg-cas-overture--onimage');
const casTurnTrack = casTurnSection && casTurnSection.closest('[data-fg-cas-turn-track]');
const casTurnStack = casTurnSection && casTurnSection.closest('[data-fg-cas-chapters]');
/* The chapter's WHOLE HEAD, not just the pay-off line. The reveal uncovers from
   the bottom of the screen upwards, so the numeral, the eyebrow and the set-up
   sentence all clear the plate AFTER the pay-off does. Timing off the pay-off's
   own top therefore started it typing before the sentence it pays off had been
   seen at all, which is why it still read as early after the first fix. */
const casTurnLand = casTurnStack && casTurnStack.querySelector('.fg-cas-energy .fg-cas-chapter__head');
/* The chapter's own sticky wrapper. While it is pinned its top sits exactly on
   the header offset; the moment it releases, that number starts falling. That
   is the instant the copy beside the photograph begins to travel up the screen,
   and it is what the heat sweep hangs off. */
const casUnder = casTurnStack && casTurnStack.querySelector('.fg-cas-under');


/* The three boxes the sweep's LENGTH is derived from, so it is geometry rather
   than a number somebody picked. See the sweep block for what they mean. */
const casEnergyAside = casTurnStack && casTurnStack.querySelector('.fg-cas-energy__aside');
const casEnergyMedia = casTurnStack && casTurnStack.querySelector('.fg-cas-energy__media');
const casEnergyHeat = casTurnStack && casTurnStack.querySelector('.fg-cas-energy__heat');
if (casTurnSection && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  /* Held still at each end of the pin: the statement arrives and sits before a
     single word moves, and rests finished before the section releases. Without
     the lead-in the turn starts on the same gesture that brings it to rest,
     which is the "over by the time you get there" problem in miniature. */
  const SETTLE_IN = 0.12;
  /* The tail of the pin is stillness. The finished sentence sits for this
     share of the run before the opening lifts off the chapter beneath it, and
     the lift begins exactly where the pin ends, so this is a plain fraction
     with nothing to derive. Owner: "the animated text needs to stop before the
     page slides over." */
  const SETTLE_OUT = 0.18;

  let headerOffset = 0;
  let pinning = false;
  let queued = false;

  const readMetrics = () => {
    headerOffset = parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue('--site-header-main-height')) || 0;
    /* MEASURED OFF THE RESOLVED MARGIN, NOT OFF `--fg-cas-cover`. A custom
       property is substitution-only: getPropertyValue hands back the token it
       was written as, "62vh", and parseFloat turns that into 62. That silently
       made the cover a tenth of its real size and let the chapter climb over a
       three-quarters-turned sentence. `margin-top` is a real property and comes
       back resolved, in pixels, and it is the very thing that creates the
       overlap, so it cannot disagree with it either. */

  };

  /* THE GUARD. A section pinned in less room than it needs can never show its
     own foot, which is the bug taken off this page earlier today. The
     min-height formula makes that impossible by construction, but content can
     still overflow a min-height at large zoom or a raised minimum font size,
     so it is measured rather than assumed. No fit, no pin: the track loses its
     extra height, nothing is sticky and the fallback band below takes over. */
  /* IT ASKS THE SECTION ABOUT ITS OWN BOX, NOT THE WINDOW ABOUT ITS HEIGHT.
     Owner, after the previous release: "Can't see that you've fixed it on
     live. Animations still start too soon and stacking has gone." Both of
     those are one failure -- the pin not engaging. With `pinning` false
     nothing is sticky, no panel covers another, and `progress()` falls back to
     the section's own travel, so every scrubbed animation runs far too early.

     This used to be `window.innerHeight - headerOffset`, and that is the one
     number on this page that a phone and the stylesheet can disagree about.
     The section is sized `calc(100svh - var(--site-header-main-height))`;
     `svh` is the viewport with the browser's bars SHOWN and never moves, while
     `innerHeight` is whatever the visual viewport is at that instant and moves
     with them. On a desktop and in Chrome's device emulation the two are equal,
     which is exactly why every test here passed while the phone did not: THE
     EMULATOR CANNOT PRODUCE THE DISAGREEMENT THAT BREAKS IT.

     The note above already says what the guard is for -- content overflowing
     the min-height at large zoom or a raised minimum font size -- and that is a
     question about the section against ITS OWN BOX. So it asks that directly.
     `min-height` is a real property and comes back from getComputedStyle
     resolved in pixels, unlike a custom property, which is the trap recorded
     further down this file. Same unit on both sides, so the designed case
     cannot fail, and content that genuinely overflows still refuses the pin. */
  const PIN_SLACK = 16;

  const measureFit = () => {
    if (!casTurnTrack || !casTurnStack) return false;
    const room = parseFloat(getComputedStyle(casTurnSection).minHeight);
    const available = Number.isFinite(room) && room > 0
      ? room
      : window.innerHeight - headerOffset;
    pinning = casTurnSection.offsetHeight <= available + PIN_SLACK;
    /* On the STACK, not the track, because the cover distance has to reach the
       energy panel too and custom properties inherit down, not sideways. */
    casTurnStack.classList.toggle('is-turn-pinned', pinning);
    return pinning;
  };

  const progress = () => {
    if (pinning) {
      /* Pinned: the section stops moving, so it can say nothing about how far
         through we are. The TRACK is what still travels, and the pin lasts for
         its height less the section's. */
      const rect = casTurnTrack.getBoundingClientRect();
      const range = rect.height - casTurnSection.offsetHeight;
      if (range <= 0) return 0;
      const travelled = headerOffset - rect.top;
      const raw = clamp(travelled / range, 0, 1);
      /* The turn owns the first stretch of the pin and the rest is stillness.
         The opening lifts the instant the pin ends, so there is no separate
         geometry to solve for any more: the previous build had to work out
         when a CLIMBING chapter would cross the fold, which is a whole
         viewport earlier than it reaches the top and was got wrong twice. */
      return clamp((raw - SETTLE_IN) / Math.max(0.01, 1 - SETTLE_IN - SETTLE_OUT), 0, 1);
    }

    /* Not pinned: scrub on the approach instead. Worse, because the turn is
       spent before the section settles, but it is the honest fallback when the
       section does not fit and it is better than no movement at all. */
    const rect = casTurnSection.getBoundingClientRect();
    const viewport = Math.max(1, window.innerHeight);
    const from = viewport * 0.72;
    const to = viewport * 0.05;
    return clamp((from - rect.top) / Math.max(1, from - to), 0, 1);
  };

  const updateCasTurn = () => {
    queued = false;

    /* THREE SEPARATE ANIMATIONS WITH A HOLD BETWEEN EACH, not one blended
       scrub. Owner, 2026-09-05: "alll too quick. each animation needs to stop
       before the next starts."

       The first scrubbed build ran the squeeze, the expansion and the resolve
       off a single progress value with overlapping ranges, so all three were
       partly in flight at once and none of them read as a finished movement.
       Each now owns a band of the scroll and comes to a complete stop before
       the next one begins:

         0.00 - 0.22   " not just" fades and squeezes out of the line
         0.22 - 0.36   HOLD. "It's a ... uPVC window." sits, closed.
         0.36 - 0.64   the terms push the line open and ink in
         0.64 - 0.78   HOLD. The full sentence sits, complete.
         0.78 - 0.94   the resolve rises
         0.94 - 1.00   HOLD, and then a further fifth of the pin before the
                       chapter appears at all (see `end` below)

       The holds are 0.14 wide, not the 0.08 they started at. At 0.08 they
       measured 60px and 80px of scrolling, which a single flick clears without
       the eye registering a stop at all, so the three movements still read as
       one. The tracks were lengthened at the same time so widening the holds
       did not come out of the stages.

       Smoothstep inside each band, so every movement eases in and out of its
       own stop rather than being clipped off mid-travel at the boundary. */
    const p = progress();
    const band = (from, to) => clamp((p - from) / Math.max(0.0001, to - from), 0, 1);
    const settle = (x) => x * x * (3 - 2 * x);

    const squeeze = settle(band(0, 0.22));
    const open = settle(band(0.36, 0.64));
    const resolve = settle(band(0.78, 0.94));

    /* SQUARE ROOTS, AND THEY ARE NOT DECORATION. A flexible track whose flex
       factor is below 1 takes only that fraction of the LEFTOVER space, and in
       an auto-sized grid the leftover depends on the track, so the painted size
       comes out as the square of the factor. Measured on this exact markup:
       factor 0.3925 painted 15.4% of full, 0.7517 painted 56.5%, 0.9834 painted
       96.7% -- p squared to three decimals every time.

       Left uncompensated the squeeze collapses as (1-p) squared, so " not just"
       is 63% gone a third of the way through while the terms have opened 15%.
       The roots cancel the square exactly, so both halves track the wheel one
       to one and the gap closes at the same rate it opens. If a browser ever
       sizes these linearly this becomes a gentler ease, not a fault. */
    /* HOW FAR THE CHAPTER BENEATH HAS BEEN UNCOVERED, 0 to 1, published on the
       stack so anything in the chapter can hang off it.

       The chapter's own entrance cannot: it is a `[data-fg-cas-reveal]` target,
       and that observer fires when the section's TOP crosses the threshold,
       which happens while the opening is still sitting on top of it. Its
       pay-off line was therefore playing, in full, behind the plate that was
       covering it, and was over before anyone saw the chapter at all. Same
       class of fault as the one the owner caught on the overture.

       Measured off the opening's own bottom edge rather than the pin, because
       that is literally what is doing the covering: at rest its bottom sits a
       full section-height below the header and nothing shows; by the time it
       reaches the header the chapter is completely clear. */
    const openRect = casTurnSection.getBoundingClientRect();
    const uncover = 1 - clamp(
      (openRect.bottom - headerOffset) / Math.max(1, openRect.height), 0, 1
    );
    if (casTurnStack) {
      casTurnStack.style.setProperty('--fg-cas-uncover', uncover.toFixed(4));
      /* WHERE THE LINE STOPS BEING COVERED, MEASURED, NOT A CONSTANT.

         This ran over a fixed slice of `uncover` (0.46 to 0.80) and the owner
         caught it starting too early. The reason is the direction of the
         reveal: the opening lifts, so the chapter is uncovered from the BOTTOM
         of the screen upwards, and the heading sits at the TOP of the chapter,
         which makes it the last thing to appear. At 0.46 uncovered the line was
         still behind the plate, so by the time you could see it, it was already
         half open.

         The opening's bottom edge IS the curtain. The wipe starts where that
         edge clears the top of the whole chapter head, so the numeral, the
         eyebrow and the set-up sentence are all on screen before the pay-off
         begins to type, and runs over the lift that remains, times 1.15 so it
         is finished a little before the plate has completely gone rather than
         on the same frame.

         Both rects are read while the chapter is pinned, so neither is moving.

         Then the same square root the overture needs: a flex factor below 1
         takes that share of the LEFTOVER space, and in an auto-sized grid the
         painted width is the SQUARE of the factor. Linear inside the band
         rather than eased, because a steady rate is what reads as typing. */
      /* The line was once delayed by a measured 0.6929 of its own painted width,
         to start where it read "This one ha". That mechanism is GONE: keying to
         the plate below supersedes it, and starts the line later still on a
         phone. The reason it existed is still honoured -- the line must not
         begin the instant the chapter appears -- it is simply expressed as a
         plate position now rather than as a share of a string. */
      /* NOTHING TYPES UNTIL THE PLATE IS OFF. Owner: "the animation timing is
         bad. Check it using same logic as desktop so that animations don't
         start until it's properly visible."

         It used to be scrubbed against the LAND LINE's own top edge, so the
         trigger moved with wherever that line happened to sit in the layout.
         Desktop got away with it because the line is near the top of a
         two-column chapter; the phone stacks the photograph above the copy, so
         the same expression fired while the plate still covered the top 120px
         of the screen. Measured at the first typed pixel: desktop plate bottom
         77 with the cutaway 100% uncovered, phone plate bottom 196 with the
         cutaway only 61% uncovered.

         So the reference is the PLATE, not the line. `openRect.bottom` reaching
         the header means the opening has fully lifted, and that is the same
         instant on every layout. Desktop is unchanged by this in practice -- it
         already started within 5px of it -- and the phone now waits. */
      const plateGone = headerOffset - openRect.bottom;
      const byPlate = clamp(plateGone / CAS_TYPE_TRAVEL, 0, 1);

      /* AND THE THING ITSELF HAS TO BE ON SCREEN. Owner, with a photograph of
         it: "The part I circled animated before the viewport shows it on
         mobile."

         Keying to the plate is right while the chapter is PINNED, because then
         the line is held at a known place on the screen. It is wrong the moment
         the chapter is not pinned -- and it is not pinned on a short phone:
         measured, 375x667 and 360x640 both refuse the pin because the opening's
         copy genuinely overflows a box that short, which is the guard doing its
         job. Off that path the plate is long gone by the time the chapter
         arrives, so `byPlate` is already 1 and the line types wherever it
         happens to be. At 375x667 it measured 100% typed with the line 303px
         BELOW the fold.

         So the plate says "not yet" and the element says "not until you can see
         me", and the lower of the two wins. While pinned this is 1 and changes
         nothing; off the pinned path it becomes the driver. */
      const vh = Math.max(1, window.innerHeight);
      const enters = (el) => {
        if (!el) return 1;
        const top = el.getBoundingClientRect().top;
        return clamp((vh * 0.9 - top) / (vh * 0.15), 0, 1);
      };

      const land = Math.min(byPlate, enters(casTurnLand));
      casTurnStack.style.setProperty('--fg-cas-land-cols', `${Math.sqrt(land).toFixed(4)}fr`);

      /* THE SWEEP STARTS WHEN THE TEXT STARTS TO MOVE, not when the plate
         starts to lift. Owner: "aniomation starts way too early. it wants to
         start when the text to the left of it starts to move up."

         It was tied to the plate uncovering the photograph, which happens while
         the chapter is still pinned and still being read: the colour crossed
         before anyone had got to the words. The chapter is stationary for the
         whole of the reveal and the whole of the hold, and the only moment
         anything on that side of the screen moves is when the sticky wrapper
         finally releases. Pinned, its top IS the header offset; released, that
         number falls. So the distance it has travelled upwards is the sweep,
         over a little over half a screen of it.

         Measured, not assumed: while pinned this reads 0 at every scroll
         position, which is the thing the previous two versions both got wrong
         in different ways. */
      if (casUnder) {
        let sweep;
        /* WHICH ANCHOR IS A QUESTION ABOUT THE LAYOUT, SO ASK THE LAYOUT.
           This used to test `max-width: 760px`, a breakpoint I had assumed the
           stylesheet stacked this layout at. It does not: measured, the columns
           collapse and `.fg-cas-energy__media` drops to `static` somewhere
           between 900 and 820, so every width from 761 to ~899 took the
           two-column path with a hold of ZERO -- a 72px sweep, over almost
           before it started, and the opposite of what was asked for.

           So nothing here names a pixel. The two-column path needs the picture
           to actually be held while the copy passes it, and that is a thing we
           can measure: the media box is shorter than the column it sticks in.
           When it is not, the layout is stacked, whatever the width. */
        const asideRect = casEnergyAside && casEnergyAside.getBoundingClientRect();
        const mediaRect = casEnergyMedia && casEnergyMedia.getBoundingClientRect();
        const hold = asideRect && mediaRect ? asideRect.height - mediaRect.height : 0;

        if (hold <= 1) {
          /* Stacked. There is no "text to the left" -- the photograph sits ABOVE
             the copy and is in normal flow, so the moment the wrapper releases
             it climbs away and is off the top within ~345px. Measured: on the
             release anchor the sweep passed 0.80 with the cutaway already 0% on
             screen, so the reader never saw it finish.

             The one stretch where the image is both stationary and whole is the
             tail of the hold, after the line has typed. So it runs there, off
             the same plate travel the line uses, starting exactly where the
             line lands. */
          sweep = clamp((plateGone - CAS_TYPE_TRAVEL) / CAS_SWEEP_TRAVEL, 0, 1);
        } else {
          /* IT LASTS AS LONG AS THE CUTAWAY IS ON SCREEN. Owner: "wants to
             slow down so it ends when the same text movement that triggers it,
             comes to an end."

             0.55 of a viewport was a number I picked, and on a 900-high screen
             it ran out after 495px while the copy was still going. The length
             is now read off the layout instead, in two parts:

               the media box's sticky hold  = aside height - media height
               plus the drop it then falls  = its sticky top + where the image
                                              sits inside that box

             which is exactly the travel between the wrapper releasing and the
             top of the cutaway reaching the top of the window. Measured at
             1440x900 that is 767px against the old 495, so it is a little over
             half the speed, and it recomputes rather than assuming 900.

             It cannot honestly run to the END of the copy's travel, which is
             what the note asks for: the copy does not stop until 4815, and the
             cutaway shares its grid row, so it has left the screen by 4560. The
             last frame that can still be SEEN is the one this ends on. */
          const underRect = casUnder.getBoundingClientRect();
          /* The image's offset inside the media box is constant: the two move
             together whether the box is stuck or not. */
          const inset = casEnergyHeat
            ? casEnergyHeat.getBoundingClientRect().top - mediaRect.top : 0;
          const travel = hold + headerOffset + inset;
          sweep = clamp((headerOffset - underRect.top) / Math.max(1, travel), 0, 1);
        }
        /* Same gate as the line: the cutaway cannot sweep before it is on
           screen, on the pinned path or off it. */
        sweep = Math.min(sweep, enters(casEnergyHeat));
        casTurnStack.style.setProperty('--fg-cas-sweep', sweep.toFixed(4));
      }
    }

    casTurnSection.style.setProperty('--fg-turn', p.toFixed(4));
    casTurnSection.style.setProperty('--fg-turn-squeeze', squeeze.toFixed(4));
    casTurnSection.style.setProperty('--fg-turn-open', open.toFixed(4));
    casTurnSection.style.setProperty('--fg-turn-resolve', resolve.toFixed(4));
    casTurnSection.style.setProperty('--fg-turn-cols', `${Math.sqrt(1 - squeeze).toFixed(4)}fr`);
    casTurnSection.style.setProperty('--fg-turn-rows', `${Math.sqrt(open).toFixed(4)}fr`);
  };

  /* Throttled to a frame, unlike the lock. That one writes a transform, which
     the compositor absorbs; these write grid tracks, which cost a layout, and a
     raw scroll handler can fire several times per frame. */
  const queueCasTurn = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(updateCasTurn);
  };

  const remeasureCasTurn = () => {
    readMetrics();
    measureFit();
    /* Read again: `is-turn-pinned` is what puts `--fg-cas-cover` on the stack,
       so the first read above sees nothing on a cold start. */
    readMetrics();
    updateCasTurn();
  };

  window.addEventListener('scroll', queueCasTurn, { passive: true });

  /* A PHONE'S TOOLBAR FIRES `resize` ON EVERY CHANGE OF SCROLL DIRECTION, and
     the first version of this fix threw the baby out with it.

     Scrolling down retracts the address bar, scrolling up restores it, and each
     is a height-only `resize`. Re-rendering the turn on those made the
     animation visibly rewind, so height-only resizes were made to skip
     `remeasureCasTurn` entirely. That ALSO skipped `measureFit`, and the pin
     decision then had exactly one chance to be right: the one taken at init,
     before the stylesheet's `svh` min-height had necessarily resolved.

     Measured on live at 375x667, 360x640 and 320x568: the section and its
     min-height agreed exactly (591 vs 591) and stayed that way from 300ms
     onward, the guard's own arithmetic said `true`, and `is-turn-pinned` was
     still absent four seconds later -- while a ONE PIXEL width nudge pinned it
     instantly. Nothing was wrong except that nobody had asked again.

     Before the toolbar fix a phone hid this completely, because the toolbar
     fired resizes constantly and the wrong answer was corrected within a
     gesture. That is why it only appeared on small phones and only after that
     release.

     So the two jobs are separated. `measureFit` is cheap and writes no styles,
     so it runs on EVERY resize; the expensive re-render only happens when the
     answer actually changes. And because the guard now compares the section
     against its own `min-height` -- both of which are `svh`-based and immune to
     the toolbar -- the answer does not flip when the bars move, so this cannot
     bring the rewinding back. */
  let casLastWidth = window.innerWidth;

  /* THE FIT MUST BE JUDGED AT REST, because the thing it measures is the thing
     the pin is gating. The overture's own turn opens a reel of terms inside the
     h2, and that makes the SECTION TALLER while it plays: measured at 375x667
     it goes 591 at rest to 611 mid-turn. Re-deciding on that number un-pinned
     the chapter halfway through its own animation, which collapsed the stack
     and every effect hanging off it -- and it did so only on small screens,
     where the resting height already sits against the box.

     So a re-measure is only allowed while the turn is at 0. Every moment we
     genuinely want to re-decide -- first paint, fonts, the hero image, a
     rotation -- happens at rest anyway. Mid-flight we still repaint, we just do
     not change our minds. */
  const turnAtRest = () => {
    const p = parseFloat(getComputedStyle(casTurnSection).getPropertyValue('--fg-turn'));
    return !Number.isFinite(p) || p <= 0.01;
  };

  const refit = () => {
    if (!turnAtRest()) {
      updateCasTurn();
      return;
    }

    const was = pinning;
    measureFit();

    if (pinning !== was) {
      /* The class has just changed what is sticky and how tall the track is, so
         the cached metrics are stale. */
      readMetrics();
      measureFit();
    }

    updateCasTurn();
  };

  window.addEventListener('resize', () => {
    if (window.innerWidth !== casLastWidth) {
      casLastWidth = window.innerWidth;
      remeasureCasTurn();
      return;
    }

    refit();
  });

  remeasureCasTurn();

  /* ASK AGAIN, because the first answer is taken mid-load. Fonts change the
     copy's height, the hero image changes the layout above it, and `100svh`
     has to have resolved. Each of these is a moment the fit can legitimately
     differ from the one measured at parse time, and none of them fires a
     `resize`. */
  window.requestAnimationFrame(refit);
  window.addEventListener('load', refit, { once: true });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refit).catch(() => {});
  }

  /* And the precise instrument: the section's own box changing size, whatever
     caused it. Guarded on the height actually differing so toggling the class
     cannot feed itself. */
  if (typeof ResizeObserver === 'function') {
    let lastMeasured = casTurnSection.offsetHeight;

    new ResizeObserver(() => {
      const height = casTurnSection.offsetHeight;
      if (height === lastMeasured) return;
      lastMeasured = height;
      refit();
    }).observe(casTurnSection);
  }
}

/* ---------- Casement chapters --------------------------------------------
   THE FOUR CHAPTERS NO LONGER STACK. This was a sticky-pin controller: each of
   the opening, versatility, energy and security panels pinned in turn, a
   ResizeObserver re-measured their heights into `--fg-stack-top`, and a
   scroll-linked pass wrote `--fg-stack-dim` so the covered panel receded.

   It was 6.1 screens of overlapping scroll, about a third of the page. The
   owner called it on 2026-09-05 -- "toom uch overlapping with the parallax...
   i like the level of movement in general but it's just not executed too well"
   -- with Dyson as the reference, and Dyson pins nothing, overlaps nothing and
   keeps to single-element motion inside a section.

   The diagnosis, for anyone tempted to bring it back: four pinned panels in a
   row stop the reader's scroll mapping to travel. One is a device; four is a
   system the reader has to learn mid-page. The dim compounded it, taking the
   screen to 32% dark four times on the way down.

   WHAT REPLACED IT is one short entrance per chapter, on entry, once, not
   scroll-linked. It is deliberately the same shape as the `[data-fg-mk-reveal]`
   block further down rather than a second idiom: hidden only when JS is running
   and motion is allowed, revealed once, then unobserved.

   Removing the stack cost no page length. Sticky elements already occupy their
   full height in flow. */
document.querySelectorAll('[data-fg-cas-chapters]').forEach((chapters) => {
  const revealItems = [...chapters.querySelectorAll('[data-fg-cas-reveal]')];

  if (!revealItems.length) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Without the observer, or with motion turned down, the chapters are simply
  // visible: `fg-cas-motion-ready` is never added, so the CSS never hides them.
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  chapters.classList.add('fg-cas-motion-ready');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, {
    // -15% and a quarter, rather than -12% and an eighth, because the overture
    // begins 690px down and is already 210px into a 900px viewport at load. The
    // looser pair fired it before anyone had scrolled, which is the fault the
    // owner reported: the animation was over by the time you reached it. Every
    // target here is comfortably taller than a quarter of the viewport, so no
    // section can fail to reach the threshold.
    rootMargin: '0px 0px -15% 0px',
    threshold: 0.25,
  });

  revealItems.forEach((item) => observer.observe(item));
});

/* ---- Key specifications: the values arrive on a drum --------------------------
   Each value is revealed the way a mechanical counter settles rather than by
   fading in. It runs once, when the strip first reaches the viewport, and the
   strip is completely static before and after.

   Two things make it a counter rather than a number that changes.

   It only ever steps by one. The readings walk the last decimal place a single
   unit at a time, so counting onto 0.95 reads 1.00, 0.99, 0.98, 0.97, 0.96,
   0.95 and every numeral in between is actually on screen. Spacing a fixed
   number of readings evenly across the range instead, which is what this did
   before, jumps five or six hundredths a step: the run ends by flopping from
   1.0 straight to 0.95, and 2.2 never shows 0.5, 1.2 or 1.9 at all. Nothing
   mechanical skips.

   The wheels are faces on a cylinder and the cylinder turns. A digit wheel is
   the full ten faces, 0 through 9, spaced the way a real one is: the window is
   one face tall, so the drum is 36 degrees per digit and whatever is at the
   window sits at rotateX(0), lies flat and renders sharp. Because the readings
   step by one, every wheel advances exactly one face per click and always in
   the same direction, so a fast wheel simply turns through several complete
   revolutions. The previous version gave each cell a tilt fixed for the whole
   run, which meant a cell crossed the window permanently foreshortened: that
   is distortion, not rotation, and it is what made the digits look bent.

   Each wheel is driven by its own keyframes, and that is why this is not a CSS
   transition. A transition moves a wheel continuously from its first cell to
   its last over the whole run, so a column that is mostly the same digit still
   scrolls a stack of identical glyphs past the window and reads as permanently
   drifting. On a real odometer the tens wheel does not creep while the units
   spins: it sits dead still and rotates once, at the carry. So a wheel is given
   keyframes that hold, click, hold, its column collapsed to the readings where
   that digit actually changes.

   Deceleration lives in the timing, which is again where a counter puts it. The
   gaps between readings grow geometrically, so the drum opens fast and the last
   few clicks are slow enough to read one at a time.

   The markup is restored to plain text once everything settles, which returns
   the strip byte-for-byte to what it was, drops the mask off the resting value
   and leaves nothing animating. */
const pulseStrips = [...document.querySelectorAll('.fg-product-pulse')];

if (pulseStrips.length
  && 'IntersectionObserver' in window
  && typeof Element.prototype.animate === 'function') {
  const pulseReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const PULSE_MS_PER_CLICK = 69;   // before the caps below
  const PULSE_MS_MIN = 900;
  const PULSE_MS_MAX = 1800;
  const PULSE_STAGGER = 150;       // between tiles
  /* Single-unit steps mean the range is a click count. Long enough that the
     higher columns carry the way a real counter does, short enough that the
     opening is quick rather than a blur: 26 hundredths takes 0.95 back past
     1.00, so the units wheel turns once and the tenths three times.

     Measured against the brake below, this opens at 32ms a click and closes at
     127ms. 34 was tried first and opens at 19ms, which is a single frame at
     60Hz and reads as the blur the owner had already objected to. */
  const PULSE_MAX_CLICKS = 26;
  const PULSE_MIN_CLICKS = 3;      // fewer than this and there is nothing to count
  const PULSE_BRAKE = 4;           // last gap over first gap
  const PULSE_FACES = 10;          // digits on a wheel
  const PULSE_ANGLE = 360 / PULSE_FACES;
  const PULSE_CLICK = 'cubic-bezier(0.45, 0, 0.15, 1)';
  const PULSE_CLICK_MS = 130;      // longest a single click may take
  const PULSE_NUMBER = /\d+(?:\.\d+)?/;
  /* A number sitting immediately after an acronym is part of a name, not a
     quantity: PAS 24, RAL 7016, BS EN 1670. Those must not count, because
     counting them invents standards and colours that do not exist. Anything
     else does count, including a number introduced by an ordinary word, so
     "Up to 7 panes" and "From 1.8 W/m²K" turn like any other readout. */
  const PULSE_NAMED = /(?:^|\s)[A-Z]{2,}\.?\s*$/;
  /* Tiles that never count, by label. Owner instruction, 2026-08-05: interlock,
     outer frame and sightlines are not to animate on any product. They are
     system dimensions rather than quantities of anything, so counting up to one
     says nothing, and "80mm or 52mm" is a choice between two specifications
     rather than a number with a value in between. Matched on letters alone, as
     the U-value label is, because these render with a non-breaking hyphen.

     Sightlines is the only one of the three that reads as a quantity, which is
     why it was counting: 60.5mm on heritage doors is the width of the frame you
     see, and a slimmer one is the better one, so winding up to it says the
     opposite of what the number means. The other four routes carrying the label
     say "Ultra slim" or "Slimmer" and never had a digit to count. */
  const PULSE_STATIC = /^(?:interlock|outerframe|sightlines)$/i;

  /* When each reading lands, as a fraction of the run. The gaps grow by a fixed
     ratio, so the drum brakes onto its figure instead of clicking at a constant
     rate. Ends at exactly 1 by construction. */
  const pulseSchedule = (total) => {
    const times = [0];
    if (total <= 0) return times;
    if (total === 1) return [0, 1];

    const ratio = Math.pow(PULSE_BRAKE, 1 / (total - 1));
    const sum = (Math.pow(ratio, total) - 1) / (ratio - 1);
    for (let step = 1; step <= total; step += 1) {
      times.push(((Math.pow(ratio, step) - 1) / (ratio - 1)) / sum);
    }
    return times;
  };

  /* The readings, one unit of the last decimal place apart.

     No reading ever passes the target, so a figure we do not claim is never on
     screen: counting up approaches from below and stops, counting down from
     above and stops. A wheel is only as wide as the digit that lands, so
     counting down is capped at the largest number of the same digit count and
     0.95 cannot start at 10.65. Deterministic throughout, no Math.random, so
     the same page produces the same readings twice and measuring it means
     something. */
  const pulseSequence = (numberText, descending) => {
    const target = parseFloat(numberText);
    if (!Number.isFinite(target) || target === 0) return null;

    const decimals = (numberText.split('.')[1] || '').length;
    const unit = Math.pow(10, -decimals);
    // Counted in units of the last decimal place, so every step is an integer
    // and the readings cannot drift on binary floating point.
    const landing = Math.round(target / unit);
    const digits = Math.floor(Math.abs(target)).toString().length;
    const ceiling = Math.round(Math.pow(10, digits) / unit) - 1;

    /* Counting down is held to twice the figure as well as to the click cap.
       Without it a tenth-place value takes the full 26 clicks and a 1.2 W/m²K
       tile opens on 3.8, which is a believable reading of a bad window rather
       than an obvious counter winding up. Hundredths are unaffected: 0.95 is
       capped by the clicks, not by this. */
    const clicks = descending
      ? Math.min(PULSE_MAX_CLICKS, ceiling - landing, landing)
      : Math.min(PULSE_MAX_CLICKS, landing - 1);

    // A value one or two clicks from its start has nothing worth watching, and
    // counting 1 onto the screen would have to show a 0 we do not claim.
    if (clicks < PULSE_MIN_CLICKS) return null;

    const readings = [];
    for (let step = 0; step <= clicks; step += 1) {
      const at = descending ? landing + (clicks - step) : landing - clicks + step;
      readings.push((at * unit).toFixed(decimals));
    }
    // The last reading is the value itself, exactly as it is written on the page.
    readings[clicks] = numberText;

    return {
      readings,
      duration: Math.min(PULSE_MS_MAX, Math.max(PULSE_MS_MIN, clicks * PULSE_MS_PER_CLICK)),
    };
  };

  /* Offsets must strictly increase or the animation is rejected. Nudging is
     safe: a pair this close is a click too short to see anyway. */
  const pulseTidyFrames = (frames) => {
    let previous = -1;
    return frames.map((frame) => {
      const offset = Math.min(1, Math.max(previous + 0.0001, frame.offset));
      previous = offset;
      return { ...frame, offset };
    }).filter((frame) => frame.offset <= 1);
  };

  const revealPulseValue = (el, order) => {
    const finalText = (el.textContent || '').trim();
    if (finalText === '') return 0;

    /* The U-value is the one figure on the strip where lower is better, so it
       counts down onto its figure and arrives from above.

       Read off the tile's own label rather than the `__glazing-rows` wrapper.
       That wrapper only exists where product-pulse.php finds the route in
       `glazing_u_values`, and uPVC doors and patio doors are deliberately not in
       it, so their U-value renders through the plain branch. Keyed on the
       wrapper alone those two counted upward: 0.1, 0.2 ... 0.9 before landing on
       1.0, putting whole-window U-values better than anything achievable on
       screen for the length of the run, on the one figure where lower is
       better. Every U-value tile is labelled "U-value", starred or not.

       Matched on letters alone because the label renders with a non-breaking
       hyphen, U+2011, not an ASCII one, so /^u-value/ does not match it. */
    const tile = el.closest('li');
    const tileLabel = tile && tile.querySelector('small')
      ? (tile.querySelector('small').textContent || '')
      : '';
    const tileWord = tileLabel.replace(/[^a-z]/gi, '');

    // Left exactly as served, and not counted toward the stagger either, so the
    // tiles that do run still arrive in an unbroken sequence.
    if (PULSE_STATIC.test(tileWord)) return 0;

    const descending = Boolean(el.closest('.fg-product-pulse__glazing-rows'))
      || /^uvalue/i.test(tileWord);
    // Which way the drum turns. Counting up, the next digit rises into the
    // window from below; counting down it drops in from above.
    const spin = descending ? -1 : 1;

    /* The window is one line tall, so a wheel sits on the text baseline beside
       the characters that are not moving rather than forming a block. */
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight)
      || el.getBoundingClientRect().height;
    if (!lineHeight) return 0;

    /* Split into alternating text and numbers. Every number is treated on its
       own, so "2.2m x 1m" runs both of them. */
    const segments = [];
    const finder = new RegExp(PULSE_NUMBER.source, 'g');
    let cursor = 0;
    let found = finder.exec(finalText);

    while (found !== null) {
      if (found.index > cursor) segments.push({ text: finalText.slice(cursor, found.index) });
      // Everything to the left decides whether this number is a quantity or
      // part of a name, so it travels with it.
      segments.push({ number: found[0], before: finalText.slice(0, found.index) });
      cursor = found.index + found[0].length;
      found = finder.exec(finalText);
    }
    if (cursor < finalText.length) segments.push({ text: finalText.slice(cursor) });

    const shell = document.createElement('span');
    shell.setAttribute('aria-hidden', 'true');
    const animations = [];

    /* One duration for the whole value, taken from its longest count, so a value
       holding two numbers lands both at once. Timed separately, "6.5m wide, 2.5m
       tall" settled its height 138ms before its width. */
    const plans = segments.map((segment) => (
      segment.text !== undefined || PULSE_NAMED.test(segment.before)
        ? null
        : pulseSequence(segment.number, descending)
    ));
    const duration = plans.reduce((slowest, plan) => (
      plan ? Math.max(slowest, plan.duration) : slowest
    ), 0);
    const clickMax = duration ? PULSE_CLICK_MS / duration : 0;

    /* A wheel needs an explicit width, because every face is taken out of flow
       to sit on the cylinder and an empty box would collapse. The width is the
       widest face it will show, measured here in the real inherited font rather
       than assumed: Gibson has no tabular figures, so a 1 is 7.5px where every
       other digit is 10.03px, and a wheel sized on a 1 would clip the digits
       that follow it.

       Measured once per value off a probe rather than by leaving one face in
       flow to do the sizing. That was tried and is subtly wrong: an in-flow cell
       inside the preserve-3d stack does not take its translateZ, so it stays at
       the window instead of going round to its place on the drum and paints on
       top of whatever face is actually showing. Measured, it sat at dy=-0.1
       where the cylinder puts it at -19.1. */
    const gauge = document.createElement('span');
    gauge.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    el.appendChild(gauge);
    const glyphWidth = {};
    '0123456789 '.split('').forEach((glyph) => {
      gauge.textContent = glyph;
      glyphWidth[glyph] = gauge.getBoundingClientRect().width;
    });
    el.removeChild(gauge);

    segments.forEach((segment, index) => {
      if (segment.text !== undefined) {
        shell.appendChild(document.createTextNode(segment.text));
        return;
      }

      // Part of a name rather than a quantity: render it and leave it alone.
      const counted = plans[index];

      if (!counted) {
        shell.appendChild(document.createTextNode(segment.number));
        return;
      }

      /* Every digit is its own inline-block, and a line break is allowed between
         adjacent inline-blocks, so without this a figure could split across two
         lines mid-number for the length of the run and then reflow when it
         settles: "6.5m wide, 2.5m tall" breaking as "2." / "5m tall". The box is
         per number, not around the whole value, so the ordinary break
         opportunities between words survive. */
      const figure = document.createElement('span');
      figure.className = 'fg-pulse-figure';
      shell.appendChild(figure);

      const { readings } = counted;
      const total = readings.length - 1;
      const times = pulseSchedule(total);

      /* Readings are padded on the left, because a counter aligns on its units.
         A shorter reading leaves that column blank, so the tens wheel of "16"
         arrives partway through rather than showing a leading zero. */
      const width = segment.number.length;
      const padded = readings.map((reading) => reading.padStart(width, ' '));

      for (let column = 0; column < width; column += 1) {
        const chars = padded.map((reading) => reading[column]);
        const settledChar = segment.number[column];

        /* Collapse the column to the readings where it actually changes. This
           is what makes a wheel a wheel: its stops are its own, not the run's. */
        const stops = [];
        chars.forEach((char, index) => {
          if (index === 0 || char !== chars[index - 1]) stops.push({ char, at: index });
        });

        // A decimal point, or a digit that never changes: nothing to turn.
        if (!/\d/.test(settledChar) || stops.length < 2) {
          figure.appendChild(document.createTextNode(settledChar));
          continue;
        }

        const clicks = stops.length - 1;

        /* A column that steps a single digit at a time, which after the change
           above is every column that never went blank, is a real ten-face wheel
           and can turn as many revolutions as it likes. The one that does go
           blank is the leading column of a value like 16, which has no wheel to
           model: it gets a face per stop instead, spaced the same way. */
        const stepwise = stops.every((stop, index) => index === 0 || (
          /\d/.test(stop.char)
          && /\d/.test(stops[index - 1].char)
          && ((((Number(stop.char) - Number(stops[index - 1].char)) * spin) % 10) + 10) % 10 === 1
        ));

        const faces = [];
        if (stepwise) {
          const first = Number(stops[0].char);
          for (let face = 0; face < PULSE_FACES; face += 1) {
            faces.push(String((((first + (spin * face)) % 10) + 10) % 10));
          }
        } else {
          stops.forEach((stop) => faces.push(stop.char));
        }

        /* Faces touch on the surface, so a window one face tall makes the drum
           exactly 36 degrees per digit, which is what a real counter is. A real
           wheel is meant to close on itself at 360, so the ten-face drum takes
           that angle as given and simply turns through as many revolutions as
           the count needs. Only the odd blank-led wheel, which is not a wheel
           anybody makes, has to be checked: faces further apart than 360/n would
           put two of them in the same place and they would fight. */
        const angle = stepwise ? PULSE_ANGLE : Math.min(PULSE_ANGLE, 355 / faces.length);
        const radius = (lineHeight / 2) / Math.tan((angle * Math.PI) / 360);
        /* The drum is pushed back by its own radius so the face at the window
           lands on the screen plane. A settled digit is then unscaled and
           pixel-identical to the plain text that replaces it. */
        const position = (click) => `translateZ(${(-radius).toFixed(2)}px) rotateX(${(spin * click * angle).toFixed(2)}deg)`;

        const reel = document.createElement('span');
        reel.className = 'fg-pulse-reel';
        reel.style.setProperty('--fg-reel-h', `${lineHeight}px`);

        const stack = document.createElement('span');
        stack.className = 'fg-pulse-reel__stack';
        // Resting state is the settled digit, so a wheel that never runs still
        // shows the right character.
        stack.style.transform = position(clicks);

        /* The window is exactly as wide as the digit that LANDS, not as wide as
           the widest face it will show. Gibson's 1 is 8.61px against 11.52px for
           every other digit at this size, so a wheel landing on a 1 and sized on
           its widest face is 2.91px too wide: "1.1 W/m²K" renders as "1 . 1" for
           the whole run and then snaps 5.82px left the instant the plain text
           comes back. Sized on the landing digit, the settled shell is the same
           width as the text it replaces and nothing moves. Wider faces overhang
           while they pass, which is why the reel clips vertically only. */
        reel.style.width = `${(glyphWidth[settledChar] || 0).toFixed(2)}px`;

        faces.forEach((face, index) => {
          const cell = document.createElement('span');
          cell.className = 'fg-pulse-reel__cell';
          cell.textContent = face;
          cell.style.transform = `rotateX(${(-spin * index * angle).toFixed(2)}deg) translateZ(${radius.toFixed(2)}px)`;
          stack.appendChild(cell);
        });

        reel.appendChild(stack);
        figure.appendChild(reel);

        /* Hold, click, hold. Each rotation is scheduled at the moment its digit
           actually changes and takes only a slice of the gap before it, so the
           wheel is motionless the rest of the time. */
        const frames = [{ offset: 0, transform: position(0), easing: 'linear' }];
        let previousTime = 0;

        for (let click = 1; click <= clicks; click += 1) {
          const at = stops[click].at;
          const time = times[at];
          /* A click takes a slice of the single reading it lands on, never of
             this wheel's own gap since its last one. That is what makes a carry
             a carry: the tens turns during the same click that takes the units
             past 9, so both cross together. Timed off the wheel's own gap
             instead, a wheel that had been still for ten readings began turning
             130ms early and was already showing its new digit while the one
             below it was still counting down, which put 1.12 between 1.22 and
             1.19, and 0.90 between 1.00 and 0.99. */
          const span = Math.max(0.0002, time - times[Math.max(0, at - 1)]);
          const turn = Math.min(span * 0.55, clickMax);

          frames.push({ offset: Math.max(previousTime, time - turn), transform: position(click - 1), easing: PULSE_CLICK });
          frames.push({ offset: time, transform: position(click), easing: 'linear' });
          previousTime = time;
        }

        frames.push({ offset: 1, transform: position(clicks), easing: 'linear' });

        animations.push(stack.animate(pulseTidyFrames(frames), {
          duration,
          delay: order * PULSE_STAGGER,
          easing: 'linear',
          fill: 'both',
        }));
      }
    });

    if (!animations.length) return 0;

    // The true value stays in the accessible tree throughout; the wheels and the
    // static text around them are hidden from it, so no intermediate reading is
    // ever announced and the value is never announced twice.
    const spoken = document.createElement('span');
    spoken.className = 'fg-product-pulse__sr';
    spoken.textContent = finalText;

    el.textContent = '';
    el.appendChild(spoken);
    el.appendChild(shell);

    let settled = false;
    const settle = () => {
      if (settled || !el.isConnected) return;
      settled = true;
      animations.forEach((animation) => animation.cancel());
      el.textContent = finalText;
    };

    Promise.all(animations.map((animation) => animation.finished))
      .then(settle)
      .catch(() => {});

    // finished does not resolve if the tab is hidden for the whole run.
    window.setTimeout(settle, (order * PULSE_STAGGER) + duration + 500);
    return 1;
  };

  const revealPulseStrip = (strip) => {
    const values = [...strip.querySelectorAll('li strong')];
    if (!values.length) return;

    // Reduced motion gets the static version, which here means the strip is
    // simply left alone. The values are already rendered, so doing nothing is
    // both the least motion and the only option that cannot leave a
    // specification hidden if something later goes wrong.
    if (pulseReduce.matches) return;

    // The stagger counts revealed values, not tiles. A strip whose second tile
    // has nothing to count would otherwise leave a gap in the sequence and the
    // remaining tiles would arrive late for no visible reason.
    let revealed = 0;
    values.forEach((el) => {
      revealed += revealPulseValue(el, revealed);
    });
  };

  const pulseObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      // Once only: unobserve before revealing so a re-entry cannot restart it.
      pulseObserver.unobserve(entry.target);
      revealPulseStrip(entry.target);
    });
  }, { threshold: 0.25 });

  pulseStrips.forEach((strip) => pulseObserver.observe(strip));
}

document.querySelectorAll('.fg-mk-page').forEach((page) => {
  const revealItems = [...page.querySelectorAll('[data-fg-mk-reveal]')];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!revealItems.length || reduceMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  page.classList.add('fg-mk-motion-ready');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, {
    rootMargin: '0px 0px -12% 0px',
    threshold: 0.14,
  });

  revealItems.forEach((item) => observer.observe(item));
});

document.querySelectorAll('[data-fg-home-product-story]').forEach((story) => {
  const steps = [...story.querySelectorAll('[data-fg-home-product-step]')];
  const images = [...story.querySelectorAll('[data-fg-home-product-image]')];
  const progress = story.querySelector('[data-fg-home-product-progress]');
  const title = story.querySelector('[data-fg-home-product-title]');
  const copy = story.querySelector('[data-fg-home-product-copy]');
  const action = story.querySelector('[data-fg-home-product-action]');
  const stageLink = story.querySelector('[data-fg-home-product-link]');

  if (!steps.length || !images.length) return;

  let activeIndex = -1;
  let productStoryFrame = 0;
  let lastProductStoryScroll = window.scrollY || 0;

  const setActiveProduct = (nextIndex) => {
    const index = clamp(nextIndex, 0, steps.length - 1);
    if (index === activeIndex) return;
    activeIndex = index;

    steps.forEach((step, stepIndex) => {
      const isActive = stepIndex === index;
      step.classList.toggle('is-active', isActive);
      if (isActive) {
        step.setAttribute('aria-current', 'true');
      } else {
        step.removeAttribute('aria-current');
      }
    });

    images.forEach((image, imageIndex) => {
      image.classList.toggle('is-active', imageIndex === index);
    });

    if (progress) {
      progress.style.transform = `scaleX(${((index + 1) / steps.length).toFixed(4)})`;
    }

    const activeTitle = steps[index].querySelector('strong')?.textContent?.trim() || '';
    if (title) {
      title.textContent = activeTitle;
    }

    if (copy) {
      copy.textContent = steps[index].getAttribute('data-product-copy') || '';
    }

    if (action) {
      action.textContent = activeTitle ? `View ${activeTitle}` : 'View product';
    }

    if (stageLink) {
      stageLink.setAttribute('href', steps[index].getAttribute('href') || '#');
      stageLink.setAttribute('aria-label', activeTitle ? `View ${activeTitle}` : 'View product');
    }
  };

  const calculateActiveProduct = () => {
    productStoryFrame = 0;
    if (window.innerWidth <= 860) return;

    const currentScroll = window.scrollY || 0;
    const scrollingDown = currentScroll >= lastProductStoryScroll;
    const downTrigger = window.innerHeight * 0.28;
    const upTrigger = window.innerHeight * 0.48;
    let nextIndex = Math.max(0, activeIndex);

    if (scrollingDown) {
      while (
        nextIndex < steps.length - 1
        && steps[nextIndex + 1].getBoundingClientRect().top <= downTrigger
      ) {
        nextIndex += 1;
      }
    } else {
      while (
        nextIndex > 0
        && steps[nextIndex].getBoundingClientRect().top >= upTrigger
      ) {
        nextIndex -= 1;
      }
    }

    lastProductStoryScroll = currentScroll;
    setActiveProduct(nextIndex);
  };

  const requestProductStoryUpdate = () => {
    if (productStoryFrame) return;
    productStoryFrame = requestAnimationFrame(calculateActiveProduct);
  };

  steps.forEach((step, index) => {
    step.addEventListener('pointerenter', () => setActiveProduct(index));
    step.addEventListener('focus', () => setActiveProduct(index));
  });

  window.addEventListener('scroll', requestProductStoryUpdate, { passive: true });
  window.addEventListener('resize', requestProductStoryUpdate);
  setActiveProduct(0);
  calculateActiveProduct();
});

document.querySelectorAll('[data-fg-product-theatre]').forEach((theatre) => {
  const stage = theatre.querySelector('.fg-home-product-theatre__stage');
  const shell = theatre.querySelector('.fg-home-product-theatre__shell');
  const frame = theatre.querySelector('[data-fg-product-tilt]');
  const visuals = [...theatre.querySelectorAll('[data-fg-product-visual]')];
  const contents = [...theatre.querySelectorAll('[data-fg-product-content]')];
  const navButtons = [...theatre.querySelectorAll('[data-fg-product-jump]')];
  const progressBar = theatre.querySelector('[data-fg-product-progress]');
  const counter = theatre.querySelector('[data-fg-product-counter]');
  const stageLink = theatre.querySelector('[data-fg-product-stage-link]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isStaticTheatre = theatre.dataset.fgProductTheatreMode === 'static';

  if (!stage || !visuals.length || !contents.length) return;

  const count = Math.min(visuals.length, contents.length);
  let activeIndex = -1;
  let targetProgress = 0;
  let renderedProgress = 0;
  let animationFrame = 0;
  let lastScrollY = window.scrollY || 0;
  let scrollDirection = 'down';

  const pad = (value) => String(value).padStart(2, '0');
  const setActiveScene = (nextIndex, source = 'scroll') => {
    const index = clamp(nextIndex, 0, count - 1);
    if (index === activeIndex) return;

    const previousIndex = activeIndex;
    activeIndex = index;
    theatre.dataset.activeProduct = String(index);
    theatre.dataset.direction = previousIndex < index ? 'forward' : 'backward';

    visuals.forEach((visual, visualIndex) => {
      const isActive = visualIndex === index;
      visual.classList.toggle('is-active', isActive);
      visual.classList.toggle('is-before', visualIndex < index);
      visual.classList.toggle('is-after', visualIndex > index);
      visual.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    });

    contents.forEach((content, contentIndex) => {
      const isActive = contentIndex === index;
      content.classList.toggle('is-active', isActive);
      content.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    });

    navButtons.forEach((button, buttonIndex) => {
      const isActive = buttonIndex === index;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      if (isActive && source === 'keyboard') {
        button.focus({ preventScroll: true });
      }
    });

    if (counter) {
      counter.textContent = `${pad(index + 1)} / ${pad(count)}`;
    }

    if (stageLink) {
      const activeAction = contents[index]?.querySelector('a');
      const activeTitle = contents[index]?.querySelector('h3')?.textContent?.trim() || 'product';
      if (activeAction?.href) {
        stageLink.href = activeAction.href;
      }
      stageLink.setAttribute('aria-label', `Explore ${activeTitle}`);
    }

  };

  const readTheatreProgress = () => {
    const rect = theatre.getBoundingClientRect();
    const scrollable = Math.max(1, theatre.offsetHeight - window.innerHeight);
    return clamp(-rect.top / scrollable);
  };

  const updateFromScroll = () => {
    const currentScrollY = window.scrollY || 0;
    scrollDirection = currentScrollY >= lastScrollY ? 'down' : 'up';
    lastScrollY = currentScrollY;

    targetProgress = readTheatreProgress();
    const sceneFloat = targetProgress * count;
    const sceneIndex = Math.min(count - 1, Math.floor(sceneFloat));
    const localProgress = sceneFloat - sceneIndex;

    theatre.style.setProperty('--fg-theatre-local', localProgress.toFixed(4));
    theatre.style.setProperty('--fg-theatre-scene', String(sceneIndex));
    theatre.dataset.scrollDirection = scrollDirection;
    setActiveScene(sceneIndex);
  };

  const renderTheatre = () => {
    animationFrame = 0;
    const progressEase = reduceMotion.matches ? 1 : 0.22;

    renderedProgress += (targetProgress - renderedProgress) * progressEase;

    if (progressBar) {
      progressBar.style.transform = `scaleX(${renderedProgress.toFixed(5)})`;
    }

    if (Math.abs(targetProgress - renderedProgress) > 0.002) {
      animationFrame = requestAnimationFrame(renderTheatre);
    }
  };

  const requestRender = () => {
    if (!animationFrame) {
      animationFrame = requestAnimationFrame(renderTheatre);
    }
  };

  const syncScroll = () => {
    if (isStaticTheatre) return;
    if (window.innerWidth <= 860) return;
    updateFromScroll();
    requestRender();
  };

  const jumpToScene = (index, behavior = 'smooth') => {
    if (isStaticTheatre) {
      const nextIndex = clamp(index, 0, count - 1);
      setActiveScene(nextIndex, behavior === 'keyboard' ? 'keyboard' : 'click');
      targetProgress = count <= 1 ? 1 : (nextIndex + 1) / count;
      requestRender();
      return;
    }

    const scrollable = Math.max(1, theatre.offsetHeight - window.innerHeight);
    const sceneProgress = (clamp(index, 0, count - 1) + 0.16) / count;
    const theatreTop = theatre.getBoundingClientRect().top + (window.scrollY || 0);
    window.scrollTo({
      top: theatreTop + (scrollable * sceneProgress),
      behavior: reduceMotion.matches ? 'auto' : behavior,
    });
  };

  navButtons.forEach((button, index) => {
    button.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    button.addEventListener('click', () => jumpToScene(index));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let nextIndex = index;
      if (event.key === 'ArrowDown') nextIndex = Math.min(count - 1, index + 1);
      if (event.key === 'ArrowUp') nextIndex = Math.max(0, index - 1);
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = count - 1;
      setActiveScene(nextIndex, 'keyboard');
      jumpToScene(nextIndex, 'keyboard');
    });
  });

  const resetForViewport = () => {
    if (isStaticTheatre) {
      requestRender();
      return;
    }
    if (window.innerWidth <= 860) {
      return;
    }
    syncScroll();
  };

  window.addEventListener('scroll', syncScroll, { passive: true });
  window.addEventListener('resize', resetForViewport);
  reduceMotion.addEventListener?.('change', resetForViewport);

  setActiveScene(0);
  if (isStaticTheatre) {
    targetProgress = count <= 1 ? 1 : 1 / count;
    renderedProgress = targetProgress;
    if (progressBar) progressBar.style.transform = `scaleX(${renderedProgress.toFixed(5)})`;
  }
  resetForViewport();
  if (shell) {
    if (window.innerWidth <= 860) {
      shell.classList.add('is-ready');
      return;
    }

    const imageDecodes = visuals.map((image) => {
      if (image.complete && image.naturalWidth > 0) return Promise.resolve();
      return typeof image.decode === 'function'
        ? image.decode().catch(() => undefined)
        : new Promise((resolve) => {
            image.addEventListener('load', resolve, { once: true });
            image.addEventListener('error', resolve, { once: true });
          });
    });

    Promise.allSettled(imageDecodes).then(() => {
      shell.classList.add('is-ready');
    });
  }
});

document.querySelectorAll('.fg-home-product-theatre__mobile').forEach((mobileTheatre) => {
  const track = mobileTheatre.querySelector('.fg-home-product-theatre__mobile-track');
  const cards = [...mobileTheatre.querySelectorAll('.fg-home-product-theatre__mobile-card')];
  const dots = [...mobileTheatre.querySelectorAll('[data-fg-mobile-product-dot]')];
  const previousButton = mobileTheatre.querySelector('[data-fg-mobile-product-prev]');
  const nextButton = mobileTheatre.querySelector('[data-fg-mobile-product-next]');

  if (!track || !cards.length || dots.length !== cards.length) return;

  let activeIndex = 0;
  let scrollFrame = 0;

  const setActiveDot = (nextIndex) => {
    const index = clamp(nextIndex, 0, dots.length - 1);
    activeIndex = index;

    dots.forEach((dot, dotIndex) => {
      const isActive = dotIndex === index;
      dot.classList.toggle('is-active', isActive);
      dot.setAttribute('aria-current', isActive ? 'true' : 'false');
    });

    if (previousButton) previousButton.disabled = index === 0;
    if (nextButton) nextButton.disabled = index === cards.length - 1;
  };

  const updateActiveDot = () => {
    scrollFrame = 0;
    const trackLeft = track.getBoundingClientRect().left;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    cards.forEach((card, index) => {
      const distance = Math.abs(card.getBoundingClientRect().left - trackLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    if (nearestIndex !== activeIndex) setActiveDot(nearestIndex);
  };

  track.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateActiveDot);
  }, { passive: true });

  const scrollToCard = (nextIndex) => {
    const index = clamp(nextIndex, 0, cards.length - 1);
    const trackLeft = track.getBoundingClientRect().left;
    const cardLeft = cards[index].getBoundingClientRect().left;

    track.scrollTo({
      left: track.scrollLeft + cardLeft - trackLeft,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    setActiveDot(index);
  };

  previousButton?.addEventListener('click', () => scrollToCard(activeIndex - 1));
  nextButton?.addEventListener('click', () => scrollToCard(activeIndex + 1));
  window.addEventListener('resize', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateActiveDot);
  });

  setActiveDot(0);
});

document.querySelectorAll('.fg-home-case-wall').forEach((caseWall) => {
  const track = caseWall.querySelector('.fg-home-case-wall__grid');
  const cards = [...caseWall.querySelectorAll('.fg-home-case-card')];
  const dots = [...caseWall.querySelectorAll('[data-fg-case-dot]')];

  if (!track || !cards.length || dots.length !== cards.length) return;

  let activeIndex = 0;
  let scrollFrame = 0;

  const setActiveDot = (nextIndex) => {
    const index = clamp(nextIndex, 0, dots.length - 1);
    activeIndex = index;
    dots.forEach((dot, dotIndex) => {
      const isActive = dotIndex === index;
      dot.classList.toggle('is-active', isActive);
      dot.setAttribute('aria-current', isActive ? 'true' : 'false');
    });
  };

  const updateActiveDot = () => {
    scrollFrame = 0;
    const trackLeft = track.getBoundingClientRect().left;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    cards.forEach((card, index) => {
      const distance = Math.abs(card.getBoundingClientRect().left - trackLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    if (nearestIndex !== activeIndex) setActiveDot(nearestIndex);
  };

  track.addEventListener('scroll', () => {
    if (window.innerWidth > 860) return;
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateActiveDot);
  }, { passive: true });

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      const trackLeft = track.getBoundingClientRect().left;
      const cardLeft = cards[index].getBoundingClientRect().left;
      track.scrollTo({
        left: track.scrollLeft + cardLeft - trackLeft,
        behavior: 'smooth',
      });
      setActiveDot(index);
    });
  });

  setActiveDot(0);
});

document.querySelectorAll('[data-fg-review-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('[data-fg-review-track]');
  const cards = [...carousel.querySelectorAll('.fg-review-showcase__card')];
  const prevButton = carousel.querySelector('[data-fg-review-prev]');
  const nextButton = carousel.querySelector('[data-fg-review-next]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!track || cards.length < 2 || !prevButton || !nextButton) return;

  let activeIndex = 0;
  let scrollFrame = 0;
  let autoTimer = 0;
  let isPaused = false;

  const getNearestIndex = () => {
    const trackLeft = track.getBoundingClientRect().left;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    cards.forEach((card, index) => {
      const distance = Math.abs(card.getBoundingClientRect().left - trackLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    return nearestIndex;
  };

  const syncButtons = () => {
    const maxScroll = track.scrollWidth - track.clientWidth - 2;
    prevButton.disabled = track.scrollLeft <= 2;
    nextButton.disabled = track.scrollLeft >= maxScroll;
  };

  const scrollToIndex = (nextIndex, behavior = 'smooth') => {
    const index = clamp(nextIndex, 0, cards.length - 1);
    const trackLeft = track.getBoundingClientRect().left;
    const cardLeft = cards[index].getBoundingClientRect().left;

    activeIndex = index;
    track.scrollTo({
      left: track.scrollLeft + cardLeft - trackLeft,
      behavior,
    });
  };

  const updateFromScroll = () => {
    scrollFrame = 0;
    activeIndex = getNearestIndex();
    syncButtons();
  };

  const stopAuto = () => {
    if (!autoTimer) return;
    window.clearInterval(autoTimer);
    autoTimer = 0;
  };

  const startAuto = () => {
    if (reduceMotion || autoTimer || cards.length < 2) return;
    autoTimer = window.setInterval(() => {
      if (isPaused) return;
      const atEnd = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
      scrollToIndex(atEnd ? 0 : activeIndex + 1);
    }, 4200);
  };

  track.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateFromScroll);
  }, { passive: true });

  prevButton.addEventListener('click', () => {
    stopAuto();
    scrollToIndex(getNearestIndex() - 1);
    startAuto();
  });

  nextButton.addEventListener('click', () => {
    stopAuto();
    scrollToIndex(getNearestIndex() + 1);
    startAuto();
  });

  ['pointerenter', 'focusin', 'touchstart'].forEach((eventName) => {
    carousel.addEventListener(eventName, () => {
      isPaused = true;
    }, { passive: true });
  });

  ['pointerleave', 'focusout'].forEach((eventName) => {
    carousel.addEventListener(eventName, () => {
      isPaused = false;
    });
  });

  carousel.addEventListener('touchend', () => {
    window.setTimeout(() => {
      isPaused = false;
    }, 1800);
  }, { passive: true });

  window.addEventListener('resize', syncButtons);
  syncButtons();
  startAuto();
});

document.querySelectorAll('[data-fg-product-intel]').forEach((explorer) => {
  const tabs = [...explorer.querySelectorAll('[data-fg-product-intel-tab]')];
  const panels = [...explorer.querySelectorAll('[data-fg-product-intel-panel]')];

  if (!tabs.length || !panels.length) return;

  const activate = (nextIndex, focus = false) => {
    const index = Math.max(0, Math.min(tabs.length - 1, nextIndex));

    tabs.forEach((tab, tabIndex) => {
      const active = tabIndex === index;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    });

    panels.forEach((panel, panelIndex) => {
      const active = panelIndex === index;
      panel.classList.toggle('is-active', active);
      panel.hidden = !active;
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      let next = index;

      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index + 1;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index - 1;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;

      if (next !== index) {
        event.preventDefault();
        activate((next + tabs.length) % tabs.length, true);
      }
    });
  });
});

const galleryLightboxLinks = [...document.querySelectorAll('[data-fg-gallery-lightbox]')];

if (galleryLightboxLinks.length) {
  const lightbox = document.createElement('div');
  lightbox.className = 'fg-gallery-lightbox';
  lightbox.setAttribute('role', 'dialog');
  lightbox.setAttribute('aria-modal', 'true');
  lightbox.setAttribute('aria-label', 'Image preview');
  lightbox.hidden = true;
  lightbox.innerHTML = `
    <button class="fg-gallery-lightbox__close" type="button" aria-label="Close image preview">Close</button>
    <button class="fg-gallery-lightbox__arrow fg-gallery-lightbox__arrow--prev" type="button" aria-label="Previous image">‹</button>
    <figure class="fg-gallery-lightbox__figure">
      <img alt="">
    </figure>
    <button class="fg-gallery-lightbox__arrow fg-gallery-lightbox__arrow--next" type="button" aria-label="Next image">›</button>
  `;
  document.body.appendChild(lightbox);

  const lightboxImage = lightbox.querySelector('img');
  const closeButton = lightbox.querySelector('.fg-gallery-lightbox__close');
  const prevButton = lightbox.querySelector('.fg-gallery-lightbox__arrow--prev');
  const nextButton = lightbox.querySelector('.fg-gallery-lightbox__arrow--next');
  let previousFocus = null;
  let currentIndex = 0;

  const closeLightbox = () => {
    lightbox.hidden = true;
    document.documentElement.classList.remove('fg-gallery-lightbox-open');
    if (lightboxImage) {
      lightboxImage.removeAttribute('src');
    }
    previousFocus?.focus?.({ preventScroll: true });
  };

  const setLightboxImage = (index) => {
    currentIndex = (index + galleryLightboxLinks.length) % galleryLightboxLinks.length;
    const link = galleryLightboxLinks[currentIndex];
    const image = link.querySelector('img');
    const src = link.getAttribute('href');
    const alt = image?.getAttribute('alt') || 'Product gallery image';

    if (!src || !lightboxImage) return;

    lightboxImage.src = src;
    lightboxImage.alt = alt;
  };

  const openLightbox = (index) => {
    previousFocus = document.activeElement;
    setLightboxImage(index);
    lightbox.hidden = false;
    document.documentElement.classList.add('fg-gallery-lightbox-open');
    closeButton?.focus?.({ preventScroll: true });
  };

  const moveLightbox = (direction) => {
    if (lightbox.hidden) return;
    setLightboxImage(currentIndex + direction);
  };

  galleryLightboxLinks.forEach((link, index) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      openLightbox(index);
    });
  });

  closeButton?.addEventListener('click', closeLightbox);
  prevButton?.addEventListener('click', () => moveLightbox(-1));
  nextButton?.addEventListener('click', () => moveLightbox(1));
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) {
      closeLightbox();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !lightbox.hidden) {
      closeLightbox();
    }
    if (event.key === 'ArrowLeft') {
      moveLightbox(-1);
    }
    if (event.key === 'ArrowRight') {
      moveLightbox(1);
    }
  });
}

// Case study hero videos: keep them muted, play only while in view and pause
// off-screen so we do not burn battery or data on a looping clip.
document.querySelectorAll('.fg-cs video').forEach((video) => {
  video.muted = true;
  const tryPlay = () => video.play().catch(() => {});
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          tryPlay();
        } else {
          video.pause();
        }
      });
    }, { threshold: 0.2 });
    observer.observe(video);
  } else {
    tryPlay();
  }
});

// Keep the archive compact while preserving the newest-first order from the
// case-study data. Older cards are only hidden once JavaScript is available,
// so the complete archive remains usable without it.
document.querySelectorAll('[data-fg-case-studies-archive]').forEach((archive) => {
  const cards = [...archive.querySelectorAll('[data-fg-case-study-card]')];
  const moreButton = archive.parentElement?.querySelector('[data-fg-case-studies-more]');
  const initialCount = Number.parseInt(archive.dataset.fgCaseStudiesInitial || '4', 10);

  if (!moreButton || cards.length <= initialCount) return;

  const deferredCards = cards.slice(initialCount);
  deferredCards.forEach((card) => {
    card.hidden = true;
  });
  moreButton.hidden = false;
  moreButton.addEventListener('click', () => {
    deferredCards.forEach((card) => {
      card.hidden = false;
    });
    moreButton.remove();
  });
});

if (false) {
  // ---------------------------------------------------------------------------
  // Fenster "systems studio" — one cohesive modern house that the camera tours.
  // As the page scrolls the camera orbits the building and zooms into each real
  // product: aluminium windows, a folding bifold set, the composite front door,
  // the roof lantern and the commercial curtain-wall wing. Every moving part is
  // hinged from a real pivot and every handle is parented to its own leaf, so
  // nothing floats and every element opens the way it should.
  // ---------------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9fc4d4, 0.013);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  const renderer = new THREE.WebGLRenderer({
    canvas: studioCanvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const mats = {
    render: new THREE.MeshStandardMaterial({ color: 0xeef0ec, roughness: 0.92, metalness: 0.02 }),
    renderWarm: new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.95, metalness: 0.0 }),
    brick: new THREE.MeshStandardMaterial({ color: 0x9a5640, roughness: 0.85, metalness: 0.02 }),
    brickDark: new THREE.MeshStandardMaterial({ color: 0x6f3b2c, roughness: 0.88, metalness: 0.02 }),
    anthracite: new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.42, metalness: 0.55 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.35, metalness: 0.65 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf6f7f4, roughness: 0.55, metalness: 0.05 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc4ccd2, roughness: 0.28, metalness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6ebef, roughness: 0.16, metalness: 1.0 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.62, metalness: 0.18, side: THREE.DoubleSide }),
    door: new THREE.MeshStandardMaterial({ color: 0x16302b, roughness: 0.4, metalness: 0.22 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x2eac66, roughness: 0.4, metalness: 0.3 }),
    ground: new THREE.MeshStandardMaterial({ color: 0x16323b, roughness: 0.96, metalness: 0.0 }),
    lawn: new THREE.MeshStandardMaterial({ color: 0x2c6b4f, roughness: 1.0, metalness: 0.0 }),
    path: new THREE.MeshStandardMaterial({ color: 0xb9bcb6, roughness: 0.9, metalness: 0.0 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x9fc7da,
      metalness: 0.2,
      roughness: 0.04,
      transmission: 0.0,
      transparent: true,
      opacity: 0.96,
      reflectivity: 1.0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      emissive: 0x86c2e0,
      emissiveIntensity: 0.35,
    }),
    glassWarm: new THREE.MeshPhysicalMaterial({
      color: 0xffd9a0,
      metalness: 0,
      roughness: 0.18,
      transmission: 0.4,
      transparent: true,
      opacity: 0.78,
      emissive: 0xffb55c,
      emissiveIntensity: 0.55,
    }),
  };

  const root = new THREE.Group();
  scene.add(root);

  // Soft vertical sky gradient as the scene background so glass and metal have
  // something bright to reflect, and the studio reads as a clean daytime shot.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 8;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#afe0f2');
  skyGrad.addColorStop(0.55, '#cfe9f2');
  skyGrad.addColorStop(1, '#eef6f4');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, 8, 256);
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTexture;
  scene.environment = skyTexture;

  // Reusable, shared box geometry keeps the build cheap; meshes scale it.
  const UNIT = new THREE.BoxGeometry(1, 1, 1);

  const box = (group, material, size, position, rotation = [0, 0, 0], cast = true) => {
    const mesh = new THREE.Mesh(UNIT, material);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // A reusable glazed leaf: aluminium frame + mullions + glass, origin on the
  // LEFT edge so the group can be used as a real hinge pivot.
  const makeGlazedLeaf = (width, height, depth = 0.08, { mullions = 1, glass = mats.glass } = {}) => {
    const leaf = new THREE.Group();
    const f = 0.05; // frame thickness
    box(leaf, mats.frame, [width, f, depth], [width / 2, height / 2 - f / 2, 0]);
    box(leaf, mats.frame, [width, f, depth], [width / 2, -height / 2 + f / 2, 0]);
    box(leaf, mats.frame, [f, height, depth], [f / 2, 0, 0]);
    box(leaf, mats.frame, [f, height, depth], [width - f / 2, 0, 0]);
    for (let i = 1; i <= mullions; i++) {
      const x = (width / (mullions + 1)) * i;
      box(leaf, mats.frame, [0.035, height - f * 2, depth * 0.9], [x, 0, 0]);
    }
    const pane = box(leaf, glass, [width - f * 2, height - f * 2, 0.02], [width / 2, 0, 0], [0, 0, 0], false);
    pane.castShadow = false;
    return leaf;
  };

  // A lever handle that is always parented to the leaf it controls.
  const addHandle = (parent, x, y, z, vertical = true) => {
    const handle = new THREE.Group();
    box(handle, mats.chrome, [0.045, vertical ? 0.42 : 0.045, 0.045], [0, 0, 0]);
    box(handle, mats.chrome, [0.05, 0.05, 0.09], [0, vertical ? 0.16 : 0, 0.06]);
    handle.position.set(x, y, z);
    parent.add(handle);
    return handle;
  };

  // ---- The house shell ------------------------------------------------------
  // Footprint is centred on the origin. +Z faces the camera at the start
  // (the entrance / window face). +X is the garden gable that holds the bifold.
  const HALF_W = 3.2; // half width  (x)
  const HALF_D = 2.4; // half depth  (z)
  const WALL_H = 3.0; // wall height
  const WALL_T = 0.18;

  const house = new THREE.Group();
  root.add(house);

  const makeShell = () => {
    const g = new THREE.Group();
    // Back wall (north, -Z) solid render.
    box(g, mats.render, [HALF_W * 2, WALL_H, WALL_T], [0, WALL_H / 2, -HALF_D]);
    // Left wall (west, -X) brick with a punched window opening handled visually.
    box(g, mats.brick, [WALL_T, WALL_H, HALF_D * 2], [-HALF_W, WALL_H / 2, 0]);
    box(g, mats.brickDark, [WALL_T * 1.04, 0.5, HALF_D * 2], [-HALF_W, 0.25, 0]);
    // Plinth / base course wrapping the whole house.
    box(g, mats.brickDark, [HALF_W * 2 + 0.12, 0.32, HALF_D * 2 + 0.12], [0, 0.16, 0]);
    // Floor slab inside.
    box(g, mats.render, [HALF_W * 2 - 0.1, 0.08, HALF_D * 2 - 0.1], [0, 0.34, 0], [0, 0, 0], false);
    return g;
  };
  house.add(makeShell());

  // Front (south, +Z) face: split into a brick base and a rendered upper band,
  // with openings left for the door and the picture window.
  const makeFrontFace = () => {
    const g = new THREE.Group();
    const z = HALF_D;
    // Pier between door (left) and window (right).
    box(g, mats.render, [0.7, WALL_H, WALL_T], [0.05, WALL_H / 2, z]);
    // Left return beside the door.
    box(g, mats.brick, [1.0, WALL_H, WALL_T], [-2.7, WALL_H / 2, z]);
    // Right return beyond the window.
    box(g, mats.brick, [0.5, WALL_H, WALL_T], [2.95, WALL_H / 2, z]);
    // Header above door + window.
    box(g, mats.render, [HALF_W * 2, 0.55, WALL_T + 0.02], [0, WALL_H - 0.27, z]);
    // Cill course under the window.
    box(g, mats.brick, [2.2, 0.9, WALL_T], [1.55, 0.55, z]);
    box(g, mats.trim, [2.35, 0.08, WALL_T + 0.08], [1.55, 1.02, z + 0.02]);
    return g;
  };
  house.add(makeFrontFace());

  // Pitched roof. The ridge runs along X, so the gables (triangular ends) face
  // -X (commercial wing side) and +X (garden / bifold side). Each slope plane
  // is sized so its low edge lands on the eave and its high edge on the ridge.
  const RIDGE_H = WALL_H + 1.25;
  const ROOF_OVER = 0.32; // eave overhang past the wall on the front/back
  const makeRoof = () => {
    const g = new THREE.Group();
    const rise = RIDGE_H - WALL_H;
    const run = HALF_D + ROOF_OVER;
    const depth = HALF_W * 2 + 0.36; // length along the ridge (X), incl. overhang

    // Build the whole roof as ONE solid triangular prism so it is watertight and
    // shades correctly. The gable triangle is drawn in the Z/Y plane (shape x = z,
    // shape y = height above the eave) and extruded along the ridge, then laid
    // down along X. This avoids any chance of slopes failing to meet the ridge.
    const profile = new THREE.Shape();
    profile.moveTo(-run, 0);
    profile.lineTo(run, 0);
    profile.lineTo(0, rise);
    profile.lineTo(-run, 0);
    const roofGeo = new THREE.ExtrudeGeometry(profile, { depth, bevelEnabled: false, steps: 1 });
    // Centre the extrusion on X and orient shape-x -> world Z, shape-y -> world Y.
    roofGeo.rotateY(-Math.PI / 2);
    roofGeo.translate(depth / 2, 0, 0); // recentre on X = 0 after rotation
    const shell = new THREE.Mesh(roofGeo, mats.roof);
    shell.position.set(0, WALL_H, 0);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    // Ridge cap line.
    box(g, mats.frame, [depth, 0.12, 0.12], [0, RIDGE_H + 0.03, 0]);
    // Fascia boards along both eaves for a crisp modern edge.
    box(g, mats.trim, [depth, 0.16, 0.1], [0, WALL_H + 0.02, run], [0, 0, 0]);
    box(g, mats.trim, [depth, 0.16, 0.1], [0, WALL_H + 0.02, -run], [0, 0, 0]);

    g.userData.ridge = RIDGE_H;
    g.userData.angle = Math.atan2(rise, run);
    g.userData.run = run;
    return g;
  };
  const roof = makeRoof();
  house.add(roof);

  // ---- Assemblies (product focus points) -----------------------------------
  // Each assembly is positioned where it belongs on the house and exposes the
  // bits the animation loop drives (pivots / leaves). A `focus` Vector3 marks a
  // good place for the camera to look while that product is on stage.

  // 1. Aluminium picture windows on the front-right of the house.
  const makeWindows = () => {
    const g = new THREE.Group();
    const z = HALF_D + 0.02;
    const frameW = 2.1;
    const frameH = 1.7;
    box(g, mats.anthracite, [frameW + 0.12, frameH + 0.12, 0.14], [0, 0, 0]);
    box(g, mats.frame, [frameW, 0.05, 0.16], [0, frameH / 2 - 0.02, 0.01]);
    box(g, mats.frame, [frameW, 0.05, 0.16], [0, -frameH / 2 + 0.02, 0.01]);
    box(g, mats.frame, [0.05, frameH, 0.16], [0, 0, 0.01]);
    // Two glazed casements, the right one tilts open slightly.
    const left = makeGlazedLeaf(frameW / 2 - 0.04, frameH - 0.04, 0.06, { mullions: 0 });
    left.position.set(-frameW / 2 + 0.04, -(frameH - 0.04) / 2, 0.04);
    g.add(left);
    addHandle(left, frameW / 2 - 0.12, 0, 0.07);
    const rightPivot = new THREE.Group();
    const right = makeGlazedLeaf(frameW / 2 - 0.04, frameH - 0.04, 0.06, { mullions: 0 });
    right.position.set(0, -(frameH - 0.04) / 2, 0);
    rightPivot.add(right);
    addHandle(right, 0.12, 0, 0.07);
    rightPivot.position.set(0.04, 0, 0.04);
    g.add(rightPivot);
    g.position.set(1.55, 1.78, z);
    g.userData.tilt = rightPivot;
    g.userData.focus = new THREE.Vector3(1.55, 1.78, HALF_D);
    return g;
  };
  const windows = makeWindows();
  house.add(windows);

  // 2. Aluminium bifold doors on the garden gable (+X face), folding outward.
  const makeBifold = () => {
    const g = new THREE.Group();
    const panels = 4;
    const panelW = 0.82;
    const panelH = 2.5;
    const setW = panels * panelW;
    // Structural opening: head + cill track on the gable.
    box(g, mats.anthracite, [0.16, 0.1, setW + 0.1], [0, panelH + 0.05, 0]);
    box(g, mats.frame, [0.16, 0.08, setW + 0.1], [0, 0.04, 0]);
    box(g, mats.anthracite, [0.16, panelH + 0.2, 0.12], [0, panelH / 2, setW / 2 + 0.05]);
    const pivots = [];
    // Panels concertina in linked pairs. Even panels hinge on the head track,
    // odd panels hinge off the previous panel's leading edge.
    for (let i = 0; i < panels; i++) {
      const pivot = new THREE.Group();
      const leaf = makeGlazedLeaf(panelW - 0.02, panelH, 0.07, { mullions: 0 });
      // Leaf modelled in the X/Y plane then rotated to sit in the gable (Z run).
      leaf.rotation.y = -Math.PI / 2;
      leaf.position.set(0, -panelH / 2, 0);
      pivot.add(leaf);
      pivot.position.set(0, panelH / 2, setW / 2 - i * panelW);
      if (i === 0 || i === panels - 1) addHandle(leaf, 0, 0, 0.08);
      g.add(pivot);
      pivots.push(pivot);
    }
    g.position.set(HALF_W + 0.01, 0.34, 0);
    g.userData.pivots = pivots;
    g.userData.panelW = panelW;
    g.userData.focus = new THREE.Vector3(HALF_W + 0.6, 1.5, 0);
    return g;
  };
  const bifold = makeBifold();
  house.add(bifold);

  // 3. Composite front door on the left of the front face, on a real hinge.
  const makeDoor = () => {
    const g = new THREE.Group();
    const z = HALF_D + 0.04;
    const doorW = 0.98;
    const doorH = 2.32;
    // Frame / surround.
    box(g, mats.trim, [doorW + 0.22, doorH + 0.16, 0.16], [0, doorH / 2 + 0.04, 0]);
    box(g, mats.door, [doorW + 0.04, doorH + 0.02, 0.06], [0, doorH / 2 + 0.04, 0.06]);
    // Hinged leaf, hinge on the left edge.
    const hinge = new THREE.Group();
    const leaf = new THREE.Group();
    box(leaf, mats.door, [doorW, doorH, 0.1], [doorW / 2, doorH / 2, 0]);
    // Modern recessed panels.
    box(leaf, mats.anthracite, [doorW - 0.22, 0.05, 0.12], [doorW / 2, doorH * 0.7, 0.02]);
    box(leaf, mats.anthracite, [doorW - 0.22, 0.05, 0.12], [doorW / 2, doorH * 0.42, 0.02]);
    box(leaf, mats.anthracite, [0.05, doorH * 0.5, 0.12], [doorW * 0.28, doorH * 0.56, 0.02]);
    box(leaf, mats.anthracite, [0.05, doorH * 0.5, 0.12], [doorW * 0.72, doorH * 0.56, 0.02]);
    // Slim vision glazing near the top.
    const vision = box(leaf, mats.glass, [doorW - 0.4, 0.5, 0.03], [doorW / 2, doorH - 0.42, 0.04], [0, 0, 0], false);
    vision.castShadow = false;
    // Bar handle parented to the leaf so it swings with the door.
    addHandle(leaf, doorW - 0.14, doorH / 2, 0.08);
    hinge.add(leaf);
    hinge.position.set(-doorW / 2, 0.34, z + 0.03);
    g.add(hinge);
    // Step / threshold.
    box(g, mats.path, [doorW + 0.6, 0.12, 0.5], [0, 0.18, z + 0.28]);
    g.userData.hinge = hinge;
    g.userData.focus = new THREE.Vector3(-1.45, 1.4, HALF_D + 0.2);
    g.position.set(-2.0, 0, 0);
    return g;
  };
  const door = makeDoor();
  house.add(door);

  // 4. Roof lantern sitting in the south roof plane, glazed pyramid + ridge.
  const makeLantern = () => {
    const g = new THREE.Group();
    const baseW = 1.8;
    const baseD = 1.3;
    const kerbH = 0.22;
    // Upstand kerb that ties it into the roof.
    box(g, mats.trim, [baseW + 0.18, kerbH, baseD + 0.18], [0, kerbH / 2, 0]);
    box(g, mats.frame, [baseW, 0.06, baseD], [0, kerbH, 0]);
    // Hipped glazed pyramid built from four sloped glass panes + bars.
    const apex = 0.85;
    const corners = [
      [baseW / 2, kerbH, baseD / 2],
      [-baseW / 2, kerbH, baseD / 2],
      [-baseW / 2, kerbH, -baseD / 2],
      [baseW / 2, kerbH, -baseD / 2],
    ];
    const top = new THREE.Vector3(0, kerbH + apex, 0);
    // Glass faces via flat triangles approximated with thin slanted boxes.
    const faceN = box(g, mats.glass, [baseW + 0.04, 0.02, Math.hypot(baseD / 2, apex)],
      [0, kerbH + apex / 2, -baseD / 4], [Math.atan2(apex, baseD / 2), 0, 0], false);
    const faceS = box(g, mats.glass, [baseW + 0.04, 0.02, Math.hypot(baseD / 2, apex)],
      [0, kerbH + apex / 2, baseD / 4], [-Math.atan2(apex, baseD / 2), 0, 0], false);
    const faceE = box(g, mats.glass, [Math.hypot(baseW / 2, apex), 0.02, baseD + 0.04],
      [baseW / 4, kerbH + apex / 2, 0], [0, 0, -Math.atan2(apex, baseW / 2)], false);
    const faceW = box(g, mats.glass, [Math.hypot(baseW / 2, apex), 0.02, baseD + 0.04],
      [-baseW / 4, kerbH + apex / 2, 0], [0, 0, Math.atan2(apex, baseW / 2)], false);
    [faceN, faceS, faceE, faceW].forEach((f) => { f.castShadow = false; });
    // Hip bars from each corner up to the apex.
    const dir = new THREE.Vector3();
    corners.forEach((c) => {
      const a = new THREE.Vector3(c[0], c[1], c[2]);
      dir.subVectors(top, a);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, dir.length(), 8), mats.frame);
      bar.position.copy(a).add(top).multiplyScalar(0.5);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      g.add(bar);
    });
    // Warm interior glow so the lantern reads at a distance.
    const glow = box(g, mats.glassWarm, [baseW - 0.2, 0.02, baseD - 0.2], [0, kerbH - 0.04, 0], [0, 0, 0], false);
    glow.castShadow = false;
    // Seat the lantern on the south roof slope so the kerb sits flush on the
    // tiles (height derived from the slope so it can never float).
    const lz = 0.7;
    const run = HALF_D + ROOF_OVER;
    const rise = RIDGE_H - WALL_H;
    const slopeY = WALL_H + (1 - lz / run) * rise;
    g.position.set(0.6, slopeY - 0.05, lz);
    g.userData.focus = new THREE.Vector3(0.6, slopeY + 0.4, lz);
    return g;
  };
  const lantern = makeLantern();
  house.add(lantern);

  // 5. Commercial curtain-wall wing attached to the back-left of the house.
  const makeCommercial = () => {
    const g = new THREE.Group();
    const cols = 4;
    const rows = 5;
    const cw = 0.7;
    const ch = 0.78;
    const wallW = cols * cw;
    const wallH = rows * ch;
    // Mullion grid + glazing.
    box(g, mats.steel, [wallW + 0.1, 0.08, 0.18], [0, wallH, 0]);
    box(g, mats.steel, [wallW + 0.1, 0.08, 0.18], [0, 0, 0]);
    for (let c = 0; c <= cols; c++) {
      box(g, mats.steel, [0.07, wallH, 0.18], [-wallW / 2 + c * cw, wallH / 2, 0]);
    }
    for (let r = 0; r <= rows; r++) {
      box(g, mats.steel, [wallW, 0.06, 0.16], [0, r * ch, 0]);
    }
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const pane = box(g, mats.glass, [cw - 0.08, ch - 0.08, 0.03],
          [-wallW / 2 + cw / 2 + c * cw, ch / 2 + r * ch, 0.0], [0, 0, 0], false);
        pane.castShadow = false;
      }
    }
    // Green spandrel fin echoing the brand.
    box(g, mats.accent, [0.1, wallH, 0.22], [-wallW / 2 - 0.12, wallH / 2, 0]);
    // Flat parapet roof for the wing.
    box(g, mats.render, [wallW + 0.3, 0.18, 1.4], [0, wallH + 0.08, -0.6]);
    g.position.set(-HALF_W - 1.4, 0.34, -1.1);
    g.rotation.y = Math.PI / 2;
    g.userData.focus = new THREE.Vector3(-HALF_W - 1.0, 2.0, -1.1);
    return g;
  };
  const commercial = makeCommercial();
  house.add(commercial);

  // ---- Site / ground --------------------------------------------------------
  const ground = new THREE.Mesh(new THREE.CircleGeometry(26, 48), mats.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  root.add(ground);

  const lawn = new THREE.Mesh(new THREE.CircleGeometry(9, 48), mats.lawn);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(0, 0.01, 0);
  lawn.receiveShadow = true;
  root.add(lawn);

  // Garden patio in front of the bifold so the doors open onto something.
  box(root, mats.path, [3.2, 0.06, HALF_D * 2 + 1.4], [HALF_W + 1.6, 0.04, 0], [0, 0, 0], false);
  // Entrance path leading to the front door.
  box(root, mats.path, [1.2, 0.05, 3.4], [-2.0, 0.03, HALF_D + 1.9], [0, 0, 0], false);

  // House sits on the ground at the origin; the camera orbits around it.
  root.position.y = 0;

  // ---- Lighting -------------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xfff1dd, 3.1);
  sun.position.set(6.5, 9, 7.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xdff1ff, 0x4a6b54, 1.9));
  const fill = new THREE.DirectionalLight(0xbfe0ff, 1.0);
  fill.position.set(-7, 5, -4);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0xffffff, 0.45));

  // ---- Camera tour ----------------------------------------------------------
  // Each scroll "stop" frames a product. The camera position + look-at target
  // are interpolated between stops, then a constant slow orbit and a little
  // mouse parallax are layered on top.
  const FOCUS = {
    establish: new THREE.Vector3(0.4, 2.0, 0),
    windows: windows.userData.focus,
    bifold: bifold.userData.focus,
    door: door.userData.focus,
    lantern: lantern.userData.focus,
    commercial: commercial.userData.focus,
  };

  // Each stop is an orbit pose around the house.
  //   a = angle around Y (0 = front/+Z, +PI/2 = garden/+X, +PI = back/-Z, -PI/2 = -X)
  //   r = orbit radius, h = camera height, look = target point, fov = lens.
  const STOPS = [
    { a: -0.7, r: 10.5, h: 3.6, look: FOCUS.establish, fov: 40 }, // hero 3/4 wide
    { a: 0.6, r: 6.4, h: 2.2, look: FOCUS.windows, fov: 34 }, // 01 windows (front-right)
    { a: 1.45, r: 6.6, h: 2.0, look: FOCUS.bifold, fov: 34 }, // 02 bifolds (garden gable +X)
    { a: -0.4, r: 5.0, h: 1.8, look: FOCUS.door, fov: 32 }, // 03 door (front-left)
    { a: 0.3, r: 7.2, h: 4.6, look: FOCUS.lantern, fov: 38 }, // 04 lantern (high, looking down)
    { a: -2.3, r: 8.2, h: 3.0, look: FOCUS.commercial, fov: 40 }, // 05 commercial wing (-X/-Z)
  ];

  const steps = [...studioBlock.querySelectorAll('[data-fg-studio-step]')];
  const progressBar = studioBlock.querySelector('[data-fg-home-studio-progress]');
  const pointer = { x: 0, y: 0 };
  let targetProgress = 0;
  let currentProgress = 0;

  const smoothstep = (edge0, edge1, value) => {
    const x = clamp((value - edge0) / Math.max(0.0001, edge1 - edge0));
    return x * x * (3 - 2 * x);
  };

  // Sample the STOPS list at a 0..1 progress value with smooth blending.
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const lookTarget = new THREE.Vector3(0, 1.4, 0);
  const sampleTour = (p) => {
    const span = STOPS.length - 1;
    const scaled = clamp(p) * span;
    const i = Math.min(span - 1, Math.floor(scaled));
    const f = smoothstep(0, 1, scaled - i);
    const s0 = STOPS[i];
    const s1 = STOPS[i + 1];
    const angle = THREE.MathUtils.lerp(s0.a, s1.a, f);
    const radius = THREE.MathUtils.lerp(s0.r, s1.r, f);
    const height = THREE.MathUtils.lerp(s0.h, s1.h, f);
    const fov = THREE.MathUtils.lerp(s0.fov, s1.fov, f);
    tmpA.copy(s0.look);
    tmpB.copy(s1.look);
    lookTarget.copy(tmpA).lerp(tmpB, f);
    return { angle, radius, height, fov };
  };

  const resizeStudio = () => {
    const rect = studioCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  const updateStudioProgress = () => {
    const rect = studioBlock.getBoundingClientRect();
    const travel = Math.max(1, rect.height - window.innerHeight);
    targetProgress = clamp(-rect.top / travel);
    studioBlock.style.setProperty('--studio-progress', targetProgress.toFixed(4));
    if (progressBar) {
      progressBar.style.transform = `scaleX(${targetProgress.toFixed(4)})`;
    }

    let activeIndex = 0;
    steps.forEach((step, index) => {
      const stepRect = step.getBoundingClientRect();
      const centerDelta = Math.abs((stepRect.top + stepRect.height / 2) - window.innerHeight / 2);
      if (centerDelta < window.innerHeight * 0.46) {
        activeIndex = index;
      }
    });
    steps.forEach((step, index) => {
      step.classList.toggle('is-active', index === activeIndex);
    });

    updateDepthItems();
  };

  window.addEventListener('mousemove', (event) => {
    pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
    pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });
  window.addEventListener('scroll', updateStudioProgress, { passive: true });
  window.addEventListener('resize', () => {
    resizeStudio();
    updateStudioProgress();
  });

  const clock = new THREE.Clock();
  const camPos = new THREE.Vector3(0, 4, 12);
  const camLook = new THREE.Vector3(0, 1.4, 0);

  const renderStudio = () => {
    const time = clock.getElapsedTime();
    currentProgress += (targetProgress - currentProgress) * 0.08;
    const p = currentProgress;

    // Product reveals keyed to the scroll position of their stop.
    const winFocus = smoothstep(0.06, 0.24, p);
    const bifoldOpen = smoothstep(0.26, 0.46, p);
    const doorOpen = smoothstep(0.5, 0.7, p);
    const lanternGlow = smoothstep(0.66, 0.84, p);

    // Window: the right casement tilts open gently.
    if (windows.userData.tilt) {
      windows.userData.tilt.rotation.y = -winFocus * 0.5 + Math.sin(time * 0.6) * 0.02 * winFocus;
    }

    // Bifold: panels concertina outward as linked pairs from a fixed jamb.
    const pivots = bifold.userData.pivots || [];
    pivots.forEach((pivot, index) => {
      const fold = (index % 2 === 0 ? 1 : -1) * bifoldOpen * 1.4;
      pivot.rotation.y = fold;
    });

    // Composite door: swings inward on its hinge, handle travels with the leaf.
    if (door.userData.hinge) {
      door.userData.hinge.rotation.y = doorOpen * (Math.PI * 0.46);
    }

    // Lantern: interior glow strengthens; it is fixed to the roof so never floats.
    mats.glassWarm.emissiveIntensity = 0.35 + lanternGlow * 0.9 + Math.sin(time * 1.4) * 0.05 * lanternGlow;

    // Small bounded idle drift (NOT accumulating) so the shot feels alive.
    const idle = Math.sin(time * 0.18) * 0.06;

    const tour = sampleTour(p);
    const angle = tour.angle + idle + pointer.x * 0.16;
    const height = tour.height + pointer.y * -0.4 + Math.sin(time * 0.5) * 0.05;
    const radius = tour.radius;

    camPos.set(
      Math.sin(angle) * radius,
      height,
      Math.cos(angle) * radius,
    );
    camLook.lerp(lookTarget, 0.12);

    camera.position.lerp(camPos, 0.06);
    camera.lookAt(camLook);
    if (Math.abs(camera.fov - tour.fov) > 0.01) {
      camera.fov += (tour.fov - camera.fov) * 0.06;
      camera.updateProjectionMatrix();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(renderStudio);
  };

  resizeStudio();
  updateStudioProgress();
  renderStudio();
}


// About page: deferred install videos and gentle scroll reveals.
document.querySelectorAll('.fg-about').forEach((about) => {
  const aboutReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const aboutVideos = [...about.querySelectorAll('[data-fg-about-video]')];

  const attachAboutVideo = (video) => {
    if (video.dataset.fgVideoReady) return;
    // Background videos (the hero) stay a poster on mobile and for
    // reduced-motion users: no payload, no unreachable controls.
    if (video.hasAttribute('data-fg-video-bg')
      && (aboutReduceMotion || window.matchMedia('(max-width: 860px)').matches)) {
      return;
    }
    video.dataset.fgVideoReady = 'true';
    [...video.querySelectorAll('source[data-src]')].forEach((source) => {
      source.src = source.getAttribute('data-src');
    });
    if (aboutReduceMotion) {
      video.controls = true;
      video.preload = 'metadata';
      video.load();
      return;
    }
    video.load();
    const playAttempt = video.play();
    if (playAttempt && typeof playAttempt.catch === 'function') {
      playAttempt.catch(() => {
        video.controls = true;
      });
    }
  };

  if (aboutVideos.length) {
    if ('IntersectionObserver' in window) {
      const aboutVideoObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          attachAboutVideo(entry.target);
          aboutVideoObserver.unobserve(entry.target);
        });
      }, { rootMargin: '260px 0px' });
      aboutVideos.forEach((video) => aboutVideoObserver.observe(video));
    } else {
      aboutVideos.forEach(attachAboutVideo);
    }
  }

  const aboutRevealItems = [...about.querySelectorAll('[data-fg-about-reveal]')];
  if (!aboutRevealItems.length) return;

  if (aboutReduceMotion || !('IntersectionObserver' in window)) {
    aboutRevealItems.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  about.classList.add('fg-about-motion');

  // The huge top margin keeps anything at or above the viewport "intersecting",
  // so a fast scroll cannot jump an element past the observer and leave it
  // permanently hidden.
  const aboutRevealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      aboutRevealObserver.unobserve(entry.target);
    });
  }, {
    rootMargin: '100000px 0px -10% 0px',
    threshold: 0.12,
  });

  aboutRevealItems.forEach((item) => aboutRevealObserver.observe(item));
});

/* Colour hub rail. Native scroll-snap, so the buttons scroll the viewport
   rather than driving a separate index: a swipe and a button press can never
   disagree about where the rail is. Replaced the coverflow on 2026-07-29.
   The coverflow controller above is still live for the heritage door
   configurations, which share .fg-colour-carousel. */
document.querySelectorAll('[data-fg-colour-rail]').forEach((rail) => {
  const viewport = rail.querySelector('[data-fg-colour-rail-viewport]');
  const slides = [...rail.querySelectorAll('[data-fg-colour-slide]')];

  if (!viewport || !slides.length) return;

  // A native image drag beats any pointer handling, so switch it off first.
  viewport.querySelectorAll('img').forEach((img) => {
    img.draggable = false;
  });

  const step = () => {
    const a = slides[0];
    const b = slides[1];
    return b ? Math.abs(b.offsetLeft - a.offsetLeft) : a.getBoundingClientRect().width;
  };

  const scrollBySlides = (direction) => {
    viewport.scrollBy({ left: step() * direction, behavior: 'smooth' });
  };

  /* Click-drag for a mouse. Touch and trackpad already scroll natively, so
     this only claims the pointer once a drag has actually travelled: a plain
     click on a swatch must still behave like a click. Snapping is turned off
     mid-drag so the rail follows the hand rather than fighting it. */
  let dragging = false;
  let startX = 0;
  let startScroll = 0;
  let moved = 0;

  let lastX = 0;
  let lastT = 0;
  let velocity = 0;

  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    // Stops the browser starting its own text/image selection instead.
    event.preventDefault();
    dragging = true;
    moved = 0;
    velocity = 0;
    startX = event.clientX;
    lastX = event.clientX;
    lastT = event.timeStamp;
    startScroll = viewport.scrollLeft;
    viewport.style.scrollSnapType = 'none';
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const delta = event.clientX - startX;
    if (Math.abs(delta) > 3) {
      moved = Math.abs(delta);
      if (!viewport.classList.contains('is-dragging')) {
        viewport.classList.add('is-dragging');
        viewport.setPointerCapture?.(event.pointerId);
      }
      viewport.scrollLeft = startScroll - delta;
      const dt = event.timeStamp - lastT;
      if (dt > 0) velocity = (lastX - event.clientX) / dt;
      lastX = event.clientX;
      lastT = event.timeStamp;
    }
  });

  const nearestSlideOffset = (target) => {
    const base = slides[0].offsetLeft;
    let best = target;
    let bestGap = Infinity;
    slides.forEach((slide) => {
      const offset = slide.offsetLeft - base;
      const gap = Math.abs(offset - target);
      if (gap < bestGap) {
        bestGap = gap;
        best = offset;
      }
    });
    return best;
  };

  /* Let go and the rail carries on rather than stopping dead under the finger.
     How far it throws comes from how fast the drag was moving, and the travel
     is the browser's own smooth scroll rather than a hand-rolled animation
     loop: it keeps working when frames are throttled and it already honours a
     reduced-motion setting.

     It only lands on a slide when the throw already ended near one. Forcing
     the nearest slide every time was the grabby part: a small nudge got yanked
     to a boundary it was nowhere near. */
  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    viewport.classList.remove('is-dragging');
    if (event?.pointerId !== undefined) viewport.releasePointerCapture?.(event.pointerId);

    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const projected = viewport.scrollLeft + velocity * 140;
    const aligned = nearestSlideOffset(projected);
    // A third of a slide. Past that the throw keeps whatever it landed on.
    const pull = step() * 0.33;
    const wanted = Math.abs(aligned - projected) <= pull ? aligned : projected;
    const target = Math.max(0, Math.min(max, wanted));

    /* Snapping stays off until the scroll has finished, or it fights the
       animation and drops the rail back where the finger left it. */
    const restoreSnap = () => {
      viewport.style.scrollSnapType = '';
    };

    if (Math.abs(target - viewport.scrollLeft) < 1) {
      restoreSnap();
      return;
    }

    viewport.scrollTo({ left: target, behavior: 'smooth' });

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      viewport.removeEventListener('scrollend', finish);
      restoreSnap();
    };
    viewport.addEventListener('scrollend', finish);
    window.setTimeout(finish, 700);
  };

  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('pointerleave', endDrag);

  // Suppress the click that ends a real drag, so dragging never opens anything.
  viewport.addEventListener('click', (event) => {
    if (moved > 4) {
      event.preventDefault();
      event.stopPropagation();
      moved = 0;
    }
  }, true);

  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      scrollBySlides(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      scrollBySlides(-1);
    }
  });

  /* Deep links such as /colour-options/?material=upvc&colour=basalt-grey bring
     the swatch into the rail and the material section into the page. Carried
     over from the coverflow controller unchanged in behaviour: Lenis keeps the
     page pinned at the top while the hero images size, so it is paused, the
     jump is re-asserted a few times, then smooth scrolling is handed back. */
  try {
    const params = new URLSearchParams(window.location.search);
    const wantColour = params.get('colour');
    if (wantColour) {
      const material = rail.closest('[data-fg-colour-material]');
      const materialKey = material?.getAttribute('data-fg-colour-material') || '';
      const wantMaterial = params.get('material');
      if (!wantMaterial || wantMaterial === materialKey) {
        const target = slides.find((slide) => slide.getAttribute('data-colour-slug') === wantColour);
        if (target) {
          const section = material || rail;
          const lenis = window.fensterLenis;
          let cancelled = false;
          const release = () => {
            cancelled = true;
            lenis?.start?.();
          };
          ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((eventName) => {
            window.addEventListener(eventName, release, { once: true, passive: true });
          });
          const settle = () => {
            if (cancelled) return;
            viewport.scrollLeft = Math.max(0, target.offsetLeft - viewport.offsetLeft);
            const y = Math.max(0, section.getBoundingClientRect().top + window.scrollY - 96);
            if (lenis?.scrollTo) {
              lenis.scrollTo(y, { immediate: true, force: true });
            } else {
              window.scrollTo(0, y);
            }
          };
          const run = () => {
            if (cancelled) return;
            lenis?.stop?.();
            settle();
            [120, 350, 700].forEach((delay) => window.setTimeout(() => {
              if (!cancelled) settle();
            }, delay));
            window.setTimeout(() => {
              if (!cancelled) {
                settle();
                lenis?.start?.();
              }
            }, 950);
          };
          if (document.readyState === 'complete') {
            window.setTimeout(run, 60);
          } else {
            window.addEventListener('load', () => window.setTimeout(run, 60), { once: true });
          }
        }
      }
    }
  } catch (error) {
    /* deep link is best-effort */
  }

});


/* Read more on the colour hub intro, phones only. The clamp is applied here
   rather than in the stylesheet so that a page without JavaScript shows the
   whole paragraph instead of a cut-off one with no control to open it. The
   button also stays hidden when the text is short enough not to need it, which
   is what happens on a tall phone or once the user has opened it on desktop
   width after a rotate. */
document.querySelectorAll('[data-fg-readmore]').forEach((button) => {
  const target = document.getElementById(button.getAttribute('aria-controls') || '');
  const label = button.querySelector('[data-fg-readmore-label]');
  if (!target || !label) return;

  const phone = window.matchMedia('(max-width: 900px)');
  const readMore = label.textContent || 'Read more';
  const readLess = 'Read less';
  let open = false;

  const apply = () => {
    if (!phone.matches) {
      target.classList.remove('is-clamped');
      button.hidden = true;
      return;
    }
    if (open) {
      target.classList.remove('is-clamped');
      button.hidden = false;
      return;
    }
    target.classList.add('is-clamped');
    // Measured with the clamp on, which is the only state where it overflows.
    const overflows = target.scrollHeight - target.clientHeight > 4;
    if (!overflows) target.classList.remove('is-clamped');
    button.hidden = !overflows;
  };

  button.addEventListener('click', () => {
    open = !open;
    label.textContent = open ? readLess : readMore;
    button.setAttribute('aria-expanded', String(open));
    apply();
  });

  apply();
  window.addEventListener('resize', apply, { passive: true });
});

/* Legend's verdict stamp on the pet flap page. Pressing it cycles his opinion.
   
   The first verdict is rendered server-side and stays visible, so this is a pure
   enhancement: with JavaScript off the stamp still reads as a finished thought
   and only the cycling is lost. The copy lives in PHP and arrives on a data
   attribute, so his voice is edited where the rest of the page copy is rather
   than in the bundle.
   
   aria-live on the verdict is already in the markup, so a screen reader hears
   each new one without the button needing to announce anything itself. */
document.querySelectorAll('[data-fg-legend-approved]').forEach((block) => {
  const button = block.querySelector('.fg-legend-approved__stamp');
  const verdict = block.querySelector('[data-fg-legend-verdict]');
  if (!button || !verdict) return;

  let verdicts = [];
  try {
    verdicts = JSON.parse(block.dataset.fgLegendVerdicts || '[]');
  } catch (_error) {
    verdicts = [];
  }
  if (!Array.isArray(verdicts) || verdicts.length < 2) return;

  // Start from whichever one PHP already printed, so the first press moves on
  // rather than repeating what is on screen.
  let index = Math.max(0, verdicts.indexOf(verdict.textContent.trim()));

  // The hint ships hidden so it can never invite a press that does nothing.
  const hint = block.querySelector('[data-fg-legend-hint]');
  if (hint) hint.hidden = false;

  button.addEventListener('click', () => {
    index = (index + 1) % verdicts.length;
    verdict.textContent = verdicts[index];
    button.classList.add('is-pressed');
    window.setTimeout(() => button.classList.remove('is-pressed'), 160);
  });
});

/* ---- Flush against standard, on one handle ---------------------------------
   The range input is the whole interaction. It sits invisible and stretched
   across the stage, so a drag can start anywhere on the photograph rather than
   only on the grip, and everything else — keyboard, touch, the announced value,
   the focus ring — comes from the platform rather than from here.

   All this does is copy the input's value onto `--fg-wipe`, which the clip and
   the seam both read. Nothing is measured and nothing is listened for on the
   window, so there is no scroll or resize path to get wrong: the component is
   correct at any width because the value is a percentage.

   No reduced-motion branch, deliberately. This is not motion the page performs
   at someone; it moves only while a person is actively dragging it, and pinning
   it would remove the only thing the component does. */
document.querySelectorAll('[data-fg-wipe]').forEach((stage) => {
  const range = stage.querySelector('[data-fg-wipe-range]');
  if (!range) return;

  const paint = () => stage.style.setProperty('--fg-wipe', `${range.value}%`);

  // `input` covers pointer, touch and keyboard on every browser this ships to.
  range.addEventListener('input', paint);
  paint();
});

/* Repair diagnostics — /window-and-door-repairs/
   ---------------------------------------------------------------------------
   Symptom in, part out, drawn. Choosing a symptom does three things: lights the
   matching group on the schematic, swaps the part panel, and swaps the caption
   under the drawing.

   The part copy lives in ONE place in the DOM and is swapped, rather than a
   hidden panel per symptom. Twelve symptoms across two products share nine
   parts, so per-symptom panels would have meant duplicated copy and the two
   drifting apart the first time somebody edited one.

   Everything the controller needs rides on the buttons as data attributes, and
   the part library is read once out of a JSON script block. Nothing is fetched.

   Progressive enhancement: the interactive shell is `hidden` in the markup and
   revealed here, and the plain symptom-to-part list is hidden here instead. So
   with no JavaScript you get real content rather than dead controls, and the
   symptom language is in the HTML either way. */
document.querySelectorAll('[data-fg-repair-diag]').forEach((diag) => {
  const shell = diag.querySelector('[data-fg-diag-shell]');
  const fallback = diag.querySelector('[data-fg-diag-fallback]');
  const store = diag.querySelector('[data-fg-diag-parts]');
  if (!shell || !store) return;

  let parts;
  try {
    parts = JSON.parse(store.textContent || '{}');
  } catch (e) {
    return; // Leave the fallback showing rather than a broken widget.
  }

  const panel = {
    image: diag.querySelector('[data-fg-diag-image]'),
    sub: diag.querySelector('[data-fg-diag-sub]'),
    name: diag.querySelector('[data-fg-diag-name]'),
    what: diag.querySelector('[data-fg-diag-what]'),
    fix: diag.querySelector('[data-fg-diag-fix]'),
    link: diag.querySelector('[data-fg-diag-link]'),
    caption: diag.querySelector('[data-fg-diag-caption]'),
  };
  const svgs = [...diag.querySelectorAll('[data-fg-diag-svg]')];
  const lists = [...diag.querySelectorAll('[data-fg-diag-list]')];
  const productButtons = [...diag.querySelectorAll('[data-fg-diag-product]')];

  shell.hidden = false;
  if (fallback) fallback.hidden = true;

  const showPart = (button) => {
    const key = button.dataset.part;
    const part = parts[key];
    if (!part) return;

    if (panel.image) {
      panel.image.src = part.image;
      panel.image.alt = part.alt || '';
      // Cut-outs are contained and given air; photographs cover their box.
      panel.image.closest('.fg-rp-diag__media').classList.toggle('is-cutout', !!part.cutout);
    }
    if (panel.sub) panel.sub.textContent = part.sub || '';
    if (panel.name) panel.name.textContent = part.name || '';
    if (panel.what) panel.what.textContent = part.what || '';
    if (panel.fix) panel.fix.textContent = part.fix || '';
    if (panel.caption) panel.caption.textContent = part.name || '';

    if (panel.link) {
      if (part.link) {
        panel.link.href = part.link;
        panel.link.textContent = part.link_label || '';
        panel.link.hidden = false;
      } else {
        panel.link.hidden = true;
      }
    }

    /* Light the group, or groups, on whichever schematic is showing.
       `data-svg` is space separated because some answers are genuinely two
       things: a window draught is the hinges OR the gasket, and a door that
       will not lock is the gearbox OR alignment. Lighting both is the honest
       drawing of that, and it is why this is a list rather than one id. */
    const targets = (button.dataset.svg || '').split(/\s+/).filter(Boolean);
    svgs.forEach((svg) => {
      const active = !svg.hasAttribute('hidden');
      svg.classList.toggle('is-focused', active);
      svg.querySelectorAll('[data-part]').forEach((g) => {
        g.classList.toggle('is-active', active && targets.includes(g.dataset.part));
      });
    });
  };

  const selectSymptom = (button) => {
    const list = button.closest('[data-fg-diag-list]');
    list.querySelectorAll('[data-fg-diag-symptom]').forEach((other) => {
      other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
    });
    showPart(button);
  };

  diag.querySelectorAll('[data-fg-diag-symptom]').forEach((button) => {
    button.addEventListener('click', () => selectSymptom(button));
  });

  const selectProduct = (key) => {
    productButtons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.fgDiagProduct === key ? 'true' : 'false'));
    lists.forEach((l) => { l.hidden = l.dataset.fgDiagList !== key; });

    /* `setAttribute`, not `.hidden`. The `hidden` IDL property is defined on
       HTMLElement and an <svg> is an SVGElement, which does not inherit it —
       so `svg.hidden = false` quietly sets a JS expando, the markup attribute
       never moves, and switching product changed the symptom list while the
       drawing stayed on the window. The lists above are real HTML elements and
       the property is fine there. */
    svgs.forEach((s) => {
      if (s.dataset.fgDiagSvg === key) {
        s.removeAttribute('hidden');
      } else {
        s.setAttribute('hidden', '');
      }
    });

    // Re-assert the visible list's current selection so the drawing and the
    // panel match the product you just switched to.
    const list = lists.find((l) => !l.hidden);
    if (!list) return;
    const current = list.querySelector('[aria-pressed="true"]') || list.querySelector('[data-fg-diag-symptom]');
    if (current) selectSymptom(current);
  };

  productButtons.forEach((b) => {
    b.addEventListener('click', () => selectProduct(b.dataset.fgDiagProduct));
  });

  selectProduct('window');
});

/* ------------------------------------------------------------------ *
 * Composite door style range — one collection at a time.
 *
 * The markup ships every collection visible with its own heading, so a visitor
 * with no JavaScript gets all 142 doors as six labelled grids and every link
 * still works. This collapses that to a switcher.
 *
 * `hidden` is used rather than a class because the stylesheet carries explicit
 * `[hidden] { display: none !important }` guards for both the switcher and the
 * panels. Setting `el.hidden = true` on something the stylesheet gives a
 * `display` is inert without them — the fault that made the case-study Show
 * more button do nothing and shipped both repairs drawings at once.
 * ------------------------------------------------------------------ */
document.querySelectorAll('.fg-cds').forEach((root) => {
  const switcher = root.querySelector('[data-fg-cds-switcher]');
  const panels = Array.from(root.querySelectorAll('[data-fg-cds-panel]'));
  if (!switcher || panels.length < 2) return;

  const tabs = Array.from(switcher.querySelectorAll('[role="tab"]'));
  if (tabs.length !== panels.length) return;

  /* NARROWING, NOT BROWSING. A hundred and forty two doors is a catalogue and a
     catalogue you cannot filter is a wall. The traits come off the markup, which
     PHP wrote from the same measured geometry the quiz scores on, so there is
     one source for both. */
  const filterBar = root.querySelector('[data-fg-cds-filters]');
  const FIRST_LOOK = 20;
  const expanded = new Set();

  /* The state is built from whatever chips the markup ships, so adding a
     filter back is a block in `$fg_cds_filters` and nothing here. Shape and
     Face were cut on the owner's instruction; glass stayed because it is the
     one somebody arrives with a view on, and the one the quiz treats as a
     requirement rather than a taste. */
  const state = {};
  if (filterBar) {
    filterBar.querySelectorAll('[data-fg-cds-filter]').forEach((chip) => {
      state[chip.dataset.fgCdsFilter] = '';
    });
  }

  const matches = (item) =>
    Object.keys(state).every((key) => state[key] === '' || item.dataset[key] === state[key]);

  const paint = (panel) => {
    const items = Array.from(panel.querySelectorAll('.fg-cds-door'));
    const index = panel.dataset.fgCdsPanel;
    const open = expanded.has(index);
    let shown = 0;
    let hits = 0;

    items.forEach((item) => {
      const hit = matches(item);
      if (hit) hits += 1;
      // The cap applies to what survives the filter, not to the raw list, so
      // narrowing to nine doors never hides three of them behind a button.
      const visible = hit && (open || shown < FIRST_LOOK);
      if (visible) shown += 1;
      item.hidden = !visible;
    });

    const result = panel.querySelector('[data-fg-cds-result]');
    const count = panel.querySelector('[data-fg-cds-count]');
    const more = panel.querySelector('[data-fg-cds-more]');
    if (!result || !count || !more) return;

    const filtered = Object.values(state).some((v) => v !== '');
    result.hidden = false;

    if (hits === 0) {
      count.textContent = 'No doors match that combination. Clear a filter to see more.';
      more.hidden = true;
      return;
    }

    count.textContent = filtered
      ? `${hits} of ${items.length} doors match`
      : `${items.length} doors`;

    if (hits > shown) {
      more.hidden = false;
      more.textContent = `Show all ${hits}`;
    } else if (open && hits > FIRST_LOOK) {
      more.hidden = false;
      more.textContent = 'Show fewer';
    } else {
      more.hidden = true;
    }
  };

  const paintAll = () => panels.forEach(paint);

  const show = (index, { focus = false } = {}) => {
    tabs.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    });
    panels.forEach((panel, i) => {
      if (i === index) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', '');
      }
    });
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => show(i));
    tab.addEventListener('keydown', (event) => {
      /* Arrow keys move between tabs, which is what a tablist is expected to do
         and is the only way a keyboard user reaches collection six without
         tabbing through 19 door links first. */
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      show((i + step + tabs.length) % tabs.length, { focus: true });
    });
  });

  if (filterBar) {
    filterBar.querySelectorAll('[data-fg-cds-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const key = chip.dataset.fgCdsFilter;
        state[key] = chip.dataset.value;
        filterBar
          .querySelectorAll(`[data-fg-cds-filter="${key}"]`)
          .forEach((sibling) => sibling.setAttribute('aria-pressed', sibling === chip ? 'true' : 'false'));
        // A new filter is a new first look, so an expanded panel folds back.
        expanded.clear();
        paintAll();
      });
    });
    filterBar.removeAttribute('hidden');
  }

  panels.forEach((panel) => {
    const more = panel.querySelector('[data-fg-cds-more]');
    if (!more) return;
    more.addEventListener('click', () => {
      const index = panel.dataset.fgCdsPanel;
      if (expanded.has(index)) expanded.delete(index); else expanded.add(index);
      paint(panel);
    });
  });

  /* Enhance last, so a throw above leaves the honest six-grid version intact. */
  switcher.removeAttribute('hidden');
  root.classList.add('is-enhanced');
  paintAll();
  show(0);
});

/* ------------------------------------------------------------------ *
 * Composite door quiz — one question at a time, then a reveal.
 *
 * Answers advance on click rather than waiting for a submit. The format only
 * works with momentum; a submit button under four questions is a form, not a
 * quiz, and nobody shares a form.
 *
 * Scoring runs on traits computed from real cassette geometry (see
 * `inc/composite-door-data.php`), and ties break on data order and never
 * randomly — the result is shared as `?door=<key>`, and a link that showed the
 * recipient a different door than the sender saw would be worse than no sharing.
 * ------------------------------------------------------------------ */
document.querySelectorAll('[data-fg-door-quiz]').forEach((root) => {
  let doors;
  try { doors = JSON.parse(root.dataset.fgQuizDoors || '[]'); } catch (e) { return; }
  if (!doors.length) return;

  const panel = root.querySelector('[data-fg-quiz-panel]');
  const steps = Array.from(root.querySelectorAll('[data-fg-quiz-step]'));
  const result = root.querySelector('[data-fg-quiz-result]');
  const frame = root.querySelector('[data-fg-quiz-frame]');
  const pips = Array.from(root.querySelectorAll('[data-fg-quiz-pip]'));
  const count = root.querySelector('[data-fg-quiz-count]');
  if (!panel || !result || !frame || !steps.length) return;

  const artBase = root.dataset.fgQuizArt || '';
  const artVer = root.dataset.fgQuizVer || '';
  const quoteTpl = root.dataset.fgQuizQuote || '';
  /* Colour rides on the URL rather than the scoring. `colour=` takes WindowCAD's
     PALETTE key — passing the colour collection's own entry key does nothing at
     all and the door renders white, which is what the first attempt did. */
  const quoteFor = (key, colour) => {
    const url = quoteTpl.replace('__KEY__', encodeURIComponent(key));
    return (colour == null || colour === '') ? url : url + '&colour=' + encodeURIComponent(colour);
  };

  const prefs = {};
  let at = 0;

  /* An exact match scores most, a near one still scores. All-or-nothing on four
     questions leaves most of the range tied on zero, and the answer then falls
     to whatever happens to sit first in the data. */
  const score = (d) => {
    let s = 0;
    if (prefs.m != null) s += d.m === prefs.m ? 3 : 0;
    if (prefs.d != null) s += Math.max(0, 3 - Math.abs(d.d - prefs.d) * 2);
    if (prefs.v != null) s += d.v === prefs.v ? 2 : 0;
    return s;   /* glass is handled by the filter in `finish`, not scored here */
  };

  const reasonFor = (d) => {
    const bits = [];
    if (d.g === 3) bits.push('it puts about as much glass in the door as the style allows');
    else if (d.g === 0) bits.push('it is solid, with no glazing in it at all');
    else if (d.g === 1) bits.push('it lets a little light through without opening the hall up');
    else bits.push('it gives a decent amount of light without turning the door into a window');
    if (d.v) bits.push('and there is a curve in it rather than all straight lines');
    else if (d.d === 2) bits.push('and there is real detail in the face');
    else if (d.d === 0) bits.push('and the face is kept plain');
    return 'Because ' + bits.join(', ') + '.';
  };

  const paint = () => {
    steps.forEach((s, i) => {
      if (i === at) s.removeAttribute('hidden'); else s.setAttribute('hidden', '');
      const back = s.querySelector('[data-fg-quiz-back]');
      if (back) { if (i > 0) back.removeAttribute('hidden'); else back.setAttribute('hidden', ''); }
    });
    pips.forEach((p, i) => p.classList.toggle('is-done', i <= at));
    /* Big numerals rather than a sentence: the counter is set at display
       size in the quiz band, and "Question 1 of 5" at that size is a
       paragraph pretending to be a number. */
    if (count) count.textContent = String(Math.min(at + 1, steps.length)).padStart(2, '0') + ' / ' + String(steps.length).padStart(2, '0');
  };

  const reveal = (door, explain) => {
    root.querySelector('[data-fg-quiz-name]').textContent = door.n;
    root.querySelector('[data-fg-quiz-collection]').textContent = door.c + ' collection';
    const img = root.querySelector('[data-fg-quiz-art-img]');
    img.src = artBase + encodeURIComponent(door.k) + '.svg' + (artVer ? '?v=' + artVer : '');
    img.alt = door.n + ', ' + door.c + ' collection';
    root.querySelector('[data-fg-quiz-why]').textContent = explain ? reasonFor(door) : '';
    root.querySelector('[data-fg-quiz-open]').href = quoteFor(door.k, prefs.c);
    const colourLine = root.querySelector('[data-fg-quiz-colour]');
    if (colourLine) {
      const name = colourNames[String(prefs.c)];
      if (name) { colourLine.textContent = 'Shown in ' + name; colourLine.removeAttribute('hidden'); }
      else colourLine.setAttribute('hidden', '');
    }
    const poa = root.querySelector('[data-fg-quiz-poa]');
    if (poa) { if (door.p) poa.removeAttribute('hidden'); else poa.setAttribute('hidden', ''); }

    frame.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = quoteFor(door.k, prefs.c);
    iframe.title = 'Design and price the ' + door.n + ' online';
    iframe.loading = 'lazy';
    frame.appendChild(iframe);

    steps.forEach((s) => s.setAttribute('hidden', ''));
    result.removeAttribute('hidden');
    root.classList.add('is-revealed');
    pips.forEach((p) => p.classList.add('is-done'));
    if (count) count.textContent = 'Your door';

    try {
      /* Built from the path rather than `location.href`. A URL carrying
         basic-auth credentials — which the test site's do — makes replaceState
         throw, and losing the share link over that is not worth it. */
      const q = '?door=' + encodeURIComponent(door.k) + (prefs.c != null ? '&colour=' + encodeURIComponent(prefs.c) : '');
      window.history.replaceState({}, '', window.location.pathname + q);
    } catch (e) { /* a URL we cannot rewrite is not a reason to lose the result */ }
  };

  /* GLASS IS A FILTER, NOT A SCORE, AND THAT IS THE FIX FOR THE OBVIOUS BUG.
     The first version scored it alongside everything else, so answering "keep
     it solid" could be outvoted by the house, the detail and the curve, and the
     quiz cheerfully returned a door with windows in it. Somebody who says no
     glass means no glass; the other three answers are taste, and taste does not
     get to overrule a requirement. The fallback only fires if a level is empty,
     which it never is — the sweep in the generator asserts all 72 answer
     combinations come back at the requested glass level. */
  const finish = () => {
    let pool = prefs.g == null ? doors : doors.filter((d) => d.g === prefs.g);
    if (!pool.length) pool = doors;
    let best = null, top = -1;
    pool.forEach((d) => { const s = score(d); if (s > top) { top = s; best = d; } });
    if (best) reveal(best, true);
  };

  /* The name for the chip they picked, for the reveal line. */
  const colourNames = {};
  root.querySelectorAll('[data-fg-quiz-q="c"] [data-fg-quiz-answer]').forEach((b) => {
    const strong = b.querySelector('strong');
    if (strong) colourNames[b.dataset.fgQuizAnswer] = strong.textContent.trim();
  });

  steps.forEach((step, index) => {
    const id = step.dataset.fgQuizQ;
    step.querySelectorAll('[data-fg-quiz-answer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.fgQuizAnswer;
        prefs[id] = raw === '' ? null : Number(raw);
        if (index + 1 < steps.length) { at = index + 1; paint(); }
        else finish();
      });
    });
    const back = step.querySelector('[data-fg-quiz-back]');
    if (back) back.addEventListener('click', () => { at = Math.max(0, index - 1); paint(); });
  });

  const resetBtn = root.querySelector('[data-fg-quiz-reset]');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      ['m', 'g', 'd', 'v', 'c'].forEach((k) => { delete prefs[k]; });
      at = 0;
      result.setAttribute('hidden', '');
      root.classList.remove('is-revealed');
      frame.innerHTML = '';
      pips.forEach((p) => p.classList.remove('is-done'));
      paint();
      try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* nothing to undo */ }
    });
  }

  const shareBtn = root.querySelector('[data-fg-quiz-share]');
  if (shareBtn) {
    const label = shareBtn.textContent;
    shareBtn.addEventListener('click', async () => {
      const name = (root.querySelector('[data-fg-quiz-name]') || {}).textContent || 'this door';
      const url = window.location.href;
      try {
        if (navigator.share) { await navigator.share({ title: 'I am a ' + name, url }); return; }
        await navigator.clipboard.writeText(url);
        shareBtn.textContent = 'Link copied';
        window.setTimeout(() => { shareBtn.textContent = label; }, 2400);
      } catch (e) {
        /* A cancelled share sheet or a refused clipboard is not worth shouting
           about; the link is already in the address bar. */
        shareBtn.textContent = 'It is in the address bar';
        window.setTimeout(() => { shareBtn.textContent = label; }, 2800);
      }
    });
  }

  panel.hidden = false;
  paint();

  try {
    const params = new URL(window.location.href).searchParams;
    const shared = params.get('door');
    if (shared) {
      const door = doors.find((d) => d.k === shared);
      const col = params.get('colour');
      if (col) prefs.c = col;
      if (door) reveal(door, false);
    }
  } catch (e) { /* no shared result to restore */ }
});

/* The price-first homepage, "The Showroom" (template-parts/sections/home-next.php,
   /?home=next). Without this the four product tiles are plain links to the
   quote tool on that product; with it the product turns on the stage with its
   price, and the choice is carried into every price button on the page and
   into the footer's phone price bar. Guarded by the page's root element. */
const initHomeNext = (root) => {
  let config;
  try {
    config = JSON.parse(root.dataset.fgHn || '{}');
  } catch (_error) {
    return;
  }
  const P = config.products || {};
  if (!Object.keys(P).length) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const deep = (k) => {
    if (!k || !P[k]) return config.quote;
    if (P[k].url) return P[k].url;
    const url = new URL(config.quote, window.location.href);
    url.searchParams.set('product', P[k].slug);
    return url.toString();
  };

  /* The chosen category goes into every price button and the footer bar. */
  const priceBar = document.querySelector('.fg-price-bar__price');
  const carry = (k) => {
    if (!P[k]) return;
    $$('[data-fg-hn-price]').forEach((link) => { link.href = deep(k); });
    if (priceBar) {
      priceBar.href = deep(k);
      priceBar.textContent = P[k].bar;
    }
  };

  /* Four categories to the kinds in one: the same container turns over and
     the kinds rise in, each a link straight into the quote tool. */
  const lineup = $('[data-fg-hn-lineup]');
  const kinds = $('[data-fg-hn-detail]');
  const ask = $('[data-fg-hn-ask]');
  const asks = config.asks || {};
  let current = null;
  const show = (k) => {
    ask.textContent = asks[k];
    $$('[data-fg-hn-types]').forEach((list) => { list.hidden = list.dataset.fgHnTypes !== k; });
    lineup.hidden = true;
    lineup.classList.remove('is-out');
    kinds.hidden = false;
  };
  const open = (k) => {
    current = k;
    carry(k);
    try { window.localStorage.setItem('fg_hn_pick', k); } catch (_error) { /* storage off */ }
    if (reduce) {
      show(k);
      ask.focus({ preventScroll: true });
      return;
    }
    lineup.classList.remove('is-back');
    lineup.classList.add('is-out');
    window.setTimeout(() => {
      if (current !== k) return;
      show(k);
      ask.focus({ preventScroll: true });
    }, 160);
  };
  const close = () => {
    const was = current;
    current = null;
    kinds.hidden = true;
    lineup.hidden = false;
    if (!reduce) {
      lineup.classList.remove('is-back');
      void lineup.offsetWidth;
      lineup.classList.add('is-back');
    }
    const tile = was && $(`[data-fg-hn-pick="${was}"]`);
    if (tile) tile.focus({ preventScroll: true });
  };
  if (lineup && kinds && ask) {
    $$('[data-fg-hn-pick]').forEach((tile) => tile.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const k = tile.dataset.fgHnPick;
      if (!asks[k]) return;
      event.preventDefault();
      open(k);
    }));
    const back = $('[data-fg-hn-back]');
    if (back) back.addEventListener('click', close);
  }

  /* Every price button: a spinner, then a tick and a pulse, then go. */
  $$('[data-fg-hn-go]').forEach((link) => link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || link.classList.contains('is-loading')) return;
    event.preventDefault();
    link.classList.add('is-loading');
    link.setAttribute('aria-busy', 'true');
    window.setTimeout(() => {
      link.classList.remove('is-loading');
      link.classList.add('is-done');
    }, reduce ? 0 : 650);
    window.setTimeout(() => {
      /* The designer opens over the page, under the header; anything else is
         a plain visit. The button is a button again for when they come back. */
      if (openQuote(link.href, '')) {
        link.classList.remove('is-loading', 'is-done');
        link.removeAttribute('aria-busy');
        return;
      }
      window.location.href = link.href;
    }, reduce ? 50 : 1000);
  }));
  initQuoteOverlay(root, '[data-fg-hn-go]');
  window.addEventListener('pageshow', () => $$('[data-fg-hn-go]').forEach((link) => {
    link.classList.remove('is-loading', 'is-done');
    link.removeAttribute('aria-busy');
  }));

  /* Before and after: a mask wipe, played once when it comes into view; the
     switch takes over after that. */
  const ba = $('[data-fg-hn-ba]');
  const baKnob = $('[data-fg-hn-ba-knob]');
  if (ba) {
    const setBA = (after) => {
      if (ba.classList.contains('is-after') === after) return;
      if (baKnob && !reduce) {
        baKnob.classList.remove('is-moving');
        void baKnob.offsetWidth;
        baKnob.classList.add('is-moving');
      }
      ba.classList.toggle('is-after', after);
      ba.querySelectorAll('[data-fg-hn-ba-v]').forEach((button) => button.setAttribute('aria-pressed', String((button.dataset.fgHnBaV === 'after') === after)));
    };
    let touched = false;
    ba.querySelectorAll('[data-fg-hn-ba-v]').forEach((button) => button.addEventListener('click', () => {
      touched = true;
      setBA(button.dataset.fgHnBaV === 'after');
    }));
    const frame = ba.querySelector('.fg-hn-ba__frame');
    /* Owner, 11/11/2026: "it just flashes to after ... you should scroll
       onto it, it should pause for a bit, and then it should do the
       animation". Two faults made the wipe look like a flash: it could start
       while the frame was still sliding into view, and the after photo is lazy,
       so the wipe could run over a picture that had not arrived and then pop
       in whole. Now the after photo is fetched and decoded as the frame
       approaches, most of the frame has to be on screen and stay there for
       1.2s, and only then does it wipe. Scrolling away first cancels it. */
    if (frame && 'IntersectionObserver' in window) {
      const afterImg = ba.querySelector('.fg-hn-ba__after');
      let ready = null;
      const prepare = () => {
        if (ready) return ready;
        if (afterImg) afterImg.loading = 'eager';
        ready = afterImg && afterImg.decode ? afterImg.decode().catch(() => {}) : Promise.resolve();
        return ready;
      };
      const near = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        prepare();
      }, { rootMargin: '600px 0px' });
      near.observe(frame);
      /* "On screen" is measured below the sticky header (80px off the top),
         and half the frame is enough: a normal scroll overshoots a little,
         and a stricter rule left it never playing. The pause is 1.2s after
         the page stops moving with the frame in view: every scroll restarts
         it, so someone scrolling past never sets it off. */
      let inView = false;
      let timer = 0;
      const play = () => {
        prepare().then(() => {
          if (touched || !inView) return;
          io.disconnect();
          window.removeEventListener('scroll', arm);
          window.requestAnimationFrame(() => setBA(true));
        });
      };
      const arm = () => {
        window.clearTimeout(timer);
        timer = inView ? window.setTimeout(play, reduce ? 0 : 1200) : 0;
      };
      const io = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        inView = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        arm();
      }, { rootMargin: '-80px 0px 0px 0px', threshold: [0, 0.5, 0.75, 1] });
      window.addEventListener('scroll', arm, { passive: true });
      io.observe(frame);
    }
  }

  /* Door colour: a circular mask reveals the new door from the swatch side. */
  const doorFrame = $('[data-fg-hn-door]');
  const swatchName = $('[data-fg-hn-sw-name]');
  const doors = config.doors || [];
  let doorsWarm = false;
  $$('[data-fg-hn-sw]').forEach((button) => {
    const warm = () => {
      if (doorsWarm) return;
      doorsWarm = true;
      doors.forEach((door) => { const image = new Image(); image.sizes = '440px'; image.srcset = door.srcset; image.src = door.src; });
    };
    button.addEventListener('pointerenter', warm, { once: true });
    button.addEventListener('focus', warm, { once: true });
    button.addEventListener('click', () => {
      if (!doorFrame || button.getAttribute('aria-checked') === 'true') return;
      const door = doors[Number(button.dataset.fgHnSw)];
      if (!door) return;
      $$('[data-fg-hn-sw]').forEach((other) => other.setAttribute('aria-checked', String(other === button)));
      if (swatchName) swatchName.textContent = door.name;
      const image = new Image();
      image.sizes = '(max-width: 760px) 92vw, 440px';
      image.srcset = door.srcset;
      image.src = door.src;
      image.alt = `A ${door.name.toLowerCase()} Distinction composite front door`;
      image.width = 800;
      image.height = 1000;
      doorFrame.appendChild(image);
      const done = () => { while (doorFrame.children.length > 1) doorFrame.firstElementChild.remove(); };
      if (reduce) return done();
      const run = () => image.animate([{ clipPath: 'circle(0% at 100% 60%)' }, { clipPath: 'circle(150% at 100% 60%)' }], { duration: 520, easing: 'cubic-bezier(.65,0,.35,1)' }).finished.then(done, done);
      if (image.complete) run();
      else image.addEventListener('load', run, { once: true });
      return undefined;
    });
  });
  const swatches = $('.fg-hn-swatches');
  if (swatches) {
    swatches.addEventListener('keydown', (event) => {
      const list = $$('[data-fg-hn-sw]');
      const i = list.indexOf(document.activeElement);
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (i < 0 || !step) return;
      event.preventDefault();
      const next = list[(i + step + list.length) % list.length];
      next.focus();
      next.click();
    });
  }

  /* A returning visitor's category is already in every price button. QA
     hook: #pick=door opens that category on load. */
  let saved = null;
  try { saved = window.localStorage.getItem('fg_hn_pick'); } catch (_error) { /* storage off */ }
  if (saved && P[saved]) carry(saved);
  const hashPick = window.location.hash.match(/pick=(\w+)/);
  if (hashPick && asks[hashPick[1]] && lineup && kinds && ask) {
    current = hashPick[1];
    carry(current);
    show(current);
  }
};

/* Homepage variant B, "the tool is the homepage" (owner, 13/11/2026). The
   designer is loaded, stamped and counted by the shared embed code above
   (loadQuoteFrame: quote_iframe_loaded); this only switches what it prices.
   A chip is a product choice, not a quote opened, so it is counted as a
   cta_click and never as quote_opened, which on A means "went into the tool".
   Switching reloads the frame, so it forgets a half-built quote: the visitor
   asked for a different product, and that is what they get. */
const initHomeB = () => {
  const root = document.querySelector('[data-fg-hb]');
  if (!root) return;
  const frameWrap = root.querySelector('[data-quote-frame-wrap]');
  const iframe = frameWrap?.querySelector('iframe[data-quote-iframe-src]');
  const picks = [...root.querySelectorAll('[data-fg-hb-pick]')];
  if (!frameWrap || !iframe) return;

  iframe.addEventListener('load', () => {
    if (iframe.getAttribute('src')) frameWrap.classList.add('is-ready');
  });

  /* The pointer goes for good the first time the visitor clicks into the
     designer. A click inside the frame never reaches this page; it shows as
     this window losing focus to the iframe. Touch is caught the same way. */
  const touched = () => {
    window.setTimeout(() => {
      if (document.activeElement === iframe) frameWrap.classList.add('is-touched');
    }, 0);
  };
  window.addEventListener('blur', touched);

  picks.forEach((pick) => pick.addEventListener('click', () => {
    const url = pick.dataset.url || '';
    if (!url || pick.getAttribute('aria-pressed') === 'true') return;
    picks.forEach((other) => other.setAttribute('aria-pressed', String(other === pick)));
    iframe.setAttribute('data-quote-iframe-src', url);
    frameWrap.setAttribute('data-quote-url', url);
    engagedQuoteFrames.delete(frameWrap);
    trackWebsiteEvent('cta_click', {
      cta: `Designer product: ${(pick.querySelector('.fg-hb__name')?.textContent || '').trim()}`.slice(0, 120),
      product_collection: new URL(url).searchParams.get('productCollection') || '',
    });
    if (!iframe.getAttribute('src')) {
      loadQuoteFrame(frameWrap);
      return;
    }
    frameWrap.classList.remove('is-ready');
    iframe.setAttribute('src', windowCadUrlWithReference(url));
  }));

  /* Every other price button on B, and the phone price bar, goes back up to
     the designer rather than opening a second copy of it. */
  const jump = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (window.fensterLenis?.scrollTo) {
      window.fensterLenis.scrollTo(root, { offset: -Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-total-height') || '73') });
    } else {
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  document.querySelectorAll('[data-fg-hb-jump]').forEach((link) => link.addEventListener('click', jump));
  const priceBar = document.querySelector('.fg-price-bar__price');
  if (priceBar) {
    priceBar.href = '#fg-hb-tool';
    priceBar.addEventListener('click', jump);
  }
};

document.querySelectorAll('[data-fg-hn]').forEach(initHomeNext);
initHomeA();
initHomeB();
