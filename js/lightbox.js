/**
 * ANTIADIAZ.COM — SHARED LIGHTBOX & CURSOR TOOLTIP CONTROLLER
 *
 * Supports both multi-slide project cards (Home) and single-artwork
 * collection browsing (Illustration).
 */

import { applyResolvedSrcToImg } from './cmsData.ts';

const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

let initialized = false;
let lightbox = null;
let lightboxFigure = null;
let lightboxImg = null;
let lightboxPrev = null;
let lightboxNext = null;
let lightboxTitle = null;
let lightboxDesc = null;
let lightboxLink = null;
let lightboxClose = null;

let lightboxSheet = null;
let sheetDetails = null;
let sheetTitle = null;
let sheetMediaStack = null;
let sheetDesc = null;
let sheetDateRow = null;
let sheetDate = null;
let sheetRoleRow = null;
let sheetRole = null;
let sheetTechRow = null;
let sheetTechList = null;
let sheetSecondaryLink = null;
let sheetLink = null;
let sheetInfoToggle = null;
let sheetInfoDrawer = null;
let sheetInfoDrawerTitle = null;
let sheetInfoDrawerBody = null;
let sheetInfoClose = null;
let infoDrawerCloseTimer = null;

let lightboxIllus = null;
let illusSketches = null;
let illusKicker = null;
let illusTitle = null;
let illusMedia = null;
let illusSections = null;
let illusDesc = null;
let illusLink = null;
let illusCorner = null;

let cardTooltip = null;

let lastTrigger = null;
let currentMode = 'slides';
let currentSlides = [];
let activeSlideIndex = 0;
let currentCollectionCards = [];
let activeCardIndex = 0;
let fadeTimer = null;
let closeTimer = null;
let protectionRestoreTimer = null;
let slideToken = 0;
let activeCardSlug = '';
let activeCardSpace = '';
let routerNavigation = null;
let routerBound = false;
let illusParallaxItems = [];
let illusParallaxRafId = null;
let illusCornerState = 'hidden';

let hoveredCard = null;
let hoveredOwnerScope = null;
let tipRafId = null;
let tipTargetX = 0;
let tipTargetY = 0;
let tipCurrentX = 0;
let tipCurrentY = 0;
let tipWidth = 0;
let tipHeight = 0;
let lastPointerX = -9999;
let lastPointerY = -9999;

const registeredGroups = [];
const cardEntries = [];

function slugifyCaption(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'y')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getCardSlug(card) {
  if (!card) return '';
  const explicit = (card.getAttribute('data-slug') || '').trim().toLowerCase();
  if (explicit) return explicit;
  return slugifyCaption(card.getAttribute('data-caption') || '');
}

function getCardSpace(card, scopeEl = null) {
  const spaceEl =
    (scopeEl && typeof scopeEl.closest === 'function' ? scopeEl.closest('[data-space]') : null) ||
    (card && typeof card.closest === 'function' ? card.closest('[data-space]') : null);
  return spaceEl ? spaceEl.getAttribute('data-space') || 'home' : 'home';
}

function buildProjectUrl(space, slug = '') {
  const hash = slug ? `#${slug}` : '';
  if (routerNavigation && typeof routerNavigation.buildSpaceUrl === 'function') {
    return routerNavigation.buildSpaceUrl(space, hash);
  }
  const cleaned = window.location.pathname
    .replace(/\/(writing|illustration)(?:\.html)?\/?$/i, '/')
    .replace(/\/index\.html$/i, '/');
  const basePath = cleaned.endsWith('/') ? cleaned : `${cleaned}/`;
  if (space === 'writing' || space === 'illustration') {
    return `${basePath}${space}${hash}`;
  }
  return `${basePath}${hash}`;
}

function syncUrlForCard(card, scopeEl = null, { updateUrl = true, replace = false } = {}) {
  const slug = getCardSlug(card);
  const space = getCardSpace(card, scopeEl);
  const title = (card.getAttribute('data-caption') || '').trim();

  activeCardSlug = slug;
  activeCardSpace = space;

  if (title) {
    document.title = `${title} — Antía Díaz`;
  }

  if (updateUrl && slug) {
    const nextUrl = buildProjectUrl(space, slug);
    const currentUrl = `${window.location.pathname}${window.location.hash}`;
    if (currentUrl !== nextUrl) {
      if (replace) {
        history.replaceState({ projectSlug: slug, space }, '', nextUrl);
      } else {
        history.pushState({ projectSlug: slug, space }, '', nextUrl);
      }
    }
  }
}

function restoreUrlAndTitle({ updateUrl = true } = {}) {
  const space =
    activeCardSpace ||
    (routerNavigation && typeof routerNavigation.getActiveSpace === 'function'
      ? routerNavigation.getActiveSpace()
      : 'home');

  if (routerNavigation && typeof routerNavigation.getSpaceTitle === 'function') {
    document.title = routerNavigation.getSpaceTitle(space);
  }

  if (updateUrl && activeCardSlug) {
    const baseUrl = buildProjectUrl(space, '');
    const currentUrl = `${window.location.pathname}${window.location.hash}`;
    if (currentUrl !== baseUrl) {
      history.pushState(null, '', baseUrl);
    }
  }

  activeCardSlug = '';
  activeCardSpace = '';
}

function ensureDOMRefs() {
  if (lightbox) return;
  lightbox = document.getElementById('hero-lightbox');
  lightboxFigure = document.getElementById('hero-lightbox-figure');
  lightboxImg = document.getElementById('hero-lightbox-img');
  lightboxPrev = document.getElementById('hero-lightbox-prev');
  lightboxNext = document.getElementById('hero-lightbox-next');
  lightboxTitle = document.getElementById('hero-lightbox-title');
  lightboxDesc = document.getElementById('hero-lightbox-desc');
  lightboxLink = document.getElementById('hero-lightbox-link');
  lightboxClose = document.getElementById('hero-lightbox-close');

  lightboxSheet = document.getElementById('hero-lightbox-sheet');
  sheetDetails = lightboxSheet ? lightboxSheet.querySelector('.hero-lightbox__details') : null;
  sheetTitle = document.getElementById('hero-lightbox-sheet-title');
  sheetMediaStack = document.getElementById('hero-lightbox-media-stack');
  sheetDesc = document.getElementById('hero-lightbox-sheet-desc');
  sheetDateRow = document.getElementById('hero-lightbox-date-row');
  sheetDate = document.getElementById('hero-lightbox-sheet-date');
  sheetRoleRow = document.getElementById('hero-lightbox-role-row');
  sheetRole = document.getElementById('hero-lightbox-sheet-role');
  sheetTechRow = document.getElementById('hero-lightbox-tech-row');
  sheetTechList = document.getElementById('hero-lightbox-sheet-tech');
  sheetSecondaryLink = document.getElementById('hero-lightbox-sheet-secondary-link');
  sheetLink = document.getElementById('hero-lightbox-sheet-link');
  sheetInfoToggle = document.getElementById('hero-lightbox-info-toggle');
  sheetInfoDrawer = document.getElementById('hero-lightbox-info-drawer');
  sheetInfoDrawerTitle = document.getElementById('hero-lightbox-info-drawer-title');
  sheetInfoDrawerBody = document.getElementById('hero-lightbox-info-drawer-body');
  sheetInfoClose = document.getElementById('hero-lightbox-info-close');

  lightboxIllus = document.getElementById('hero-lightbox-illus');
  illusSketches = document.getElementById('hero-lightbox-illus-sketches');
  illusKicker = document.getElementById('hero-lightbox-illus-kicker');
  illusTitle = document.getElementById('hero-lightbox-illus-title');
  illusMedia = document.getElementById('hero-lightbox-illus-media');
  illusSections = document.getElementById('hero-lightbox-illus-sections');
  illusDesc = document.getElementById('hero-lightbox-illus-desc');
  illusLink = document.getElementById('hero-lightbox-illus-link');
  illusCorner = document.getElementById('hero-lightbox-illus-corner');

  cardTooltip = document.getElementById('hero-card-tooltip');
}

export function isLightboxOpen() {
  ensureDOMRefs();
  return Boolean(lightbox && !lightbox.hidden);
}

export function hideCardTooltip() {
  hoveredCard = null;
  hoveredOwnerScope = null;
  if (tipRafId !== null) {
    cancelAnimationFrame(tipRafId);
    tipRafId = null;
  }
  if (cardTooltip) {
    cardTooltip.classList.remove('is-visible');
  }
}

function getClampedTipPosition(clientX, clientY) {
  const margin = 12;
  let x = clientX + 18;
  let y = clientY + 20;

  if (x + tipWidth > window.innerWidth - margin) {
    x = Math.max(margin, clientX - tipWidth - 10);
  }
  if (y + tipHeight > window.innerHeight - margin) {
    y = Math.max(margin, clientY - tipHeight - 10);
  }
  return { x, y };
}

function renderTooltip() {
  tipRafId = null;
  if (!hoveredCard || !cardTooltip) return;

  const dx = tipTargetX - tipCurrentX;
  const dy = tipTargetY - tipCurrentY;

  if (reducedMotionQuery.matches || (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25)) {
    tipCurrentX = tipTargetX;
    tipCurrentY = tipTargetY;
    cardTooltip.style.transform = `translate3d(${tipCurrentX.toFixed(1)}px, ${tipCurrentY.toFixed(1)}px, 0)`;
    return;
  }

  tipCurrentX += dx * 0.34;
  tipCurrentY += dy * 0.34;
  cardTooltip.style.transform = `translate3d(${tipCurrentX.toFixed(1)}px, ${tipCurrentY.toFixed(1)}px, 0)`;
  tipRafId = requestAnimationFrame(renderTooltip);
}

function showCardTooltip(card, scopeEl, clientX, clientY) {
  ensureDOMRefs();
  if (!cardTooltip) return;

  if (
    !hoverQuery.matches ||
    isLightboxOpen() ||
    document.body.classList.contains('is-cms-editing') ||
    card.classList.contains('is-hidden') ||
    card.classList.contains('is-leaving')
  ) {
    hideCardTooltip();
    return;
  }

  const caption = (card.getAttribute('data-caption') || '').trim();
  if (!caption) {
    hideCardTooltip();
    return;
  }

  if (hoveredCard !== card) {
    cardTooltip.textContent = caption;
    tipWidth = cardTooltip.offsetWidth;
    tipHeight = cardTooltip.offsetHeight;
    hoveredCard = card;
    hoveredOwnerScope = scopeEl || null;

    const pos = getClampedTipPosition(clientX, clientY);
    tipCurrentX = pos.x;
    tipCurrentY = pos.y;
    tipTargetX = pos.x;
    tipTargetY = pos.y;
    cardTooltip.style.transform = `translate3d(${tipCurrentX.toFixed(1)}px, ${tipCurrentY.toFixed(1)}px, 0)`;
    cardTooltip.classList.add('is-visible');
    return;
  }

  const pos = getClampedTipPosition(clientX, clientY);
  tipTargetX = pos.x;
  tipTargetY = pos.y;
  if (tipRafId === null) {
    tipRafId = requestAnimationFrame(renderTooltip);
  }
}

function getCardSlides(card) {
  const img = card.querySelector('img');
  if (!img) return [];

  const rawGallery = card.getAttribute('data-gallery');
  if (rawGallery) {
    try {
      const parsed = JSON.parse(rawGallery);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to card's primary image
    }
  }
  return [{ src: img.currentSrc || img.src, label: card.getAttribute('data-caption') || 'Artwork' }];
}

function getCardTech(card) {
  const rawTech = card.getAttribute('data-tech');
  if (!rawTech) return [];
  try {
    const parsed = JSON.parse(rawTech);
    if (Array.isArray(parsed)) {
      return parsed.filter((item) => item && (item.name || typeof item === 'string'));
    }
  } catch {
    // Fallback to comma-separated tech list if plain text is ever provided
    return rawTech
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name, detail: '' }));
  }
  return [];
}

function applyLightboxMeta(card) {
  const title = card.getAttribute('data-caption') || '';
  if (lightboxTitle) {
    lightboxTitle.textContent = title;
  }
  if (lightboxDesc) {
    const desc = card.getAttribute('data-desc') || '';
    lightboxDesc.textContent = desc;
    lightboxDesc.hidden = !desc;
  }
  if (lightboxLink) {
    const url = card.getAttribute('data-url') || '';
    const urlLabel = card.getAttribute('data-url-label') || 'Visit website';
    const labelEl = lightboxLink.querySelector('span');
    if (labelEl) {
      labelEl.textContent = urlLabel;
    }
    if (url) {
      lightboxLink.href = url;
      lightboxLink.hidden = false;
    } else {
      lightboxLink.removeAttribute('href');
      lightboxLink.hidden = true;
    }
  }
}

function renderEditorialTitle(targetEl, rawTitle) {
  if (!targetEl) return;
  targetEl.textContent = '';
  const words = rawTitle.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  if (words.length === 1) {
    const serifSpan = document.createElement('span');
    serifSpan.className = 'hero-lightbox__sheet-title-serif';
    serifSpan.textContent = words[0].toLowerCase();
    targetEl.appendChild(serifSpan);
    return;
  }

  const splitIndex = words.length >= 3 && words[0].toLowerCase() === 'studio' ? 1 : words.length - 1;
  const sansText = words.slice(0, splitIndex).join(' ').toLowerCase();
  const serifText = words.slice(splitIndex).join(' ').toLowerCase();

  const sansSpan = document.createElement('span');
  sansSpan.className = 'hero-lightbox__sheet-title-sans';
  sansSpan.textContent = sansText;
  targetEl.appendChild(sansSpan);

  const serifSpan = document.createElement('span');
  serifSpan.className = 'hero-lightbox__sheet-title-serif';
  serifSpan.textContent = serifText;
  targetEl.appendChild(serifSpan);
}

function getCardSketches(card) {
  const rawSketches = card.getAttribute('data-sketches');
  if (!rawSketches) return [];
  try {
    const parsed = JSON.parse(rawSketches);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => {
          if (typeof item === 'string') {
            return { src: item, pos: 'right-bleed' };
          }
          if (item && item.src) {
            return {
              src: item.src,
              pos: item.pos || 'right-bleed',
              variant: item.variant || '',
              opacity: item.opacity,
            };
          }
          return null;
        })
        .filter(Boolean);
    }
  } catch {
    return [];
  }
  return [];
}

function populateProjectSheet(card, slides) {
  if (!lightboxSheet) return;

  const title = card.getAttribute('data-caption') || '';
  const desc = card.getAttribute('data-desc') || '';
  const date = card.getAttribute('data-date') || '';
  const role = card.getAttribute('data-role') || '';
  const url = card.getAttribute('data-url') || '';
  const techItems = getCardTech(card);

  renderEditorialTitle(sheetTitle, title);

  if (sheetDesc) {
    sheetDesc.textContent = desc;
    sheetDesc.hidden = !desc;
  }

  if (sheetDateRow && sheetDate) {
    sheetDate.textContent = date;
    sheetDateRow.hidden = !date;
  }

  if (sheetRoleRow && sheetRole) {
    sheetRole.textContent = role;
    sheetRoleRow.hidden = !role;
  }

  if (sheetTechRow && sheetTechList) {
    sheetTechList.textContent = '';
    techItems.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'hero-lightbox__tech-item';

      const nameEl = document.createElement('span');
      nameEl.className = 'hero-lightbox__tech-name';
      nameEl.textContent = typeof item === 'string' ? item : item.name || '';
      li.appendChild(nameEl);

      if (typeof item === 'object' && item.detail) {
        const detailEl = document.createElement('span');
        detailEl.className = 'hero-lightbox__tech-detail';
        detailEl.textContent = item.detail;
        li.appendChild(detailEl);
      }

      sheetTechList.appendChild(li);
    });
    sheetTechRow.hidden = techItems.length === 0;
  }

  if (sheetSecondaryLink) {
    const secondaryUrl = card.getAttribute('data-secondary-url') || '';
    const secondaryLabel = card.getAttribute('data-secondary-url-label') || 'Open prototype';
    const labelEl = sheetSecondaryLink.querySelector('span');
    if (labelEl) {
      labelEl.textContent = secondaryLabel;
    }
    if (secondaryUrl) {
      sheetSecondaryLink.href = secondaryUrl;
      sheetSecondaryLink.hidden = false;
    } else {
      sheetSecondaryLink.removeAttribute('href');
      sheetSecondaryLink.hidden = true;
    }
  }

  if (sheetLink) {
    const urlLabel = card.getAttribute('data-url-label') || 'Visit live website';
    const labelEl = sheetLink.querySelector('span');
    if (labelEl) {
      labelEl.textContent = urlLabel;
    }
    if (url) {
      sheetLink.href = url;
      sheetLink.hidden = false;
    } else {
      sheetLink.removeAttribute('href');
      sheetLink.hidden = true;
    }
  }

  if (sheetMediaStack) {
    sheetMediaStack.textContent = '';
    let mobileGroup = null;

    slides.forEach((slide, index) => {
      const figure = document.createElement('figure');
      figure.className = slide.mobile
        ? 'hero-lightbox__shot hero-lightbox__shot--mobile'
        : 'hero-lightbox__shot';

      const img = document.createElement('img');
      img.className = 'hero-lightbox__shot-img';
      applyResolvedSrcToImg(img, slide.src);
      img.alt =
        slide.label && slide.label !== title
          ? `${title} — ${slide.label}`
          : `${title} (${index + 1})`;
      img.loading = index === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('load', syncSheetInfoToggleVisibility, { once: true });
      img.addEventListener('error', syncSheetInfoToggleVisibility, { once: true });
      figure.appendChild(img);

      if (slide.label) {
        const caption = document.createElement('figcaption');
        caption.className = 'hero-lightbox__shot-caption';
        const indexText = String(index + 1).padStart(2, '0');
        caption.textContent = `${indexText} / ${slide.label}`;
        figure.appendChild(caption);
      }

      if (slide.mobile) {
        if (!mobileGroup) {
          mobileGroup = document.createElement('div');
          mobileGroup.className = 'hero-lightbox__shot-row--mobile';
          sheetMediaStack.appendChild(mobileGroup);
        }
        mobileGroup.appendChild(figure);
      } else {
        mobileGroup = null;
        sheetMediaStack.appendChild(figure);
      }
    });
  }

  syncProjectInfoDrawerContent(title);
  syncSheetInfoToggleVisibility();

  document.dispatchEvent(
    new CustomEvent('lightbox:sheetpopulated', {
      detail: { card, slides, lightboxSheet },
    })
  );
}

function stripIdsRecursive(node) {
  if (!(node instanceof Element)) return;
  if (node.hasAttribute('id')) {
    node.removeAttribute('id');
  }
  Array.from(node.children).forEach((child) => stripIdsRecursive(child));
}

function syncProjectInfoDrawerContent(title = '') {
  if (!sheetInfoDrawerBody || !sheetDetails) return;
  if (sheetInfoDrawerTitle) {
    renderEditorialTitle(sheetInfoDrawerTitle, title);
  }
  sheetInfoDrawerBody.textContent = '';
  Array.from(sheetDetails.children).forEach((child) => {
    const clone = child.cloneNode(true);
    stripIdsRecursive(clone);
    sheetInfoDrawerBody.appendChild(clone);
  });
}

function isInfoDrawerOpen() {
  return Boolean(sheetInfoDrawer && !sheetInfoDrawer.hidden);
}

function syncSheetInfoToggleVisibility() {
  if (!sheetInfoToggle) return;

  const isMobileSheet =
    Boolean(lightbox && !lightbox.hidden) &&
    currentMode === 'slides' &&
    window.innerWidth <= 900 &&
    !document.body.classList.contains('is-cms-editing');

  if (!isMobileSheet) {
    sheetInfoToggle.hidden = true;
    sheetInfoToggle.classList.remove('is-hidden-by-scroll');
    if (isInfoDrawerOpen() && window.innerWidth > 900) {
      closeInfoDrawer({ immediate: true, restoreFocus: false });
    }
    return;
  }

  sheetInfoToggle.hidden = false;

  if (isInfoDrawerOpen()) {
    sheetInfoToggle.classList.add('is-hidden-by-scroll');
    return;
  }

  if (!sheetDetails || !lightbox) {
    sheetInfoToggle.classList.add('is-hidden-by-scroll');
    return;
  }

  const vh = lightbox.clientHeight || window.innerHeight || 0;
  const detailsRect = sheetDetails.getBoundingClientRect();
  const maxScroll = Math.max(0, lightbox.scrollHeight - vh);
  const atVeryBottom = maxScroll > 0 && lightbox.scrollTop >= maxScroll - 28;
  const detailsInView = detailsRect.top <= vh - 110;

  sheetInfoToggle.classList.toggle('is-hidden-by-scroll', detailsInView || atVeryBottom);
}

function openInfoDrawer() {
  ensureDOMRefs();
  if (!sheetInfoDrawer || !lightbox || lightbox.hidden || currentMode !== 'slides') return;
  if (infoDrawerCloseTimer !== null) {
    window.clearTimeout(infoDrawerCloseTimer);
    infoDrawerCloseTimer = null;
  }
  sheetInfoDrawer.hidden = false;
  if (sheetInfoDrawerBody) {
    sheetInfoDrawerBody.scrollTop = 0;
  }
  if (sheetInfoToggle) {
    sheetInfoToggle.setAttribute('aria-expanded', 'true');
  }
  syncSheetInfoToggleVisibility();
  requestAnimationFrame(() => {
    if (sheetInfoDrawer) {
      sheetInfoDrawer.classList.add('is-open');
    }
  });
  if (sheetInfoClose) {
    sheetInfoClose.focus({ preventScroll: true });
  }
}

function closeInfoDrawer({ immediate = false, restoreFocus = true } = {}) {
  if (!sheetInfoDrawer) return;
  if (infoDrawerCloseTimer !== null) {
    window.clearTimeout(infoDrawerCloseTimer);
    infoDrawerCloseTimer = null;
  }
  sheetInfoDrawer.classList.remove('is-open');
  if (sheetInfoToggle) {
    sheetInfoToggle.setAttribute('aria-expanded', 'false');
  }

  const finishClose = () => {
    if (!sheetInfoDrawer) return;
    sheetInfoDrawer.hidden = true;
    syncSheetInfoToggleVisibility();
    if (
      restoreFocus &&
      sheetInfoToggle &&
      !sheetInfoToggle.hidden &&
      !sheetInfoToggle.classList.contains('is-hidden-by-scroll')
    ) {
      sheetInfoToggle.focus({ preventScroll: true });
    }
  };

  if (immediate || reducedMotionQuery.matches) {
    finishClose();
  } else {
    infoDrawerCloseTimer = window.setTimeout(() => {
      infoDrawerCloseTimer = null;
      finishClose();
    }, 240);
  }
}

function resetIllusBackdropParallax() {
  if (illusParallaxRafId !== null) {
    cancelAnimationFrame(illusParallaxRafId);
    illusParallaxRafId = null;
  }
  illusParallaxItems = [];
}

function computeIllusParallaxTargets() {
  if (!isIllustrationSheetOpen() || illusParallaxItems.length === 0) {
    return false;
  }

  if (reducedMotionQuery.matches) {
    illusParallaxItems.forEach((item) => {
      item.targetY = 0;
      item.currentY = 0;
      item.el.style.setProperty('--illus-bg-parallax-y', '0px');
    });
    return false;
  }

  const scrollTop = Math.max(0, lightbox.scrollTop);
  const vh = lightbox.clientHeight || window.innerHeight || 900;
  const enterEdge = vh * 0.92;

  illusParallaxItems.forEach((item) => {
    if (item.anchor === 'enter') {
      const rect = item.figure.getBoundingClientRect();
      const entered = Math.max(0, enterEdge - rect.top);
      item.targetY = entered * item.speed;
    } else {
      item.targetY = scrollTop * item.speed;
    }
  });

  return true;
}

function tickIllusParallax() {
  illusParallaxRafId = null;
  if (!isIllustrationSheetOpen() || illusParallaxItems.length === 0) return;

  let needsAnotherFrame = false;
  illusParallaxItems.forEach((item) => {
    const delta = item.targetY - item.currentY;
    if (Math.abs(delta) < 0.08) {
      item.currentY = item.targetY;
    } else {
      item.currentY += delta * 0.16;
      needsAnotherFrame = true;
    }
    item.el.style.setProperty('--illus-bg-parallax-y', `${item.currentY.toFixed(2)}px`);
  });

  if (needsAnotherFrame) {
    illusParallaxRafId = requestAnimationFrame(tickIllusParallax);
  }
}

function scheduleIllusBackdropParallax(immediate = false) {
  if (!computeIllusParallaxTargets()) return;

  if (immediate) {
    if (illusParallaxRafId !== null) {
      cancelAnimationFrame(illusParallaxRafId);
      illusParallaxRafId = null;
    }
    illusParallaxItems.forEach((item) => {
      item.currentY = item.targetY;
      item.el.style.setProperty('--illus-bg-parallax-y', `${item.currentY.toFixed(2)}px`);
    });
    return;
  }

  if (illusParallaxRafId === null) {
    illusParallaxRafId = requestAnimationFrame(tickIllusParallax);
  }
}

function setIllusCornerState(nextState) {
  if (!illusCorner) return;
  if (nextState === illusCornerState) return;

  if (nextState === 'visible') {
    illusCornerState = 'visible';
    illusCorner.classList.remove('is-leaving');
    illusCorner.classList.add('is-visible');
    return;
  }

  if (nextState === 'leaving') {
    if (illusCornerState === 'hidden') return;
    illusCornerState = 'leaving';
    illusCorner.classList.remove('is-visible');
    illusCorner.classList.add('is-leaving');
    return;
  }

  illusCornerState = 'hidden';
  illusCorner.classList.remove('is-visible', 'is-leaving');
}

function syncIllusCornerScrollState() {
  if (!lightbox || !illusCorner || illusCorner.hidden || !isIllustrationSheetOpen()) {
    return;
  }
  const totalHeight = lightbox.scrollHeight || 0;
  const viewportHeight = lightbox.clientHeight || window.innerHeight || 0;
  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  if (totalHeight <= 0 || maxScroll <= 0) {
    setIllusCornerState('hidden');
    return;
  }
  const showThreshold = Math.min(totalHeight * 0.35, maxScroll * 0.85);
  const hideThreshold = Math.max(0, showThreshold - 64);

  if (illusCornerState !== 'visible' && lightbox.scrollTop >= showThreshold) {
    setIllusCornerState('visible');
  } else if (illusCornerState === 'visible' && lightbox.scrollTop < hideThreshold) {
    setIllusCornerState('leaving');
  }
}

function populateIllustrationSheet(card, slides) {
  if (!lightboxIllus) return;

  resetIllusBackdropParallax();
  const title = card.getAttribute('data-caption') || '';
  const kicker = card.getAttribute('data-kicker') || '';
  const desc = card.getAttribute('data-desc') || '';
  const url = card.getAttribute('data-url') || '';
  const hasCornerGraphic = Boolean(card.getAttribute('data-corner-graphic'));
  const sketches = getCardSketches(card);

  if (illusKicker) {
    illusKicker.textContent = kicker;
    illusKicker.hidden = !kicker;
  }

  renderEditorialTitle(illusTitle, title);

  let seed = 0;
  for (let i = 0; i < title.length; i += 1) {
    seed = (seed * 31 + title.charCodeAt(i)) % 997;
  }

  function renderParagraphsInto(targetEl, rawText) {
    if (!targetEl) return 0;
    targetEl.textContent = '';
    const paragraphs = String(rawText || '')
      .split(/\r?\n\s*\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean);
    paragraphs.forEach((text) => {
      const p = document.createElement('p');
      p.textContent = text;
      targetEl.appendChild(p);
    });
    return paragraphs.length;
  }

  function renderCollageInto(container, pieceSlides, sectionOffset = 0) {
    if (!container) return;
    container.textContent = '';
    const isSingle = pieceSlides.length <= 1;
    container.classList.toggle('hero-lightbox__illus-collage--single', isSingle);

    const singleVariants = [
      { w: '56%', mt: '12px', ml: '0%', mr: '0%', z: 2 },
      { w: '54%', mt: '16px', ml: '36%', mr: '10%', z: 2 },
      { w: '58%', mt: '8px', ml: '42%', mr: '0%', z: 2 },
      { w: '56%', mt: '14px', ml: '9%', mr: '35%', z: 2 },
    ];

    const multiVariantSets = [
      [
        { w: '42%', mt: '16px', ml: '0%', mr: '0%', z: 1 },
        { w: '44%', mt: '62px', ml: '9%', mr: '5%', z: 2 },
        { w: '50%', mt: '24px', ml: '25%', mr: '25%', z: 3 },
        { w: '45%', mt: '20px', ml: '6%', mr: '0%', z: 2 },
        { w: '42%', mt: '-8px', ml: '7%', mr: '0%', z: 3 },
      ],
      [
        { w: '40%', mt: '58px', ml: '6%', mr: '0%', z: 1 },
        { w: '46%', mt: '0px', ml: '8%', mr: '0%', z: 2 },
        { w: '52%', mt: '24px', ml: '0%', mr: '48%', z: 3 },
        { w: '44%', mt: '18px', ml: '10%', mr: '0%', z: 2 },
        { w: '46%', mt: '4px', ml: '0%', mr: '0%', z: 3 },
      ],
      [
        { w: '44%', mt: '0px', ml: '0%', mr: '0%', z: 1 },
        { w: '41%', mt: '68px', ml: '15%', mr: '0%', z: 2 },
        { w: '48%', mt: '28px', ml: '18%', mr: '34%', z: 3 },
        { w: '46%', mt: '16px', ml: '0%', mr: '8%', z: 2 },
        { w: '43%', mt: '48px', ml: '3%', mr: '0%', z: 3 },
      ],
    ];

    const presets = isSingle
      ? singleVariants
      : multiVariantSets[(seed + sectionOffset) % multiVariantSets.length];

    const buildPieceFigure = (slide, index) => {
      const preset = isSingle
        ? singleVariants[(seed + sectionOffset) % singleVariants.length]
        : presets[index % presets.length];
      const figure = document.createElement('figure');
      const classes = ['hero-lightbox__illus-piece'];
      if (slide.hero) classes.push('hero-lightbox__illus-piece--hero');
      if (slide.center) classes.push('hero-lightbox__illus-piece--center');
      if (slide.left) classes.push('hero-lightbox__illus-piece--left');
      if (slide.solo) classes.push('hero-lightbox__illus-piece--solo');
      if (slide.backdrop && slide.backdrop.src) {
        classes.push('hero-lightbox__illus-piece--has-backdrop');
        if (slide.backdrop.edge) {
          classes.push(
            slide.row
              ? 'hero-lightbox__illus-piece--row-edge-bg'
              : 'hero-lightbox__illus-piece--stage'
          );
        }
      }
      figure.className = classes.join(' ');
      figure.style.setProperty('--illus-w', slide.w || preset.w);
      if (slide.mw) {
        figure.style.setProperty('--illus-mw', slide.mw);
      }
      figure.style.setProperty('--illus-mt', slide.mt || preset.mt);
      if (slide.mb) {
        figure.style.setProperty('--illus-mb', slide.mb);
      }
      if (slide.mmb) {
        figure.style.setProperty('--illus-mmb', slide.mmb);
      }
      figure.style.setProperty('--illus-ml', slide.ml || preset.ml);
      figure.style.setProperty('--illus-mr', slide.mr || preset.mr);
      figure.style.setProperty('--illus-z', String(slide.z ?? preset.z));

      if (slide.backdrop && slide.backdrop.src) {
        const bgImg = document.createElement('img');
        bgImg.className = slide.backdrop.edge
          ? `hero-lightbox__illus-piece-bg hero-lightbox__illus-piece-bg--${slide.backdrop.edge}`
          : 'hero-lightbox__illus-piece-bg';
        bgImg.src = slide.backdrop.src;
        bgImg.alt = '';
        bgImg.setAttribute('aria-hidden', 'true');
        bgImg.draggable = false;
        bgImg.loading = sectionOffset === 0 && index === 0 ? 'eager' : 'lazy';
        bgImg.decoding = 'async';
        bgImg.referrerPolicy = 'no-referrer';
        if (slide.backdrop.w) {
          figure.style.setProperty('--illus-bg-w', slide.backdrop.w);
        }
        if (slide.backdrop.mw) {
          figure.style.setProperty('--illus-bg-mw', slide.backdrop.mw);
        }
        if (slide.backdrop.top) {
          figure.style.setProperty('--illus-bg-top', slide.backdrop.top);
        }
        if (slide.backdrop.mtop) {
          figure.style.setProperty('--illus-bg-mtop', slide.backdrop.mtop);
        }
        if (slide.backdrop.left) {
          figure.style.setProperty('--illus-bg-left', slide.backdrop.left);
        }
        if (slide.backdrop.mleft) {
          figure.style.setProperty('--illus-bg-mleft', slide.backdrop.mleft);
        }
        if (slide.backdrop.right) {
          figure.style.setProperty('--illus-bg-right', slide.backdrop.right);
        }
        if (slide.backdrop.mright) {
          figure.style.setProperty('--illus-bg-mright', slide.backdrop.mright);
        }
        if (slide.backdrop.opacity !== undefined && slide.backdrop.opacity !== null) {
          figure.style.setProperty('--illus-bg-op', String(slide.backdrop.opacity));
        }
        if (slide.backdrop.parallax) {
          const pCfg =
            typeof slide.backdrop.parallax === 'object'
              ? slide.backdrop.parallax
              : { speed: Number(slide.backdrop.parallax) || 0.34, anchor: 'top' };
          const speed = Number(pCfg.speed) || 0.34;
          const anchor = pCfg.anchor === 'enter' ? 'enter' : 'top';
          bgImg.setAttribute('data-parallax', String(speed));
          illusParallaxItems.push({
            el: bgImg,
            figure,
            speed,
            anchor,
            currentY: 0,
            targetY: 0,
          });
        }
        figure.appendChild(bgImg);
      }

      const img = document.createElement('img');
      if (slide.cutout) {
        img.className = 'hero-lightbox__illus-img hero-lightbox__illus-img--cutout';
      } else if (slide.flat) {
        img.className = 'hero-lightbox__illus-img hero-lightbox__illus-img--flat';
      } else {
        img.className = 'hero-lightbox__illus-img';
      }
      img.src = slide.src;
      if (slide.wPx && slide.hPx) {
        img.width = Number(slide.wPx);
        img.height = Number(slide.hPx);
      }
      img.alt =
        slide.alt ||
        (slide.label && slide.label !== title
          ? `${title} — ${slide.label}`
          : `${title}${pieceSlides.length > 1 ? ` (${index + 1})` : ''}`);
      img.draggable = false;
      img.loading = hasCornerGraphic || (sectionOffset === 0 && index === 0) ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      figure.appendChild(img);

      if (slide.brandMark && slide.brandMark.src) {
        const brandImg = document.createElement('img');
        brandImg.className = 'hero-lightbox__illus-piece-logo';
        brandImg.src = slide.brandMark.src;
        brandImg.alt = slide.brandMark.alt || '';
        brandImg.draggable = false;
        brandImg.loading = sectionOffset === 0 && index === 0 ? 'eager' : 'lazy';
        brandImg.decoding = 'async';
        brandImg.referrerPolicy = 'no-referrer';
        if (slide.brandMark.w) {
          brandImg.style.setProperty('--illus-logo-w', slide.brandMark.w);
        }
        if (slide.brandMark.mt) {
          brandImg.style.setProperty('--illus-logo-mt', slide.brandMark.mt);
        }
        if (slide.brandMark.offsetX) {
          brandImg.style.setProperty('--illus-logo-ox', slide.brandMark.offsetX);
        }
        figure.appendChild(brandImg);
      }

      if (slide.link && slide.link.url) {
        const cta = document.createElement('a');
        cta.className = 'hero-lightbox__illus-piece-cta';
        cta.href = slide.link.url;
        cta.target = '_blank';
        cta.rel = 'noopener noreferrer';

        const labelSpan = document.createElement('span');
        labelSpan.textContent = slide.link.label || 'View project';
        cta.appendChild(labelSpan);

        const svgNS = 'http://www.w3.org/2000/svg';
        const arrowSvg = document.createElementNS(svgNS, 'svg');
        arrowSvg.setAttribute('class', 'hero-lightbox__link-arrow');
        arrowSvg.setAttribute('width', '13');
        arrowSvg.setAttribute('height', '13');
        arrowSvg.setAttribute('viewBox', '0 0 16 16');
        arrowSvg.setAttribute('fill', 'none');
        arrowSvg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M4.5 11.5L11.5 4.5M11.5 4.5H5.5M11.5 4.5V10.5');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.5');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        arrowSvg.appendChild(path);
        cta.appendChild(arrowSvg);

        figure.appendChild(cta);
      }

      return figure;
    };

    let activeRowKey = null;
    let activeRowEl = null;

    pieceSlides.forEach((slide, index) => {
      if (slide && slide.text && !slide.src) {
        activeRowKey = null;
        activeRowEl = null;
        const copyWrap = document.createElement('div');
        copyWrap.className = 'hero-lightbox__illus-section-copy hero-lightbox__illus-collage-copy';
        if (slide.mt) {
          copyWrap.style.setProperty('--illus-copy-mt', slide.mt);
        }
        if (slide.mb) {
          copyWrap.style.setProperty('--illus-copy-mb', slide.mb);
        }
        const descEl = document.createElement('div');
        descEl.className = 'hero-lightbox__illus-desc';
        if (renderParagraphsInto(descEl, slide.text) > 0) {
          copyWrap.appendChild(descEl);
          container.appendChild(copyWrap);
        }
        return;
      }

      const figure = buildPieceFigure(slide, index);
      if (slide.row) {
        if (activeRowKey !== slide.row || !activeRowEl) {
          activeRowEl = document.createElement('div');
          activeRowEl.className = 'hero-lightbox__illus-row';
          container.appendChild(activeRowEl);
          activeRowKey = slide.row;
        }
        if (slide.rowEdge) {
          activeRowEl.classList.add('hero-lightbox__illus-row--edge');
        }
        if (slide.rowMobileStack) {
          activeRowEl.classList.add('hero-lightbox__illus-row--mobile-stack');
        }
        if (slide.rowMt) {
          activeRowEl.style.setProperty('--illus-row-mt', slide.rowMt);
        }
        if (slide.rowMb) {
          activeRowEl.style.setProperty('--illus-row-mb', slide.rowMb);
        }
        if (slide.rowMmb) {
          activeRowEl.style.setProperty('--illus-row-mmb', slide.rowMmb);
        }
        activeRowEl.appendChild(figure);
      } else {
        activeRowKey = null;
        activeRowEl = null;
        container.appendChild(figure);
      }
    });
  }

  renderParagraphsInto(illusDesc, desc);
  if (illusDesc) {
    illusDesc.hidden = illusDesc.childElementCount === 0;
  }

  if (illusLink) {
    const urlLabel = card.getAttribute('data-url-label') || 'View project';
    const labelEl = illusLink.querySelector('span');
    if (labelEl) {
      labelEl.textContent = urlLabel;
    }
    if (url) {
      illusLink.href = url;
      illusLink.hidden = false;
    } else {
      illusLink.removeAttribute('href');
      illusLink.hidden = true;
    }
  }

  if (illusCorner) {
    setIllusCornerState('hidden');
    const cornerSrc = card.getAttribute('data-corner-graphic') || '';
    lightboxIllus.classList.toggle('hero-lightbox__illus--has-corner', Boolean(cornerSrc));
    if (cornerSrc) {
      illusCorner.src = cornerSrc;
      illusCorner.hidden = false;
    } else {
      illusCorner.removeAttribute('src');
      illusCorner.hidden = true;
    }
  }

  if (illusSketches) {
    illusSketches.textContent = '';
    sketches.forEach((sketch) => {
      const img = document.createElement('img');
      const variantClass = sketch.variant
        ? ` hero-lightbox__illus-sketch--${sketch.variant}`
        : '';
      img.className = `hero-lightbox__illus-sketch hero-lightbox__illus-sketch--${sketch.pos}${variantClass}`;
      img.src = sketch.src;
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      if (sketch.opacity !== undefined && sketch.opacity !== null) {
        img.style.opacity = String(sketch.opacity);
      }
      illusSketches.appendChild(img);
    });
  }

  if (illusMedia) {
    renderCollageInto(illusMedia, slides, 0);
  }

  if (illusSections) {
    illusSections.textContent = '';
    let extraSections = [];
    const rawSections = card.getAttribute('data-sections');
    if (rawSections) {
      try {
        const parsed = JSON.parse(rawSections);
        if (Array.isArray(parsed)) {
          extraSections = parsed;
        }
      } catch {
        extraSections = [];
      }
    }

    extraSections.forEach((sec, idx) => {
      if (!sec) return;
      const sectionEl = document.createElement('section');
      sectionEl.className = 'hero-lightbox__illus-section';

      if (sec.text) {
        const copyWrap = document.createElement('div');
        copyWrap.className = 'hero-lightbox__illus-section-copy';
        const descEl = document.createElement('div');
        descEl.className = 'hero-lightbox__illus-desc';
        if (renderParagraphsInto(descEl, sec.text) > 0) {
          copyWrap.appendChild(descEl);
          sectionEl.appendChild(copyWrap);
        }
      }

      if (Array.isArray(sec.gallery) && sec.gallery.length > 0) {
        const collageEl = document.createElement('div');
        collageEl.className = 'hero-lightbox__illus-collage';
        renderCollageInto(collageEl, sec.gallery, idx + 1);
        sectionEl.appendChild(collageEl);
      }

      if (sectionEl.childElementCount > 0) {
        illusSections.appendChild(sectionEl);
      }
    });

    illusSections.hidden = illusSections.childElementCount === 0;
  }
}

function renderActiveSlide(animateFade) {
  if (!lightboxImg || currentSlides.length === 0) return;

  const slide = currentSlides[activeSlideIndex];
  const title = lightboxTitle ? lightboxTitle.textContent : '';
  const nextAlt = slide.label && slide.label !== title ? `${title} — ${slide.label}` : title;
  slideToken += 1;
  const token = slideToken;

  if (fadeTimer !== null) {
    window.clearTimeout(fadeTimer);
    fadeTimer = null;
  }

  const applySlideSrc = () => {
    if (token !== slideToken) return;
    const reveal = () => {
      if (token !== slideToken) return;
      requestAnimationFrame(() => {
        lightboxImg.classList.remove('is-fading');
      });
    };

    lightboxImg.onload = reveal;
    lightboxImg.onerror = reveal;
    lightboxImg.alt = nextAlt;
    lightboxImg.src = slide.src;

    if (lightboxImg.complete && lightboxImg.naturalWidth > 0) {
      reveal();
    }
  };

  if (!animateFade || reducedMotionQuery.matches) {
    lightboxImg.classList.remove('is-fading');
    lightboxImg.alt = nextAlt;
    lightboxImg.src = slide.src;
    return;
  }

  lightboxImg.classList.add('is-fading');
  fadeTimer = window.setTimeout(() => {
    fadeTimer = null;
    applySlideSrc();
  }, 180);
}

function stepLightbox(delta) {
  if (currentMode !== 'collection') return;
  if (currentCollectionCards.length <= 1) return;
  activeCardIndex =
    (activeCardIndex + delta + currentCollectionCards.length) % currentCollectionCards.length;
  const nextCard = currentCollectionCards[activeCardIndex];
  currentSlides = getCardSlides(nextCard);
  activeSlideIndex = 0;
  applyLightboxMeta(nextCard);
  renderActiveSlide(true);
  syncUrlForCard(nextCard, null, { updateUrl: true, replace: true });
}

function openLightboxForCard(
  card,
  { cards = [], scopeEl = null, mode = 'slides', onOpen = null, updateUrl = true, replace = false } = {}
) {
  ensureDOMRefs();
  if (!lightbox) return;

  const slides = getCardSlides(card);
  if (slides.length === 0) return;

  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }

  hideCardTooltip();
  if (typeof onOpen === 'function') {
    onOpen();
  }

  lastTrigger = card;
  currentMode = mode;
  currentCollectionCards = cards;
  activeCardIndex = Math.max(0, cards.indexOf(card));
  currentSlides = slides;
  activeSlideIndex = 0;
  syncUrlForCard(card, scopeEl, { updateUrl, replace });

  const isProjectSheet = mode === 'slides' && Boolean(lightboxSheet);
  const isIllustrationSheet = mode === 'illustration-sheet' && Boolean(lightboxIllus);
  lightbox.classList.toggle('is-project-sheet', isProjectSheet);
  lightbox.classList.toggle('is-illustration-sheet', isIllustrationSheet);
  lightbox.classList.toggle('is-collection-view', !isProjectSheet && !isIllustrationSheet);

  if (isProjectSheet) {
    lightbox.setAttribute('aria-labelledby', 'hero-lightbox-sheet-title');
    if (lightboxFigure) lightboxFigure.hidden = true;
    if (lightboxIllus) lightboxIllus.hidden = true;
    lightboxSheet.hidden = false;
    populateProjectSheet(card, slides);
  } else if (isIllustrationSheet) {
    lightbox.setAttribute('aria-labelledby', 'hero-lightbox-illus-title');
    if (lightboxFigure) lightboxFigure.hidden = true;
    if (lightboxSheet) lightboxSheet.hidden = true;
    lightboxIllus.hidden = false;
    populateIllustrationSheet(card, slides);
  } else {
    if (!lightboxImg) return;
    lightbox.setAttribute('aria-labelledby', 'hero-lightbox-title');
    if (lightboxSheet) lightboxSheet.hidden = true;
    if (lightboxIllus) lightboxIllus.hidden = true;
    if (lightboxFigure) lightboxFigure.hidden = false;

    cards.forEach((item) => {
      if (item === card) return;
      const itemImg = item.querySelector('img');
      if (itemImg) {
        const preload = new Image();
        preload.src = itemImg.currentSrc || itemImg.src;
      }
    });

    const showNav = cards.length > 1;
    if (lightboxPrev) lightboxPrev.hidden = !showNav;
    if (lightboxNext) lightboxNext.hidden = !showNav;

    applyLightboxMeta(card);
    renderActiveSlide(false);
  }

  closeInfoDrawer({ immediate: true, restoreFocus: false });
  lightbox.hidden = false;
  lightbox.scrollTop = 0;
  if (sheetDetails) sheetDetails.scrollTop = 0;
  scheduleIllusBackdropParallax(true);
  syncIllusCornerScrollState();
  syncSheetInfoToggleVisibility();
  requestAnimationFrame(() => {
    lightbox.scrollTop = 0;
    if (sheetDetails) sheetDetails.scrollTop = 0;
    scheduleIllusBackdropParallax(true);
    syncIllusCornerScrollState();
    syncSheetInfoToggleVisibility();
    lightbox.classList.add('is-open');
  });
  if (lightboxClose) {
    lightboxClose.focus({ preventScroll: true });
  }
}

function setProtectionObscured(obscured, autoRestoreMs = 0) {
  if (!lightbox) return;
  if (protectionRestoreTimer !== null) {
    window.clearTimeout(protectionRestoreTimer);
    protectionRestoreTimer = null;
  }

  const active = Boolean(obscured && !lightbox.hidden && currentMode === 'illustration-sheet');
  lightbox.classList.toggle('is-protected-obscured', active);

  if (active && autoRestoreMs > 0) {
    protectionRestoreTimer = window.setTimeout(() => {
      protectionRestoreTimer = null;
      if (lightbox && document.hasFocus()) {
        lightbox.classList.remove('is-protected-obscured');
      }
    }, autoRestoreMs);
  }
}

function isIllustrationSheetOpen() {
  return Boolean(lightbox && !lightbox.hidden && currentMode === 'illustration-sheet');
}

function triggerScreenshotShield() {
  if (!isIllustrationSheetOpen()) return;
  setProtectionObscured(true, 1800);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText('').catch(() => {});
  }
}

export function closeLightbox({ updateUrl = true } = {}) {
  ensureDOMRefs();
  if (!lightbox || lightbox.hidden) return;
  if (fadeTimer !== null) {
    window.clearTimeout(fadeTimer);
    fadeTimer = null;
  }
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
  closeInfoDrawer({ immediate: true, restoreFocus: false });
  if (sheetInfoToggle) {
    sheetInfoToggle.hidden = true;
    sheetInfoToggle.classList.remove('is-hidden-by-scroll');
  }
  setProtectionObscured(false);
  restoreUrlAndTitle({ updateUrl });
  slideToken += 1;
  lightbox.classList.remove('is-open');
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    lightbox.hidden = true;
    lightbox.classList.remove(
      'is-project-sheet',
      'is-illustration-sheet',
      'is-collection-view',
      'is-protected-obscured'
    );
    if (lightboxImg) {
      lightboxImg.classList.remove('is-fading');
      lightboxImg.removeAttribute('src');
    }
    if (sheetMediaStack) {
      sheetMediaStack.textContent = '';
    }
    if (sheetTechList) {
      sheetTechList.textContent = '';
    }
    if (sheetInfoDrawerBody) {
      sheetInfoDrawerBody.textContent = '';
    }
    if (illusSketches) {
      illusSketches.textContent = '';
    }
    resetIllusBackdropParallax();
    if (illusMedia) {
      illusMedia.textContent = '';
    }
    if (illusSections) {
      illusSections.textContent = '';
      illusSections.hidden = true;
    }
    if (lightboxIllus) {
      lightboxIllus.classList.remove('hero-lightbox__illus--has-corner');
    }
    if (illusCorner) {
      setIllusCornerState('hidden');
      illusCorner.hidden = true;
      illusCorner.removeAttribute('src');
    }
    currentSlides = [];
    currentCollectionCards = [];
  }, 200);
  if (lastTrigger && typeof lastTrigger.focus === 'function') {
    lastTrigger.focus();
  }
}

function initGlobalListeners() {
  if (initialized) return;
  initialized = true;

  ensureDOMRefs();
  if (!lightbox) return;

  if (illusCorner) {
    illusCorner.addEventListener('animationend', (event) => {
      if (event.animationName === 'illusCornerBounceOut' && illusCornerState === 'leaving') {
        illusCorner.classList.remove('is-leaving');
        illusCornerState = 'hidden';
      }
    });
  }

  lightbox.addEventListener(
    'scroll',
    () => {
      scheduleIllusBackdropParallax(false);
      syncIllusCornerScrollState();
      syncSheetInfoToggleVisibility();
    },
    { passive: true }
  );

  lightbox.addEventListener(
    'wheel',
    (event) => {
      if (
        lightbox.hidden ||
        currentMode !== 'slides' ||
        !sheetDetails ||
        window.innerWidth <= 900
      ) {
        return;
      }

      if (event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) {
        return;
      }

      let dy = event.deltaY;
      if (event.deltaMode === 1) {
        dy *= 16;
      } else if (event.deltaMode === 2) {
        dy *= lightbox.clientHeight || window.innerHeight;
      }
      if (!dy) return;

      const detailsMax = Math.max(0, sheetDetails.scrollHeight - sheetDetails.clientHeight);
      const lightboxMax = Math.max(0, lightbox.scrollHeight - lightbox.clientHeight);
      if (detailsMax <= 1.5) return;

      const pointerInDetails =
        event.target instanceof Node && sheetDetails.contains(event.target);

      const canDetailsScroll =
        dy > 0 ? sheetDetails.scrollTop < detailsMax - 1.5 : sheetDetails.scrollTop > 1.5;

      const canLightboxScroll =
        dy > 0 ? lightbox.scrollTop < lightboxMax - 1.5 : lightbox.scrollTop > 1.5;

      if (pointerInDetails) {
        if (canDetailsScroll) {
          return;
        }
        if (canLightboxScroll) {
          event.preventDefault();
          lightbox.scrollTop = Math.min(lightboxMax, Math.max(0, lightbox.scrollTop + dy));
        }
      } else {
        if (canLightboxScroll) {
          return;
        }
        if (canDetailsScroll) {
          event.preventDefault();
          sheetDetails.scrollTop = Math.min(detailsMax, Math.max(0, sheetDetails.scrollTop + dy));
        }
      }
    },
    { passive: false }
  );

  window.addEventListener(
    'resize',
    () => {
      scheduleIllusBackdropParallax(true);
      syncIllusCornerScrollState();
      syncSheetInfoToggleVisibility();
    },
    { passive: true }
  );

  if (typeof ResizeObserver === 'function' && (sheetMediaStack || sheetDetails)) {
    const sheetResizeObserver = new ResizeObserver(() => {
      syncSheetInfoToggleVisibility();
    });
    if (sheetMediaStack) sheetResizeObserver.observe(sheetMediaStack);
    if (sheetDetails) sheetResizeObserver.observe(sheetDetails);
  }

  if (sheetInfoToggle) {
    sheetInfoToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      openInfoDrawer();
    });
  }

  if (sheetInfoClose) {
    sheetInfoClose.addEventListener('click', (event) => {
      event.stopPropagation();
      closeInfoDrawer();
    });
  }

  if (sheetInfoDrawer) {
    sheetInfoDrawer.addEventListener('click', (event) => {
      if (
        event.target instanceof Element &&
        event.target.hasAttribute('data-info-drawer-close')
      ) {
        event.stopPropagation();
        closeInfoDrawer();
      }
    });
  }

  lightbox.addEventListener('contextmenu', (event) => {
    if (isIllustrationSheetOpen()) {
      event.preventDefault();
    }
  });

  lightbox.addEventListener('dragstart', (event) => {
    if (isIllustrationSheetOpen()) {
      event.preventDefault();
    }
  });

  lightbox.addEventListener('selectstart', (event) => {
    if (isIllustrationSheetOpen()) {
      event.preventDefault();
    }
  });

  ['copy', 'cut'].forEach((eventName) => {
    lightbox.addEventListener(eventName, (event) => {
      if (isIllustrationSheetOpen()) {
        event.preventDefault();
      }
    });
  });

  if (lightboxPrev) {
    lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  }
  if (lightboxNext) {
    lightboxNext.addEventListener('click', () => stepLightbox(1));
  }
  if (lightboxClose) {
    lightboxClose.addEventListener('click', () => closeLightbox());
  }

  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox || event.target === lightboxSheet || event.target === lightboxIllus) {
      closeLightbox();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (lightbox.hidden) return;
    if (event.key === 'Escape') {
      if (isInfoDrawerOpen()) {
        event.stopPropagation();
        closeInfoDrawer();
        return;
      }
      closeLightbox();
      return;
    }

    if (isIllustrationSheetOpen()) {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const isCaptureShortcut =
        event.key === 'PrintScreen' ||
        event.key === 'F12' ||
        (event.metaKey && event.shiftKey) ||
        (event.ctrlKey && event.shiftKey && (key === 's' || key === 'i' || key === 'j' || key === 'c')) ||
        (event.metaKey && event.altKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (mod && (key === 's' || key === 'p' || key === 'u' || key === 'c'));

      if (isCaptureShortcut) {
        event.preventDefault();
        triggerScreenshotShield();
        return;
      }
    }

    if (currentMode === 'collection' && event.key === 'ArrowLeft') {
      stepLightbox(-1);
    } else if (currentMode === 'collection' && event.key === 'ArrowRight') {
      stepLightbox(1);
    }
  });

  document.addEventListener('keyup', (event) => {
    if (!isIllustrationSheetOpen()) return;
    if (event.key === 'PrintScreen') {
      event.preventDefault();
      triggerScreenshotShield();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!isIllustrationSheetOpen()) return;
    if (document.visibilityState === 'hidden') {
      setProtectionObscured(true);
    } else if (document.hasFocus()) {
      setProtectionObscured(false);
    }
  });

  document.addEventListener('mouseleave', hideCardTooltip);
  window.addEventListener('blur', () => {
    hideCardTooltip();
    if (isIllustrationSheetOpen()) {
      setProtectionObscured(true);
    }
  });
  window.addEventListener('focus', () => {
    if (isIllustrationSheetOpen()) {
      setProtectionObscured(false);
    }
  });
  window.addEventListener('pagehide', () => {
    if (isIllustrationSheetOpen()) {
      setProtectionObscured(true);
    }
  });
  window.addEventListener('pageshow', () => {
    if (isIllustrationSheetOpen() && document.hasFocus()) {
      setProtectionObscured(false);
    }
  });
  window.addEventListener('beforeprint', () => {
    if (isIllustrationSheetOpen()) {
      setProtectionObscured(true);
    }
  });
  window.addEventListener('afterprint', () => {
    if (isIllustrationSheetOpen() && document.hasFocus()) {
      setProtectionObscured(false);
    }
  });
}

export function attachGalleryCards(
  cards,
  { scopeEl = null, scrollContainer = null, mode = 'slides', onOpen = null } = {}
) {
  initGlobalListeners();
  ensureDOMRefs();

  if (!Array.isArray(cards) || cards.length === 0) {
    return;
  }

  for (let i = registeredGroups.length - 1; i >= 0; i--) {
    if (registeredGroups[i].scopeEl === scopeEl) {
      registeredGroups.splice(i, 1);
    }
  }
  for (let i = cardEntries.length - 1; i >= 0; i--) {
    if (cardEntries[i].scopeEl === scopeEl) {
      cardEntries.splice(i, 1);
    }
  }

  registeredGroups.push({ cards, scopeEl });

  cards.forEach((card) => {
    cardEntries.push({
      card,
      cards,
      scopeEl,
      mode,
      onOpen,
      slug: getCardSlug(card),
      space: getCardSpace(card, scopeEl),
    });

    if (card.dataset.lbBound === '1') {
      return;
    }
    card.dataset.lbBound = '1';

    card.addEventListener('click', () => {
      if (document.body.classList.contains('is-cms-editing') && mode === 'slides') {
        return;
      }
      const group = registeredGroups.find((g) => g.scopeEl === scopeEl);
      openLightboxForCard(card, {
        cards: group ? group.cards : cards,
        scopeEl,
        mode,
        onOpen,
      });
    });

    if (mode === 'illustration-sheet') {
      const cardImg = card.querySelector('img');
      if (cardImg) {
        cardImg.draggable = false;
      }
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
      });
      card.addEventListener('dragstart', (event) => {
        event.preventDefault();
      });
    }

    if (!cardTooltip) return;

    card.addEventListener('pointerenter', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') {
        return;
      }
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      showCardTooltip(card, scopeEl, event.clientX, event.clientY);
    });

    card.addEventListener('pointermove', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') {
        return;
      }
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      showCardTooltip(card, scopeEl, event.clientX, event.clientY);
    });

    card.addEventListener('pointerleave', () => {
      if (hoveredCard === card) {
        hideCardTooltip();
      }
    });
  });

  if (scrollContainer && scrollContainer.dataset.lbScrollBound !== '1') {
    scrollContainer.dataset.lbScrollBound = '1';
    scrollContainer.addEventListener(
      'scroll',
      () => {
        if ((!hoveredCard || hoveredOwnerScope !== scopeEl) && lastPointerX < 0) return;
        const underCursor = document.elementFromPoint(lastPointerX, lastPointerY);
        const matchingGroup = registeredGroups.find(
          (group) => underCursor && group.cards.some((c) => underCursor.closest('button') === c)
        );
        const cardUnder = underCursor ? underCursor.closest('button') : null;
        if (matchingGroup && cardUnder && matchingGroup.cards.includes(cardUnder)) {
          showCardTooltip(cardUnder, scopeEl, lastPointerX, lastPointerY);
        } else if (hoveredOwnerScope === scopeEl) {
          hideCardTooltip();
        }
      },
      { passive: true }
    );
  }
}

export function openProjectSheetByCard(card) {
  ensureDOMRefs();
  if (!card) return;
  const entry = cardEntries.find((e) => e.card === card);
  openLightboxForCard(card, {
    cards: entry ? entry.cards : [card],
    scopeEl: entry ? entry.scopeEl : document.getElementById('hero'),
    mode: 'slides',
    onOpen: entry ? entry.onOpen : null,
  });
}

export function refreshProjectSheetView(card) {
  if (!card || !isLightboxOpen() || currentMode !== 'slides') return;
  const slides = getCardSlides(card);
  currentSlides = slides;
  activeSlideIndex = 0;
  populateProjectSheet(card, slides);
}

export function initLightboxRouter(navigation = null) {
  routerNavigation = navigation;

  function findEntryFromLocation() {
    const params = new URLSearchParams(window.location.search);
    const querySlug = (params.get('project') || params.get('proyecto') || '').trim().toLowerCase();
    const hashSlug = window.location.hash.replace(/^#/, '').trim().toLowerCase();
    const candidate = querySlug || hashSlug;
    if (!candidate) return null;

    const currentSpace =
      routerNavigation && typeof routerNavigation.getActiveSpace === 'function'
        ? routerNavigation.getActiveSpace()
        : '';

    return (
      cardEntries.find((entry) => entry.slug === candidate && entry.space === currentSpace) ||
      cardEntries.find((entry) => entry.slug === candidate) ||
      null
    );
  }

  function syncFromLocation({ initial = false } = {}) {
    const entry = findEntryFromLocation();
    if (!entry) {
      if (isLightboxOpen()) {
        closeLightbox({ updateUrl: false });
      }
      return;
    }

    if (
      routerNavigation &&
      typeof routerNavigation.getActiveSpace === 'function' &&
      typeof routerNavigation.goToSpace === 'function' &&
      routerNavigation.getActiveSpace() !== entry.space
    ) {
      routerNavigation.goToSpace(entry.space, { updateUrl: false });
    }

    if (isLightboxOpen() && activeCardSlug === entry.slug && activeCardSpace === entry.space) {
      return;
    }

    openLightboxForCard(entry.card, {
      cards: entry.cards,
      scopeEl: entry.scopeEl,
      mode: entry.mode,
      onOpen: entry.onOpen,
      updateUrl: initial,
      replace: true,
    });
  }

  if (!routerBound) {
    routerBound = true;
    window.addEventListener('popstate', () => syncFromLocation({ initial: false }));
    window.addEventListener('hashchange', () => syncFromLocation({ initial: false }));
  }

  syncFromLocation({ initial: true });
}
