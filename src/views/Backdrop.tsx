import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { backgroundCss, clearBackgroundImage, loadBackgroundImage, saveBackgroundImage } from '../themes/backgrounds';
import { updateSettings, useSettings } from '../state/settings';

const imageStore = createStore<{ url: string | null }>(() => ({ url: null }));

function setBlob(blob: Blob | null) {
  const prev = imageStore.getState().url;
  if (prev) URL.revokeObjectURL(prev);
  imageStore.setState({ url: blob ? URL.createObjectURL(blob) : null });
}

export async function initBackgroundImage() {
  setBlob(await loadBackgroundImage());
}

export async function setBackgroundImage(file: File) {
  await saveBackgroundImage(file);
  setBlob(file);
  updateSettings({ appearance: { background: { kind: 'image' } } });
}

export async function removeBackgroundImage() {
  await clearBackgroundImage();
  setBlob(null);
  updateSettings({ appearance: { background: { kind: 'theme' } } });
}

export const useBackgroundImage = () => useStore(imageStore, (s) => s.url);

/** Full-bleed background. Images are dimmed and blurred so the clock always stays readable. */
export function Backdrop({ calm }: { calm?: boolean }) {
  const bg = useSettings((s) => s.appearance.background);
  const url = useBackgroundImage();
  const isImage = bg.kind === 'image' && url;
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="backdrop-layer" style={{ background: backgroundCss(bg) }} />
      {isImage && (
        <>
          <div
            className="backdrop-image"
            style={{ backgroundImage: `url("${url}")`, filter: bg.blur ? `blur(${bg.blur}px)` : undefined }}
          />
          <div className="backdrop-dim" style={{ opacity: bg.dim }} />
        </>
      )}
      {calm && <div className="backdrop-dim" style={{ opacity: 0.35 }} />}
    </div>
  );
}
