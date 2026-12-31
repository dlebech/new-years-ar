/**
 * Captures a crisp composite snapshot of the live camera (or demo backdrop) + 3D AR WebGL canvas.
 * Completely silent (visual flash only).
 */
export async function captureARPhoto({ video, demoCanvas, isDemoMode, arCanvas, mirrored, renderNow }) {
  // Ensure the WebGL buffer has the latest frame right before readback
  renderNow?.();

  const width = arCanvas.width;
  const height = arCanvas.height;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');

  // 1. Draw background (video with object-fit: cover or demo canvas)
  if (isDemoMode && demoCanvas) {
    ctx.drawImage(demoCanvas, 0, 0, width, height);
  } else if (video && video.readyState >= 2 && video.videoWidth > 0) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const vAspect = vw / vh;
    const cAspect = width / height;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (vAspect > cAspect) {
      sw = vh * cAspect;
      sx = (vw - sw) * 0.5;
    } else {
      sh = vw / cAspect;
      sy = (vh - sh) * 0.5;
    }

    ctx.save();
    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
    ctx.restore();
  } else {
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Composite 3D AR overlay (hats + fireworks)
  ctx.drawImage(arCanvas, 0, 0, width, height);

  // 3. Subtle festive "Happy 2027" watermark in bottom-right
  const fontSize = Math.max(18, Math.round(Math.min(width, height) * 0.036));
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(255, 224, 130, 0.92)';
  ctx.fillText('Happy 2027 ✨🐾', width - fontSize * 0.85, height - fontSize * 0.75);
  ctx.restore();

  const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png', 0.95));
  if (!blob) throw new Error('Could not encode photo');

  const filename = `happy-2027-ar-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  // Prefer native mobile share sheet if available (lets iOS/Android users save directly to Photos)
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Happy New Year 2027!',
      });
      return { shared: true, filename };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { shared: false, cancelled: true, filename };
      }
      // Fall back to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { shared: false, filename };
}
