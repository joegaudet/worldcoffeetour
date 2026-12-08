// The passkey buttons of the studio sign-in page and the passkeys page (server/passkeys.ts).
// The server checks each response; this file only moves the options and the answers.
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { Fetch, RequestManager } from '@warp-drive/core';

/** These pages are server HTML outside the Ember app: a store-less WarpDrive manager. */
const manager = new RequestManager().use([Fetch]);

const post = async <T>(url: string, body: unknown = {}): Promise<T> => {
  const { content } = await manager.request<T>({
    url,
    method: 'POST',
    headers: new Headers({ 'content-type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return content;
};

const error = document.querySelector<HTMLElement>('[data-passkey-error]');
const fail = (message: string) => {
  if (!error) return;
  error.textContent = message;
  error.hidden = false;
};

/** One passkey sign-in: with the button, or from the autofill list of the user name field. */
async function signIn(useBrowserAutofill: boolean) {
  const optionsJSON = await post<PublicKeyCredentialRequestOptionsJSON>(
    '/studio/login/passkey/options',
  );
  const response = await startAuthentication({
    optionsJSON,
    useBrowserAutofill,
  });
  const next =
    document.querySelector<HTMLInputElement>('input[name="next"]')?.value ??
    '/studio';
  const result = await post<{ next: string }>('/studio/login/passkey', {
    response,
    next,
  });
  location.assign(result.next);
}

async function addPasskey() {
  const optionsJSON = await post<PublicKeyCredentialCreationOptionsJSON>(
    '/studio/passkeys/options',
  );
  const response = await startRegistration({ optionsJSON });
  await post('/studio/passkeys', response);
  location.assign('/studio/passkeys');
}

const signInButton = document.querySelector<HTMLButtonElement>(
  '[data-passkey-sign-in]',
);
const addButton =
  document.querySelector<HTMLButtonElement>('[data-passkey-add]');

if (browserSupportsWebAuthn()) {
  if (signInButton) {
    signInButton.hidden = false;
    signInButton.addEventListener('click', () => {
      signIn(false).catch(() =>
        fail(
          'The passkey sign-in did not work. Try again, or use your password.',
        ),
      );
    });
    // The autofill list ends when the user picks nothing, so its error is not shown.
    if (await browserSupportsWebAuthnAutofill())
      signIn(true).catch(() => undefined);
  }
  addButton?.addEventListener('click', () => {
    addPasskey().catch(() => fail('The passkey was not added. Try again.'));
  });
} else if (addButton) {
  addButton.disabled = true;
  fail('This browser cannot make a passkey.');
}
