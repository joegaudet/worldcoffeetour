import { pageTitle } from 'ember-page-title';
import type { TOC } from '@ember/component/template-only';
import type StudioCalendarRoute from 'worldcoffeetour/routes/studio/calendar';
import type StudioCalendarController from 'worldcoffeetour/controllers/studio/calendar';

const Calendar: TOC<{
  Args: {
    model: Awaited<ReturnType<StudioCalendarRoute['model']>>;
    controller: StudioCalendarController;
  };
}> = <template>
  {{pageTitle "Calendar · Studio"}}
  <@model.ui.CalendarPage
    @month={{@model.month}}
    @today={{@model.today}}
    @entries={{@model.entries}}
    @onMonth={{@controller.pickMonth}}
  />
</template>;

export default Calendar;
