// Clipboard writes for Electron 45+, where clipboard.write takes [ClipboardItem] and returns a promise
// (https://electronjs.org/docs/api/clipboard). The write is awaited, so a failure reaches the author as an error
// instead of a false "copied". Electron's clipboard and ClipboardItem are passed in, so tests can use fakes.

/**
 * @param {{ write(data: any[]): Promise<void> }} clipboard
 * @param {new (items: Record<string, string>) => any} ClipboardItem
 * @param {{ text?: string | undefined, html?: string | undefined }} data
 */
async function writeClipboard(clipboard, ClipboardItem, { text, html }) {
  /** @type {Record<string, string>} */
  const item = { 'text/plain': String(text ?? '') };
  if (html) item['text/html'] = String(html);
  await clipboard.write([new ClipboardItem(item)]);
  return true;
}

module.exports = { writeClipboard };
