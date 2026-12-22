# Emanet Saha

The app for field agents at **saha.emanet.dev**, for phones first. Verified agents look for
vehicles that carry a seizure order (*yakalama şerhi*), call the police when they see one, and
upload the tow and custodian (*yediemin*) documents. They are paid once the vehicle is in custody
and the creditor has paid.

Agents never touch, tow or follow anyone: the rules they accept (`src/pages.ts`, `RULES`) say so,
and the app only ever shows what a rule allows: vehicles at district level until claimed,
street-level places only while the claim lasts (every view recorded by the core), watermarked
with the agent's ID and the time.

Data and rules live in [emanet-core](https://github.com/2earl/emanet-core) (its `FieldApi`
entrypoint, over a Service Binding); photos go to the `emanet-evidence` R2 bucket. This Worker
keeps only sign-in transactions and sessions. Sign-in is [login.2earl.com](https://github.com/2earl/login).

## How an agent works

| Step | Page | What happens |
| --- | --- | --- |
| Join | `/apply` | Name as on the ID card, city, mobile, IBAN in their own name, tax profile; accept the rules; send. |
| Identity | `/status` | 2earl staff call for a short video check with the ID card, check the IBAN, and activate the agent in Emanet Merkez. A vendor NFC + liveness check comes with the native app (core DESIGN §10, P6). |
| Find | `/hunts` | Vehicles in a city, with what the agent earns. Claiming one holds it for the configured hours. |
| Look | `/claims/:id` | Places at street level with directions, nearest first, and "I looked, it isn't here" (distances and looked-at marks stay on the phone). |
| Sighting | `/claims/:id/found` | Compare the plate, one photo in the app, with the phone's location (`public/app.js`) or else the photo's GPS. The 112 screen comes up as the photo is sent; without a connection the photo waits on the phone. |
| Police | `/claims/:id/call` | Call 112, what to say (plate, vehicle, place), how to behave. |
| It left | `/claims/:id/found?again=1` | A vehicle that drove off, or that the police didn't take, can be reported again or given up, until the receipt is with staff. |
| Custody | `/claims/:id` | One document at a time: tow report, police report (if any), the vehicle in the car park, and last the custodian's receipt, which puts the delivery in Merkez's review queue. |
| Paid | `/earnings` | Owed and paid amounts, to a checked IBAN. |

Photos: JPEG, PNG, WebP or HEIC up to 15 MB; their SHA-256 is unique across Emanet, so a photo
can't be used twice; EXIF time and GPS (JPEG) are kept for staff. A refused photo's copy is
removed from R2.

## Develop

```sh
pnpm install
pnpm test        # Worker tests with stand-ins for login and emanet-core (vitest.config.ts)
pnpm typecheck
pnpm lint
```

Pages are written in English; `src/locales/tr.ts` translates them, and `test/i18n.test.ts` fails
on any sentence without a translation.

## Deploy

`.github/workflows/deploy.yml` deploys `main` after approval in the `production` environment
(secret `CLOUDFLARE_API_TOKEN`; the account ID is in `wrangler.jsonc`). It makes `SESSION_PEPPER`
once, applies D1 migrations, deploys, and checks the site answers.

The D1 database `emanet-saha` and the custom domain (`saha_live`) are in emanet-core's `infra/`.

## Data from others

`public/provinces.json` (the 81 province borders the vehicle list uses to start in the agent's
province, worked out on the phone) is derived from geoBoundaries TUR ADM1, which comes from
OpenStreetMap: © OpenStreetMap contributors, available under the
[Open Database License](https://www.openstreetmap.org/copyright). The file stays under the ODbL;
the rest of this repository does not.

Proprietary; see [LICENSE](LICENSE).
