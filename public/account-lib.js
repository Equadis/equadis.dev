/* Pure helpers of the account page (no DOM), shared with the tests. */
(function (root) {
  'use strict';
  var MIN_PASSWORD = 8;

  /** The first problem with a new password and its confirmation, or '' when they can be sent. */
  function passwordProblem(password, confirm) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) return 'Use at least ' + MIN_PASSWORD + ' characters.';
    if (password.length > 128) return 'Use at most 128 characters.';
    if (password !== confirm) return 'The passwords do not match.';
    return '';
  }

  /** The picture address for an avatar reference the service gave ("preset:x", "u:pid.ver" or ""), on the account service. */
  function avatarSrc(ref, api) {
    if (typeof ref !== 'string' || !ref) return '';
    if (ref.indexOf('preset:') === 0 && /^[a-z_]{3,24}$/.test(ref.slice(7))) return api + '/avatars/' + ref.slice(7) + '.png';
    var m = /^u:([A-Za-z0-9_-]{6,16})\.(\d{1,9})$/.exec(ref);
    return m ? api + '/v1/avatar/' + m[1] + '/' + m[2] : '';
  }

  /** The password field's visibility after a click on its eye: [input type, button label, aria-pressed]. Hidden is always the start. */
  function eyeState(visible) {
    return visible ? ['text', 'Hide password', 'true'] : ['password', 'Show password', 'false'];
  }

  var api = {passwordProblem: passwordProblem, avatarSrc: avatarSrc, eyeState: eyeState, MIN_PASSWORD: MIN_PASSWORD};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EqAccountLib = api;
})(typeof window !== 'undefined' ? window : globalThis);
