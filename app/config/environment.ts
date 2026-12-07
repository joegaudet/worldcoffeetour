// The config is static, not read from a <meta> tag: the server render has no index.html.
const config = {
  modulePrefix: 'worldcoffeetour',
  podModulePrefix: undefined as string | undefined,
  environment: import.meta.env.MODE,
  rootURL: '/',
  locationType: 'history',
  APP: {} as Record<string, unknown>,
};

export default config;
