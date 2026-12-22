const FILES = import.meta.glob<string>(
  [
    '../../../node_modules/@fontsource/space-grotesk/files/space-grotesk-{latin,latin-ext,vietnamese}-{400,500,600}-normal.woff',
    '../../../node_modules/@fontsource/noto-sans/files/noto-sans-{latin,latin-ext,vietnamese,cyrillic,cyrillic-ext,greek,greek-ext}-{400,500,600}-normal.woff',
  ],
  { query: '?url', import: 'default', eager: true },
);

const URLS = new Map(
  Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]),
);

export function printFontUrl(fileName: string): string {
  const url = URLS.get(fileName);
  if (url === undefined) {
    throw new Error(`Print font not bundled: ${fileName}`);
  }
  return new URL(url, window.location.origin).href;
}
