import { defineConfig } from 'vite';
import { resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');

export default defineConfig({
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**','**/quiz/**','**/data/users.json','**/server.js'] },
    watch: {
      ignored: ['**/.agents/**', '**/data/**', '**/scripts/**', '**/.git/**']
    }
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        quiz: resolve(__dirname, 'quiz.html'),
        controller: resolve(__dirname, 'controller.html')
      }
    }
  }
});
