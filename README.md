# Shortlist

A family map for houses you're looking at, from Santa Monica through Redondo Beach and Torrance. Drop a pin, paste a Zillow listing link, note the day you found it, and mark it not viewed, viewed, active, pending, or dismissed.

On a house, each person adds their name and votes yes, maybe, or no. The name stays on that phone, and one name has one vote. The tally shows on the house, in the list, and on the pin. A dismissed house stays on the map with its photo blurred, so it doesn't read as a house you're still considering.

A full `zillow.com/homedetails/…` link fills the address, drops the pin, and saves the link. It also fills the price, beds, baths, size, and description when the listing can be read. School scores stay for you to type. If those details don't come through, the pin still lands and you can type them.

On a house, Open in Maps opens Apple Maps on an iPhone or iPad and Google Maps on Android. Drive times to Buckingham Parkway in Culver City and Civic Center Drive in Beverly Hills use current traffic.

A house number in Los Angeles County is matched to the county parcel, not to a point along the street. The pin sits on that lot, and Mapbox draws the property line around it. Santa Monica, Redondo Beach, and Torrance are all in that county. Mapbox's own streets map does not include lot lines. If the county has no lot for that exact number, the pin stays on the address search and no line is drawn.

The map is [Mapbox](https://www.mapbox.com/) streets, with a satellite view on the same control. It needs a public Mapbox token (`pk.…`) in `MAPBOX_TOKEN`. The browser has to see that token, so use a public token, not a secret `sk.` token. Restrict it by URL in the Mapbox dashboard if you want.

## Run it locally

```bash
npm install
npm run dev
```

Houses are stored in `.data/shortlist.sqlite` on this computer. That folder is not committed. The shared list lives in a Cloudflare D1 database named `shortlist`. Houses that were saved only in the older `.pglite` folder on a computer are not copied into this file.

## Deploy on Vercel

1. Import this repo in Vercel. The framework is Next.js.
2. In the project settings, add these environment variables for Production, Preview, and Development:
   - `MAPBOX_TOKEN` = a public Mapbox token (`pk.…`) from [Mapbox access tokens](https://account.mapbox.com/access-tokens/)
   - `CLOUDFLARE_ACCOUNT_ID` = `953a2599c484c0cee3e476799b42ef91`
   - `CLOUDFLARE_D1_DATABASE_ID` = `0b6bdebb-498b-4bdc-9323-c2fbb8b45c8b`
   - `CLOUDFLARE_API_TOKEN` = a Cloudflare API token with **Account / D1 / Edit**, created at [API Tokens](https://dash.cloudflare.com/profile/api-tokens)
3. Deploy. The build applies `migrations/` when the Cloudflare variables are set. Changing `MAPBOX_TOKEN` needs a new deploy before the map picks it up.
4. Under Settings → Deployment Protection, turn on a password and share it with the family so the list isn't public.

Until the Cloudflare token is set, houses are not saved on Vercel. Until `MAPBOX_TOKEN` is set, the map pane asks for it. For a local map, put `MAPBOX_TOKEN` in `.env.local` (that file is not committed). Do not commit any token.
