/**
 * ANTIADIAZ.COM — HERO ENTRANCE, EDGE-PANNING MASONRY, FILTERS & LIGHTBOX
 */

import { initSectionHalftone } from './halftone.js';
import { initSpaceEdgeLinks } from './edgeLinks.js';
import { attachGalleryCards, hideCardTooltip, isLightboxOpen } from './lightbox.js';

export function initHero() {
  const heroSection = document.getElementById('hero');
  if (!heroSection) {
    return;
  }

  initSectionHalftone({
    section: heroSection,
    canvas: document.getElementById('hero-halftone'),
    variant: 'hero-top',
    protectedSelectors: [
      '.hero-headline',
      '#hero-masonry-viewport',
    ],
  });

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // 1. Trigger staggered entrance animation, then mark filter-ready
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      heroSection.classList.add('is-entered');
      window.setTimeout(() => {
        heroSection.classList.add('is-filter-ready');
      }, 1150);
    });
  });

  // 2. Mouse-driven horizontal edge reveal for overflowing masonry columns
  const viewport = document.getElementById('hero-masonry-viewport');
  const masonryTrack = document.getElementById('hero-masonry');
  const homeSpace = document.getElementById('space-home');
  const masonryCols = masonryTrack
    ? Array.from(masonryTrack.querySelectorAll('.hero-masonry__col'))
    : [];

  let computeMaxPan = () => {};
  let resetPan = () => {};

  if (viewport && masonryTrack && homeSpace) {
    const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    let maxPan = 0;
    let targetX = 0;
    let currentX = 0;
    let rafId = null;

    resetPan = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      maxPan = 0;
      targetX = 0;
      currentX = 0;
      masonryTrack.style.transform = '';
    };

    computeMaxPan = () => {
      if (window.innerWidth <= 768 || !hoverQuery.matches) {
        resetPan();
        return;
      }

      const col1 = masonryCols[0];
      const col4 = masonryCols[3];
      const hasEdgeCards = Boolean(
        (col1 && col1.querySelector('.hero-card:not(.is-hidden)')) ||
        (col4 && col4.querySelector('.hero-card:not(.is-hidden)'))
      );

      if (!hasEdgeCards) {
        resetPan();
        return;
      }

      const overflow = masonryTrack.offsetWidth - viewport.clientWidth;
      if (overflow > 0) {
        maxPan = overflow / 2 + 24;
      } else {
        resetPan();
      }
    };

    function tick() {
      const delta = targetX - currentX;
      if (Math.abs(delta) < 0.2 || reducedMotionQuery.matches) {
        currentX = targetX;
        masonryTrack.style.transform = `translate3d(${currentX.toFixed(2)}px, 0, 0)`;
        rafId = null;
        return;
      }

      currentX += delta * 0.085;
      masonryTrack.style.transform = `translate3d(${currentX.toFixed(2)}px, 0, 0)`;
      rafId = requestAnimationFrame(tick);
    }

    function scheduleTick() {
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    }

    function handlePointerMove(event) {
      if (maxPan <= 0) return;

      const rect = viewport.getBoundingClientRect();
      if (rect.width <= 0) return;

      const rawRatio = (event.clientX - rect.left) / rect.width;
      const clamped = Math.min(1, Math.max(0, (rawRatio - 0.06) / 0.88));

      targetX = (0.5 - clamped) * 2 * maxPan;
      scheduleTick();
    }

    function handlePointerLeave() {
      if (maxPan <= 0) return;
      targetX = 0;
      scheduleTick();
    }

    computeMaxPan();
    window.addEventListener('resize', computeMaxPan);
    viewport.addEventListener('pointermove', handlePointerMove, { passive: true });
    viewport.addEventListener('pointerleave', handlePointerLeave);
  }

  // 3. Gallery filtering (ALL / DEV / DESIGN) with fade + background-upward depth motion
  let cards = Array.from(heroSection.querySelectorAll('.hero-card'));
  const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));

  function buildHomeSlots() {
    return cards.map((card) => ({
      card,
      parent: card.parentElement,
      homeCol: masonryCols.indexOf(card.parentElement),
      order: Number.parseInt(card.style.getPropertyValue('--card-i') || '0', 10) || 0,
    }));
  }

  // Snapshot original column placement and visual reading order
  let homeSlots = buildHomeSlots();

  function getCardAspectHeight(card) {
    if (card.classList.contains('hero-card--tall')) return 4 / 3;
    if (card.classList.contains('hero-card--landscape')) return 3 / 4;
    return 1;
  }

  function packBalancedIntoColumns(entries, colCount, isMobile) {
    if (entries.length <= colCount) {
      return entries.map((entry) => [entry]);
    }

    const baseOffsets = isMobile ? [0.04, 0] : [0.055, -0.015, 0.085, -0.005];
    const gap = isMobile ? 0.055 : 0.052;
    const colHeights = Array.from({ length: colCount }, (_, i) => baseOffsets[i] || 0);
    const columns = Array.from({ length: colCount }, () => []);

    // Lock the first row left-to-right so top visual reading order stays clean
    for (let i = 0; i < colCount; i++) {
      const entry = entries[i];
      columns[i].push(entry);
      colHeights[i] += getCardAspectHeight(entry.card);
    }

    const rest = entries.slice(colCount);
    const searchSpace = Math.pow(colCount, rest.length);

    if (searchSpace <= 4096) {
      let bestScore = Infinity;
      let bestAssign = null;
      const currentAssign = new Array(rest.length).fill(0);

      function search(idx) {
        if (idx === rest.length) {
          let minH = colHeights[0];
          let maxH = colHeights[0];
          for (let c = 1; c < colCount; c++) {
            if (colHeights[c] < minH) minH = colHeights[c];
            if (colHeights[c] > maxH) maxH = colHeights[c];
          }
          const spread = maxH - minH;
          let movePenalty = 0;
          for (let r = 0; r < rest.length; r++) {
            if (currentAssign[r] !== rest[r].homeCol) {
              movePenalty += 0.01;
            }
          }
          const score = spread + movePenalty;
          if (score < bestScore - 1e-6) {
            bestScore = score;
            bestAssign = currentAssign.slice();
          }
          return;
        }

        const added = gap + getCardAspectHeight(rest[idx].card);
        for (let c = 0; c < colCount; c++) {
          colHeights[c] += added;
          currentAssign[idx] = c;
          search(idx + 1);
          colHeights[c] -= added;
        }
      }

      search(0);
      if (bestAssign) {
        bestAssign.forEach((c, idx) => columns[c].push(rest[idx]));
        return columns;
      }
    }

    // Fallback for larger card sets: longest remaining items placed into the shortest column
    const sortedRest = [...rest].sort(
      (a, b) => getCardAspectHeight(b.card) - getCardAspectHeight(a.card)
    );
    sortedRest.forEach((entry) => {
      let shortestCol = 0;
      for (let c = 1; c < colCount; c++) {
        if (colHeights[c] < colHeights[shortestCol] - 1e-6) {
          shortestCol = c;
        }
      }
      colHeights[shortestCol] += gap + getCardAspectHeight(entry.card);
      columns[shortestCol].push(entry);
    });

    return columns;
  }

  function arrangeColumnsForVisibleCards(filter) {
    if (masonryCols.length < 4 || !masonryTrack) return;

    if (filter === 'all') {
      masonryTrack.setAttribute('data-visible-cols', String(masonryCols.length));
      homeSlots.forEach(({ card, parent }) => {
        if (parent) {
          parent.appendChild(card);
        }
      });
      return;
    }

    const visibleEntries = homeSlots.filter(
      ({ card }) => !card.classList.contains('is-hidden')
    );

    if (visibleEntries.length === homeSlots.length) {
      masonryTrack.setAttribute('data-visible-cols', String(masonryCols.length));
      homeSlots.forEach(({ card, parent }) => {
        if (parent) {
          parent.appendChild(card);
        }
      });
      return;
    }

    const sortedVisible = [...visibleEntries].sort((a, b) => a.order - b.order);
    const isMobile = window.innerWidth <= 768;
    const colCount = isMobile
      ? Math.min(2, Math.max(1, sortedVisible.length))
      : Math.min(masonryCols.length, Math.max(1, sortedVisible.length));

    masonryTrack.setAttribute('data-visible-cols', String(colCount));
    const packedColumns = packBalancedIntoColumns(sortedVisible, colCount, isMobile);

    packedColumns.forEach((colEntries, colIdx) => {
      const col = masonryCols[colIdx];
      if (!col) return;
      colEntries.forEach(({ card }) => {
        col.appendChild(card);
      });
    });

    // Park hidden cards in their home columns only after visible ones; wait — moving hidden
    // cards into empty columns would prevent :empty from matching, so park them in active cols
    const fallbackParkCol = masonryCols[0];
    homeSlots.forEach(({ card, parent, homeCol }) => {
      if (card.classList.contains('is-hidden')) {
        const parkCol = homeCol >= 0 && homeCol < colCount && parent ? parent : fallbackParkCol;
        if (parkCol) {
          parkCol.appendChild(card);
        }
      }
    });
  }

  let resetToAllFilter = () => {};
  let getActiveFilter = () => 'all';

  if (filterButtons.length > 0) {
    let activeFilter = 'all';
    let filterTimer = null;
    let heightCleanupTimer = null;
    let flipCleanupTimer = null;
    let lastWasMobile = window.innerWidth <= 768;

    getActiveFilter = () => activeFilter;
    resetToAllFilter = () => {
      if (activeFilter !== 'all') {
        applyFilter('all');
      }
    };

    function cardMatchesFilter(card, filter) {
      if (filter === 'all') return true;
      const tags = (card.getAttribute('data-tags') || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      return tags.includes(filter);
    }

    function syncFilterButtons(nextFilter) {
      filterButtons.forEach((button) => {
        const isCurrent = button.getAttribute('data-filter') === nextFilter;
        button.classList.toggle('is-active', isCurrent);
        button.setAttribute('aria-pressed', String(isCurrent));
      });
    }

    function applyFilter(nextFilter) {
      if (!nextFilter || nextFilter === activeFilter) {
        return;
      }

      activeFilter = nextFilter;
      heroSection.classList.add('is-filter-ready');
      syncFilterButtons(nextFilter);
      if (typeof window !== 'undefined') {
        heroSection.dispatchEvent(new CustomEvent('hero:filterchange'));
      }

      if (filterTimer !== null) {
        window.clearTimeout(filterTimer);
        filterTimer = null;
      }

      if (heightCleanupTimer !== null) {
        window.clearTimeout(heightCleanupTimer);
        heightCleanupTimer = null;
      }

      if (flipCleanupTimer !== null) {
        window.clearTimeout(flipCleanupTimer);
        flipCleanupTimer = null;
      }

      // If user is scrolled past the gallery into Contact, scroll smoothly back up to show results
      if (homeSpace && masonryTrack) {
        const galleryBottom = masonryTrack.offsetTop + masonryTrack.offsetHeight;
        if (homeSpace.scrollTop > galleryBottom - 100) {
          heroSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }

      // Clear any mid-flight FLIP transforms
      cards.forEach((card) => {
        card.classList.remove('is-flipping', 'is-entering-from');
        card.style.transition = '';
        card.style.transform = '';
        card.style.removeProperty('--enter-i');
      });

      const leavingCards = [];
      const enteringCards = [];
      const stayingCards = [];

      cards.forEach((card) => {
        const isCurrentlyHidden = card.classList.contains('is-hidden');
        const shouldShow = cardMatchesFilter(card, nextFilter);

        if (shouldShow && isCurrentlyHidden) {
          enteringCards.push(card);
        } else if (!shouldShow && !isCurrentlyHidden) {
          leavingCards.push(card);
        } else if (shouldShow && !isCurrentlyHidden) {
          stayingCards.push(card);
        }
      });

      // Phase A: Fade out & send outgoing cards upward into background
      leavingCards.forEach((card) => {
        card.classList.add('is-leaving');
      });

      const exitDelay =
        leavingCards.length > 0 && !reducedMotionQuery.matches ? 260 : 0;

      filterTimer = window.setTimeout(() => {
        filterTimer = null;

        // First: capture current viewport height & staying card positions BEFORE DOM column move
        const startHeight = viewport ? viewport.getBoundingClientRect().height : 0;
        if (viewport && !reducedMotionQuery.matches) {
          viewport.style.transition = 'none';
          viewport.style.height = `${startHeight}px`;
        }

        const firstRects = new Map();
        stayingCards.forEach((card) => {
          firstRects.set(card, card.getBoundingClientRect());
        });

        // Collapse outgoing cards
        leavingCards.forEach((card) => {
          card.classList.remove('is-leaving');
          card.classList.add('is-hidden');
        });

        // Reveal incoming cards starting from background & upward state
        enteringCards.forEach((card, index) => {
          card.classList.remove('is-hidden', 'is-leaving');
          card.style.setProperty('--enter-i', String(index));
          if (!reducedMotionQuery.matches) {
            card.classList.add('is-entering-from');
          }
        });

        // Place visible cards side-by-side across masonry columns (and restore home slots on All)
        arrangeColumnsForVisibleCards(nextFilter);
        computeMaxPan();

        const endHeight = masonryTrack ? masonryTrack.getBoundingClientRect().height : 0;

        // Invert: disable transitions and lock staying cards visually at their exact previous spot
        const movedCards = [];
        if (!reducedMotionQuery.matches) {
          stayingCards.forEach((card) => {
            const first = firstRects.get(card);
            const last = card.getBoundingClientRect();
            if (!first) return;
            const dx = first.left - last.left;
            const dy = first.top - last.top;
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
              card.style.transition = 'none';
              card.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
              movedCards.push(card);
            }
          });
          // Flush layout so every DOM-moved card commits its inverted transform before animating
          if (masonryTrack) {
            void masonryTrack.offsetHeight;
          }
        }

        // Play: wait one paint frame so the browser starts from the committed inverted position
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (viewport && !reducedMotionQuery.matches) {
              if (Math.abs(endHeight - startHeight) > 0.5) {
                viewport.style.transition = 'height 880ms cubic-bezier(0.22, 1, 0.36, 1)';
                viewport.style.height = `${endHeight}px`;

                heightCleanupTimer = window.setTimeout(() => {
                  viewport.style.height = '';
                  viewport.style.transition = '';
                  heightCleanupTimer = null;
                }, 900);
              } else {
                viewport.style.height = '';
                viewport.style.transition = '';
              }
            }

            movedCards.forEach((card) => {
              card.style.transition = '';
              card.classList.add('is-flipping');
              card.style.transform = '';
            });

            enteringCards.forEach((card) => {
              card.classList.remove('is-entering-from');
            });

            if (movedCards.length > 0) {
              flipCleanupTimer = window.setTimeout(() => {
                movedCards.forEach((card) => card.classList.remove('is-flipping'));
                flipCleanupTimer = null;
              }, 900);
            }
          });
        });
      }, exitDelay);
    }

    filterButtons.forEach((button) => {
      button.addEventListener('click', () => {
        applyFilter(button.getAttribute('data-filter'));
      });
    });

    window.addEventListener('resize', () => {
      const isNowMobile = window.innerWidth <= 768;
      if (isNowMobile !== lastWasMobile) {
        lastWasMobile = isNowMobile;
        if (activeFilter !== 'all') {
          arrangeColumnsForVisibleCards(activeFilter);
          computeMaxPan();
        }
      }
    });
  }

  // 4. Shared lightbox & cursor tooltip for project showcase
  attachGalleryCards(cards, {
    scopeEl: heroSection,
    scrollContainer: homeSpace,
    mode: 'slides',
    onOpen: () => {
      heroSection.dispatchEvent(new CustomEvent('hero:lightboxopen'));
    },
  });

  heroSection.addEventListener('hero:lightboxopen', hideCardTooltip);
  heroSection.addEventListener('hero:filterchange', hideCardTooltip);

  // 5. Cursor-following Writing & Illustration edge links (hidden over the gallery)
  initSpaceEdgeLinks({
    spaceName: 'home',
    spaceElement: homeSpace,
    leftLink: heroSection.querySelector('.hero-side-link--left'),
    rightLink: heroSection.querySelector('.hero-side-link--right'),
    headlineEl: heroSection.querySelector('.hero-headline'),
    excludeSelector:
      '.hero-card, #hero-masonry-viewport, .home-anchors, .home-section--about, .home-section--contact, .site-header, .hero-lightbox, .legal-modal, .cms-bar, .cms-modal, .cms-popover',
    getVerticalBounds: (side, headerBottom) => {
      const masonryRect = viewport ? viewport.getBoundingClientRect() : null;
      const colSelector = side === 'left' ? '.hero-masonry__col--1' : '.hero-masonry__col--4';
      const col = heroSection.querySelector(colSelector);
      const colHasCards = Boolean(col && col.querySelector('.hero-card:not(.is-hidden)'));
      const colTop = col && colHasCards ? col.getBoundingClientRect().top : Infinity;
      const cutoffY = masonryRect
        ? Math.min(colTop, masonryRect.top + (side === 'left' ? 24 : 8))
        : window.innerHeight - 24;
      return { minY: headerBottom + 8, maxY: cutoffY };
    },
    extraBlockers: [isLightboxOpen],
    extraHideTarget: heroSection,
    extraHideEvent: 'hero:lightboxopen',
  });

  function refreshCards({ syncColumns = false } = {}) {
    cards = Array.from(heroSection.querySelectorAll('.hero-card'));
    homeSlots = buildHomeSlots();
    if (syncColumns) {
      arrangeColumnsForVisibleCards(getActiveFilter());
    }
    computeMaxPan();
    attachGalleryCards(cards, {
      scopeEl: heroSection,
      scrollContainer: homeSpace,
      mode: 'slides',
      onOpen: () => {
        heroSection.dispatchEvent(new CustomEvent('hero:lightboxopen'));
      },
    });
  }

  return {
    refreshCards,
    resetToAllFilter,
    getActiveFilter,
    computeMaxPan,
  };
}
