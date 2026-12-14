(() => {
  'use strict';

  const CONTACT = {
    email: 'ionicstudio07450@gmail.com',
    phone: '010-5094-8342'
  };
  const TYPES = {
    collaboration: '협업',
    project: '프로젝트',
    work: '제작 의뢰',
    research: '연구',
    other: '기타'
  };
  const MAILTO_LIMIT = 1800;

  function initContact() {
    const form = document.getElementById('inquiry-form');
    if (!form || form.dataset.contactReady === 'true') return;

    // Keep the static form from navigating even if its enhancement is incomplete.
    form.addEventListener('submit', event => event.preventDefault());

    const type = document.getElementById('inquiry-type');
    const name = document.getElementById('inquiry-name');
    const email = document.getElementById('inquiry-email');
    const subject = document.getElementById('inquiry-subject');
    const message = document.getElementById('inquiry-message');
    const feedback = document.getElementById('inquiry-feedback');
    const copyButton = document.getElementById('inquiry-copy');
    const draftPanel = document.getElementById('inquiry-draft');
    const draftText = document.getElementById('inquiry-draft-text');
    const mailLink = document.getElementById('inquiry-open-mail');
    const enhanced = document.getElementById('inquiry-enhanced');
    if (![type, name, email, subject, message, feedback, copyButton,
      draftPanel, draftText, mailLink, enhanced].every(Boolean)) return;

    let operation = 0;
    let currentDraft = null;
    const fields = [type, name, email, subject, message];
    const announce = text => { feedback.textContent = text; };

    function clearDraft() {
      operation += 1;
      currentDraft = null;
      draftText.value = '';
      draftPanel.hidden = true;
      mailLink.removeAttribute('href');
      fields.forEach(field => field.setCustomValidity(''));
      announce('');
    }

    async function copyToClipboard(text) {
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) return false;
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    }

    function selectDraft(text) {
      announce(text);
      draftText.focus();
      draftText.select();
      draftText.setSelectionRange(0, draftText.value.length);
    }

    // Preserve valid Unicode, including emoji, if a pasted value has a stray surrogate.
    function encode(text) {
      const wellFormed = Array.from(text, character => {
        const code = character.codePointAt(0);
        return code >= 0xD800 && code <= 0xDFFF ? '\uFFFD' : character;
      }).join('');
      return encodeURIComponent(wellFormed);
    }

    function prepareDraft() {
      type.setCustomValidity(Object.prototype.hasOwnProperty.call(TYPES, type.value)
        ? '' : '문의 유형을 선택해 주세요.');
      [name, email, subject, message].forEach(field => {
        let error = field.value.trim() ? '' : '내용을 입력해 주세요.';
        if (field.maxLength >= 0 && field.value.length > field.maxLength) {
          error = `${field.maxLength}자 이내로 입력해 주세요.`;
        }
        field.setCustomValidity(error);
      });
      if (!form.reportValidity()) {
        announce('입력 항목을 확인해 주세요.');
        return null;
      }

      const category = type.options[type.selectedIndex]?.textContent.trim() || TYPES[type.value];
      const heading = `[IonicStudio / ${category}] ${subject.value.trim()}`;
      const body = [
        `이름: ${name.value.trim()}`,
        `회신 이메일: ${email.value.trim()}`,
        `문의 유형: ${category}`,
        '',
        '문의 내용:',
        message.value
      ].join('\n');
      const fullText = `받는 사람: ${CONTACT.email}\n제목: ${heading}\n\n${body}`;
      const subjectOnly = `mailto:${CONTACT.email}?subject=${encode(heading)}`;
      const fullMailto = `${subjectOnly}&body=${encode(body.replace(/\r\n|\r|\n/g, '\r\n'))}`;
      const isLong = fullMailto.length > MAILTO_LIMIT;
      return { body, fullText, isLong, href: isLong ? subjectOnly : fullMailto };
    }

    function showDraft(draft) {
      currentDraft = draft;
      draftText.value = draft.fullText;
      mailLink.setAttribute('href', draft.href);
      draftPanel.hidden = false;
    }

    function openMail(draft) {
      try {
        window.location.assign(draft.href);
      } catch {
        announce('아래 메일 링크를 눌러 주세요. 문의 내용은 아래에서 확인하고 복사할 수 있습니다.');
        mailLink.focus();
      }
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const ticket = ++operation;
      const draft = prepareDraft();
      if (!draft) return;
      showDraft(draft);

      if (!draft.isLong) {
        announce('메일 앱에서 전송을 완료해 주세요. 앱이 열리지 않으면 아래 메일 링크를 눌러 주세요.');
        openMail(draft);
        return;
      }

      announce('문의 본문을 복사하는 중입니다. 메일 앱에는 받는 사람과 제목을 넣어 드립니다.');
      const copied = await copyToClipboard(draft.body);
      if (ticket !== operation) return;
      if (!copied) {
        selectDraft('자동 복사를 사용할 수 없습니다. 아래 내용을 직접 복사한 뒤 메일 링크를 눌러 본문에 붙여넣어 주세요.');
        return;
      }

      // Clipboard access is asynchronous; do not rely on a lost click activation.
      if (navigator.userActivation?.isActive) {
        announce('문의 본문을 복사했습니다. 메일 본문에 붙여넣고 메일 앱에서 전송해 주세요. 앱이 열리지 않으면 아래 메일 링크를 눌러 주세요.');
        openMail(draft);
      } else {
        announce('문의 본문을 복사했습니다. 아래 메일 링크를 눌러 본문에 붙여넣고 전송해 주세요.');
        mailLink.focus();
      }
    });

    copyButton.addEventListener('click', async event => {
      event.preventDefault();
      const ticket = ++operation;
      const draft = prepareDraft();
      if (!draft) return;
      showDraft(draft);
      announce('문의 내용을 복사하는 중입니다.');
      const copied = await copyToClipboard(draft.fullText);
      if (ticket !== operation) return;
      if (copied) {
        announce('받는 사람, 제목, 문의 내용을 복사했습니다. 원하는 메일 앱에 붙여넣어 전송해 주세요.');
      } else {
        selectDraft('자동 복사를 사용할 수 없습니다. 아래 선택된 내용을 직접 복사해 주세요.');
      }
    });

    mailLink.addEventListener('click', event => {
      if (!currentDraft) {
        event.preventDefault();
        return;
      }
      operation += 1;
      announce(currentDraft.isLong
        ? '아래 문의 내용을 메일 본문에 붙여넣고, 메일 앱에서 전송해 주세요.'
        : '메일 앱에서 전송을 완료해 주세요.');
      // Allow the real anchor click so the browser retains user activation.
    });

    document.querySelectorAll('[data-copy-contact]').forEach(button => {
      const kind = button.dataset.copyContact;
      if (!Object.prototype.hasOwnProperty.call(CONTACT, kind)) return;
      button.addEventListener('click', async event => {
        event.preventDefault();
        const ticket = ++operation;
        const label = kind === 'email' ? '이메일 주소' : '전화번호';
        const copied = await copyToClipboard(CONTACT[kind]);
        if (ticket !== operation) return;
        const notice = copied
          ? `${label}를 복사했습니다.`
          : `자동 복사를 사용할 수 없습니다. ${label} ${CONTACT[kind]}를 직접 선택해 복사해 주세요.`;
        announce(notice);
        if (typeof toast === 'function') toast(notice);
      });
    });

    form.addEventListener('input', clearDraft);
    form.addEventListener('change', clearDraft);
    form.addEventListener('reset', clearDraft);
    clearDraft();
    draftText.readOnly = true;
    // Explicit reportValidity() keeps the same native validation for both actions.
    form.noValidate = true;
    form.dataset.contactReady = 'true';
    enhanced.hidden = false;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContact, { once: true });
  } else {
    initContact();
  }
})();
