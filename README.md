# Shortlist

A family map for houses you're looking at, from Santa Monica through Redondo Beach and Torrance. Drop a pin, paste a Zillow listing link, note the day you found it, and mark it not viewed, viewed, active, pending, or dismissed.

A full `zillow.com/homedetails/…` link fills the address, drops the pin, and saves the link. Zillow blocks other sites from reading the listing page, so price, size, and the elementary, middle, and high school scores stay for you to type.

The street map is [OpenFreeMap](https://openfreemap.org/) (a Mapbox-style vector map, no API key). Satellite is Esri World Imagery. Neither needs a Google or Mapbox bill.

## Run it locally

```bash
npm install
npm run dev
```

Houses are stored in `.data/shortlist.sqlite` on this computer. That folder is not committed. The shared list lives in a Cloudflare D1 database named `shortlist`. Houses that were saved only in the older `.pglite` folder on a computer are not copied into this file.

## Deploy on Vercel

1. Import this repo in Vercel. The framework is Next.js.
2. In the project settings, add these environment variables for Production and Preview:
   - `CLOUDFLARE_ACCOUNT_ID` = `953a2599c484c0cee3e476799b42ef91`
   - `CLOUDFLARE_D1_DATABASE_ID` = `0b6bdebb-498b-4bdc-9323-c2fbb8b45c8b`
   - `CLOUDFLARE_API_TOKEN` = a Cloudflare API token with **Account / D1 / Edit**, created at [API Tokens](https://dash.cloudflare.com/profile/api-tokens)
3. Deploy. The build applies `migrations/` when those three variables are set.
4. Under Settings → Deployment Protection, turn on a password and share it with the family so the list isn't public.

Until the token is set, the map still opens on the South Bay, but houses are not saved on Vercel. Do not commit the token.

No Mapbox token is required. To switch the street style later, change `STREET_STYLE` in `src/lib/map-style.ts`.
