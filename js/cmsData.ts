import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseClient.ts';

export interface RoleEntry {
  title: string;
  desc: string;
}

export interface SiteHomeContent {
  heroLine1Sans: string;
  heroLine1Serif: string;
  heroLine2Serif: string;
  aboutStatement: string;
  aboutHeadingSans: string;
  aboutHeadingSerif: string;
  linkedinUrl: string;
  linkedinLabel: string;
  cvUrl: string;
  cvLabel: string;
  aboutParagraphs: string[];
  aboutRoles: RoleEntry[];
  contactHeadingSans: string;
  contactHeadingSerif: string;
  contactCopy: string;
  contactEmail: string;
  contactSubjectPlaceholder: string;
  ownerUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TechItem {
  name: string;
  detail: string;
}

export interface GalleryItem {
  src: string;
  label: string;
  mobile: boolean;
}

export type CardAspect = 'tall' | 'square' | 'landscape';

export interface PortfolioProject {
  slug: string;
  caption: string;
  tags: string[];
  aspect: CardAspect;
  col: number;
  cardOrder: number;
  date: string;
  role: string;
  desc: string;
  url: string;
  urlLabel: string;
  secondaryUrl: string;
  secondaryUrlLabel: string;
  coverSrc: string;
  coverAlt: string;
  tech: TechItem[];
  gallery: GalleryItem[];
  published: boolean;
  ownerUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PendingMediaUpload {
  assetId: string;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}

export const SITE_DOC_ID = 'home_dev_design';
const CACHE_KEY = 'antiadiaz_cms_cache_v1';

const mediaMemoryCache = new Map<string, string>();
const mediaInFlight = new Map<string, Promise<string>>();

export function isMediaRef(src: string): boolean {
  return typeof src === 'string' && src.startsWith('firestore-media://');
}

export function extractMediaId(src: string): string {
  return src.replace(/^firestore-media:\/\//, '').trim();
}

export function setCachedMediaPreview(src: string, dataUrl: string): void {
  if (src && dataUrl) {
    mediaMemoryCache.set(src, dataUrl);
  }
}

export async function resolveMediaUrl(
  src: string,
  pendingMedia?: Map<string, PendingMediaUpload>
): Promise<string> {
  if (!src) return '';
  if (!isMediaRef(src)) return src;

  if (mediaMemoryCache.has(src)) {
    return mediaMemoryCache.get(src) || '';
  }

  const assetId = extractMediaId(src);
  if (pendingMedia && pendingMedia.has(assetId)) {
    const localUrl = pendingMedia.get(assetId)!.dataUrl;
    mediaMemoryCache.set(src, localUrl);
    return localUrl;
  }

  if (mediaInFlight.has(src)) {
    return mediaInFlight.get(src)!;
  }

  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, 'media_assets', assetId));
      if (snap.exists()) {
        const data = snap.data() as { dataUrl?: string };
        if (typeof data.dataUrl === 'string' && data.dataUrl) {
          mediaMemoryCache.set(src, data.dataUrl);
          return data.dataUrl;
        }
      }
      return '';
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `media_assets/${assetId}`);
    } finally {
      mediaInFlight.delete(src);
    }
  })();

  mediaInFlight.set(src, task);
  return task;
}

export function applyResolvedSrcToImg(
  imgEl: HTMLImageElement | null,
  rawSrc: string,
  pendingMedia?: Map<string, PendingMediaUpload>
): void {
  if (!imgEl || !rawSrc) return;
  if (!isMediaRef(rawSrc)) {
    imgEl.src = rawSrc;
    return;
  }
  const cached = mediaMemoryCache.get(rawSrc);
  if (cached) {
    imgEl.src = cached;
    return;
  }
  imgEl.setAttribute('data-media-ref', rawSrc);
  void resolveMediaUrl(rawSrc, pendingMedia).then((resolved) => {
    if (resolved && imgEl.getAttribute('data-media-ref') === rawSrc) {
      imgEl.src = resolved;
    }
  });
}

export function sanitizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  return cleaned || `project-${Date.now()}`;
}

export function sanitizeHref(raw: string, allowRelative = false): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (allowRelative && (trimmed.startsWith('./') || trimmed.startsWith('/') || trimmed.startsWith('#'))) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  if (allowRelative && !trimmed.includes(':')) {
    return `./${trimmed}`;
  }
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

export function serializeStatementEl(el: HTMLElement | null): string {
  if (!el) return '';
  let out = '';
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent || '').replace(/\s+/g, ' ');
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const elem = node as HTMLElement;
      const tag = elem.tagName.toLowerCase();
      if (tag === 'br') {
        out += '\n';
      } else if (tag === 'em' || tag === 'i') {
        const inner = (elem.textContent || '').trim();
        if (inner) out += `*${inner}*`;
      } else {
        out += (elem.textContent || '').replace(/\s+/g, ' ');
      }
    }
  });
  return out
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function renderStatementEl(el: HTMLElement | null, rawText: string): void {
  if (!el) return;
  el.textContent = '';
  const lines = String(rawText || '').split(/\n/);
  lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      const br = document.createElement('br');
      br.className = 'about-statement__br';
      el.appendChild(br);
    }
    const tokens = line.split(/(\*[^*]+\*)/g);
    tokens.forEach((token) => {
      if (!token) return;
      if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        const em = document.createElement('em');
        const inner = token.slice(1, -1);
        if (inner.includes('-') || inner.includes('\u2011')) {
          em.className = 'about-statement__nowrap';
        }
        em.textContent = inner;
        el.appendChild(em);
      } else {
        el.appendChild(document.createTextNode(token));
      }
    });
  });
}

function splitEditorialTwoTone(el: HTMLElement | null): { sans: string; serif: string } {
  if (!el) return { sans: '', serif: '' };
  const em = el.querySelector('em');
  const serif = (em?.textContent || '').trim();
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('em').forEach((n) => n.remove());
  const sans = (clone.textContent || '').replace(/\s+/g, ' ').trim();
  return { sans, serif };
}

function renderEditorialTwoTone(el: HTMLElement | null, sans: string, serif: string, italicClass: string): void {
  if (!el) return;
  el.textContent = '';
  if (sans) {
    el.appendChild(document.createTextNode(`${sans.trim()} `));
  }
  if (serif) {
    const em = document.createElement('em');
    em.className = italicClass;
    em.textContent = serif.trim();
    el.appendChild(em);
  }
}

export function readInitialDomState(): {
  homeContent: SiteHomeContent;
  projects: PortfolioProject[];
} {
  const homeScope = document.getElementById('space-home');
  const headline = homeScope?.querySelector('#heading-hero');
  const heroLine1Sans = (headline?.querySelector('.hero-line--1 .hero-word--sans')?.textContent || 'developer').trim();
  const heroLine1Serif = (headline?.querySelector('.hero-line--1 .hero-word--serif')?.textContent || '&').trim();
  const heroLine2Serif = (headline?.querySelector('.hero-line--2 .hero-word--serif')?.textContent || 'product designer').trim();

  const statementEl = homeScope?.querySelector('.about-statement') as HTMLElement | null;
  const aboutStatement = serializeStatementEl(statementEl);

  const aboutHeadingEl = homeScope?.querySelector('#heading-about') as HTMLElement | null;
  const aboutHeadingParts = splitEditorialTwoTone(aboutHeadingEl);

  const aboutLinks = Array.from(homeScope?.querySelectorAll('.about-intro .contact-direct') || []) as HTMLAnchorElement[];
  const linkedinEl = aboutLinks[0] || null;
  const cvEl = aboutLinks[1] || null;

  const aboutParagraphs = Array.from(homeScope?.querySelectorAll('.about-content .about-copy') || [])
    .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const aboutRoles: RoleEntry[] = Array.from(homeScope?.querySelectorAll('.about-roles .about-role') || [])
    .map((roleEl) => ({
      title: (roleEl.querySelector('.about-role__title')?.textContent || '').replace(/\s+/g, ' ').trim(),
      desc: (roleEl.querySelector('.about-role__desc')?.textContent || '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((r) => r.title || r.desc);

  const contactHeadingEl = homeScope?.querySelector('#heading-contact') as HTMLElement | null;
  const contactHeadingParts = splitEditorialTwoTone(contactHeadingEl);
  const contactCopy = (homeScope?.querySelector('.contact-copy')?.textContent || '').replace(/\s+/g, ' ').trim();
  const contactEmail = (homeScope?.querySelector('.contact-intro .contact-direct')?.textContent || 'hola@antiadiaz.com').trim();
  const contactSubjectPlaceholder =
    (homeScope?.querySelector('#contact-subject') as HTMLInputElement | null)?.placeholder ||
    'Web development, design, AI app...';

  const homeContent: SiteHomeContent = {
    heroLine1Sans,
    heroLine1Serif,
    heroLine2Serif,
    aboutStatement,
    aboutHeadingSans: aboutHeadingParts.sans || 'about',
    aboutHeadingSerif: aboutHeadingParts.serif || 'me',
    linkedinUrl: linkedinEl?.getAttribute('href') || 'https://www.linkedin.com/in/antiadiaz/',
    linkedinLabel: (linkedinEl?.querySelector('span')?.textContent || 'LinkedIn').trim(),
    cvUrl: cvEl?.getAttribute('href') || './assets/aistudio/Antia_Diaz_CV_589373e2.pdf',
    cvLabel: (cvEl?.querySelector('span')?.textContent || 'Download CV').trim(),
    aboutParagraphs,
    aboutRoles,
    contactHeadingSans: contactHeadingParts.sans || "let's work",
    contactHeadingSerif: contactHeadingParts.serif || 'together',
    contactCopy,
    contactEmail,
    contactSubjectPlaceholder,
  };

  const cols = Array.from(document.querySelectorAll('#hero-masonry .hero-masonry__col'));
  const projects: PortfolioProject[] = [];

  cols.forEach((colEl, colIdx) => {
    const cards = Array.from(colEl.querySelectorAll('.hero-card')) as HTMLButtonElement[];
    cards.forEach((card) => {
      const slug = sanitizeSlug(card.getAttribute('data-slug') || card.getAttribute('data-caption') || '');
      const aspect: CardAspect = card.classList.contains('hero-card--tall')
        ? 'tall'
        : card.classList.contains('hero-card--landscape')
        ? 'landscape'
        : 'square';
      const rawTags = (card.getAttribute('data-tags') || 'dev')
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t === 'dev' || t === 'design');
      const tags = rawTags.length > 0 ? rawTags : ['dev'];
      const orderVal = Number.parseInt(card.style.getPropertyValue('--card-i') || String(projects.length), 10);

      let tech: TechItem[] = [];
      try {
        const parsed = JSON.parse(card.getAttribute('data-tech') || '[]');
        if (Array.isArray(parsed)) {
          tech = parsed
            .map((t) =>
              typeof t === 'string'
                ? { name: t, detail: '' }
                : { name: String(t?.name || ''), detail: String(t?.detail || '') }
            )
            .filter((t) => t.name || t.detail);
        }
      } catch {
        tech = [];
      }

      let gallery: GalleryItem[] = [];
      try {
        const parsed = JSON.parse(card.getAttribute('data-gallery') || '[]');
        if (Array.isArray(parsed)) {
          gallery = parsed
            .map((g) => ({
              src: String(g?.src || ''),
              label: String(g?.label || ''),
              mobile: Boolean(g?.mobile),
            }))
            .filter((g) => g.src);
        }
      } catch {
        gallery = [];
      }

      const img = card.querySelector('img');
      const coverSrc = img?.getAttribute('data-media-ref') || img?.getAttribute('src') || gallery[0]?.src || '';
      const coverAlt = img?.getAttribute('alt') || '';

      projects.push({
        slug,
        caption: (card.getAttribute('data-caption') || '').trim() || slug,
        tags,
        aspect,
        col: colIdx + 1,
        cardOrder: Number.isFinite(orderVal) ? orderVal : projects.length,
        date: (card.getAttribute('data-date') || '').trim(),
        role: (card.getAttribute('data-role') || '').trim(),
        desc: (card.getAttribute('data-desc') || '').trim(),
        url: (card.getAttribute('data-url') || '').trim(),
        urlLabel: (card.getAttribute('data-url-label') || '').trim(),
        secondaryUrl: (card.getAttribute('data-secondary-url') || '').trim(),
        secondaryUrlLabel: (card.getAttribute('data-secondary-url-label') || '').trim(),
        coverSrc,
        coverAlt,
        tech,
        gallery,
        published: card.getAttribute('data-cms-published') !== 'false',
      });
    });
  });

  return { homeContent, projects };
}

export function buildProjectCardElement(
  project: PortfolioProject,
  pendingMedia?: Map<string, PendingMediaUpload>
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `hero-card hero-card--${project.aspect || 'square'}`;
  btn.style.setProperty('--card-i', String(project.cardOrder));
  btn.setAttribute('data-tags', (project.tags || ['dev']).join(' '));
  btn.setAttribute('data-slug', project.slug);
  btn.setAttribute('data-caption', project.caption);
  btn.setAttribute('data-date', project.date || '');
  btn.setAttribute('data-role', project.role || '');
  btn.setAttribute('data-desc', project.desc || '');
  btn.setAttribute('data-cms-published', project.published ? 'true' : 'false');

  if (project.url) {
    btn.setAttribute('data-url', project.url);
  }
  if (project.urlLabel) {
    btn.setAttribute('data-url-label', project.urlLabel);
  }
  if (project.secondaryUrl) {
    btn.setAttribute('data-secondary-url', project.secondaryUrl);
  }
  if (project.secondaryUrlLabel) {
    btn.setAttribute('data-secondary-url-label', project.secondaryUrlLabel);
  }
  btn.setAttribute('data-tech', JSON.stringify(project.tech || []));
  btn.setAttribute('data-gallery', JSON.stringify(project.gallery || []));

  const img = document.createElement('img');
  img.alt = project.coverAlt || project.caption;
  img.loading = 'eager';
  img.referrerPolicy = 'no-referrer';
  applyResolvedSrcToImg(img, project.coverSrc || project.gallery[0]?.src || '', pendingMedia);
  btn.appendChild(img);

  return btn;
}

function createArrowSvg(isDown = false): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', isDown ? 'contact-direct__arrow contact-direct__arrow--down' : 'contact-direct__arrow');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    isDown
      ? 'M8 2.5V11M8 11L4.5 7.5M8 11L11.5 7.5M3 13.5H13'
      : 'M4.5 11.5L11.5 4.5M11.5 4.5H5.5M11.5 4.5V10.5'
  );
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.5');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

function createRoleChevronSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'about-role__chevron');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M8 3V13M8 13L3.5 8.5M8 13L12.5 8.5');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.5');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

export function applyCmsStateToDom(
  homeContent: SiteHomeContent | null,
  projects: PortfolioProject[] | null,
  options: {
    showUnpublished?: boolean;
    pendingMedia?: Map<string, PendingMediaUpload>;
  } = {}
): void {
  const homeScope = document.getElementById('space-home');
  if (!homeScope) return;

  if (homeContent) {
    const headline = homeScope.querySelector('#heading-hero') as HTMLElement | null;
    const w1Sans = headline?.querySelector('.hero-line--1 .hero-word--sans');
    const w1Serif = headline?.querySelector('.hero-line--1 .hero-word--serif');
    const w2Serif = headline?.querySelector('.hero-line--2 .hero-word--serif');
    if (w1Sans) w1Sans.textContent = homeContent.heroLine1Sans;
    if (w1Serif) w1Serif.textContent = homeContent.heroLine1Serif;
    if (w2Serif) w2Serif.textContent = homeContent.heroLine2Serif;
    if (headline) {
      headline.setAttribute(
        'aria-label',
        `${homeContent.heroLine1Sans} ${homeContent.heroLine1Serif} ${homeContent.heroLine2Serif}`
      );
    }

    const statementEl = homeScope.querySelector('.about-statement') as HTMLElement | null;
    renderStatementEl(statementEl, homeContent.aboutStatement);

    const aboutHeadingEl = homeScope.querySelector('#heading-about') as HTMLElement | null;
    renderEditorialTwoTone(
      aboutHeadingEl,
      homeContent.aboutHeadingSans,
      homeContent.aboutHeadingSerif,
      'about-heading__italic'
    );

    const aboutLinks = Array.from(homeScope.querySelectorAll('.about-intro .contact-direct')) as HTMLAnchorElement[];
    if (aboutLinks[0]) {
      aboutLinks[0].href = sanitizeHref(homeContent.linkedinUrl, true);
      const span = aboutLinks[0].querySelector('span') || document.createElement('span');
      span.textContent = homeContent.linkedinLabel || 'LinkedIn';
      aboutLinks[0].textContent = '';
      aboutLinks[0].appendChild(span);
      aboutLinks[0].appendChild(createArrowSvg(false));
    }
    if (aboutLinks[1]) {
      aboutLinks[1].href = sanitizeHref(homeContent.cvUrl, true);
      const span = aboutLinks[1].querySelector('span') || document.createElement('span');
      span.textContent = homeContent.cvLabel || 'Download CV';
      aboutLinks[1].textContent = '';
      aboutLinks[1].appendChild(span);
      aboutLinks[1].appendChild(createArrowSvg(true));
    }

    const aboutContentEl = homeScope.querySelector('.about-content');
    if (aboutContentEl && Array.isArray(homeContent.aboutParagraphs)) {
      aboutContentEl.textContent = '';
      homeContent.aboutParagraphs.forEach((text) => {
        const p = document.createElement('p');
        p.className = 'about-copy';
        p.textContent = text;
        aboutContentEl.appendChild(p);
      });
    }

    const aboutRolesEl = homeScope.querySelector('.about-roles');
    if (aboutRolesEl && Array.isArray(homeContent.aboutRoles)) {
      aboutRolesEl.textContent = '';
      const isDesktop = !window.matchMedia('(max-width: 768px)').matches;
      homeContent.aboutRoles.forEach((role, idx) => {
        const panelId = `about-role-panel-${idx + 1}`;
        const wrap = document.createElement('div');
        wrap.className = 'about-role';

        const h3 = document.createElement('h3');
        h3.className = 'about-role__heading';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'about-role__trigger';
        btn.disabled = isDesktop;
        if (isDesktop) btn.setAttribute('tabindex', '-1');
        btn.setAttribute('aria-expanded', isDesktop ? 'true' : 'false');
        btn.setAttribute('aria-controls', panelId);

        const titleSpan = document.createElement('span');
        titleSpan.className = 'about-role__title';
        titleSpan.textContent = role.title;
        btn.appendChild(titleSpan);
        btn.appendChild(createRoleChevronSvg());
        h3.appendChild(btn);

        const panel = document.createElement('div');
        panel.id = panelId;
        panel.className = 'about-role__panel';
        panel.setAttribute('aria-hidden', isDesktop ? 'false' : 'true');

        const inner = document.createElement('div');
        inner.className = 'about-role__panel-inner';
        const descP = document.createElement('p');
        descP.className = 'about-role__desc';
        descP.textContent = role.desc;
        inner.appendChild(descP);
        panel.appendChild(inner);

        wrap.appendChild(h3);
        wrap.appendChild(panel);
        aboutRolesEl.appendChild(wrap);
      });
    }

    const contactHeadingEl = homeScope.querySelector('#heading-contact') as HTMLElement | null;
    renderEditorialTwoTone(
      contactHeadingEl,
      homeContent.contactHeadingSans,
      homeContent.contactHeadingSerif,
      'contact-heading__italic'
    );

    const contactCopyEl = homeScope.querySelector('.contact-copy');
    if (contactCopyEl) contactCopyEl.textContent = homeContent.contactCopy;

    const contactEmailEl = homeScope.querySelector('.contact-intro .contact-direct') as HTMLAnchorElement | null;
    if (contactEmailEl) {
      const cleanEmail = homeContent.contactEmail.trim();
      contactEmailEl.textContent = cleanEmail;
      contactEmailEl.href = `mailto:${cleanEmail}`;
    }

    const contactSubjectEl = homeScope.querySelector('#contact-subject') as HTMLInputElement | null;
    if (contactSubjectEl) {
      contactSubjectEl.placeholder = homeContent.contactSubjectPlaceholder;
    }
  }

  if (projects && projects.length > 0) {
    const masonry = document.getElementById('hero-masonry');
    if (masonry) {
      const cols = Array.from(masonry.querySelectorAll('.hero-masonry__col'));
      cols.forEach((c) => {
        c.textContent = '';
      });

      const visibleProjects = options.showUnpublished
        ? projects
        : projects.filter((p) => p.published !== false);

      const sorted = [...visibleProjects].sort((a, b) => a.cardOrder - b.cardOrder);
      sorted.forEach((project, idx) => {
        const colIndex = Math.min(cols.length - 1, Math.max(0, (project.col || 1) - 1));
        const colEl = cols[colIndex];
        if (!colEl) return;
        const normalized: PortfolioProject = {
          ...project,
          cardOrder: Number.isFinite(project.cardOrder) ? project.cardOrder : idx,
        };
        const btn = buildProjectCardElement(normalized, options.pendingMedia);
        colEl.appendChild(btn);
      });
    }
  }
}

export function saveCacheSnapshot(
  homeContent: SiteHomeContent,
  projects: PortfolioProject[]
): void {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ homeContent, projects, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeCmsProjects(projects: PortfolioProject[]): PortfolioProject[] {
  return projects.map((proj) => {
    if (proj.slug !== 'ikea-404' || !Array.isArray(proj.gallery)) return proj;
    const filtered = proj.gallery.filter(
      (item) =>
        item &&
        !String(item.src || '').includes('ikea_404_desktop_midgame.png') &&
        !/labyrinth gameplay/i.test(String(item.label || ''))
    );
    return filtered.length === proj.gallery.length ? proj : { ...proj, gallery: filtered };
  });
}

export function loadCacheSnapshot(): {
  homeContent: SiteHomeContent | null;
  projects: PortfolioProject[] | null;
} | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      homeContent: parsed?.homeContent || null,
      projects: Array.isArray(parsed?.projects) ? normalizeCmsProjects(parsed.projects) : null,
    };
  } catch {
    return null;
  }
}

export async function fetchPublishedCmsData(isAdminMode = false): Promise<{
  homeContent: SiteHomeContent | null;
  projects: PortfolioProject[] | null;
}> {
  let homeContent: SiteHomeContent | null = null;
  let projects: PortfolioProject[] | null = null;

  try {
    const contentSnap = await getDoc(doc(db, 'site_content', SITE_DOC_ID));
    if (contentSnap.exists()) {
      homeContent = contentSnap.data() as SiteHomeContent;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `site_content/${SITE_DOC_ID}`);
  }

  try {
    const q = isAdminMode
      ? query(collection(db, 'projects'), limit(40))
      : query(collection(db, 'projects'), where('published', '==', true), limit(40));
    const snap = await getDocs(q);
    if (!snap.empty) {
      projects = normalizeCmsProjects(
        snap.docs
          .map((d) => d.data() as PortfolioProject)
          .sort((a, b) => a.cardOrder - b.cardOrder)
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }

  return { homeContent, projects };
}

export async function compressImageFile(
  file: File,
  maxDimension = 1500
): Promise<PendingMediaUpload> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    el.src = dataUrl;
  });

  const ratio = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
  const height = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let output = canvas.toDataURL('image/webp', 0.86);
  if (!output.startsWith('data:image/webp')) {
    mimeType = 'image/jpeg';
    output = canvas.toDataURL('image/jpeg', 0.85);
  }

  let quality = 0.78;
  while (output.length > 780000 && quality >= 0.45) {
    output = canvas.toDataURL('image/jpeg', quality);
    mimeType = 'image/jpeg';
    quality -= 0.1;
  }

  if (output.length > 880000) {
    throw new Error('La imagen es demasiado pesada incluso tras comprimirla. Prueba con una más ligera.');
  }

  const assetId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    assetId,
    dataUrl: output,
    mimeType,
    width,
    height,
  };
}
