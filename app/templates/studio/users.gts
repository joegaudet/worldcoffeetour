import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioUsersRoute from 'worldcoffeetour/routes/studio/users';

const Users: TOC<{
  Args: { model: Awaited<ReturnType<StudioUsersRoute['model']>> };
}> = <template>
  {{pageTitle "Users · Studio"}}
  <@model.ui.UsersPage
    @users={{@model.users}}
    @onAdd={{@model.add}}
    @onRole={{@model.setRole}}
    @onRemove={{@model.remove}}
  />
</template>;

export default Users;
