# Shelfmark

A personal reading tracker. Keep track of what you're reading, what you've finished, what you gave up on and what's next, with notes, quotes, ratings and yearly stats.

## Features

- **Statuses:** Reading, Want to read, Finished, Paused, Did not finish
- **Book details:** author, pages, year, format, start/finish dates, half-star rating, tags, favorites, notes, quotes with page numbers, reading log
- **Title suggestions as you type:** a built-in catalog of ~660 popular books (including Uzbek and Russian literature) answers instantly, and live results from Open Library and Google Books cover almost any other book, with real cover images
- **Covers:** real covers from Open Library / Google Books, a photo of your own copy, or a designed cover
- **Search and filters:** search titles, authors, tags, notes and quotes; filter by status, tag or favorites; seven sort orders; cover or list view
- **Stats:** yearly goal, books and pages per month and per year, reading streak, top authors, ratings, highlights
- **Sync:** sign in with email and password and the same shelf shows on every device (Supabase, private per account)
- **Works offline** and installs to your phone's home screen (PWA)
- **Backup:** JSON backup, CSV export, Goodreads import

## How it's built

A static site with no build step: `index.html`, `styles.css`, `app.js` (Preact + htm, vendored in `vendor/`), `catalog.json`, and a service worker (`sw.js`).
Data is stored on the device in IndexedDB first, then synced to Supabase when you're signed in. The database schema is in `supabase/schema.sql`.

## Deploy to Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import this repository.
2. Leave every setting as it is (Framework preset: Other, no build command) and press **Deploy**.

## Supabase settings

`config.js` holds the project URL and publishable key (safe in the browser; row-level security keeps each account private).
After the first deploy, in Supabase go to **Authentication → URL Configuration** and set **Site URL** to your Vercel address, so email confirmation links open your site.

## Run locally

```sh
npx serve .
```
