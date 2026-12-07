import StopSheet from 'worldcoffeetour/components/stop-sheet';
import NotFound from 'worldcoffeetour/components/not-found';
import type { TOC } from '@ember/component/template-only';
import type { Stop } from 'worldcoffeetour/utils/tour';

<template>
  {{#if @model}}
    <StopSheet @stop={{@model}} />
  {{else}}
    <NotFound />
  {{/if}}
</template> satisfies TOC<{ Args: { model: Stop | null } }>;
