// The text and all links remain available without JavaScript.
const deck = document.querySelector('#deck-text');
if (deck) {
  const list = deck.textContent.trim() + '\n';
  const actions = document.querySelector('.sample-tools');
  const feedback = actions.querySelector('[role="status"]');
  const download = actions.querySelector('[data-download]');
  download.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(list);
  actions.hidden = false;
  actions.querySelector('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(list);
      feedback.textContent = 'Copied. Paste into My Library.';
    } catch {
      document.querySelector('#full-deck').open = true;
      deck.focus();
      const range = document.createRange();
      range.selectNodeContents(deck);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent = 'Copy the selected list or download the text file.';
    }
  });
}

const transcripts = document.querySelectorAll('details.transcript[id]');
function showTranscript() {
  for (const section of transcripts) {
    if (location.hash === '#' + section.id) section.open = true;
  }
}
showTranscript();
window.addEventListener('hashchange', showTranscript);
for (const section of transcripts) {
  // A second click on the same fragment does not fire hashchange.
  for (const link of document.querySelectorAll('a[href="#' + section.id + '"]')) {
    link.addEventListener('click', () => { section.open = true; });
  }
}

// Some media backends download a native video even with preload="none".
// A linked poster works without JavaScript. Create the player only on request.
for (const figure of document.querySelectorAll('figure.movie')) {
  const poster = figure.querySelector('.play-film');
  const template = figure.querySelector('template');
  const language = figure.querySelector('.caption-language');
  if (!poster || !template?.content || !language) continue;

  function start(event) {
    if (event.button || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const video = template.content.querySelector('video').cloneNode(true);
    if (!video.canPlayType('video/mp4')) return;
    event.preventDefault();
    poster.removeEventListener('click', start);

    const button = document.createElement('button');
    button.className = 'caption-toggle';
    button.type = 'button';
    const status = document.createElement('span');
    status.setAttribute('aria-hidden', 'true');
    button.append('English captions ', status);
    const track = video.querySelector('track');
    video.addEventListener('error', () => {
      // Leave a normal file link and the transcript available after a playback error.
      poster.querySelector('span').textContent = 'Open MP4';
      poster.setAttribute('aria-label', 'Open MP4 for ' + video.getAttribute('aria-label'));
      button.replaceWith(language);
      video.replaceWith(poster);
    }, { once: true });
    video.addEventListener('play', () => {
      for (const other of document.querySelectorAll('figure.movie video')) {
        if (video !== other && !other.paused) other.pause();
      }
    });
    // Keep pause and five-second seeking available when the video itself
    // has keyboard focus, including on platforms with pointer-only controls.
    video.addEventListener('keydown', event => {
      if (event.target !== video || event.defaultPrevented || event.ctrlKey ||
          event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) {
          if (video.paused) video.play().catch(() => {});
          else video.pause();
        }
      } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && Number.isFinite(video.duration)) {
        event.preventDefault();
        const next = video.currentTime + (event.key === 'ArrowLeft' ? -5 : 5);
        video.currentTime = Math.max(0, Math.min(video.duration, next));
      }
    });
    poster.replaceWith(video);
    if (track?.track) {
      const sync = () => {
        const on = track.track.mode === 'showing';
        button.setAttribute('aria-pressed', String(on));
        status.textContent = on ? 'on' : 'off';
      };
      language.replaceWith(button);
      track.track.mode = 'showing';
      sync();
      video.textTracks.addEventListener('change', sync);
      button.addEventListener('click', () => {
        track.track.mode = track.track.mode === 'showing' ? 'disabled' : 'showing';
        sync();
      });
      track.addEventListener('error', () => button.replaceWith(language), { once: true });
    }
    video.focus({ preventScroll: true });
    // If autoplay policies reject this gesture, native controls remain available.
    video.play().catch(() => {});
  }
  poster.addEventListener('click', start);
}
