import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://hxclgbrlnpyaedxgrbeg.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh4Y2xnYnJsbnB5YWVkeGdyYmVnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDIwNDY5NjIsImV4cCI6MjA1NzYyMjk2Mn0.yvyJRvfGBtgxNrrRgO-PIahUYxAoa51iFmXBTAWaIyo";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
