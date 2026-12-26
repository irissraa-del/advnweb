const flower = document.querySelector('.hero-flower');
const bloom = flower.querySelector('video');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function updateBloom() {
  if (reducedMotion.matches) {
    bloom.pause();
    flower.classList.remove('has-bloom');
  } else if (bloom.ended) {
    flower.classList.add('has-bloom');
  } else {
    bloom.play().catch(() => flower.classList.remove('has-bloom'));
  }
}

bloom.addEventListener('playing', () => flower.classList.toggle('has-bloom', !reducedMotion.matches));
bloom.addEventListener('error', () => flower.classList.remove('has-bloom'));
reducedMotion.addEventListener('change', updateBloom);
updateBloom();

const trigger = document.getElementById('start-project');
const dialog = document.getElementById('project-dialog');
const form = document.getElementById('project-form');
const submit = form.querySelector('[type="submit"]');
const status = document.getElementById('form-status');
const emailLink = document.getElementById('email-project');

function showStatus(message, focus = false) {
  status.textContent = message;
  status.hidden = false;
  if (focus) status.focus();
}

if (typeof dialog.showModal === 'function') {
  trigger.addEventListener('click', event => {
    event.preventDefault();
    dialog.showModal();
  });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const data = Object.fromEntries(new FormData(form));
  const subject = encodeURIComponent('New project enquiry');
  const body = encodeURIComponent(`Name or brand: ${data.name}\nEmail: ${data.email}\n\n${data.idea}`);
  emailLink.href = `mailto:israa@advndigital.com?subject=${subject}&body=${body}`;

  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    showStatus('To send your enquiry from this local preview, use Email ADVN directly.', true);
    return;
  }

  submit.disabled = true;
  showStatus('Sending your enquiry…');
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error('Enquiry could not be sent.');
    form.reset();
    form.hidden = true;
    emailLink.hidden = true;
    showStatus('Thanks. Your enquiry has been sent.', true);
  } catch {
    showStatus('We couldn’t send your enquiry. You can send it using Email ADVN directly.', true);
  } finally {
    submit.disabled = false;
  }
});
