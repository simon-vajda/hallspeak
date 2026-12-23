let frame: HTMLIFrameElement | null = null;
let url: string | null = null;

/** The frame and its address outlive the call: the print dialog reads the file after it opens. */
export function printBlob(blob: Blob): Promise<void> {
  frame?.remove();
  if (url) {
    URL.revokeObjectURL(url);
  }

  const next = document.createElement('iframe');
  url = URL.createObjectURL(blob);
  frame = next;
  // A frame hidden with `display: none` prints as a blank page.
  next.className = 'fixed size-0 border-0';
  next.setAttribute('aria-hidden', 'true');
  next.tabIndex = -1;

  return new Promise((resolve, reject) => {
    next.onload = () => {
      try {
        if (!next.contentWindow) {
          throw new Error('The print frame has no window');
        }
        next.contentWindow.focus();
        next.contentWindow.print();
        resolve();
      } catch (cause) {
        reject(cause);
      }
    };
    next.src = url as string;
    document.body.append(next);
  });
}
