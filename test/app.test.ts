import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, callsOf, coreHooks, post, request, signIn, upload } from './helpers';
import { forgetPreview } from '../src/preview';
import { jpegWithExif } from './jpeg';

beforeEach(async () => {
  await coreHooks().testReset();
});

const photo = (salt = 1, gps = false) => ({
  bytes: jpegWithExif({
    taken: new Date(Date.now() + 3 * 3600 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ')
      .replace(/-/g, ':'),
    salt,
    ...(gps ? { lat: [38, 27, 36, 'N'] as const, lng: [27, 8, 24, 'E'] as const } : {}),
  }),
  type: 'image/jpeg',
});

async function claimed(cookie: string): Promise<string> {
  const response = await post('/hunts/v-1/claim', cookie);
  expect(response.status).toBe(303);
  return (response.headers.get('Location') ?? '').replace('/claims/', '');
}

describe('preview', () => {
  it('says so on every page and starts no new application', async () => {
    await coreHooks().testPreview(true);
    forgetPreview();
    try {
      expect(await (await request('/')).text()).toContain('class="preview-note"');
      const cookie = await signIn('new-preview-person');
      const closed = await request('/apply', { headers: { Cookie: cookie } });
      expect(closed.status).toBe(403);
      const text = await closed.text();
      expect(text).toContain('Not taking applications yet');
      expect(text).not.toContain('name="email"');
      const tr = await (await request('/?lang=tr')).text();
      expect(tr).toContain('Ön izleme');
    } finally {
      await coreHooks().testPreview(false);
      forgetPreview();
    }
    expect(await (await request('/')).text()).not.toContain('class="preview-note"');
  });

  it('lets an erased agent register again only once it opens, and 2earl staff at any time', async () => {
    await coreHooks().testPreview(true);
    forgetPreview();
    try {
      // An ordinary erased agent: told when it opens, never shown a button that can only refuse.
      const erased = await signIn('erased-preview-1');
      const page = await (await request('/apply', { headers: { Cookie: erased } })).text();
      expect(page).toContain('Your data was erased');
      expect(page).toContain('once Emanet starts serving');
      expect(page).not.toContain('action="/reregister"');
      expect((await post('/reregister', erased, {})).status).toBe(403);

      // 2earl staff testing with their own account: the button, and it works.
      const staff = await signIn('erased-staff-1');
      const staffPage = await (await request('/apply', { headers: { Cookie: staff } })).text();
      expect(staffPage).toContain('action="/reregister"');
      const again = await post('/reregister', staff, {});
      expect(again.headers.get('Location')).toBe('/apply?done=reregistered');

      // A new staff account starts an application in a preview too.
      const fresh = await signIn('new-staff-1');
      expect((await request('/apply', { headers: { Cookie: fresh } })).status).toBe(200);
    } finally {
      await coreHooks().testPreview(false);
      forgetPreview();
    }
  });
});

describe('signed out', () => {
  it('offers one way to sign in on the start page, and the rail’s elsewhere', async () => {
    const home = await (await request('/')).text();
    expect(home.match(/href="\/signin"/g)).toHaveLength(1);
    expect(home).toContain('class="shell');
    expect(home).toMatch(/<body class="shell[^"]* bare"/);
    const missing = await (await request('/no-such-page')).text();
    expect(missing.match(/href="\/signin"/g) ?? []).toHaveLength(
      missing.includes('class="account"') ? 1 : 0,
    );
  });
});

describe('public pages', () => {
  it('serves the start page, the rules, the manifest and the client metadata', async () => {
    const home = await request('/');
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('href="/signin"><span>Sign in</span>');
    expect(home.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    // A chosen photo's preview is drawn on a canvas: no blob: or data: images.
    expect(home.headers.get('Content-Security-Policy')).toContain("img-src 'self';");
    expect(await (await request('/terms')).text()).toContain('TCK 123/A');
    expect((await request('/manifest.webmanifest')).status).toBe(200);
    const client = await (await request('/oauth/client.json')).json<Record<string, unknown>>();
    expect(client).toMatchObject({ client_name: 'Emanet Saha', scope: 'emanet:field' });
  });

  it('closes every path that isn’t public, even one nobody added yet', async () => {
    for (const path of ['/not-a-page-yet', '/hunts', '/support/new', '/earnings.csv']) {
      const response = await request(path);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toMatch(/^\/signin\?return=/);
    }
    for (const path of ['/terms', '/agreement', '/app.css', '/manifest.webmanifest']) {
      expect((await request(path)).status).toBe(200);
    }
  });

  it('ends the session of an account login deleted, without creating anything', async () => {
    const cookie = await signIn('deleted-1');
    const response = await request('/status', { headers: { Cookie: cookie } });
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('was deleted');
    expect(response.headers.get('Set-Cookie') ?? '').toContain('Max-Age=0');
    const again = await request('/status', { headers: { Cookie: cookie } });
    expect(again.status).toBe(302);
  });

  it('signs in without asking for a second factor', async () => {
    const start = await request('/signin');
    const location = new URL(start.headers.get('Location') ?? '');
    expect(location.searchParams.get('acr_values')).toBeNull();
    expect(location.searchParams.get('resource')).toBe(ORIGIN);
  });
});

describe('joining', () => {
  it('shows an application sent back what to correct, and a waiting one where it stands', async () => {
    const returned = await signIn('returned-1');
    const page = await (await request('/apply', { headers: { Cookie: returned } })).text();
    expect(page).toContain('We need one thing corrected');
    expect(page).toContain('The IBAN is not in your own name.');
    const pending = await signIn('pending-7');
    const home = await request('/', { headers: { Cookie: pending } });
    const waiting =
      home.status === 200
        ? await home.text()
        : await (
            await request(home.headers.get('Location') ?? '/', { headers: { Cookie: pending } })
          ).text();
    expect(waiting).toContain('class="journey"');
    expect(waiting).toContain('We are verifying your documents at e-Devlet.');
    expect(waiting).toMatch(
      /<li class="now" aria-current="step">\s*<div class="journey-head"><h3>We check your documents/,
    );
  });

  it('registers a new agent, saves the profile and sends the application', async () => {
    const cookie = await signIn('new-1');
    const home = await request('/', { headers: { Cookie: cookie } });
    expect(home.headers.get('Location')).toBe('/apply');
    expect(await callsOf('register')).toEqual([['new-1']]);
    // Not active: no vehicles.
    expect((await request('/hunts', { headers: { Cookie: cookie } })).headers.get('Location')).toBe(
      '/apply',
    );
    const page = await (await request('/apply', { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Confirm your email address and save your details first.');
    // Step 1: the email address, proved with a code.
    expect((await post('/apply/email', cookie, { email: 'nope' })).status).toBe(422);
    const taken = await post('/apply/email', cookie, { email: 'taken@example.com' });
    expect(await taken.text()).toContain('belongs to another agent');
    const asked = await post('/apply/email', cookie, { email: 'Ayse@Example.com' });
    expect(asked.headers.get('Location')).toBe(
      '/apply?done=code_sent&code=1&email=ayse%40example.com#email',
    );
    expect((await callsOf('requestEmailCode')).at(-1)).toEqual([
      'new-1',
      { email: 'Ayse@Example.com', locale: 'en' },
    ]);
    const codePage = await (
      await request(asked.headers.get('Location') ?? '', { headers: { Cookie: cookie } })
    ).text();
    expect(codePage).toContain('autocomplete="one-time-code"');
    const wrong = await post('/apply/email/confirm', cookie, {
      code: '000000',
      email: 'ayse@example.com',
    });
    expect(wrong.status).toBe(422);
    expect(await wrong.text()).toContain('isn’t the code we sent');
    const confirmed = await post('/apply/email/confirm', cookie, { code: '123456' });
    expect(confirmed.headers.get('Location')).toBe('/apply?done=email_confirmed#about');
    // The city is one of the 81 provinces, chosen from a list.
    expect(codePage).toContain('<select name="city" required');
    expect(codePage).toContain('<option>Şanlıurfa</option>');
    // Step 2: details, with the ID number.
    const details = {
      legal_name: 'Ayşe Yılmaz',
      city: 'İzmir',
      phone: '05321234567',
      iban: 'TR33 0006 1005 1978 6457 8413 26',
      tax_profile: 'individual',
      birth_year: '1990',
      address: 'Örnek Mah. Deneme Sk. No:1 D:2 Karşıyaka İzmir',
    };
    const bad = await post('/apply/profile', cookie, {
      ...details,
      iban: 'TR12',
      tckn: '10000000078',
    });
    expect(bad.status).toBe(422);
    const badPage = await bad.text();
    expect(badPage).toContain('IBAN isn’t valid');
    // The message is in the step it is about, and the wrong field is marked.
    expect(badPage).toMatch(
      /id="about">[\s\S]*IBAN isn’t valid[\s\S]*name="iban" aria-invalid="true" autofocus/,
    );
    expect(badPage).toContain('action="/apply/profile#about"');
    expect(badPage).toContain('class="progress"');
    const noId = await post('/apply/profile', cookie, details);
    expect(await noId.text()).toContain('T.C. kimlik no');
    const second = await post('/apply/profile', cookie, { ...details, tckn: '10000000146' });
    expect(await second.text()).toContain('One person, one account');
    const saved = await post('/apply/profile', cookie, { ...details, tckn: '10000000078' });
    expect(saved.headers.get('Location')).toBe('/apply?done=saved#documents');
    expect((await callsOf('updateProfile')).at(-1)?.[1]).toMatchObject({
      tckn: '10000000078',
      birthYear: 1990,
    });
    // The number is never shown again.
    const after = await (await request('/apply', { headers: { Cookie: cookie } })).text();
    expect(after).not.toContain('10000000078');
    expect(after).toContain('On record');
    // Step 3: the two e-Devlet documents, each with its barcode number.
    expect(after).toContain('Upload both documents first.');
    const pdf = {
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]),
      type: 'application/pdf',
      name: 'a.pdf',
    };
    const junk = { bytes: new Uint8Array([1, 2, 3, 4]), type: 'application/pdf', name: 'a.pdf' };
    const send = (kind: string, file: typeof pdf, barcode: string) =>
      upload('/apply/documents', cookie, { kind, barcode }, { file });
    expect((await send('criminal_record', junk, 'ABC-123456')).status).toBe(422);
    expect((await send('passport', pdf, 'ABC-123456')).status).toBe(422);
    expect((await send('criminal_record', pdf, '!')).status).toBe(422);
    expect((await send('criminal_record', pdf, 'ABC-123456')).headers.get('Location')).toBe(
      '/apply?done=document#documents',
    );
    expect((await send('population_record', pdf, 'NVI-987654')).status).toBe(303);
    expect((await callsOf('addDocument')).at(-1)).toEqual([
      'new-1',
      'population_record',
      'NVI-987654',
      null,
    ]);
    const ready = await (await request('/apply', { headers: { Cookie: cookie } })).text();
    expect(ready).toContain('Uploaded, waiting to be checked');
    expect(ready).toContain('name="consent"');
    // Step 5: three separate acceptances, or nothing.
    expect((await post('/apply/submit', cookie, { terms: '2026-11-27' })).status).toBe(422);
    const partly = await post('/apply/submit', cookie, {
      terms: '2026-11-27',
      accept: '1',
      notice: '1',
    });
    expect(partly.status).toBe(422);
    expect(await partly.text()).toContain('Tick all three boxes');
    const sent = await post('/apply/submit', cookie, {
      terms: '2026-11-27',
      accept: '1',
      notice: '1',
      consent: '1',
    });
    expect(sent.headers.get('Location')).toBe('/status?done=submitted');
    expect((await callsOf('submit')).at(-1)).toEqual([
      'new-1',
      '2026-11-27',
      { agreement: true, notice: true, consent: true },
      'en',
    ]);
    // What was accepted can be read again, with when.
    const agreement = await (await request('/agreement', { headers: { Cookie: cookie } })).text();
    expect(agreement).toContain('Emanet Field Agent Agreement');
    expect(agreement).toContain('You accepted this version on');
    expect((await request('/agreement')).status).toBe(200);
    const status = await (await request('/status', { headers: { Cookie: cookie } })).text();
    expect(status).toContain('Your application');
    expect(status).toContain('05321234567');
  });
});

describe('home', () => {
  it('opens on the agent’s day: numbers, work now, vehicles near them, account and payments', async () => {
    const cookie = await signIn('active-1');
    expect((await request('/', { headers: { Cookie: cookie } })).headers.get('Location')).toBe(
      '/home',
    );
    const empty = await (await request('/home', { headers: { Cookie: cookie } })).text();
    expect(empty).toContain('Hello,');
    expect(empty).toContain('Looking for');
    expect(empty).toContain('You aren’t looking for a vehicle now.');
    expect(empty).toContain('Vehicles in İzmir');
    expect(empty).toContain('Your account');
    // The sections: a rail on a laptop, tabs on a phone, both with Home.
    expect(empty).toContain('class="tabbar"');
    expect(empty).toMatch(/href="\/home" aria-current="page"/);
    // A new agent sees how a find goes, until they put it away or take a first vehicle.
    expect(empty).toContain('Your first vehicle, step by step');
    const away = await post('/home/first-day', cookie);
    expect(away.headers.get('Set-Cookie')).toContain('saha_first_day=seen');
    const seen = await (
      await request('/home', { headers: { Cookie: `${cookie}; saha_first_day=seen` } })
    ).text();
    expect(seen).not.toContain('Your first vehicle, step by step');
    await claimed(cookie);
    const busy = await (await request('/home', { headers: { Cookie: cookie } })).text();
    expect(busy).toContain('Your work now');
    expect(busy).toContain('35 KL 789');
    expect(busy).toContain('Nearest deadline');
    expect(busy).not.toContain('Your first vehicle, step by step');
    // Applicants have no Home yet.
    const applicant = await signIn('new-1');
    expect(
      (await request('/home', { headers: { Cookie: applicant } })).headers.get('Location'),
    ).toBe('/apply');
  });
});

describe('finding a vehicle', () => {
  it('lists vehicles in the agent’s city and claims one', async () => {
    const cookie = await signIn('active-1');
    const list = await (await request('/hunts', { headers: { Cookie: cookie } })).text();
    expect(list).toContain('35 KL 789');
    expect(list).toContain('Karşıyaka, İzmir');
    expect(list).not.toContain('Gizli Sk.');
    expect(await callsOf('hunts')).toEqual([['active-1', { city: 'İzmir' }]]);
    // Only cities with vehicles are offered, with how many; the city's districts narrow the list.
    expect(list).toContain('<option value="İzmir" selected>İzmir (3)</option>');
    // A searchable list, and "Near me" for the script to show where the browser has location.
    expect(list).toContain('<select name="city" data-submit data-combo>');
    expect(list).toContain('data-near hidden');
    expect(list).toContain('Ankara (3)');
    expect(list).toContain('href="/hunts?city=%C4%B0zmir&amp;district=Bornova"');
    const bornova = await (
      await request('/hunts?city=%C4%B0zmir&district=Bornova', { headers: { Cookie: cookie } })
    ).text();
    expect(bornova).not.toContain('35 KL 789');
    expect(bornova).toContain('Nothing left to look for in Bornova.');
    expect(bornova).toContain('aria-current="true"><span translate="no">Bornova</span>');
    const sivas = await (
      await request('/hunts?city=Sivas', { headers: { Cookie: cookie } })
    ).text();
    expect(sivas).toContain('<option value="Sivas" selected>Sivas (0)</option>');
    expect(sivas).toContain('Nothing to look for in Sivas right now.');
    expect(sivas).toContain('href="/hunts?city=Ankara"');
    const id = await claimed(cookie);
    const page = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Gizli Sk. No:7 D:3');
    expect(page).toContain('class="watermark"');
    expect(page).toContain('active-1');
    // Someone else can't take it now.
    const other = await signIn('active-2');
    const taken = await post('/hunts/v-1/claim', other);
    expect(taken.status).toBe(409);
    expect(await taken.text()).toContain('Another agent took this vehicle');
    // Nor see its places.
    expect((await request(`/claims/${id}`, { headers: { Cookie: other } })).status).toBe(404);
  });

  it('reports a sighting with the browser’s location, then shows how to call 112', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const found = await request(`/claims/${id}/found`, { headers: { Cookie: cookie } });
    const form = await found.text();
    expect(form).toContain('<script src="/app.js" defer></script>');
    // The 2earl file picker: one button for the camera, the photo's size checked on the phone,
    // the submit shown once there is a photo.
    expect(form).toContain('data-picker="photo" data-max-bytes="15728640"');
    expect(form).toContain(
      'capture="environment" required aria-labelledby="pick-sighting pick-sighting-pick"',
    );
    expect(form).toContain('<button type="submit" data-picker-submit>');
    const response = await upload(
      `/claims/${id}/found`,
      cookie,
      { lat: '38.461234', lng: '27.140001', accuracy: '9', taken_at: String(Date.now()) },
      { photo: photo(1) },
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(`/claims/${id}/call`);
    const [sighting] = await callsOf('sighting');
    expect(sighting?.[2]).toMatchObject({ lat: 38.461234, lng: 27.140001, accuracy_m: 9 });
    const [evidence] = await callsOf('evidence');
    const record = evidence?.[2] as {
      kind: string;
      file_ref: string;
      sha256: string;
      exif_time: number;
    };
    expect(record.kind).toBe('scene');
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(typeof record.exif_time).toBe('number');
    const stored = await env.EVIDENCE.get(record.file_ref);
    expect(stored?.httpMetadata?.contentType).toBe('image/jpeg');
    const call = await (
      await request(`/claims/${id}/call`, { headers: { Cookie: cookie } })
    ).text();
    expect(call).toContain('href="tel:112"');
  });

  it('tells an agent when our emails to them don’t arrive', async () => {
    const bounced = await signIn('active-bounced');
    const home = await (await request('/home', { headers: { Cookie: bounced } })).text();
    expect(home).toContain('agent@bounce.example');
    expect(home).toContain('href="/support/new"');
    const fine = await signIn('active-1');
    expect(await (await request('/home', { headers: { Cookie: fine } })).text()).not.toContain(
      'don’t arrive',
    );
  });

  it('takes a sighting or a report sent again (the phone lost the answer) as already done', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const fields = { lat: '38.46', lng: '27.14', taken_at: String(Date.now()) };
    for (let i = 0; i < 2; i++) {
      const sent = await upload(`/claims/${id}/found`, cookie, fields, { photo: photo(7) });
      expect(sent.headers.get('Location')).toBe(`/claims/${id}/call`);
    }
    // One photo stored; the second sighting was recognised by its photo.
    expect(await callsOf('evidence')).toHaveLength(1);
    const resent = (await callsOf('sighting'))[1]?.[2] as { photo_sha256?: string } | undefined;
    expect(resent?.photo_sha256).toMatch(/^[0-9a-f]{64}$/);
    const report = async () =>
      upload(`/claims/${id}/evidence`, cookie, { kind: 'police_report' }, { photo: photo(8) });
    expect((await report()).headers.get('Location')).toBe(`/claims/${id}?done=uploaded`);
    expect((await report()).headers.get('Location')).toBe(`/claims/${id}?done=already`);
    // The copy made for the repeat is removed: one file per photo in R2.
    const files = (
      await env.EVIDENCE.list({ prefix: `claims/${id}/`, include: ['customMetadata'] })
    ).objects;
    expect(files.filter((f) => f.customMetadata?.kind === 'police_report')).toHaveLength(1);
  });

  it('falls back to the photo’s GPS, and needs one of the two', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const none = await upload(`/claims/${id}/found`, cookie, {}, { photo: photo(2) });
    expect(none.status).toBe(422);
    expect(await none.text()).toContain('Your location is needed');
    const withGps = await upload(`/claims/${id}/found`, cookie, {}, { photo: photo(3, true) });
    expect(withGps.status).toBe(303);
    expect((await callsOf('sighting'))[0]?.[2]).toMatchObject({ lat: 38.46, lng: 27.14 });
  });

  it('takes the reports after the police, refuses a reused photo, and removes its copy', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    await upload(`/claims/${id}/found`, cookie, { lat: '38.4', lng: '27.1' }, { photo: photo(4) });
    const page = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Tow truck report');
    const tow = await upload(
      `/claims/${id}/evidence`,
      cookie,
      { kind: 'tow_report' },
      { photo: photo(5) },
    );
    expect(tow.headers.get('Location')).toBe(`/claims/${id}?done=uploaded`);
    const before = (await env.EVIDENCE.list({ prefix: `claims/${id}/` })).objects.length;
    const again = await upload(
      `/claims/${id}/evidence`,
      cookie,
      { kind: 'police_report' },
      { photo: photo(5) },
    );
    expect(again.status).toBe(409);
    expect(await again.text()).toContain('This photo was used before');
    // The refused copy is gone again.
    expect((await env.EVIDENCE.list({ prefix: `claims/${id}/` })).objects).toHaveLength(before);
    const receipt = await upload(
      `/claims/${id}/evidence`,
      cookie,
      { kind: 'yediemin_receipt' },
      { photo: photo(6) },
    );
    expect(receipt.status).toBe(303);
    const after = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(after).toContain('Emanet is checking your documents');
    // Not a photo, and not a kind an agent uploads here.
    const text = await upload(
      `/claims/${id}/evidence`,
      cookie,
      { kind: 'tow_report' },
      {
        photo: { bytes: new TextEncoder().encode('hi'), type: 'text/plain' },
      },
    );
    expect(await text.text()).toContain('Upload a photo');
    expect(
      (await upload(`/claims/${id}/evidence`, cookie, { kind: 'scene' }, { photo: photo(7) }))
        .status,
    ).toBe(422);
  });

  it('asks for one document at a time, the receipt last', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    await upload(`/claims/${id}/found`, cookie, { lat: '38.4', lng: '27.1' }, { photo: photo(40) });
    const now = async () => {
      const page = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
      return [...page.matchAll(/<li class="task now"[\s\S]*?name="kind" value="(\w+)"/g)].map(
        (m) => m[1],
      );
    };
    for (const [salt, kind] of ['tow_report', 'yediemin_vehicle', 'yediemin_receipt'].entries()) {
      expect(await now()).toEqual([kind]);
      await upload(`/claims/${id}/evidence`, cookie, { kind }, { photo: photo(41 + salt) });
    }
    expect(await now()).toEqual([]);
    // With staff now: it can't be reported again or given up.
    const again = await request(`/claims/${id}/found?again=1`, { headers: { Cookie: cookie } });
    expect(again.headers.get('Location')).toBe(`/claims/${id}`);
    expect((await post(`/claims/${id}/release`, cookie)).headers.get('Location')).toBe(
      `/claims/${id}`,
    );
    expect(await callsOf('release')).toEqual([]);
  });

  it('lets a vehicle that left be reported again or given up', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const at = { lat: '38.4602', lng: '27.1106' };
    await upload(`/claims/${id}/found`, cookie, at, { photo: photo(50) });
    const call = await (
      await request(`/claims/${id}/call`, { headers: { Cookie: cookie } })
    ).text();
    // The known address the agent stands beside, to say to the police.
    expect(call).toMatch(/data-where>[\s\S]*Gizli Sk\. No:7 D:3, Karşıyaka/);
    const gone = await request(`/claims/${id}?gone=1`, { headers: { Cookie: cookie } });
    expect(await gone.text()).toContain('id="gone" open');
    const plain = await request(`/claims/${id}/found`, { headers: { Cookie: cookie } });
    expect(plain.status).toBe(302);
    const again = await request(`/claims/${id}/found?again=1`, { headers: { Cookie: cookie } });
    expect(again.status).toBe(200);
    await upload(`/claims/${id}/found`, cookie, { lat: '38.5', lng: '27.2' }, { photo: photo(51) });
    expect(await callsOf('sighting')).toHaveLength(2);
    const far = await (await request(`/claims/${id}/call`, { headers: { Cookie: cookie } })).text();
    expect(far).not.toContain('Gizli Sk.');
    expect((await post(`/claims/${id}/release`, cookie)).headers.get('Location')).toBe(
      '/claims?done=released',
    );
    // An ended claim's page leads to My work, which says how it ended.
    const ended = await request(`/claims/${id}`, { headers: { Cookie: cookie } });
    expect(ended.headers.get('Location')).toBe('/claims');
  });

  it('asks again for the scene photo when the sighting’s own wasn’t stored', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    await coreHooks().testRefuseNextPhoto();
    const refused = await upload(
      `/claims/${id}/found`,
      cookie,
      { lat: '38.4', lng: '27.1' },
      { photo: photo(20) },
    );
    expect(refused.status).toBe(422);
    // The sighting stands, so the claim is reporting, without a scene photo.
    const page = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(page).toContain('The photo of the vehicle where you found it is missing');
    expect(page).toContain('name="kind" value="scene"');
    const scene = await upload(
      `/claims/${id}/evidence`,
      cookie,
      { kind: 'scene' },
      { photo: photo(21) },
    );
    expect(scene.headers.get('Location')).toBe(`/claims/${id}?done=uploaded`);
    const after = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(after).not.toContain('is missing');
    // Once it is there, a second one is refused.
    expect(
      (await upload(`/claims/${id}/evidence`, cookie, { kind: 'scene' }, { photo: photo(22) }))
        .status,
    ).toBe(422);
  });

  it('tells the agent why a delivery wasn’t accepted', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    await coreHooks().testReject(id, 'The receipt shows another plate');
    const list = await (await request('/claims', { headers: { Cookie: cookie } })).text();
    expect(list).toContain('Not accepted');
    expect(list).toContain('The receipt shows another plate');
  });

  it('shows how long a claim runs and asks twice before giving it up', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const page = await (await request(`/claims/${id}`, { headers: { Cookie: cookie } })).text();
    expect(page).toMatch(/\d+ (h \d+ min|min) left/);
    expect(page).toContain('<details class="capture-fold capture-more"');
    expect(page).toContain('Yes, give it up');
    const mine = await (await request('/claims', { headers: { Cookie: cookie } })).text();
    expect(mine).toMatch(/\d+ (h \d+ min|min) left/);
    expect(mine).toContain('Continue');
  });

  it('gives a vehicle up', async () => {
    const cookie = await signIn('active-1');
    const id = await claimed(cookie);
    const response = await post(`/claims/${id}/release`, cookie);
    expect(response.headers.get('Location')).toBe('/claims?done=released');
    const mine = await (await request('/claims', { headers: { Cookie: cookie } })).text();
    expect(mine).toContain('Given up');
  });

  it('shows earnings and the account', async () => {
    const cookie = await signIn('active-1');
    const money = await (await request('/earnings', { headers: { Cookie: cookie } })).text();
    expect(money).toContain('₺5,000.00');
    expect(money).toContain('Paid');
    const account = await (await request('/account', { headers: { Cookie: cookie } })).text();
    expect(account).toContain('Your payment details');
    expect(account).toContain('TR33 0006 1005 1978 6457 8413 26');
    // The phone and the address are the agent's own to change; what was checked is not taken
    // from this form, whatever it sends.
    const saved = await post('/account', cookie, {
      legal_name: 'Başka Biri',
      iban: 'TR320010009999901234567890',
      phone: '05329998877',
      address: 'Yeni Mah. Yeni Sk. No:2 İzmir',
    });
    expect(saved.headers.get('Location')).toBe('/account?done=saved');
    expect((await callsOf('updateProfile')).at(-1)?.[1]).toMatchObject({
      legalName: 'Ayşe Yılmaz',
      phone: '05329998877',
      iban: 'TR330006100519786457841326',
    });
  });

  it('asks Emanet Merkez to approve a new IBAN or way of being paid', async () => {
    const cookie = await signIn('active-1');
    const read = async () => (await request('/account', { headers: { Cookie: cookie } })).text();
    const same = { iban: 'TR33 0006 1005 1978 6457 8413 26', tax_class: 'non_taxpayer' };
    const wrong = await post('/account/payment', cookie, { ...same, iban: 'TR12' });
    expect(wrong.status).toBe(422);
    const shown = await wrong.text();
    expect(shown).toContain('That IBAN isn’t valid');
    expect(shown).toContain('<details class="change-form" open>');
    expect(shown).toContain('aria-invalid="true"');
    expect(await (await post('/account/payment', cookie, same)).text()).toContain('already in use');
    const asked = await post('/account/payment', cookie, {
      iban: 'TR32 0010 0099 9990 1234 5678 90',
      tax_class: 'professional',
      vkn: '1234567890',
    });
    expect(asked.headers.get('Location')).toBe('/account?done=payout_requested#payment');
    expect((await callsOf('requestPayoutChange')).at(-1)?.[1]).toEqual({
      iban: 'TR32 0010 0099 9990 1234 5678 90',
      taxProfile: 'sole_trader',
      taxRegime: 'professional',
      vkn: '1234567890',
    });
    const waiting = await read();
    expect(waiting).toContain('Your change waits for approval');
    expect(waiting).toContain('TR32 0010 0099 9990 1234 5678 90');
    // Still paid as before until then.
    expect(waiting).toContain('TR33 0006 1005 1978 6457 8413 26');
    await coreHooks().testRefusePayoutChange('active-1', 'IBAN başkasının adına.');
    expect(await read()).toContain('IBAN başkasının adına.');
    await post('/account/payment', cookie, { ...same, iban: 'TR320010009999901234567890' });
    expect((await post('/account/payment/withdraw', cookie)).headers.get('Location')).toBe(
      '/account?done=payout_withdrawn#payment',
    );
    expect(await read()).not.toContain('Your change waits for approval');
    expect((await post('/account/payment/withdraw', cookie)).status).toBe(422);
  });

  it('shows the payment flow, a statement and a CSV of all payments', async () => {
    const cookie = await signIn('active-1');
    const page = await (await request('/earnings', { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Withheld');
    expect(page).toContain('/earnings/po-1');
    expect(page).toContain('/earnings.csv');
    expect(page).toContain('By year');
    expect(page).toContain('Consider registering for tax');
    const statement = await (
      await request('/earnings/po-1', { headers: { Cookie: cookie } })
    ).text();
    expect(statement).toContain('Payment statement');
    expect(statement).toContain('not an invoice or a tax document');
    expect(statement).toContain('1326');
    expect(statement).toContain('about=06AB123%20po-1');
    const prefilled = await (
      await request('/support/new?category=payment&about=06AB123%20po-1', {
        headers: { Cookie: cookie },
      })
    ).text();
    expect(prefilled).toContain('value="06AB123 po-1"');
    expect(prefilled).toContain('3 in 4 questions got a first answer within 6 hours');
    expect(statement).not.toContain('TR330006100519786457841326');
    expect((await request('/earnings/other', { headers: { Cookie: cookie } })).status).toBe(404);
    // Not registered: Emanet's gider pusulası, the agent's copy without the ID number.
    const gpStatement = await (
      await request('/earnings/po-gp', { headers: { Cookie: cookie } })
    ).text();
    expect(gpStatement).toContain('/earnings/po-gp/gider-pusulasi');
    // The bank's reference is the one Merkez shows; Emanet's own number is named apart from it.
    expect(gpStatement).toContain('Bank reference');
    expect(gpStatement).toContain('EFT-2026-000777');
    expect(gpStatement).toContain('Emanet payment number');
    expect(statement).not.toContain('Bank reference');
    const gp = await (
      await request('/earnings/po-gp/gider-pusulasi', { headers: { Cookie: cookie } })
    ).text();
    expect(gp).toContain('GİDER PUSULASI');
    expect(gp).toContain('GP-2026-000004');
    expect(gp).toContain('GVK 94/2-b');
    // Printed from the page itself, as an A4 sheet; no other page gets that stylesheet.
    expect(gp).toContain('data-print');
    expect(gp).toContain('href="/document-print.css" media="print"');
    expect(gp).toContain('<title>Gider pusulası GP-2026-000004 · Emanet Saha</title>');
    expect(gpStatement).not.toContain('document-print.css');
    expect(
      (await request('/earnings/po-2/gider-pusulasi', { headers: { Cookie: cookie } })).status,
    ).toBe(404);
    // Registered for VAT: the agent's own e-SMM, to Emanet, with its number entered here.
    const vat = await (await request('/earnings/po-2', { headers: { Cookie: cookie } })).text();
    expect(vat).toContain('Your document for this payment');
    expect(vat).toContain('2earl Teknoloji A.Ş.');
    expect(vat).toContain('GVK 94/2-b');
    const wrong = await post('/earnings/po-2/document', cookie, {
      number: '1',
      date: '2026-11-20',
    });
    expect(wrong.status).toBe(422);
    expect(await wrong.text()).toContain('three characters, the year and nine digits');
    const sent = await post('/earnings/po-2/document', cookie, {
      number: 'abc2026000000009',
      date: '2026-11-20',
    });
    expect(sent.headers.get('Location')).toBe('/earnings/po-2?done=document');
    expect(
      await (await request('/earnings/po-2', { headers: { Cookie: cookie } })).text(),
    ).toContain('ABC2026000000009');
    const csv = await request('/earnings.csv', { headers: { Cookie: cookie } });
    expect(csv.headers.get('Content-Type')).toContain('text/csv');
    expect(csv.headers.get('Content-Disposition')).toContain('attachment');
    const body = await csv.text();
    expect(body).toContain('"po-1";"06AB123";5000,00;0,00;5000,00;"Paid"');
    expect(body).toContain(';"GVK 94/2-b";"Gider pusulası";"GP-2026-000004";"EFT-2026-000777"');
    expect((await request('/earnings.csv')).status).toBe(302);
  });

  it('lets an agent write to support and read the answer', async () => {
    const cookie = await signIn('active-1');
    expect(await (await request('/support', { headers: { Cookie: cookie } })).text()).toContain(
      'No messages yet.',
    );
    const bad = await post('/support/new', cookie, {
      subject: 'x',
      category: 'payment',
      message: 'Hello',
    });
    expect(bad.status).toBe(422);
    const sent = await post('/support/new', cookie, {
      subject: 'Payment missing',
      category: 'payment',
      message: 'Where is my money?',
    });
    expect(sent.status).toBe(303);
    const where = sent.headers.get('Location') ?? '';
    expect(where).toMatch(/^\/support\/tk-\d+\?done=ticket_sent$/);
    const id = where.split('?')[0] ?? '';
    await coreHooks().testStaffReply(id.replace('/support/', ''), 'We are on it.');
    const banner = await (await request('/earnings', { headers: { Cookie: cookie } })).text();
    expect(banner).toContain('Emanet answered your message');
    const thread = await (await request(id, { headers: { Cookie: cookie } })).text();
    expect(thread).toContain('We are on it.');
    expect(thread).toContain('Emanet answered');
    // Once 2earl has answered: did it help? The mark can change.
    expect(thread).toContain('Did our answer help?');
    const rated = await post(`${id}/rate`, cookie, { helped: '0' });
    expect(rated.headers.get('Location')).toBe(`${id}?done=ticket_rated`);
    expect(await (await request(id, { headers: { Cookie: cookie } })).text()).toContain(
      'You said it didn’t help.',
    );
    await post(`${id}/rate`, cookie, { helped: '1' });
    expect(await (await request(id, { headers: { Cookie: cookie } })).text()).toContain(
      'You said it helped.',
    );
    const reply = await post(`${id}/reply`, cookie, { message: 'Thank you' });
    expect(reply.headers.get('Location')).toBe(`${id}?done=ticket_replied`);
    const closed = await post(`${id}/close`, cookie);
    expect(closed.headers.get('Location')).toBe('/support?done=ticket_closed');
    const other = await signIn('active-2');
    expect((await request(id, { headers: { Cookie: other } })).status).toBe(404);
    expect((await post(`${id}/rate`, other, { helped: '1' })).status).toBe(404);
  });

  it('attaches files to a support message and shows them only to their owner', async () => {
    const cookie = await signIn('active-1');
    const pdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF');
    const sent = await upload(
      '/support/new',
      cookie,
      { subject: 'Makbuz', category: 'payment', message: 'Makbuz ekte.' },
      { files: { bytes: pdf, type: 'application/pdf', name: 'makbuz.pdf' } },
    );
    expect(sent.status).toBe(303);
    const where = (sent.headers.get('Location') ?? '').split('?')[0] ?? '';
    const thread = await (await request(where, { headers: { Cookie: cookie } })).text();
    expect(thread).toContain('makbuz.pdf');
    const link = /href="(\/support\/tk-\d+\/files\/[^"]+)"/.exec(thread)?.[1] ?? '';
    const file = await request(link, { headers: { Cookie: cookie } });
    expect(file.status).toBe(200);
    expect(file.headers.get('Content-Type')).toBe('application/pdf');
    expect(file.headers.get('Content-Disposition')).toContain('attachment');
    expect(file.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(new TextDecoder().decode(await file.arrayBuffer())).toContain('%PDF-1.7');
    const other = await signIn('active-2');
    expect((await request(link, { headers: { Cookie: other } })).status).toBe(404);

    const fake = await upload(
      '/support/new',
      cookie,
      { subject: 'Sahte', category: 'payment', message: 'Bu bir PDF değil.' },
      {
        files: {
          bytes: new TextEncoder().encode('MZ not a pdf'),
          type: 'application/pdf',
          name: 'x.pdf',
        },
      },
    );
    expect(fake.status).toBe(422);
    expect(await fake.text()).toContain('PDF files only');
  });

  it('lets an applicant reach support too', async () => {
    const cookie = await signIn('pending-7');
    expect((await request('/support', { headers: { Cookie: cookie } })).status).toBe(200);
  });

  it('refuses forms from other sites and visitors who are not signed in', async () => {
    expect((await request('/hunts')).headers.get('Location')).toBe('/signin?return=%2Fhunts');
    const cookie = await signIn('active-1');
    const response = await post('/hunts/v-1/claim', cookie, {}, { Origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(await callsOf('claim')).toEqual([]);
  });
});

describe('the video call, agreed both ways', () => {
  it('lets the applicant confirm the proposed time or ask for another', async () => {
    const reply = await signIn('pending-reply-1');
    const page = await (await request('/status', { headers: { Cookie: reply } })).text();
    expect(page).toContain('Your move: answer the time we proposed.');
    expect(page).toContain('This time suits me');
    expect(page).toContain('name="note"');
    const confirmed = await post('/status/call', reply, { reply: 'confirmed' });
    expect(confirmed.headers.get('Location')).toBe('/status?done=call_confirmed');
    const short = await post('/status/call', reply, { reply: 'another_time', note: 'yok' });
    expect(short.status).toBe(422);
    expect(await short.text()).toContain('Write when suits you');
    const asked = await post('/status/call', reply, {
      reply: 'another_time',
      note: 'Hafta içi 18:00 sonrası',
    });
    expect(asked.headers.get('Location')).toBe('/status?done=call_asked');
    expect(await callsOf('answerCall')).toEqual([
      ['pending-reply-1', 'confirmed', null],
      ['pending-reply-1', 'another_time', 'yok'],
      ['pending-reply-1', 'another_time', 'Hafta içi 18:00 sonrası'],
    ]);

    const make = await signIn('pending-make-1');
    const set = await (await request('/status', { headers: { Cookie: make } })).text();
    expect(set).toContain('Your video call is set.');
    expect(set).toContain('Have ready for the call');
    expect(set).toContain('The time no longer suits me');

    const rebook = await signIn('pending-rebook-1');
    const waiting = await (await request('/status', { headers: { Cookie: rebook } })).text();
    expect(waiting).toContain('Hafta içi akşam');
    expect(waiting).not.toContain('action="/status/call"');

    const review = await signIn('pending-9');
    expect((await post('/status/call', review, { reply: 'confirmed' })).status).toBe(422);
  });

  it('sends a refused document again as the answer to our request', async () => {
    const cookie = await signIn('returned-reask-1');
    const pdf = {
      bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]),
      type: 'application/pdf',
      name: 'a.pdf',
    };
    const sent = await upload(
      '/apply/documents',
      cookie,
      { kind: 'population_record', barcode: 'NVI-987654' },
      { file: pdf },
    );
    expect(sent.status).toBe(303);
    expect((await callsOf('addDocument')).at(-1)).toEqual([
      'returned-reask-1',
      'population_record',
      'NVI-987654',
      'r-population',
    ]);
  });

  it('shows on the application what comes after it', async () => {
    const cookie = await signIn('returned-8');
    const page = await (await request('/apply', { headers: { Cookie: cookie } })).text();
    expect(page).toContain('class="journey journey-from-4"');
    expect(page).not.toContain('style="');
    expect(page).toContain('We check your documents');
  });
});

describe('what staff asked for', () => {
  const pdf = {
    bytes: new TextEncoder().encode('%PDF-1.7 test'),
    type: 'application/pdf',
    name: 'belge.pdf',
  };

  it('shows a banner everywhere and lists each request with its way to answer', async () => {
    await coreHooks().testReset();
    const cookie = await signIn('asked-1');
    const apply = await (await request('/apply', { headers: { Cookie: cookie } })).text();
    expect(apply).toContain('class="ask-banner"');
    expect(apply).toContain('We need 4 things from you');
    expect(apply).toContain('Answer what we asked for first.');
    expect(apply).not.toContain('action="/apply/submit"');
    const page = await (await request('/requests', { headers: { Cookie: cookie } })).text();
    expect(page).not.toContain('class="ask-banner"');
    expect(page).toContain('Adresinizde daire numarası eksik.');
    expect(page).toContain('action="/requests/r-bank/document"');
    expect(page).toContain('action="/requests/r-address/answer"');
    // Only an e-Devlet document asks for a barcode.
    const bank = page.slice(
      page.indexOf('/requests/r-bank/document'),
      page.indexOf('/requests/r-residence/document'),
    );
    expect(bank).not.toContain('name="barcode"');
    expect(page.slice(page.indexOf('/requests/r-residence/document'))).not.toContain(
      'name="barcode"',
    );
    expect(page).toContain('Earlier requests');
  });

  it('answers a question, uploads a requested document, and takes the kind from the request', async () => {
    await coreHooks().testReset();
    const cookie = await signIn('asked-2');
    expect((await post('/requests/r-question/answer', cookie, { answer: '' })).status).toBe(422);
    expect((await post('/requests/r-bank/answer', cookie, { answer: 'x' })).status).toBe(422);
    const answered = await post('/requests/r-question/answer', cookie, { answer: 'Bornova' });
    expect(answered.headers.get('Location')).toBe('/requests?done=answered');
    // The form can't choose another kind: it comes from the request.
    const sent = await upload(
      '/requests/r-bank/document',
      cookie,
      { kind: 'criminal_record' },
      { file: pdf },
    );
    expect(sent.headers.get('Location')).toBe('/requests?done=document');
    expect(await callsOf('addDocument')).toEqual([['asked-2', 'bank_proof', '', 'r-bank']]);
    expect(
      (await upload('/requests/r-residence/document', cookie, { barcode: '' }, { file: pdf }))
        .status,
    ).toBe(422);
    expect((await upload('/requests/r-bank/document', cookie, {}, { file: pdf })).status).toBe(422);
    expect((await upload('/requests/nope/document', cookie, {}, { file: pdf })).status).toBe(422);
    const page = await (await request('/requests', { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Sent, waiting for Emanet');
    expect((await request('/requests')).status).toBe(302);
  });
});

describe('my data', () => {
  it('asks for erasure only with the box ticked, shows the request, and lets it be withdrawn', async () => {
    await coreHooks().testReset();
    const cookie = await signIn('pending-3');
    const page = await (await request('/privacy', { headers: { Cookie: cookie } })).text();
    expect(page).toContain('Ask for your data to be erased');
    expect(page).toContain('at most 10 years');
    expect((await post('/privacy/erase', cookie, { note: 'x' })).status).toBe(422);
    expect(await callsOf('requestErasure')).toEqual([]);
    const sent = await post('/privacy/erase', cookie, { confirm: '1', note: 'Bırakıyorum' });
    expect(sent.headers.get('Location')).toBe('/privacy?done=erasure_requested');
    expect(await callsOf('requestErasure')).toEqual([['pending-3', 'Bırakıyorum']]);
    const open = await (await request('/privacy', { headers: { Cookie: cookie } })).text();
    expect(open).toContain('Being decided');
    expect(open).not.toContain('action="/privacy/erase"');
    expect((await post('/privacy/erase', cookie, { confirm: '1' })).status).toBe(422);
    expect((await post('/privacy/withdraw', cookie)).headers.get('Location')).toBe(
      '/privacy?done=erasure_withdrawn',
    );
    expect((await post('/privacy/withdraw', cookie)).status).toBe(422);
  });

  it('warns an agent with payments waiting, and closes an erased account to everything', async () => {
    await coreHooks().testReset();
    const active = await (
      await request('/privacy', { headers: { Cookie: await signIn('active-5') } })
    ).text();
    expect(active).toContain('2 payment(s) not yet sent');
    const erased = await signIn('erased-1');
    for (const path of ['/hunts', '/account', '/privacy', '/requests', '/apply']) {
      const response = await request(path, { headers: { Cookie: erased } });
      const html = await response.text();
      expect(html, path).toContain('Your data was erased');
      expect(html, path).toContain('action="/reregister"');
    }
    expect((await post('/privacy/erase', erased, { confirm: '1' })).status).toBe(200);
    expect(await callsOf('requestErasure')).toEqual([]);

    const re = await post('/reregister', erased, {});
    expect(re.status).toBe(303);
    expect(re.headers.get('Location')).toBe('/apply?done=reregistered');
    expect(await callsOf('reregister')).toEqual([['erased-1']]);
    const apply = await (
      await request('/apply?done=reregistered', { headers: { Cookie: erased } })
    ).text();
    expect(apply).toContain('You can apply again.');

    const banned = await signIn('erased-banned-1');
    const bannedPage = await (await request('/hunts', { headers: { Cookie: banned } })).text();
    expect(bannedPage).toContain('Your data was erased');
    expect(bannedPage).not.toContain('action="/reregister"');
    expect((await post('/reregister', banned, {})).status).toBe(403);
  });
});

describe('OIDC Back-Channel Logout', () => {
  it('rejects invalid logout tokens and ends matching web sessions on a valid ES256 logout_token', async () => {
    const cookie = await signIn('active-1');
    expect((await request('/hunts', { headers: { Cookie: cookie } })).status).toBe(200);

    const bad = await request('/oauth/backchannel-logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ logout_token: 'invalid' }),
    });
    expect(bad.status).toBe(400);

    const authServer = env.AUTH_SERVER as unknown as {
      testLogoutToken(args: { sub: string; sid: string; aud: string }): Promise<string>;
    };
    const logoutToken = await authServer.testLogoutToken({
      sub: 'pair-active-1',
      sid: 'sid-active-1',
      aud: `${ORIGIN}/oauth/client.json`,
    });
    const ok = await request('/oauth/backchannel-logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ logout_token: logoutToken }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Cache-Control')).toBe('no-store');

    const after = await request('/hunts', { headers: { Cookie: cookie } });
    expect(after.status).toBe(302);
    expect(after.headers.get('Location')).toMatch(/^\/signin\?return=/);
  });
});

describe('one language and one sign-out screen for every 2earl app', () => {
  it('signs out, then opens login’s sign-out screen', async () => {
    const cookie = await signIn('lang-person-1');
    const out = await post('/signout', cookie, {});
    expect(out.status).toBe(303);
    const next = new URL(out.headers.get('Location') ?? 'about:blank');
    expect(next.origin + next.pathname).toBe('https://login.2earl.com/oidc/logout');
    expect(next.searchParams.get('client_id')).toBe(`${ORIGIN}/oauth/client.json`);
    expect(next.searchParams.get('post_logout_redirect_uri')).toBe(`${ORIGIN}/`);
  });

  it('saves a language chosen here on the 2earl account, and follows it over the cookie', async () => {
    const cookie = await signIn('lang-1');
    await request('/?lang=tr', { headers: { Cookie: cookie } });
    // The helpers' requests carry `__Host-lang=en`: the account's Turkish wins.
    const next = await request('/', { headers: { Cookie: cookie } });
    expect(next.headers.get('Content-Language')).toBe('tr');
    expect(next.headers.getSetCookie().join()).toContain('__Host-lang=tr');
  });
});

describe('field-ready UX and strict CSP compliance', () => {
  it('renders zero inline style attributes across active agent pages and support threads', async () => {
    await coreHooks().testReset();
    const cookie = await signIn('active-1');
    const created = await post('/support/new', cookie, {
      subject: 'CSP check',
      category: 'other',
      message: 'Line 1\nLine 2',
    });
    const threadPath = created.headers.get('Location') ?? '/support';

    for (const path of ['/home', '/hunts', '/claims', '/earnings', '/account', threadPath]) {
      const html = await (await request(path, { headers: { Cookie: cookie } })).text();
      expect(html, `${path} must not emit inline style="..."`).not.toMatch(/\sstyle="/);
    }
    const threadHtml = await (await request(threadPath, { headers: { Cookie: cookie } })).text();
    expect(threadHtml).toContain('class="msg-body"');
    const homeHtml = await (await request('/home', { headers: { Cookie: cookie } })).text();
    expect(homeHtml).toContain('class="stats stats-n-4"');
  });

  it('shows reward data, plate copy buttons, active claim badges, and roadside sighting steps', async () => {
    await coreHooks().testReset();
    const cookie = await signIn('active-1');

    const huntsHtml = await (await request('/hunts', { headers: { Cookie: cookie } })).text();
    expect(huntsHtml).toContain('class="card hunt-card" data-earn="');
    expect(huntsHtml).toContain('class="copy-icon" data-copy="35 KL 789"');
    expect(huntsHtml).toContain('class="hunt-where"');

    const claimRes = await post('/hunts/v-1/claim', cookie, {});
    const claimPath = claimRes.headers.get('Location') ?? '';
    expect(claimPath).toMatch(/^\/claims\//);

    const claimHtml = await (await request(claimPath, { headers: { Cookie: cookie } })).text();
    expect(claimHtml).toContain('Copy plate');
    expect(claimHtml).toContain('class="place-actions"');

    // Invalid evidence kind returns the localized invalid_kind message
    const badKind = await post(`${claimPath}/evidence`, cookie, { kind: 'bogus' });
    expect(badKind.status).toBe(422);
    expect(await badKind.text()).toContain('Choose which document the photo shows.');

    // Sighting page: the plate to compare, the location box, and the call ready behind it
    const foundHtml = await (
      await request(`${claimPath}/found`, { headers: { Cookie: cookie } })
    ).text();
    expect(foundHtml).toContain('class="sight-compare"');
    expect(foundHtml).toContain('class="location-box" data-location-box');
    expect(foundHtml).toMatch(/data-call hidden>[\s\S]*href="tel:112"/);
    expect(foundHtml).not.toMatch(/\sstyle="/);
  });
});
