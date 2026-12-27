'use strict';
// These shortcuts submit the same forms as manual entry, using only fictional data.
function bindDemo(buttonId, formId, values) {
  document.getElementById(buttonId)?.addEventListener('click', () => {
    for (const [id, value] of Object.entries(values)) {
      const input = document.getElementById(id);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.getElementById(formId).requestSubmit();
  });
}

bindDemo('tryMember', 'memberLoginForm', { memberPhoneInput: '13800000001', memberNameInput: '小悠' });
bindDemo('tryInfinite', 'memberLoginForm', { memberPhoneInput: '13800000004', memberNameInput: '' });
