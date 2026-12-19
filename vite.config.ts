import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function resolveBuildBranch(): string {
  const fromEnv =
    process.env.WORKERS_CI_BRANCH ||
    process.env.CF_PAGES_BRANCH ||
    process.env.GITHUB_REF_NAME ||
    process.env.VERCEL_GIT_COMMIT_REF;
  if (fromEnv) return fromEnv;
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

const buildBranch = resolveBuildBranch();

// GitHub Pages 서브경로(/repo-name/) 및 Cloudflare Workers 루트(/) 모두에서 동작하도록 상대 경로 사용
export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __APP_BRANCH__: JSON.stringify(buildBranch),
  },
});
