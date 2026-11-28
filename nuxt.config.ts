import { resolve } from "node:path";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/ui'],

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    public: {
      /**
       * Outbound RPC request budget, in requests per second.
       *
       * Override at build / dev time with:
       *
       * ```
       * NUXT_PUBLIC_RPC_MAX_REQUESTS_PER_SECOND=free
       * ```
       *
       * `free` → 1 request/second (what free public RPCs allow),
       * a number → that many requests/second, unset → unlimited.
       * Parsed once at boot by `parseMaxRequestsPerSecond()`.
       */
      rpcMaxRequestsPerSecond: '',
    },
  },

  alias: {
    "@core": resolve(__dirname, "app/core"),
  },

  typescript: {
    tsConfig: {
      compilerOptions: {
        paths: {
          "@core/*": ["../app/core/*"],
        }
      }
    }
  }
})
