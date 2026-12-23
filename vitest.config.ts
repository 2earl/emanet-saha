import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/**
 * Tests run the Worker with stand-ins for its two neighbours:
 * - login: a token endpoint that checks PKCE, and validateToken. A code is
 *   "<uid>.<code_challenge>".
 * - emanet-core's FieldApi: an in-memory version of the contract in src/core.ts. Agents named
 *   "active-*" are active with a checked IBAN, "pending-*" wait for the identity check, others are
 *   new. One vehicle can be hunted in İzmir. testReset() puts it back; testCalls() lists calls.
 */

const LOGIN = `
import { WorkerEntrypoint } from 'cloudflare:workers';
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
const b64json = (obj) => b64(new TextEncoder().encode(JSON.stringify(obj)));
let kpPromise;
const getKeys = () => (kpPromise ??= crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']
));
async function signJwt(header, payload) {
  const { privateKey } = await getKeys();
  const body = b64json(header) + '.' + b64json(payload);
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(body)
  );
  return body + '.' + b64(sig);
}
// 2earl staff (login's StaffDirectory): any account whose ID names "staff" is an admin.
export class StaffDirectory extends WorkerEntrypoint {
  async roleOf(id) { return id.includes('staff') ? 'admin' : null; }
}
export default class extends WorkerEntrypoint {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/.well-known/jwks.json') {
      const { publicKey } = await getKeys();
      const jwk = await crypto.subtle.exportKey('jwk', publicKey);
      return Response.json({ keys: [{ ...jwk, kid: 'test-k1', use: 'sig', alg: 'ES256' }] });
    }
    if (url.pathname !== '/oauth/token') return new Response('no', { status: 404 });
    const form = await request.formData();
    const code = String(form.get('code'));
    const dot = code.lastIndexOf('.');
    const uid = code.slice(0, dot);
    const challenge = code.slice(dot + 1);
    const digest = await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(String(form.get('code_verifier'))));
    const ok = form.get('grant_type') === 'authorization_code'
      && form.get('resource') === 'https://saha.emanet.dev'
      && form.get('client_id') === 'https://saha.emanet.dev/oauth/client.json'
      && b64(digest) === challenge;
    if (!ok) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    const now = Math.floor(Date.now() / 1000);
    const id_token = await signJwt(
      { alg: 'ES256', typ: 'JWT', kid: 'test-k1' },
      { iss: 'https://login.2earl.com', aud: 'https://saha.emanet.dev/oauth/client.json', sub: 'pair-' + uid, sid: 'sid-' + uid, iat: now, exp: now + 300 },
    );
    return Response.json({ access_token: 'token-' + uid, token_type: 'Bearer', id_token });
  }
  // The account's language (login DESIGN §4.31), by account ID.
  async accountLocale(uid) {
    return (globalThis.locales ??= new Map()).get(uid) ?? null;
  }
  async setAccountLocale(uid, locale) {
    // Kept only for "lang-" accounts, so other tests' ?lang= choices don't follow them.
    if (uid.startsWith('lang-')) (globalThis.locales ??= new Map()).set(uid, locale);
    return true;
  }
  async validateToken(resource, token) {
    if (!token.startsWith('token-')) return null;
    return { audience: resource, scope: ['emanet:field'], props: { uid: token.slice(6), aal2At: null } };
  }
  async testLogoutToken({ sub, sid, aud }) {
    const now = Math.floor(Date.now() / 1000);
    return signJwt(
      { alg: 'ES256', typ: 'logout+jwt', kid: 'test-k1' },
      { iss: 'https://login.2earl.com', aud, sub, sid, iat: now, jti: crypto.randomUUID(), events: { 'http://schemas.openid.net/event/backchannel-logout': {} } },
    );
  }
}
`;

const CORE = `
import { WorkerEntrypoint } from 'cloudflare:workers';
const ok = (value) => ({ ok: true, value });
const fail = (error, detail) => (detail === undefined ? { ok: false, error } : { ok: false, error, detail });
const now = () => Math.floor(Date.now() / 1000);
const TERMS = '2026-11-27';
let s;
function seed() {
  s = {
    calls: [],
    agents: new Map(),
    vehicle: { vehicle_id: 'v-1', plate: '35KL789', make: 'Toyota', model: 'Corolla', year: 2021,
      colour: 'Beyaz', areas: [{ district: 'Karşıyaka', city: 'İzmir' }], earn_kurus: 600000 },
    claims: new Map(),
    hashes: new Set(),
    documents: new Map(),
    accepted: new Map(),
    requests: new Map(),
    erasure: new Map(),
    tickets: new Map(),
  };
}
seed();
const log = (method, args) => s.calls.push([method, ...args]);
function agentFor(id) {
  if (!s.agents.has(id)) {
    const status = id.startsWith('active-') ? 'active' : id.startsWith('pending-') ? 'kyc_pending' : id.startsWith('returned-') || id.startsWith('asked-') ? 'applied' : id.startsWith('erased-') ? 'banned' : id.startsWith('activeasked-') ? 'active' : null;
    if (status === null) return null;
    s.agents.set(id, { status, legal_name: 'Ayşe Yılmaz', city: 'İzmir', phone: '+905321234567',
      iban: 'TR330006100519786457841326', iban_verified: status === 'active', tax_profile: 'individual',
      vkn: null, terms_version: TERMS, current_terms: TERMS, submitted_at: now() - 60, strikes: 0, open_claims: 0,
      email: 'ayse@example.com', id_given: true, birth_year: 1990, address: 'Örnek Mah. Deneme Sk. No:1 İzmir',
      review_note: status === 'applied' ? 'The IBAN is not in your own name.' : null });
  }
  return s.agents.get(id);
}
/** Agents named "asked-*" (and "returned-*") were asked for an address, a bank proof, a residence record and a question. */
function requestsFor(id) {
  if (!s.requests.has(id)) {
    const ask = (rid, kind, subject, note, status = 'open') => ({ id: rid, kind, subject, note, status, answer: null,
      created_at: now() - 3600, due_at: now() + 14 * 86400, answered_at: null });
    s.requests.set(id, id.startsWith('asked-') || id.startsWith('activeasked-') ? [
      ask('r-address', 'info', 'address', 'Adresinizde daire numarası eksik.'),
      ask('r-question', 'info', 'other', 'Hangi ilçelerde çalışacaksınız?'),
      ask('r-bank', 'document', 'bank_proof', 'IBAN dekontu yükleyin.'),
      ask('r-residence', 'document', 'residence_record', 'Yerleşim yeri belgesi yükleyin.'),
      ask('r-old', 'info', 'phone', 'Telefon numaranızı doğrulayın.', 'accepted'),
    ] : id.startsWith('returned-reask') ? [
      ask('r-population', 'document', 'population_record', 'Nüfus kayıt örneği kabul edilmedi, yenisini yükleyin: Barkod yok'),
    ] : []);
  }
  return s.requests.get(id);
}
let preview = false;
export class FieldApi extends WorkerEntrypoint {
  async status() { return ok({ preview, testing: false }); }
  async testPreview(on) { preview = on; }
  async takesApplications(options) { return ok(!preview || options?.asStaff === true); }
  async register(id, options) {
    log('register', [id]);
    if (id.startsWith('deleted-')) return fail('account_deleted');
    if (preview && !agentFor(id) && options?.asStaff !== true) return fail('preview');
    if (!agentFor(id)) s.agents.set(id, { status: 'applied', legal_name: null, city: null, phone: null, iban: null,
      iban_verified: false, tax_profile: 'individual', vkn: null, terms_version: null, current_terms: TERMS,
      submitted_at: null, strikes: 0, open_claims: 0, email: null, id_given: false, birth_year: null });
    return ok(null);
  }
  async reregister(id, options) {
    log('reregister', [id]);
    if (id.startsWith('deleted-')) return fail('account_deleted');
    if (preview && options?.asStaff !== true) return fail('preview');
    const a = agentFor(id);
    if (!a || !(a.erased ?? id.startsWith('erased-'))) return fail('not_erased');
    if (id.startsWith('erased-banned')) return fail('agent_banned');
    s.agents.set(id, { status: 'applied', erased: false, legal_name: null, city: null, phone: null, iban: null,
      iban_verified: false, tax_profile: 'individual', vkn: null, terms_version: null, current_terms: TERMS,
      submitted_at: null, strikes: 0, open_claims: 0, email: null, id_given: false, birth_year: null });
    return ok(null);
  }
  async profile(id) {
    const a = agentFor(id);
    if (!a) return fail('not_found');
    const isErased = a.erased ?? id.startsWith('erased-');
    if (isErased) return ok({ ...a, status: 'banned', erased: true, can_reregister: !id.startsWith('erased-banned'), requests_open: 0 });
    return ok({ ...a, erased: false, can_reregister: false, requests_open: requestsFor(id).filter((r) => r.status === 'open').length });
  }
  async requests(id) { return ok(requestsFor(id)); }
  async journey(id) {
    const a = agentFor(id);
    if (!a) return fail('not_found');
    const at = now() + 86400;
    const phase = a.status === 'kyc_pending'
      ? (id.startsWith('pending-reply') ? 'reply_call' : id.startsWith('pending-make') ? 'make_call'
        : id.startsWith('pending-rebook') ? 'rebook_call' : 'review')
      : a.status === 'active' ? 'active'
      : !a.email ? 'email' : !a.legal_name ? 'details' : (s.documents.get(id) ?? []).length < 2 ? 'documents' : 'send';
    const keys = ['email', 'details', 'documents', 'send', 'review', 'call', 'activate'];
    const stepOf = { answer_requests: 'send', reply_call: 'call', make_call: 'call', rebook_call: 'call', book_call: 'call' };
    const here = phase === 'active' ? 7 : keys.indexOf(stepOf[phase] ?? phase);
    return ok({
      steps: keys.map((key, i) => ({ key, owner: i < 4 ? 'agent' : 'staff', state: i < here ? 'done' : i === here ? 'now' : 'todo' })),
      phase,
      turn: phase === 'active' ? null : ['email', 'details', 'documents', 'send', 'answer_requests', 'reply_call'].includes(phase) ? 'agent' : 'staff',
      call: { at: ['reply_call', 'make_call'].includes(phase) ? at : null, booked_at: null,
        reply: phase === 'make_call' ? 'confirmed' : phase === 'rebook_call' ? 'another_time' : null,
        reply_note: phase === 'rebook_call' ? 'Hafta içi akşam' : null, replied_at: null },
      call_result: null, requests_open: 0, requests_answered: 0,
    });
  }
  async answerCall(id, reply, note) {
    log('answerCall', [id, reply, note ?? null]);
    if (!id.startsWith('pending-reply') && !id.startsWith('pending-make')) return fail('no_call_booked');
    if (reply === 'another_time' && (!note || note.trim().length < 5)) return fail('invalid_call_note');
    return ok({ reply });
  }
  async answerRequest(id, requestId, answer) {
    log('answerRequest', [id, requestId, answer]);
    const r = requestsFor(id).find((x) => x.id === requestId);
    if (!r) return fail('not_found');
    if (r.kind !== 'info') return fail('document_needed');
    if (r.status !== 'open') return fail('request_not_open');
    if (r.subject === 'other' && !answer) return fail('answer_needed');
    r.status = 'answered'; r.answer = answer || null; r.answered_at = now();
    return ok(null);
  }
  async erasure(id) {
    return ok({ request: s.erasure.get(id) ?? null,
      blockers: { open_claims: id.startsWith('active-') ? 1 : 0, payouts_pending: id.startsWith('active-') ? 2 : 0, payouts_sent: 0 },
      answer_days: 30, archive_years: 10 });
  }
  async requestErasure(id, note) {
    log('requestErasure', [id, note]);
    if (s.erasure.get(id)?.status === 'open') return fail('already_requested');
    s.erasure.set(id, { id: 'pr-1', status: 'open', received_at: now(), due_at: now() + 30 * 86400, outcome: null, closed_at: null });
    return ok({ id: 'pr-1', due_at: now() + 30 * 86400 });
  }
  async withdrawErasure(id) {
    log('withdrawErasure', [id]);
    const r = s.erasure.get(id);
    if (!r || r.status !== 'open') return fail('not_found');
    r.status = 'withdrawn';
    return ok(null);
  }
  async testRefuseErasure(id) { const r = s.erasure.get(id); r.status = 'refused'; r.outcome = 'Bekleyen ödemeniz var.'; }
  async updateProfile(id, input) {
    log('updateProfile', [id, input]);
    const a = agentFor(id);
    if (!/^TR\\d{24}$/.test(input.iban.replace(/\\s/g, ''))) return fail('invalid_iban');
    if (a.status === 'active' && input.legalName !== a.legal_name) return fail('profile_locked');
    if (a.status === 'active' && (input.iban.replace(/\\s/g, '') !== a.iban || input.taxProfile !== a.tax_profile)) return fail('approval_needed');
    if (!a.id_given && !input.tckn) return fail('invalid_tckn');
    if (input.tckn === '10000000146') return fail('tckn_taken');
    if (input.tckn) { a.id_given = true; a.birth_year = input.birthYear; }
    Object.assign(a, { legal_name: input.legalName, city: input.city, phone: input.phone,
      iban: input.iban.replace(/\\s/g, ''), tax_profile: input.taxProfile, tax_regime: input.taxRegime ?? null, vkn: input.vkn ?? null,
      address: input.address ?? a.address ?? null });
    return ok(null);
  }
  async payoutChange(id) { return ok(s.payoutChanges?.get(id) ?? null); }
  async requestPayoutChange(id, input) {
    log('requestPayoutChange', [id, input]);
    const a = agentFor(id);
    if (a.status !== 'active') return fail('agent_not_active');
    const iban = input.iban.replace(/\\s/g, '');
    if (!/^TR\\d{24}$/.test(iban)) return fail('invalid_iban');
    if (input.taxProfile !== 'individual' && !input.vkn) return fail('invalid_vkn');
    const tax = input.taxProfile !== a.tax_profile;
    if (iban === a.iban && !tax) return fail('nothing_changed');
    const change = { id: 'pc-1', iban: iban === a.iban ? null : iban, tax_class: tax ? (input.taxProfile === 'company' ? 'company' : input.taxRegime) : null,
      vkn: tax ? (input.vkn ?? null) : null, status: 'pending', note: null, created_at: now(), decided_at: null };
    (s.payoutChanges ??= new Map()).set(id, change);
    return ok(change);
  }
  async withdrawPayoutChange(id) {
    const change = s.payoutChanges?.get(id);
    if (change?.status !== 'pending') return fail('payout_change_not_pending');
    change.status = 'withdrawn';
    return ok(null);
  }
  async testRefusePayoutChange(id, note) { Object.assign(s.payoutChanges.get(id), { status: 'rejected', note, decided_at: now() }); }
  async requestEmailCode(id, input) {
    log('requestEmailCode', [id, input]);
    if (!input.email.includes('@')) return fail('invalid_email');
    if (input.email === 'taken@example.com') return fail('email_taken');
    s.pending = { id, email: input.email.toLowerCase() };
    return ok({ email: s.pending.email });
  }
  async confirmEmailCode(id, code) {
    log('confirmEmailCode', [id, code]);
    if (!s.pending || s.pending.id !== id) return fail('code_expired');
    if (code !== '123456') return fail('wrong_code');
    agentFor(id).email = s.pending.email;
    return ok({ email: s.pending.email });
  }
  async reportError(event, detail) { log('reportError', [event, detail]); }
  async agreement(locale) {
    const part = (title) => ({ title, intro: 'Intro.', sections: [{ title: '1. Konu', paragraphs: ['Paragraf.'] }] });
    return ok({ version: TERMS, sha256: 'a'.repeat(64), agreement: part(locale === 'tr' ? 'Emanet Saha Görevlisi Sözleşmesi' : 'Emanet Field Agent Agreement'),
      notice: part('Aydınlatma'), consent: 'Açık rıza metni.' });
  }
  async acceptance(id) { return ok(s.accepted.get(id) ?? null); }
  async documents(id) { return ok(s.documents.get(id) ?? []); }
  async addDocument(id, input) {
    log('addDocument', [id, input.kind, input.barcode, input.request_id ?? null]);
    const barcoded = ['criminal_record', 'population_record', 'residence_record'].includes(input.kind);
    if (barcoded && !/^[A-Za-z0-9-]{6,40}$/.test(input.barcode)) return fail('invalid_barcode');
    if (input.request_id) {
      const r = requestsFor(id).find((x) => x.id === input.request_id && x.status === 'open' && x.subject === input.kind);
      if (!r) return fail('request_not_open');
      r.status = 'answered'; r.answered_at = now();
      return ok({ id: 'doc-' + input.kind });
    }
    const list = (s.documents.get(id) ?? []).filter((d) => d.kind !== input.kind);
    list.push({ id: 'doc-' + input.kind, kind: input.kind, barcode: input.barcode, uploaded_at: now(), status: 'uploaded', outcome: null, note: null });
    s.documents.set(id, list);
    return ok({ id: 'doc-' + input.kind });
  }
  async submit(id, terms, consents, locale) {
    log('submit', [id, terms, consents, locale]);
    const a = agentFor(id);
    if (!consents || !consents.agreement || !consents.notice || !consents.consent) return fail('consents_missing');
    if (terms !== TERMS) return fail('terms_changed');
    if (!a.legal_name) return fail('profile_incomplete');
    if (!a.address) return fail('profile_incomplete', 'address');
    if ((s.documents.get(id) ?? []).length < 2) return fail('documents_missing');
    if (requestsFor(id).some((r) => r.status === 'open')) return fail('requests_open');
    s.accepted.set(id, { version: TERMS, sha256: 'a'.repeat(64), locale, accepted_at: now(), current: true });
    if (!a.email) return fail('email_not_verified');
    a.status = 'kyc_pending';
    return ok(null);
  }
  async hunts(id, query) {
    log('hunts', [id, query]);
    const taken = [...s.claims.values()].some((c) => c.closed_at === null);
    return ok(!taken && (!query.city || query.city === 'İzmir') && (!query.district || query.district === 'Karşıyaka') ? [s.vehicle] : []);
  }
  async mailProblem(id) {
    return ok(id === 'active-bounced' ? { address: 'agent@bounce.example', code: 'E_RECIPIENT_SUPPRESSED', since: now() } : null);
  }
  async huntAreas(id) {
    log('huntAreas', [id]);
    const taken = [...s.claims.values()].some((c) => c.closed_at === null);
    return ok([
      ...(taken ? [] : [{ city: 'İzmir', district: 'Karşıyaka', vehicles: 1 }]),
      { city: 'İzmir', district: 'Bornova', vehicles: 2 },
      { city: 'Ankara', district: 'Çankaya', vehicles: 3 },
    ]);
  }
  async claim(id, vehicleId) {
    log('claim', [id, vehicleId]);
    if (vehicleId !== 'v-1') return fail('not_huntable');
    if ([...s.claims.values()].some((c) => c.closed_at === null)) return fail('already_claimed');
    const c = { id: 'cl-' + (s.claims.size + 1), vehicle_id: vehicleId, agent: id, state: 'searching',
      claimed_at: now(), expires_at: now() + 86400, closed_at: null, close_reason: null, evidence: [] };
    s.claims.set(c.id, c);
    return ok({ id: c.id, vehicle_id: c.vehicle_id, state: c.state, claimed_at: c.claimed_at, expires_at: c.expires_at });
  }
  async release(id, claimId) {
    log('release', [id, claimId]);
    const c = s.claims.get(claimId);
    if (!c || c.agent !== id || c.closed_at !== null) return fail('not_found');
    c.closed_at = now(); c.close_reason = 'released';
    return ok(null);
  }
  async claimDetails(id, claimId) {
    const c = s.claims.get(claimId);
    if (!c || c.agent !== id || c.closed_at !== null) return fail('not_found');
    return ok({ claim: { id: c.id, vehicle_id: c.vehicle_id, state: c.state, claimed_at: c.claimed_at, expires_at: c.expires_at },
      plate: '35KL789', make: 'Toyota', model: 'Corolla', year: 2021, colour: 'Beyaz',
      places: [{ kind: 'owner_home', address: 'Gizli Sk. No:7 D:3', district: 'Karşıyaka', city: 'İzmir',
        lat: 38.4602, lng: 27.1105, note: 'Mavi kapı', attributes: {} }], earn_kurus: 600000, sighting: c.sighting ?? null });
  }
  async sighting(id, claimId, sighting) {
    log('sighting', [id, claimId, sighting]);
    const c = s.claims.get(claimId);
    if (!c || c.agent !== id || c.closed_at !== null) return fail('not_found');
    if (sighting.taken_at > now() + 600) return fail('invalid_time');
    if (sighting.photo_sha256 && (c.photos ?? []).some((p) => p.sha256 === sighting.photo_sha256)) {
      return ok({ id: c.id, vehicle_id: c.vehicle_id, state: c.state, claimed_at: c.claimed_at, expires_at: c.expires_at, repeated: true });
    }
    c.state = 'reporting';
    c.sighting = { lat: sighting.lat, lng: sighting.lng, accuracy_m: sighting.accuracy_m ?? null, taken_at: sighting.taken_at };
    return ok({ id: c.id, vehicle_id: c.vehicle_id, state: c.state, claimed_at: c.claimed_at, expires_at: c.expires_at });
  }
  async evidence(id, claimId, e) {
    log('evidence', [id, claimId, e]);
    const c = s.claims.get(claimId);
    if (!c || c.agent !== id || c.closed_at !== null) return fail('not_found');
    if (c.state !== 'reporting') return fail('no_sighting');
    if (s.refuseNext) { s.refuseNext = false; return fail('duplicate_photo'); }
    if (s.hashes.has(e.sha256)) {
      const held = (c.photos ?? []).find((p) => p.sha256 === e.sha256 && p.kind === e.kind);
      return held ? ok({ id: held.id, repeated: true }) : fail('duplicate_photo');
    }
    s.hashes.add(e.sha256);
    c.photos = [...(c.photos ?? []), { sha256: e.sha256, kind: e.kind, id: 'e-' + s.hashes.size }];
    c.evidence.push(e.kind);
    return ok({ id: 'e-' + s.hashes.size });
  }
  async myClaims(id) {
    return ok([...s.claims.values()].filter((c) => c.agent === id).map((c) => ({
      id: c.id, plate: '35KL789', make: 'Toyota', model: 'Corolla', state: c.state, claimed_at: c.claimed_at,
      expires_at: c.expires_at, closed_at: c.closed_at, close_reason: c.close_reason, close_note: c.close_note ?? null, evidence: [...c.evidence],
      under_review: c.evidence.includes('yediemin_receipt'), payout_status: null })));
  }
  async earnings(id) {
    return ok({ payouts: [{ id: 'po-1', plate: '06AB123', gross_kurus: 500000, withholding_kurus: 0,
      net_kurus: 500000, status: 'sent', created_at: now() - 86400, updated_at: now() - 3600 },
      { id: 'po-gp', plate: '06AB125', gross_kurus: 500000, withholding_kurus: 100000, withholding_basis: 'GVK 94/2-b',
        net_kurus: 400000, status: 'sent', document_kind: 'gider_pusulasi', document_no: 'GP-2026-000004', bank_ref: 'EFT-2026-000777', created_at: now() - 86400, updated_at: now() - 3600 },
      { id: 'po-2', plate: '06AB124', gross_kurus: 500000, kdv_kurus: 100000, withholding_kurus: 100000, withholding_basis: 'GVK 94/2-b',
        net_kurus: 500000, status: 'ready', document_kind: 'e_smm', document_no: s.docs?.get('po-2') ?? null, created_at: now() - 86400, updated_at: now() - 3600 }],
      pending_kurus: 500000, paid_kurus: 500000,
      years: [{ year: '2026', payouts: 3, gross_kurus: 1500000, kdv_kurus: 100000, withholding_kurus: 200000, net_kurus: 1400000, unregistered_gross_kurus: 6000000 }],
      unregistered_limit_kurus: 5000000 });
  }
  async payoutDocument(id, payoutId) {
    const bill_to = { name: '2earl Teknoloji A.Ş.', address: 'Örnek Cad. No:2 İstanbul', taxOffice: 'Kadıköy', vkn: '1111111111' };
    const base = { gross_kurus: 500000, kdv_kurus: 0, withholding_bp: 2000, withholding_basis: 'GVK 94/2-b', withholding_kurus: 100000,
      net_kurus: 400000, status: 'sent', delivered_at: now() - 86400, paid_at: now(), plate: '06AB125',
      agent: { id, name: 'Ali Veli', address: 'Örnek Mah. No:1', vkn: null }, bill_to };
    if (payoutId === 'po-gp') return ok({ ...base, id: payoutId, document_kind: 'gider_pusulasi', document_no: 'GP-2026-000004', document_at: now() });
    if (payoutId !== 'po-2') return fail('not_found');
    return ok({ ...base, id: payoutId, document_kind: 'e_smm', document_no: null, document_at: null });
  }
  async recordPayoutDocument(id, payoutId, input) {
    log('recordPayoutDocument', [id, payoutId, input]);
    if (payoutId !== 'po-2') return fail('not_found');
    if (!/^[A-Z0-9]{3}20\\d{11}$/.test(String(input.number).toUpperCase())) return fail('invalid_document_number');
    s.docs = s.docs ?? new Map(); s.docs.set('po-2', String(input.number).toUpperCase());
    return ok({ document_no: String(input.number).toUpperCase(), document_at: now() });
  }
  async openTicket(id, input) {
    log('openTicket', [id, input]);
    if (input.subject.length < 3) return fail('invalid_subject');
    if (input.message.length < 3) return fail('invalid_message');
    if (!['payment', 'delivery', 'account', 'technical', 'other'].includes(input.category)) return fail('invalid_category');
    if ((input.attachments ?? []).length > 3) return fail('too_many_files');
    const tid = 'tk-' + String(s.tickets.size + 1);
    const files = (input.attachments ?? []).map((f, i) => ({ id: tid + '-f' + String(i + 1), ...f }));
    s.tickets.set(tid, { owner: id, files, ticket: { id: tid, subject: input.subject, category: input.category, status: 'open', rating: null,
      created_at: now(), updated_at: now(), closed_at: null },
      messages: [{ id: 'm1', author_kind: 'requester', body: input.message, created_at: now(),
        attachments: files.map(({ id: fid, name, content_type, size }) => ({ id: fid, name, content_type, size })) }] });
    return ok({ id: tid });
  }
  async supportAnswerTime() { return ok({ p75: 5 * 3600 + 60, days: 30 }); }
  async myTickets(id) { return ok([...s.tickets.values()].filter((t) => t.owner === id).map((t) => t.ticket)); }
  async myTicket(id, tid) {
    const t = s.tickets.get(tid);
    return t && t.owner === id ? ok({ ticket: t.ticket, messages: t.messages }) : fail('not_found');
  }
  async ticketAttachment(id, tid, fid) {
    const t = s.tickets.get(tid);
    if (!t || t.owner !== id) return fail('not_found');
    const f = (t.files ?? []).find((x) => x.id === fid);
    return f ? ok({ file_ref: f.file_ref, name: f.name, content_type: f.content_type }) : fail('not_found');
  }
  async replyTicket(id, tid, body) {
    const t = s.tickets.get(tid);
    if (!t || t.owner !== id) return fail('not_found');
    if (body.length < 2) return fail('invalid_message');
    t.messages.push({ id: 'm' + String(t.messages.length + 1), author_kind: 'requester', body, created_at: now() });
    t.ticket.status = 'open';
    return ok(null);
  }
  async rateTicket(id, tid, helped) {
    const t = s.tickets.get(tid);
    if (!t || t.owner !== id) return fail('not_found');
    t.ticket.rating = helped ? 'helped' : 'not_helped';
    return ok(null);
  }
  async closeTicket(id, tid) {
    const t = s.tickets.get(tid);
    if (!t || t.owner !== id) return fail('not_found');
    t.ticket.status = 'closed';
    return ok(null);
  }
  async testStaffReply(tid, body) {
    const t = s.tickets.get(tid);
    t.messages.push({ id: 'm' + String(t.messages.length + 1), author_kind: 'staff', body, created_at: now() });
    t.ticket.status = 'answered';
  }
  async testCalls() { return s.calls; }
  async testReset() { seed(); preview = false; }
  async testRefuseNextPhoto() { s.refuseNext = true; }
  async testReject(claimId, note) { const c = s.claims.get(claimId); c.closed_at = now(); c.close_reason = 'rejected'; c.close_note = note; }
}
export default { fetch() { return new Response(null, { status: 404 }); } };
`;

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            SESSION_PEPPER: 'test-session-pepper',
          },
          workers: [
            { name: 'login', modules: true, compatibilityDate: '2026-11-01', script: LOGIN },
            { name: 'emanet-core', modules: true, compatibilityDate: '2026-11-01', script: CORE },
          ],
        },
      }),
    ],
    test: { setupFiles: ['./test/apply-migrations.ts'] },
  };
});
