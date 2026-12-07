import Component from '@glimmer/component';
import { service } from '@ember/service';
import type NoticeService from 'worldcoffeetour/services/notice';

export default class SiteNotice extends Component {
  @service declare notice: NoticeService;

  <template>
    <p
      class="notice {{if this.notice.text 'is-on'}}"
      role="status"
    >{{this.notice.text}}</p>
  </template>
}
