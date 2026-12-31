import { COMPLETE } from './constants';
import { expect, test } from './duo';

// The Post step posts by itself after 5 seconds, and nobody can undo an Instagram post.
test('Given a photo that uploads and then fails, When I open Post, Then it waits; and after I remove the photo, a tap in the caption stops the countdown', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const publishes: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/publish')) publishes.push(request.url());
  });
  let fail: () => void = () => {};
  const held = new Promise<void>((done) => (fail = done));
  await page.route('**/photos/upload', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: 'The store is full.' } });
  });
  await page.goto(`/studio/capture/${COMPLETE}`);
  await page.getByTestId('shutter').click();

  const next = page.getByRole('button', { name: 'Next', exact: true });
  const back = page.getByRole('button', { name: 'Back', exact: true });
  const status = page.getByTestId('capture-status');
  const publish = page.getByRole('button', {
    name: 'Publish to Instagram and the site',
  });
  await next.click();
  await next.click();
  await expect(status).toHaveText(
    '1 shot is still uploading. You can publish when it finishes.',
  );
  await expect(publish).toBeDisabled();
  fail();
  await expect(status).toHaveText(
    '1 shot did not upload. Go back to Shoot to try it again or remove it.',
  );
  await expect(publish).toBeDisabled();

  await back.click();
  await back.click();
  await page.getByTestId('shot-stack').click();
  // The zoom is under the tray: it must not cover "Add from the library".
  await expect(page.getByRole('group', { name: 'Zoom' })).toBeHidden();
  await page.getByRole('button', { name: 'Remove the failed photo' }).click();
  await next.click();
  await next.click();
  await expect(status).toHaveText(
    /^Posts to Instagram and the site in \d s\.$/,
  );
  await page.getByLabel('Caption', { exact: true }).click();
  await expect(status).toHaveText(
    'Ready to publish. You cannot undo an Instagram post.',
  );
  // Longer than the countdown: nothing goes out.
  await page.waitForTimeout(6000);
  await expect(publish).toBeEnabled();
  expect(publishes).toEqual([]);
});
