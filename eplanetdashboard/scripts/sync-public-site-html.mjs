import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const frontendRoot = path.resolve(__dirname, '..')
const sourceDir = path.resolve(frontendRoot, '..', 'final project')
const outDir = path.resolve(frontendRoot, 'src', 'features', 'website', 'html')

const PAGES = [
  { file: 'index.html', route: '/', destination: '' },
  { file: 'australia.html', route: '/australia', destination: 'Australia' },
  { file: 'canada.html', route: '/canada', destination: 'Canada' },
  { file: 'uk.html', route: '/uk', destination: 'United Kingdom' },
  { file: 'usa.html', route: '/usa', destination: 'United States' },
  { file: 'newzealand.html', route: '/newzealand', destination: 'New Zealand' },
  { file: 'europe.html', route: '/europe', destination: 'Europe' },
  { file: 'team.html', route: '/team', destination: '' },
  { file: 'mission-vision.html', route: '/mission-vision', destination: '' },
  { file: 'privacy.html', route: '/privacy', destination: '' },
  { file: 'terms.html', route: '/terms', destination: '' },
]

const INTERNAL_ROUTE_MAP = new Map([
  ['index.html', '/'],
  ['untitled-1.html', '/'],
  ['home.html', '/'],
  ['australia.html', '/australia'],
  ['canada.html', '/canada'],
  ['uk.html', '/uk'],
  ['usa.html', '/usa'],
  ['newzealand.html', '/newzealand'],
  ['europe.html', '/europe'],
  ['team.html', '/team'],
  ['mission-vision.html', '/mission-vision'],
  ['privacy.html', '/privacy'],
  ['terms.html', '/terms'],
])

function buildBridgeScript(defaultDestination) {
  return `
    <!-- DreamSky CRM Bridge (Single Auth, React Router Sync & Real Inquiry Submission) -->
    <script id="dreamsky-site-bridge">
      (function () {
        var DEFAULT_DESTINATION = ${JSON.stringify(defaultDestination || '')};
        var currentAuthState = { isAuthenticated: false, dashboardPath: '/dashboard/super-admin' };
        var PARENT_ORIGIN = (function () {
          try {
            if (window.parent && window.parent.location && window.parent.location.origin && window.parent.location.origin !== 'null') {
              return window.parent.location.origin;
            }
          } catch (_) {}
          return '*';
        })();

        function postToParent(payload) {
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage(payload, PARENT_ORIGIN || '*');
            }
          } catch (_) {}
        }

        function updateLoginButtons(state) {
          currentAuthState = state || currentAuthState;
          var btns = document.querySelectorAll('button[onclick*="openAuthModal"]');
          btns.forEach(function (btn) {
            var oc = btn.getAttribute('onclick') || '';
            if (oc.indexOf("'login'") === -1 && oc.indexOf('"login"') === -1) return;
            if (currentAuthState.isAuthenticated) {
              btn.innerHTML = '<i class="fas fa-columns text-sm"></i> Go to Dashboard';
              btn.setAttribute('title', 'Return to CRM Dashboard');
            } else {
              btn.innerHTML = '<i class="fas fa-user-circle text-sm"></i> Login';
              btn.setAttribute('title', 'Sign in to DreamSky CRM');
            }
          });
        }

        window.openAuthModal = function (tab) {
          var t = String(tab || 'login').toLowerCase();
          if (t === 'login') {
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            postToParent({
              type: 'DREAMSKY_NAVIGATE',
              to: currentAuthState.isAuthenticated
                ? (currentAuthState.dashboardPath || '/dashboard/super-admin')
                : '/login',
            });
            return;
          }
          postToParent({
            type: 'DREAMSKY_OPEN_CONSULTATION',
            destination: DEFAULT_DESTINATION || '',
          });
        };

        window.closeAuthModal = function () {};
        window.switchAuthTab = function () {};

        // Intercept internal navigation links so React Router handles page transitions smoothly
        document.addEventListener('click', function (e) {
          var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!anchor) return;
          var href = anchor.getAttribute('href') || '';
          if (!href || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:') || href.startsWith('tel:')) {
            return;
          }

          // Pure hash link on current page
          if (href.startsWith('#')) {
            e.preventDefault();
            var targetId = href.slice(1);
            var el = targetId ? document.getElementById(targetId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            return;
          }

          if (href.startsWith('/')) {
            e.preventDefault();
            var menu2 = document.getElementById('mobileMenu');
            var overlay2 = document.getElementById('mobileOverlay');
            if (menu2) menu2.classList.remove('open');
            if (overlay2) overlay2.classList.remove('active');
            document.body.style.overflow = '';

            var parts = href.split('#');
            var targetPath = parts[0] || '/';
            var targetHash = parts[1] ? '#' + parts[1] : '';
            if (targetPath === window.__DREAMSKY_ROUTE__ && targetHash) {
              var hashEl = document.getElementById(targetHash.slice(1));
              if (hashEl) {
                hashEl.scrollIntoView({ behavior: 'smooth' });
                return;
              }
            }
            postToParent({ type: 'DREAMSKY_NAVIGATE', to: href });
          }
        });

        function showFormStatus(form, ok, text) {
          var box = form.querySelector('.dreamsky-form-status');
          if (!box) {
            box = document.createElement('div');
            box.className = 'dreamsky-form-status';
            box.style.marginTop = '10px';
            box.style.padding = '10px 12px';
            box.style.borderRadius = '12px';
            box.style.fontSize = '12px';
            box.style.fontWeight = '600';
            form.appendChild(box);
          }
          box.textContent = text;
          box.style.background = ok ? '#ECFDF5' : '#FEF2F2';
          box.style.color = ok ? '#065F46' : '#991B1B';
          box.style.border = ok ? '1px solid #A7F3D0' : '1px solid #FECACA';
        }

        function attachRealInquiryHandler(form) {
          if (!form || form.dataset.dreamskyBound === '1') return;
          form.dataset.dreamskyBound = '1';
          form.addEventListener('submit', async function (e) {
            e.preventDefault();
            var submitBtn = form.querySelector('button[type="submit"]');
            var originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

            var nameEl = form.querySelector('#name, input[type="text"]');
            var emailEl = form.querySelector('#email, input[type="email"]');
            var phoneEl = form.querySelector('#phone, input[type="tel"]');
            var selectEl = form.querySelector('#countrySelect, select');
            var msgEl = form.querySelector('#message, textarea');

            var name = nameEl ? String(nameEl.value || '').trim() : '';
            var phone = phoneEl ? String(phoneEl.value || '').trim() : '';
            var email = emailEl ? String(emailEl.value || '').trim() : '';
            var rawSelect = selectEl ? String(selectEl.value || '').trim() : '';
            var preferredCountry = DEFAULT_DESTINATION || rawSelect || '';
            var rawMsg = msgEl ? String(msgEl.value || '').trim() : '';
            var notesParts = [];
            if (DEFAULT_DESTINATION && rawSelect) {
              notesParts.push('Degree Level: ' + rawSelect);
            }
            if (rawMsg) notesParts.push(rawMsg);
            var message = notesParts.join(' | ') || ('Consultation request for ' + (preferredCountry || 'study abroad'));

            if (!name || !phone) {
              showFormStatus(form, false, 'Please fill in both your name and phone number.');
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.style.opacity = '0.7';
              submitBtn.textContent = 'Submitting...';
            }

            try {
              var res = await fetch('/api/public/inquiry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: name,
                  phone: phone,
                  email: email || undefined,
                  preferredCountry: preferredCountry || undefined,
                  message: message,
                }),
              });
              var json = {};
              try { json = await res.json(); } catch (_) {}
              if (!res.ok) {
                throw new Error((json && json.message) || 'Could not submit inquiry. Please try again.');
              }
              form.reset();
              showFormStatus(form, true, 'Thank you! Our senior counselor will contact you within 24 hours.');
            } catch (err) {
              showFormStatus(form, false, (err && err.message) || 'Submission failed. Please try again.');
            } finally {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.style.opacity = '';
                submitBtn.innerHTML = originalBtnHtml;
              }
            }
          });
        }

        function initForms() {
          var contactForm = document.getElementById('contactForm');
          if (contactForm) attachRealInquiryHandler(contactForm);
          document.querySelectorAll('form[data-dreamsky-inquiry-form="true"]').forEach(attachRealInquiryHandler);
        }

        window.addEventListener('message', function (event) {
          if (event.source !== window.parent) return;
          if (PARENT_ORIGIN !== '*' && event.origin !== PARENT_ORIGIN) return;
          var data = event.data || {};
          if (data.type === 'DREAMSKY_AUTH_STATE') {
            updateLoginButtons(data);
          } else if (data.type === 'DREAMSKY_SCROLL_HASH' && data.hash) {
            var targetId = String(data.hash).replace(/^#/, '');
            var target = targetId ? document.getElementById(targetId) : null;
            if (target) {
              setTimeout(function () {
                target.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }
          }
        });

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initForms);
        } else {
          initForms();
        }
        postToParent({ type: 'DREAMSKY_IFRAME_READY' });
      })();
    </script>`
}

function rewriteInternalLinks(html) {
  return html.replace(/<a\b([^>]*?)href=(["'])([^"']+)\2([^>]*)>/gi, (full, before, quote, rawHref, after) => {
    const trimmed = rawHref.trim()
    if (/^(https?:|mailto:|tel:|#)/i.test(trimmed)) {
      return full
    }

    // Handle ./foo.html, foo.html, Untitled-1.html#contact, etc.
    const clean = trimmed.replace(/^\.\//, '')
    const [filePart, hashPart] = clean.split('#')
    const mapped = INTERNAL_ROUTE_MAP.get(filePart.toLowerCase())
    if (!mapped) {
      return full
    }

    const nextHref = hashPart ? `${mapped}#${hashPart}` : mapped
    const cleanedAttrs = `${before} href=${quote}${nextHref}${quote}${after}`
      .replace(/\s+target=(["'])_blank\1/gi, '')
      .replace(/\s+rel=(["'])noopener noreferrer\1/gi, '')
    return `<a${cleanedAttrs}>`
  })
}

function sanitizeHtml(rawHtml, page) {
  let html = rawHtml

  // 1. Ensure <base href="/" /> is inside <head> so ./assets/... resolves from public/
  html = html.replace(/<head([^>]*)>/i, '<head$1>\n    <base href="/" />')

  // 2. Rewrite internal .html hrefs to React Router paths & drop target="_blank"
  html = rewriteInternalLinks(html)

  // 3. Remove any hardcoded alert handler on #contactForm in index.html
  html = html.replace(
    /\/\/\s*---\s*8\.\s*Contact Form Submission[\s\S]*?document\.getElementById\('contactForm'\)\.addEventListener\([\s\S]*?\}\);\s*/m,
    ''
  )

  // 4. Replace inline alert onsubmit handlers on destination advisor forms
  html = html.replace(
    /onsubmit="event\.preventDefault\(\);\s*alert\([^"]*\);?"/gi,
    'data-dreamsky-inquiry-form="true"'
  )

  // 5. Remove the duplicate AUTH MODAL markup & script block (up to Header Glass Scroll Listener)
  const authCommentIdx = html.search(/<!--\s*=+\s*AUTH MODAL|AUTHENTICATION MODAL/i)
  const headerScrollIdx = html.indexOf('<!-- Header Glass Scroll Listener')
  if (authCommentIdx === -1 || headerScrollIdx === -1 || headerScrollIdx <= authCommentIdx) {
    throw new Error(`Could not locate clean AUTH MODAL boundary in ${page.file}`)
  }
  // Step back to start of the comment block containing AUTH MODAL / AUTHENTICATION MODAL
  const blockStart = html.lastIndexOf('<!--', authCommentIdx)
  html = html.slice(0, blockStart) + '\n' + html.slice(headerScrollIdx)

  // 6. Safety assertions: zero duplicate auth remnants allowed
  for (const forbidden of ['authModal', 'handleAuthSubmit', 'demo-access-token', 'authFormLogin', 'authFormSignup']) {
    if (html.includes(forbidden)) {
      throw new Error(`Sanitization failed in ${page.file}: forbidden token "${forbidden}" still present`)
    }
  }

  // 7. Inject bridge script + route constant right before </body>
  const routeBanner = `\n    <script>window.__DREAMSKY_ROUTE__ = ${JSON.stringify(page.route)};</script>${buildBridgeScript(page.destination)}\n`
  if (!html.includes('</body>')) {
    throw new Error(`Missing </body> in ${page.file}`)
  }
  html = html.replace('</body>', `${routeBanner}</body>`)

  return html
}

fs.mkdirSync(outDir, { recursive: true })

for (const page of PAGES) {
  const srcPath = path.join(sourceDir, page.file)
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source file: ${srcPath}`)
  }
  const raw = fs.readFileSync(srcPath, 'utf8')
  const sanitized = sanitizeHtml(raw, page)
  const destPath = path.join(outDir, page.file)
  fs.writeFileSync(destPath, sanitized, 'utf8')
  console.log(`Synced ${page.file} -> ${path.relative(frontendRoot, destPath)} (${(sanitized.length / 1024).toFixed(1)} KB)`)
}
