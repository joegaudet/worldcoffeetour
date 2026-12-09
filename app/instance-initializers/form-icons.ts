import type ApplicationInstance from '@ember/application/instance';
import { registerButtonIcons } from '@ember-formwright/ember';
import { STUDIO_FORM_ICONS } from '../../studio/form-icons';

/** Gives Formwright's buttons (Save, the list and file buttons) the icons of the studio. */
export function initialize(owner: ApplicationInstance) {
  registerButtonIcons(owner, STUDIO_FORM_ICONS);
}

export default { initialize };
