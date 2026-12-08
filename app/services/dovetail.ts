import Service from '@ember/service';

/**
 * This file takes the place of the `dovetail` service of @dovetail-ts/ember. Embroider puts the
 * services of an addon into the app entry, so the addon's service would load the Dovetail sync
 * code on each reader page. The studio gives each <Editor> a `@doc` (studio/story-editor.gts),
 * so no code reads this service. If a later change needs rooms, remove this file.
 */
export default class DovetailService extends Service {
  constructor(...args: ConstructorParameters<typeof Service>) {
    super(...args);
    throw new Error(
      'The dovetail service is off in this app: give <Editor> a @doc (studio/story-editor.gts).',
    );
  }
}
