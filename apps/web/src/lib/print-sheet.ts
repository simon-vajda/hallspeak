let sheet: HTMLElement | null = null;
let url: string | null = null;

/** The sheet stays after the call: a phone reads the page after `print` has returned. */
export function removePrintSheet() {
  sheet?.remove();
  sheet = null;
  if (url) {
    URL.revokeObjectURL(url);
    url = null;
  }
}

/** Prints the drawn page as the whole document; `index.css` hides everything else. */
export async function printSheet(page: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => page.toBlob(resolve));
  if (!blob) {
    throw new Error('The page could not be turned into an image');
  }
  removePrintSheet();
  url = URL.createObjectURL(blob);

  const size = document.createElement('style');
  size.textContent = `@page { size: A4 ${page.width > page.height ? 'landscape' : 'portrait'}; margin: 0; }`;
  const image = document.createElement('img');
  image.src = url;
  image.alt = '';
  sheet = document.createElement('div');
  sheet.className = 'print-sheet';
  sheet.append(size, image);
  document.body.append(sheet);

  await image.decode();
  window.print();
}
