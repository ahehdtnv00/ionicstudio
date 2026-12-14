(() => {
  'use strict';

  const EMAIL = 'ionicstudio07450@gmail.com';
  let copyOperation = 0;

  function announce(button, message) {
    const feedback = document.getElementById('contact-copy-feedback');
    if (feedback) feedback.textContent = message;
    else if (typeof toast === 'function') toast(message);
    else {
      let status = button.parentElement.querySelector('[data-email-copy-status]');
      if (!status) {
        status = document.createElement('p');
        status.className = 'contact-copy-feedback';
        status.dataset.emailCopyStatus = '';
        status.setAttribute('role', 'status');
        button.after(status);
      }
      status.textContent = message;
    }
  }

  function selectEmail(button) {
    let fallback = document.getElementById('contact-copy-fallback');
    let value = document.getElementById('contact-copy-value');
    if (!fallback || !value) {
      fallback = document.createElement('div');
      fallback.id = 'contact-copy-fallback';
      fallback.className = 'contact-copy-fallback';
      value = document.createElement('span');
      value.id = 'contact-copy-value';
      value.tabIndex = 0;
      value.setAttribute('aria-label', '복사할 이메일 주소');
      fallback.append(value);
      button.after(fallback);
    }
    value.textContent = EMAIL;
    fallback.hidden = false;
    value.focus();
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(value);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  function initEmailCopy() {
    document.querySelectorAll('[data-copy-contact="email"]').forEach(button => {
      if (button.dataset.copyReady === 'true') return;
      button.dataset.copyReady = 'true';
      button.addEventListener('click', async event => {
        event.preventDefault();
        const ticket = ++copyOperation;
        try {
          if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
          await navigator.clipboard.writeText(EMAIL);
          if (ticket !== copyOperation) return;
          const fallback = document.getElementById('contact-copy-fallback');
          if (fallback) fallback.hidden = true;
          announce(button, '이메일 주소를 복사했습니다.');
        } catch {
          if (ticket !== copyOperation) return;
          selectEmail(button);
          announce(button, '자동 복사를 사용할 수 없습니다. 아래 이메일 주소를 선택해 복사해 주세요.');
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initEmailCopy, { once: true });
  } else {
    initEmailCopy();
  }
})();
