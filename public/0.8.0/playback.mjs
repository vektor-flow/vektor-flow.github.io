// A focused plot already has keyboard controls. Route Space to the hovered
// output first, without stealing the key from an editor or a form control.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || (event.code !== 'Space' && event.key !== ' ') ||
      event.target.isContentEditable ||
      event.target.closest('input,textarea,select,button,a,summary,[role="textbox"],[role="button"]')) return;
  const output = document.querySelector('figure[data-playback]:hover, .vf-frame:hover');
  if (!output) return;
  const controls = output.querySelector("iframe")?.contentDocument ?? output;
  const button = controls.querySelector('button[aria-keyshortcuts="Space"]:not([hidden])');
  if (!button && !output.hasAttribute('aria-busy')) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;
  if (button) button.click();
  else output.toggleAttribute('data-pause-on-load');
}, true);
