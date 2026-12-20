import angular from '@analogjs/vite-plugin-angular';
import { defineConfig } from 'vitest/config';

// Spec 119: the Angular compile transform makes signal `input()`s real inputs in rendered tests
// (`rich-text.component.test.ts`), exactly as `@forge-cms/admin` does since spec 085.
export default defineConfig({
  plugins: [angular({ jit: true, tsconfig: './tsconfig.json' })],
  test: {
    include: ['src/**/*.test.ts']
  }
});
