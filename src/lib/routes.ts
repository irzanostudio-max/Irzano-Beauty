import type { Lang } from './types';

export interface LangPath<P extends object = Record<never, never>> {
  params: { lang: string | undefined } & Record<string, string | undefined>;
  props: { lang: Lang } & P;
}

/** Resolves Astro's `[...lang]` route param in SSR mode; returns null for unknown locale prefixes. */
export function resolveLang(param: string | undefined): Lang | null {
  if (param === undefined || param === '') return 'az';
  if (param === 'ru' || param === 'en') return param;
  return null;
}

/** Paths for a `[...lang]` route: Azerbaijani at the root, Russian under /ru, English under /en. */
export function langPaths(): LangPath[] {
  return [
    { params: { lang: undefined }, props: { lang: 'az' } },
    { params: { lang: 'ru' }, props: { lang: 'ru' } },
    { params: { lang: 'en' }, props: { lang: 'en' } },
  ];
}

/** Every combination of language and item for a `[...lang]/x/[param]` route. */
export function langPathsFor<T>(items: readonly T[], param: string, value: (item: T) => string): LangPath<{ item: T }>[] {
  return langPaths().flatMap(({ params, props }) =>
    items.map((item) => ({ params: { ...params, [param]: value(item) }, props: { ...props, item } })),
  );
}
