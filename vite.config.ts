import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Tauri expects a fixed dev port and no screen clearing, so its own output stays readable.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // Do not watch the Rust build folder: Windows locks those files while cargo compiles, which floods the terminal with EBUSY errors.
  server: { port: 1420, strictPort: true, host: '127.0.0.1', watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022', sourcemap: false },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
});
