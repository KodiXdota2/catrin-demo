// Без JavaScript сайт працює: прайс видно повністю, кнопки "Подзвонити"
// ведуть до контактів, фото відкриваються як звичайні посилання.
// Кожен блок нижче незалежний: помилка в одному не ламає інші.
(function () {
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function each(selector, fn, root) {
    Array.prototype.forEach.call((root || document).querySelectorAll(selector), fn);
  }

  function safe(fn) {
    try { fn(); } catch (error) { if (window.console) console.error(error); }
  }

  // одне оновлення на кадр
  function onFrame(fn) {
    var waiting = false;
    return function () {
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(function () { waiting = false; fn(); });
    };
  }

  // ---------- вкладки прайсу ----------
  safe(function () {
    var tablist = document.querySelector('[role="tablist"]');
    if (!tablist) return;
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
    var section = tablist.closest('section');

    function select(tab) {
      tabs.forEach(function (item, index) {
        var active = item === tab;
        item.setAttribute('aria-selected', String(active));
        item.tabIndex = active ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
        if (active) tablist.style.setProperty('--tab', index);
      });
    }

    function choose(tab) {
      section.classList.add('swapped');
      select(tab);
    }

    tabs.forEach(function (tab, index) {
      var panel = document.getElementById(tab.getAttribute('aria-controls'));
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', function () { choose(tab); });
      tab.addEventListener('keydown', function (event) {
        var step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        var next = tabs[(index + step + tabs.length) % tabs.length];
        choose(next);
        next.focus();
      });
    });

    tablist.hidden = false;
    select(tabs[0]);
  });

  // ---------- категорії прайсу: відкрита тільки перша ----------
  safe(function () {
    each('.pricegrid', function (grid) {
      each('details', function (card, index) { card.open = index === 0; }, grid);
    });
  });

  // ---------- конструктори та чеки ----------
  // Свій вибір і чек на кожній вкладці, "Разом" спільний.
  // Усі назви й ціни читаються з прайсу на сторінці.
  safe(function () {
    var template = document.getElementById('check-tpl');
    if (!template || !template.content) return;

    function make(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function money(min, max) {
      return (min === max ? min : min + '–' + max) + ' грн';
    }

    function total(list) {
      return money(
        list.reduce(function (sum, item) { return sum + item.min; }, 0),
        list.reduce(function (sum, item) { return sum + item.max; }, 0));
    }

    function chosen(dir) {
      return dir.items.filter(function (item) { return item.on; });
    }

    function positions(count) {
      var last = count % 10;
      var teen = count % 100 > 10 && count % 100 < 15;
      return count + (last === 1 && !teen ? ' позиція' : last > 1 && last < 5 && !teen ? ' позиції' : ' позицій');
    }

    // цифри, що прокручуються, як на касі
    function roll(box, text) {
      while (box.children.length > text.length) box.removeChild(box.firstChild);
      while (box.children.length < text.length) box.insertBefore(make('span'), box.firstChild);
      var turns = [];
      text.split('').forEach(function (char, i) {
        var slot = box.children[i];
        if (/\d/.test(char)) {
          if (slot.className !== 'reel') {
            slot.className = 'reel';
            slot.textContent = '';
            var strip = make('span');
            for (var d = 0; d < 10; d++) strip.appendChild(make('span', '', String(d)));
            slot.appendChild(strip);
          }
          turns.push([slot.firstChild, Number(char)]);
        } else {
          slot.className = 'sign';
          slot.textContent = char;
        }
      });
      void box.offsetWidth; // нові барабани стартують з нуля
      turns.forEach(function (turn) { turn[0].style.transform = 'translateY(' + (-turn[1] * 10) + '%)'; });
    }

    var dirs = [
      { id: 'nails', title: 'Нігті', items: [] },
      { id: 'brows', title: 'Брови та вії', items: [] }
    ];
    var nails = dirs[0];
    var brows = dirs[1];
    dirs.forEach(function (dir) {
      dir.panel = document.getElementById('panel-' + dir.id);
      dir.builder = document.getElementById('build-' + dir.id);
    });

    // позиція з рядка прайсу
    function read(dir, row, prefix) {
      var label = row.querySelector('span');
      var price = row.querySelector('b').textContent;
      var numbers = price.match(/\d+/g);
      var text = label.textContent.trim();
      var todo = !!label.querySelector('.todo');
      if (todo) text = text.replace(/\s*\[УТОЧНИТЬ\]/, '');
      var item = {
        label: label,
        text: text,
        name: prefix ? prefix + (text.indexOf('довжина') > -1 ? ', ' : ': ') + text : text,
        todo: todo,
        price: price,
        min: Number(numbers[0]),
        max: Number(numbers[numbers.length - 1]),
        on: false,
        line: null,
        button: null
      };
      dir.items.push(item);
      return item;
    }

    function option(name, price, className) {
      var button = make('button', 'opt' + (className ? ' ' + className : ''));
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      var mark = make('span', 'opt__mark');
      mark.setAttribute('aria-hidden', 'true');
      var title = make('span', 'opt__name');
      title.innerHTML = name;
      button.appendChild(mark);
      button.appendChild(title);
      button.appendChild(make('span', 'opt__price', price));
      return button;
    }

    // ----- нігті: вид -> довжина -> добавки -----
    var types = [];
    var current = null; // обраний вид
    var extras = [];
    var cards = Array.prototype.slice.call(nails.panel.querySelectorAll('.pcard'));
    cards.sort(function (a, b) { return a.getAttribute('data-order') - b.getAttribute('data-order'); });

    function clearMain() {
      nails.items.forEach(function (item) { if (item.type) item.on = false; });
    }

    var variantStep = nails.builder.querySelector('[data-step="variant"]');
    var variantTitle = nails.builder.querySelector('[data-variant-title]');

    cards.forEach(function (card) {
      var rows = card.querySelectorAll('li[data-calc="main"]');
      if (!rows.length) return;
      var title = card.querySelector('h4').textContent;
      var type = { title: title, items: [] };
      Array.prototype.forEach.call(rows, function (row) {
        var same = row.querySelector('span').textContent.trim() === title;
        var item = read(nails, row, same ? '' : title);
        item.type = type;
        item.pedi = row.hasAttribute('data-pedi');
        type.items.push(item);
      });

      var many = type.items.length > 1;
      var lowest = Math.min.apply(null, type.items.map(function (item) { return item.min; }));
      type.button = option(title, many ? 'від ' + lowest + ' грн' : type.items[0].price, 'opt--type');
      nails.builder.querySelector('[data-types]').appendChild(type.button);
      type.button.addEventListener('click', function () {
        var again = current === type;
        clearMain();
        current = again ? null : type;
        if (current && !many) type.items[0].on = true;
        render();
      });

      if (many) {
        type.question = type.items[0].text.indexOf('довжина') > -1 ? 'Яка довжина?' : 'Який вид?';
        type.box = make('div', 'variants__set');
        type.box.setAttribute('role', 'group');
        type.box.setAttribute('aria-label', title);
        type.items.forEach(function (item) {
          item.button = option(item.label.innerHTML, item.price, 'opt--chip');
          item.button.addEventListener('click', function () {
            var was = item.on;
            clearMain();
            item.on = !was;
            render();
          });
          type.box.appendChild(item.button);
        });
        nails.builder.querySelector('[data-variants]').appendChild(type.box);
      }
      types.push(type);
    });

    function extraGroup(title, rows) {
      var group = { items: [] };
      group.node = make('details', 'extra');
      var summary = make('summary');
      summary.appendChild(make('span', '', title));
      group.badge = make('span', 'extra__count');
      summary.appendChild(group.badge);
      group.node.appendChild(summary);
      var list = make('div', 'opts');
      rows.forEach(function (pair) {
        var item = read(nails, pair.row, pair.prefix);
        item.pedi = pair.row.hasAttribute('data-pedi');
        item.button = option(item.label.innerHTML, item.price);
        item.button.addEventListener('click', function () { item.on = !item.on; render(); });
        list.appendChild(item.button);
        group.items.push(item);
      });
      group.node.appendChild(list);
      nails.builder.querySelector('[data-extras]').appendChild(group.node);
      extras.push(group);
    }

    // спочатку дизайн і укріплення (data-extra), решта добавок разом
    var rest = [];
    cards.forEach(function (card) {
      if (card.hasAttribute('data-extra')) return;
      each('li[data-calc="add"]', function (row) { rest.push({ row: row, prefix: '' }); }, card);
    });
    cards.filter(function (card) { return card.hasAttribute('data-extra'); })
      .sort(function (a, b) { return a.getAttribute('data-extra') - b.getAttribute('data-extra'); })
      .forEach(function (card) {
        var title = card.querySelector('h4').textContent;
        var prefix = title === 'Укріплення' ? title : '';
        extraGroup(title, Array.prototype.map.call(card.querySelectorAll('li[data-calc="add"]'), function (row) {
          return { row: row, prefix: prefix };
        }));
      });
    extraGroup('Інше', rest);

    // ----- брови та вії -----
    var notice = brows.builder.querySelector('.builder__notice');

    function toggleBrow(item) {
      item.on = !item.on;
      notice.textContent = '';
      if (item.on) {
        var removed = [];
        brows.items.forEach(function (other) {
          if (other === item || !other.on) return;
          var single = item.kind === 'brows' && other.kind === 'brows';
          var pair = item.one && other.one === item.one;
          var covered = item.kind === 'complex' && other.inComplex;
          var replaced = item.inComplex && other.kind === 'complex';
          if (single || pair || covered || replaced) other.on = false;
          if (covered) removed.push('«' + other.name + '»');
          if (replaced) notice.textContent = 'Комплекс прибрано, щоб не рахувати двічі.';
        });
        if (removed.length) notice.textContent = 'Прибрано, бо входить у комплекс: ' + removed.join(', ') + '.';
      }
      render();
    }

    each('.pcard', function (card) {
      var group = make('div', 'step');
      var title = card.querySelector('h4').textContent;
      group.appendChild(make('p', 'step__label', title));
      var list = make('div', 'opts');
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', title);
      each('li[data-calc]', function (row) {
        var item = read(brows, row, '');
        item.kind = card.getAttribute('data-kind');
        item.inComplex = row.hasAttribute('data-in-complex');
        item.one = row.getAttribute('data-one');
        item.button = option(item.label.innerHTML, item.price);
        item.button.addEventListener('click', function () { toggleBrow(item); });
        list.appendChild(item.button);
      }, card);
      group.appendChild(list);
      brows.builder.querySelector('[data-groups]').appendChild(group);
    }, brows.panel);

    // ----- чеки -----
    var sheet = document.getElementById('check-sheet');
    var hasDialog = typeof HTMLDialogElement === 'function';
    var cart = document.querySelector('.cart');
    var live = document.getElementById('order-live');

    function message() {
      var text = ['Beauty Studio «Catrin»'];
      var all = [];
      dirs.forEach(function (dir) {
        var list = chosen(dir);
        if (!list.length) return;
        all = all.concat(list);
        text.push(dir.title + ':');
        list.forEach(function (item) {
          text.push('• ' + item.name + (item.todo ? ' [УТОЧНИТЬ]' : '') + ' — ' + money(item.min, item.max));
        });
      });
      text.push('Разом: ' + total(all), 'Орієнтовно. Точну вартість скаже майстер');
      return text.join('\n');
    }

    function copying(check) {
      var button = check.querySelector('[data-copy]');
      var status = check.querySelector('.receipt__status');
      var manual = check.querySelector('.receipt__manual');

      function done() {
        status.textContent = 'Скопійовано. Вставте текст у direct.';
      }

      function fallback(text) {
        manual.value = text;
        manual.hidden = false;
        manual.focus();
        manual.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
        if (ok) {
          manual.hidden = true;
          button.focus();
          done();
        } else {
          status.textContent = 'Не вдалося скопіювати. Виділіть текст нижче та скопіюйте вручну.';
        }
      }

      button.addEventListener('click', function () {
        var text = message();
        if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback(text);
        navigator.clipboard.writeText(text).then(done, function () { fallback(text); });
      });
    }

    dirs.forEach(function (dir) {
      var check = template.content.firstElementChild.cloneNode(true);
      dir.check = check;
      check.setAttribute('aria-label', 'Чек: ' + dir.title);
      check.querySelector('.receipt__dir').textContent = dir.title;
      // номери беруться з кнопок дзвінка під прайсом кожної вкладки
      dir.calls = dirs.map(function (other) {
        var call = other.panel.querySelector('.panel__cta .call').cloneNode(true);
        check.querySelector('.receipt__calls').appendChild(call);
        return call;
      });
      copying(check);

      var order = make('div', 'order');
      var main = make('div', 'order__main');
      dir.panel.insertBefore(order, dir.builder);
      main.appendChild(dir.builder);
      main.appendChild(dir.panel.querySelector('.pricegrid'));
      order.appendChild(main);
      order.appendChild(check);
      dir.home = order;
    });

    // прибрати рядок хрестиком
    function remove(dir, item) {
      var buttons = Array.prototype.slice.call(dir.check.querySelectorAll('.receipt__x'));
      var index = buttons.indexOf(item.line.querySelector('.receipt__x'));
      item.on = false;
      if (item.type) current = null;
      notice.textContent = '';
      render();
      dir.check.querySelector('.receipt__status').textContent = 'Прибрано: ' + item.name;
      var next = dir.check.querySelectorAll('.receipt__x');
      var target = next[Math.min(index, next.length - 1)] || dir.check.querySelector('[data-copy]:not(:disabled)');
      if (!target) target = sheet.open ? sheet.querySelector('.close') : dir.builder.querySelector('.opt');
      target.focus();
    }

    function line(dir, item) {
      var row = make('li');
      var name = make('span', '', item.name + ' ');
      if (item.todo) name.appendChild(make('span', 'todo', '[УТОЧНИТЬ]'));
      var button = make('button', 'receipt__x', '×');
      button.type = 'button';
      button.setAttribute('aria-label', 'Прибрати: ' + item.name);
      button.addEventListener('click', function () { remove(dir, item); });
      row.appendChild(name);
      row.appendChild(make('b', '', money(item.min, item.max)));
      row.appendChild(button);
      return row;
    }

    function part(node, label, list) {
      node.hidden = !list;
      if (!list) return;
      node.firstElementChild.textContent = label;
      node.lastElementChild.textContent = total(list);
    }

    function render() {
      // "Складні стопи" доступні лише разом з педикюром
      var pedi = nails.items.some(function (item) { return item.type && item.pedi && item.on; });
      nails.items.forEach(function (item) {
        if (item.type || !item.pedi) return;
        item.button.hidden = !pedi;
        if (!pedi) item.on = false;
      });

      types.forEach(function (type) {
        type.button.setAttribute('aria-pressed', String(current === type));
        if (type.box) type.box.hidden = current !== type;
      });
      variantStep.hidden = !current || !current.box;
      if (current && current.box) variantTitle.textContent = current.question;
      extras.forEach(function (group) {
        var count = group.items.filter(function (item) { return item.on; }).length;
        group.badge.textContent = count ? 'обрано: ' + count : '';
      });

      var all = [];
      dirs.forEach(function (dir) { all = all.concat(chosen(dir)); });
      var grand = total(all);

      dirs.forEach(function (dir) {
        var lines = dir.check.querySelector('.receipt__lines');
        var previous = null;
        dir.items.forEach(function (item) {
          if (item.button) item.button.setAttribute('aria-pressed', String(item.on));
          if (!item.on) {
            if (item.line) lines.removeChild(item.line);
            item.line = null;
            return;
          }
          if (!item.line) {
            item.line = line(dir, item);
            lines.insertBefore(item.line, previous ? previous.nextSibling : lines.firstChild);
          }
          previous = item.line;
        });

        var check = dir.check;
        var own = chosen(dir);
        var other = dirs[dir === nails ? 1 : 0];
        var others = chosen(other);
        check.querySelector('.receipt__empty').hidden = own.length > 0;
        part(check.querySelector('[data-own]'), 'Підсумок', own.length && others.length ? own : null);
        part(check.querySelector('[data-other]'), other.title, others.length ? others : null);
        roll(check.querySelector('[data-sum]'), grand);
        check.querySelector('[data-sum-text]').textContent = grand;
        dirs.forEach(function (item, i) { dir.calls[i].hidden = !chosen(item).length; });
        check.querySelector('[data-copy]').disabled = !all.length;
        check.querySelector('.receipt__status').textContent = '';
        check.querySelector('.receipt__manual').hidden = true;
      });

      cart.hidden = !all.length;
      cart.parentNode.classList.toggle('has-cart', all.length > 0);
      roll(cart.querySelector('[data-sum]'), grand);
      cart.querySelector('[data-sum-text]').textContent = 'Разом ' + grand;
      cart.querySelector('[data-count]').textContent = positions(all.length);
      live.textContent = all.length ? 'Разом ' + grand + ', ' + positions(all.length) : '';
    }

    // плашка на телефоні відкриває чек відкритої вкладки
    var shown = null;
    cart.addEventListener('click', function () {
      var dir = dirs.filter(function (item) { return !item.panel.hidden; })[0] ||
        dirs.filter(function (item) { return chosen(item).length; })[0];
      if (!hasDialog) {
        dir.check.scrollIntoView();
        return;
      }
      shown = dir;
      sheet.querySelector('.sheet__body').appendChild(dir.check);
      sheet.showModal();
    });

    if (hasDialog) {
      sheet.addEventListener('click', function (event) {
        if (event.target === sheet) sheet.close();
      });
      sheet.addEventListener('close', function () {
        if (shown && !sheet.open) shown.home.appendChild(shown.check);
      });
      var wide = window.matchMedia('(min-width: 900px)');
      var leave = function () { if (wide.matches && sheet.open) sheet.close(); };
      if (wide.addEventListener) wide.addEventListener('change', leave);
      else wide.addListener(leave);
    } else {
      document.documentElement.classList.add('no-dialog');
      cart.removeAttribute('aria-haspopup');
    }

    dirs.forEach(function (dir) { dir.builder.hidden = false; });
    render();
  });

  // підсвічування ціни дотиком
  safe(function () {
    each('.pcard li', function (row) {
      row.addEventListener('click', function () {
        var was = row.classList.contains('on');
        each('li.on', function (other) { other.classList.remove('on'); }, row.parentNode);
        row.classList.toggle('on', !was);
      });
    });
  });

  // ---------- мазок під заголовками ----------
  safe(function () {
    each('.section__head h2', function (title) {
      title.insertAdjacentHTML('afterend',
        '<svg class="stroke" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">' +
        '<path pathLength="1" d="M5 15C62 5 132 4 192 10S268 17 295 7"/>' +
        '<path pathLength="1" d="M34 21C98 15 170 16 262 19"/></svg>');
    });
  });

  // ---------- вибір номера і перегляд фото ----------
  safe(function () {
    if (typeof HTMLDialogElement !== 'function') return;

    var sheet = document.getElementById('call-sheet');
    each('[data-call]', function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        sheet.showModal();
      });
    });
    sheet.addEventListener('click', function (event) {
      // клік по затемненню або по номеру закриває вікно
      if (event.target === sheet || event.target.closest('a')) sheet.close();
    });

    var zoom = document.getElementById('zoom');
    var image = document.getElementById('zoom-img');

    // фото "виростає" з мініатюри
    function grow(from) {
      image.style.opacity = '';
      if (!zoom.open || !image.animate) return;
      var to = image.getBoundingClientRect();
      if (!to.width) return;
      var scale = from.width / to.width;
      image.animate([
        { transform: 'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px) scale(' + scale + ')', opacity: .4 },
        { transform: 'none', opacity: 1 }
      ], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }

    each('[data-zoom]', function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        var from = link.getBoundingClientRect();
        image.src = link.getAttribute('href');
        image.alt = link.querySelector('img').alt;
        zoom.showModal();
        if (calm || !image.decode) return;
        image.style.opacity = '0';
        image.decode().then(function () { grow(from); }, function () { image.style.opacity = ''; });
      });
    });
    zoom.addEventListener('click', function () { zoom.close(); });
  });

  // ---------- галерея-віяло ----------
  safe(function () {
    var strip = document.querySelector('.gallery--nails');
    if (!strip) return;
    var tiles = Array.prototype.slice.call(strip.children);

    function fan() {
      if (calm) return;
      var middle = strip.scrollLeft + strip.clientWidth / 2;
      tiles.forEach(function (tile) {
        var d = (tile.offsetLeft + tile.offsetWidth / 2 - middle) / tile.offsetWidth;
        d = Math.max(-2, Math.min(2, d));
        var far = Math.abs(d);
        tile.style.transform = 'translateY(' + (far * 18).toFixed(1) + 'px) rotate(' + (d * 5).toFixed(2) + 'deg) scale(' + (1 - far * .07).toFixed(3) + ')';
      });
    }

    function current() {
      var middle = strip.scrollLeft + strip.clientWidth / 2;
      var best = 0;
      tiles.forEach(function (tile, i) {
        var gap = Math.abs(tile.offsetLeft + tile.offsetWidth / 2 - middle);
        var bestGap = Math.abs(tiles[best].offsetLeft + tiles[best].offsetWidth / 2 - middle);
        if (gap < bestGap) best = i;
      });
      return best;
    }

    function positionOf(index) {
      return tiles[index].offsetLeft + tiles[index].offsetWidth / 2 - strip.clientWidth / 2;
    }

    var nav = document.createElement('div');
    nav.className = 'gallery__nav';
    [[-1, '‹', 'Попереднє фото'], [1, '›', 'Наступне фото']].forEach(function (item) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = item[1];
      button.setAttribute('aria-label', item[2]);
      button.addEventListener('click', function () {
        var next = (current() + item[0] + tiles.length) % tiles.length;
        strip.scrollTo({ left: positionOf(next), behavior: calm ? 'auto' : 'smooth' });
      });
      nav.appendChild(button);
    });
    strip.parentNode.insertBefore(nav, strip.nextSibling);
    strip.classList.add('has-nav');

    // стартуємо з середини, щоб віяло було з обох боків
    strip.scrollLeft = positionOf(window.innerWidth >= 900 ? 2 : 1);
    fan();
    strip.addEventListener('scroll', onFrame(fan), { passive: true });
    window.addEventListener('resize', onFrame(fan));
  });

  // ---------- паралакс арок і шлях "як нас знайти" ----------
  safe(function () {
    if (calm) return;
    var hero = document.querySelector('.hero');
    var arches = document.querySelectorAll('.arch');
    var speeds = [.1, -.06, .18];
    var trail = document.querySelector('.trail');
    var steps = trail ? trail.querySelectorAll('li') : [];

    function update() {
      var y = window.pageYOffset;
      if (hero && y < hero.offsetTop + hero.offsetHeight) {
        // на телефоні фото стоять над текстом, тому рух менший
        var depth = window.innerWidth >= 900 ? 1 : .3;
        for (var i = 0; i < arches.length; i++) {
          arches[i].style.transform = 'translate3d(0,' + (y * depth * speeds[i % speeds.length]).toFixed(1) + 'px,0)';
        }
      }
      if (!trail) return;
      var box = trail.getBoundingClientRect();
      var done = Math.max(0, Math.min(1, (window.innerHeight * .72 - box.top) / box.height));
      trail.style.setProperty('--cut', ((1 - done) * 100).toFixed(1) + '%');
      for (var s = 0; s < steps.length; s++) {
        steps[s].classList.toggle('lit', done * box.height > steps[s].offsetTop + 24);
      }
    }

    var request = onFrame(update);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  });

  // ---------- поява під час прокручування ----------
  safe(function () {
    if (calm || !('IntersectionObserver' in window)) return;

    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        seen.unobserve(entry.target);
      });
    });
    each('.drip, .section__head, .hair, .gallery__title, .gallery--nails, .gallery--brows .tile, .route li, .phones li, .visit, .footer__name', function (element) {
      seen.observe(element);
    });

    // поза екраном перший блок не анімується (бережемо батарею)
    var hero = document.querySelector('.hero');
    new IntersectionObserver(function (entries) {
      hero.classList.toggle('paused', !entries[0].isIntersecting);
    }).observe(hero);
  });
})();
