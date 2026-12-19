import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages 서브경로(/repo-name/) 및 Vercel/Cloudflare 루트(/) 모두에서 동작하도록 상대 경로 사용
export default defineConfig({
  base: './',
  plugins: [react()],
});
