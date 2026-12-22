import { loginSignOutUrl, readAccountLocale, saveAccountLocale } from './account-locale';
import { Hono } from 'hono';
import { attachmentResponse, dropAttachments, storeAttachments } from './attachments';
import { routePath } from 'hono/route';
import {
  SESSION_ABSOLUTE_SECONDS,
  SIGNIN_TTL_SECONDS,
  SignInError,
  clientId,
  clientMetadata,
  createWebSession,
  currentSession,
  endSessionsByOidc,
  endWebSession,
  finishSignIn,
  startSignIn,
} from './auth';
import { verifyLogoutToken } from './oidc-jwt';
import {
  CLASS_PROFILE,
  DOCUMENT_KINDS,
  TAX_CLASSES,
  TAX_PROFILES,
  core,
  isStaffTester,
  type AgentJourney,
  type AgentProfile,
  type EvidenceKind,
  type HuntArea,
  type TaxClass,
  type TaxProfile,
  type TaxRegime,
} from './core';
import { photoHash, readDocument, readPhoto, storeDocument, storeEvidence } from './evidence';
import {
  SECURITY_HEADERS,
  SESSION_COOKIE,
  SIGNIN_COOKIE,
  isSameOrigin,
  readCookie,
  safeReturnTo,
  setCookie,
  underRateLimit,
  type AppContext,
  type AppEnv,
} from './http';
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  isLocale,
  localizeHtml,
  pickLocale,
  withLocale,
} from './i18n';
import * as pages from './pages';
import { isPreview, withPreviewNote } from './preview';

/** Emanet Saha: the field agents' app (emanet-core docs/DESIGN.md §6). */

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What an agent reads for each core error code. */
export const ERROR_TEXT: Record<string, string> = {
  invalid_tax_regime: 'Choose how you are paid.',
  invalid_document_number:
    'That isn’t an e-document number: three characters, the year and nine digits, like ABC2026000000001.',
  invalid_document_date:
    'The document’s date must be on or after the delivery and not in the future.',
  document_number_taken: 'That document number is already used for another payment.',
  payout_closed: 'This payment is already sent; its document can’t change.',
  no_agent_document: 'Emanet issues the document for this payment; there is nothing to enter.',
  not_found: 'This vehicle isn’t yours any more: the time ran out or it was given up.',
  agent_not_active: 'Your account can’t do this now.',
  invalid_name: 'Enter your first and last name, as on your ID card.',
  invalid_city: 'Choose the province you work in.',
  invalid_phone: 'Enter a Turkish mobile number, like 0532 123 45 67.',
  invalid_iban: 'That IBAN isn’t valid. It starts with TR and has 26 characters.',
  invalid_tax_profile: 'Choose how you are paid.',
  invalid_vkn: 'Enter your tax number (VKN): 10 digits, or 11 for a person.',
  nothing_changed: 'These are the details already in use. Change the IBAN or how you are paid.',
  approval_needed:
    'A new IBAN or way of being paid needs approval. Ask for it under Your payment details.',
  payout_change_not_pending: 'This change was already decided or withdrawn.',
  conflict_retry: 'Something else changed at the same moment. Try again.',
  profile_locked: 'Your name, city and tax details were checked. Contact 2earl to change them.',
  profile_incomplete: 'Fill in and save your details first.',
  consents_missing:
    'Tick all three boxes to continue: the agreement, the privacy notice and the consent.',
  documents_missing: 'Upload both e-Devlet documents first.',
  requests_open: 'Answer what we asked for first.',
  request_not_open: 'This request is already answered or was withdrawn.',
  document_needed: 'This request needs a document. Upload it.',
  answer_needed: 'Write your answer first.',
  already_requested: 'You already have a request being decided.',
  confirm_needed: 'Tick the box to confirm you understand.',
  invalid_address: 'Enter your home address (at least 10 characters).',
  invalid_document: 'Choose which document this is.',
  invalid_barcode: 'Enter the barcode number printed on the document.',
  no_document: 'Choose the document’s file.',
  document_too_large: 'The file is larger than 10 MB.',
  not_a_document: 'Upload the PDF from e-Devlet, or a photo of it.',
  invalid_tckn: 'Enter your T.C. kimlik no: 11 digits, as on your ID card.',
  invalid_birth_year: 'Enter the year you were born. Agents are 18 or older.',
  tckn_taken: 'This ID number already has an Emanet Saha account. One person, one account.',
  phone_taken: 'This mobile number belongs to another agent’s account.',
  identity_not_confirmed:
    'The population registry doesn’t know this ID number with this name and birth year. Check all three: the name exactly as on your ID card.',
  invalid_email: 'That isn’t an email address.',
  email_taken: 'This email address belongs to another agent’s account.',
  sent_recently: 'We sent a code less than a minute ago. Check your inbox, then try again.',
  email_not_sent: 'The email didn’t go out. Try again in a moment.',
  wrong_code: 'That isn’t the code we sent. Check it and try again.',
  code_expired: 'This code is no longer valid. Ask for a new one.',
  too_many_codes:
    'That’s as many codes as one day allows. Try again tomorrow, or write to iletisim@emanet.dev.',
  email_not_verified: 'Confirm your email address first.',
  already_submitted: 'Your application is already sent.',
  invalid_call_note: 'Write when suits you, in a few words (5 to 300 characters).',
  call_time_passed:
    'The time has passed. Ask for another time with the form below, or write to support.',
  no_call_booked: 'There is no proposed time to answer.',
  terms_changed: 'The rules have changed. Read them again and accept them.',
  no_payout_rule: 'Vehicles can’t be shown right now. Try again later.',
  not_huntable: 'This vehicle can’t be looked for any more.',
  already_claimed: 'Another agent took this vehicle a moment ago.',
  cooldown: 'You gave this vehicle up recently. You can take it again later.',
  too_many_claims: 'You already hold as many vehicles as you can. Finish or give one up first.',
  invalid_location: 'Your location couldn’t be read. Turn on location and try again.',
  invalid_time: 'Your phone’s clock is wrong. Set it to automatic and try again.',
  no_sighting: 'Report the sighting first.',
  invalid_hash: 'The photo couldn’t be read. Take it again.',
  duplicate_photo: 'This photo was used before. Take a new one.',
  no_photo: 'Take a photo first.',
  photo_too_large: 'The photo is too large. Take it again at a lower resolution.',
  not_a_photo: 'Upload a photo (JPEG, PNG, WebP or HEIC).',
  too_much_evidence: 'This vehicle already has as many photos as it can hold.',
  invalid_kind: 'Choose which document the photo shows.',
  invalid_subject: 'Give your message a title of at least 3 characters.',
  invalid_message: 'Write your message first.',
  invalid_category: 'Choose what your message is about.',
  too_many_open: 'You have five open messages. Wait for an answer or close one first.',
  closed_long: 'This message was closed a while ago. Write a new one.',
  too_many_files: 'Attach at most three files.',
  file_too_large: 'A file is larger than 10 MB.',
  file_type: 'Attach photos (JPEG, PNG, WebP, HEIC) or PDF files only.',
  invalid_file: 'A file couldn’t be read. Choose it again.',
  no_location:
    'Your location is needed. Allow location for this site, or take the photo with location on.',
};
const errorText = (error: string) => ERROR_TEXT[error] ?? 'That didn’t work. Try again.';

export const DONE: Record<string, string> = {
  saved: 'Saved.',
  payout_requested:
    'Sent to Emanet Merkez for approval. Until then, payments go on under your present details.',
  payout_withdrawn: 'Withdrawn. Your payment details stay as they are.',
  code_sent: 'We sent a six-digit code. It is valid for 15 minutes.',
  email_confirmed: 'Email address confirmed.',
  submitted: 'Sent. We verify your documents, then propose a time for the video call.',
  call_confirmed: 'Thank you. We call you at that time.',
  call_asked: 'Sent. We will propose a new time.',
  released: 'Given up. Someone else can look for it now.',
  uploaded: 'Uploaded.',
  already: 'This photo was already uploaded.',
  document: 'Document uploaded.',
  answered: 'Sent. We’ll look at it.',
  erasure_requested: 'We have your request. We’ll email you our decision.',
  erasure_withdrawn: 'Your request is withdrawn. Nothing was erased.',
  reregistered: 'You can apply again. Fill in your details and send a new application.',
  ticket_sent: 'Sent. We answer here and email you when we do.',
  ticket_replied: 'Sent.',
  ticket_closed: 'Closed.',
  ticket_rated: 'Thank you. It helps us answer better.',
};
const done = (c: AppContext) => DONE[c.req.query('done') ?? ''] ?? null;

/** `scene` here only if the sighting's own photo didn't get stored (pages.claim shows that step). */
const EVIDENCE_KINDS: EvidenceKind[] = [
  'scene',
  'tow_report',
  'police_report',
  'yediemin_receipt',
  'yediemin_vehicle',
];

/** Where an agent belongs, by status. */
/** Set once the agent puts the first-day steps away. */
const FIRST_DAY_COOKIE = 'saha_first_day';

const homeFor = (agent: AgentProfile) =>
  agent.status === 'active' ? '/home' : agent.status === 'applied' ? '/apply' : '/status';

/**
 * The only paths anyone may open signed out: the start page (signed-in agents go through its own
 * gate), signing in and out, the OAuth client's description, the legal texts, robots.txt and the
 * static files.
 */
const PUBLIC_PATHS = new Set([
  '/',
  '/signin',
  '/callback',
  '/signout',
  '/oauth/client.json',
  '/oauth/backchannel-logout',
  '/robots.txt',
  '/agreement',
  '/terms',
  '/app.css',
  '/app.js',
  '/icon.svg',
  '/manifest.webmanifest',
]);
export const isPublicPath = (path: string): boolean =>
  PUBLIC_PATHS.has(path) || /^\/fonts\/[\w.-]+$/.test(path);

export function createApp(now: () => number) {
  const app = new Hono<AppEnv>();

  // One line per request for Cloudflare's logs: the route's pattern (never the address itself,
  // which carries IDs), the status and how long it took.
  app.use('*', async (c: AppContext, next) => {
    const started = Date.now();
    await next();
    console.log(
      JSON.stringify({
        level: c.res.status >= 500 ? 'error' : 'info',
        event: 'request',
        route: `${c.req.method} ${routePath(c)}`,
        status: c.res.status,
        ms: Date.now() - started,
      }),
    );
  });

  // Anything unexpected: the person gets a page that says so, and the core is told the route and
  // the error's name (for the System page in Emanet Merkez and the alert email). Never the data.
  app.onError(async (error, c) => {
    const route = `${c.req.method} ${routePath(c)}`;
    const name = error instanceof Error ? error.name : 'error';
    console.error(JSON.stringify({ level: 'error', event: 'request.failed', route, error: name }));
    try {
      await core(c.env).reportError(route, name);
    } catch {
      // The core itself may be what failed; the log line above stands.
    }
    return c.html(
      pages.problem(
        { signedIn: false },
        'Something went wrong',
        'That didn’t work, and 2earl has been told. Try again in a moment.',
      ),
      500,
    );
  });

  // Language: ?lang= (remembered), then, signed in, the 2earl account's language (shared by every
  // 2earl app, login DESIGN §4.31), then the cookie, then the browser's. Pages are written in
  // English and translated after the route rendered them.
  app.use('*', async (c: AppContext, next) => {
    c.set('now', now());
    const session = await currentSession(
      c.env,
      c.get('now'),
      readCookie(c.req.header('Cookie'), SESSION_COOKIE),
    );
    c.set('session', session);
    const chosen = c.req.query('lang');
    const remembered = readCookie(c.req.header('Cookie'), LOCALE_COOKIE);
    const reading = c.req.method === 'GET' || c.req.method === 'HEAD';
    const account =
      session && reading && !isLocale(chosen)
        ? await readAccountLocale(c.env.AUTH_SERVER, session.uid)
        : null;
    const locale = pickLocale({
      query: chosen,
      account,
      cookie: remembered,
      acceptLanguage: c.req.header('Accept-Language'),
    });
    c.set('locale', locale);
    if (session && isLocale(chosen) && c.req.method === 'GET') {
      c.executionCtx.waitUntil(saveAccountLocale(c.env.AUTH_SERVER, session.uid, chosen));
    }
    await withLocale({ locale, url: new URL(c.req.url) }, () => next());
    const keep = isLocale(chosen) ? chosen : account && account !== remembered ? account : null;
    if (keep && c.req.method === 'GET') {
      setCookie(c, LOCALE_COOKIE, keep, LOCALE_COOKIE_MAX_AGE);
    }
    c.header('Content-Language', locale);
    c.header('Vary', 'Accept-Language, Cookie', { append: true });
    if (locale === DEFAULT_LOCALE) return;
    if (!(c.res.headers.get('Content-Type') ?? '').startsWith('text/html')) return;
    const page = await c.res.text();
    const headers = new Headers(c.res.headers);
    headers.delete('Content-Length');
    c.res = new Response(
      localizeHtml(page, locale).replace('<html lang="en">', `<html lang="${locale}">`),
      { status: c.res.status, headers },
    );
  });

  app.use('*', async (c: AppContext, next) => {
    // `now` and `session` are set by the language step above.
    if (c.req.method === 'POST' && c.req.path !== '/oauth/backchannel-logout' && !isSameOrigin(c)) {
      return c.html(
        pages.problem(
          { signedIn: false },
          'Not allowed',
          'This form must be sent from Emanet Saha.',
        ),
        403,
      );
    }
    await next();
    c.res = new Response(c.res.body, c.res);
    // A route may tighten the policy (a stored file gets `sandbox` too); it never loosens it.
    const extra = c.res.headers.get('Content-Security-Policy');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
    if (extra === 'sandbox') {
      c.res.headers.set(
        'Content-Security-Policy',
        `${SECURITY_HEADERS['Content-Security-Policy'] ?? ''}; sandbox`,
      );
    }
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
  });

  // Preview (emanet-core docs/DESIGN.md §23): every page says Emanet isn't serving yet. Added
  // before the page is translated, so the note is in the reader's language.
  app.use('*', async (c: AppContext, next) => {
    await next();
    if (!(c.res.headers.get('Content-Type') ?? '').startsWith('text/html')) return;
    if (!(await isPreview(c.env))) return;
    const page = await c.res.text();
    const headers = new Headers(c.res.headers);
    headers.delete('Content-Length');
    c.res = new Response(withPreviewNote(page), { status: c.res.status, headers });
  });

  const uid = (c: AppContext) => c.get('session')?.uid ?? '';
  const agent = (c: AppContext) => c.get('agent');
  const nav = (c: AppContext): pages.Nav => ({
    signedIn: c.get('session') !== null,
    active: (c.get('agent') as AgentProfile | undefined)?.status === 'active',
    requests: (c.get('agent') as AgentProfile | undefined)?.requests_open ?? 0,
    answers: c.get('answers') ?? 0,
    openClaims: (c.get('agent') as AgentProfile | undefined)?.open_claims ?? 0,
    name: (c.get('agent') as AgentProfile | undefined)?.legal_name ?? null,
    city: (c.get('agent') as AgentProfile | undefined)?.city ?? null,
  });
  const notFound = (c: AppContext) =>
    c.html(pages.problem(nav(c), 'Not found', 'This page doesn’t exist.'), 404);
  const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
    if (!result.ok) throw new Error(`core: ${result.error}`);
    return result.value;
  };
  /**
   * Per agent, not per address: mobile networks put many phones behind one IP. Photos are large
   * and stored before the core has its say; addresses are debtors' homes, and every look is
   * logged. Neither needs to happen more than a few times a minute.
   */
  const tooFast = async (c: AppContext, what: 'upload' | 'places' | 'email') => {
    const { success } = await c.env.FORM_RATE_LIMITER.limit({ key: `${what}:${uid(c)}` });
    return success
      ? null
      : c.html(pages.problem(nav(c), 'Too many attempts', 'Wait a minute and try again.'), 429);
  };

  /** A signed-in agent: registered in the core on first visit, with their profile loaded. */
  const signedIn = async (c: AppContext, next: () => Promise<void>) => {
    const session = c.get('session');
    if (!session) {
      const back = encodeURIComponent(c.req.method === 'GET' ? c.req.path : '/');
      return c.redirect(`/signin?return=${back}`, c.req.method === 'GET' ? 302 : 303);
    }
    let profile = await core(c.env).profile(session.uid);
    if (!profile.ok && profile.error === 'not_found') {
      const registered = await core(c.env).register(session.uid, {
        asStaff: await isStaffTester(c.env, session.uid),
      });
      // login deleted this account: the session ends here, nothing is created in its name.
      if (!registered.ok && registered.error === 'account_deleted') {
        await endWebSession(c.env, session);
        setCookie(c, SESSION_COOKIE, '', 0);
        return c.html(
          pages.problem(
            { signedIn: false },
            'Account deleted',
            'This 2earl account was deleted. Sign in with another account to use Emanet Saha.',
          ),
          403,
        );
      }
      // A preview takes no new applications: nothing is created in their name.
      if (!registered.ok && registered.error === 'preview') {
        return c.html(
          pages.problem(
            { signedIn: true },
            'Not taking applications yet',
            'Emanet is a preview: the company that will run it is still being set up, so 2earl can’t take on field agents yet. Nothing was saved about you. Write to iletisim@emanet.dev if you want to hear when it opens.',
          ),
          403,
        );
      }
      unwrap(registered);
      profile = await core(c.env).profile(session.uid);
    }
    c.set('agent', unwrap(profile));
    // Support messages 2earl has answered: shown on every page until they are read.
    const tickets = await core(c.env).myTickets(session.uid);
    c.set('answers', tickets.ok ? tickets.value.filter((t) => t.status === 'answered').length : 0);
    // An erased account can read what happened and the legal texts, or register again if eligible.
    if (unwrap(profile).erased) {
      if (c.req.method === 'POST' && c.req.path === '/reregister') {
        await next();
        return undefined;
      }
      return c.html(
        pages.waiting(nav(c), unwrap(profile), null, null, null, await reopens(c, unwrap(profile))),
      );
    }
    await next();
    return undefined;
  };
  /** Vehicles, claims and earnings: active agents only. */
  const activeOnly = async (c: AppContext, next: () => Promise<void>) => {
    if (agent(c).status !== 'active') return c.redirect(homeFor(agent(c)), 303);
    await next();
    return undefined;
  };
  // Every path needs a signed-in agent unless it is one of the few public ones: a page added
  // later is closed by default, not open because nobody listed it.
  app.use('*', async (c: AppContext, next) =>
    isPublicPath(c.req.path) ? next() : signedIn(c, next),
  );
  for (const path of [
    '/home',
    '/hunts',
    '/hunts/*',
    '/claims',
    '/claims/*',
    '/earnings',
    '/earnings/*',
    '/earnings.csv',
  ]) {
    app.use(path, activeOnly);
  }

  // ---- Public ---------------------------------------------------------------------------------

  // The start page: what this is, or for a signed-in agent the page for where they are.
  app.use('/', async (c: AppContext, next) => (c.get('session') ? signedIn(c, next) : next()));
  app.get('/', (c) => {
    if (!c.get('session')) return c.html(pages.home());
    return c.redirect(homeFor(agent(c)), 302);
  });

  app.get('/terms', (c) => c.html(pages.terms(nav(c))));

  // The agent agreement, the privacy notice and the consent text: public, like the rules, so
  // anyone can read what an agent agrees to before signing in.
  app.get('/agreement', async (c) => {
    const locale = c.get('locale') === 'en' ? 'en' : 'tr';
    const bundle = await core(c.env).agreement(locale);
    if (!bundle.ok)
      return c.html(pages.problem(nav(c), 'Not found', 'This page doesn’t exist.'), 404);
    const session = c.get('session');
    const accepted = session ? await core(c.env).acceptance(session.uid) : null;
    return c.html(pages.agreementPage(nav(c), bundle.value, accepted?.ok ? accepted.value : null));
  });

  app.get('/oauth/client.json', (c) => {
    const response = c.json(clientMetadata(c.env));
    response.headers.set('Cache-Control', 'public, max-age=300');
    return response;
  });

  app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /\n'));

  // ---- Sign-in ----------------------------------------------------------------------------------

  app.get('/signin', async (c) => {
    if (!(await underRateLimit(c, 'signin'))) {
      return c.html(
        pages.problem(nav(c), 'Too many attempts', 'Wait a minute and try again.'),
        429,
      );
    }
    const returnTo = safeReturnTo(c.req.query('return'));
    if (c.get('session')) return c.redirect(returnTo ?? '/', 302);
    const { cookieValue, location } = await startSignIn(c.env, c.get('now'), returnTo);
    setCookie(c, SIGNIN_COOKIE, cookieValue, SIGNIN_TTL_SECONDS);
    return c.redirect(location, 302);
  });

  app.get('/callback', async (c) => {
    setCookie(c, SIGNIN_COOKIE, '', 0);
    if (c.req.query('error')) {
      return c.html(
        pages.problem(nav(c), 'Not signed in', 'Sign-in was cancelled or not allowed.'),
        400,
      );
    }
    try {
      const {
        uid: user,
        aal2At,
        returnTo,
        oidcSub,
        oidcSid,
      } = await finishSignIn(c.env, c.get('now'), {
        cookieValue: readCookie(c.req.header('Cookie'), SIGNIN_COOKIE),
        state: c.req.query('state') ?? null,
        code: c.req.query('code') ?? null,
        iss: c.req.query('iss') ?? null,
      });
      const previous = c.get('session');
      if (previous) await endWebSession(c.env, previous);
      setCookie(
        c,
        SESSION_COOKIE,
        await createWebSession(c.env, c.get('now'), user, aal2At, oidcSub, oidcSid),
        SESSION_ABSOLUTE_SECONDS,
      );
      return c.redirect(safeReturnTo(returnTo) ?? '/', 302);
    } catch (error) {
      if (!(error instanceof SignInError)) throw error;
      console.error('sign-in failed', error.message);
      return c.html(
        pages.problem(nav(c), 'Not signed in', 'Sign-in didn’t complete. Start again.'),
        400,
      );
    }
  });

  app.post('/oauth/backchannel-logout', async (c) => {
    const body = await c.req.parseBody();
    const token = typeof body.logout_token === 'string' ? body.logout_token : '';
    const claims = token
      ? await verifyLogoutToken(c.env, token, clientId(c.env), c.get('now'))
      : null;
    if (!claims) {
      c.header('Cache-Control', 'no-store');
      return c.json({ error: 'invalid_request' }, 400);
    }
    await endSessionsByOidc(c.env, claims);
    c.header('Cache-Control', 'no-store');
    return c.body(null, 200);
  });

  // Ends this site's session, then login's sign-out screen: only Emanet Saha, every 2earl app in
  // this browser, or everywhere (login DESIGN §4.11). It comes back to the start page.
  app.post('/signout', async (c) => {
    const session = c.get('session');
    if (session) await endWebSession(c.env, session);
    setCookie(c, SESSION_COOKIE, '', 0);
    if (!session) return c.redirect('/', 303);
    return c.redirect(
      loginSignOutUrl(c.env.AUTHORIZATION_SERVER, clientId(c.env), `${c.env.SITE_ORIGIN}/`),
      303,
    );
  });

  // ---- Joining ----------------------------------------------------------------------------------

  const formValues = async (c: AppContext) => {
    const form = await c.req.parseBody();
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(form)) values[key] = text(value);
    return values;
  };
  const profileInput = (v: Record<string, string>) => ({
    legalName: v.legal_name ?? '',
    city: v.city ?? '',
    phone: v.phone ?? '',
    iban: v.iban ?? '',
    // The form offers five classes; an older form sent the profile alone.
    ...(TAX_CLASSES.includes(v.tax_class as TaxClass)
      ? {
          taxProfile: CLASS_PROFILE[v.tax_class as TaxClass],
          taxRegime: v.tax_class === 'company' ? null : (v.tax_class as TaxRegime),
        }
      : {
          taxProfile: (TAX_PROFILES.includes(v.tax_profile as TaxProfile)
            ? v.tax_profile
            : 'individual') as TaxProfile,
        }),
    vkn: v.vkn ? v.vkn : null,
    tckn: v.tckn ? v.tckn : null,
    birthYear: /^\d{4}$/.test(v.birth_year ?? '') ? Number(v.birth_year) : null,
    address: v.address ? v.address : null,
  });

  /** Which step of the application a form belongs to: its message is shown there. */
  const stepOf = (path: string): pages.ApplyStep =>
    path.startsWith('/apply/email')
      ? 'email'
      : path.startsWith('/apply/documents')
        ? 'documents'
        : path.startsWith('/apply/submit')
          ? 'send'
          : 'about';
  const DONE_STEP: Record<string, pages.ApplyStep> = {
    code_sent: 'email',
    email_confirmed: 'email',
    saved: 'about',
    document: 'documents',
  };
  const applyPage = async (
    c: AppContext,
    values: Record<string, string>,
    errorCode: string | null,
    pendingEmail: string | null = null,
  ) => {
    const [documents, journey] = await Promise.all([
      core(c.env).documents(uid(c)),
      core(c.env).journey(uid(c)),
    ]);
    const doneKey = c.req.query('done') ?? '';
    return pages.apply(
      nav(c),
      agent(c),
      values,
      errorCode
        ? {
            text: errorText(errorCode),
            step: stepOf(c.req.path),
            field: pages.fieldOf(errorCode),
          }
        : null,
      done(c) ? { text: done(c) ?? '', step: DONE_STEP[doneKey] ?? 'about' } : null,
      pendingEmail ?? (c.req.query('code') === '1' ? text(c.req.query('email')) : null),
      documents.ok ? documents.value : [],
      journey.ok ? journey.value : null,
    );
  };

  app.get('/apply', async (c) => {
    if (agent(c).status !== 'applied') return c.redirect(homeFor(agent(c)), 302);
    return c.html(await applyPage(c, pages.profileValues(agent(c)), null));
  });

  // Step 1: an email address, proved with a code we mail to it.
  app.post('/apply/email', async (c) => {
    const limited = await tooFast(c, 'email');
    if (limited) return limited;
    const v = await formValues(c);
    const result = await core(c.env).requestEmailCode(uid(c), {
      email: v.email ?? '',
      locale: c.get('locale') === 'en' ? 'en' : 'tr',
    });
    if (!result.ok) {
      return c.html(
        await applyPage(
          c,
          pages.profileValues(agent(c)),
          result.error,
          result.error === 'sent_recently' ? (v.email ?? '') : null,
        ),
        422,
      );
    }
    return c.redirect(
      `/apply?done=code_sent&code=1&email=${encodeURIComponent(result.value.email)}#email`,
      303,
    );
  });

  app.post('/apply/email/confirm', async (c) => {
    const limited = await tooFast(c, 'email');
    if (limited) return limited;
    const v = await formValues(c);
    const result = await core(c.env).confirmEmailCode(uid(c), v.code ?? '');
    if (!result.ok) {
      return c.html(
        await applyPage(
          c,
          pages.profileValues(agent(c)),
          result.error,
          result.error === 'wrong_code' ? (v.email ?? '') : null,
        ),
        422,
      );
    }
    return c.redirect('/apply?done=email_confirmed#about', 303);
  });

  app.post('/apply/profile', async (c) => {
    const v = await formValues(c);
    const result = await core(c.env).updateProfile(uid(c), profileInput(v));
    if (!result.ok) return c.html(await applyPage(c, v, result.error), 422);
    return c.redirect('/apply?done=saved#documents', 303);
  });

  app.post('/apply/submit', async (c) => {
    const v = await formValues(c);
    if (v.accept !== '1' || v.notice !== '1' || v.consent !== '1') {
      return c.html(await applyPage(c, pages.profileValues(agent(c)), 'consents_missing'), 422);
    }
    const result = await core(c.env).submit(
      uid(c),
      v.terms ?? '',
      { agreement: true, notice: true, consent: true },
      c.get('locale'),
    );
    if (!result.ok) {
      return c.html(await applyPage(c, pages.profileValues(agent(c)), result.error), 422);
    }
    return c.redirect('/status?done=submitted', 303);
  });

  /** One of the two e-Devlet documents, with its barcode number. */
  app.post('/apply/documents', async (c) => {
    const limited = await tooFast(c, 'upload');
    if (limited) return limited;
    const form = await c.req.parseBody();
    const kind = text(form.kind);
    const barcode = text(form.barcode);
    const values = pages.profileValues(agent(c));
    if (!DOCUMENT_KINDS.includes(kind as (typeof DOCUMENT_KINDS)[number])) {
      return c.html(await applyPage(c, values, 'invalid_document'), 422);
    }
    const file = await readDocument(form.file);
    if (!file.ok) return c.html(await applyPage(c, values, file.error), 422);
    // A document we asked for again answers that request, so it goes back with the application.
    const asked = await core(c.env).requests(uid(c));
    const request = (asked.ok ? asked.value : []).find(
      (r) => r.kind === 'document' && r.subject === kind && r.status === 'open',
    );
    const stored = await storeDocument(c.env, uid(c), kind, barcode, file.value, request?.id);
    if (!stored.ok) return c.html(await applyPage(c, values, stored.error), 422);
    return c.redirect('/apply?done=document#documents', 303);
  });

  const statusPage = async (c: AppContext, error: string | null, status: 200 | 422 = 200) => {
    let journey: AgentJourney | null = null;
    try {
      const found = await core(c.env).journey(uid(c));
      if (found.ok) journey = found.value;
    } catch {
      journey = null;
    }
    return c.html(pages.waiting(nav(c), agent(c), journey, done(c), error), status);
  };

  app.get('/status', (c) => {
    if (agent(c).status === 'active' || agent(c).status === 'applied') {
      return c.redirect(homeFor(agent(c)), 302);
    }
    return statusPage(c, null);
  });

  /** The applicant answers the time staff proposed for the video call. */
  app.post('/status/call', async (c) => {
    const v = await formValues(c);
    const reply = v.reply === 'another_time' ? 'another_time' : 'confirmed';
    const result = await core(c.env).answerCall(uid(c), reply, v.note);
    if (!result.ok) return statusPage(c, errorText(result.error), 422);
    return c.redirect(
      `/status?done=${reply === 'confirmed' ? 'call_confirmed' : 'call_asked'}`,
      303,
    );
  });

  /** The latest change of IBAN or tax details; undefined while core doesn't offer them yet. */
  const payoutChange = async (c: AppContext) => {
    if (agent(c).status !== 'active') return null;
    try {
      const found = await core(c.env).payoutChange(uid(c));
      return found.ok ? found.value : undefined;
    } catch {
      return undefined;
    }
  };

  const accountPage = async (
    c: AppContext,
    problem: pages.AccountProblem | null,
    status: 200 | 422 = 200,
  ) => c.html(pages.account(nav(c), agent(c), await payoutChange(c), problem, done(c)), status);

  app.get('/account', (c) => accountPage(c, null));

  app.post('/account', async (c) => {
    const v = await formValues(c);
    // Once active, this form holds only the phone and the address; the rest is what was checked.
    const input =
      agent(c).status === 'active'
        ? { ...pages.profileValues(agent(c)), phone: v.phone ?? '', address: v.address ?? '' }
        : v;
    const result = await core(c.env).updateProfile(uid(c), profileInput(input));
    if (!result.ok) {
      const field = pages.fieldOf(result.error);
      return accountPage(
        c,
        { text: errorText(result.error), field, form: 'contact', values: v },
        422,
      );
    }
    return c.redirect('/account?done=saved', 303);
  });

  /** A new IBAN or way of being paid: staff in Emanet Merkez approve it before it counts. */
  app.post('/account/payment', async (c) => {
    const v = await formValues(c);
    const input = profileInput(v);
    const result = await core(c.env).requestPayoutChange(uid(c), {
      iban: input.iban,
      taxProfile: input.taxProfile,
      ...('taxRegime' in input ? { taxRegime: input.taxRegime } : {}),
      vkn: input.vkn,
    });
    if (!result.ok) {
      const field = pages.fieldOf(result.error);
      return accountPage(
        c,
        { text: errorText(result.error), field, form: 'payment', values: v },
        422,
      );
    }
    return c.redirect('/account?done=payout_requested#payment', 303);
  });

  app.post('/account/payment/withdraw', async (c) => {
    const result = await core(c.env).withdrawPayoutChange(uid(c));
    if (!result.ok) {
      const text = errorText(result.error);
      return accountPage(
        c,
        { text, field: null, form: 'payment', values: pages.profileValues(agent(c)) },
        422,
      );
    }
    return c.redirect('/account?done=payout_withdrawn#payment', 303);
  });

  // ---- What staff asked for ---------------------------------------------------------------------

  const requestsPage = async (c: AppContext, error: string | null, status: 200 | 422 = 200) => {
    const list = await core(c.env).requests(uid(c));
    return c.html(
      pages.requestsPage(nav(c), agent(c), list.ok ? list.value : [], error, done(c)),
      status,
    );
  };

  app.get('/requests', (c) => requestsPage(c, null));

  /** A detail is corrected, or a question answered in words. */
  app.post('/requests/:id/answer', async (c) => {
    const v = await formValues(c);
    const result = await core(c.env).answerRequest(uid(c), c.req.param('id'), v.answer ?? '');
    if (!result.ok) return requestsPage(c, errorText(result.error), 422);
    return c.redirect('/requests?done=answered', 303);
  });

  /** A document staff asked for. Which kind it is comes from the request, never from the form. */
  app.post('/requests/:id/document', async (c) => {
    const limited = await tooFast(c, 'upload');
    if (limited) return limited;
    const form = await c.req.parseBody();
    const list = await core(c.env).requests(uid(c));
    const asked = (list.ok ? list.value : []).find(
      (r) => r.id === c.req.param('id') && r.kind === 'document' && r.status === 'open',
    );
    if (!asked) return requestsPage(c, errorText('request_not_open'), 422);
    const file = await readDocument(form.file);
    if (!file.ok) return requestsPage(c, errorText(file.error), 422);
    const stored = await storeDocument(
      c.env,
      uid(c),
      asked.subject,
      text(form.barcode),
      file.value,
      asked.id,
    );
    if (!stored.ok) return requestsPage(c, errorText(stored.error), 422);
    return c.redirect('/requests?done=document', 303);
  });

  // ---- The agent's own data ---------------------------------------------------------------------

  const myData = async (c: AppContext, error: string | null, status: 200 | 422 = 200) =>
    c.html(
      pages.myData(nav(c), agent(c), unwrap(await core(c.env).erasure(uid(c))), error, done(c)),
      status,
    );

  app.get('/privacy', (c) => myData(c, null));

  app.post('/privacy/erase', async (c) => {
    const v = await formValues(c);
    if (v.confirm !== '1') return myData(c, errorText('confirm_needed'), 422);
    const result = await core(c.env).requestErasure(uid(c), v.note ?? '');
    if (!result.ok) return myData(c, errorText(result.error), 422);
    return c.redirect('/privacy?done=erasure_requested', 303);
  });

  app.post('/privacy/withdraw', async (c) => {
    const result = await core(c.env).withdrawErasure(uid(c));
    if (!result.ok) return myData(c, errorText(result.error), 422);
    return c.redirect('/privacy?done=erasure_withdrawn', 303);
  });

  /**
   * Whether "Register again" can work now: not in a preview (core §23), unless the person is 2earl
   * staff testing. Asked only for an erased agent who may register again.
   */
  const reopens = async (c: AppContext, profile: { can_reregister?: boolean }) => {
    if (!profile.can_reregister) return false;
    try {
      const open = await core(c.env).takesApplications({
        asStaff: await isStaffTester(c.env, uid(c)),
      });
      return open.ok ? open.value : false;
    } catch {
      return false;
    }
  };

  app.post('/reregister', async (c) => {
    const result = await core(c.env).reregister(uid(c), {
      asStaff: await isStaffTester(c.env, uid(c)),
    });
    if (!result.ok) {
      if (result.error === 'account_deleted') {
        const session = c.get('session');
        if (session) await endWebSession(c.env, session);
        setCookie(c, SESSION_COOKIE, '', 0);
        return c.html(
          pages.problem(
            { signedIn: false },
            'Account deleted',
            'This 2earl account was deleted. Sign in with another account to use Emanet Saha.',
          ),
          403,
        );
      }
      if (result.error === 'preview') {
        return c.html(
          pages.problem(
            nav(c),
            'Not taking applications yet',
            'Emanet is a preview: the company that will run it is still being set up, so 2earl can’t take on field agents yet. Write to iletisim@emanet.dev if you want to hear when it opens.',
          ),
          403,
        );
      }
      return c.html(
        pages.waiting(nav(c), agent(c), null, null, null, await reopens(c, agent(c))),
        result.error === 'agent_banned' ? 403 : 422,
      );
    }
    return c.redirect('/apply?done=reregistered', 303);
  });

  // ---- Vehicles and claims ----------------------------------------------------------------------

  const showHunts = async (c: AppContext, error: string | null, status: 200 | 409 | 422 = 200) => {
    const city = c.req.query('city')?.trim() || agent(c).city || null;
    const district = (city && c.req.query('district')?.trim()) || null;
    // Before core offers areas (or if it fails), the city is typed by hand as before.
    let areas: HuntArea[] | null = null;
    try {
      const found = await core(c.env).huntAreas(uid(c));
      if (found.ok) areas = found.value;
    } catch {
      areas = null;
    }
    const result = await core(c.env).hunts(
      uid(c),
      city ? { city, ...(district ? { district } : {}) } : {},
    );
    const list = result.ok ? result.value : [];
    const message = error ?? (result.ok ? null : errorText(result.error));
    const mine = await core(c.env).myClaims(uid(c));
    const first = mine.ok && mine.value.length === 0;
    return c.html(
      pages.hunts(nav(c), list, { city, district, areas }, agent(c), message, done(c), first),
      status,
    );
  };

  app.get('/hunts', (c) => showHunts(c, null));

  app.post('/hunts/:vehicle/claim', async (c) => {
    // Per agent, not per address: mobile networks put many phones behind one IP.
    const { success } = await c.env.FORM_RATE_LIMITER.limit({ key: `claim:${uid(c)}` });
    if (!success) {
      return c.html(
        pages.problem(nav(c), 'Too many attempts', 'Wait a minute and try again.'),
        429,
      );
    }
    const result = await core(c.env).claim(uid(c), c.req.param('vehicle'));
    if (!result.ok)
      return showHunts(c, errorText(result.error), result.error === 'already_claimed' ? 409 : 422);
    return c.redirect(`/claims/${result.value.id}`, 303);
  });

  app.get('/home', async (c) => {
    const [claims, earnings] = await Promise.all([
      core(c.env).myClaims(uid(c)),
      core(c.env).earnings(uid(c)),
    ]);
    // Before core offers places (or if it fails), Home shows without them.
    let areas: HuntArea[] | null = null;
    try {
      const found = await core(c.env).huntAreas(uid(c));
      if (found.ok) areas = found.value;
    } catch {
      areas = null;
    }
    let mailProblem: { address: string } | null = null;
    try {
      const found = await core(c.env).mailProblem(uid(c));
      if (found.ok) mailProblem = found.value;
    } catch {
      mailProblem = null;
    }
    return c.html(
      pages.agentHome(
        nav(c),
        agent(c),
        {
          claims: claims.ok ? claims.value : [],
          earnings: earnings.ok ? earnings.value : null,
          areas,
          mailProblem,
        },
        c.get('now'),
        done(c),
        readCookie(c.req.header('Cookie'), FIRST_DAY_COOKIE) !== 'seen',
      ),
    );
  });

  // Puts the first-day steps away on this phone.
  app.post('/home/first-day', (c) => {
    setCookie(c, FIRST_DAY_COOKIE, 'seen', 365 * 86_400);
    return c.redirect('/home', 303);
  });

  app.get('/claims', async (c) =>
    c.html(pages.claims(nav(c), unwrap(await core(c.env).myClaims(uid(c))), done(c), c.get('now'))),
  );

  const showClaim = async (c: AppContext, error: string | null, status: 200 | 409 | 422 = 200) => {
    const id = c.req.param('id') ?? '';
    const limited = await tooFast(c, 'places');
    if (limited) return limited;
    const details = await core(c.env).claimDetails(uid(c), id);
    const mine = unwrap(await core(c.env).myClaims(uid(c))).find((m) => m.id === id);
    // Its time ran out, or staff decided on it: My work says which.
    if (!details.ok && mine) return c.redirect('/claims', 303);
    if (!details.ok) return notFound(c);
    return c.html(
      pages.claim(
        nav(c),
        details.value,
        mine,
        uid(c),
        c.get('now'),
        error,
        done(c),
        c.req.query('gone') === '1',
      ),
      status,
    );
  };

  app.get('/claims/:id', (c) => showClaim(c, null));

  /** The receipt is with staff: the claim can't be reported again or given up any more. */
  const underReview = async (c: AppContext, id: string) =>
    unwrap(await core(c.env).myClaims(uid(c))).some((m) => m.id === id && m.under_review);

  app.post('/claims/:id/release', async (c) => {
    if (await underReview(c, c.req.param('id')))
      return c.redirect(`/claims/${c.req.param('id')}`, 303);
    const result = await core(c.env).release(uid(c), c.req.param('id'));
    if (!result.ok) return showClaim(c, errorText(result.error), 422);
    return c.redirect('/claims?done=released', 303);
  });

  app.get('/claims/:id/found', async (c) => {
    const details = await core(c.env).claimDetails(uid(c), c.req.param('id'));
    if (!details.ok) return notFound(c);
    // Reported already: only on purpose, when it left and was found again (?again=1).
    if (
      details.value.claim.state === 'reporting' &&
      (c.req.query('again') !== '1' || (await underReview(c, c.req.param('id'))))
    )
      return c.redirect(`/claims/${c.req.param('id')}`, 302);
    return c.html(pages.found(nav(c), details.value, null));
  });

  /**
   * The sighting: where the phone was (from the browser, else the photo's GPS) and when (the
   * photo's own time if it has one), then the photo as the first evidence.
   */
  app.post('/claims/:id/found', async (c) => {
    const id = c.req.param('id');
    const limited = await tooFast(c, 'upload');
    if (limited) return limited;
    const details = await core(c.env).claimDetails(uid(c), id);
    if (!details.ok) return notFound(c);
    const fail = (error: string) =>
      c.html(pages.found(nav(c), details.value, errorText(error)), 422);
    const form = await c.req.parseBody();
    const photo = await readPhoto(form.photo);
    if (!photo.ok) return fail(photo.error);
    const number = (key: string) => {
      const value = Number(text(form[key]));
      return text(form[key]) !== '' && Number.isFinite(value) ? value : undefined;
    };
    const lat = number('lat') ?? photo.value.facts.lat;
    const lng = number('lng') ?? photo.value.facts.lng;
    if (lat === undefined || lng === undefined) return fail('no_location');
    const accuracy = number('accuracy');
    const deviceTime = number('taken_at');
    const takenAt =
      photo.value.facts.takenAt ??
      (deviceTime === undefined ? c.get('now') : Math.floor(deviceTime / 1000));
    const sighting = await core(c.env).sighting(uid(c), id, {
      lat,
      lng,
      taken_at: takenAt,
      ...(accuracy === undefined ? {} : { accuracy_m: accuracy }),
      // Sent again from the phone's queue: the same photo is the same sighting.
      photo_sha256: await photoHash(photo.value),
    });
    if (!sighting.ok) return fail(sighting.error);
    if (sighting.value.repeated) return c.redirect(`/claims/${id}/call`, 303);
    const stored = await storeEvidence(c.env, uid(c), id, 'scene', photo.value);
    if (!stored.ok) return fail(stored.error);
    return c.redirect(`/claims/${id}/call`, 303);
  });

  app.get('/claims/:id/call', async (c) => {
    const details = await core(c.env).claimDetails(uid(c), c.req.param('id'));
    if (!details.ok) return notFound(c);
    return c.html(pages.call(nav(c), details.value));
  });

  app.post('/claims/:id/evidence', async (c) => {
    const id = c.req.param('id');
    const limited = await tooFast(c, 'upload');
    if (limited) return limited;
    const form = await c.req.parseBody();
    const kind = text(form.kind) as EvidenceKind;
    if (!EVIDENCE_KINDS.includes(kind)) return showClaim(c, errorText('invalid_kind'), 422);
    if (kind === 'scene') {
      // Only to make up for a sighting whose own photo wasn't stored.
      const mine = unwrap(await core(c.env).myClaims(uid(c))).find((m) => m.id === id);
      if (!mine || mine.state !== 'reporting' || mine.evidence.includes('scene')) {
        return showClaim(c, errorText('invalid_kind'), 422);
      }
    }
    const photo = await readPhoto(form.photo);
    if (!photo.ok) return showClaim(c, errorText(photo.error), 422);
    const stored = await storeEvidence(c.env, uid(c), id, kind, photo.value);
    if (!stored.ok) {
      return showClaim(c, errorText(stored.error), stored.error === 'duplicate_photo' ? 409 : 422);
    }
    // Sent again (the phone lost the answer the first time): it is already there.
    return c.redirect(`/claims/${id}?done=${stored.value.repeated ? 'already' : 'uploaded'}`, 303);
  });

  app.get('/earnings', async (c) =>
    c.html(pages.earnings(nav(c), unwrap(await core(c.env).earnings(uid(c))), agent(c))),
  );

  app.get('/earnings.csv', async (c) => {
    const e = unwrap(await core(c.env).earnings(uid(c)));
    return new Response(pages.earningsCsv(e), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="emanet-payments.csv"',
        'Cache-Control': 'no-store',
      },
    });
  });

  app.get('/earnings/:id', async (c) => {
    const e = unwrap(await core(c.env).earnings(uid(c)));
    const payout = e.payouts.find((p) => p.id === c.req.param('id'));
    if (!payout) return notFound(c);
    return c.html(pages.statement(nav(c), payout, agent(c), await billTo(c, payout)));
  });

  /** Emanet's billing details, when this payment waits for the agent's own document. */
  const billTo = async (c: AppContext, payout: { id: string; document_kind?: string | null }) => {
    if (payout.document_kind !== 'e_smm' && payout.document_kind !== 'e_fatura') return null;
    try {
      const doc = await core(c.env).payoutDocument(uid(c), payout.id);
      return doc.ok ? doc.value.bill_to : null;
    } catch {
      return null;
    }
  };

  // The agent's copy of the gider pusulası Emanet issued for a payment.
  app.get('/earnings/:id/gider-pusulasi', async (c) => {
    const doc = await core(c.env).payoutDocument(uid(c), c.req.param('id'));
    if (!doc.ok || doc.value.document_kind !== 'gider_pusulasi' || !doc.value.document_no) {
      return notFound(c);
    }
    return c.html(pages.giderPusulasiCopy(nav(c), doc.value));
  });

  // The agent's own e-Fatura or e-SMM: its number lets the payment be sent.
  app.post('/earnings/:id/document', async (c) => {
    const v = await formValues(c);
    const result = await core(c.env).recordPayoutDocument(uid(c), c.req.param('id'), {
      number: v.number ?? '',
      date: v.date ?? '',
    });
    if (!result.ok) {
      const e = unwrap(await core(c.env).earnings(uid(c)));
      const payout = e.payouts.find((p) => p.id === c.req.param('id'));
      if (!payout) return notFound(c);
      return c.html(
        pages.statement(nav(c), payout, agent(c), await billTo(c, payout), errorText(result.error)),
        422,
      );
    }
    return c.redirect(`/earnings/${c.req.param('id')}?done=document`, 303);
  });

  // ---- Support ----------------------------------------------------------------------------------

  app.get('/support', async (c) => {
    const list = await core(c.env).myTickets(uid(c));
    return c.html(pages.supportList(nav(c), list.ok ? list.value : [], done(c)));
  });

  /** The answer-time line; empty before core has it, or if it fails. */
  const answerTime = async (c: AppContext) => {
    try {
      const result = await core(c.env).supportAnswerTime();
      return result.ok ? pages.answerTimeLine(result.value.p75, result.value.days) : '';
    } catch {
      return '';
    }
  };

  const newTicket = async (
    c: AppContext,
    values: Record<string, string>,
    error: string | null,
    status: 200 | 422 = 200,
  ) => c.html(pages.supportNew(nav(c), values, error, await answerTime(c)), status);

  app.get('/support/new', (c) =>
    // `about` is what the question is about (a payment, a vehicle): it starts the subject.
    newTicket(
      c,
      {
        category: c.req.query('category') ?? 'other',
        subject: (c.req.query('about') ?? '').trim().slice(0, 80),
      },
      null,
    ),
  );

  /** A support form: its text fields, and the files chosen in it (several under `files`). */
  const supportForm = async (c: AppContext) => {
    const form = await c.req.parseBody({ all: true });
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(form)) {
      const first: unknown = Array.isArray(value) ? value[0] : value;
      if (typeof first === 'string') values[key] = text(first);
    }
    const raw: unknown = form.files;
    const files: unknown[] = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
    return { values, files };
  };

  app.post('/support/new', async (c) => {
    const { values: v, files } = await supportForm(c);
    if (files.some((f) => f instanceof File && f.size > 0)) {
      const limited = await tooFast(c, 'upload');
      if (limited) return limited;
    }
    const stored = await storeAttachments(c.env.EVIDENCE, files, uid(c));
    if (!stored.ok) return newTicket(c, v, errorText(stored.error), 422);
    const result = await core(c.env).openTicket(uid(c), {
      subject: v.subject ?? '',
      category: v.category ?? '',
      message: v.message ?? '',
      ...(stored.value.length ? { attachments: stored.value } : {}),
    });
    if (!result.ok) {
      await dropAttachments(c.env.EVIDENCE, stored.value);
      return newTicket(c, v, errorText(result.error), 422);
    }
    return c.redirect(`/support/${result.value.id}?done=ticket_sent`, 303);
  });

  app.get('/support/:id/files/:file', async (c) => {
    const found = await core(c.env).ticketAttachment(
      uid(c),
      c.req.param('id'),
      c.req.param('file'),
    );
    if (!found.ok) return notFound(c);
    return (await attachmentResponse(c.env.EVIDENCE, found.value)) ?? notFound(c);
  });

  const showTicket = async (c: AppContext, error: string | null, status: 200 | 404 | 422 = 200) => {
    const found = await core(c.env).myTicket(uid(c), c.req.param('id') ?? '');
    if (!found.ok) return notFound(c);
    return c.html(pages.supportThread(nav(c), found.value, error, done(c)), status);
  };

  app.get('/support/:id', (c) => showTicket(c, null));

  app.post('/support/:id/reply', async (c) => {
    const { values: v, files } = await supportForm(c);
    const id = c.req.param('id');
    if (files.some((f) => f instanceof File && f.size > 0)) {
      const limited = await tooFast(c, 'upload');
      if (limited) return limited;
    }
    const stored = await storeAttachments(c.env.EVIDENCE, files, uid(c));
    if (!stored.ok) return showTicket(c, errorText(stored.error), 422);
    const result = await core(c.env).replyTicket(uid(c), id, v.message ?? '', stored.value);
    if (!result.ok) {
      await dropAttachments(c.env.EVIDENCE, stored.value);
      return result.error === 'not_found'
        ? notFound(c)
        : showTicket(c, errorText(result.error), 422);
    }
    return c.redirect(`/support/${id}?done=ticket_replied`, 303);
  });

  app.post('/support/:id/close', async (c) => {
    const id = c.req.param('id');
    const result = await core(c.env).closeTicket(uid(c), id);
    if (!result.ok) return notFound(c);
    return c.redirect(`/support?done=ticket_closed`, 303);
  });

  app.post('/support/:id/rate', async (c) => {
    const id = c.req.param('id');
    const form = await c.req.parseBody();
    try {
      const result = await core(c.env).rateTicket(uid(c), id, form.helped === '1');
      if (!result.ok) return notFound(c);
    } catch {
      // Before core can take a mark: the page simply stays as it was.
      return c.redirect(`/support/${id}`, 303);
    }
    return c.redirect(`/support/${id}?done=ticket_rated`, 303);
  });

  // Static files (styles, script, icon, manifest); anything else is not found.
  app.get('*', async (c) => {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    if (asset.status !== 404) return asset;
    return notFound(c);
  });

  return app;
}
