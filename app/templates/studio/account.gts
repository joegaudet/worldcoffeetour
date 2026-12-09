import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioAccountRoute from 'worldcoffeetour/routes/studio/account';

const Account: TOC<{
  Args: { model: ReturnType<StudioAccountRoute['model']> };
}> = <template>
  {{pageTitle "Password · Studio"}}
  <@model.ui.AccountPage
    @onChangePassword={{@model.changePassword}}
    @onSignOutEverywhere={{@model.signOutEverywhere}}
  />
</template>;

export default Account;
