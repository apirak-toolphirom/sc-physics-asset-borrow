(() => {
  // On GitHub Pages the system lives one folder up (../index.html); on Netlify it is copied to /app/
  if (location.hostname.endsWith('github.io') || location.protocol === 'file:') {
    document.querySelectorAll('a[data-app]').forEach(a => { a.href = '../index.html'; });
  }

  const sections = [...document.querySelectorAll('[data-section]')];
  const nav = document.getElementById('nav');
  const btnTop = document.getElementById('btnTop');
  const btnDown = document.getElementById('btnDown');
  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('menuBtn');
  const links = [...menu.querySelectorAll('a[href^="#"]')];
  const navH = () => nav.offsetHeight;

  // Index of the section currently at the top of the viewport
  const currentIndex = () => {
    const y = window.scrollY + navH() + 4;
    let idx = 0;
    sections.forEach((s, i) => { if (s.offsetTop <= y) idx = i; });
    return idx;
  };

  const goTo = (el) => {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.offsetTop - navH(), behavior: smooth ? 'smooth' : 'auto' });
  };

  // Scroll down: move to the next section after the one in view
  btnDown.addEventListener('click', () => {
    const next = sections[currentIndex() + 1];
    if (next) goTo(next);
  });

  // Top: back to the very top
  btnTop.addEventListener('click', () => {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
  });

  // Update buttons, nav shadow and active menu link while scrolling
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const atBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
    const idx = currentIndex();
    nav.classList.toggle('scrolled', y > 10);
    btnTop.classList.toggle('hide', y < window.innerHeight * 0.4);
    btnDown.classList.toggle('hide', idx >= sections.length - 1 || atBottom);
    const id = sections[idx].id;
    links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener('resize', update);
  update();

  // Mobile menu
  const setMenu = (open) => {
    menu.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
  };
  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });


  // Reveal cards on scroll
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const items = document.querySelectorAll('.card, .steps li, .hero-card, .qr-card');
    items.forEach(el => el.classList.add('reveal'));
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    items.forEach(el => io.observe(el));
  }
})();
