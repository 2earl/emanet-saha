import { card, facts, pageHead, split, stat, stats } from './dash';
import { PROVINCES } from './provinces';
import type {
  Acceptance,
  AgentDocument,
  AgentJourney,
  JourneyPhase,
  JourneyStepKey,
  AgentRequest,
  AgreementBundle,
  AgreementText,
  DocumentKind,
  ErasureView,
  InfoSubject,
} from './core';
import { DOCUMENT_KINDS, TAX_CLASSES } from './core';
import type {
  AgentProfile,
  ClaimDetails,
  Earnings,
  EvidenceKind,
  Hunt,
  HuntArea,
  MyClaim,
  PayoutChange,
  PayoutDocumentView,
  TaxClass,
  TicketThread,
  Ticket,
} from './core';
import { fileSize, MAX_FILE_BYTES, MAX_FILES } from './attachments';
import { MAX_DOCUMENT_BYTES, MAX_PHOTO_BYTES } from './evidence';
import { currentLocale, languageSwitcher, translate } from './i18n';
import { dateText, dateTimeText, isoTurkey } from './dates';
import { icon, scene, type IconName } from './icons';

/**
 * Server-rendered pages, for phones first. Every dynamic value goes through `esc`, and data
 * (plates, addresses, amounts) is marked translate="no" so the language engine leaves it alone.
 * The only script is /app.js, on every page and never needed: searchable lists (2earl combobox),
 * file pickers that show what was chosen, the location of a sighting, and the province the agent
 * is in on the vehicle list.
 */

export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const data = (value: string) => `<span translate="no">${esc(value)}</span>`;
const attr = (value: string) => esc(value);

const MARK =
  '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
  '<path fill="#F15A24" d="M0 0 50 50V100L0 50Z"/>' +
  '<path fill="#F7931E" d="M100 0 50 50V100L100 50Z"/>' +
  '<path fill="#ED1C24" d="M0 50 50 100H15A15 15 0 0 1 0 85Z"/>' +
  '<path fill="#FBB03B" d="M100 50V85A15 15 0 0 1 85 100H50Z"/>' +
  // Emanet: the 2earl hands holding something entrusted to them.
  '<path fill="#ED1C24" d="M50 7 66 23 50 39 34 23Z"/>' +
  '</svg>';

export type Section = 'home' | 'hunts' | 'claims' | 'earnings' | 'account' | 'support' | 'requests';

export interface Nav {
  signedIn: boolean;
  active?: boolean;
  current?: Section;
  /** Things staff asked for that wait for this agent: shown on every page until answered. */
  requests?: number;
  /** The page that lists them doesn't announce itself. */
  quiet?: boolean;
  /** Support messages 2earl answered; shown on every page except the support pages. */
  answers?: number;
  /** Open vehicles this agent is currently holding: shown as a badge on My work. */
  openClaims?: number;
  /** Who is signed in, for the rail: their name and city. */
  name?: string | null;
  city?: string | null;
}

/** A plate as written on it, in words: 35KL789 → 35 KL 789 (for a link or a breadcrumb). */
export function plateText(value: string): string {
  const m = /^(\d{2})([A-Z]{1,3})(\d{2,4})$/.exec(value);
  return m ? `${m[1] ?? ''} ${m[2] ?? ''} ${m[3] ?? ''}` : value;
}

export function plate(value: string | null, size: '' | 'large' = ''): string {
  if (!value) return '—';
  const m = /^(\d{2})([A-Z]{1,3})(\d{2,4})$/.exec(value);
  const text = m ? `${m[1] ?? ''} ${m[2] ?? ''} ${m[3] ?? ''}` : value;
  return `<span class="plate${size ? ` ${size}` : ''}" translate="no"><span>${esc(text)}</span></span>`;
}

/** Copies a plate in one tap: a small icon button beside it. */
const copyPlate = (value: string | null) =>
  value
    ? `<button type="button" class="copy-icon" data-copy="${attr(plateText(value))}" aria-label="${attr(L(`Copy plate ${plateText(value)}`, `${plateText(value)} plakasını kopyala`))}" translate="no">${icon('copy')}${icon('check')}</button>`
    : '';

/** Turkish lira in the page's language: ₺10,000.00 in English, ₺10.000,00 in Turkish. */
/** An amount as plain text, for sentences that are escaped as a whole. */
export const liraText = (kurus: number) =>
  `₺${(kurus / 100).toLocaleString(currentLocale() === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const lira = (kurus: number) => `<span translate="no">${liraText(kurus)}</span>`;

/** A day and time in Turkey, where agents work: 27.11 14:05 (27 Nov 14:05), src/dates.ts. */
export const clock = (unix: number) =>
  `<time translate="no" datetime="${isoTurkey(unix)}">${esc(dateTimeText(unix, false))}</time>`;

const SECTION_NAME: Record<Section, [string, string]> = {
  home: ['Home', 'Ana sayfa'],
  hunts: ['Vehicles', 'Araçlar'],
  claims: ['My work', 'İşlerim'],
  earnings: ['Earnings', 'Kazançlar'],
  support: ['Help', 'Yardım'],
  requests: ['Requests', 'Talepler'],
  account: ['Account', 'Hesap'],
};

/**
 * Every page (2earl dashboard layout, the field app's form of it): on a laptop the sections in a
 * rail on the left and a top bar; on a phone an app bar with Help and Account, and the five tabs
 * under the thumb.
 */
function layout(
  title: string,
  nav: Nav,
  body: string,
  /** The page is a document: on paper only its article, as an A4 sheet (public/document-print.css). */
  document = false,
): string {
  const name = (key: Section) => esc(L(...SECTION_NAME[key]));
  const count = (n: number | undefined) =>
    n ? ` <span class="count" translate="no">${String(n)}</span>` : '';
  const link = (key: Section, href: string, glyph: IconName, extra = '') =>
    `<a href="${href}"${nav.current === key ? ' aria-current="page"' : ''} translate="no">${icon(glyph)}<span>${name(key)}</span>${extra}</a>`;
  const group = (en: string, tr: string) =>
    `<span class="group" translate="no">${esc(L(en, tr))}</span>`;
  const rail = nav.active
    ? `<nav aria-label="Sections">
        ${group('Work', 'İş')}
        ${link('home', '/home', 'home')}
        ${link('hunts', '/hunts', 'car')}
        ${link('claims', '/claims', 'reviews', count(nav.openClaims))}
        ${group('Money', 'Para')}
        ${link('earnings', '/earnings', 'wallet')}
        ${group('You', 'Siz')}
        ${link('support', '/support', 'mail', count(nav.answers))}
        ${nav.requests ? link('requests', '/requests', 'info', count(nav.requests)) : ''}
        ${link('account', '/account', 'user')}
      </nav>`
    : '';
  const account = nav.signedIn
    ? `<div class="account">${nav.name ? `<span><span class="who-name" translate="no">${esc(nav.name)}</span>${nav.city ? `<span class="who-role" translate="no">${esc(nav.city)}</span>` : ''}</span>` : ''}
        <form method="post" action="/signout"><button class="link" type="submit">Sign out</button></form></div>`
    : // Signed out: one way to sign in per page. A page that offers it itself (the start page)
      // gets no second button in the rail; any other page keeps the rail's.
      body.includes('href="/signin"')
      ? ''
      : `<div class="account"><a class="button" href="/signin">Sign in</a></div>`;
  // On a phone: Help and Account as icons in the app bar, the sections as tabs at the bottom.
  const appTools = nav.active
    ? `<div class="app-tools" translate="no">
        ${nav.requests ? `<a class="icon-link" href="/requests" translate="no"${nav.current === 'requests' ? ' aria-current="page"' : ''} aria-label="${attr(L('Requests', 'Talepler'))}">${icon('info')}<span class="dot">${String(nav.requests)}</span></a>` : ''}
        <a class="icon-link" href="/support" translate="no"${nav.current === 'support' ? ' aria-current="page"' : ''} aria-label="${attr(L('Help', 'Yardım'))}">${icon('mail')}${nav.answers ? `<span class="dot">${String(nav.answers)}</span>` : ''}</a>
        <a class="icon-link" href="/account" translate="no"${nav.current === 'account' ? ' aria-current="page"' : ''} aria-label="${attr(L('Account', 'Hesap'))}">${icon('user')}</a>
      </div>`
    : nav.signedIn
      ? `<form class="app-tools" method="post" action="/signout"><button class="link" type="submit">Sign out</button></form>`
      : '';
  const tabbar = nav.active
    ? `<nav class="tabbar" aria-label="Sections">
        ${link('home', '/home', 'home')}
        ${link('hunts', '/hunts', 'car')}
        ${link('claims', '/claims', 'reviews', nav.openClaims ? `<span class="dot" translate="no">${String(nav.openClaims)}</span>` : '')}
        ${link('earnings', '/earnings', 'wallet')}
        ${link('account', '/account', 'user')}
      </nav>`
    : '';
  const where = nav.current
    ? `<p class="where" translate="no">${nav.current === 'home' ? '' : `<a href="/home">${name('home')}</a> / `}<strong>${name(nav.current)}</strong></p>`
    : '';
  const topbar = nav.active
    ? `<div class="topbar">${where}<div class="tools">${nav.current === 'hunts' ? '' : `<a class="button secondary" href="/hunts" translate="no">${icon('car')}<span>${esc(L('Find a vehicle', 'Araç bul'))}</span></a>`}</div></div>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f6f7f9" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0d0e11" media="(prefers-color-scheme: dark)">
<title>${esc(title)} · Emanet Saha</title>
<link rel="stylesheet" href="/app.css">${document ? '\n<link rel="stylesheet" href="/document-print.css" media="print">' : ''}
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script src="/app.js" defer></script>
</head>
<body class="shell saha${nav.active ? ' has-tabs' : ''}${account ? '' : ' bare'}">
<a class="skip" href="#main">Skip to content</a>
<header class="rail">
  <a class="brand" href="/">${MARK}<span translate="no">Emanet Saha</span></a>
  ${appTools}
  <div class="menu-body">${rail}${account}</div>
</header>
<div class="frame">
${topbar}
<main id="main">
${
  nav.requests && !nav.quiet
    ? `<a class="ask-banner" href="/requests" translate="no">${icon('info')}<span><strong>${esc(L(nav.requests === 1 ? 'We need one thing from you' : `We need ${String(nav.requests)} things from you`, nav.requests === 1 ? 'Sizden bir şey bekliyoruz' : `Sizden ${String(nav.requests)} şey bekliyoruz`))}</strong> ${esc(L('See what and answer', 'Ne olduğunu görün ve yanıtlayın'))}</span>${icon('arrow')}</a>`
    : ''
}
${
  nav.answers && nav.current !== 'support'
    ? `<a class="ask-banner" href="/support" translate="no">${icon('mail')}<span><strong>${esc(L(nav.answers === 1 ? 'Emanet answered your message' : `Emanet answered ${String(nav.answers)} of your messages`, nav.answers === 1 ? 'Emanet mesajınızı yanıtladı' : `Emanet ${String(nav.answers)} mesajınızı yanıtladı`))}</strong> ${esc(L('Read the answer', 'Yanıtı okuyun'))}</span>${icon('arrow')}</a>`
    : ''
}
${body}
</main>
<footer>
  <span>Emanet finds vehicles and tells the police. Agents never touch, tow or follow anyone.</span>
  <span><a href="/terms">Rules for agents</a> · <a href="/agreement" translate="no">${esc(L('Agreement', 'Sözleşme'))}</a> · ${nav.signedIn ? `<a href="/support" translate="no">${esc(L('Help', 'Yardım'))}</a> · <a href="/privacy" translate="no">${esc(L('My data', 'Verilerim'))}</a> · ` : ''}<a href="https://emanet.dev/gizlilik">Privacy notice</a> · <a href="https://emanet.dev/kullanim-sartlari">Terms of use</a> · <a href="mailto:iletisim@emanet.dev">Contact</a></span>
  ${languageSwitcher()}
</footer>
</div>
${tabbar}
</body>
</html>`;
}

/** Text written in both languages where it is used; whatever shows it marks it translate="no". */
const L = (en: string, tr: string) => (currentLocale() === 'tr' ? tr : en);

const notice = (text: string | null) => (text ? `<p class="notice">${esc(text)}</p>` : '');
const error = (text: string | null) =>
  text ? `<p class="error" role="alert">${esc(text)}</p>` : '';

/**
 * The breadcrumb (2earl design system): parents as links, then this page. Each item is HTML
 * already made safe by the caller. On a phone only the direct parent shows, as one step back.
 */
export function crumbs(items: string[]): string {
  const last = items.length - 1;
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items
    .map((item, i) =>
      i === last
        ? `<li><span aria-current="page">${item}</span></li>`
        : `<li${i === last - 1 ? ' class="back-to"' : ''}>${item}</li>`,
    )
    .join('')}</ol></nav>`;
}

export function problem(nav: Nav, title: string, text: string): string {
  return layout(
    title,
    nav,
    `<h1>${esc(title)}</h1><p class="lede">${esc(text)}</p><p><a href="/">Back to the start</a></p>`,
  );
}

export function home(): string {
  return layout(
    'Field agents',
    { signedIn: false },
    `<section class="auth-gate auth-saha">
      <div class="auth-intro">
        <p class="auth-eyebrow">${icon('car')}<span>Field agents</span></p>
        <h1>Find vehicles with seizure orders. Get paid when they reach custody.</h1>
        <p class="lede">Creditors list vehicles that a court office has ordered to be taken. You look for them, and when you see one, you call the police. You are paid once the vehicle is in a custodian car park.</p>
      </div>
      <div class="auth-card">
        <div class="auth-card-head">
          <span class="auth-emblem">${icon('user')}</span>
          <div>
            <h2>Sign in or apply</h2>
            <p class="hint">Sign in with your account to continue, or apply as a new field agent.</p>
          </div>
        </div>
        <a class="button auth-cta" href="/signin"><span>Sign in</span>${icon('arrow')}</a>
        <p class="auth-trust">${icon('wallet')}<span>Paid to your own IBAN after custody is confirmed</span></p>
        <p class="auth-foot">Emanet is a private service, not a public authority. <a href="https://emanet.dev">See how it works</a></p>
      </div>
      <ul class="auth-points">
        <li>
          <span class="auth-badge">${icon('agents')}</span>
          <div>
            <strong>Verified before you start</strong>
            <p>Identity checked before you start: your ID card, your phone, an IBAN in your own name.</p>
          </div>
        </li>
        <li>
          <span class="auth-badge">${icon('privacy')}</span>
          <div>
            <strong>Lawful, hands-off process</strong>
            <p>You never touch a vehicle, never tow it, never follow a person.</p>
          </div>
        </li>
        <li>
          <span class="auth-badge">${icon('lock')}</span>
          <div>
            <strong>Private, audited addresses</strong>
            <p>Addresses are shown only while you hold a vehicle, and every view is recorded.</p>
          </div>
        </li>
      </ul>
    </section>`,
  );
}

// ---- Rules -----------------------------------------------------------------------------------------

/** The rules of conduct an agent accepts (core TERMS_VERSION). The agreement adds the legal terms. */
export const RULES: readonly string[] = [
  'Look for vehicles, never for people. Don’t follow, watch or wait for anyone: persistent following is a crime in Turkey (TCK 123/A).',
  'Never touch, open, block, tow or move a vehicle. Only the police take it.',
  'When you find a vehicle, call 112 and say a vehicle with a seizure order is here. Then do what the police say.',
  'Never speak to the owner about the debt, and leave at once if anyone becomes angry or threatening.',
  'Take photos only in this app, of the vehicle, its plate and documents. Never photograph people’s faces.',
  'Addresses are confidential. Never write them down, share them or use them for anything else. You see them only while you hold the vehicle.',
  'Never ask for or take money from anyone. You are paid only by Emanet, to your own IBAN.',
  'False reports, reused photos or breaking these rules mean strikes, then the end of your account, and may be reported to the police.',
];

const RULE_META: readonly { en: string; tr: string; tone?: 'alert' | 'good' }[] = [
  { en: 'Vehicles only, never people', tr: 'Yalnızca araçlar, asla kişiler' },
  {
    en: 'Never touch or move the vehicle',
    tr: 'Araca asla dokunmayın veya müdahale etmeyin',
    tone: 'alert',
  },
  {
    en: 'Call 112 when you find it',
    tr: 'Aracı bulduğunuzda 112’yi arayın',
    tone: 'good',
  },
  {
    en: 'Never discuss debt or confront anyone',
    tr: 'Borç konuşmayın, tartışmaya girmeyin',
    tone: 'alert',
  },
  {
    en: 'In-app vehicle photos only',
    tr: 'Yalnızca uygulama içi araç fotoğrafları',
  },
  {
    en: 'Keep addresses strictly confidential',
    tr: 'Adresleri kesinlikle gizli tutun',
  },
  {
    en: 'Payments come only from Emanet',
    tr: 'Ödeme yalnızca Emanet’ten gelir',
    tone: 'good',
  },
  {
    en: 'Zero tolerance for false reports',
    tr: 'Yanıltıcı bildirimlere sıfır tolerans',
    tone: 'alert',
  },
];

function rulesList(): string {
  const banner = `<div class="rules-golden" translate="no">
    <strong>${esc(L('The golden rule', 'Altın kural'))}</strong>
    <p>${esc(L('Never touch the vehicle. Never discuss the debt. Photograph it in the app and call 112.', 'Araca dokunmayın. Borç konuşmayın. Uygulamada fotoğraflayın ve 112’yi arayın.'))}</p>
  </div>`;
  const items = RULES.map((rule, idx) => {
    const meta = RULE_META[idx];
    const toneClass = meta?.tone ? ` rule-card-${meta.tone}` : '';
    const titleHtml = meta
      ? `<strong class="rule-card-title" translate="no">${esc(L(meta.en, meta.tr))}</strong>`
      : '';
    return `<li class="rule-card${toneClass}">
      <span class="rule-num" aria-hidden="true">${String(idx + 1)}</span>
      <div class="rule-card-body">
        ${titleHtml}
        <p class="rule-card-text">${esc(rule)}</p>
      </div>
    </li>`;
  }).join('');
  return `${banner}<ol class="rules rules-cards">${items}</ol>`;
}

export function terms(nav: Nav): string {
  return layout(
    'Rules for agents',
    nav,
    `<h1>Rules for agents</h1>
     <p class="lede">Emanet is a private service, not a public authority. Agents are independent and work under these rules and the agent agreement.</p>
     ${rulesList()}
     <h2>Your data</h2>
     <p>We keep your name, city, phone number, IBAN and tax details to check who you are and to pay you, and a record of what you do in the app to protect the people whose vehicles are listed. Photos you upload go to the creditors and the courts as evidence. You can download or delete your data from your sign-in account.</p>`,
  );
}

// ---- Joining ---------------------------------------------------------------------------------------

/** The five ways to be paid: what the agent is, and what that means for the payment. */
const TAX_CLASS_TEXT: Record<TaxClass, () => [title: string, what: string]> = {
  non_taxpayer: () => [
    L('Not registered for tax', 'Vergi mükellefi değilim'),
    L(
      'Emanet Merkez prepares your gider pusulası, saves it and emails it to you when paid; income tax is withheld. No VKN needed.',
      'Emanet Merkez gider pusulanızı hazırlar, kaydeder ve ödeme zamanı e-postanıza gönderir; gelir vergisi stopajı kesilir. VKN gerekmez.',
    ),
  ],
  esnaf_exempt: () => [
    L('Small tradesperson with an esnaf muafiyeti belgesi', 'Esnaf muafiyeti belgem var'),
    L(
      'Emanet Merkez prepares your gider pusulası, saves it and emails it to you with the lower exempt withholding rate. No VKN needed.',
      'Emanet Merkez gider pusulanızı hazırlar, kaydeder ve muaf esnaf stopaj oranıyla e-postanıza gönderir. VKN gerekmez.',
    ),
  ],
  commercial: () => [
    L('Registered business (ticari kazanç)', 'Şahıs işletmem var (ticari kazanç)'),
    L(
      'You issue an e-Fatura or e-Arşiv invoice with VAT added; it is saved in Emanet Merkez. No withholding.',
      'KDV ekleyerek e-Fatura veya e-Arşiv fatura düzenlersiniz; belgeniz Emanet Merkez’e kaydedilir, stopaj kesilmez.',
    ),
  ],
  professional: () => [
    L('Self-employed professional (serbest meslek)', 'Serbest meslek erbabıyım'),
    L(
      'You issue an e-SMM with VAT added; it is saved in Emanet Merkez and Emanet withholds the income tax shown on it.',
      'KDV ekleyerek e-SMM düzenlersiniz; belgeniz Emanet Merkez’e kaydedilir, üzerinde görünen stopajı Emanet keser.',
    ),
  ],
  company: () => [
    L('Company', 'Şirket'),
    L(
      'Your company issues an e-Fatura with VAT added; it is saved in Emanet Merkez.',
      'Şirketiniz KDV ekleyerek e-Fatura düzenler; belgeniz Emanet Merkez’e kaydedilir.',
    ),
  ],
};

/**
 * The province the agent works in, chosen from the 81 (its vehicle list starts there). A value
 * not in the list (written before the list) stays offered so the form never loses it.
 */
function cityField(city: string): string {
  const options = [...(city && !PROVINCES.includes(city) ? [city] : []), ...PROVINCES]
    .map((name) => `<option${name === city ? ' selected' : ''}>${esc(name)}</option>`)
    .join('');
  return `<label>City you work in <select name="city" required autocomplete="address-level1" translate="no" data-combo><option value="">${esc(L('Choose a province', 'İl seçin'))}</option>${options}</select></label>`;
}

function formatIbanDisplay(raw: string): string {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

/** The IBAN, grouped in fours and checked as it is typed (app.js). */
const ibanField = (values: Record<string, string>) => `<div class="iban-field">
      <label>IBAN in your own name <input name="iban" class="iban-input" required maxlength="34" autocomplete="off" spellcheck="false" translate="no" placeholder="TR00 0000 0000 0000 0000 0000 00" data-iban-input value="${attr(formatIbanDisplay(values.iban ?? ''))}">
        <span class="iban-status hint" data-iban-status translate="no">${esc(L('26 characters starting with TR, in your own name. Spaces are formatted automatically.', 'TR ile başlayan, kendi adınıza 26 karakterlik IBAN. Boşluklar otomatik düzenlenir.'))}</span>
      </label>
    </div>`;

/** How the agent is paid: what they are for tax, and their tax number where one is needed. */
function taxFields(values: Record<string, string>): string {
  const selectedTax = (values.tax_class ?? 'non_taxpayer') as TaxClass;
  const needsVkn =
    selectedTax === 'commercial' || selectedTax === 'professional' || selectedTax === 'company';
  return `<fieldset data-tax-fieldset><legend>How you are paid</legend>
      <p class="hint" translate="no">${esc(L('The amount shown for a vehicle is before VAT. Choose what you are for tax: it decides the document for each payment and what is withheld.', 'Araç için gösterilen tutar KDV hariçtir. Vergi durumunuzu seçin: her ödemenin belgesini ve kesintisini bu belirler.'))}</p>
      <div class="tax-options">
      ${TAX_CLASSES.map((t) => {
        const [title, what] = TAX_CLASS_TEXT[t]();
        return `<label class="check tax-option" translate="no"><input type="radio" name="tax_class" value="${t}"${selectedTax === t ? ' checked' : ''}> <span><strong>${esc(title)}</strong><br><span class="hint">${esc(what)}</span></span></label>`;
      }).join('')}
      </div>
      <div class="vkn-wrap" data-vkn-wrap${needsVkn ? '' : ' hidden'}>
        <label translate="no"><span data-vkn-label>${esc(
          selectedTax === 'company'
            ? L(
                'Company tax number (VKN, 10 digits)',
                'Şirket vergi kimlik numarası (VKN — 10 hane)',
              )
            : L(
                'Tax number (VKN or T.C. kimlik no, 10–11 digits)',
                'Vergi kimlik numarası (VKN) veya T.C. kimlik no (10–11 hane)',
              ),
        )}</span>
          <input name="vkn" inputmode="numeric" maxlength="11" pattern="[0-9]{10,11}" autocomplete="off"${needsVkn ? ' required' : ''} value="${attr(needsVkn ? (values.vkn ?? '') : '')}">
          <span class="hint">${esc(L('Required for invoicing (e-Fatura, e-Arşiv or e-SMM). Not asked for gider pusulası.', 'Fatura / e-SMM düzenlemek için gereklidir. Gider pusulası seçeneklerinde istenmez.'))}</span>
        </label>
      </div>
    </fieldset>`;
}

/** Every detail of an application: checked by staff before the account opens. */
function profileFields(values: Record<string, string>): string {
  return `<label>Full name, as on your ID card <input name="legal_name" required maxlength="120" autocomplete="name" value="${attr(values.legal_name ?? '')}"></label>
    <div class="grid2">
             <label>T.C. kimlik no <input name="tckn" inputmode="numeric" pattern="[0-9 ]{11,13}" maxlength="13" autocomplete="off" value="${attr(values.tckn ?? '')}"${values.id_given === '1' ? '' : ' required'}>
               <span class="hint" translate="no">${esc(values.id_given === '1' ? L('On record. Leave empty unless it has to change.', 'Kayıtlı. Değişmesi gerekmiyorsa boş bırakın.') : L('Checked against the population registry. Kept encrypted, only for the tax document of a payment to you, and as a fingerprint that stops a second account.', 'Nüfus kayıtlarıyla karşılaştırılır. Şifreli olarak ve yalnızca size yapılan ödemenin vergi belgesi için saklanır; ayrıca ikinci bir hesabı önleyen bir özet tutulur.'))}</span></label>
             <label>Year of birth <input name="birth_year" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="bday-year" required value="${attr(values.birth_year ?? '')}"></label>
           </div>
    <label><span translate="no">${esc(L('Home address', 'İkamet adresi'))}</span> <input name="address" required minlength="10" maxlength="300" autocomplete="street-address" value="${attr(values.address ?? '')}">
      <span class="hint" translate="no">${esc(L('As on your population register extract. Tax law wants it on the document for a payment to you.', 'Nüfus kayıt örneğinizdeki gibi. Vergi mevzuatı, size yapılan ödemenin belgesinde yer almasını ister.'))}</span></label>
    ${cityField(values.city ?? '')}
    <label>Mobile number <input name="phone" type="tel" required maxlength="20" autocomplete="tel" inputmode="tel" value="${attr(values.phone ?? '')}"></label>
    ${ibanField(values)}
    ${taxFields(values)}`;
}

export const profileValues = (p: AgentProfile): Record<string, string> => ({
  legal_name: p.legal_name ?? '',
  city: p.city ?? '',
  phone: p.phone ?? '',
  iban: p.iban ?? '',
  tax_profile: p.tax_profile,
  tax_class:
    p.tax_class ??
    (p.tax_profile === 'company'
      ? 'company'
      : p.tax_profile === 'sole_trader'
        ? 'commercial'
        : 'non_taxpayer'),
  vkn: p.vkn ?? '',
  address: p.address ?? '',
  birth_year: p.birth_year ? String(p.birth_year) : '',
  id_given: p.id_given ? '1' : '',
});

/** An element shown in the reader's language without the catalogue. */
const both = (en: string, tr: string) => `<span translate="no">${esc(L(en, tr))}</span>`;

const DOCUMENT_TEXT: Record<
  (typeof DOCUMENT_KINDS)[number],
  { en: string; tr: string; how: [string, string] }
> = {
  criminal_record: {
    en: 'Criminal record (adli sicil kaydı)',
    tr: 'Adli sicil kaydı',
    how: [
      'e-Devlet → “Adli Sicil Kaydı Sorgulama” → where it will be given: “Özel kurum” → download the barcoded PDF.',
      'e-Devlet → “Adli Sicil Kaydı Sorgulama” → belgenin verileceği yer: “Özel kurum” → barkodlu PDF’i indirin.',
    ],
  },
  population_record: {
    en: 'Population register extract (nüfus kayıt örneği)',
    tr: 'Nüfus kayıt örneği',
    how: [
      'e-Devlet → “Nüfus Kayıt Örneği Belgesi Sorgulama” → download the barcoded PDF.',
      'e-Devlet → “Nüfus Kayıt Örneği Belgesi Sorgulama” → barkodlu PDF’i indirin.',
    ],
  },
};

const DOCUMENT_STATE: Record<AgentDocument['status'], [string, string, string]> = {
  uploaded: ['Uploaded, waiting to be checked', 'Yüklendi, inceleme bekliyor', 'pending'],
  verified: ['Checked', 'İncelendi', 'active'],
  rejected: ['Not accepted: upload a new one', 'Kabul edilmedi: yenisini yükleyin', 'rejected'],
};

/** Step 3: the two documents from e-Devlet, each with its barcode number. */
function documentsStep(documents: AgentDocument[], ready: boolean): string {
  if (!ready) {
    return `<p class="panel" translate="no">${esc(L('Save your details first.', 'Önce bilgilerinizi kaydedin.'))}</p>`;
  }
  const one = (kind: (typeof DOCUMENT_KINDS)[number]) => {
    const text = DOCUMENT_TEXT[kind];
    const have = documents.find((d) => d.kind === kind);
    const state = have ? DOCUMENT_STATE[have.status] : null;
    const form =
      have?.status === 'verified'
        ? ''
        : `<form method="post" action="/apply/documents#documents" enctype="multipart/form-data" class="stack">
             <input type="hidden" name="kind" value="${kind}">
             ${documentInput(`pick-${kind}`, `<span translate="no">${esc(L('The document (PDF from e-Devlet)', 'Belge (e-Devlet’ten alınan PDF)'))}</span>`)}
             <div><button type="submit" data-picker-submit translate="no">${esc(have ? L('Replace', 'Değiştir') : L('Upload', 'Yükle'))}</button></div>
           </form>`;
    return `<div class="doc-upload">
        <h3>${icon('file')}<span>${esc(L(text.en, text.tr))}</span>${state ? ` <span class="status ${state[2]}">${esc(L(state[0], state[1]))}</span>` : ''}</h3>
        <p class="hint">${esc(L(text.how[0], text.how[1]))}</p>
        ${have?.status === 'rejected' && have.note ? `<p class="error">${esc(have.note)}</p>` : ''}
        ${form}
      </div>`;
  };
  return `<div translate="no">
      <p>${esc(L('Get both documents from e-Devlet today or in the last 30 days, as barcoded PDFs. We verify each at e-Devlet and then delete the file; only the result is kept.', 'İki belgeyi de e-Devlet’ten, bugün ya da son 30 gün içinde, barkodlu PDF olarak alın. Her birini e-Devlet’te doğrular ve ardından dosyayı sileriz; yalnızca sonuç saklanır.'))}</p>
      ${DOCUMENT_KINDS.map(one).join('')}
    </div>`;
}

function agreementPart(id: string, text: AgreementText): string {
  return `<section id="${id}" class="legal"><h2>${esc(text.title)}</h2><p>${esc(text.intro)}</p>${text.sections
    .map(
      (section) =>
        `<h3>${esc(section.title)}</h3>${section.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}`,
    )
    .join('')}</section>`;
}

/** The agent agreement, the privacy notice and the consent text, with what this agent accepted. */
export function agreementPage(
  nav: Nav,
  bundle: AgreementBundle,
  accepted: Acceptance | null,
): string {
  const l = currentLocale() === 'tr' ? 'tr' : 'en';
  const record = accepted
    ? `<p class="${accepted.current ? 'notice' : 'error'}">${esc(
        accepted.current
          ? L(
              `You accepted this version on ${stamp(accepted.accepted_at)}.`,
              `Bu sürümü ${stamp(accepted.accepted_at)} tarihinde onayladınız.`,
            )
          : L(
              `You accepted an earlier version (${accepted.version}) on ${stamp(accepted.accepted_at)}. The text has changed since.`,
              `Daha önceki bir sürümü (${accepted.version}) ${stamp(accepted.accepted_at)} tarihinde onayladınız. Metin o tarihten sonra değişti.`,
            ),
      )}</p>`
    : '';
  return layout(
    'Agreement',
    nav,
    `<div translate="no" lang="${l}" class="prose">
       <p class="eyebrow">${esc(L('Version', 'Sürüm'))} ${esc(bundle.version)}</p>
       <h1>${esc(L('What you agree to', 'Neyi kabul ediyorsunuz'))}</h1>
       <p class="lede">${esc(L('Three texts: the agreement you accept, the privacy notice you read, and the consent you give for one check. The Turkish text is the binding one.', 'Üç metin: onayladığınız sözleşme, okuduğunuz aydınlatma metni ve tek bir inceleme için verdiğiniz açık rıza. Bağlayıcı olan Türkçe metindir.'))}</p>
       ${record}
       <nav class="toc inline-toc"><a href="#agreement">${esc(bundle.agreement.title)}</a><a href="#notice">${esc(bundle.notice.title)}</a><a href="#consent">${esc(L('Explicit consent', 'Açık rıza'))}</a></nav>
       ${agreementPart('agreement', bundle.agreement)}
       ${agreementPart('notice', bundle.notice)}
       <section id="consent" class="legal"><h2>${esc(L('Explicit consent: criminal record', 'Açık rıza: adli sicil kaydı'))}</h2><p>${esc(bundle.consent)}</p></section>
       <p class="hint">${esc(L('Digest of the binding text (SHA-256):', 'Bağlayıcı metnin özeti (SHA-256):'))} <code>${esc(bundle.sha256)}</code></p>
     </div>`,
  );
}

/** A date and time in Turkey's time, as text. */
const stamp = (unix: number) => dateTimeText(unix);

export type ApplyStep = 'email' | 'about' | 'documents' | 'rules' | 'send';

/** The form field an error is about, so the page can mark it and put the cursor there. */
const FIELD_OF: Record<string, string> = {
  invalid_name: 'legal_name',
  identity_not_confirmed: 'legal_name',
  invalid_city: 'city',
  invalid_phone: 'phone',
  phone_taken: 'phone',
  invalid_iban: 'iban',
  invalid_vkn: 'vkn',
  invalid_tckn: 'tckn',
  tckn_taken: 'tckn',
  invalid_birth_year: 'birth_year',
  invalid_address: 'address',
  invalid_email: 'email',
  email_taken: 'email',
  wrong_code: 'code',
  code_expired: 'code',
  too_many_codes: 'email',
  invalid_barcode: 'barcode',
};
export const fieldOf = (code: string): string | null => FIELD_OF[code] ?? null;

/** Marks one field as wrong: screen readers announce it, the cursor goes there. */
function markField(html: string, field: string | null): string {
  if (!field) return html;
  return html.replace(`name="${field}"`, `name="${field}" aria-invalid="true" autofocus`);
}

export function apply(
  nav: Nav,
  profile: AgentProfile,
  values: Record<string, string>,
  problem: { text: string; step: ApplyStep; field: string | null } | null,
  saved: { text: string; step: ApplyStep } | null,
  /** The address a code was just mailed to, while the agent types the code. */
  pendingEmail: string | null = null,
  documents: AgentDocument[] = [],
  journey: AgentJourney | null = null,
): string {
  const hasEmail = Boolean(profile.email);
  const hasDetails = Boolean(
    profile.legal_name &&
    profile.city &&
    profile.phone &&
    profile.iban &&
    profile.id_given &&
    profile.address,
  );
  const hasDocuments = DOCUMENT_KINDS.every((kind) =>
    documents.some((d) => d.kind === kind && d.status !== 'rejected'),
  );
  const finished = { email: hasEmail, about: hasDetails, documents: hasDocuments };
  // The first step not yet done is where the applicant is.
  const current: ApplyStep = !hasEmail
    ? 'email'
    : !hasDetails
      ? 'about'
      : !hasDocuments
        ? 'documents'
        : 'send';
  // The step's number is drawn by the stylesheet (a counter), so the heading is only its words.
  // Its message (an error, or what was just saved) is shown inside it, where the form is.
  const step = (id: ApplyStep, title: string, done: boolean, body: string) =>
    `<section class="step${done ? ' done' : ''}${current === id ? ' now' : ''}" id="${id}">
       <h2>${title}</h2>
       ${done ? '<p><span class="status active">Done</span></p>' : ''}
       ${saved?.step === id ? notice(saved.text) : ''}
       ${problem?.step === id ? error(problem.text) : ''}
       ${problem?.step === id ? markField(body, problem.field) : body}
     </section>`;
  const progress = (['email', 'about', 'documents'] as const).filter((k) => finished[k]).length;
  const map = `<ol class="progress" translate="no" aria-label="${attr(L('Your application', 'Başvurunuz'))}">
      ${(
        [
          ['email', L('Email', 'E-posta')],
          ['about', L('About you', 'Bilgileriniz')],
          ['documents', L('Documents', 'Belgeler')],
          ['send', L('Rules and send', 'Kurallar ve gönderim')],
        ] as const
      )
        .map(
          ([id, label]) =>
            `<li class="${id !== 'send' && finished[id] ? 'done' : current === id ? 'now' : ''}"><a href="#${id}"${current === id ? ' aria-current="step"' : ''}>${esc(label)}</a></li>`,
        )
        .join('')}
    </ol>
    <p class="hint" translate="no">${esc(L(`${String(progress)} of your 4 steps done; then 3 are ours, below. Everything you save is kept; you can stop and come back.`, `Sizin 4 adımınızdan ${String(progress)} tanesi tamam; ardından 3 adım bizde, aşağıda. Kaydettiğiniz her şey saklanır; ara verip geri dönebilirsiniz.`))}</p>`;
  const email = hasEmail
    ? `<p>${data(profile.email ?? '')}</p>`
    : pendingEmail
      ? `<p>We sent a six-digit code to ${data(pendingEmail)}.</p>
         <form method="post" action="/apply/email/confirm#email" class="stack">
           <input type="hidden" name="email" value="${attr(pendingEmail)}">
           <label>Code <input name="code" required inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" autofocus></label>
           <div><button type="submit">Confirm</button></div>
         </form>
         <form method="post" action="/apply/email#email" class="actions">
           <input type="hidden" name="email" value="${attr(pendingEmail)}">
           <button class="link" type="submit">Send a new code</button>
           <a href="/apply">Use another address</a>
         </form>`
      : `<p class="hint">We write to you here about your application and your payments.</p>
         <form method="post" action="/apply/email#email" class="stack">
           <label>Email address <input name="email" type="email" required maxlength="254" autocomplete="email"></label>
           <div><button type="submit">Send me a code</button></div>
         </form>`;
  return layout(
    'Join',
    nav,
    `<h1>Become an agent</h1>
     ${
       profile.review_note
         ? `<div class="callout returned" translate="no">${icon('info')}<div><strong>${esc(L('We need one thing corrected', 'Bir düzeltme gerekiyor'))}</strong><p>${esc(profile.review_note)}</p><p class="hint">${esc(L('Correct your details below and send the application again. Nothing you entered is lost.', 'Bilgilerinizi aşağıda düzeltip başvurunuzu yeniden gönderin. Girdiğiniz hiçbir şey kaybolmadı.'))}</p>${profile.requests_open ? `<p><a class="button secondary" href="/requests">${esc(L('See what we asked for', 'Sizden istenenleri görün'))}</a></p>` : ''}</div></div>`
         : ''
     }
     <p class="lede" translate="no">${esc(L('Seven steps in order: four here, then we check your documents, agree a time for a short video call with you, and open your account. One person, one account.', 'Sırayla yedi adım: dördü burada; ardından belgelerinizi kontrol ederiz, sizinle kısa bir görüntülü görüşme saati belirleriz ve hesabınızı açarız. Bir kişi, bir hesap.'))}</p>
     ${map}
     ${step('email', 'Your email address', hasEmail, email)}
     ${step(
       'about',
       'About you',
       hasDetails,
       `<form method="post" action="/apply/profile#about" class="stack">
          ${profileFields(values)}
          <div><button type="submit"${hasDetails ? ' class="secondary"' : ''}>Save</button></div>
        </form>`,
     )}
     ${step('documents', both('Your e-Devlet documents', 'e-Devlet belgeleriniz'), hasDocuments, documentsStep(documents, hasDetails))}
     ${step('rules', 'The rules', false, `${rulesList()}<p translate="no"><a href="/agreement">${esc(L('Read the full agent agreement, the privacy notice and the consent text', 'Saha görevlisi sözleşmesinin, aydınlatma metninin ve açık rıza metninin tamamını okuyun'))}</a></p>`)}
     ${step(
       'send',
       'Send your application',
       false,
       profile.requests_open
         ? `<p class="panel" translate="no">${esc(L('Answer what we asked for first.', 'Önce sizden istenenleri yanıtlayın.'))} <a href="/requests">${esc(L('See the list', 'Listeyi görün'))}</a></p>`
         : hasEmail && hasDetails && hasDocuments
           ? `<form method="post" action="/apply/submit#send" class="stack">
             <input type="hidden" name="terms" value="${attr(profile.current_terms)}">
             <div translate="no" class="consents">
               <label class="check"><input type="checkbox" name="accept" value="1" required> <span>${L('I have read and accept the <a href="/agreement#agreement">Field Agent Agreement</a> and the rules above. I work independently, I never touch a vehicle or speak to its owner, and I am responsible for my own acts.', '<a href="/agreement#agreement">Saha Görevlisi Sözleşmesi</a>’ni ve yukarıdaki kuralları okudum, kabul ediyorum. Bağımsız çalışırım, araca asla dokunmam, sahibiyle konuşmam ve kendi eylemlerimden sorumluyum.')}</span></label>
               <label class="check"><input type="checkbox" name="notice" value="1" required> <span>${L('I have read the <a href="/agreement#notice">Privacy Notice for Field Agents</a>.', '<a href="/agreement#notice">Saha Görevlisi Aydınlatma Metni</a>’ni okudum.')}</span></label>
               <label class="check"><input type="checkbox" name="consent" value="1" required> <span>${L('I give my <a href="/agreement#consent">explicit consent</a> to my criminal record being examined to assess my application. The document is deleted once checked.', 'Adli sicil kaydımın başvurumun değerlendirilmesi amacıyla incelenmesine <a href="/agreement#consent">açık rıza</a> veriyorum. Belge incelendikten sonra silinir.')}</span></label>
               <p class="hint">${esc(L(`Agreement version ${profile.current_terms}. The date and time of your acceptance and a digest of the text are recorded.`, `Sözleşme sürümü ${profile.current_terms}. Onayınızın tarihi, saati ve metnin özeti kaydedilir.`))}</p>
             </div>
             <div><button type="submit">Send my application</button></div>
           </form>`
           : `<p class="panel" translate="no">${esc(!hasEmail ? L('Confirm your email address and save your details first.', 'Önce e-posta adresinizi doğrulayın ve bilgilerinizi kaydedin.') : !hasDetails ? L('Save your details, with your address, first.', 'Önce bilgilerinizi adresinizle birlikte kaydedin.') : L('Upload both documents first.', 'Önce iki belgeyi de yükleyin.'))}</p>`,
     )}
     <h2>What happens next</h2>
     ${
       journey
         ? journeyList(profile, journey, 4)
         : `<ol class="rules">
       <li>We verify your documents at e-Devlet.</li>
       <li>We propose a time for a video call; you confirm it here. Have your ID card and your bank’s app with you.</li>
       <li>Then your account is active and you can look for vehicles.</li>
     </ol>`
     }`,
  );
}

const STATUS_TEXT: Record<AgentProfile['status'], string> = {
  applied: 'Not sent yet',
  kyc_pending: 'Waiting for the identity check',
  active: 'Active',
  suspended: 'Suspended',
  banned: 'Closed',
};

// ---- The way in, from the applicant's side (emanet-core src/journey.ts) ---------------------------

const STEP_NAME: Record<JourneyStepKey, [string, string]> = {
  email: ['Your email address', 'E-posta adresiniz'],
  details: ['About you', 'Bilgileriniz'],
  documents: ['Your e-Devlet documents', 'e-Devlet belgeleriniz'],
  send: ['Rules and send', 'Kurallar ve gönderim'],
  review: ['We check your documents', 'Belgelerinizi kontrol ediyoruz'],
  call: ['Video call', 'Görüntülü görüşme'],
  activate: ['Your account is opened', 'Hesabınız açılır'],
};

const WEEKDAYS: [string, string][] = [
  ['Sunday', 'Pazar'],
  ['Monday', 'Pazartesi'],
  ['Tuesday', 'Salı'],
  ['Wednesday', 'Çarşamba'],
  ['Thursday', 'Perşembe'],
  ['Friday', 'Cuma'],
  ['Saturday', 'Cumartesi'],
];

/** A call's time as people say it: "Perşembe 03.12.2026 14:30", in Turkey's time. */
export function callWhen(unix: number): string {
  const weekday = WEEKDAYS[new Date((unix + 3 * 3600) * 1000).getUTCDay()] ?? ['', ''];
  return `<time translate="no" datetime="${isoTurkey(unix)}">${esc(`${L(...weekday)} ${dateTimeText(unix)}`)}</time>`;
}

/** Whose move, in the applicant's words. */
function turnText(j: AgentJourney): string {
  const at = j.call.at;
  const texts: Partial<Record<JourneyPhase, string>> = {
    review: L(
      'We are verifying your documents at e-Devlet. If we need anything, we email you.',
      'Belgelerinizi e-Devlet’te doğruluyoruz. Bir şey gerekirse size e-postayla yazarız.',
    ),
    book_call: L(
      'Your documents are verified. We will propose a time for the video call.',
      'Belgeleriniz doğrulandı. Görüntülü görüşme için size bir saat önereceğiz.',
    ),
    reply_call: L(
      'Your move: answer the time we proposed.',
      'Sıra sizde: önerdiğimiz saati yanıtlayın.',
    ),
    make_call: L('Your video call is set.', 'Görüntülü görüşmeniz ayarlandı.'),
    rebook_call: L('We will propose a new time.', 'Size yeni bir saat önereceğiz.'),
    activate: L(
      'The call is done. We are opening your account; you get an email.',
      'Görüşme tamam. Hesabınızı açıyoruz; e-posta alacaksınız.',
    ),
  };
  const text = texts[j.phase] ?? '';
  return `${esc(text)}${j.phase === 'make_call' && at !== null ? ` ${callWhen(at)}` : ''}`;
}

function callAnswerForms(j: AgentJourney): string {
  const another = (summary: string) => `<details class="call-change">
      <summary>${esc(summary)}</summary>
      <form method="post" action="/status/call" class="stack">
        <input type="hidden" name="reply" value="another_time">
        <label>${esc(L('When suits you?', 'Size ne zaman uyar?'))} <textarea name="note" required minlength="5" maxlength="300" rows="3" placeholder="${esc(L('For example: weekdays after 18:00, or Saturday morning', 'Örneğin: hafta içi 18:00 sonrası ya da cumartesi sabah'))}"></textarea></label>
        <div><button class="secondary" type="submit">${esc(L('Ask for another time', 'Başka bir saat iste'))}</button></div>
      </form>
    </details>`;
  if (j.phase === 'reply_call' && j.call.at !== null) {
    return `<p>${esc(L('We propose:', 'Önerdiğimiz saat:'))} <strong>${callWhen(j.call.at)}</strong></p>
      <form method="post" action="/status/call" class="actions">
        <input type="hidden" name="reply" value="confirmed">
        <button type="submit">${esc(L('This time suits me', 'Bu saat bana uygun'))}</button>
      </form>
      ${another(L('This time doesn’t suit me', 'Bu saat bana uymuyor'))}`;
  }
  return another(L('The time no longer suits me', 'Bu saat artık bana uymuyor'));
}

const READY_FOR_CALL = () => `<ul>
    <li>${esc(L('Your Turkish ID card.', 'T.C. kimlik kartınız.'))}</li>
    <li>${esc(L('Your bank’s app, to show the IBAN is in your own name.', 'IBAN’ın kendi adınıza olduğunu göstermek için bankanızın uygulaması.'))}</li>
    <li>${esc(L('A quiet, well-lit place and a working camera.', 'Sessiz, aydınlık bir ortam ve çalışan bir kamera.'))}</li>
  </ul>`;

function stepText(
  key: JourneyStepKey,
  state: 'done' | 'now' | 'todo',
  p: AgentProfile,
  j: AgentJourney,
): string {
  switch (key) {
    case 'email':
      return p.email ? data(p.email) : '';
    case 'details':
      return esc(
        L(
          'Name, ID number, contact and bank details.',
          'Ad, kimlik numarası, iletişim ve banka bilgileri.',
        ),
      );
    case 'documents':
      return esc(
        L(
          'Criminal record and population register extract.',
          'Adli sicil kaydı ve nüfus kayıt örneği.',
        ),
      );
    case 'send':
      return p.submitted_at ? `${esc(L('Sent', 'Gönderildi'))} ${clock(p.submitted_at)}` : '';
    case 'review':
      return esc(
        state === 'done'
          ? L('Both documents are verified.', 'İki belge de doğrulandı.')
          : L(
              'We verify each document at e-Devlet by its barcode, then delete the file. If one can’t be used, we tell you what to upload and the application comes back to you.',
              'Her belgeyi barkoduyla e-Devlet’te doğrular, ardından dosyayı sileriz. Biri kullanılamazsa neyi yükleyeceğinizi yazarız ve başvuru size döner.',
            ),
      );
    case 'call':
      if (state === 'todo')
        return esc(
          L(
            `Once your documents are verified we propose a time. You confirm it here, or ask for another. We call ${p.phone ?? ''}.`,
            `Belgeleriniz doğrulanınca bir saat öneririz. Burada onaylar ya da başka bir saat istersiniz. ${p.phone ?? ''} numaranızı ararız.`,
          ),
        );
      if (state === 'done') return esc(L('Done.', 'Tamamlandı.'));
      if (j.phase === 'book_call')
        return `<p>${esc(L('We email you the time we propose, and it shows here.', 'Önerdiğimiz saati e-postayla göndeririz; burada da görünür.'))}</p><h4>${esc(L('Have ready for the call', 'Görüşme için hazır bulundurun'))}</h4>${READY_FOR_CALL()}`;
      if (j.phase === 'rebook_call')
        return j.call.at === null && j.call_result === 'failed'
          ? `<p>${esc(L('The call couldn’t be completed. We will propose a new time.', 'Görüşme tamamlanamadı. Size yeni bir saat önereceğiz.'))}</p>`
          : `<p>${esc(L('You wrote what suits you:', 'Size uyan zamanı yazdınız:'))}</p><blockquote>${esc(j.call.reply_note ?? '')}</blockquote><p>${esc(L('We will propose a new time by email and here.', 'Yeni saati e-postayla ve burada önereceğiz.'))}</p>`;
      if (j.phase === 'make_call' && j.call.at !== null)
        return `<p>${esc(L('You confirmed:', 'Onayladığınız saat:'))} <strong>${callWhen(j.call.at)}</strong>. ${esc(L(`We call ${p.phone ?? ''} on a video call.`, `${p.phone ?? ''} numaranızı görüntülü ararız.`))}</p><h4>${esc(L('Have ready for the call', 'Görüşme için hazır bulundurun'))}</h4>${READY_FOR_CALL()}${callAnswerForms(j)}`;
      return callAnswerForms(j);
    case 'activate':
      return esc(
        L(
          'You get an email, and you can see the vehicles in your city.',
          'E-posta alırsınız ve şehrinizdeki araçları görebilirsiniz.',
        ),
      );
  }
}

/** The seven steps, from `from` on (the application page shows only what comes after it). */
export function journeyList(p: AgentProfile, j: AgentJourney, from = 0): string {
  const cls = from ? `journey journey-from-${String(from)}` : 'journey';
  return `<ol class="${cls}" translate="no">${j.steps
    .slice(from)
    .map((step) => {
      const owner =
        step.owner === 'agent'
          ? L('You', 'Siz')
          : step.key === 'call'
            ? L('You and Emanet', 'Siz ve Emanet')
            : 'Emanet';
      const mine = step.owner === 'agent' || (step.key === 'call' && j.phase === 'reply_call');
      const state =
        step.state === 'done'
          ? L('Done', 'Tamam')
          : step.state === 'now'
            ? L('Now', 'Şimdi')
            : L('Later', 'Sonra');
      return `<li class="${step.state}"${step.state === 'now' ? ' aria-current="step"' : ''}>
        <div class="journey-head"><h3>${esc(L(...STEP_NAME[step.key]))}</h3><span class="journey-owner${mine ? ' yours' : ''}">${esc(owner)}</span><span class="visually-hidden">${esc(state)}</span></div>
        <div class="journey-body">${stepText(step.key, step.state, p, j)}</div>
      </li>`;
    })
    .join('')}</ol>`;
}

export function waiting(
  nav: Nav,
  profile: AgentProfile,
  journey: AgentJourney | null = null,
  noticeText: string | null = null,
  errorText: string | null = null,
  /** An erased agent: whether "Register again" can work now (false during a preview). */
  registerOpen = true,
): string {
  if (profile.status === 'kyc_pending' && journey) {
    return layout(
      STATUS_TEXT.kyc_pending,
      nav,
      `<div translate="no">
        <h1>${esc(L('Your application', 'Başvurunuz'))}</h1>
        ${notice(noticeText)}${error(errorText)}
        <p class="journey-turn ${journey.turn === 'agent' ? 'yours' : 'theirs'}">${icon(journey.turn === 'agent' ? 'arrow' : 'clock')}<span>${turnText(journey)}</span></p>
        ${journeyList(profile, journey)}
        <p><a href="/account">${esc(L('Change your phone number or IBAN', 'Telefon numaranızı ya da IBAN’ınızı değiştirin'))}</a></p>
      </div>`,
    );
  }
  const body =
    profile.status === 'kyc_pending'
      ? `<h1>We’ll call you</h1>
         <p class="lede">We verify your documents, then propose a time for a short video call to ${data(profile.phone ?? '')}. Have your Turkish ID card ready.</p>
         <p><a href="/account">Change your phone number or IBAN</a></p>`
      : profile.status === 'suspended'
        ? `<h1>Your account is suspended</h1><p class="lede">You can’t hold vehicles at the moment. Emanet will contact you.</p>
           <p class="panel" translate="no">${esc(L('The reason was sent to your email address. Payment for deliveries already confirmed is not affected. To object, reply to that email.', 'Gerekçe e-posta adresinize gönderildi. Onaylanmış teslimlerinizin ödemesi bundan etkilenmez. İtiraz etmek için o e-postayı yanıtlayın.'))}</p>`
        : profile.erased
          ? `<div translate="no"><h1>${esc(L('Your data was erased', 'Verileriniz silindi'))}</h1><p class="lede">${esc(L('This Emanet Saha account is closed and your personal data was removed from it. Records the law requires us to keep stay until their period ends.', 'Bu Emanet Saha hesabı kapatıldı ve kişisel verileriniz hesaptan kaldırıldı. Mevzuat gereği saklanması zorunlu kayıtlar süresi dolana kadar tutulur.'))}</p>${
              profile.can_reregister && !registerOpen
                ? `<section class="panel"><h2>${esc(L('Register again', 'Yeniden kaydol'))}</h2><p>${esc(L('You can register again with the same sign-in once Emanet starts serving. It is a preview for now and takes no applications. Write to iletisim@emanet.dev if you want to hear when it opens.', 'Emanet hizmet vermeye başladığında aynı giriş bilgileriyle yeniden kaydolabilirsiniz. Şu an önizleme aşamasında ve başvuru almıyor. Açıldığında haber almak isterseniz iletisim@emanet.dev adresine yazın.'))}</p></section>`
                : profile.can_reregister
                  ? `<section class="panel"><h2>${esc(L('Register again', 'Yeniden kaydol'))}</h2><p>${esc(L('You can start a fresh field agent application with the same sign-in. Your identity, phone, IBAN and documents will be checked again.', 'Aynı giriş bilgileriyle yeni bir saha görevlisi başvurusu başlatabilirsiniz. Kimliğiniz, telefonunuz, IBAN’ınız ve belgeleriniz yeniden incelenir.'))}</p><form method="post" action="/reregister"><button type="submit">${esc(L('Register again', 'Yeniden kaydol'))}</button></form></section>`
                  : ''
            }<p><a href="/agreement#notice">${esc(L('Privacy notice', 'Aydınlatma metni'))}</a></p></div>`
          : `<h1>Your account is closed</h1><p class="lede">You can no longer work as an agent.</p>`;
  return layout(STATUS_TEXT[profile.status], nav, body);
}

// ---- Hunts -----------------------------------------------------------------------------------------

/** How long a claim still runs, in the reader's language: "5 h 20 min left". */
function timeLeft(expires: number, now: number): string {
  const minutes = Math.max(0, Math.floor((expires - now) / 60));
  if (minutes === 0) return L('Time is up', 'Süre doldu');
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const text =
    h > 0
      ? `${String(h)} ${L('h', 'sa')} ${String(m)} ${L('min', 'dk')}`
      : `${String(m)} ${L('min', 'dk')}`;
  return L(`${text} left`, `${text} kaldı`);
}

/** The documents an agent must upload (the police report is optional): how many are in. */
function requiredProgress(have: ReadonlySet<EvidenceKind>): { done: number; total: number } {
  const required = STEPS.filter((s) => !s.optional);
  return { done: required.filter((s) => have.has(s.kind)).length, total: required.length };
}

/** Where to look: the city, and within it the district, the list is narrowed to. */
export interface HuntPlace {
  city: string | null;
  district: string | null;
  /** Every city and district with vehicles open to the agent; null before core offers them. */
  areas: HuntArea[] | null;
}

const huntLink = (city: string, district?: string) =>
  `/hunts?${new URLSearchParams(district ? { city, district } : { city }).toString()}`;

/**
 * "Near me": shown by app.js only where the browser has location and it isn't refused. The
 * province is worked out on the phone (public/provinces.json); the location itself isn't sent.
 */
const nearMe = () =>
  `<button type="button" class="secondary near" data-near hidden translate="no">${icon('pin')} ${esc(L('Near me', 'Yakınımdakiler'))}</button>
   <span class="hint near-status" data-near-status role="status" translate="no"></span>`;

/**
 * The place picker: a city list holding only cities that have vehicles (with how many), then the
 * districts of the chosen city as links. Before core offers areas, a city typed by hand.
 */
function placePicker(place: HuntPlace, fallbackCity: string): string {
  const { areas, city, district } = place;
  if (areas === null) {
    return `<form method="get" action="/hunts" class="inline" data-hunts>
       <label>City <input name="city" maxlength="40" value="${attr(city ?? fallbackCity)}"></label>
       <button class="secondary" type="submit">Show</button>
       ${nearMe()}
     </form>`;
  }
  if (areas.length === 0) return '';
  const cities = new Map<string, number>();
  for (const a of areas) cities.set(a.city, (cities.get(a.city) ?? 0) + a.vehicles);
  const options = [...cities]
    .map(
      ([name, n]) =>
        `<option value="${attr(name)}"${name === city ? ' selected' : ''}>${esc(`${name} (${String(n)})`)}</option>`,
    )
    .join('');
  const missing =
    city && !cities.has(city)
      ? `<option value="${attr(city)}" selected>${esc(`${city} (0)`)}</option>`
      : '';
  const districts = city ? areas.filter((a) => a.city === city) : [];
  const chips =
    districts.length > 1 && city
      ? `<ul class="chips" translate="no" aria-label="${attr(L('Districts', 'İlçeler'))}">
          <li><a href="${attr(huntLink(city))}"${district ? '' : ' aria-current="true"'}>${esc(L(`All of ${city}`, `${city} tümü`))} <span class="count">${String(cities.get(city) ?? 0)}</span></a></li>
          ${districts
            .map(
              (a) =>
                `<li><a href="${attr(huntLink(city, a.district))}"${a.district === district ? ' aria-current="true"' : ''}>${data(a.district)} <span class="count">${String(a.vehicles)}</span></a></li>`,
            )
            .join('')}
        </ul>`
      : '';
  return `<div class="place-bar"><form method="get" action="/hunts" translate="no" data-hunts>
       <label><span class="visually-hidden">${esc(L('City', 'Şehir'))}</span> <select name="city" data-submit data-combo>${missing}${options}</select></label>
       <button class="secondary" type="submit">${esc(L('Show', 'Göster'))}</button>
       ${nearMe()}
     </form>
     ${chips}</div>`;
}

/** Nothing where the agent is looking: say so, and where vehicles are waiting instead. */
function emptyHunts(place: HuntPlace): string {
  const { areas, city } = place;
  if (areas === null || !city) {
    return `<div class="panel empty">${scene('road')}<p>No vehicles to look for here right now. Try another city, or come back later.</p></div>`;
  }
  if (areas.length === 0) {
    return `<div class="panel empty" translate="no">${scene('road')}<p>${esc(L('No vehicles to look for anywhere right now. New ones arrive as companies send them; come back later.', 'Şu anda hiçbir yerde aranacak araç yok. Şirketler gönderdikçe yenileri gelir; daha sonra tekrar bakın.'))}</p></div>`;
  }
  const cities = new Map<string, number>();
  for (const a of areas) cities.set(a.city, (cities.get(a.city) ?? 0) + a.vehicles);
  if (place.district && (cities.get(city) ?? 0) > 0) {
    // Taken by someone else since the districts were counted, most likely.
    return `<div class="panel empty" translate="no">${scene('road')}
      <p>${esc(L(`Nothing left to look for in ${place.district}.`, `${place.district} içinde aranacak araç kalmadı.`))}</p>
      <p><a href="${attr(huntLink(city))}">${esc(L(`See all of ${city}`, `${city} tümünü gör`))}</a></p>
    </div>`;
  }
  const elsewhere = [...cities]
    .filter(([name]) => name !== city)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(
      ([name, n]) =>
        `<li><a href="${attr(huntLink(name))}">${data(name)} <span class="count">${String(n)}</span></a></li>`,
    )
    .join('');
  return `<div class="panel empty" translate="no">${scene('road')}
      <p>${esc(L(`Nothing to look for in ${city} right now.`, `Şu anda ${city} içinde aranacak araç yok.`))}</p>
      <p>${esc(L('Vehicles are waiting in:', 'Araç bekleyen şehirler:'))}</p>
      <ul class="chips">${elsewhere}</ul>
    </div>`;
}

export function hunts(
  nav: Nav,
  list: Hunt[],
  place: HuntPlace,
  profile: AgentProfile,
  errorText: string | null,
  noticeText: string | null,
  /** The agent has never taken a vehicle: show how the work goes. */
  first = false,
): string {
  const guide = first
    ? `<div class="panel guide" translate="no"><h2>${esc(L('How it works', 'Nasıl çalışır'))}</h2>
        <ol class="tracker">
          <li class="now">${icon('car')}<div><strong>${esc(L('Choose a vehicle', 'Bir araç seçin'))}</strong><span>${esc(L('It is yours for a limited time; only you see where to look.', 'Sınırlı bir süre sizindir; nerede aranacağını yalnızca siz görürsünüz.'))}</span></div></li>
          <li>${icon('phone')}<div><strong>${esc(L('See it, photograph it, call 112', 'Görün, fotoğraflayın, 112’yi arayın'))}</strong><span>${esc(L('Never touch the vehicle or speak to its owner. The police do the rest.', 'Araca asla dokunmayın, sahibiyle konuşmayın. Gerisini polis yapar.'))}</span></div></li>
          <li>${icon('wallet')}<div><strong>${esc(L('Upload the documents, get paid', 'Belgeleri yükleyin, ödemenizi alın'))}</strong><span>${esc(L('The tow report and the custodian’s receipt. You are paid the amount shown once the creditor has paid.', 'Çekici tutanağı ve yediemin makbuzu. Alacaklı ödeyince gösterilen tutar size ödenir.'))}</span></div></li>
        </ol></div>`
    : '';
  const cards =
    list.length === 0
      ? emptyHunts(place)
      : `<ul class="cards hunts-list">${list
          .map((h) => {
            const name = [h.make, h.model].filter(Boolean).join(' ');
            const look = [h.year === null ? '' : String(h.year), h.colour ?? '']
              .filter(Boolean)
              .join(' · ');
            const areas = h.areas.map((a) => `${a.district}, ${a.city}`).join(' · ');
            return `<li class="card hunt-card" data-earn="${String(h.earn_kurus)}">
              <div class="plate-group">${plate(h.plate, 'large')}${copyPlate(h.plate)}</div>
              <div class="hunt-mid">
                <div class="hunt-what">
                  ${name ? `<p class="hunt-meta">${data(name)}</p>` : ''}
                  ${look ? `<p class="hint">${data(look)}</p>` : ''}
                  <p class="hunt-where" translate="no">${icon('pin')}<span class="visually-hidden">${esc(L('Areas:', 'Bölgeler:'))}</span> <span>${esc(areas)}</span></p>
                </div>
                <p class="hunt-earn"><span class="hint" translate="no">${esc(L('You earn', 'Kazancınız'))}</span><strong class="earn">${lira(h.earn_kurus)}</strong></p>
              </div>
              <form method="post" action="/hunts/${attr(h.vehicle_id)}/claim">
                <button type="submit">Look for this vehicle</button>
              </form>
            </li>`;
          })
          .join('')}</ul>`;
  return layout(
    'Vehicles',
    { ...nav, current: 'hunts' },
    `${notice(noticeText)}${pageHead({ title: 'Vehicles to find', lede: 'Choose one and it is yours for a limited time. You earn the amount shown when it reaches a custodian car park.' })}
     ${profile.open_claims > 0 ? `<p class="holding" translate="no">${icon('reviews')}<span>${esc(L(profile.open_claims === 1 ? 'You are looking for one vehicle.' : `You are looking for ${String(profile.open_claims)} vehicles.`, profile.open_claims === 1 ? 'Bir aracı arıyorsunuz.' : `${String(profile.open_claims)} aracı arıyorsunuz.`))} <a href="/claims">${esc(L('Go to My work', 'İşlerime git'))}</a></span></p>` : ''}
     ${error(errorText)}
     ${placePicker(place, profile.city ?? '')}
     ${guide}
     ${cards}`,
  );
}

// ---- One claim -------------------------------------------------------------------------------------

const PLACE_KIND: Record<string, [string, string]> = {
  owner_home: ['Home address', 'Ev adresi'],
  work: ['Work address', 'İş adresi'],
  last_seen: ['Last seen', 'En son görüldüğü yer'],
  other: ['Other', 'Diğer'],
};

/**
 * The documents after the police have come, in the order an agent gets them; the police report is
 * optional. The receipt is last because it sends the delivery to staff: everything else should be
 * there by then.
 */
export const STEPS: readonly {
  kind: EvidenceKind;
  label: [string, string];
  hint: [string, string];
  optional?: boolean;
}[] = [
  {
    kind: 'tow_report',
    label: ['Tow truck report', 'Çekici tutanağı'],
    hint: [
      'The driver gives it when the vehicle is loaded. All four corners in the photo, the text readable.',
      'Araç yüklenirken çekici sürücüsü verir. Dört köşesi de fotoğrafta olsun, yazılar okunsun.',
    ],
  },
  {
    kind: 'police_report',
    label: ['Police report', 'Polis tutanağı'],
    hint: ['Only if the police gave you one.', 'Yalnızca polis size verdiyse.'],
    optional: true,
  },
  {
    kind: 'yediemin_vehicle',
    label: ['The vehicle in the car park', 'Otoparktaki araç'],
    hint: [
      'The vehicle inside the custodian car park, with its plate readable.',
      'Araç yediemin otoparkının içinde, plakası okunur şekilde.',
    ],
  },
  {
    kind: 'yediemin_receipt',
    label: ['Custodian’s receipt', 'Yediemin teslim tutanağı'],
    hint: [
      'It must show the plate and chassis number. Sending it starts the check for your payment.',
      'Plaka ve şasi numarası görünmeli. Bunu gönderince ödemeniz için kontrol başlar.',
    ],
  },
];

/**
 * The file picker (2EARL_THEME.md → File picker). The browser's own control reads "Choose File"
 * in English on most phones, so it hides behind one button in the page's language. app.js then
 * shows what was chosen (the photo itself, or the file's name and size), turns the button into
 * "Retake photo" or "Choose another", checks the size before anything is sent, and only then
 * shows the form's submit button (marked data-picker-submit). Without the script the button
 * still opens the chooser and the submit is always there.
 *
 * `label` is HTML: English for the catalog, or already in the page's language.
 */
function picker(o: {
  kind: 'photo' | 'document' | 'files';
  id: string;
  name: string;
  label: string;
  accept: string;
  maxBytes: number;
  hint?: string;
  /** The photo is the page's one task: a wide target, then the photo at full width. */
  large?: boolean;
}): string {
  const [glyph, en, tr]: [IconName, string, string] =
    o.kind === 'photo'
      ? ['camera', 'Take a photo', 'Fotoğraf çek']
      : o.kind === 'files'
        ? ['upload', 'Choose files', 'Dosya seç']
        : ['upload', 'Add the document', 'Belgeyi ekle'];
  const input = [
    `type="file" name="${o.name}" accept="${attr(o.accept)}"`,
    o.kind === 'photo' ? 'capture="environment"' : '',
    o.kind === 'files' ? 'multiple' : 'required',
    `aria-labelledby="${o.id} ${o.id}-pick"`,
  ]
    .filter(Boolean)
    .join(' ');
  return `<div class="picker${o.large ? ' picker-large' : ''}" data-picker="${o.kind}" data-max-bytes="${String(o.maxBytes)}"${o.kind === 'files' ? ` data-max-files="${String(MAX_FILES)}"` : ''}>
    <span class="label" id="${o.id}">${o.label}</span>
    <ul class="picked" data-picked hidden translate="no"></ul>
    <label class="camera"><input ${input}><span class="button${o.kind === 'files' ? ' secondary' : ''}" id="${o.id}-pick" data-pick translate="no">${icon(glyph)} ${esc(L(en, tr))}</span></label>
    ${o.hint ? `<span class="hint">${o.hint}</span>` : ''}
  </div>`;
}

/** A photo taken here, in the app: one, at most 15 MB. */
const photoInput = (id: string, label: string, large = false) =>
  picker({
    kind: 'photo',
    id,
    name: 'photo',
    label,
    accept: 'image/*',
    maxBytes: MAX_PHOTO_BYTES,
    large,
  });

/** A document: the e-Devlet PDF, or a photo of a paper one. */
const documentInput = (id: string, label: string) =>
  picker({
    kind: 'document',
    id,
    name: 'file',
    label,
    accept: 'application/pdf,image/*',
    maxBytes: MAX_DOCUMENT_BYTES,
  });

function uploadForm(claimId: string, kind: EvidenceKind, label: string): string {
  return `<form method="post" action="/claims/${attr(claimId)}/evidence" enctype="multipart/form-data" class="stack upload" data-offline>
    <input type="hidden" name="kind" value="${kind}">
    ${photoInput(`pick-${kind}`, label)}
    <div><button type="submit" data-picker-submit>${esc(L('Upload', 'Yükle'))}</button></div>
  </form>`;
}

/** Where a claim is in its life, shown on every page of it: done, now, still to come. */
type Stage = 'look' | 'police' | 'documents' | 'check';

function claimStages(stage: Stage): string {
  const names: [string, string][] = [
    ['Look', 'Ara'],
    ['112', '112'],
    ['Documents', 'Belgeler'],
    ['Check', 'Kontrol'],
    ['Paid', 'Ödeme'],
  ];
  const now = (['look', 'police', 'documents', 'check'] as const).indexOf(stage);
  return `<ol class="stages" translate="no" aria-label="${attr(L('Where this vehicle is', 'Bu araç hangi aşamada'))}">${names
    .map(
      ([en, tr], i) =>
        `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}><span>${esc(L(en, tr))}</span></li>`,
    )
    .join('')}</ol>`;
}

const stageOf = (c: ClaimDetails['claim'], mine: MyClaim | undefined): Stage =>
  c.state === 'searching'
    ? 'look'
    : mine?.under_review
      ? 'check'
      : mine?.evidence.some((kind) => kind !== 'scene')
        ? 'documents'
        : 'police';

const vehicleName = (d: ClaimDetails) => [d.make, d.model].filter(Boolean).join(' ');

/** The vehicle in one card: its plate, what it looks like, what it pays, the time left. */
function vehicleCard(d: ClaimDetails, mine: MyClaim | undefined, now: number): string {
  const c = d.claim;
  const look = [d.year === null ? '' : String(d.year), d.colour ?? ''].filter(Boolean).join(' · ');
  const checking = mine?.under_review === true;
  return `<section class="capture-head">
      <div class="plate-group">${plate(d.plate, 'large')}${copyPlate(d.plate)}</div>
      <div class="hunt-mid">
        <div>
          <h1>${esc(vehicleName(d))}</h1>
          ${look ? `<p class="hint">${esc(look)}</p>` : ''}
        </div>
        ${typeof d.earn_kurus === 'number' ? `<p class="hunt-earn"><span class="hint">${esc(L('You earn', 'Kazancınız'))}</span><strong class="earn">${lira(d.earn_kurus)}</strong></p>` : ''}
      </div>
      ${checking ? '' : timeBar(c, now)}
      ${claimStages(stageOf(c, mine))}
    </section>`;
}

const mapQuery = (p: { lat: number | null; lng: number | null }, address: string) =>
  encodeURIComponent(
    p.lat !== null && p.lng !== null ? `${String(p.lat)},${String(p.lng)}` : address,
  );

/**
 * One address. app.js adds how far it is and "I looked here", both worked out and kept on the
 * phone: where an agent has been is never sent.
 */
function placeCard(p: ClaimDetails['places'][number]): string {
  const area = `${p.district}, ${p.city}`;
  const fullAddress = `${p.address}, ${area}`;
  const q = mapQuery(p, fullAddress);
  const [en, tr] = PLACE_KIND[p.kind] ?? [p.kind, p.kind];
  return `<li class="place" data-place="${attr(fullAddress)}"${p.lat !== null && p.lng !== null ? ` data-lat="${String(p.lat)}" data-lng="${String(p.lng)}"` : ''}>
      <p class="place-kind"><span>${esc(L(en, tr))}</span><span class="place-distance" data-distance hidden></span></p>
      <p class="place-address"><strong>${esc(p.address)}</strong><span>${esc(area)}</span></p>
      ${p.note ? `<p class="place-note">${icon('info')}<span>${esc(p.note)}</span></p>` : ''}
      <div class="place-actions">
        <a class="button secondary" href="https://www.google.com/maps/dir/?api=1&amp;destination=${q}" rel="noreferrer" target="_blank">${icon('pin')}<span>${esc(L('Directions', 'Yol tarifi'))}</span></a>
        <a class="button secondary quiet" href="https://maps.apple.com/?daddr=${q}" rel="noreferrer" target="_blank">${esc(L('Apple Maps', 'Apple Haritalar'))}</a>
        <button type="button" class="copy-icon" data-copy="${attr(fullAddress)}" aria-label="${attr(L('Copy address', 'Adresi kopyala'))}" translate="no">${icon('copy')}${icon('check')}</button>
      </div>
      <button type="button" class="place-looked" data-looked aria-pressed="false" hidden>${icon('check')}<span data-looked-text>${esc(L('I looked, it isn’t here', 'Baktım, burada yok'))}</span></button>
    </li>`;
}

/** One document after the police: done, the one to do now (open), or later (folded). */
function documentTask(
  claimId: string,
  step: (typeof STEPS)[number],
  number: number,
  state: 'done' | 'now' | 'later',
): string {
  const label = esc(L(...step.label));
  const form = uploadForm(claimId, step.kind, label);
  const body =
    state === 'now'
      ? `<p class="hint">${esc(L(...step.hint))}</p>${form}`
      : `<details><summary>${esc(state === 'done' ? L('Add another photo', 'Bir fotoğraf daha ekle') : L('Upload now', 'Şimdi yükle'))}</summary>
          <p class="hint">${esc(state === 'done' ? L('For a second page, or if the first one is blurred.', 'İkinci sayfa için ya da ilki bulanık çıktıysa.') : L(...step.hint))}</p>${form}</details>`;
  return `<li class="task ${state}"${state === 'now' ? ' aria-current="step"' : ''}>
      <span class="task-mark" aria-hidden="true">${state === 'done' ? icon('check') : String(number)}</span>
      <div class="task-body">
        <h3>${label}${step.optional && state !== 'done' ? ` <span class="hint">${esc(L('if you were given one', 'verildiyse'))}</span>` : ''}${state === 'done' ? ` <span class="task-done">${esc(L('Uploaded', 'Yüklendi'))}</span>` : ''}</h3>
        ${body}
      </div>
    </li>`;
}

/** Giving the vehicle up: always behind a second step. */
const giveUp = (claimId: string) =>
  `<p>${esc(L('Someone else can then look for it. You can’t take it again for a while.', 'Bu durumda başka biri onu arayabilir. Bir süre onu yeniden alamazsınız.'))}</p>
   <form method="post" action="/claims/${attr(claimId)}/release" class="actions">
     <button class="secondary" type="submit">${esc(L('Yes, give it up', 'Evet, vazgeç'))}</button>
   </form>`;

export function claim(
  nav: Nav,
  d: ClaimDetails,
  mine: MyClaim | undefined,
  agentId: string,
  now: number,
  errorText: string | null,
  noticeText: string | null,
  /** Come from the call page because the vehicle left: what to do then is open. */
  gone = false,
): string {
  const c = d.claim;
  const searching = c.state === 'searching';
  const checking = mine?.under_review === true;
  // Who was shown these addresses, and when: on every screenshot.
  const stamp = esc(`${agentId.slice(0, 8)} ${new Date(now * 1000).toISOString().slice(0, 16)} `);
  const located = d.places.some((p) => p.lat !== null && p.lng !== null);
  const places = `<div class="confidential">
      <div class="watermark" aria-hidden="true">${stamp.repeat(60)}</div>
      <p class="hint">${icon('lock')}<span>${esc(L('Confidential. Don’t write these down or share them.', 'Gizli. Not etmeyin, paylaşmayın.'))}</span></p>
      ${searching && located && d.places.length > 1 ? `<p data-nearest hidden><button type="button" class="secondary" data-nearest-ask>${icon('pin')}<span>${esc(L('Show the nearest first', 'En yakını başa al'))}</span></button> <span class="hint" data-nearest-status role="status"></span></p>` : ''}
      <ul class="places"${searching ? ` data-places="${attr(c.id)}"` : ''}>${d.places.map(placeCard).join('')}</ul>
      ${searching ? `<p class="notice" data-all-looked hidden>${esc(L('You have looked everywhere. Try again at another hour, such as early morning or late evening, or give the vehicle up.', 'Hepsine baktınız. Sabah erken ya da akşam geç gibi başka bir saatte yeniden deneyin ya da araçtan vazgeçin.'))}</p>` : ''}
    </div>`;

  const main = searching
    ? `<section class="capture-main">
        <h2>${esc(L('Where to look', 'Nerede aranmalı'))}</h2>
        ${places}
      </section>`
    : `<section class="capture-main">
        ${documents(c.id, mine)}
        ${checking ? '' : `<details class="capture-fold"><summary>${esc(L('Addresses of this vehicle', 'Bu aracın adresleri'))}</summary>${places}</details>`}
      </section>`;

  const side = searching
    ? `<div class="capture-dock">
         <a class="button" href="/claims/${attr(c.id)}/found">${icon('camera')}<span>${esc(L('I see the vehicle', 'Aracı görüyorum'))}</span></a>
         <p class="hint">${esc(L('One photo, then you call 112.', 'Bir fotoğraf çekin, sonra 112’yi arayın.'))} <span class="on-computer">${esc(L('Do this on your phone, beside the vehicle: open Emanet Saha there and go to My work.', 'Bunu aracın yanında, telefonunuzdan yapın: Emanet Saha’yı orada açıp İşlerim’e girin.'))}</span></p>
       </div>
       <details class="capture-fold capture-more"><summary>${esc(L('Give this vehicle up', 'Bu araçtan vazgeç'))}</summary>${giveUp(c.id)}</details>`
    : checking
      ? ''
      : `<section class="capture-police">
           <h2>${esc(L('Police', 'Polis'))}</h2>
           ${d.sighting ? `<p class="hint">${esc(L('You reported it at', 'Bildirdiğiniz zaman:'))} ${clock(d.sighting.taken_at)}</p>` : ''}
           <a class="button secondary" href="/claims/${attr(c.id)}/call">${icon('phone')}<span>${esc(L('Call 112 again', '112’yi yeniden ara'))}</span></a>
         </section>
         <details class="capture-fold capture-more" id="gone"${gone ? ' open' : ''}><summary>${esc(L('It left, or the police didn’t take it', 'Araç gitti ya da polis almadı'))}</summary>
           <p>${esc(L('Don’t follow it. If you come across it again, report it again: the new place and time are recorded.', 'Takip etmeyin. Yeniden rastlarsanız yeniden bildirin; yeni yer ve saat kaydedilir.'))}</p>
           <p><a class="button secondary" href="/claims/${attr(c.id)}/found?again=1">${icon('camera')}<span>${esc(L('I see it again', 'Aracı yeniden görüyorum'))}</span></a></p>
           <h3>${esc(L('Or give the vehicle up', 'Ya da araçtan vazgeçin'))}</h3>
           ${giveUp(c.id)}
         </details>`;
  return layout(
    'Vehicle',
    { ...nav, current: 'claims' },
    `${crumbs(['<a href="/claims">My work</a>', data(plateText(d.plate))])}
     ${notice(noticeText)}
     ${error(errorText)}
     <div class="capture is-${stageOf(c, mine)}" translate="no">
       ${vehicleCard(d, mine, now)}
       ${main}
       ${side}
     </div>`,
  );
}

/** What is still to upload, one at a time; once the receipt is in, what happens next. */
function documents(claimId: string, mine: MyClaim | undefined): string {
  const have = new Set(mine?.evidence ?? []);
  const progress = requiredProgress(have);
  // The sighting was recorded but its photo wasn't stored (a lost connection, a photo used
  // before): without it staff can't confirm the delivery, so it is asked for again first.
  const missingScene = mine !== undefined && !have.has('scene');
  const current = missingScene ? null : STEPS.find((s) => !s.optional && !have.has(s.kind));
  const scene = missingScene
    ? `<div class="panel"><p class="error" role="alert">${esc(L('The photo of the vehicle where you found it is missing. Take it now, with the plate in view.', 'Aracı bulduğunuz yerdeki fotoğraf eksik. Plakası görünecek şekilde şimdi çekin.'))}</p>${uploadForm(claimId, 'scene', esc(L('Photo of the vehicle', 'Aracın fotoğrafı')))}</div>`
    : '';
  const checking = mine?.under_review
    ? `<div class="panel capture-check">${icon('reviews')}<div><h2>${esc(L('Emanet is checking your documents', 'Emanet belgelerinizi kontrol ediyor'))}</h2>
        <p>${esc(L('Nothing to do now. Once they are accepted, the payment appears under Earnings; if not, you’ll see why under My work.', 'Şimdi yapmanız gereken bir şey yok. Kabul edilince ödeme Kazançlar’da görünür; edilmezse nedenini İşlerim’de görürsünüz.'))}</p>
        ${current ? `<p><strong>${esc(L('One photo is still missing below. Add it so the check isn’t held up.', 'Aşağıda bir fotoğraf eksik. Kontrol gecikmesin diye ekleyin.'))}</strong></p>` : ''}</div></div>`
    : '';
  return `${checking}${scene}
      <div class="tasks-head">
        <h2>${esc(L('Documents', 'Belgeler'))}</h2>
        <span class="hint">${esc(L(`${String(progress.done)} of ${String(progress.total)} uploaded`, `${String(progress.total)} belgeden ${String(progress.done)} tanesi yüklendi`))}</span>
        <progress class="evidence-progress" max="${String(progress.total)}" value="${String(progress.done)}" aria-label="${attr(L('Required documents', 'Gerekli belgeler'))}" translate="no"></progress>
      </div>
      <ol class="tasks">${STEPS.map((s, i) =>
        documentTask(
          claimId,
          s,
          i + 1,
          have.has(s.kind) ? 'done' : s === current ? 'now' : 'later',
        ),
      ).join('')}</ol>`;
}

/**
 * Reporting a sighting: compare the plate, one photo, send. With app.js the call to 112 comes up
 * at the moment of sending and the photo goes in the background, so nobody waits for an upload
 * beside the vehicle. Without it, the form leads to /call as before.
 */
export function found(nav: Nav, d: ClaimDetails, errorText: string | null): string {
  const id = attr(d.claim.id);
  return layout(
    'Report a sighting',
    { ...nav, current: 'claims' },
    `${crumbs(['<a href="/claims">My work</a>', `<a href="/claims/${id}" translate="no">${esc(plateText(d.plate))}</a>`, 'Report a sighting'])}
     ${error(errorText)}
     <div class="sight" translate="no" data-sight>
       <section class="sight-compare">
         <h1>${esc(L('Is it this plate?', 'Plaka bu mu?'))}</h1>
         ${plate(d.plate, 'large')}
         <p class="hint">${esc([vehicleName(d), d.year === null ? '' : String(d.year), d.colour ?? ''].filter(Boolean).join(' · '))}</p>
       </section>
       <form method="post" action="/claims/${id}/found" enctype="multipart/form-data" class="stack" id="sighting" data-offline>
         <input type="hidden" name="lat"><input type="hidden" name="lng"><input type="hidden" name="accuracy"><input type="hidden" name="taken_at">
         ${photoInput('pick-sighting', esc(L('One photo of the vehicle, with its plate readable', 'Aracın, plakası okunan bir fotoğrafı')), true)}
         <div class="location-box" data-location-box>
           ${icon('pin')}
           <div>
             <p class="location-status" data-location role="status">${esc(L('Finding your location…', 'Konumunuz alınıyor…'))}</p>
             <p class="hint" data-location-help>${esc(L('It is sent with the photo. No signal is needed.', 'Fotoğrafla birlikte gönderilir. İnternet çekmese de olur.'))}</p>
             <button type="button" class="secondary" data-location-retry hidden>${esc(L('Try again', 'Yeniden dene'))}</button>
           </div>
         </div>
         <div class="sight-send"><button type="submit" data-picker-submit>${esc(L('Send and call 112', 'Gönder ve 112’yi ara'))}</button></div>
       </form>
       <p class="hint">${esc(L('Don’t touch the vehicle and don’t wait at the owner’s door.', 'Araca dokunmayın, sahibinin kapısında beklemeyin.'))} <a href="tel:112">${esc(L('Is it about to leave? Call 112 first.', 'Araç gitmek üzere mi? Önce 112’yi arayın.'))}</a></p>
     </div>
     <div class="call-now" translate="no" data-call hidden>${callSteps(d)}</div>`,
  );
}

/** How near a known address must be to a sighting to name it to the police. */
const NEAR_METRES = 150;

function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** Where the vehicle is, for the police: the known address it stands at, and the point on a map. */
function whereNow(d: ClaimDetails): string {
  const s = d.sighting;
  if (!s) {
    return `<p data-where-text>${esc(L('Say the street, the number and something nearby.', 'Sokağı, numarayı ve yakındaki bir yeri söyleyin.'))}</p>`;
  }
  const near = d.places
    .flatMap((p) =>
      p.lat === null || p.lng === null
        ? []
        : [{ p, metres: metresBetween(s, { lat: p.lat, lng: p.lng }) }],
    )
    .sort((a, b) => a.metres - b.metres)[0];
  const point = `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`;
  return `${
    near && near.metres <= NEAR_METRES
      ? `<p><strong>${esc(`${near.p.address}, ${near.p.district}`)}</strong> <span class="hint">${esc(L('is close by; check the street sign.', 'yakınınızda; sokak tabelasından doğrulayın.'))}</span></p>`
      : `<p>${esc(L('Say the street, the number and something nearby.', 'Sokağı, numarayı ve yakındaki bir yeri söyleyin.'))}</p>`
  }
    <p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${String(s.lat)},${String(s.lng)}`)}" rel="noreferrer" target="_blank">${esc(L('See the street name on the map', 'Sokak adını haritada gör'))}</a> <span class="hint">${esc(point)}</span></p>`;
}

/** The call: the button, what to say piece by piece, how to behave, what comes after. */
function callSteps(d: ClaimDetails): string {
  const id = attr(d.claim.id);
  const vehicle = [vehicleName(d), d.colour ?? ''].filter(Boolean).join(', ');
  return `<p class="send-status" data-send-status role="status" hidden></p>
     <h1 tabindex="-1">${esc(L('Call 112 now', 'Şimdi 112’yi arayın'))}</h1>
     <p><a class="button call" href="tel:112">${icon('phone')}<span>${esc(L('Call 112', '112’yi ara'))}</span></a> <span class="hint on-computer">${esc(L('On a computer: dial 112 on your phone.', 'Bilgisayardaysanız telefonunuzdan 112’yi çevirin.'))}</span></p>
     <section class="panel say">
       <h2>${esc(L('Say this', 'Şunu söyleyin'))}</h2>
       <p class="say-line">${esc(L('“A vehicle with a seizure order is parked here.”', '“Burada yakalama şerhli bir araç park halinde.”'))}</p>
       <dl>
         <div><dt>${esc(L('Plate', 'Plaka'))}</dt><dd>${plate(d.plate, 'large')}</dd></div>
         <div><dt>${esc(L('Vehicle', 'Araç'))}</dt><dd>${esc(vehicle)}</dd></div>
         <div><dt>${esc(L('Place', 'Yer'))}</dt><dd data-where>${whereNow(d)}</dd></div>
       </dl>
     </section>
     <section>
       <h2>${esc(L('While you wait', 'Beklerken'))}</h2>
       <ul class="wait-rules">
         <li>${esc(L('Stay at a distance. Don’t touch the vehicle.', 'Uzak durun. Araca dokunmayın.'))}</li>
         <li>${esc(L('If the owner comes, don’t talk about the debt. Leave if it gets tense.', 'Sahibi gelirse borç hakkında konuşmayın. Ortam gerilirse ayrılın.'))}</li>
         <li>${esc(L('Do what the police tell you, even if they don’t take the vehicle.', 'Aracı almasalar bile polisin söylediklerini yapın.'))}</li>
       </ul>
     </section>
     <section class="after-call" data-after>
       <h2>${esc(L('What happened?', 'Ne oldu?'))}</h2>
       <a class="after-choice" href="/claims/${id}">${icon('file')}<span><strong>${esc(L('The tow truck took it', 'Çekici aracı aldı'))}</strong><span class="hint">${esc(L('Upload the documents', 'Belgeleri yükleyin'))}</span></span>${icon('arrow')}</a>
       <a class="after-choice" href="/claims/${id}?gone=1#gone">${icon('undo')}<span><strong>${esc(L('It left, or the police didn’t take it', 'Araç gitti ya da polis almadı'))}</strong><span class="hint">${esc(L('Report it again later, or give it up', 'Sonra yeniden bildirin ya da vazgeçin'))}</span></span>${icon('arrow')}</a>
     </section>`;
}

export function call(nav: Nav, d: ClaimDetails): string {
  return layout(
    'Call the police',
    { ...nav, current: 'claims' },
    `${crumbs(['<a href="/claims">My work</a>', `<a href="/claims/${attr(d.claim.id)}" translate="no">${esc(plateText(d.plate))}</a>`, 'Call the police'])}
     <div class="call-now" translate="no">${callSteps(d)}</div>`,
  );
}

// ---- My work and earnings --------------------------------------------------------------------------

const CLOSE_TEXT: Record<string, string> = {
  expired: 'Time ran out',
  released: 'Given up',
  delivered: 'In custody',
  revoked: 'Taken back by Emanet',
  rejected: 'Not accepted',
};

const PAYOUT_TEXT: Record<string, string> = {
  awaiting_receipt: 'Waiting for the creditor’s payment',
  ready: 'Payment being prepared',
  approved: 'Payment ordered',
  sent: 'Paid',
  cancelled: 'Cancelled',
};

/** How much of the time on a vehicle is gone, with what is left in words. */
function timeBar(c: Pick<MyClaim, 'claimed_at' | 'expires_at'>, now: number): string {
  const total = Math.max(1, c.expires_at - c.claimed_at);
  const left = Math.max(0, Math.min(total, c.expires_at - now));
  const urgent = c.expires_at - now < URGENT_SECONDS;
  return `<div class="time-bar${urgent ? ' is-urgent' : ''}">
      <p>${icon('clock')}<strong class="countdown-text${urgent ? ' is-urgent' : ''}" data-expires="${String(c.expires_at)}" translate="no">${esc(timeLeft(c.expires_at, now))}</strong><span class="hint" translate="no">${L(`until ${clock(c.expires_at)}`, `${clock(c.expires_at)} saatine kadar`)}</span></p>
      <progress max="${String(total)}" value="${String(left)}" aria-label="${attr(L('Time left', 'Kalan süre'))}" translate="no"></progress>
    </div>`;
}

/** Under three hours, a deadline is said in red. */
const URGENT_SECONDS = 3 * 3600;

/** What an open vehicle waits for, in a word. */
const openStatus = (c: MyClaim) =>
  c.under_review
    ? 'Staff are checking the evidence'
    : c.state === 'reporting'
      ? 'Police called'
      : 'Looking';

/** An open vehicle: its plate, its time, what is still missing, and the one next step. */
function openWork(c: MyClaim, now: number, main: boolean): string {
  const progress = c.state === 'reporting' ? requiredProgress(new Set(c.evidence)) : null;
  return `<li class="card work-card">
      <div class="work-top">
        <div class="plate-group">${plate(c.plate, 'large')}${copyPlate(c.plate)}</div>
        <span class="status${c.state === 'reporting' ? ' active' : ' info'}">${openStatus(c)}</span>
      </div>
      <p class="hunt-meta">${data(`${c.make} ${c.model}`)}</p>
      ${timeBar(c, now)}
      ${progress ? `<div class="evidence-summary" translate="no"><p class="hint">${esc(L(`${String(progress.done)} of ${String(progress.total)} required documents uploaded`, `Gerekli ${String(progress.total)} belgeden ${String(progress.done)} tanesi yüklendi`))}</p><progress class="evidence-progress" max="${String(progress.total)}" value="${String(progress.done)}">${String(progress.done)} / ${String(progress.total)}</progress></div>` : ''}
      <a class="button${main ? '' : ' secondary'}" href="/claims/${attr(c.id)}"><span>${c.state === 'reporting' ? 'Upload documents' : 'Continue'}</span>${icon('arrow')}</a>
    </li>`;
}

/** Words the pages pick by a state from core, for the test that each has its translation. */
export const STATE_TEXT = () => [
  ...Object.values(STATUS_TEXT),
  ...Object.values(CLOSE_TEXT),
  ...Object.values(PAYOUT_TEXT),
];

export function claims(nav: Nav, list: MyClaim[], noticeText: string | null, now: number): string {
  const open = list.filter((c) => c.closed_at === null).sort((a, b) => a.expires_at - b.expires_at);
  const before = list.filter((c) => c.closed_at !== null);
  const past = (c: MyClaim) => {
    const paid = c.close_reason === 'delivered' && c.payout_status;
    const status = paid
      ? (PAYOUT_TEXT[c.payout_status ?? ''] ?? data(c.payout_status ?? ''))
      : (CLOSE_TEXT[c.close_reason ?? ''] ?? '—');
    const tone = paid
      ? (c.payout_status ?? '')
      : c.close_reason === 'delivered'
        ? 'active'
        : c.close_reason === 'rejected'
          ? 'rejected'
          : '';
    return `<li class="past-row">
      ${plate(c.plate)}
      <div class="row-text"><strong>${data(`${c.make} ${c.model}`)}</strong><span>${clock(c.closed_at ?? c.claimed_at)}</span></div>
      <span class="status ${attr(tone)}">${status}</span>
      ${c.close_reason === 'rejected' && c.close_note ? `<p class="past-note">Why it wasn’t accepted: ${data(c.close_note)}</p>` : ''}
    </li>`;
  };
  return layout(
    'My work',
    { ...nav, current: 'claims' },
    `${notice(noticeText)}${pageHead({ title: 'My work', lede: 'The vehicles you are looking for now, and what happened to the ones before.' })}
     ${
       open.length
         ? `<section><h2 class="section-title" translate="no">${esc(L('Now', 'Şimdi'))} <span class="count">${String(open.length)}</span></h2><ul class="cards work-list">${open.map((c, i) => openWork(c, now, i === 0)).join('')}</ul></section>`
         : `<div class="panel empty" translate="no">${scene('plate')}<p>${esc(before.length ? L('You aren’t looking for a vehicle now.', 'Şu an bir araç aramıyorsunuz.') : L('Nothing yet. The vehicles you take appear here.', 'Henüz bir şey yok. Aldığınız araçlar burada görünür.'))}</p><p><a class="button" href="/hunts">${icon('car')}<span>${esc(L('Find a vehicle', 'Araç bul'))}</span></a></p></div>`
     }
     ${
       before.length
         ? card({
             title: `<span translate="no">${esc(L('Earlier', 'Önceki'))}</span>`,
             count: String(before.length),
             flush: true,
             body: `<ul class="rows past-list">${before.map(past).join('')}</ul>`,
           })
         : ''
     }`,
  );
}

const STATEMENT_NOTE = () =>
  L(
    'A summary of the payment for your own records. It is not an invoice or a tax document.',
    'Ödemenin kendi kayıtlarınız için özeti. Fatura ya da vergi belgesi değildir.',
  );

export function earnings(nav: Nav, e: Earnings, profile: AgentProfile): string {
  const steps = `<ol class="tracker" translate="no">
      <li>${icon('car')}<div><strong>${esc(L('You deliver', 'Teslim edersiniz'))}</strong><span>${esc(L('Emanet checks your photos and the custodian’s receipt.', 'Emanet fotoğraflarınızı ve yediemin makbuzunu kontrol eder.'))}</span></div></li>
      <li>${icon('clock')}<div><strong>${esc(L('The creditor pays', 'Alacaklı öder'))}</strong><span>${esc(L('Your payment is released once the creditor has paid for the vehicle.', 'Araç için alacaklı ödeme yapınca ödemeniz serbest kalır.'))}</span></div></li>
      <li>${icon('wallet')}<div><strong>${esc(L('We pay your IBAN', 'IBAN’ınıza öderiz'))}</strong><span>${esc(L('Net of any withholding tax. Open a payment for its statement.', 'Varsa stopaj düşülmüş net tutar. Özeti için ödemeyi açın.'))}</span></div></li>
    </ol>`;
  const pay = (p: Earnings['payouts'][number]) =>
    `<li><a class="row-link pay-row" href="/earnings/${attr(p.id)}">
       ${plate(p.plate)}
       <span class="row-text"><span class="status ${attr(p.status)}">${PAYOUT_TEXT[p.status] ?? data(p.status)}</span><span class="pay-parts"><span translate="no">${esc(L('Gross', 'Brüt'))} ${lira(p.gross_kurus)} · ${esc(L('Withheld', 'Kesinti'))} ${lira(p.withholding_kurus)}</span> · ${clock(p.updated_at)}</span></span>
       <span class="row-end"><strong class="${p.status === 'cancelled' ? 'is-off' : 'earn'}">${lira(p.net_kurus)}</strong>${icon('arrow')}</span>
     </a></li>`;
  return layout(
    'Earnings',
    { ...nav, current: 'earnings' },
    `${pageHead({
      title: 'Earnings',
      ...(e.payouts.length
        ? {
            actions: `<a class="button secondary" href="/earnings.csv" translate="no">${icon('download')}<span>${esc(L('Download all (CSV)', 'Tümünü indir (CSV)'))}</span></a>`,
          }
        : {}),
    })}
     ${stats([
       stat({
         label: 'On its way',
         value: lira(e.pending_kurus),
         tone: e.pending_kurus > 0 ? 'wait' : 'quiet',
         icon: icon('clock'),
       }),
       stat({
         label: 'Paid',
         value: lira(e.paid_kurus),
         tone: e.paid_kurus > 0 ? 'good' : 'quiet',
         icon: icon('wallet'),
       }),
     ])}
     ${profile.iban_verified ? '' : '<p class="error">Your IBAN hasn’t been checked yet. Payments wait until Emanet has checked it is in your name.</p>'}
     ${
       e.payouts.length === 0
         ? `<div class="panel empty">${scene('inbox')}<p>No payments yet.</p></div>${steps}`
         : split(
             `${card({
               title: `<span translate="no">${esc(L('Payments', 'Ödemeler'))}</span>`,
               count: String(e.payouts.length),
               flush: true,
               body: `<ul class="rows">${e.payouts.map(pay).join('')}</ul>`,
               foot: `<span class="hint" translate="no">${esc(L('Amounts on the right are net to you. Open a payment for its statement.', 'Sağdaki tutarlar size net ödenendir. Özeti için ödemeyi açın.'))}</span>`,
             })}
              ${yearTable(e)}`,
             `${card({
               title: `<span translate="no">${esc(L('How you are paid', 'Nasıl ödenir'))}</span>`,
               body: `${steps}<p class="hint" translate="no">${esc(STATEMENT_NOTE())}</p>`,
             })}
              ${card({
                title: `<span translate="no">${esc(L('Paid to', 'Ödeme hesabı'))}</span>`,
                body: `<p class="iban-line" translate="no">${esc(maskedIban(profile.iban))}</p><p><a href="/account#payment" translate="no">${esc(L('Change the IBAN or how you are paid', 'IBAN’ı ya da ödeme şeklini değiştir'))}</a></p>`,
              })}`,
           )
     }`,
  );
}

/** An IBAN by its ends: enough to recognise, not to read over a shoulder. */
const maskedIban = (iban: string | null) =>
  iban ? `${iban.slice(0, 4)} •••• •••• ${iban.slice(-4)}` : '—';

/**
 * Each calendar year in totals, for the agent's own records or tax return, and the accountant's
 * warning when payments on a gider pusulası pass the yearly limit.
 */
function yearTable(e: Earnings): string {
  const years = e.years ?? [];
  if (years.length === 0) return '';
  const limit = e.unregistered_limit_kurus ?? 0;
  const now = years[0];
  const over = limit > 0 && now !== undefined && now.unregistered_gross_kurus > limit;
  return `<section class="years" translate="no">
      <h2 class="section-title">${esc(L('By year', 'Yıllara göre'))}</h2>
      ${
        over
          ? `<p class="error" role="status">${esc(L(`In ${now.year} you have earned more on gider pusulası than the limit Emanet’s accountant set (${liraText(limit)}). Consider registering for tax: talk to a tax adviser. Your payments go on; from then on you would issue your own e-Fatura or e-SMM.`, `${now.year} yılında gider pusulasıyla kazancınız Emanet’in mali müşavirinin belirlediği sınırı (${liraText(limit)}) aştı. Vergi mükellefiyeti açmayı düşünün: bir mali müşavire danışın. Ödemeleriniz sürer; o andan itibaren kendi e-Faturanızı veya e-SMM’nizi düzenlersiniz.`))}</p>`
          : ''
      }
      <div class="table-wrap year-wrap"><table class="year-table"><thead><tr><th>${esc(L('Year', 'Yıl'))}</th><th class="num">${esc(L('Payments', 'Ödeme'))}</th><th class="num">${esc(L('Fee before VAT', 'KDV hariç bedel'))}</th><th class="num">${esc(L('VAT', 'KDV'))}</th><th class="num">${esc(L('Withheld', 'Stopaj'))}</th><th class="num">${esc(L('Net', 'Net'))}</th></tr></thead><tbody>${years
        .map(
          (y) =>
            `<tr><td>${data(y.year)}</td><td class="num" data-label="${attr(L('Payments', 'Ödeme'))}">${String(y.payouts)}</td><td class="num" data-label="${attr(L('Fee before VAT', 'KDV hariç bedel'))}">${lira(y.gross_kurus)}</td><td class="num" data-label="${attr(L('VAT', 'KDV'))}">${lira(y.kdv_kurus)}</td><td class="num" data-label="${attr(L('Withheld', 'Stopaj'))}">${lira(y.withholding_kurus)}</td><td class="num" data-label="${attr(L('Net', 'Net'))}">${lira(y.net_kurus)}</td></tr>`,
        )
        .join('')}</tbody></table></div>
      <p class="hint">${esc(L('By the year each fee was booked (the delivery). The withholding was declared and paid by Emanet.', 'Her ücretin kaydedildiği yıla (teslim) göre. Stopajı Emanet beyan etti ve ödedi.'))}</p>
    </section>`;
}

/** Emanet's details, for the agent's own e-Fatura or e-SMM. */
export interface BillTo {
  name: string;
  address: string;
  taxOffice: string;
  vkn: string;
}

/**
 * For an agent registered for VAT: the document to issue, to whom and for what, and where to
 * enter its number. Until then the payment can't be sent.
 */
function documentAsk(
  p: Earnings['payouts'][number],
  billTo: BillTo | null,
  error: string | null,
  taxClass?: TaxClass | null,
): string {
  const kind =
    p.document_kind === 'e_smm'
      ? L('an e-SMM', 'e-SMM')
      : taxClass === 'company'
        ? L('an e-Fatura', 'e-Fatura')
        : L('an e-Fatura or e-Arşiv invoice', 'e-Fatura veya e-Arşiv fatura');
  if (p.document_no) {
    return `<div class="panel"><p translate="no">${icon('check')} ${esc(L('Your document is recorded:', 'Belgeniz kayıtlı:'))} <strong>${data(p.document_no)}</strong></p></div>`;
  }
  if (p.status === 'sent' || p.status === 'cancelled') return '';
  return `<section class="panel" id="document" translate="no">
      <h2>${esc(L('Your document for this payment', 'Bu ödeme için belgeniz'))}</h2>
      <p>${esc(L(`Issue ${kind} to Emanet with these amounts, then enter its number here. Without it the payment can’t be sent.`, `Emanet adına bu tutarlarla ${kind} düzenleyin, sonra numarasını buraya girin. Belge olmadan ödeme gönderilemez.`))}</p>
      ${
        billTo
          ? `<dl class="facts"><dt>${esc(L('Bill to', 'Alıcı'))}</dt><dd>${data(billTo.name)}</dd><dt>${esc(L('Address', 'Adres'))}</dt><dd>${data(billTo.address)}</dd><dt>${esc(L('Tax office and number', 'Vergi dairesi ve no'))}</dt><dd>${data(`${billTo.taxOffice} · ${billTo.vkn}`)} <button type="button" class="secondary copy-btn" data-copy="${attr(billTo.vkn)}">${esc(L('Copy VKN', 'VKN kopyala'))}</button></dd>
             <dt>${esc(L('Fee before VAT', 'KDV hariç bedel'))}</dt><dd>${lira(p.gross_kurus)}</dd>
             <dt>${esc(L('VAT', 'KDV'))}</dt><dd>${lira(p.kdv_kurus ?? 0)}</dd>
             ${p.withholding_kurus > 0 ? `<dt>${esc(L('Income tax withheld', 'Gelir vergisi stopajı'))}</dt><dd>${lira(p.withholding_kurus)}${p.withholding_basis ? ` (${data(p.withholding_basis)})` : ''}</dd>` : ''}
             <dt>${esc(L('Paid to you', 'Size ödenecek'))}</dt><dd><strong>${lira(p.net_kurus)}</strong></dd></dl>`
          : `<p class="hint">${esc(L('Emanet’s billing details aren’t published yet. Ask us through Help.', 'Emanet’in fatura bilgileri henüz yayımlanmadı. Yardım’dan bize sorun.'))}</p>`
      }
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      <form method="post" action="/earnings/${attr(p.id)}/document" class="stack">
        <label>${esc(L('Document number', 'Belge numarası'))} <input name="number" required maxlength="16" pattern="[A-Za-z0-9]{3}20[0-9]{11}" placeholder="ABC2026000000001" autocomplete="off" spellcheck="false"></label>
        <label>${esc(L('Document date', 'Belge tarihi'))} <input name="date" type="date" required></label>
        <div><button type="submit">${esc(L('Send the number', 'Numarayı gönder'))}</button></div>
      </form>
    </section>`;
}

export function statement(
  nav: Nav,
  p: Earnings['payouts'][number],
  profile: AgentProfile,
  billTo: BillTo | null = null,
  error: string | null = null,
): string {
  const day = (unix: number) => dateText(unix);
  const iban = profile.iban ? `TR•• •••• •••• •••• •••• ${profile.iban.slice(-4)}` : '—';
  const row = (label: string, value: string) =>
    `<dt translate="no">${esc(label)}</dt><dd>${value}</dd>`;
  return layout(
    'Payment statement',
    { ...nav, current: 'earnings' },
    `${crumbs(['<a href="/earnings">Earnings</a>', `<span translate="no">${esc(L('Payment statement', 'Ödeme özeti'))}</span>`])}
     <h1 translate="no">${esc(L('Payment statement', 'Ödeme özeti'))}</h1>
     <div class="panel"><dl class="facts">
       ${row(L('Paid to', 'Alıcı'), data(profile.legal_name ?? '—'))}
       ${row('IBAN', data(iban))}
       ${row(L('Vehicle', 'Araç'), plate(p.plate))}
       ${row(L('Fee before VAT', 'KDV hariç bedel'), lira(p.gross_kurus))}
       ${(p.kdv_kurus ?? 0) > 0 ? row(L('VAT', 'KDV'), lira(p.kdv_kurus ?? 0)) : ''}
       ${row(L('Withholding tax', 'Stopaj'), `${lira(p.withholding_kurus)}${p.withholding_basis ? ` <span class="hint" translate="no">${esc(p.withholding_basis)}</span>` : ''}`)}
       ${p.document_kind ? row(L('Document', 'Belge'), p.document_kind === 'gider_pusulasi' ? `${esc(L('Gider pusulası, issued by Emanet', 'Gider pusulası, Emanet düzenler'))}${p.document_no ? ` · ${data(p.document_no)}` : ''}` : `${esc(p.document_kind === 'e_smm' ? 'e-SMM' : profile.tax_class === 'company' ? 'e-Fatura' : L('e-Fatura / e-Arşiv', 'e-Fatura / e-Arşiv'))} · ${p.document_no ? data(p.document_no) : `<strong>${esc(L('not entered yet', 'henüz girilmedi'))}</strong>`}`) : ''}
       ${row(L('Net to you', 'Size net'), `<strong>${lira(p.net_kurus)}</strong>`)}
       ${row(L('Status', 'Durum'), PAYOUT_TEXT[p.status] ?? data(p.status))}
       ${row(L('Created', 'Oluşturuldu'), data(day(p.created_at)))}
       ${row(L('Last change', 'Son değişiklik'), data(day(p.updated_at)))}
       ${p.bank_ref ? row(L('Bank reference', 'Banka referansı'), `${data(p.bank_ref)} <button type="button" class="secondary copy-btn noprint" data-copy="${attr(p.bank_ref)}" translate="no">${esc(L('Copy', 'Kopyala'))}</button>`) : ''}
       ${row(L('Emanet payment number', 'Emanet ödeme numarası'), `${data(p.id)} <button type="button" class="secondary copy-btn noprint" data-copy="${attr(p.id)}" translate="no">${esc(L('Copy', 'Kopyala'))}</button>`)}
     </dl></div>
     ${p.document_kind === 'e_smm' || p.document_kind === 'e_fatura' ? documentAsk(p, billTo, error, profile.tax_class) : ''}
     ${p.document_kind === 'gider_pusulasi' && p.document_no ? `<p class="noprint" translate="no"><a class="button secondary" href="/earnings/${attr(p.id)}/gider-pusulasi">${esc(L('Your copy of the gider pusulası', 'Gider pusulası nüshanız'))}</a></p>` : ''}
     <p class="hint" translate="no">${esc(STATEMENT_NOTE())}</p>
     <p class="hint noprint" translate="no">${esc(L('To keep a copy, use your browser’s Print and choose Save as PDF.', 'Kopyasını saklamak için tarayıcınızın Yazdır seçeneğinde PDF olarak kaydet’i seçin.'))}</p>
     <p class="noprint"><a href="/support/new?category=payment&amp;about=${encodeURIComponent(`${p.plate ?? ''} ${p.id}`.trim())}" translate="no">${esc(L('Question about this payment?', 'Bu ödemeyle ilgili sorunuz mu var?'))}</a></p>`,
  );
}

const tl = (kurus: number) =>
  `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;

/**
 * The agent's copy of the gider pusulası Emanet issued for a payment (VUK 234: one copy to the
 * person paid). In Turkish only: it is a tax document. Emanet's copy, with the ID number and the
 * signature, stays with Emanet.
 */
export function giderPusulasiCopy(nav: Nav, d: PayoutDocumentView): string {
  const rate = `%${(d.withholding_bp / 100).toLocaleString('tr-TR')}`;
  const issuer = d.bill_to;
  return layout(
    // Also the file name a browser suggests for the PDF.
    `Gider pusulası ${d.document_no ?? ''}`.trim(),
    { ...nav, current: 'earnings' },
    `<div translate="no" lang="tr">${crumbs(['<a href="/earnings">Kazançlar</a>', `<a href="/earnings/${attr(d.id)}">Ödeme özeti</a>`, 'Gider pusulası'])}
     <p class="noprint" lang="${currentLocale()}"><button type="button" data-print>${icon('print')}<span>${esc(L('Print or save as PDF', 'Yazdır veya PDF kaydet'))}</span></button></p>
     <article class="panel print-doc">
       <div class="print-brand" aria-hidden="true">${MARK}<span>Emanet</span></div>
       <h1>GİDER PUSULASI <small>(görevli nüshası)</small></h1>
       <p><strong>No:</strong> ${data(d.document_no ?? '—')} · <strong>Tarih:</strong> ${data(d.document_at ? dateText(d.document_at) : '—')}</p>
       <dl class="facts">
         <dt>Düzenleyen</dt><dd>${issuer ? `${data(issuer.name)}<br>${data(issuer.address)}<br>${data(`${issuer.taxOffice} V.D. · VKN ${issuer.vkn}`)}` : '—'}</dd>
         <dt>İşi yapan</dt><dd>${data(d.agent.name ?? '—')}<br>${data(d.agent.address ?? '—')}</dd>
         <dt>İşin mahiyeti</dt><dd>Araç yeri tespiti ve bildirim hizmeti${d.plate ? ` (${plate(d.plate)})` : ''}, teslim ${data(dateText(d.delivered_at))}</dd>
         <dt>Brüt tutar</dt><dd>${tl(d.gross_kurus)}</dd>
         <dt>Gelir vergisi stopajı</dt><dd>${tl(d.withholding_kurus)} (${esc(rate)}${d.withholding_basis ? `, ${esc(d.withholding_basis)}` : ''})</dd>
         <dt>Ödenen net tutar</dt><dd><strong>${tl(d.net_kurus)}</strong></dd>
       </dl>
       <p class="hint">Vergi Usul Kanunu’nun 234. maddesine göre, vergi mükellefi olmayan kişiden alınan hizmet için Emanet tarafından düzenlenmiştir. Kesilen stopajı Emanet beyan eder ve öder. T.C. kimlik numaranızı ve imzanızı taşıyan nüsha Emanet’te kalır.</p>
     </article></div>`,
    true,
  );
}

/** Quoted for a spreadsheet: a cell that starts like a formula is made harmless. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};
const money = (kurus: number) => (kurus / 100).toFixed(2).replace('.', ',');

/** All payments as a CSV Turkish Excel opens as is: semicolons, decimal commas, UTF-8 mark. */
export function earningsCsv(e: Earnings): string {
  const day = (unix: number) =>
    new Date(unix * 1000).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const head = [
    L('Emanet payment number', 'Emanet ödeme numarası'),
    L('Vehicle', 'Araç'),
    L('Gross TRY', 'Brüt TL'),
    L('Withholding TRY', 'Stopaj TL'),
    L('Net TRY', 'Net TL'),
    L('Status', 'Durum'),
    L('Created', 'Oluşturuldu'),
    L('Updated', 'Güncellendi'),
    L('VAT TRY', 'KDV TL'),
    L('Withholding article', 'Stopaj maddesi'),
    L('Document', 'Belge'),
    L('Document number', 'Belge numarası'),
    L('Bank reference', 'Banka referansı'),
  ];
  const documents: Record<string, string> = {
    gider_pusulasi: 'Gider pusulası',
    e_smm: 'e-SMM',
    e_fatura: 'e-Fatura',
  };
  const lines = e.payouts.map((p) =>
    [
      cell(p.id),
      cell(p.plate ?? ''),
      money(p.gross_kurus),
      money(p.withholding_kurus),
      money(p.net_kurus),
      cell(translate(PAYOUT_TEXT[p.status] ?? p.status, currentLocale())),
      day(p.created_at),
      day(p.updated_at),
      money(p.kdv_kurus ?? 0),
      cell(p.withholding_basis ?? ''),
      cell(documents[p.document_kind ?? ''] ?? ''),
      cell(p.document_no ?? ''),
      cell(p.bank_ref ?? ''),
    ].join(';'),
  );
  return `\uFEFF${[head.map(cell).join(';'), ...lines].join('\r\n')}\r\n`;
}

// ---- Support ---------------------------------------------------------------------------------

const CATEGORY_TEXT: Record<string, [string, string]> = {
  payment: ['A payment', 'Bir ödeme'],
  delivery: ['A delivery or a vehicle', 'Bir teslim ya da araç'],
  account: ['My account', 'Hesabım'],
  technical: ['Something doesn’t work', 'Bir şey çalışmıyor'],
  other: ['Something else', 'Başka bir konu'],
};
const categoryName = (key: string) => {
  const pair = CATEGORY_TEXT[key];
  return pair ? L(pair[0], pair[1]) : key;
};
const CATEGORY_ICON: Record<string, IconName> = {
  payment: 'wallet',
  delivery: 'car',
  account: 'user',
  technical: 'alert',
  other: 'info',
};
const TICKET_STATUS: Record<Ticket['status'], [string, string]> = {
  open: ['Waiting for Emanet', 'Emanet’ten yanıt bekleniyor'],
  answered: ['Emanet answered', 'Emanet yanıtladı'],
  closed: ['Closed', 'Kapandı'],
};
const ticketStatus = (status: Ticket['status']) => L(...TICKET_STATUS[status]);

export function supportList(nav: Nav, list: Ticket[], noticeText: string | null): string {
  const row = (t: Ticket) =>
    `<li><a class="row-link ticket-row${t.status === 'answered' ? ' is-new' : ''}" href="/support/${attr(t.id)}">
       <span class="row-icon">${icon(CATEGORY_ICON[t.category] ?? 'mail')}</span>
       <span class="row-text"><strong>${data(t.subject)}</strong><span translate="no">${esc(categoryName(t.category))} · ${clock(t.updated_at)}</span></span>
       <span class="row-end"><span class="status${t.status === 'answered' ? ' active' : t.status === 'open' ? ' pending' : ''}" translate="no">${esc(ticketStatus(t.status))}</span></span>
     </a></li>`;
  const open = list.filter((t) => t.status !== 'closed');
  const closed = list.filter((t) => t.status === 'closed');
  const group = (title: string, tickets: Ticket[]) =>
    tickets.length
      ? card({
          title: `<span translate="no">${esc(title)}</span>`,
          count: String(tickets.length),
          flush: true,
          body: `<ul class="rows">${tickets.map(row).join('')}</ul>`,
        })
      : '';
  const topics = card({
    title: `<span translate="no">${esc(L('Ask about', 'Ne hakkında?'))}</span>`,
    flush: true,
    body: `<ul class="rows topic-rows" translate="no">${Object.keys(CATEGORY_TEXT)
      .map(
        (k) =>
          `<li><a class="row-link" href="/support/new?category=${attr(k)}"><span class="row-icon">${icon(CATEGORY_ICON[k] ?? 'mail')}</span><span class="row-text"><strong>${esc(categoryName(k))}</strong></span><span class="row-end">${icon('arrow')}</span></a></li>`,
      )
      .join('')}</ul>`,
  });
  return layout(
    'Help',
    { ...nav, current: 'support' },
    `${notice(noticeText)}<div translate="no">${pageHead({
      title: esc(L('Help', 'Yardım')),
      lede: esc(
        L(
          'Ask Emanet about a payment, a vehicle or your account. We answer here and send you an email to say so.',
          'Emanet’e bir ödeme, araç ya da hesabınızla ilgili soru sorun. Yanıtı burada veririz ve e-postayla haber veririz.',
        ),
      ),
      actions: `<a class="button" href="/support/new">${icon('plus')}<span>${esc(L('New message', 'Yeni mesaj'))}</span></a>`,
    })}</div>
     ${split(
       list.length === 0
         ? `<div class="panel empty" translate="no">${scene('inbox')}<p>${esc(L('No messages yet.', 'Henüz mesaj yok.'))}</p></div>`
         : `${group(L('Open', 'Açık'), open)}${group(L('Closed', 'Kapanan'), closed)}`,
       `${topics}
        <p class="callout safety" translate="no">${icon('lock')}<span>${esc(L('Never write your password or a code in a message. For something urgent about a vehicle you hold, call the police first.', 'Mesaja parola ya da kod yazmayın. Elinizdeki bir araçla ilgili acil bir durumda önce polisi arayın.'))}</span></p>`,
     )}`,
  );
}

/**
 * How soon questions like this one were answered lately (core's three-in-four time, last 30
 * days), rounded up. Nothing when core has too few answers to say.
 */
export function answerTimeLine(p75: number | null, days: number): string {
  if (p75 === null) return '';
  const hours = Math.max(1, Math.ceil(p75 / 3600));
  const within =
    hours < 48
      ? L(
          hours === 1 ? 'within an hour' : `within ${String(hours)} hours`,
          hours === 1 ? 'bir saat içinde' : `${String(hours)} saat içinde`,
        )
      : L(
          `within ${String(Math.ceil(hours / 24))} days`,
          `${String(Math.ceil(hours / 24))} gün içinde`,
        );
  return `<p class="hint" translate="no">${esc(
    L(
      `In the last ${String(days)} days, 3 in 4 questions got a first answer ${within}.`,
      `Son ${String(days)} günde soruların 4’te 3’ü ${within} ilk yanıtını aldı.`,
    ),
  )}</p>`;
}

export function supportNew(
  nav: Nav,
  values: Record<string, string>,
  errorText: string | null,
  answerTime = '',
): string {
  const options = Object.keys(CATEGORY_TEXT)
    .map(
      (k) =>
        `<option value="${attr(k)}"${values.category === k ? ' selected' : ''}>${esc(categoryName(k))}</option>`,
    )
    .join('');
  return layout(
    'New message',
    { ...nav, current: 'support' },
    `${crumbs([`<a href="/support" translate="no">${esc(L('Help', 'Yardım'))}</a>`, `<span translate="no">${esc(L('New message', 'Yeni mesaj'))}</span>`])}
     <h1 translate="no">${esc(L('New message', 'Yeni mesaj'))}</h1>
     ${answerTime}
     ${error(errorText)}
     <form method="post" action="/support/new" class="stack" enctype="multipart/form-data" translate="no">
       <label><span>${esc(L('What is it about?', 'Konu nedir?'))}</span> <select name="category">${options}</select></label>
       <label><span>${esc(L('Subject', 'Başlık'))}</span> <input name="subject" required minlength="3" maxlength="120" value="${attr(values.subject ?? '')}"></label>
       <label><span>${esc(L('Message', 'Mesaj'))}</span> <textarea name="message" required minlength="3" maxlength="4000" rows="6">${esc(values.message ?? '')}</textarea></label>
       ${filesField()}
       <button type="submit" data-picker-submit>${esc(L('Send', 'Gönder'))}</button>
     </form>`,
  );
}

/** The file picker of a support form: what may be attached, said before choosing. */
const filesField = () =>
  picker({
    kind: 'files',
    id: 'pick-files',
    name: 'files',
    label: esc(L('Photos or PDF files (optional)', 'Fotoğraf ya da PDF dosyaları (isteğe bağlı)')),
    accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf',
    maxBytes: MAX_FILE_BYTES,
    hint: esc(
      L(
        'Up to three files, 10 MB each: a screenshot, a receipt, a document. Never a photo of your ID card.',
        'En çok üç dosya, her biri 10 MB: ekran görüntüsü, makbuz, belge. Kimlik kartınızın fotoğrafını asla eklemeyin.',
      ),
    ),
  });

/** The files of one message: pictures as thumbnails, PDFs as links with their size. */
function messageFiles(
  ticketId: string,
  files: TicketThread['messages'][number]['attachments'],
): string {
  if (!files?.length) return '';
  return `<ul class="files" translate="no">${files
    .map((f) => {
      const href = `/support/${attr(ticketId)}/files/${attr(f.id)}`;
      return f.content_type.startsWith('image/')
        ? `<li><a href="${href}" target="_blank" rel="noopener"><img src="${href}" alt="${attr(f.name)}" loading="lazy"></a></li>`
        : `<li><a class="file" href="${href}">${icon('file')}<span>${esc(f.name)}</span> <span class="hint">${esc(fileSize(f.size))}</span></a></li>`;
    })
    .join('')}</ul>`;
}

/** Once 2earl has answered: did it help? One tap, and it can be changed. */
function rateForm(t: TicketThread): string {
  if (!t.messages.some((m) => m.author_kind === 'staff') || t.ticket.rating === undefined)
    return '';
  const rating = t.ticket.rating;
  const said =
    rating === 'helped'
      ? L('You said it helped.', 'İşe yaradığını söylediniz.')
      : rating === 'not_helped'
        ? L(
            'You said it didn’t help. Write below what is still missing.',
            'İşe yaramadığını söylediniz. Eksik kalanı aşağıya yazın.',
          )
        : '';
  return `<form method="post" action="/support/${attr(t.ticket.id)}/rate" class="rate" translate="no">
      <p><strong>${esc(L('Did our answer help?', 'Yanıtımız işe yaradı mı?'))}</strong>${said ? ` <span class="hint">${esc(said)}</span>` : ''}</p>
      <div class="actions">
        <button class="secondary" type="submit" name="helped" value="1"${rating === 'helped' ? ' aria-pressed="true"' : ''}>${icon('check')}<span>${esc(L('Yes, it helped', 'Evet, işe yaradı'))}</span></button>
        <button class="secondary" type="submit" name="helped" value="0"${rating === 'not_helped' ? ' aria-pressed="true"' : ''}><span>${esc(L('No', 'Hayır'))}</span></button>
      </div>
    </form>`;
}

export function supportThread(
  nav: Nav,
  t: TicketThread,
  errorText: string | null,
  noticeText: string | null,
): string {
  const bubble = (m: TicketThread['messages'][number]) =>
    `<li class="card${m.author_kind === 'staff' ? ' staff' : ''}"><p class="hint" translate="no">${esc(m.author_kind === 'staff' ? L('Emanet', 'Emanet') : L('You', 'Siz'))} · ${clock(m.created_at)}</p>
       <p class="msg-body">${data(m.body)}</p>${messageFiles(t.ticket.id, m.attachments)}</li>`;
  const closed = t.ticket.status === 'closed';
  return layout(
    t.ticket.subject,
    { ...nav, current: 'support' },
    `${crumbs([`<a href="/support" translate="no">${esc(L('Help', 'Yardım'))}</a>`, data(t.ticket.subject)])}${notice(noticeText)}
     <h1>${data(t.ticket.subject)}</h1>
     <p class="hint" translate="no">${esc(categoryName(t.ticket.category))} · ${esc(ticketStatus(t.ticket.status))}</p>
     <ul class="cards">${t.messages.map(bubble).join('')}</ul>
     ${rateForm(t)}
     ${error(errorText)}
     <form method="post" action="/support/${attr(t.ticket.id)}/reply" class="stack" enctype="multipart/form-data" translate="no">
       <label><span>${esc(closed ? L('Write again to reopen this', 'Yeniden açmak için yazın') : L('Your reply', 'Yanıtınız'))}</span> <textarea name="message" required minlength="2" maxlength="4000" rows="4"></textarea></label>
       ${filesField()}
       <button type="submit" data-picker-submit>${esc(L('Send', 'Gönder'))}</button>
     </form>
     ${closed ? '' : `<form method="post" action="/support/${attr(t.ticket.id)}/close" translate="no"><button class="link" type="submit">${esc(L('Close this message, it is solved', 'Bu mesajı kapat, çözüldü'))}</button></form>`}`,
  );
}

/** Whose turn a change of IBAN or way of being paid is, and what it asked for. */
function changePanel(change: PayoutChange): string {
  const asked = `<dl class="facts-list" translate="no">
      ${change.iban ? `<div><dt>${esc(L('New IBAN', 'Yeni IBAN'))}</dt><dd class="iban-line">${esc(formatIbanDisplay(change.iban))}</dd></div>` : ''}
      ${change.tax_class ? `<div><dt>${esc(L('How you are paid', 'Ödeme şekliniz'))}</dt><dd>${esc(TAX_CLASS_TEXT[change.tax_class]()[0])}</dd></div>` : ''}
      ${change.vkn ? `<div><dt>VKN</dt><dd>${esc(change.vkn)}</dd></div>` : ''}
      <div><dt>${esc(L('Asked on', 'Talep tarihi'))}</dt><dd>${clock(change.created_at)}</dd></div>
    </dl>`;
  if (change.status === 'pending') {
    return `<div class="change change-waiting" translate="no" role="status">
        <p class="change-head"><strong>${esc(L('Your change waits for approval', 'Değişikliğiniz onay bekliyor'))}</strong><span class="status pending">${esc(L('With Emanet Merkez', 'Emanet Merkez’de'))}</span></p>
        ${asked}
        <p class="hint">${esc(L('We may call you on your registered number to confirm it. Until it is approved, payments go on under the details above.', 'Doğrulamak için sizi kayıtlı numaranızdan arayabiliriz. Onaylanana kadar ödemeler yukarıdaki bilgilerle sürer.'))}</p>
        <form method="post" action="/account/payment/withdraw"><button class="secondary" type="submit">${esc(L('Withdraw the change', 'Değişikliği geri çek'))}</button></form>
      </div>`;
  }
  if (change.status === 'rejected') {
    return `<div class="change change-refused" translate="no">
        <p class="change-head"><strong>${esc(L('Your last change wasn’t approved', 'Son değişikliğiniz onaylanmadı'))}</strong></p>
        ${change.note ? `<p>${esc(L('Reason:', 'Gerekçe:'))} ${esc(change.note)}</p>` : ''}
        ${asked}
      </div>`;
  }
  return '';
}

/** What the account page says about the form that was just sent. */
export interface AccountProblem {
  text: string;
  /** The field the error is about, marked for the reader. */
  field: string | null;
  /** Which form it was. */
  form: 'contact' | 'payment';
  values: Record<string, string>;
}

export function account(
  nav: Nav,
  profile: AgentProfile,
  /** The agent's latest change of IBAN or tax details; undefined before core offers them. */
  change: PayoutChange | null | undefined,
  problem: AccountProblem | null,
  noticeText: string | null,
): string {
  const saved = profileValues(profile);
  const contactValues = problem?.form === 'contact' ? problem.values : saved;
  const paymentValues = problem?.form === 'payment' ? problem.values : saved;
  const said = (form: AccountProblem['form']) =>
    problem?.form === form ? error(problem.text) : '';
  const mark = (form: AccountProblem['form'], html: string) =>
    markField(html, problem?.form === form ? problem.field : null);
  const taxClass = (saved.tax_class ?? 'non_taxpayer') as TaxClass;
  const [taxTitle, taxWhat] = TAX_CLASS_TEXT[taxClass]();
  const initials = (profile.legal_name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0))
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')
    .toLocaleUpperCase('tr-TR');
  const who = `<section class="card who-card">
      <span class="avatar" aria-hidden="true" translate="no">${initials ? esc(initials) : icon('user')}</span>
      <div class="who-text">
        <h2>${profile.legal_name ? data(profile.legal_name) : both('Your account', 'Hesabınız')}</h2>
        <p>${profile.email ? data(profile.email) : '—'}</p>
      </div>
      <span class="status ${profile.status === 'active' ? 'active' : 'pending'}">${STATUS_TEXT[profile.status]}</span>
    </section>`;
  const contact = card({
    id: 'contact',
    title: both('Contact details', 'İletişim bilgileri'),
    body: `${said('contact')}<form method="post" action="/account" class="stack">
        ${mark(
          'contact',
          `<label>Mobile number <input name="phone" type="tel" required maxlength="20" autocomplete="tel" inputmode="tel" value="${attr(contactValues.phone ?? '')}"></label>
        <label><span translate="no">${esc(L('Home address', 'İkamet adresi'))}</span> <input name="address" required minlength="10" maxlength="300" autocomplete="street-address" value="${attr(contactValues.address ?? '')}">
          <span class="hint" translate="no">${esc(L('As on your population register extract. Tax law wants it on the document for a payment to you.', 'Nüfus kayıt örneğinizdeki gibi. Vergi mevzuatı, size yapılan ödemenin belgesinde yer almasını ister.'))}</span></label>`,
        )}
        <div><button type="submit">Save</button></div>
      </form>`,
  });
  const waiting = change?.status === 'pending';
  const changeForm = `<details class="change-form"${problem?.form === 'payment' ? ' open' : ''}>
        <summary class="button secondary" translate="no">${esc(waiting ? L('Ask for something else instead', 'Yerine başka bir değişiklik iste') : L('Change the IBAN or how you are paid', 'IBAN’ı ya da ödeme şeklini değiştir'))}</summary>
        <form method="post" action="/account/payment" class="stack">
          <p class="callout" translate="no">${icon('info')}<span>${esc(L('Emanet Merkez checks and approves every change. Nothing changes until then.', 'Her değişikliği Emanet Merkez kontrol eder ve onaylar. Onaya kadar hiçbir şey değişmez.'))}</span></p>
          ${mark('payment', `${ibanField(paymentValues)}${taxFields(paymentValues)}`)}
          <div><button type="submit" translate="no">${esc(L('Send for approval', 'Onaya gönder'))}</button></div>
        </form>
      </details>`;
  const payment = card({
    id: 'payment',
    title: both('Your payment details', 'Ödeme bilgileriniz'),
    body: `${said('payment')}
      <dl class="facts-list" translate="no">
        <div><dt>IBAN</dt><dd><span class="iban-line">${esc(formatIbanDisplay(profile.iban ?? '') || '—')}</span> ${
          profile.iban_verified
            ? `<span class="status active">${esc(L('Checked', 'Doğrulandı'))}</span>`
            : `<span class="status pending">${esc(L('Not checked yet', 'Henüz doğrulanmadı'))}</span>`
        }</dd></div>
        <div><dt>${esc(L('How you are paid', 'Ödeme şekliniz'))}</dt><dd><strong>${esc(taxTitle)}</strong><span class="hint">${esc(taxWhat)}</span></dd></div>
        ${profile.vkn ? `<div><dt>VKN</dt><dd>${esc(profile.vkn)}</dd></div>` : ''}
      </dl>
      ${change ? changePanel(change) : ''}
      ${
        change === undefined
          ? `<p class="hint" translate="no">${esc(L('To change these, write to us under Help.', 'Bunları değiştirmek için Yardım’dan bize yazın.'))}</p>`
          : changeForm
      }`,
  });
  const checked = card({
    title: both('Checked details', 'Doğrulanmış bilgiler'),
    body: `<dl class="facts-list" translate="no">
        <div><dt>${esc(L('Name', 'Ad soyad'))}</dt><dd>${esc(profile.legal_name ?? '—')}</dd></div>
        <div><dt>${esc(L('City you work in', 'Çalıştığınız şehir'))}</dt><dd>${esc(profile.city ?? '—')}</dd></div>
        <div><dt>${esc(L('Strikes', 'İhtarlar'))}</dt><dd>${String(profile.strikes)}</dd></div>
      </dl>
      <p class="hint" translate="no">${esc(L('Your name and city were checked when you joined.', 'Adınız ve şehriniz katılırken doğrulandı.'))} <a href="/support/new?category=account">${esc(L('Ask Emanet to change them', 'Değiştirmek için Emanet’e yazın'))}</a></p>`,
  });
  // Before the account is active the whole application is still open, and is checked as a whole.
  const application = card({
    title: both('Your details', 'Bilgileriniz'),
    body: `${said('contact')}<form method="post" action="/account" class="stack">
        ${mark('contact', profileFields(contactValues))}
        <div><button type="submit">Save</button></div>
      </form>`,
  });
  const more = card({
    title: 'More',
    flush: true,
    body: `<ul class="rows" translate="no">
      <li><a class="row-link" href="/support"><span class="row-icon">${icon('mail')}</span><span class="row-text"><strong>${esc(L('Help', 'Yardım'))}</strong><span>${esc(L('Write to Emanet', 'Emanet’e yazın'))}</span></span></a></li>
      <li><a class="row-link" href="/terms"><span class="row-icon">${icon('guide')}</span><span class="row-text"><strong>${esc(L('Rules for agents', 'Görevli kuralları'))}</strong><span>${esc(L('What you may and may not do', 'Ne yapabilir, ne yapamazsınız'))}</span></span></a></li>
      <li><a class="row-link" href="/privacy"><span class="row-icon">${icon('lock')}</span><span class="row-text"><strong>${esc(L('My data', 'Verilerim'))}</strong><span>${esc(L('What Emanet holds about you; erasure', 'Emanet’in hakkınızda tuttukları; silme'))}</span></span></a></li>
      <li><a class="row-link" href="/agreement"><span class="row-icon">${icon('file')}</span><span class="row-text"><strong>${esc(L('Agreement', 'Sözleşme'))}</strong><span>${esc(L('What you agreed to', 'Kabul ettikleriniz'))}</span></span></a></li>
      <li><a class="row-link" href="https://login.2earl.com/account"><span class="row-icon">${icon('key')}</span><span class="row-text"><strong>${esc(L('Your sign-in account', 'Giriş hesabınız'))}</strong><span>${esc(L('Sign-in, deleting your account', 'Giriş, hesabı silme'))}</span></span></a></li>
    </ul>
    <div class="card-foot"><form method="post" action="/signout"><button class="link" type="submit">Sign out</button></form></div>`,
  });
  return layout(
    'Account',
    { ...nav, current: 'account' },
    `${notice(noticeText)}${pageHead({ title: both('Account', 'Hesap') })}
     ${who}
     ${split(
       profile.status === 'active' ? `${payment}${contact}` : application,
       `${profile.status === 'active' ? checked : ''}${more}`,
     )}`,
  );
}

// ---- What staff asked for --------------------------------------------------------------------------

const DOCUMENT_NAME: Record<DocumentKind, [string, string]> = {
  criminal_record: ['Criminal record (adli sicil kaydı)', 'Adli sicil kaydı'],
  population_record: ['Population register extract (nüfus kayıt örneği)', 'Nüfus kayıt örneği'],
  residence_record: [
    'Residence record (yerleşim yeri belgesi)',
    'Yerleşim yeri (ikametgâh) belgesi',
  ],
  driving_licence: ['Driving licence', 'Sürücü belgesi'],
  tax_certificate: ['Tax certificate (vergi levhası)', 'Vergi levhası'],
  bank_proof: ['Proof that the IBAN is yours', 'IBAN’ın size ait olduğunu gösteren belge'],
  other: ['Another document', 'Başka bir belge'],
};

const DOCUMENT_HOW: Record<DocumentKind, [string, string]> = {
  criminal_record: DOCUMENT_TEXT.criminal_record.how,
  population_record: DOCUMENT_TEXT.population_record.how,
  residence_record: [
    'e-Devlet → “Yerleşim Yeri (İkametgâh) ve Diğer Adres Belgesi Sorgulama” → download the barcoded PDF.',
    'e-Devlet → “Yerleşim Yeri (İkametgâh) ve Diğer Adres Belgesi Sorgulama” → barkodlu PDF’i indirin.',
  ],
  driving_licence: [
    'A clear photo of the front of your licence, all four corners visible.',
    'Sürücü belgenizin ön yüzünün, dört köşesi de görünen net bir fotoğrafı.',
  ],
  tax_certificate: [
    'Download it as a PDF from the tax office’s online service (İnteraktif Vergi Dairesi → e-Vergi Levhası).',
    'İnteraktif Vergi Dairesi → e-Vergi Levhası bölümünden PDF olarak indirin.',
  ],
  bank_proof: [
    'A statement or receipt from your bank’s app that shows your name and the IBAN together.',
    'Bankanızın uygulamasından, adınızı ve IBAN’ı birlikte gösteren bir hesap cüzdanı ya da dekont.',
  ],
  other: ['A PDF or a clear photo.', 'PDF ya da net bir fotoğraf.'],
};

const INFO_NAME: Record<InfoSubject, [string, string]> = {
  legal_name: ['Your name', 'Adınız ve soyadınız'],
  id_number: ['Your T.C. kimlik no', 'T.C. kimlik numaranız'],
  phone: ['Your mobile number', 'Cep telefonu numaranız'],
  email: ['Your email address', 'E-posta adresiniz'],
  address: ['Your home address', 'İkamet adresiniz'],
  city: ['The city you work in', 'Çalıştığınız şehir'],
  iban: ['Your IBAN', 'IBAN’ınız'],
  tax: ['How you are paid (tax details)', 'Ödeme şekliniz (vergi bilgileri)'],
  other: ['A question', 'Bir soru'],
};

const day = (unix: number) => dateText(unix);

const subjectName = (r: AgentRequest) =>
  r.kind === 'document'
    ? DOCUMENT_NAME[r.subject as DocumentKind]
    : INFO_NAME[r.subject as InfoSubject];

/** Everything staff asked this agent for: what waits for them first, each with the way to answer. */
export function requestsPage(
  nav: Nav,
  profile: AgentProfile,
  list: AgentRequest[],
  errorText: string | null,
  noticeText: string | null,
): string {
  const edit = profile.status === 'applied' ? '/apply' : '/account';
  const open = list.filter((r) => r.status === 'open');
  const waiting = list.filter((r) => r.status === 'answered');
  const settled = list.filter((r) => r.status === 'accepted' || r.status === 'cancelled');
  const head = (r: AgentRequest, state: [string, string, string]) => {
    const [en, tr] = subjectName(r);
    return `<h2>${icon(r.kind === 'document' ? 'file' : 'user')}<span>${esc(L(en, tr))}</span> <span class="status ${state[2]}">${esc(L(state[0], state[1]))}</span></h2>
       <blockquote class="asked"><span class="hint">${esc(L('Emanet wrote:', 'Emanet’in notu:'))}</span> ${esc(r.note)}</blockquote>`;
  };
  const documentForm = (r: AgentRequest) => {
    const [en, tr] = DOCUMENT_HOW[r.subject as DocumentKind];
    return `<p class="hint">${esc(L(en, tr))}</p>
      <form method="post" action="/requests/${attr(r.id)}/document" enctype="multipart/form-data" class="stack">
        ${documentInput(`pick-${r.id}`, `<span translate="no">${esc(L('The document (PDF or photo, at most 10 MB)', 'Belge (PDF ya da fotoğraf, en çok 10 MB)'))}</span>`)}
        <div><button type="submit" data-picker-submit translate="no">${esc(L('Upload', 'Yükle'))}</button></div>
      </form>`;
  };
  const infoForm = (r: AgentRequest) => {
    const question = r.subject === 'other';
    return `${
      question
        ? ''
        : `<p>${esc(L('Correct it in your details, then tell us it is done.', 'Bilgilerinizde düzeltin, ardından bize tamamlandığını bildirin.'))} <a class="button secondary" href="${edit}">${esc(L('Open my details', 'Bilgilerimi aç'))}</a></p>`
    }
      <form method="post" action="/requests/${attr(r.id)}/answer" class="stack">
        <label>${esc(question ? L('Your answer', 'Yanıtınız') : L('A note for us (optional)', 'Bize notunuz (isteğe bağlı)'))}
          <textarea name="answer" rows="3" maxlength="500"${question ? ' required' : ''}></textarea></label>
        <div><button type="submit">${esc(question ? L('Send my answer', 'Yanıtımı gönder') : L('I corrected it', 'Düzelttim'))}</button></div>
      </form>`;
  };
  const card = (r: AgentRequest) =>
    `<section class="panel ask">
       ${head(r, ['Waiting for you', 'Sizi bekliyor', 'pending'])}
       <p class="hint">${esc(L(`Please answer by ${day(r.due_at)}.`, `Lütfen ${day(r.due_at)} tarihine kadar yanıtlayın.`))}</p>
       ${r.kind === 'document' ? documentForm(r) : infoForm(r)}
     </section>`;
  const quiet = (r: AgentRequest, state: [string, string, string]) =>
    `<section class="panel ask">${head(r, state)}${r.answer ? `<p><span class="hint">${esc(L('You wrote:', 'Yazdığınız:'))}</span> ${esc(r.answer)}</p>` : ''}</section>`;
  const resend =
    profile.status === 'applied' && open.length === 0 && list.length > 0
      ? `<div class="callout">${icon('check')}<div><strong>${esc(L('Everything is answered', 'Her şey yanıtlandı'))}</strong><p>${esc(L('Send your application again so we can go on.', 'Devam edebilmemiz için başvurunuzu yeniden gönderin.'))}</p><p><a class="button" href="/apply">${esc(L('Go to my application', 'Başvuruma git'))}</a></p></div></div>`
      : '';
  return layout(
    L('What we need from you', 'Sizden beklenenler'),
    { ...nav, quiet: true },
    `${notice(noticeText)}<div translate="no">
       <h1>${esc(L('What we need from you', 'Sizden beklenenler'))}</h1>
       <p class="lede">${esc(L('To go on with your account, Emanet asked for the things below. Answer each one here; don’t send documents by email.', 'Hesabınızla ilgili işleme devam edebilmek için Emanet aşağıdakileri istedi. Her birini buradan yanıtlayın; belgeleri e-postayla göndermeyin.'))}</p>
     </div>
     ${error(errorText)}
     <div translate="no">
       ${resend}
       ${open.length === 0 && waiting.length === 0 && settled.length === 0 ? `<p class="panel">${esc(L('Nothing is asked of you right now.', 'Şu an sizden bir şey beklenmiyor.'))}</p>` : ''}
       ${open.map(card).join('')}
       ${waiting.length > 0 ? `<h2 class="group">${esc(L('Sent, waiting for Emanet', 'Gönderildi, Emanet’in incelemesini bekliyor'))}</h2>${waiting.map((r) => quiet(r, ['Being checked', 'İnceleniyor', 'pending'])).join('')}` : ''}
       ${settled.length > 0 ? `<details class="history"><summary>${esc(L('Earlier requests', 'Önceki talepler'))} (${String(settled.length)})</summary>${settled.map((r) => quiet(r, r.status === 'accepted' ? ['Accepted', 'Kabul edildi', 'active'] : ['Withdrawn by Emanet', 'Emanet geri çekti', 'cancelled'])).join('')}</details>` : ''}
       <p class="hint">${esc(L('Documents are checked and then deleted; only the result is kept.', 'Belgeler incelenir ve ardından silinir; yalnızca sonuç saklanır.'))} <a href="/agreement#notice">${esc(L('Privacy notice', 'Aydınlatma metni'))}</a></p>
     </div>`,
  );
}

// ---- My data ---------------------------------------------------------------------------------------

/** What Emanet holds about the agent, and asking for it to be erased. */
export function myData(
  nav: Nav,
  profile: AgentProfile,
  view: ErasureView,
  errorText: string | null,
  noticeText: string | null,
): string {
  const r = view.request;
  const b = view.blockers;
  const held = `<div class="panel"><h2>${esc(L('What Emanet holds about you', 'Emanet’in hakkınızda tuttukları'))}</h2>
      <ul>
        <li>${esc(L('Your details: name, ID number (encrypted), birth year, phone, email, address, city, IBAN, tax details.', 'Bilgileriniz: ad soyad, T.C. kimlik no (şifreli), doğum yılı, telefon, e-posta, adres, şehir, IBAN, vergi bilgileri.'))}</li>
        <li>${esc(L('Your application: what you accepted and when, the result of the identity check, the result of each document check (never the document itself after it is checked).', 'Başvurunuz: neyi ne zaman kabul ettiğiniz, kimlik doğrulamasının sonucu, her belge incelemesinin sonucu (inceleme sonrası belgenin kendisi tutulmaz).'))}</li>
        <li>${esc(L('Your work: the vehicles you claimed, where you reported them, the photos you took.', 'Çalışmanız: üstlendiğiniz araçlar, bildirdiğiniz konumlar, çektiğiniz fotoğraflar.'))}</li>
        <li>${esc(L('Your payments, and the accounting records the law requires for them.', 'Ödemeleriniz ve mevzuatın bunlar için zorunlu kıldığı muhasebe kayıtları.'))}</li>
      </ul>
      <p><a href="https://login.2earl.com/account">${esc(L('Download a copy of your data from your sign-in account', 'Verilerinizin bir kopyasını giriş hesabınızdan indirin'))}</a> · <a href="/agreement#notice">${esc(L('Privacy notice', 'Aydınlatma metni'))}</a></p>
    </div>`;
  const what = `<ul>
      <li>${esc(L('Your personal data is removed and vehicles you hold are released. Unless your account was banned, you can register again later with the same sign-in.', 'Kişisel verileriniz kaldırılır ve üstlendiğiniz araçlar bırakılır. Hesabınız yasaklanmadıysa daha sonra aynı giriş bilgileriyle yeniden kaydolabilirsiniz.'))}</li>
      <li>${esc(L('Your details, documents and identity-check records are removed from our working systems.', 'Bilgileriniz, belgeleriniz ve kimlik doğrulama kayıtlarınız çalışan sistemlerimizden kaldırılır.'))}</li>
      <li>${esc(L('Payment and accounting records stay as long as the law requires (ten years).', 'Ödeme ve muhasebe kayıtları mevzuatın gerektirdiği süre (on yıl) boyunca tutulur.'))}</li>
      <li>${esc(L(`A sealed (encrypted) copy of what was removed is kept in a separate, restricted archive for at most ${String(view.archive_years)} years, only for legal obligations and possible disputes. Only an authorised administrator can open it, with a written reason, and each opening is recorded. It is destroyed when the period ends. The file of a criminal record is never kept.`, `Kaldırılan verilerin şifreli bir kopyası, yalnızca hukuki yükümlülükler ve olası uyuşmazlıklar için, ayrı ve erişimi kısıtlı bir arşivde en çok ${String(view.archive_years)} yıl saklanır. Bu arşivi yalnızca yetkili bir yönetici, gerekçe yazarak açabilir ve her erişim kaydedilir. Süre sonunda yok edilir. Adli sicil kaydı dosyası hiçbir şekilde saklanmaz.`))}</li>
    </ul>`;
  const warnings = [
    b.payouts_pending > 0
      ? L(
          `You have ${String(b.payouts_pending)} payment(s) not yet sent. Erasing removes the IBAN they would be paid to, so we carry out the request after they are sent.`,
          `Henüz gönderilmemiş ${String(b.payouts_pending)} ödemeniz var. Silme işlemi ödemenin yapılacağı IBAN’ı da kaldıracağından, talebiniz ödemeler gönderildikten sonra yerine getirilir.`,
        )
      : '',
    b.open_claims > 0
      ? L(
          `You hold ${String(b.open_claims)} vehicle(s). They are released when your data is erased.`,
          `Üstlendiğiniz ${String(b.open_claims)} araç var. Verileriniz silindiğinde bırakılır.`,
        )
      : '',
  ].filter(Boolean);
  const form = `<section class="panel danger-zone"><h2>${esc(L('Ask for your data to be erased', 'Verilerinizin silinmesini isteyin'))}</h2>
      <p>${esc(L('What happens when we carry it out:', 'Talebiniz yerine getirildiğinde:'))}</p>
      ${what}
      ${warnings.map((w) => `<p class="callout returned">${icon('info')}<span>${esc(w)}</span></p>`).join('')}
      <form method="post" action="/privacy/erase" class="stack">
        <label>${esc(L('Anything you want to tell us (optional)', 'Bize iletmek istediğiniz bir not (isteğe bağlı)'))} <textarea name="note" rows="3" maxlength="1000"></textarea></label>
        <label class="check"><input type="checkbox" name="confirm" value="1" required> <span>${esc(L('I understand that my account will be closed and that this can’t be undone.', 'Hesabımın kapatılacağını ve bunun geri alınamayacağını anlıyorum.'))}</span></label>
        <div><button class="danger" type="submit">${esc(L('Send the request', 'Talebi gönder'))}</button></div>
      </form>
      <p class="hint">${esc(L(`We decide within ${String(view.answer_days)} days at the latest and tell you by email. You can withdraw the request until then.`, `En geç ${String(view.answer_days)} gün içinde karar verir ve size e-postayla bildiririz. O zamana kadar talebinizi geri alabilirsiniz.`))}</p>
    </section>`;
  const status =
    r?.status === 'open'
      ? `<section class="panel"><h2>${esc(L('Your request to be erased', 'Silme talebiniz'))} <span class="status pending">${esc(L('Being decided', 'Değerlendiriliyor'))}</span></h2>
           <dl class="facts"><dt>${esc(L('Received', 'Alındı'))}</dt><dd>${day(r.received_at)}</dd><dt>${esc(L('Answer at the latest', 'En geç yanıt'))}</dt><dd>${day(r.due_at)}</dd></dl>
           ${what}
           ${warnings.map((w) => `<p class="callout returned">${icon('info')}<span>${esc(w)}</span></p>`).join('')}
           <form method="post" action="/privacy/withdraw"><button class="secondary" type="submit">${esc(L('Withdraw the request', 'Talebi geri al'))}</button></form>
         </section>`
      : r?.status === 'refused'
        ? `<section class="panel"><h2>${esc(L('Your last request', 'Son talebiniz'))} <span class="status rejected">${esc(L('Not carried out', 'Yerine getirilmedi'))}</span></h2>
             <p><span class="hint">${esc(L('Reason:', 'Gerekçe:'))}</span> ${esc(r.outcome ?? '')}</p>
             <p class="hint">${esc(L('To object, write to iletisim@emanet.dev; you can also complain to the Personal Data Protection Board (KVKK).', 'İtiraz için iletisim@emanet.dev adresine yazabilir, ayrıca Kişisel Verileri Koruma Kurulu’na şikâyette bulunabilirsiniz.'))}</p>
           </section>`
        : '';
  return layout(
    L('My data', 'Verilerim'),
    nav,
    `${notice(noticeText)}<div translate="no"><h1>${esc(L('My data', 'Verilerim'))}</h1>
       <p class="lede">${esc(L('What Emanet holds about you, how to get a copy, and how to have it erased.', 'Emanet’in hakkınızda tuttukları, bir kopyasını nasıl alacağınız ve nasıl sildireceğiniz.'))}</p></div>
     ${error(errorText)}
     <div translate="no">
       ${held}
       ${status}
       ${r?.status === 'open' ? '' : form}
       <p class="hint">${esc(L('To correct a detail, use your account page. For any other request under KVKK art. 11, write to iletisim@emanet.dev.', 'Bir bilgiyi düzeltmek için hesap sayfanızı kullanın. KVKK m.11 kapsamındaki diğer talepleriniz için iletisim@emanet.dev adresine yazın.'))}</p>
     </div>`,
  );
}

// ---- Home: the agent's day at a glance -------------------------------------------------------------

export interface HomeData {
  claims: MyClaim[];
  earnings: Earnings | null;
  /** Places with vehicles open to the agent; null before core offers them. */
  areas: HuntArea[] | null;
  /** When Emanet's emails to the agent are refused (a bounce or a spam complaint). */
  mailProblem?: { address: string } | null;
}

/** Where an open claim stands, in the words of its step bar. */
function claimStep(c: MyClaim): string {
  if (c.state === 'searching') return L('Look for it', 'Aracı arayın');
  return c.under_review
    ? L('Emanet checks', 'Emanet kontrol eder')
    : L('Upload the documents', 'Belgeleri yükleyin');
}

export function agentHome(
  nav: Nav,
  profile: AgentProfile,
  d: HomeData,
  now: number,
  noticeText: string | null,
  /** Show the first-day steps: until the first vehicle, or until the agent puts them away. */
  firstDay = false,
): string {
  const open = d.claims
    .filter((c) => c.closed_at === null)
    .sort((a, b) => a.expires_at - b.expires_at);
  const first = (profile.legal_name ?? '').split(' ')[0] ?? '';
  const nearest = open[0];
  const hoursLeft = nearest ? Math.max(0, (nearest.expires_at - now) / 3600) : null;
  // The vehicle whose time runs out first is the day's work: large, with its one next step.
  const others = open.slice(1);
  const work = open.length
    ? `<section class="home-work"><h2 class="section-title" translate="no">${esc(L('Your work now', 'Şu anki işiniz'))} <span class="count">${String(open.length)}</span></h2>
         <ul class="cards work-list">${open
           .slice(0, 1)
           .map((c) => openWork(c, now, true))
           .join('')}</ul>
         ${
           others.length
             ? `<section class="card flush"><div class="card-body"><ul class="rows">${others
                 .map(
                   (c) => `<li><a class="row-link" href="/claims/${attr(c.id)}">
              ${plate(c.plate)}
              <span class="row-text"><strong>${data([c.make, c.model].filter(Boolean).join(' '))}</strong><span translate="no">${esc(claimStep(c))}</span></span>
              <span class="row-end"><span class="status ${c.expires_at - now < URGENT_SECONDS ? 'expired' : 'active'}" data-expires="${String(c.expires_at)}" translate="no">${esc(timeLeft(c.expires_at, now))}</span></span>
            </a></li>`,
                 )
                 .join('')}</ul></div></section>`
             : ''
         }</section>`
    : `<div class="panel empty">${scene('road')}<p translate="no">${esc(L('You aren’t looking for a vehicle now. Choose one near you.', 'Şu an bir araç aramıyorsunuz. Yakınınızdan birini seçin.'))}</p><p><a class="button" href="/hunts" translate="no">${icon('car')}<span>${esc(L('Find a vehicle', 'Araç bul'))}</span></a></p></div>`;
  const city = profile.city;
  const mine = d.areas && city ? d.areas.filter((a) => a.city === city) : [];
  const elsewhere = d.areas
    ? d.areas.filter((a) => a.city !== city).reduce((sum, a) => sum + a.vehicles, 0)
    : 0;
  const near =
    d.areas === null
      ? ''
      : card({
          title: `<span translate="no">${esc(
            city
              ? L(`Vehicles in ${city}`, `${city} içindeki araçlar`)
              : L('Vehicles to find', 'Aranacak araçlar'),
          )}</span>`,
          ...(mine.length ? { count: String(mine.reduce((sum, a) => sum + a.vehicles, 0)) } : {}),
          body: mine.length
            ? `<ul class="chips" translate="no">${mine
                .slice(0, 8)
                .map(
                  (a) =>
                    `<li><a href="${attr(huntLink(a.city, a.district))}">${esc(a.district)} <span class="count">${String(a.vehicles)}</span></a></li>`,
                )
                .join('')}</ul>`
            : `<p translate="no">${esc(L('Nothing to look for in your city right now.', 'Şu anda şehrinizde aranacak araç yok.'))}</p>`,
          foot: `<span translate="no">${esc(elsewhere ? L(`${String(elsewhere)} more in other cities`, `Diğer şehirlerde ${String(elsewhere)} araç daha`) : L('None in other cities', 'Diğer şehirlerde yok'))}</span><a class="button secondary" href="/hunts" translate="no">${esc(L('All vehicles', 'Tüm araçlar'))}</a>`,
        });
  const payments = d.earnings
    ? card({
        title: both('Recent payments', 'Son ödemeler'),
        flush: true,
        body: d.earnings.payouts.length
          ? `<ul class="rows">${d.earnings.payouts
              .slice(0, 3)
              .map(
                (p) =>
                  `<li><a class="row-link" href="/earnings/${attr(p.id)}">${plate(p.plate)}<span class="row-text"><span>${PAYOUT_TEXT[p.status] ?? data(p.status)}</span></span><span class="row-end">${lira(p.net_kurus)}</span></a></li>`,
              )
              .join('')}</ul>`
          : `<p translate="no">${esc(L('No payments yet. You are paid once a vehicle you found is in custody and the creditor has paid.', 'Henüz ödeme yok. Bulduğunuz araç yedieminde olup alacaklı ödeyince ödemeniz yapılır.'))}</p>`,
        foot: `<a href="/earnings" translate="no">${esc(L('All earnings', 'Tüm kazançlar'))}</a>`,
      })
    : '';
  // The way a find goes, once, for a new agent: in order, because the order is the rule.
  const firstDayCard =
    firstDay && d.claims.length === 0
      ? `<section class="card first-day" aria-labelledby="first-day-title" translate="no"><div class="card-body">
          <h2 id="first-day-title">${esc(L('Your first vehicle, step by step', 'İlk aracınız, adım adım'))}</h2>
          <ol class="steps-list">
            <li>${esc(L('Choose a vehicle near you under Vehicles. It is yours to look for until the time shown on it.', 'Araçlar bölümünden yakınınızdaki bir aracı seçin. Üzerinde yazan süre dolana kadar onu siz ararsınız.'))}</li>
            <li>${esc(L('Look for it in the places listed. Never speak to the driver, never touch the vehicle, never follow anyone.', 'Listelenen yerlerde arayın. Sürücüyle asla konuşmayın, araca dokunmayın, kimseyi takip etmeyin.'))}</li>
            <li>${esc(L('When you see it, take its photo in Saha with location on, then call 112 and wait for the police at a distance.', 'Aracı gördüğünüzde konum açıkken Saha’da fotoğrafını çekin, sonra 112’yi arayın ve polisi uzaktan bekleyin.'))}</li>
            <li>${esc(L('Upload the police and tow reports and the custody receipt. You are paid once the vehicle is in custody and the creditor has paid.', 'Polis ve çekici tutanaklarını ve yediemin makbuzunu yükleyin. Araç yedieminde olup alacaklı ödeyince ödemeniz yapılır.'))}</li>
          </ol>
          <form method="post" action="/home/first-day" class="actions"><a class="button" href="/hunts">${icon('car')}<span>${esc(L('Find a vehicle', 'Araç bul'))}</span></a><a href="/terms">${esc(L('Rules for agents', 'Görevli kuralları'))}</a><button type="submit" class="link">${esc(L('Don’t show this again', 'Bir daha gösterme'))}</button></form>
        </div></section>`
      : '';
  const accountCard = card({
    title: both('Your account', 'Hesabınız'),
    body: `${facts([
      [
        both('Status', 'Durum'),
        `<span class="status active" translate="no">${esc(L('Active', 'Etkin'))}</span>`,
      ],
      [
        'IBAN',
        profile.iban_verified
          ? `<span translate="no">${esc(L('Checked', 'Doğrulandı'))}</span>`
          : `<span class="status pending" translate="no">${esc(L('Not checked yet', 'Henüz doğrulanmadı'))}</span>`,
      ],
      [both('Strikes', 'İhtarlar'), `<span translate="no">${String(profile.strikes)}</span>`],
    ])}
    <p><a href="/account" translate="no">${esc(L('Your details', 'Bilgileriniz'))}</a> · <a href="/terms">Rules for agents</a></p>`,
  });
  const help = card({
    title: both('Questions?', 'Sorunuz mu var?'),
    body: `<p translate="no">${esc(L('Write to Emanet about a payment, a vehicle or your account. The answer comes here and by email.', 'Bir ödeme, araç ya da hesabınız hakkında Emanet’e yazın. Yanıt burada görünür, e-postayla da bildirilir.'))}</p>
      <p><a class="button secondary" href="/support/new" translate="no">${icon('mail')}<span>${esc(L('Write to Emanet', 'Emanet’e yazın'))}</span></a></p>`,
  });
  return layout(
    'Home',
    { ...nav, current: 'home' },
    `${notice(noticeText)}
     <div translate="no">${pageHead({
       title: esc(first ? L(`Hello, ${first}`, `Merhaba ${first}`) : L('Hello', 'Merhaba')),
       meta: esc([L('Active agent', 'Etkin görevli'), city ?? ''].filter(Boolean).join(' · ')),
     })}</div>
     <div translate="no">${stats([
       stat({
         label: esc(L('Looking for', 'Aradığınız')),
         value: String(open.length),
         tone: open.length ? 'info' : 'quiet',
         note: esc(open.length === 1 ? L('vehicle', 'araç') : L('vehicles', 'araç')),
         href: '/claims',
         icon: icon('car'),
       }),
       stat({
         label: esc(L('Nearest deadline', 'En yakın süre')),
         value:
           hoursLeft === null
             ? '—'
             : esc(
                 hoursLeft < 1
                   ? L('<1 h', '<1 sa')
                   : `${String(Math.floor(hoursLeft))} ${L('h', 'sa')}`,
               ),
         tone: hoursLeft === null ? 'quiet' : hoursLeft < 3 ? 'alert' : 'wait',
         ...(nearest ? { note: plate(nearest.plate), href: `/claims/${attr(nearest.id)}` } : {}),
         icon: icon('clock'),
       }),
       stat({
         label: esc(L('On its way', 'Yolda')),
         value: d.earnings ? lira(d.earnings.pending_kurus) : '—',
         tone: d.earnings && d.earnings.pending_kurus > 0 ? 'wait' : 'quiet',
         href: '/earnings',
         icon: icon('wallet'),
       }),
       stat({
         label: esc(L('Paid so far', 'Şimdiye kadar ödenen')),
         value: d.earnings ? lira(d.earnings.paid_kurus) : '—',
         tone: d.earnings && d.earnings.paid_kurus > 0 ? 'good' : 'quiet',
         href: '/earnings',
         icon: icon('check'),
       }),
     ])}</div>
     ${
       d.mailProblem
         ? `<p class="error" role="alert" translate="no">${esc(L('Our emails to', 'E-postalarımız'))} ${data(d.mailProblem.address)} ${esc(L('don’t arrive: the mailbox refused them or they were marked as spam. You miss notices and replies. Write to us under Help with the right address, or mark our mail as not spam.', 'adresine ulaşmıyor: posta kutusu reddetti ya da spam olarak işaretlendi. Bildirimleri ve yanıtları kaçırıyorsunuz. Doğru adresi Yardım’dan bize yazın ya da e-postalarımızı spam değil olarak işaretleyin.'))} <a href="/support/new">${esc(L('Write to us', 'Yardım’a yaz'))}</a></p>`
         : ''
     }
     ${firstDayCard}
     ${split(`${work}${near}`, `${accountCard}${payments}${help}`)}`,
  );
}
