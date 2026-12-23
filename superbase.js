
const SUPABASE_URL = "https://jiapvpfwwjrkkubkayfi.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_iZwV5bfcEVDbRcr-EwQTWg_NFi2XnLi";

// Python FastAPI backend
// Connect JavaScript to Supabase
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

// Make the client available to app.js
window.supabaseClient = supabaseClient;

console.log("Supabase connection initialized successfully");
