'use strict';
const cover = document.querySelector('.hero');
const float = document.querySelector('a.float');
const topbar = document.querySelector('header');
const desktop = matchMedia('(min-width: 768px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');

function updateCover(entries) {
  const out = entries.at(-1).boundingClientRect.bottom <= 0;
  topbar.classList.toggle('past-hero', out);
  if (float) {
    float.inert = !out;
    float.hidden = !out;
  }
}
function updateAlt() {
  const source = cover.querySelector('[data-wide-alt]');
  if (source) cover.querySelector('img').alt = desktop.matches ? source.dataset.wideAlt : source.parentNode.dataset.alt;
}
updateAlt();
desktop.addEventListener('change', updateAlt);
const observer = new IntersectionObserver(updateCover, {threshold:[0,0.001]});
observer.observe(cover);
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  observer.unobserve(cover);
  observer.observe(cover);
});

function modal(box, onClose) {
  const closeButton = box.querySelector('button');
  let back;
  box.addEventListener('close', () => {
    onClose?.();
    back?.setAttribute('aria-expanded', 'false');
    back?.focus({preventScroll:true});
  });
  closeButton.addEventListener('click', () => box.close());
  box.addEventListener('click', e => {
    if (e.target !== box) return;
    const r = box.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close();
  });
  box.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const controls = [...box.querySelectorAll('button:not(:disabled),a[href]')];
    const end = controls.at(-1);
    const boundary = e.shiftKey ? controls[0] : end;
    if (document.activeElement === boundary) {
      e.preventDefault();
      (e.shiftKey ? end : controls[0]).focus();
    }
  });
  return opener => {
    back = opener;
    back.setAttribute('aria-expanded', 'true');
    box.showModal();
    box.scrollTop = 0;
    closeButton.focus({preventScroll:true});
  };
}
const openMenu = modal(document.getElementById('menu'));
document.querySelector('button.toggle').addEventListener('click', e => openMenu(e.currentTarget));

const notes = document.querySelector('.reel');
if (notes) {
  const paging = document.querySelector('.paging');
  const prev = paging.querySelector('.prev'), next = paging.querySelector('.next');
  function update() {
    const {scrollLeft, clientWidth, scrollWidth} = notes;
    prev.disabled = scrollLeft <= 2;
    next.disabled = scrollLeft + clientWidth >= scrollWidth - 2;
  }
  for (const [button, direction] of [[prev,-1],[next,1]]) {
    button.addEventListener('click', () => {
      const stride = notes.children[1].offsetLeft - notes.children[0].offsetLeft;
      notes.scrollBy({left:direction*stride,behavior:still.matches?'instant':'smooth'});
    });
  }
  paging.hidden = false;
  notes.addEventListener('scroll', update, {passive:true});
  new ResizeObserver(update).observe(notes);
}

const album = document.getElementById('album');
if (album) {
  const buttons = [...document.querySelectorAll('.zoom')];
  const view = album.querySelector('.view');
  const caption = album.querySelector('p');
  let position = 0;
  function restore() {
    const photo = view.querySelector('picture');
    if (!photo) return;
    const trigger = buttons[position];
    for (const node of photo.querySelectorAll('[sizes]')) {
      node.sizes = node.dataset.originalSize;
    }
    trigger.before(photo);
  }
  const show = modal(album, restore);
  function select(index) {
    restore();
    position = (index + buttons.length) % buttons.length;
    const tile = buttons[position].closest('figure');
    const photo = tile.querySelector('picture');
    for (const node of photo.querySelectorAll('[sizes]')) {
      node.dataset.originalSize = node.sizes;
      node.sizes = '100vw';
    }
    view.append(photo);
    caption.textContent = tile.querySelector('figcaption').textContent;
  }
  buttons.forEach((button, i) => {
    button.hidden = false;
    button.addEventListener('click', () => { select(i); show(button); });
  });
  album.querySelector('.prev').addEventListener('click', () => select(position-1));
  album.querySelector('.next').addEventListener('click', () => select(position+1));
  album.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') select(position-1);
    if (event.key === 'ArrowRight') select(position+1);
  });
}
