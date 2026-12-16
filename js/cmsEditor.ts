import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  isAuthorizedOwner,
  signInWithGoogle,
  logOutAdmin,
  subscribeAuthState,
  handleFirestoreError,
  OperationType,
} from './firebaseClient.ts';
import {
  SITE_DOC_ID,
  type SiteHomeContent,
  type PortfolioProject,
  type CardAspect,
  type PendingMediaUpload,
  type TechItem,
  type GalleryItem,
  readInitialDomState,
  applyCmsStateToDom,
  applyResolvedSrcToImg,
  setCachedMediaPreview,
  saveCacheSnapshot,
  loadCacheSnapshot,
  fetchPublishedCmsData,
  compressImageFile,
  sanitizeSlug,
  sanitizeHref,
  serializeStatementEl,
  renderStatementEl,
} from './cmsData.ts';
import { openProjectSheetByCard, refreshProjectSheetView } from './lightbox.js';

interface HeroApi {
  refreshCards: (opts?: { syncColumns?: boolean }) => void;
  resetToAllFilter: () => void;
  getActiveFilter: () => string;
}

interface EditorState {
  currentUser: User | null;
  isOwner: boolean;
  isEditing: boolean;
  isSaving: boolean;
  baselineContent: SiteHomeContent;
  baselineProjects: PortfolioProject[];
  draftContent: SiteHomeContent;
  draftProjects: PortfolioProject[];
  deletedSlugs: Set<string>;
  existingCreatedAtSite: unknown;
  existingCreatedAtProjects: Map<string, unknown>;
  pendingMedia: Map<string, PendingMediaUpload>;
  dragSlug: string | null;
}

let heroApiRef: HeroApi | null = null;
let state: EditorState | null = null;

let cmsBar: HTMLElement | null = null;
let authModal: HTMLElement | null = null;
let imageModal: HTMLElement | null = null;
let linksModal: HTMLElement | null = null;
let toastEl: HTMLElement | null = null;
let toastTimer: number | null = null;

function showToast(message: string, isError = false): void {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'cms-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.toggle('is-error', isError);
  toastEl.classList.add('is-visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl?.classList.remove('is-visible');
  }, 3800);
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeProjectPayload(
  project: PortfolioProject,
  index: number,
  ownerUid: string
): PortfolioProject {
  const cleanTags = (project.tags || []).filter((t) => t === 'dev' || t === 'design').slice(0, 5);
  if (cleanTags.length === 0) cleanTags.push('dev');

  const cleanTech: TechItem[] = (project.tech || [])
    .slice(0, 15)
    .map((t) => ({
      name: String(t.name || '').trim().slice(0, 160),
      detail: String(t.detail || '').trim().slice(0, 1200),
    }))
    .filter((t) => t.name || t.detail);

  const cleanGallery: GalleryItem[] = (project.gallery || [])
    .slice(0, 25)
    .map((g) => ({
      src: String(g.src || '').trim().slice(0, 500),
      label: String(g.label || '').trim().slice(0, 180),
      mobile: Boolean(g.mobile),
    }))
    .filter((g) => g.src);

  return {
    slug: sanitizeSlug(project.slug || project.caption),
    caption: String(project.caption || 'Untitled Project').trim().slice(0, 140) || 'Untitled Project',
    tags: cleanTags,
    aspect: (['tall', 'square', 'landscape'].includes(project.aspect) ? project.aspect : 'square') as CardAspect,
    col: Math.min(4, Math.max(1, Math.round(project.col || 1))),
    cardOrder: Math.min(999, Math.max(0, Math.round(Number.isFinite(project.cardOrder) ? project.cardOrder : index))),
    date: String(project.date || '').trim().slice(0, 60),
    role: String(project.role || '').trim().slice(0, 200),
    desc: String(project.desc || '').trim().slice(0, 3000),
    url: sanitizeHref(project.url || '', false).slice(0, 500),
    urlLabel: String(project.urlLabel || '').trim().slice(0, 80),
    secondaryUrl: sanitizeHref(project.secondaryUrl || '', false).slice(0, 500),
    secondaryUrlLabel: String(project.secondaryUrlLabel || '').trim().slice(0, 80),
    coverSrc: String(project.coverSrc || cleanGallery[0]?.src || './assets/images/home_rubearth_real_1795039883560.jpg').trim().slice(0, 500),
    coverAlt: String(project.coverAlt || '').trim().slice(0, 400),
    tech: cleanTech,
    gallery: cleanGallery,
    published: project.published !== false,
    ownerUid,
  };
}

function normalizeSiteContentPayload(content: SiteHomeContent, ownerUid: string): SiteHomeContent {
  const cleanParagraphs = (content.aboutParagraphs || [])
    .map((p) => String(p || '').trim().slice(0, 2000))
    .filter(Boolean)
    .slice(0, 10);
  if (cleanParagraphs.length === 0) cleanParagraphs.push('Multidisciplinary designer and developer.');

  const cleanRoles = (content.aboutRoles || [])
    .map((r) => ({
      title: String(r.title || '').trim().slice(0, 160),
      desc: String(r.desc || '').trim().slice(0, 2000),
    }))
    .filter((r) => r.title || r.desc)
    .slice(0, 10);
  if (cleanRoles.length === 0) {
    cleanRoles.push({ title: 'Front-End Development', desc: 'HTML, CSS, JavaScript.' });
  }

  return {
    heroLine1Sans: String(content.heroLine1Sans || 'developer').trim().slice(0, 60) || 'developer',
    heroLine1Serif: String(content.heroLine1Serif || '&').trim().slice(0, 30) || '&',
    heroLine2Serif: String(content.heroLine2Serif || 'product designer').trim().slice(0, 80) || 'product designer',
    aboutStatement: String(content.aboutStatement || 'Front-End Developer').trim().slice(0, 500) || 'Front-End Developer',
    aboutHeadingSans: String(content.aboutHeadingSans || 'about').trim().slice(0, 60) || 'about',
    aboutHeadingSerif: String(content.aboutHeadingSerif || 'me').trim().slice(0, 60) || 'me',
    linkedinUrl: sanitizeHref(content.linkedinUrl || 'https://www.linkedin.com/in/antiadiaz/', true).slice(0, 300),
    linkedinLabel: String(content.linkedinLabel || 'LinkedIn').trim().slice(0, 60) || 'LinkedIn',
    cvUrl: sanitizeHref(content.cvUrl || './assets/aistudio/Antia_Diaz_CV_589373e2.pdf', true).slice(0, 300),
    cvLabel: String(content.cvLabel || 'Download CV').trim().slice(0, 60) || 'Download CV',
    aboutParagraphs: cleanParagraphs,
    aboutRoles: cleanRoles,
    contactHeadingSans: String(content.contactHeadingSans || "let's work").trim().slice(0, 80) || "let's work",
    contactHeadingSerif: String(content.contactHeadingSerif || 'together').trim().slice(0, 60) || 'together',
    contactCopy: String(content.contactCopy || 'Available for custom web development.').trim().slice(0, 400),
    contactEmail: String(content.contactEmail || 'hola@antiadiaz.com').trim().slice(0, 120) || 'hola@antiadiaz.com',
    contactSubjectPlaceholder: String(content.contactSubjectPlaceholder || 'Web development, design, AI app...').trim().slice(0, 120),
    ownerUid,
  };
}

function syncDraftTextFromInlineDom(): void {
  if (!state || !state.isEditing) return;
  const homeScope = document.getElementById('space-home');
  if (!homeScope) return;

  const headline = homeScope.querySelector('#heading-hero');
  const w1Sans = (headline?.querySelector('.hero-line--1 .hero-word--sans')?.textContent || '').trim();
  const w1Serif = (headline?.querySelector('.hero-line--1 .hero-word--serif')?.textContent || '').trim();
  const w2Serif = (headline?.querySelector('.hero-line--2 .hero-word--serif')?.textContent || '').trim();
  if (w1Sans) state.draftContent.heroLine1Sans = w1Sans;
  if (w1Serif) state.draftContent.heroLine1Serif = w1Serif;
  if (w2Serif) state.draftContent.heroLine2Serif = w2Serif;

  const statementEl = homeScope.querySelector('.about-statement') as HTMLElement | null;
  if (statementEl) {
    if (statementEl.dataset.cmsRawEditing === '1') {
      state.draftContent.aboutStatement = (statementEl.innerText || '').trim();
    } else {
      state.draftContent.aboutStatement = serializeStatementEl(statementEl);
    }
  }

  const aboutHeadingSans = homeScope.querySelector('.cms-about-heading-sans')?.textContent;
  const aboutHeadingSerif = homeScope.querySelector('.cms-about-heading-serif')?.textContent;
  if (aboutHeadingSans !== undefined) state.draftContent.aboutHeadingSans = aboutHeadingSans.trim();
  if (aboutHeadingSerif !== undefined) state.draftContent.aboutHeadingSerif = aboutHeadingSerif.trim();

  const pEls = Array.from(homeScope.querySelectorAll('.about-content .about-copy'));
  state.draftContent.aboutParagraphs = pEls
    .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const roleWraps = Array.from(homeScope.querySelectorAll('.about-roles .about-role'));
  state.draftContent.aboutRoles = roleWraps.map((wrap) => {
    const titleInput = wrap.querySelector('.cms-role-title-input') as HTMLInputElement | null;
    const descInput = wrap.querySelector('.cms-role-desc-input') as HTMLTextAreaElement | null;
    const titleSpan = wrap.querySelector('.about-role__title');
    const descP = wrap.querySelector('.about-role__desc');
    return {
      title: (titleInput ? titleInput.value : titleSpan?.textContent || '').trim(),
      desc: (descInput ? descInput.value : descP?.textContent || '').trim(),
    };
  });

  const contactHeadingSans = homeScope.querySelector('.cms-contact-heading-sans')?.textContent;
  const contactHeadingSerif = homeScope.querySelector('.cms-contact-heading-serif')?.textContent;
  if (contactHeadingSans !== undefined) state.draftContent.contactHeadingSans = contactHeadingSans.trim();
  if (contactHeadingSerif !== undefined) state.draftContent.contactHeadingSerif = contactHeadingSerif.trim();

  const contactCopy = homeScope.querySelector('.contact-copy')?.textContent;
  if (contactCopy !== undefined) state.draftContent.contactCopy = contactCopy.trim();

  const contactEmail = homeScope.querySelector('.contact-intro .contact-direct')?.textContent;
  if (contactEmail !== undefined) state.draftContent.contactEmail = contactEmail.trim();

  const subjectPlInput = homeScope.querySelector('.cms-subject-placeholder-input') as HTMLInputElement | null;
  if (subjectPlInput) state.draftContent.contactSubjectPlaceholder = subjectPlInput.value.trim();
}

function getOrderedCardSlotsFromDom(): void {
  if (!state) return;
  const cols = Array.from(document.querySelectorAll('#hero-masonry .hero-masonry__col'));
  const colLists = cols.map((colEl) =>
    Array.from(colEl.querySelectorAll('.hero-card')).map((el) => el.getAttribute('data-slug') || '')
  );

  let orderCounter = 0;
  const maxRows = Math.max(0, ...colLists.map((list) => list.length));
  const orderMap = new Map<string, { col: number; cardOrder: number }>();

  for (let row = 0; row < maxRows; row++) {
    for (let colIdx = 0; colIdx < colLists.length; colIdx++) {
      const slug = colLists[colIdx][row];
      if (slug) {
        orderMap.set(slug, { col: colIdx + 1, cardOrder: orderCounter++ });
      }
    }
  }

  state.draftProjects.forEach((proj) => {
    const info = orderMap.get(proj.slug);
    if (info) {
      proj.col = info.col;
      proj.cardOrder = info.cardOrder;
      const cardEl = document.querySelector(`.hero-card[data-slug="${proj.slug}"]`) as HTMLElement | null;
      if (cardEl) {
        cardEl.style.setProperty('--card-i', String(info.cardOrder));
      }
    }
  });
}

function ensureAuthModal(): HTMLElement {
  if (authModal) return authModal;
  const modal = document.createElement('div');
  modal.id = 'cms-auth-modal';
  modal.className = 'cms-modal';
  modal.hidden = true;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Acceso privado de edición');

  modal.innerHTML = `
    <div class="cms-modal__dialog">
      <div class="cms-modal__header">
        <span class="cms-modal__kicker">DEV &amp; DESIGN · EDICIÓN PRIVADA</span>
        <button type="button" class="cms-modal__close" aria-label="Cerrar">&times;</button>
      </div>
      <div class="cms-modal__body" data-cms-auth-body></div>
    </div>
  `;

  modal.addEventListener('click', (e) => {
    if (e.target === modal || (e.target as HTMLElement).closest('.cms-modal__close')) {
      modal.hidden = true;
    }
  });

  document.body.appendChild(modal);
  authModal = modal;
  return modal;
}

function renderAuthModalContent(): void {
  const modal = ensureAuthModal();
  const body = modal.querySelector('[data-cms-auth-body]') as HTMLElement;
  body.textContent = '';

  const title = document.createElement('h2');
  title.className = 'cms-modal__title';

  const desc = document.createElement('p');
  desc.className = 'cms-modal__desc';

  const actions = document.createElement('div');
  actions.className = 'cms-modal__actions';

  if (!state?.currentUser) {
    title.textContent = 'Acceso de propietaria';
    desc.textContent =
      'Inicia sesión con tu cuenta de Google autorizada para activar el modo de edición de Dev & Design.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cms-btn cms-btn--primary';
    btn.textContent = 'Continuar con Google';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Conectando...';
      try {
        await signInWithGoogle();
      } catch (err) {
        console.error(err);
        showToast('No se pudo completar el inicio de sesión con Google.', true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Continuar con Google';
      }
    });
    actions.appendChild(btn);
  } else if (!state.isOwner) {
    title.textContent = 'Cuenta sin permisos';
    desc.textContent = `Has iniciado sesión como ${state.currentUser.email || 'usuario'}, pero solo la cuenta de Antía puede editar los contenidos del portfolio.`;
    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'cms-btn cms-btn--primary';
    switchBtn.textContent = 'Usar otra cuenta de Google';
    switchBtn.addEventListener('click', async () => {
      try {
        await signInWithGoogle();
      } catch (err) {
        console.error(err);
      }
    });
    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.className = 'cms-btn cms-btn--ghost';
    outBtn.textContent = 'Cerrar sesión';
    outBtn.addEventListener('click', async () => {
      await logOutAdmin();
      modal.hidden = true;
    });
    actions.appendChild(switchBtn);
    actions.appendChild(outBtn);
  } else {
    modal.hidden = true;
    return;
  }

  body.appendChild(title);
  body.appendChild(desc);
  body.appendChild(actions);
}

function openAuthModal(): void {
  renderAuthModalContent();
  if (authModal && !state?.isOwner) {
    authModal.hidden = false;
  }
}

function openImageModal(options: {
  title: string;
  currentSrc: string;
  showAspect?: boolean;
  currentAspect?: CardAspect;
  currentAlt?: string;
  onApply: (res: { src: string; aspect?: CardAspect; alt?: string }) => void;
}): void {
  if (!imageModal) {
    imageModal = document.createElement('div');
    imageModal.id = 'cms-image-modal';
    imageModal.className = 'cms-modal';
    imageModal.hidden = true;
    imageModal.setAttribute('role', 'dialog');
    imageModal.setAttribute('aria-modal', 'true');
    document.body.appendChild(imageModal);
  }

  let selectedSrc = options.currentSrc;
  let selectedAspect: CardAspect = options.currentAspect || 'square';
  let selectedAlt = options.currentAlt || '';

  imageModal.innerHTML = `
    <div class="cms-modal__dialog cms-modal__dialog--wide">
      <div class="cms-modal__header">
        <span class="cms-modal__kicker">SUSTITUIR IMAGEN</span>
        <button type="button" class="cms-modal__close" aria-label="Cerrar">&times;</button>
      </div>
      <div class="cms-modal__body">
        <h2 class="cms-modal__title" data-img-title></h2>
        <div class="cms-img-preview-wrap">
          <img class="cms-img-preview" alt="Vista previa" referrerpolicy="no-referrer" />
        </div>
        <div class="cms-field">
          <label class="cms-label">Subir nueva imagen desde tu ordenador o móvil</label>
          <input type="file" accept="image/png,image/jpeg,image/webp" class="cms-file-input" />
        </div>
        <div class="cms-field">
          <label class="cms-label">O pegar ruta local / URL externa</label>
          <input type="text" class="cms-input" data-img-url placeholder="./assets/images/... o https://..." />
        </div>
        ${
          options.showAspect
            ? `
          <div class="cms-field-row">
            <div class="cms-field">
              <label class="cms-label">Formato en el grid</label>
              <select class="cms-input" data-img-aspect>
                <option value="tall">Vertical (3:4)</option>
                <option value="square">Cuadrado (1:1)</option>
                <option value="landscape">Horizontal (4:3)</option>
              </select>
            </div>
            <div class="cms-field">
              <label class="cms-label">Texto alternativo (SEO)</label>
              <input type="text" class="cms-input" data-img-alt placeholder="Descripción breve de la imagen" />
            </div>
          </div>
        `
            : ''
        }
        <div class="cms-modal__actions">
          <button type="button" class="cms-btn cms-btn--ghost" data-img-cancel>Cancelar</button>
          <button type="button" class="cms-btn cms-btn--primary" data-img-apply>Aplicar imagen</button>
        </div>
      </div>
    </div>
  `;

  const titleEl = imageModal.querySelector('[data-img-title]') as HTMLElement;
  const previewEl = imageModal.querySelector('.cms-img-preview') as HTMLImageElement;
  const fileInput = imageModal.querySelector('.cms-file-input') as HTMLInputElement;
  const urlInput = imageModal.querySelector('[data-img-url]') as HTMLInputElement;
  const aspectSelect = imageModal.querySelector('[data-img-aspect]') as HTMLSelectElement | null;
  const altInput = imageModal.querySelector('[data-img-alt]') as HTMLInputElement | null;

  titleEl.textContent = options.title;
  urlInput.value = selectedSrc;
  applyResolvedSrcToImg(previewEl, selectedSrc, state?.pendingMedia);

  if (aspectSelect) aspectSelect.value = selectedAspect;
  if (altInput) altInput.value = selectedAlt;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file || !state) return;
    try {
      showToast('Optimizando imagen...');
      const upload = await compressImageFile(file, options.showAspect ? 1400 : 1600);
      const ref = `firestore-media://${upload.assetId}`;
      state.pendingMedia.set(upload.assetId, upload);
      setCachedMediaPreview(ref, upload.dataUrl);
      selectedSrc = ref;
      urlInput.value = ref;
      previewEl.src = upload.dataUrl;
      showToast('Imagen lista. Pulsa «Aplicar imagen».');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo procesar la imagen.', true);
    }
  });

  urlInput.addEventListener('input', () => {
    selectedSrc = urlInput.value.trim();
    if (selectedSrc) {
      applyResolvedSrcToImg(previewEl, selectedSrc, state?.pendingMedia);
    }
  });

  const close = () => {
    if (imageModal) imageModal.hidden = true;
  };

  imageModal.querySelector('.cms-modal__close')?.addEventListener('click', close);
  imageModal.querySelector('[data-img-cancel]')?.addEventListener('click', close);
  imageModal.onclick = (e) => {
    if (e.target === imageModal) close();
  };

  imageModal.querySelector('[data-img-apply]')?.addEventListener('click', () => {
    const finalSrc = urlInput.value.trim() || selectedSrc;
    if (!finalSrc) {
      showToast('Indica una imagen o sube un archivo.', true);
      return;
    }
    options.onApply({
      src: finalSrc,
      aspect: aspectSelect ? (aspectSelect.value as CardAspect) : undefined,
      alt: altInput ? altInput.value.trim() : undefined,
    });
    close();
  });

  imageModal.hidden = false;
}

function openAboutLinksModal(): void {
  if (!state) return;
  if (!linksModal) {
    linksModal = document.createElement('div');
    linksModal.id = 'cms-links-modal';
    linksModal.className = 'cms-modal';
    linksModal.hidden = true;
    linksModal.setAttribute('role', 'dialog');
    linksModal.setAttribute('aria-modal', 'true');
    document.body.appendChild(linksModal);
  }

  linksModal.innerHTML = `
    <div class="cms-modal__dialog">
      <div class="cms-modal__header">
        <span class="cms-modal__kicker">ENLACES DE ABOUT ME</span>
        <button type="button" class="cms-modal__close" aria-label="Cerrar">&times;</button>
      </div>
      <div class="cms-modal__body">
        <div class="cms-field-row">
          <div class="cms-field">
            <label class="cms-label">Texto enlace 1</label>
            <input type="text" class="cms-input" data-link1-label />
          </div>
          <div class="cms-field">
            <label class="cms-label">URL enlace 1</label>
            <input type="text" class="cms-input" data-link1-url />
          </div>
        </div>
        <div class="cms-field-row">
          <div class="cms-field">
            <label class="cms-label">Texto enlace 2 (CV)</label>
            <input type="text" class="cms-input" data-link2-label />
          </div>
          <div class="cms-field">
            <label class="cms-label">URL / Ruta archivo CV</label>
            <input type="text" class="cms-input" data-link2-url />
          </div>
        </div>
        <div class="cms-modal__actions">
          <button type="button" class="cms-btn cms-btn--ghost" data-links-cancel>Cancelar</button>
          <button type="button" class="cms-btn cms-btn--primary" data-links-save>Aplicar enlaces</button>
        </div>
      </div>
    </div>
  `;

  const l1Label = linksModal.querySelector('[data-link1-label]') as HTMLInputElement;
  const l1Url = linksModal.querySelector('[data-link1-url]') as HTMLInputElement;
  const l2Label = linksModal.querySelector('[data-link2-label]') as HTMLInputElement;
  const l2Url = linksModal.querySelector('[data-link2-url]') as HTMLInputElement;

  l1Label.value = state.draftContent.linkedinLabel;
  l1Url.value = state.draftContent.linkedinUrl;
  l2Label.value = state.draftContent.cvLabel;
  l2Url.value = state.draftContent.cvUrl;

  const close = () => {
    if (linksModal) linksModal.hidden = true;
  };

  linksModal.querySelector('.cms-modal__close')?.addEventListener('click', close);
  linksModal.querySelector('[data-links-cancel]')?.addEventListener('click', close);
  linksModal.onclick = (e) => {
    if (e.target === linksModal) close();
  };

  linksModal.querySelector('[data-links-save]')?.addEventListener('click', () => {
    if (!state) return;
    state.draftContent.linkedinLabel = l1Label.value.trim() || 'LinkedIn';
    state.draftContent.linkedinUrl = l1Url.value.trim() || 'https://www.linkedin.com/in/antiadiaz/';
    state.draftContent.cvLabel = l2Label.value.trim() || 'Download CV';
    state.draftContent.cvUrl = l2Url.value.trim() || './assets/aistudio/Antia_Diaz_CV_589373e2.pdf';

    const aboutLinks = Array.from(document.querySelectorAll('#space-home .about-intro .contact-direct')) as HTMLAnchorElement[];
    if (aboutLinks[0]) {
      aboutLinks[0].href = sanitizeHref(state.draftContent.linkedinUrl, true);
      const span = aboutLinks[0].querySelector('span');
      if (span) span.textContent = state.draftContent.linkedinLabel;
    }
    if (aboutLinks[1]) {
      aboutLinks[1].href = sanitizeHref(state.draftContent.cvUrl, true);
      const span = aboutLinks[1].querySelector('span');
      if (span) span.textContent = state.draftContent.cvLabel;
    }
    close();
  });

  linksModal.hidden = false;
}

function updateCardDomFromProject(cardEl: HTMLButtonElement, project: PortfolioProject): void {
  cardEl.className = `hero-card hero-card--${project.aspect || 'square'}`;
  cardEl.style.setProperty('--card-i', String(project.cardOrder));
  cardEl.setAttribute('data-tags', project.tags.join(' '));
  cardEl.setAttribute('data-slug', project.slug);
  cardEl.setAttribute('data-caption', project.caption);
  cardEl.setAttribute('data-date', project.date);
  cardEl.setAttribute('data-role', project.role);
  cardEl.setAttribute('data-desc', project.desc);
  cardEl.setAttribute('data-cms-published', project.published ? 'true' : 'false');

  if (project.url) cardEl.setAttribute('data-url', project.url);
  else cardEl.removeAttribute('data-url');
  if (project.urlLabel) cardEl.setAttribute('data-url-label', project.urlLabel);
  else cardEl.removeAttribute('data-url-label');
  if (project.secondaryUrl) cardEl.setAttribute('data-secondary-url', project.secondaryUrl);
  else cardEl.removeAttribute('data-secondary-url');
  if (project.secondaryUrlLabel) cardEl.setAttribute('data-secondary-url-label', project.secondaryUrlLabel);
  else cardEl.removeAttribute('data-secondary-url-label');

  cardEl.setAttribute('data-tech', JSON.stringify(project.tech));
  cardEl.setAttribute('data-gallery', JSON.stringify(project.gallery));

  const img = cardEl.querySelector('img');
  if (img) {
    img.alt = project.coverAlt || project.caption;
    applyResolvedSrcToImg(img, project.coverSrc, state?.pendingMedia);
  }
}

function clearCardEditWrappers(): void {
  const wraps = Array.from(document.querySelectorAll('#hero-masonry .cms-card-wrap'));
  wraps.forEach((wrap) => {
    const card = wrap.querySelector('.hero-card');
    if (card && wrap.parentElement) {
      wrap.parentElement.insertBefore(card, wrap);
    }
    wrap.remove();
  });
}

function decorateCardsForEditMode(): void {
  if (!state || !state.isEditing) return;
  clearCardEditWrappers();

  const cols = Array.from(document.querySelectorAll('#hero-masonry .hero-masonry__col')) as HTMLElement[];

  cols.forEach((colEl, colIdx) => {
    const cards = Array.from(colEl.querySelectorAll('.hero-card')) as HTMLButtonElement[];
    cards.forEach((card) => {
      const slug = card.getAttribute('data-slug') || '';
      const proj = state?.draftProjects.find((p) => p.slug === slug);
      if (!proj) return;

      const wrap = document.createElement('div');
      wrap.className = 'cms-card-wrap';
      if (!proj.published) wrap.classList.add('is-unpublished');
      wrap.setAttribute('draggable', 'true');
      wrap.setAttribute('data-cms-slug', slug);

      card.parentElement?.insertBefore(wrap, card);
      wrap.appendChild(card);

      const overlay = document.createElement('div');
      overlay.className = 'cms-card-overlay';

      const topRow = document.createElement('div');
      topRow.className = 'cms-card-overlay__row';

      const dragChip = document.createElement('span');
      dragChip.className = 'cms-card-drag-handle';
      dragChip.textContent = '⋮⋮ Arrastrar';

      const titleBadge = document.createElement('span');
      titleBadge.className = 'cms-card-title-badge';
      titleBadge.textContent = proj.caption + (!proj.published ? ' (Oculto)' : '');

      topRow.appendChild(dragChip);
      topRow.appendChild(titleBadge);

      const btnRow = document.createElement('div');
      btnRow.className = 'cms-card-overlay__actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'cms-mini-btn cms-mini-btn--solid';
      editBtn.textContent = 'Editar ficha';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openProjectSheetByCard(card);
      });

      const imgBtn = document.createElement('button');
      imgBtn.type = 'button';
      imgBtn.className = 'cms-mini-btn';
      imgBtn.textContent = 'Cambiar foto';
      imgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openImageModal({
          title: `Portada — ${proj.caption}`,
          currentSrc: proj.coverSrc,
          showAspect: true,
          currentAspect: proj.aspect,
          currentAlt: proj.coverAlt,
          onApply: ({ src, aspect, alt }) => {
            proj.coverSrc = src;
            if (aspect) proj.aspect = aspect;
            if (alt !== undefined) proj.coverAlt = alt;
            if (proj.gallery.length > 0 && /overview|home/i.test(proj.gallery[0].label)) {
              proj.gallery[0].src = src;
            }
            updateCardDomFromProject(card, proj);
            heroApiRef?.refreshCards();
          },
        });
      });

      const moveLeftBtn = document.createElement('button');
      moveLeftBtn.type = 'button';
      moveLeftBtn.className = 'cms-mini-btn cms-mini-btn--icon';
      moveLeftBtn.title = 'Mover a columna izquierda';
      moveLeftBtn.textContent = '←';
      moveLeftBtn.disabled = colIdx === 0;
      moveLeftBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const prevCol = cols[colIdx - 1];
        if (!prevCol) return;
        prevCol.appendChild(wrap);
        getOrderedCardSlotsFromDom();
        decorateCardsForEditMode();
        heroApiRef?.refreshCards();
      });

      const moveUpBtn = document.createElement('button');
      moveUpBtn.type = 'button';
      moveUpBtn.className = 'cms-mini-btn cms-mini-btn--icon';
      moveUpBtn.title = 'Subir';
      moveUpBtn.textContent = '↑';
      moveUpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const prev = wrap.previousElementSibling;
        if (prev) {
          colEl.insertBefore(wrap, prev);
          getOrderedCardSlotsFromDom();
          decorateCardsForEditMode();
          heroApiRef?.refreshCards();
        }
      });

      const moveDownBtn = document.createElement('button');
      moveDownBtn.type = 'button';
      moveDownBtn.className = 'cms-mini-btn cms-mini-btn--icon';
      moveDownBtn.title = 'Bajar';
      moveDownBtn.textContent = '↓';
      moveDownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = wrap.nextElementSibling;
        if (next) {
          colEl.insertBefore(next, wrap);
          getOrderedCardSlotsFromDom();
          decorateCardsForEditMode();
          heroApiRef?.refreshCards();
        }
      });

      const moveRightBtn = document.createElement('button');
      moveRightBtn.type = 'button';
      moveRightBtn.className = 'cms-mini-btn cms-mini-btn--icon';
      moveRightBtn.title = 'Mover a columna derecha';
      moveRightBtn.textContent = '→';
      moveRightBtn.disabled = colIdx === cols.length - 1;
      moveRightBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextCol = cols[colIdx + 1];
        if (!nextCol) return;
        nextCol.appendChild(wrap);
        getOrderedCardSlotsFromDom();
        decorateCardsForEditMode();
        heroApiRef?.refreshCards();
      });

      btnRow.append(editBtn, imgBtn, moveLeftBtn, moveUpBtn, moveDownBtn, moveRightBtn);
      overlay.append(topRow, btnRow);
      wrap.appendChild(overlay);

      wrap.addEventListener('dragstart', (e) => {
        if (!state) return;
        state.dragSlug = slug;
        wrap.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', slug);
        }
      });

      wrap.addEventListener('dragend', () => {
        if (state) state.dragSlug = null;
        document.querySelectorAll('.cms-card-wrap').forEach((el) => {
          el.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after');
        });
      });

      wrap.addEventListener('dragover', (e) => {
        if (!state?.dragSlug || state.dragSlug === slug) return;
        e.preventDefault();
        const rect = wrap.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        wrap.classList.toggle('is-drop-before', !after);
        wrap.classList.toggle('is-drop-after', after);
      });

      wrap.addEventListener('dragleave', () => {
        wrap.classList.remove('is-drop-before', 'is-drop-after');
      });

      wrap.addEventListener('drop', (e) => {
        if (!state?.dragSlug || state.dragSlug === slug) return;
        e.preventDefault();
        e.stopPropagation();
        const draggedWrap = document.querySelector(
          `.cms-card-wrap[data-cms-slug="${state.dragSlug}"]`
        ) as HTMLElement | null;
        if (!draggedWrap || !wrap.parentElement) return;
        const rect = wrap.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        wrap.parentElement.insertBefore(draggedWrap, after ? wrap.nextSibling : wrap);
        wrap.classList.remove('is-drop-before', 'is-drop-after');
        getOrderedCardSlotsFromDom();
        decorateCardsForEditMode();
        heroApiRef?.refreshCards();
      });
    });

    if (colEl.dataset.cmsDropBound !== '1') {
      colEl.dataset.cmsDropBound = '1';
      colEl.addEventListener('dragover', (e) => {
        if (!state?.isEditing || !state.dragSlug) return;
        e.preventDefault();
      });
      colEl.addEventListener('drop', (e) => {
        if (!state?.isEditing || !state.dragSlug) return;
        if ((e.target as HTMLElement).closest('.cms-card-wrap')) return;
        e.preventDefault();
        const draggedWrap = document.querySelector(
          `.cms-card-wrap[data-cms-slug="${state.dragSlug}"]`
        ) as HTMLElement | null;
        if (draggedWrap) {
          colEl.appendChild(draggedWrap);
          getOrderedCardSlotsFromDom();
          decorateCardsForEditMode();
          heroApiRef?.refreshCards();
        }
      });
    }
  });
}

function makeInlineEditable(el: HTMLElement | null, singleLine = true): void {
  if (!el) return;
  el.setAttribute('contenteditable', 'plaintext-only');
  el.classList.add('cms-editable-field');
  if (singleLine && el.dataset.cmsNoEnter !== '1') {
    el.dataset.cmsNoEnter = '1';
    el.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('is-cms-editing')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        el.blur();
      }
    });
  }
}

function removeInlineEditDecorations(): void {
  const homeScope = document.getElementById('space-home');
  if (!homeScope) return;
  homeScope.querySelectorAll('.cms-editable-field').forEach((el) => {
    el.removeAttribute('contenteditable');
    el.classList.remove('cms-editable-field');
  });
  homeScope.querySelectorAll('.cms-inline-toolbar, .cms-edit-only-block, .cms-role-editor-inputs, .cms-para-remove').forEach((el) => {
    el.remove();
  });
  homeScope.querySelectorAll('.about-role__trigger, .about-role__desc').forEach((el) => {
    (el as HTMLElement).hidden = false;
  });
  clearCardEditWrappers();
}

function setupInlineTextEditors(): void {
  if (!state || !state.isEditing) return;
  const homeScope = document.getElementById('space-home');
  if (!homeScope) return;

  // 1. Hero headline words
  makeInlineEditable(homeScope.querySelector('#heading-hero .hero-line--1 .hero-word--sans') as HTMLElement | null, true);
  makeInlineEditable(homeScope.querySelector('#heading-hero .hero-line--1 .hero-word--serif') as HTMLElement | null, true);
  makeInlineEditable(homeScope.querySelector('#heading-hero .hero-line--2 .hero-word--serif') as HTMLElement | null, true);

  // 2. About Statement (*italic* helper on focus/blur)
  const statementEl = homeScope.querySelector('.about-statement') as HTMLElement | null;
  if (statementEl) {
    makeInlineEditable(statementEl, false);
    if (statementEl.dataset.cmsStatementBound !== '1') {
      statementEl.dataset.cmsStatementBound = '1';
      statementEl.addEventListener('focus', () => {
        if (!state?.isEditing) return;
        const raw = serializeStatementEl(statementEl);
        statementEl.dataset.cmsRawEditing = '1';
        statementEl.innerText = raw;
      });
      statementEl.addEventListener('blur', () => {
        if (!state?.isEditing) return;
        const raw = (statementEl.innerText || '').trim();
        statementEl.dataset.cmsRawEditing = '0';
        state.draftContent.aboutStatement = raw;
        renderStatementEl(statementEl, raw);
      });
    }
  }

  // 3. About heading (editable two-part spans)
  const aboutHeading = homeScope.querySelector('#heading-about') as HTMLElement | null;
  if (aboutHeading) {
    aboutHeading.textContent = '';
    const sansSpan = document.createElement('span');
    sansSpan.className = 'cms-about-heading-sans';
    sansSpan.textContent = state.draftContent.aboutHeadingSans;
    makeInlineEditable(sansSpan, true);

    const serifEm = document.createElement('em');
    serifEm.className = 'about-heading__italic cms-about-heading-serif';
    serifEm.textContent = state.draftContent.aboutHeadingSerif;
    makeInlineEditable(serifEm, true);

    aboutHeading.appendChild(sansSpan);
    aboutHeading.appendChild(document.createTextNode(' '));
    aboutHeading.appendChild(serifEm);
  }

  // 4. About links edit button & click guard
  const aboutIntro = homeScope.querySelector('.about-intro');
  if (aboutIntro) {
    aboutIntro.querySelectorAll('.contact-direct').forEach((link) => {
      if ((link as HTMLElement).dataset.cmsLinkGuard !== '1') {
        (link as HTMLElement).dataset.cmsLinkGuard = '1';
        link.addEventListener('click', (e) => {
          if (document.body.classList.contains('is-cms-editing')) {
            e.preventDefault();
            openAboutLinksModal();
          }
        });
      }
    });
    const linksToolbar = document.createElement('div');
    linksToolbar.className = 'cms-inline-toolbar';
    const editLinksBtn = document.createElement('button');
    editLinksBtn.type = 'button';
    editLinksBtn.className = 'cms-mini-btn';
    editLinksBtn.textContent = 'Editar enlaces (LinkedIn / CV)';
    editLinksBtn.addEventListener('click', openAboutLinksModal);
    linksToolbar.appendChild(editLinksBtn);
    aboutIntro.appendChild(linksToolbar);
  }

  // 5. About paragraphs + add/remove
  const aboutContentEl = homeScope.querySelector('.about-content');
  if (aboutContentEl) {
    const renderEditableParagraphs = () => {
      if (!state) return;
      aboutContentEl.textContent = '';
      state.draftContent.aboutParagraphs.forEach((pText, idx) => {
        const pWrap = document.createElement('div');
        pWrap.className = 'cms-editable-para-wrap';

        const p = document.createElement('p');
        p.className = 'about-copy';
        p.textContent = pText;
        makeInlineEditable(p, false);
        p.addEventListener('input', () => {
          if (state) state.draftContent.aboutParagraphs[idx] = (p.textContent || '').trim();
        });
        pWrap.appendChild(p);

        if (state && state.draftContent.aboutParagraphs.length > 1) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'cms-para-remove cms-mini-btn';
          delBtn.textContent = '× Eliminar párrafo';
          delBtn.addEventListener('click', () => {
            syncDraftTextFromInlineDom();
            state?.draftContent.aboutParagraphs.splice(idx, 1);
            renderEditableParagraphs();
          });
          pWrap.appendChild(delBtn);
        }

        aboutContentEl.appendChild(pWrap);
      });

      if (state.draftContent.aboutParagraphs.length < 10) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'cms-mini-btn cms-edit-only-block';
        addBtn.textContent = '+ Añadir párrafo';
        addBtn.addEventListener('click', () => {
          syncDraftTextFromInlineDom();
          state?.draftContent.aboutParagraphs.push('Nuevo párrafo sobre tu experiencia...');
          renderEditableParagraphs();
        });
        aboutContentEl.appendChild(addBtn);
      }
    };
    renderEditableParagraphs();
  }

  // 6. About Roles / Skills (clean inputs replacing <button> nesting quirks)
  const aboutRolesEl = homeScope.querySelector('.about-roles');
  if (aboutRolesEl) {
    const renderEditableRoles = () => {
      if (!state) return;
      aboutRolesEl.querySelectorAll('.cms-edit-only-block, .cms-role-editor-inputs').forEach((el) => el.remove());

      const existingRoles = Array.from(aboutRolesEl.querySelectorAll('.about-role'));
      existingRoles.forEach((el) => el.remove());

      state.draftContent.aboutRoles.forEach((role, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'about-role is-open';

        const h3 = document.createElement('h3');
        h3.className = 'about-role__heading';

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'about-role__trigger';
        trigger.hidden = true;
        h3.appendChild(trigger);

        const editorHeader = document.createElement('div');
        editorHeader.className = 'cms-role-editor-inputs cms-role-editor-inputs--head';

        const titleInput = document.createElement('input');
        titleInput.type = 'text';
        titleInput.className = 'cms-role-title-input';
        titleInput.value = role.title;
        titleInput.placeholder = 'Título del área o disciplina';
        titleInput.addEventListener('input', () => {
          if (state) state.draftContent.aboutRoles[idx].title = titleInput.value;
        });
        editorHeader.appendChild(titleInput);

        if (state && state.draftContent.aboutRoles.length > 1) {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'cms-mini-btn';
          rmBtn.textContent = '×';
          rmBtn.title = 'Eliminar bloque';
          rmBtn.addEventListener('click', () => {
            syncDraftTextFromInlineDom();
            state?.draftContent.aboutRoles.splice(idx, 1);
            renderEditableRoles();
          });
          editorHeader.appendChild(rmBtn);
        }

        h3.appendChild(editorHeader);

        const panel = document.createElement('div');
        panel.className = 'about-role__panel';
        const inner = document.createElement('div');
        inner.className = 'about-role__panel-inner';

        const descInput = document.createElement('textarea');
        descInput.className = 'cms-role-desc-input';
        descInput.rows = 4;
        descInput.value = role.desc;
        descInput.placeholder = 'Descripción de herramientas y habilidades';
        descInput.addEventListener('input', () => {
          if (state) state.draftContent.aboutRoles[idx].desc = descInput.value;
        });
        inner.appendChild(descInput);
        panel.appendChild(inner);

        wrap.appendChild(h3);
        wrap.appendChild(panel);
        aboutRolesEl.appendChild(wrap);
      });

      if (state.draftContent.aboutRoles.length < 10) {
        const addRoleWrap = document.createElement('div');
        addRoleWrap.className = 'cms-edit-only-block cms-roles-add-row';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'cms-mini-btn';
        addBtn.textContent = '+ Añadir disciplina';
        addBtn.addEventListener('click', () => {
          syncDraftTextFromInlineDom();
          state?.draftContent.aboutRoles.push({
            title: 'Nueva área / especialidad',
            desc: 'Describe aquí las herramientas, tecnologías o metodologías.',
          });
          renderEditableRoles();
        });
        addRoleWrap.appendChild(addBtn);
        aboutRolesEl.appendChild(addRoleWrap);
      }
    };
    renderEditableRoles();
  }

  // 7. Contact section
  const contactHeading = homeScope.querySelector('#heading-contact') as HTMLElement | null;
  if (contactHeading) {
    contactHeading.textContent = '';
    const cSans = document.createElement('span');
    cSans.className = 'cms-contact-heading-sans';
    cSans.textContent = state.draftContent.contactHeadingSans;
    makeInlineEditable(cSans, true);

    const cSerif = document.createElement('em');
    cSerif.className = 'contact-heading__italic cms-contact-heading-serif';
    cSerif.textContent = state.draftContent.contactHeadingSerif;
    makeInlineEditable(cSerif, true);

    contactHeading.appendChild(cSans);
    contactHeading.appendChild(document.createTextNode(' '));
    contactHeading.appendChild(cSerif);
  }

  makeInlineEditable(homeScope.querySelector('.contact-copy') as HTMLElement | null, false);

  const contactEmail = homeScope.querySelector('.contact-intro .contact-direct') as HTMLAnchorElement | null;
  if (contactEmail) {
    makeInlineEditable(contactEmail, true);
    if (contactEmail.dataset.cmsMailGuard !== '1') {
      contactEmail.dataset.cmsMailGuard = '1';
      contactEmail.addEventListener('click', (e) => {
        if (document.body.classList.contains('is-cms-editing')) e.preventDefault();
      });
    }
  }

  const subjectField = homeScope.querySelector('#contact-subject')?.parentElement;
  if (subjectField) {
    const subjToolbar = document.createElement('div');
    subjToolbar.className = 'cms-edit-only-block cms-subject-editor';
    subjToolbar.innerHTML = `<label class="cms-label">Placeholder del asunto:</label>`;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'cms-input cms-subject-placeholder-input';
    input.value = state.draftContent.contactSubjectPlaceholder;
    input.addEventListener('input', () => {
      const targetInput = document.getElementById('contact-subject') as HTMLInputElement | null;
      if (targetInput) targetInput.placeholder = input.value;
      if (state) state.draftContent.contactSubjectPlaceholder = input.value;
    });
    subjToolbar.appendChild(input);
    subjectField.appendChild(subjToolbar);
  }
}

function setupLightboxInlineEditor(card: HTMLButtonElement): void {
  if (!state || !state.isEditing) return;
  const sheet = document.getElementById('hero-lightbox-sheet');
  const details = sheet?.querySelector('.hero-lightbox__details') as HTMLElement | null;
  const mediaStack = document.getElementById('hero-lightbox-media-stack');
  if (!sheet || !details || !mediaStack) return;

  const slug = card.getAttribute('data-slug') || '';
  const project = state.draftProjects.find((p) => p.slug === slug);
  if (!project) return;

  // Clean previous injected editor controls
  sheet.querySelectorAll('.cms-sheet-controls, .cms-shot-toolbar, .cms-tech-add-row, .cms-tech-remove, .cms-links-editor').forEach((el) => el.remove());

  const header = sheet.querySelector('.hero-lightbox__sheet-header');
  const titleEl = document.getElementById('hero-lightbox-sheet-title') as HTMLElement | null;
  if (header && titleEl) {
    // Allow direct title editing via clean input matching the editorial headline
    const existingInput = header.querySelector('.cms-sheet-title-input');
    existingInput?.remove();
    titleEl.hidden = true;

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cms-sheet-title-wrap cms-sheet-controls';
    const titleLabel = document.createElement('span');
    titleLabel.className = 'cms-sheet-mini-label';
    titleLabel.textContent = 'TÍTULO DEL PROYECTO (LA ÚLTIMA PALABRA SE MUESTRA EN CURSIVA)';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'cms-sheet-title-input';
    titleInput.value = project.caption;
    titleInput.addEventListener('input', () => {
      project.caption = titleInput.value;
      card.setAttribute('data-caption', titleInput.value);
      const badge = card.parentElement?.querySelector('.cms-card-title-badge');
      if (badge) badge.textContent = titleInput.value + (!project.published ? ' (Oculto)' : '');
    });
    titleWrap.append(titleLabel, titleInput);
    header.insertBefore(titleWrap, titleEl);
  }

  // Right-side metadata bar: Tags, visibility, delete
  const topControls = document.createElement('div');
  topControls.className = 'cms-sheet-controls cms-sheet-meta-bar';

  const tagsWrap = document.createElement('div');
  tagsWrap.className = 'cms-tag-checks';
  (['dev', 'design'] as const).forEach((tagVal) => {
    const lbl = document.createElement('label');
    lbl.className = 'cms-check-label';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = project.tags.includes(tagVal);
    cb.addEventListener('change', () => {
      const next = new Set(project.tags);
      if (cb.checked) next.add(tagVal);
      else if (next.size > 1) next.delete(tagVal);
      else cb.checked = true;
      project.tags = Array.from(next);
      card.setAttribute('data-tags', project.tags.join(' '));
    });
    lbl.append(cb, document.createTextNode(tagVal.toUpperCase()));
    tagsWrap.appendChild(lbl);
  });

  const visLbl = document.createElement('label');
  visLbl.className = 'cms-check-label';
  const visCb = document.createElement('input');
  visCb.type = 'checkbox';
  visCb.checked = project.published !== false;
  visCb.addEventListener('change', () => {
    project.published = visCb.checked;
    card.setAttribute('data-cms-published', project.published ? 'true' : 'false');
    card.closest('.cms-card-wrap')?.classList.toggle('is-unpublished', !project.published);
  });
  visLbl.append(visCb, document.createTextNode('Visible'));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'cms-mini-btn cms-mini-btn--danger';
  delBtn.textContent = 'Eliminar proyecto';
  let confirmArmed = false;
  delBtn.addEventListener('click', () => {
    if (!confirmArmed) {
      confirmArmed = true;
      delBtn.textContent = '¿Seguro? Pulsa otra vez';
      window.setTimeout(() => {
        confirmArmed = false;
        delBtn.textContent = 'Eliminar proyecto';
      }, 3500);
      return;
    }
    if (!state) return;
    state.draftProjects = state.draftProjects.filter((p) => p.slug !== project.slug);
    state.deletedSlugs.add(project.slug);
    card.closest('.cms-card-wrap')?.remove();
    document.getElementById('hero-lightbox-close')?.click();
    getOrderedCardSlotsFromDom();
    decorateCardsForEditMode();
    heroApiRef?.refreshCards();
    showToast('Proyecto eliminado del borrador. Pulsa «Guardar cambios» para confirmar.');
  });

  topControls.append(tagsWrap, visLbl, delBtn);
  details.prepend(topControls);

  // Description editable
  const descEl = document.getElementById('hero-lightbox-sheet-desc') as HTMLElement | null;
  if (descEl) {
    descEl.hidden = false;
    if (!project.desc) descEl.textContent = '';
    makeInlineEditable(descEl, false);
    descEl.setAttribute('data-placeholder', 'Escribe la descripción del proyecto...');
    if (descEl.dataset.cmsBound !== '1') {
      descEl.dataset.cmsBound = '1';
      descEl.addEventListener('input', () => {
        project.desc = (descEl.textContent || '').trim();
        card.setAttribute('data-desc', project.desc);
      });
    }
  }

  // Date & Role editable
  const dateRow = document.getElementById('hero-lightbox-date-row');
  const dateEl = document.getElementById('hero-lightbox-sheet-date') as HTMLElement | null;
  if (dateRow && dateEl) {
    dateRow.hidden = false;
    makeInlineEditable(dateEl, true);
    dateEl.setAttribute('data-placeholder', 'Año o rango');
    if (dateEl.dataset.cmsBound !== '1') {
      dateEl.dataset.cmsBound = '1';
      dateEl.addEventListener('input', () => {
        project.date = (dateEl.textContent || '').trim();
        card.setAttribute('data-date', project.date);
      });
    }
  }

  const roleRow = document.getElementById('hero-lightbox-role-row');
  const roleEl = document.getElementById('hero-lightbox-sheet-role') as HTMLElement | null;
  if (roleRow && roleEl) {
    roleRow.hidden = false;
    makeInlineEditable(roleEl, true);
    roleEl.setAttribute('data-placeholder', 'Rol en el proyecto');
    if (roleEl.dataset.cmsBound !== '1') {
      roleEl.dataset.cmsBound = '1';
      roleEl.addEventListener('input', () => {
        project.role = (roleEl.textContent || '').trim();
        card.setAttribute('data-role', project.role);
      });
    }
  }

  // Tech items editable
  const techRow = document.getElementById('hero-lightbox-tech-row');
  const techList = document.getElementById('hero-lightbox-sheet-tech');
  if (techRow && techList) {
    techRow.hidden = false;
    const renderEditableTech = () => {
      techList.textContent = '';
      project.tech.forEach((t, idx) => {
        const li = document.createElement('li');
        li.className = 'hero-lightbox__tech-item cms-tech-editable-item';

        const nameEl = document.createElement('span');
        nameEl.className = 'hero-lightbox__tech-name';
        nameEl.textContent = t.name;
        makeInlineEditable(nameEl, true);
        nameEl.addEventListener('input', () => {
          project.tech[idx].name = (nameEl.textContent || '').trim();
          card.setAttribute('data-tech', JSON.stringify(project.tech));
        });

        const detailEl = document.createElement('span');
        detailEl.className = 'hero-lightbox__tech-detail';
        detailEl.textContent = t.detail;
        makeInlineEditable(detailEl, false);
        detailEl.addEventListener('input', () => {
          project.tech[idx].detail = (detailEl.textContent || '').trim();
          card.setAttribute('data-tech', JSON.stringify(project.tech));
        });

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'cms-mini-btn cms-tech-remove';
        rmBtn.textContent = '× Eliminar';
        rmBtn.addEventListener('click', () => {
          project.tech.splice(idx, 1);
          card.setAttribute('data-tech', JSON.stringify(project.tech));
          renderEditableTech();
        });

        li.append(nameEl, detailEl, rmBtn);
        techList.appendChild(li);
      });

      if (project.tech.length < 15) {
        const addRow = document.createElement('div');
        addRow.className = 'cms-tech-add-row cms-sheet-controls';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'cms-mini-btn';
        addBtn.textContent = '+ Añadir tecnología / punto';
        addBtn.addEventListener('click', () => {
          project.tech.push({ name: 'Nueva tecnología', detail: 'Detalle breve de implementación' });
          card.setAttribute('data-tech', JSON.stringify(project.tech));
          renderEditableTech();
        });
        addRow.appendChild(addBtn);
        techList.appendChild(addRow);
      }
    };
    renderEditableTech();
  }

  // Links editor (primary & secondary CTAs)
  const actionsWrap = details.querySelector('.hero-lightbox__actions');
  if (actionsWrap) {
    const linksEditor = document.createElement('div');
    linksEditor.className = 'cms-links-editor cms-sheet-controls';
    linksEditor.innerHTML = `
      <span class="hero-lightbox__meta-label">ENLACES DEL PROYECTO</span>
      <div class="cms-links-grid">
        <input type="text" class="cms-input cms-input--dark" data-p-url-lbl placeholder="Texto botón principal (ej. Visit live website)" />
        <input type="text" class="cms-input cms-input--dark" data-p-url placeholder="URL principal (https://...)" />
        <input type="text" class="cms-input cms-input--dark" data-s-url-lbl placeholder="Texto botón secundario (opcional)" />
        <input type="text" class="cms-input cms-input--dark" data-s-url placeholder="URL secundaria (opcional)" />
      </div>
    `;
    const pLbl = linksEditor.querySelector('[data-p-url-lbl]') as HTMLInputElement;
    const pUrl = linksEditor.querySelector('[data-p-url]') as HTMLInputElement;
    const sLbl = linksEditor.querySelector('[data-s-url-lbl]') as HTMLInputElement;
    const sUrl = linksEditor.querySelector('[data-s-url]') as HTMLInputElement;

    pLbl.value = project.urlLabel;
    pUrl.value = project.url;
    sLbl.value = project.secondaryUrlLabel;
    sUrl.value = project.secondaryUrl;

    const syncUrls = () => {
      project.urlLabel = pLbl.value.trim();
      project.url = pUrl.value.trim();
      project.secondaryUrlLabel = sLbl.value.trim();
      project.secondaryUrl = sUrl.value.trim();
      if (project.url) card.setAttribute('data-url', project.url);
      else card.removeAttribute('data-url');
      if (project.urlLabel) card.setAttribute('data-url-label', project.urlLabel);
      else card.removeAttribute('data-url-label');
      if (project.secondaryUrl) card.setAttribute('data-secondary-url', project.secondaryUrl);
      else card.removeAttribute('data-secondary-url');
      if (project.secondaryUrlLabel) card.setAttribute('data-secondary-url-label', project.secondaryUrlLabel);
      else card.removeAttribute('data-secondary-url-label');

      const mainA = document.getElementById('hero-lightbox-sheet-link') as HTMLAnchorElement | null;
      const secA = document.getElementById('hero-lightbox-sheet-secondary-link') as HTMLAnchorElement | null;
      if (mainA) {
        mainA.hidden = !project.url;
        if (project.url) mainA.href = sanitizeHref(project.url);
        const span = mainA.querySelector('span');
        if (span) span.textContent = project.urlLabel || 'Visit live website';
      }
      if (secA) {
        secA.hidden = !project.secondaryUrl;
        if (project.secondaryUrl) secA.href = sanitizeHref(project.secondaryUrl);
        const span = secA.querySelector('span');
        if (span) span.textContent = project.secondaryUrlLabel || 'Open prototype';
      }
    };

    [pLbl, pUrl, sLbl, sUrl].forEach((el) => el.addEventListener('input', syncUrls));
    actionsWrap.parentElement?.insertBefore(linksEditor, actionsWrap);
  }

  // Left media stack gallery editor
  const figures = Array.from(mediaStack.querySelectorAll('.hero-lightbox__shot'));
  figures.forEach((fig, idx) => {
    const slide = project.gallery[idx];
    if (!slide) return;

    const bar = document.createElement('div');
    bar.className = 'cms-shot-toolbar';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'cms-input cms-input--dark cms-shot-label-input';
    labelInput.value = slide.label;
    labelInput.placeholder = 'Pie de imagen';
    labelInput.addEventListener('input', () => {
      slide.label = labelInput.value;
      card.setAttribute('data-gallery', JSON.stringify(project.gallery));
      const cap = fig.querySelector('.hero-lightbox__shot-caption');
      if (cap) cap.textContent = `${String(idx + 1).padStart(2, '0')} / ${slide.label}`;
    });

    const mobileLbl = document.createElement('label');
    mobileLbl.className = 'cms-check-label';
    const mobileCb = document.createElement('input');
    mobileCb.type = 'checkbox';
    mobileCb.checked = Boolean(slide.mobile);
    mobileCb.addEventListener('change', () => {
      slide.mobile = mobileCb.checked;
      card.setAttribute('data-gallery', JSON.stringify(project.gallery));
      refreshProjectSheetView(card);
    });
    mobileLbl.append(mobileCb, document.createTextNode('Móvil'));

    const replaceBtn = document.createElement('button');
    replaceBtn.type = 'button';
    replaceBtn.className = 'cms-mini-btn';
    replaceBtn.textContent = 'Sustituir';
    replaceBtn.addEventListener('click', () => {
      openImageModal({
        title: `${project.caption} — Captura ${idx + 1}`,
        currentSrc: slide.src,
        showAspect: false,
        onApply: ({ src }) => {
          slide.src = src;
          card.setAttribute('data-gallery', JSON.stringify(project.gallery));
          refreshProjectSheetView(card);
        },
      });
    });

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'cms-mini-btn cms-mini-btn--icon';
    upBtn.textContent = '↑';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => {
      if (idx === 0) return;
      [project.gallery[idx - 1], project.gallery[idx]] = [project.gallery[idx], project.gallery[idx - 1]];
      card.setAttribute('data-gallery', JSON.stringify(project.gallery));
      refreshProjectSheetView(card);
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'cms-mini-btn cms-mini-btn--icon';
    downBtn.textContent = '↓';
    downBtn.disabled = idx === project.gallery.length - 1;
    downBtn.addEventListener('click', () => {
      if (idx >= project.gallery.length - 1) return;
      [project.gallery[idx + 1], project.gallery[idx]] = [project.gallery[idx], project.gallery[idx + 1]];
      card.setAttribute('data-gallery', JSON.stringify(project.gallery));
      refreshProjectSheetView(card);
    });

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'cms-mini-btn cms-mini-btn--danger';
    rmBtn.textContent = '×';
    rmBtn.title = 'Eliminar imagen';
    rmBtn.addEventListener('click', () => {
      project.gallery.splice(idx, 1);
      card.setAttribute('data-gallery', JSON.stringify(project.gallery));
      refreshProjectSheetView(card);
    });

    bar.append(labelInput, mobileLbl, replaceBtn, upBtn, downBtn, rmBtn);
    fig.appendChild(bar);
  });

  if (project.gallery.length < 25) {
    const addShotBtn = document.createElement('button');
    addShotBtn.type = 'button';
    addShotBtn.className = 'cms-btn cms-btn--ghost cms-shot-toolbar';
    addShotBtn.textContent = '+ Añadir nueva imagen a la galería';
    addShotBtn.addEventListener('click', () => {
      openImageModal({
        title: `${project.caption} — Nueva captura`,
        currentSrc: '',
        showAspect: false,
        onApply: ({ src }) => {
          project.gallery.push({
            src,
            label: `Captura ${project.gallery.length + 1}`,
            mobile: false,
          });
          card.setAttribute('data-gallery', JSON.stringify(project.gallery));
          refreshProjectSheetView(card);
        },
      });
    });
    mediaStack.appendChild(addShotBtn);
  }
}

function addNewProjectCard(): void {
  if (!state || !state.isEditing) return;
  const newSlug = `proyecto-${Date.now().toString(36)}`;
  const newProject: PortfolioProject = {
    slug: newSlug,
    caption: 'Nuevo Proyecto',
    tags: ['dev'],
    aspect: 'square',
    col: 1,
    cardOrder: state.draftProjects.length,
    date: String(new Date().getFullYear()),
    role: 'Front-End Development & UI/UX Design',
    desc: 'Describe aquí los objetivos, la arquitectura y el resultado de este proyecto.',
    url: '',
    urlLabel: 'Visit live website',
    secondaryUrl: '',
    secondaryUrlLabel: '',
    coverSrc: './assets/images/home_rubearth_real_1795039883560.jpg',
    coverAlt: 'Nuevo proyecto de portfolio',
    tech: [{ name: 'HTML5, CSS3 & JavaScript', detail: 'Desarrollo a medida responsive' }],
    gallery: [
      {
        src: './assets/images/home_rubearth_real_1795039883560.jpg',
        label: 'Vista general',
        mobile: false,
      },
    ],
    published: true,
  };

  state.draftProjects.push(newProject);
  const col1 = document.querySelector('#hero-masonry .hero-masonry__col--1');
  if (col1) {
    const card = document.createElement('button') as HTMLButtonElement;
    card.type = 'button';
    updateCardDomFromProject(card, newProject);
    col1.appendChild(card);
    getOrderedCardSlotsFromDom();
    decorateCardsForEditMode();
    heroApiRef?.refreshCards();
    openProjectSheetByCard(card);
  }
}

function enterEditMode(): void {
  if (!state || !state.isOwner || state.isEditing) return;
  state.isEditing = true;
  state.draftContent = deepClone(state.baselineContent);
  state.draftProjects = deepClone(state.baselineProjects);
  state.deletedSlugs.clear();

  heroApiRef?.resetToAllFilter();

  // Render full list including hidden projects so Antía can unhide or edit them
  applyCmsStateToDom(state.draftContent, state.draftProjects, {
    showUnpublished: true,
    pendingMedia: state.pendingMedia,
  });
  heroApiRef?.refreshCards();

  document.body.classList.add('is-cms-editing');
  setupInlineTextEditors();
  decorateCardsForEditMode();
  renderCmsBar();
}

function discardEditMode(): void {
  if (!state || !state.isEditing) return;
  state.isEditing = false;
  state.pendingMedia.clear();
  state.deletedSlugs.clear();

  removeInlineEditDecorations();
  document.body.classList.remove('is-cms-editing');

  applyCmsStateToDom(state.baselineContent, state.baselineProjects, {
    showUnpublished: false,
  });
  heroApiRef?.refreshCards({ syncColumns: true });
  renderCmsBar();
  showToast('Borrador descartado.');
}

async function saveAllChanges(): Promise<void> {
  if (!state || !state.isOwner || !state.isEditing || !state.currentUser || state.isSaving) return;
  state.isSaving = true;
  renderCmsBar();

  try {
    syncDraftTextFromInlineDom();
    getOrderedCardSlotsFromDom();

    const ownerUid = state.currentUser.uid;

    // 1. Upload any newly picked images into media_assets/{assetId}
    for (const [assetId, upload] of state.pendingMedia.entries()) {
      try {
        await setDoc(doc(db, 'media_assets', assetId), {
          dataUrl: upload.dataUrl,
          mimeType: upload.mimeType,
          width: upload.width,
          height: upload.height,
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `media_assets/${assetId}`);
      }
    }

    // 2. Save home_dev_design content document
    const cleanHome = normalizeSiteContentPayload(state.draftContent, ownerUid);
    if (!state.existingCreatedAtSite) {
      const existingSnap = await getDoc(doc(db, 'site_content', SITE_DOC_ID));
      if (existingSnap.exists()) {
        state.existingCreatedAtSite = existingSnap.data()?.createdAt || null;
      }
    }

    const homeWritePayload = {
      ...cleanHome,
      createdAt: state.existingCreatedAtSite || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'site_content', SITE_DOC_ID), homeWritePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `site_content/${SITE_DOC_ID}`);
    }

    // 3. Batch write all active projects + deletes
    const batch = writeBatch(db);
    const normalizedProjects: PortfolioProject[] = [];

    for (let i = 0; i < state.draftProjects.length; i++) {
      const cleanProj = normalizeProjectPayload(state.draftProjects[i], i, ownerUid);
      normalizedProjects.push(cleanProj);

      let prevCreated = state.existingCreatedAtProjects.get(cleanProj.slug);
      if (!prevCreated) {
        const snap = await getDoc(doc(db, 'projects', cleanProj.slug));
        if (snap.exists()) {
          prevCreated = snap.data()?.createdAt || null;
          if (prevCreated) state.existingCreatedAtProjects.set(cleanProj.slug, prevCreated);
        }
      }

      batch.set(doc(db, 'projects', cleanProj.slug), {
        ...cleanProj,
        createdAt: prevCreated || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const delSlug of state.deletedSlugs) {
      if (!normalizedProjects.some((p) => p.slug === delSlug)) {
        batch.delete(doc(db, 'projects', delSlug));
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'projects');
    }

    // Also delete individual if batch had none/success sync
    state.baselineContent = deepClone(cleanHome);
    state.baselineProjects = deepClone(normalizedProjects);
    state.pendingMedia.clear();
    state.deletedSlugs.clear();
    state.isEditing = false;

    saveCacheSnapshot(state.baselineContent, state.baselineProjects);

    removeInlineEditDecorations();
    document.body.classList.remove('is-cms-editing');
    applyCmsStateToDom(state.baselineContent, state.baselineProjects, { showUnpublished: false });
    heroApiRef?.refreshCards({ syncColumns: true });

    showToast('¡Cambios guardados y publicados!');
  } catch (err) {
    console.error(err);
    showToast('Error al guardar los cambios en Firebase.', true);
  } finally {
    if (state) state.isSaving = false;
    renderCmsBar();
  }
}

function renderCmsBar(): void {
  if (!state) return;

  if (!state.isOwner) {
    if (cmsBar) cmsBar.hidden = true;
    return;
  }

  if (!cmsBar) {
    cmsBar = document.createElement('aside');
    cmsBar.className = 'cms-bar';
    cmsBar.setAttribute('aria-label', 'Barra de edición de contenidos');
    document.body.appendChild(cmsBar);
  }

  cmsBar.hidden = false;
  cmsBar.textContent = '';

  const label = document.createElement('span');
  label.className = 'cms-bar__status';

  if (!state.isEditing) {
    label.textContent = state.currentUser?.email || 'Propietaria';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'cms-btn cms-btn--primary';
    editBtn.textContent = 'Editar contenidos';
    editBtn.addEventListener('click', enterEditMode);

    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.className = 'cms-btn cms-btn--ghost';
    outBtn.textContent = 'Cerrar sesión';
    outBtn.addEventListener('click', async () => {
      await logOutAdmin();
      showToast('Sesión cerrada.');
    });

    cmsBar.append(label, editBtn, outBtn);
  } else {
    label.textContent = 'Editando Dev & Design · Arrastra proyectos para reordenar';

    const addProjBtn = document.createElement('button');
    addProjBtn.type = 'button';
    addProjBtn.className = 'cms-btn cms-btn--ghost';
    addProjBtn.textContent = '+ Nuevo proyecto';
    addProjBtn.disabled = state.isSaving;
    addProjBtn.addEventListener('click', addNewProjectCard);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'cms-btn cms-btn--ghost';
    cancelBtn.textContent = 'Descartar';
    cancelBtn.disabled = state.isSaving;
    cancelBtn.addEventListener('click', discardEditMode);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'cms-btn cms-btn--primary';
    saveBtn.textContent = state.isSaving ? 'Guardando...' : 'Guardar cambios';
    saveBtn.disabled = state.isSaving;
    saveBtn.addEventListener('click', () => {
      void saveAllChanges();
    });

    cmsBar.append(label, addProjBtn, cancelBtn, saveBtn);
  }
}

export async function initCms(heroApi: HeroApi): Promise<void> {
  heroApiRef = heroApi;
  const initialDom = readInitialDomState();

  state = {
    currentUser: null,
    isOwner: false,
    isEditing: false,
    isSaving: false,
    baselineContent: deepClone(initialDom.homeContent),
    baselineProjects: deepClone(initialDom.projects),
    draftContent: deepClone(initialDom.homeContent),
    draftProjects: deepClone(initialDom.projects),
    deletedSlugs: new Set<string>(),
    existingCreatedAtSite: null,
    existingCreatedAtProjects: new Map<string, unknown>(),
    pendingMedia: new Map<string, PendingMediaUpload>(),
    dragSlug: null,
  };

  // Instant 0ms hydration from cache if available
  const cached = loadCacheSnapshot();
  if (cached && (cached.homeContent || (cached.projects && cached.projects.length > 0))) {
    if (cached.homeContent) state.baselineContent = cached.homeContent;
    if (cached.projects && cached.projects.length > 0) state.baselineProjects = cached.projects;
    applyCmsStateToDom(cached.homeContent, cached.projects, { showUnpublished: false });
    heroApiRef?.refreshCards({ syncColumns: true });
  }

  // Bind footer admin trigger, #admin hash, and Alt+Shift+E shortcut
  const footerTrigger = document.getElementById('cms-footer-trigger');
  footerTrigger?.addEventListener('click', openAuthModal);

  const checkAdminRoute = () => {
    const hash = window.location.hash.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    if (hash === '#admin' || params.get('admin') === '1') {
      openAuthModal();
    }
  };
  checkAdminRoute();
  window.addEventListener('hashchange', checkAdminRoute);

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      if (state?.isOwner && !state.isEditing) {
        enterEditMode();
      } else {
        openAuthModal();
      }
    }
  });

  // Listen to lightbox sheet renders during Edit Mode
  document.addEventListener('lightbox:sheetpopulated', (e) => {
    if (!state?.isEditing) return;
    const detail = (e as CustomEvent).detail as { card?: HTMLButtonElement };
    if (detail?.card) {
      setupLightboxInlineEditor(detail.card);
    }
  });

  // Auth listener
  subscribeAuthState(async (user) => {
    if (!state) return;
    state.currentUser = user;
    state.isOwner = isAuthorizedOwner(user);

    if (!state.isOwner && state.isEditing) {
      discardEditMode();
    }

    if (state.isOwner && authModal && !authModal.hidden) {
      authModal.hidden = true;
    } else if (authModal && !authModal.hidden) {
      renderAuthModalContent();
    }

    if (state.isOwner) {
      try {
        const adminData = await fetchPublishedCmsData(true);
        if (adminData.homeContent) {
          state.baselineContent = adminData.homeContent;
          state.existingCreatedAtSite = adminData.homeContent.createdAt || null;
        }
        if (adminData.projects && adminData.projects.length > 0) {
          state.baselineProjects = adminData.projects;
          adminData.projects.forEach((p) => {
            if (p.createdAt) state?.existingCreatedAtProjects.set(p.slug, p.createdAt);
          });
        }
      } catch (err) {
        console.error(err);
      }
    }

    renderCmsBar();
  });

  // Fetch live published content from Firestore for all visitors
  try {
    const remote = await fetchPublishedCmsData(false);
    if (remote.homeContent || (remote.projects && remote.projects.length > 0)) {
      if (remote.homeContent) {
        state.baselineContent = remote.homeContent;
        state.existingCreatedAtSite = remote.homeContent.createdAt || null;
      }
      if (remote.projects && remote.projects.length > 0) {
        state.baselineProjects = remote.projects;
        remote.projects.forEach((p) => {
          if (p.createdAt) state?.existingCreatedAtProjects.set(p.slug, p.createdAt);
        });
      }
      saveCacheSnapshot(state.baselineContent, state.baselineProjects);
      if (!state.isEditing) {
        applyCmsStateToDom(state.baselineContent, state.baselineProjects, { showUnpublished: false });
        heroApiRef?.refreshCards({ syncColumns: true });
      }
    }
  } catch (err) {
    console.error(err);
  }
}
