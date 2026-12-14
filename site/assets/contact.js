(() => {
  'use strict';

  const CONTACT = { email: 'ionicstudio07450@gmail.com' };
  const FORM_ENDPOINT = 'https://formsubmit.co/ajax/ionicstudio07450@gmail.com';
  const REQUEST_TIMEOUT_MS = 25000;
  const TYPES = {
    collaboration: '협업 제안', project: '프로젝트 의뢰', work: '작품 관련',
    research: '연구 관련', other: '기타 문의'
  };

  function initContact() {
    const byId = id => document.getElementById(id);
    const form = byId('inquiry-form');
    if (!form || form.dataset.contactReady === 'true') return;
    form.addEventListener('submit', event => event.preventDefault());

    const type = byId('inquiry-type');
    const name = byId('inquiry-name');
    const email = byId('inquiry-email');
    const subject = byId('inquiry-subject');
    const message = byId('inquiry-message');
    const honey = byId('inquiry-website');
    const submit = byId('inquiry-submit');
    const submitLabel = byId('inquiry-submit-label');
    const spinner = byId('inquiry-spinner');
    const feedback = byId('inquiry-feedback');
    const copyButton = byId('inquiry-copy');
    const copyPanel = byId('inquiry-copy-panel');
    const copyText = byId('inquiry-copy-text');
    const successPanel = byId('inquiry-success');
    const successTitle = byId('inquiry-success-title');
    const successEmail = byId('inquiry-success-email');
    const newInquiry = byId('inquiry-new');
    const enhanced = byId('inquiry-enhanced');
    if (![type, name, email, subject, message, honey, submit, submitLabel, spinner,
      feedback, copyButton, copyPanel, copyText, successPanel, successTitle,
      successEmail, newInquiry, enhanced].every(Boolean)) return;

    const fields = [type, name, email, subject, message];
    let pending = false;
    let lastSuccessful = null;
    let copyOperation = 0;
    let contactCopyOperation = 0;

    function announce(text, state = '') {
      feedback.dataset.state = state;
      feedback.textContent = text;
    }

    function readInquiry() {
      const category = type.options[type.selectedIndex]?.textContent.trim() || TYPES[type.value];
      return {
        name: name.value.trim(), email: email.value.trim(), type: type.value,
        category, subject: subject.value.trim(), message: message.value
      };
    }

    const fingerprint = inquiry => JSON.stringify([
      inquiry.name, inquiry.email, inquiry.type, inquiry.subject, inquiry.message
    ]);

    function syncSubmit() {
      const alreadySent = lastSuccessful === fingerprint(readInquiry());
      submit.disabled = pending || alreadySent;
      submitLabel.textContent = pending ? '보내는 중…' : alreadySent ? '접수 완료' : '문의 보내기';
      spinner.hidden = !pending;
    }

    function setPending(value) {
      pending = value;
      form.setAttribute('aria-busy', String(value));
      [...fields, honey, copyButton, newInquiry].forEach(control => { control.disabled = value; });
      syncSubmit();
    }

    function clearCopy() {
      copyOperation += 1;
      copyPanel.hidden = true;
      copyText.value = '';
    }

    function onEdit() {
      if (pending) return;
      fields.forEach(field => field.setCustomValidity(''));
      clearCopy();
      successPanel.hidden = true;
      announce('');
      syncSubmit();
    }

    function validate() {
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
        announce('필수 항목과 이메일 주소를 확인해 주세요.', 'error');
        return null;
      }
      return readInquiry();
    }

    function inquiryBody(inquiry) {
      return [
        `작성자: ${inquiry.name}`, `답장 이메일: ${inquiry.email}`,
        `문의 유형: ${inquiry.category}`, `제목: ${inquiry.subject}`,
        '', '내용:', inquiry.message
      ].join('\n');
    }

    function pageUrl() {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      return url.href;
    }

    function makePayload(inquiry) {
      return {
        name: inquiry.name,
        email: inquiry.email,
        답장_이메일: inquiry.email,
        category: inquiry.category,
        message: inquiryBody(inquiry),
        _subject: `[IonicStudio / ${inquiry.category}] ${inquiry.subject}`,
        _captcha: 'false',
        _honey: honey.value,
        _template: 'table',
        _url: pageUrl()
      };
    }

    function needsActivation(data) {
      const text = typeof data?.message === 'string' ? data.message : '';
      return /\b(?:activate|activation|unactivated)\b|\bnot\s+(?:yet\s+)?activated\b|\b(?:confirm|verify)\s+(?:your|the)\s+email\b/i.test(text);
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending) return;
      const inquiry = validate();
      if (!inquiry) return;
      if (honey.value.length > 0) {
        announce('입력 상태를 확인할 수 없어 전송하지 않았습니다. 페이지를 새로 고치거나 이메일로 문의해 주세요.', 'error');
        return;
      }
      const signature = fingerprint(inquiry);
      if (signature === lastSuccessful) {
        announce(`이미 접수된 문의입니다. 답장받을 이메일: ${inquiry.email}`, 'success');
        return;
      }

      clearCopy();
      successPanel.hidden = true;
      setPending(true);
      announce('문의를 보내고 있습니다. 잠시 기다려 주세요.');
      const controller = new AbortController();
      let timedOut = false;
      const timeout = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);

      try {
        const response = await fetch(FORM_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'omit',
          body: JSON.stringify(makePayload(inquiry)),
          signal: controller.signal
        });
        const data = await response.json();
        if (needsActivation(data)) {
          announce('현재 문의 전송 기능을 준비 중입니다. 안내된 이메일 주소로 문의해 주세요. 작성한 내용은 그대로 남아 있습니다.', 'error');
          return;
        }
        if (!response.ok || (data?.success !== true && data?.success !== 'true')) {
          announce('문의 접수가 확인되지 않았습니다. 잠시 후 다시 시도하거나 이메일로 문의해 주세요. 작성한 내용은 그대로 남아 있습니다.', 'error');
          return;
        }

        lastSuccessful = signature;
        successEmail.textContent = inquiry.email;
        successPanel.hidden = false;
        announce(`문의가 접수되었습니다. 답장받을 이메일: ${inquiry.email}`, 'success');
        successTitle.focus();
      } catch {
        announce(timedOut
          ? '응답 시간이 길어져 접수 여부를 확인하지 못했습니다. 이미 접수되었을 수도 있으므로 같은 문의를 다시 보내면 중복 접수될 수 있습니다. 작성한 내용은 그대로 남아 있습니다.'
          : '연결 또는 응답 오류로 접수 여부를 확인하지 못했습니다. 이미 접수되었을 수도 있으므로 같은 문의를 다시 보내면 중복 접수될 수 있습니다. 작성한 내용은 그대로 남아 있습니다.', 'error');
      } finally {
        window.clearTimeout(timeout);
        setPending(false);
      }
    });

    async function copyToClipboard(text) {
      try {
        if (!navigator.clipboard?.writeText) return false;
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    }

    copyButton.addEventListener('click', async event => {
      event.preventDefault();
      if (pending) return;
      const inquiry = validate();
      if (!inquiry) return;
      const ticket = ++copyOperation;
      const text = `받는 사람: ${CONTACT.email}\n메일 제목: [IonicStudio / ${inquiry.category}] ${inquiry.subject}\n\n${inquiryBody(inquiry)}`;
      const copied = await copyToClipboard(text);
      if (ticket !== copyOperation || pending) return;
      if (copied) {
        announce('문의 내용을 복사했습니다.');
      } else {
        copyText.value = text;
        copyPanel.hidden = false;
        announce('자동 복사를 사용할 수 없습니다. 아래 선택된 내용을 직접 복사해 주세요.');
        copyText.focus();
        copyText.select();
        copyText.setSelectionRange(0, text.length);
      }
    });

    document.querySelectorAll('[data-copy-contact]').forEach(button => {
      const kind = button.dataset.copyContact;
      if (!Object.prototype.hasOwnProperty.call(CONTACT, kind)) return;
      button.addEventListener('click', async event => {
        event.preventDefault();
        const ticket = ++contactCopyOperation;
        const copied = await copyToClipboard(CONTACT[kind]);
        if (ticket !== contactCopyOperation) return;
        const label = '이메일 주소';
        const notice = copied ? `${label}를 복사했습니다.`
          : `자동 복사를 사용할 수 없습니다. ${label} ${CONTACT[kind]}를 직접 선택해 복사해 주세요.`;
        if (typeof toast === 'function') toast(notice);
        else if (!pending) announce(notice);
      });
    });

    form.addEventListener('input', onEdit);
    form.addEventListener('change', onEdit);
    form.addEventListener('reset', event => {
      if (pending) {
        event.preventDefault();
        return;
      }
      lastSuccessful = null;
      onEdit();
      successEmail.textContent = '';
      syncSubmit();
    });
    newInquiry.addEventListener('click', () => {
      if (pending) return;
      form.reset();
      name.focus();
    });

    clearCopy();
    successPanel.hidden = true;
    copyText.readOnly = true;
    form.noValidate = true;
    form.dataset.contactReady = 'true';
    setPending(false);
    enhanced.hidden = false;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContact, { once: true });
  } else {
    initContact();
  }
})();
