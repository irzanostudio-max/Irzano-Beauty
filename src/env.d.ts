/// <reference types="astro/client" />

declare module '*.sql?raw' {
  const content: string;
  export default content;
}

import type { AdminUser } from './lib/admin-auth';

declare global {
  namespace App {
    interface Locals {
      /** Set by the middleware for admin routes once a valid session is found. */
      user?: AdminUser;
    }
  }
}

export {};
