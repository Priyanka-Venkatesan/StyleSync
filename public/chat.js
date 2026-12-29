// Chatbot: a floating button and panel, available on every screen.
// The conversation lives only in memory. Closing the panel throws it away.

export function storeLinks(query, budget) {
  const e = encodeURIComponent(budget ? `${query} under ${budget}` : query);
  const slug = encodeURIComponent(query.toLowerCase().replace(/\s+/g, '-'));
  const box = document.createElement('div');
  box.className = 'stores';
  for (const [name, url] of [
    ['Amazon', `https://www.amazon.in/s?k=${e}`],
    ['Flipkart', `https://www.flipkart.com/search?q=${e}`],
    ['Myntra', `https://www.myntra.com/${slug}?rawQuery=${encodeURIComponent(query)}`]
  ]) {
    const a = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: name });
    a.dataset.store = name.toLowerCase();
    a.setAttribute('aria-label', `Search ${name} for ${query}`);
    box.append(a);
  }
  return box;
}

const IDEAS = ['What should I wear to a wedding?', 'Find silver jhumkas under ₹500', 'Which bag goes with a red saree?'];
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

export function initChat({ getContext, saveLooks }) {
  let history = [];
  let pending = null; // AbortController of the message being answered

  const log = el('div', { className: 'chat-log' });
  log.setAttribute('role', 'log');
  const input = el('textarea', { rows: 1, placeholder: 'Ask anything about style…', maxLength: 600 });
  input.setAttribute('aria-label', 'Message your stylist');
  const send = el('button', { type: 'submit', textContent: 'Send' });
  const form = el('form', { className: 'chat-form' }, input, send);
  const close = el('button', { type: 'button', className: 'chat-close', textContent: '✕', title: 'Close and clear chat' });
  close.setAttribute('aria-label', 'Close and clear chat');
  const panel = el('aside', { id: 'chat-panel', className: 'chat-panel', hidden: true },
    el('div', { className: 'chat-head' },
      el('div', {}, el('h2', { textContent: 'Your stylist' }), el('small', { textContent: 'Closing clears this chat' })),
      close),
    log, form);
  panel.setAttribute('aria-label', 'Chat with your stylist');
  const toggle = el('button', { type: 'button', className: 'chat-toggle', textContent: '✦ Ask your stylist' });
  toggle.setAttribute('aria-controls', 'chat-panel');
  toggle.setAttribute('aria-expanded', 'false');
  document.body.append(toggle, panel);

  const scroll = () => { log.scrollTop = log.scrollHeight; };

  function bubble(role, text) {
    const node = el('div', { className: `msg ${role}` }, el('p', { textContent: text }));
    log.append(node);
    scroll();
    return node;
  }

  function reset() {
    pending?.abort(); // a late answer must not show up in the next chat
    pending = null;
    history = [];
    input.value = '';
    send.disabled = false;
    log.replaceChildren();
    bubble('assistant', 'Hi! Ask me about outfits, colours or accessories. I can also find things on Amazon, Flipkart and Myntra.');
    log.append(el('div', { className: 'ideas' }, ...IDEAS.map(t =>
      el('button', { type: 'button', textContent: t, onclick: () => ask(t) }))));
  }

  async function ask(text) {
    const message = text.trim();
    if (!message || pending) return;
    const mine = pending = new AbortController();
    log.querySelector('.ideas')?.remove();
    log.querySelector('.msg.error')?.remove();
    const question = bubble('user', message);
    const typing = bubble('assistant typing', 'Thinking…');
    input.value = '';
    send.disabled = true;
    try {
      const context = await getContext();
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: mine.signal,
        body: JSON.stringify({ ...context, message, history })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The server did not respond.');
      if (mine !== pending) return;
      typing.remove();
      const answer = bubble('assistant', data.reply);
      for (const p of data.products || []) {
        answer.append(el('div', { className: 'product' },
          el('strong', { textContent: p.name }),
          el('small', { textContent: p.maxPrice ? `Search, under ₹${p.maxPrice}` : 'Search' }),
          storeLinks(p.query, p.maxPrice)));
      }
      history.push({ role: 'user', text: message }, { role: 'assistant', text: data.reply });
      if (data.looks && context.sessionId) {
        await saveLooks(context.sessionId, data.looks, data.budget);
        answer.append(el('small', { className: 'updated', textContent: '✓ Looks on the page updated' }));
      }
      // Show the start of a long answer, not the bottom of its links.
      log.scrollTop = question.offsetTop - log.offsetTop;
    } catch (e) {
      if (mine !== pending) return;
      typing.remove();
      question.remove();
      input.value = message; // ready to send again
      bubble('assistant error', e.message);
    } finally {
      if (mine === pending) { pending = null; send.disabled = false; }
    }
  }

  function show(open) {
    panel.hidden = !open;
    toggle.hidden = open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) { reset(); input.focus(); } else { reset(); toggle.focus(); }
  }

  toggle.onclick = () => show(true);
  close.onclick = () => show(false);
  panel.onkeydown = e => { if (e.key === 'Escape') show(false); };
  form.onsubmit = e => { e.preventDefault(); ask(input.value); };
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
  };
}
