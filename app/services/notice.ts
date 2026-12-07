import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/** A short message at the bottom of the screen (role="status"), for example after a post. */
export default class NoticeService extends Service {
  @tracked text: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(text: string) {
    this.text = text;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.text = null), 3600);
  }
}

declare module '@ember/service' {
  interface Registry {
    notice: NoticeService;
  }
}
