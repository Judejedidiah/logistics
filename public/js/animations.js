(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js-anim');
  if (reduce) return;

  // Navbar drops in from the top
  var nav = document.querySelector('.nav');
  if (nav) nav.classList.add('nav-slide');

  // Content blocks to animate
  var targets = [];

  document.querySelectorAll('section').forEach(function (s) { targets.push(s); });

  var authCard = document.querySelector('.auth-card');
  if (authCard) targets.push(authCard);

  document.querySelectorAll('.dash-main > *, .admin-main > *').forEach(function (el) {
    var tag = el.tagName;
    if (tag !== 'SCRIPT' && tag !== 'STYLE') targets.push(el);
  });

  // Deduplicate
  targets = targets.filter(function (t, i) { return targets.indexOf(t) === i; });

  if (targets.length === 0) return;
  targets.forEach(function (t) { t.classList.add('reveal'); });

  var revealedCount = 0;

  function reveal(el) {
    el.classList.add('in-view');
    el.style.transitionDelay = Math.min(revealedCount * 90, 540) + 'ms';
    revealedCount++;
    setTimeout(function () { el.style.transitionDelay = ''; }, 900);
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          reveal(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    targets.forEach(function (t) { io.observe(t); });
  } else {
    targets.forEach(reveal);
  }
})();