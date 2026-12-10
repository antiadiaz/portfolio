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
  const cards = Array.from(heroSection.querySelectorAll('.hero-card'));
  const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));

  // Snapshot original column placement and visual reading order once at initialization
  const homeSlots = cards.map((card) => ({
    card,
    parent: card.parentElement,
    order: Number.parseInt(card.style.getPropertyValue('--card-i') || '0', 10) || 0,
  }));

  function arrangeColumnsForVisibleCards(filter) {
    if (masonryCols.length < 4) return;

    if (filter === 'all') {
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

    // If all cards match (e.g. DEV currently includes every project), keep the curated home masonry layout
    if (visibleEntries.length === homeSlots.length) {
      homeSlots.forEach(({ card, parent }) => {
        if (parent) {
          parent.appendChild(card);
        }
      });
      return;
    }

    const sortedVisible = [...visibleEntries].sort((a, b) => a.order - b.order);
    const isMobile = window.innerWidth <= 768;

    let targetCols;
    if (isMobile) {
      targetCols = [masonryCols[0], masonryCols[1]];
    } else if (sortedVisible.length <= 2) {
      targetCols = [masonryCols[1], masonryCols[2]];
    } else if (sortedVisible.length === 3) {
      targetCols = [masonryCols[0], masonryCols[1], masonryCols[2]];
    } else {
      targetCols = masonryCols;
    }

    sortedVisible.forEach(({ card }, idx) => {
      const col = targetCols[idx % targetCols.length];
      if (col) {
        col.appendChild(card);
      }
    });

    // Keep hidden cards parked at the end of their home columns
    homeSlots.forEach(({ card, parent }) => {
      if (card.classList.contains('is-hidden') && parent) {
        parent.appendChild(card);
      }
    });
  }

  if (filterButtons.length > 0 && cards.length > 0) {
    let activeFilter = 'all';
    let filterTimer = null;
    let heightCleanupTimer = null;
    let flipCleanupTimer = null;
    let lastWasMobile = window.innerWidth <= 768;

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
      '.hero-card, #hero-masonry-viewport, .home-anchors, .home-section--about, .home-section--contact, .site-header, .hero-lightbox, .legal-modal',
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
}
