declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}

// Vite's ?raw imports, used to load the saved upstream page.
declare module "*?raw" {
  const text: string;
  export default text;
}
