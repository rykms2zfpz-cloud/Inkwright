import { useState } from 'react';
import { mediaUrl } from '../mediaUrl.js';

/**
 * A picture of the novel's Art folder (ADR 126). The window loads it itself, and only when it comes near the visible part of the page.
 * @param {{ file: string, version?: string, alt: string, quiet?: boolean }} props `quiet`: show nothing at all when the file is gone
 */
export default function ArtImage({ file, version = '', alt, quiet = false }) {
  const src = mediaUrl(file, version);
  const [failed, setFailed] = useState('');   // the address that could not be shown: a newer picture gets its own try
  if (failed === src) return quiet ? null : <span className="art-placeholder" />;
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(src)} />;
}
