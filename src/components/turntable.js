// Makes the turntable video from Studio's pictures (ADR 118), inside the window: no other program, and every picture gets its exact time, however long it takes.
export const FPS = 24;

/**
 * @param {{ frames: number, read: (i: number) => Promise<BufferSource>, onStep?: (done: number) => void }} o
 * @returns {Promise<Uint8Array>} an MP4
 */
export async function film({ frames, read, onStep = () => {} }) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, getFirstEncodableVideoCodec, QUALITY_HIGH } = await import('mediabunny');
  const picture = async i => createImageBitmap(new Blob([await read(i)], { type: 'image/png' }));
  let next = picture(0);
  const first = await next, width = first.width - first.width % 2, height = first.height - first.height % 2;
  const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height, bitrate: QUALITY_HIGH });   // H.264 plays everywhere
  if (!codec) throw new Error('This PC can’t write videos.');
  const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', { alpha: false });
  const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  try {
    for (let i = 0; i < frames; i++) {
      const image = await next;
      if (i + 1 < frames) { next = picture(i + 1); next.catch(() => {}); }   // read ahead; a fault shows at its own turn
      g.drawImage(image, 0, 0);
      image.close();
      await source.add(i / FPS, 1 / FPS);
      onStep(i + 1);
    }
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  return new Uint8Array(target.buffer);
}
