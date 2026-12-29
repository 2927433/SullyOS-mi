import { isIOSDevice } from './iosStandalone';

// Modal dialogs live in the browser top layer, outside the phone shell's keyboard resize.
export function fitEditorViewport(dialog: HTMLDialogElement, body: HTMLElement, prefix: string) {
  const viewport = window.visualViewport;
  const ios = isIOSDevice();
  let frame = 0;
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (viewport && (viewport.scale > 1 || viewport.height <= 150)) return;
      const height = viewport?.height || window.innerHeight;
      const bottom = height + (viewport?.offsetTop || 0);
      dialog.style.setProperty('--' + prefix + '-height', height + 'px');
      dialog.style.setProperty('--' + prefix + '-bottom', bottom + 'px');
      dialog.toggleAttribute('data-compact', height < 340);
      // The floating previous/next/done bar can overlay the bottom of the iOS visual viewport.
      dialog.style.setProperty('--' + prefix + '-toolbar', ios && document.body.classList.contains('ios-keyboard-open') ? '56px' : '0px');
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !body.contains(field)) return;
      const area = body.getBoundingClientRect();
      const box = field.getBoundingClientRect();
      const gap = Math.min(8, Math.max(0, (area.height - box.height) / 2));
      if (box.top < area.top + gap || box.height > area.height) body.scrollTop += box.top - area.top - gap;
      else if (box.bottom > area.bottom - gap) body.scrollTop += box.bottom - area.bottom + gap;
    });
  };
  sync();
  dialog.addEventListener('focusin', sync);
  viewport?.addEventListener('resize', sync);
  viewport?.addEventListener('scroll', sync);
  window.addEventListener('resize', sync);
  return () => {
    cancelAnimationFrame(frame);
    dialog.removeEventListener('focusin', sync);
    viewport?.removeEventListener('resize', sync);
    viewport?.removeEventListener('scroll', sync);
    window.removeEventListener('resize', sync);
  };
}
