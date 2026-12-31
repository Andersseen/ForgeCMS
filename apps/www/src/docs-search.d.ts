declare module 'virtual:docs-search/*' {
  import type { DocsSearchSection } from './app/pages/docs/docs-search';
  const sections: readonly DocsSearchSection[];
  export default sections;
}
