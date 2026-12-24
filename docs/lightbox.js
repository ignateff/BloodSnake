// Lightbox для галереи скриншотов на лендинге (docs/index.html).
// Прогрессивное улучшение: без JS ссылки на скриншоты открывают сам файл,
// как раньше. Внешних библиотек нет.
(function () {
  'use strict';

  var overlay = document.getElementById('lightbox');
  var image = document.getElementById('lightbox-img');
  var caption = document.getElementById('lightbox-caption');
  var counter = document.getElementById('lightbox-counter');
  var closeBtn = document.getElementById('lightbox-close');
  var prevBtn = document.getElementById('lightbox-prev');
  var nextBtn = document.getElementById('lightbox-next');
  if (!overlay || !image || !caption || !counter || !closeBtn || !prevBtn || !nextBtn) return;

  var figures = Array.prototype.slice.call(
    document.querySelectorAll('#screenshots .shots .shot')
  );
  var items = [];
  figures.forEach(function (figure) {
    var link = figure.querySelector('a[href]');
    var thumb = figure.querySelector('img');
    if (!link || !thumb) return;
    var text = '';
    var figcaption = figure.querySelector('figcaption');
    if (figcaption) text = figcaption.textContent.replace(/\s+/g, ' ').trim();
    items.push({
      link: link,
      src: link.getAttribute('href'),
      alt: thumb.getAttribute('alt') || text,
      caption: text || thumb.getAttribute('alt') || ''
    });
  });
  if (!items.length) return;

  var current = 0;
  var trigger = null;
  var isOpen = false;
  var previousBodyPaddingRight = '';

  function render(index) {
    current = (index + items.length) % items.length;
    var item = items[current];
    image.src = item.src;
    image.alt = item.alt;
    caption.textContent = item.caption;
    counter.textContent = (current + 1) + ' / ' + items.length;
  }

  function open(index, sourceLink) {
    if (isOpen) {
      render(index);
      return;
    }
    trigger = sourceLink || items[index].link;
    isOpen = true;
    render(index);

    // Компенсируем исчезающую полосу прокрутки, чтобы вёрстка не прыгала.
    var gap = window.innerWidth - document.documentElement.clientWidth;
    previousBodyPaddingRight = document.body.style.paddingRight;
    if (gap > 0) document.body.style.paddingRight = gap + 'px';

    document.documentElement.classList.add('lightbox-open');
    overlay.hidden = false;
    try { closeBtn.focus({ preventScroll: true }); } catch (err) { closeBtn.focus(); }
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.hidden = true;
    document.documentElement.classList.remove('lightbox-open');
    document.body.style.paddingRight = previousBodyPaddingRight;

    var target = trigger;
    trigger = null;
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
  }

  items.forEach(function (item, index) {
    item.link.addEventListener('click', function (event) {
      if (event.defaultPrevented) return;
      // Ctrl/Cmd/Shift/Alt-клик и средняя кнопка оставляют обычное поведение ссылки.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(index, item.link);
    });
  });

  prevBtn.addEventListener('click', function () { render(current - 1); });
  nextBtn.addEventListener('click', function () { render(current + 1); });
  closeBtn.addEventListener('click', close);

  // Клик по фону вне изображения, подписи и элементов управления закрывает модалку.
  overlay.addEventListener('click', function (event) {
    if (event.target === overlay || event.target === overlay.querySelector('.lightbox__figure')) close();
  });

  document.addEventListener('keydown', function (event) {
    if (!isOpen) return;
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      render(current - 1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      render(current + 1);
      return;
    }
    if (event.key !== 'Tab') return;

    // Простой focus trap по кнопкам модалки.
    var focusable = Array.prototype.slice.call(
      overlay.querySelectorAll('button:not([disabled])')
    );
    if (!focusable.length) {
      event.preventDefault();
      overlay.focus();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !overlay.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !overlay.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  });
})();
