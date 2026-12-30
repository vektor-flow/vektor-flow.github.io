const menu = document.querySelector('.site-menu');
const wide = matchMedia('(min-width: 860px)');
function layout() { menu.open = wide.matches; }
layout();
wide.addEventListener('change', layout);
document.addEventListener('pointerdown', event => {
  if (!wide.matches && !menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (!wide.matches && menu.open && event.key === 'Escape') {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
