// Comments and cafe suggestions. The prototype keeps them in this browser (localStorage); the
// app sends them to the studio API (Neon `comments`, state `pending`) and Joe approves them.
import { esc } from './data.js';

const key = (slug) => `wct-comments-${slug}`;
const load = (slug) => JSON.parse(localStorage.getItem(key(slug)) ?? '[]');

export function toast(text) {
  let el = document.getElementById('toast');
  if (!el) {
    el = Object.assign(document.createElement('p'), { id: 'toast', className: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(el.timer);
  el.timer = setTimeout(() => el.classList.remove('is-on'), 3200);
}

const MAX = 1000;
const draftKey = (slug) => `wct-draft-${slug}`;
const initial = (name) => (name.trim()[0] ?? '?').toUpperCase();
const ago = (iso) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export function commentsHTML(stop) {
  const mine = load(stop.slug);
  const draft = JSON.parse(sessionStorage.getItem(draftKey(stop.slug)) ?? '{}');
  return `<section class="comments" id="comments" aria-labelledby="comments-h">
    <header class="comments-head">
      <h2 class="display" id="comments-h">Comments <span class="comments-count" aria-label="${mine.length} comments">${mine.length}</span></h2>
      <p class="muted">Been to ${esc(stop.title)}? Tell Joe what you had.</p>
    </header>
    <ol class="comment-list" aria-live="polite">${mine.map(commentHTML).join('')}</ol>
    ${mine.length ? '' : `<div class="comments-empty"><span class="comments-empty-cup" aria-hidden="true">☕</span><p><b>No comments yet.</b> Be the first to add a note on this stop.</p></div>`}
    <form class="composer" novalidate>
      <div class="composer-row">
        <span class="avatar" aria-hidden="true">${esc(initial(draft.name ?? ''))}</span>
        <label class="composer-field composer-name">
          <span class="composer-label">Your name</span>
          <input name="name" maxlength="80" autocomplete="nickname" spellcheck="false" placeholder="Sam from Montréal…" value="${esc(draft.name ?? '')}" required aria-describedby="err-name">
          <span class="composer-error" id="err-name" hidden></span>
        </label>
      </div>
      <label class="composer-field">
        <span class="composer-label">Comment</span>
        <textarea name="body" rows="3" maxlength="${MAX}" placeholder="The flat white was silky, and I would go back for…" required aria-describedby="err-body comment-count">${esc(draft.body ?? '')}</textarea>
        <span class="composer-error" id="err-body" hidden></span>
      </label>
      <div class="composer-foot">
        <p class="composer-note"><span aria-hidden="true">✓</span> Joe reads each comment before it shows.</p>
        <span class="composer-count mono" id="comment-count">${(draft.body ?? '').length} / ${MAX}</span>
        <button class="btn primary composer-send" type="submit"><span class="composer-send-text">Post comment</span> <kbd aria-hidden="true">⌘↵</kbd></button>
      </div>
    </form>
  </section>`;
}

const commentHTML = (c) => `<li class="comment is-pending">
    <span class="avatar" aria-hidden="true">${esc(initial(c.name))}</span>
    <div class="comment-body">
      <p class="comment-meta"><b>${esc(c.name)}</b> <time datetime="${esc(c.at)}">${ago(c.at)}</time> <span class="pending-pill"><span aria-hidden="true"></span>Waiting for Joe</span></p>
      <p class="comment-text">${esc(c.body)}</p>
    </div>
  </li>`;

function showError(form, field, text) {
  const el = form.querySelector(`#err-${field}`);
  el.hidden = !text;
  el.textContent = text ?? '';
  form[field].toggleAttribute('aria-invalid', Boolean(text));
}

export function bindComments(root, stop) {
  const form = root.querySelector('.composer');
  if (!form) return;
  const avatar = form.querySelector('.avatar');
  const count = form.querySelector('.composer-count');
  const send = form.querySelector('.composer-send');
  const saveDraft = () => sessionStorage.setItem(draftKey(stop.slug), JSON.stringify({ name: form.name.value, body: form.body.value }));

  form.addEventListener('input', (e) => {
    avatar.textContent = initial(form.name.value);
    count.textContent = `${form.body.value.length} / ${MAX}`;
    count.classList.toggle('is-near', form.body.value.length > MAX - 100);
    if (e.target.name) showError(form, e.target.name, null);
    saveDraft();
  });
  // ⌘↵ or Ctrl+↵ posts from the comment field.
  form.body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    const body = form.body.value.trim();
    showError(form, 'name', name ? null : 'Add your name, so Joe knows who wrote it.');
    showError(form, 'body', body ? null : 'Write a comment first.');
    if (!name || !body) return (!name ? form.name : form.body).focus();
    send.disabled = true;
    send.querySelector('.composer-send-text').textContent = 'Posting…';
    await new Promise((r) => setTimeout(r, 450)); // The app sends it to the studio API here.
    const all = [...load(stop.slug), { name, body, at: new Date().toISOString() }];
    localStorage.setItem(key(stop.slug), JSON.stringify(all));
    root.querySelector('.comments-empty')?.remove();
    root.querySelector('.comment-list').insertAdjacentHTML('beforeend', commentHTML(all.at(-1)));
    const badge = root.querySelector('.comments-count');
    badge.textContent = String(all.length);
    badge.setAttribute('aria-label', `${all.length} comments`);
    form.body.value = '';
    count.textContent = `0 / ${MAX}`;
    saveDraft();
    send.disabled = false;
    send.querySelector('.composer-send-text').textContent = 'Post comment';
    toast('Thanks. Joe reads each comment before it shows.');
  });
}

/** The "Suggest a cafe" command: three steps in the palette (Scribe command steps). */
export function suggestCommand(tour) {
  const cities = [...new Set(tour.stops.map((s) => s.city))].sort();
  return {
    label: 'Suggest a cafe to Joe',
    steps: [
      { prompt: 'The name of the cafe' },
      { prompt: 'The city', options: (q) => cities.filter((c) => c.toLowerCase().startsWith(q.toLowerCase())).slice(0, 5) },
      { prompt: 'What should Joe order? (optional)', optional: true },
    ],
    run([name, city, order]) {
      const all = JSON.parse(localStorage.getItem('wct-suggestions') ?? '[]');
      localStorage.setItem('wct-suggestions', JSON.stringify([...all, { name, city, order, at: new Date().toISOString() }]));
      toast(`Thanks. “${name}” in ${city || 'a city'} is on Joe's list.`);
    },
  };
}
