// Supabase connection for syncing your shelf between devices.
// The publishable (anon) key is safe to ship in the browser: row-level security keeps each account's books private.
// Leave both empty to run Shelfmark without accounts (books stay in each browser).
window.SHELFMARK_CONFIG = {
  supabaseUrl: 'https://lklghgdnshulkkvkskjw.supabase.co',
  supabaseKey: 'sb_publishable_Wq4h_FOw8EbxICtmM49rVg_QWvb4OyW',
  // Set to true after Google is enabled in Supabase (Authentication → Sign In / Providers → Google)
  google: false,
};
