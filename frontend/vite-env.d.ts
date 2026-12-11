/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** 本地热点联调：电脑局域网 IP:端口，如 192.168.6.173:3000，仅 .env.local，不提交；未设则二维码用 window.location.origin */
  readonly VITE_LAN_HOST?: string;
  // Add more env variables as needed
  readonly VITE_ORGANIZATION_ID?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
