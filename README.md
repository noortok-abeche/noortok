# NoorTok Mobile (Expo)

This is the React Native (Expo) version of NoorTok. The original web app remains in the project root.

## Environment variables

Create a `.env` file in this folder:

```
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Use the same Supabase URL and anon key as the web app (found in the root `.env` as `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).

## AdMob

AdMob is pre-configured with your App ID `ca-app-pub-5294817198556654~9115695772` and Native Ad Unit ID `ca-app-pub-5294817198556654/5184776354` (in `app.json` and `src/hooks/useNativeAd.ts`). In development, Google's test ad unit is used automatically so you are not flagged for invalid traffic — switch to your real unit ID only when building a production binary.

## Getting started

1. `npm install` (inside this `mobile/` folder)
2. `npx expo start`
3. Scan the QR code with **Expo Go** on your phone.

## Status (Phase 1)

Ported screens: Login, Feed (with native AdMob ads interleaved), Profile, Bottom navigation.
Not yet ported (Phase 2+): Camera/recording, Live streaming, Wallet, Messages, Stories, Search, Explore, Admin panels, Moderation.
